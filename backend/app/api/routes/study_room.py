import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from google.genai.errors import APIError as GeminiAPIError
from postgrest.exceptions import APIError as PostgrestAPIError

from app.api.gemini_errors import gemini_error_to_http_exception
from app.core.config import (
    GeminiConfigurationError,
    SupabaseConfigurationError,
    get_settings,
)
from app.core.security import CurrentUser
from app.core.rate_limit import rate_limit_dependency
from app.schemas.study_room import (
    StudyRoomAnswerResponse,
    StudyRoomQuestionRequest,
)
from app.services import document_store
from app.services.gemini_study_room import (
    EmptyGeminiResponseError,
    generate_document_answer,
    validate_page_references,
)
from app.services.study_room_context import select_relevant_context

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/study-room", tags=["study-room"])


def _gemini_error(error: GeminiAPIError) -> HTTPException:
    return gemini_error_to_http_exception(error, "The AI Study Room")


@router.post(
    "/ask",
    response_model=StudyRoomAnswerResponse,
    dependencies=[Depends(rate_limit_dependency("study_room_ask", 20))],
)
async def ask_study_room(
    request: StudyRoomQuestionRequest,
    current_user: CurrentUser,
) -> StudyRoomAnswerResponse:
    settings = get_settings()
    try:
        settings.require_gemini()
    except GeminiConfigurationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The AI Study Room is not configured on the server.",
        ) from error

    document_context = None
    available_pages = frozenset()
    if request.document_id is not None:
        try:
            document = document_store.get_document_for_study_room(
                current_user.id,
                request.document_id,
            )
        except SupabaseConfigurationError as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not configured on the server.",
            ) from error
        except (PostgrestAPIError, httpx.HTTPError) as error:
            logger.warning("Study Room document lookup failed.")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="The selected document couldn't be loaded. Please try again.",
            ) from error

        if not document:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )
        if document.get("processing_status") != "completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This document isn't ready for questions yet.",
            )

        extracted_text = document.get("extracted_text") or ""
        if not extracted_text.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="No selectable text was found in this PDF.",
            )

        selected_context = select_relevant_context(extracted_text, request.question)
        if not selected_context.text:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="No selectable text was found in this PDF.",
            )
        document_context = selected_context.text
        available_pages = selected_context.page_numbers

    try:
        answer = await run_in_threadpool(
            generate_document_answer,
            settings,
            request.question,
            request.history,
            document_context,
        )
    except (TimeoutError, httpx.TimeoutException) as error:
        logger.warning("Gemini request timed out.")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The AI service took too long to respond. Please try again.",
        ) from error
    except GeminiAPIError as error:
        raise _gemini_error(error) from error
    except EmptyGeminiResponseError as error:
        logger.warning("Gemini returned an empty response.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned an empty answer. Please try again.",
        ) from error
    except httpx.HTTPError as error:
        logger.warning("Gemini request could not reach the provider.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service couldn't be reached. Please try again.",
        ) from error

    safe_answer, page_references = validate_page_references(
        answer,
        available_pages,
    )
    if not safe_answer:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned an empty answer. Please try again.",
        )

    return StudyRoomAnswerResponse(
        answer=safe_answer,
        page_references=page_references,
    )
