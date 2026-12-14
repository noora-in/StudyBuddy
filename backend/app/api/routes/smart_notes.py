import logging
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response, status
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
from app.schemas.smart_notes import (
    MAX_SMART_NOTE_CONTENT_LENGTH,
    SmartNoteCreateRequest,
    SmartNoteGenerateRequest,
    SmartNoteGenerationResponse,
    SmartNoteRenameRequest,
    SmartNoteResponse,
    SmartNoteSummary,
)
from app.services import document_store, smart_notes_store
from app.services.gemini_study_room import (
    EmptyGeminiResponseError,
    validate_page_references,
)
from app.services.smart_notes import generate_smart_notes
from app.services.study_room_context import select_smart_notes_context

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/smart-notes", tags=["smart-notes"])


def _database_error(error: Exception) -> HTTPException:
    logger.warning("Smart Notes database operation failed.")
    if isinstance(error, SupabaseConfigurationError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Smart Notes storage is not configured on the server.",
        )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="Smart Notes could not be loaded or saved. Please try again.",
    )


def _load_owned_document(user_id: UUID, document_id: UUID) -> dict:
    try:
        document = document_store.get_document_for_study_room(user_id, document_id)
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error

    if not document:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    if document.get("processing_status") != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This document isn't ready for Smart Notes yet.",
        )
    if not (document.get("extracted_text") or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No selectable text was found in this PDF.",
        )
    return document


@router.get("", response_model=list[SmartNoteSummary])
def list_smart_notes(current_user: CurrentUser) -> list[SmartNoteSummary]:
    try:
        return [
            SmartNoteSummary.model_validate(note)
            for note in smart_notes_store.list_smart_notes(current_user.id)
        ]
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error


@router.post(
    "/generate",
    response_model=SmartNoteGenerationResponse,
    dependencies=[Depends(rate_limit_dependency("smart_notes_generation", 5))],
)
async def generate_notes(
    request: SmartNoteGenerateRequest,
    current_user: CurrentUser,
) -> SmartNoteGenerationResponse:
    settings = get_settings()
    try:
        settings.require_gemini()
    except GeminiConfigurationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Smart Notes is not configured on the server.",
        ) from error

    document = _load_owned_document(current_user.id, request.document_id)
    context = select_smart_notes_context(document["extracted_text"])
    if not context.text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No selectable text was found in this PDF.",
        )

    try:
        title, generated_content = await run_in_threadpool(
            generate_smart_notes,
            settings,
            document["file_name"],
            request.note_type,
            context.text,
            context.is_sampled,
        )
    except (TimeoutError, httpx.TimeoutException) as error:
        logger.warning("Smart Notes Gemini request timed out.")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Smart Notes took too long to generate. Please try again.",
        ) from error
    except GeminiAPIError as error:
        raise gemini_error_to_http_exception(error, "Smart Notes") from error
    except EmptyGeminiResponseError as error:
        logger.warning("Gemini returned empty Smart Notes.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned empty notes. Please try again.",
        ) from error
    except httpx.HTTPError as error:
        logger.warning("Smart Notes Gemini request could not reach the provider.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service couldn't be reached. Please try again.",
        ) from error

    safe_content, page_references = validate_page_references(
        generated_content,
        context.page_numbers,
    )
    if not safe_content:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned empty notes. Please try again.",
        )
    if context.is_sampled:
        safe_content = (
            "> **Coverage note:** This PDF is longer than the notes context limit. "
            "These notes use sections sampled across the document; review the PDF "
            "for complete coverage.\n\n"
            f"{safe_content}"
        )
    if len(safe_content) > MAX_SMART_NOTE_CONTENT_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The generated notes exceeded the supported length. Try a shorter note type.",
        )

    return SmartNoteGenerationResponse(
        title=title,
        document_id=request.document_id,
        source_file_name=document["file_name"],
        note_type=request.note_type,
        content_markdown=safe_content,
        page_references=page_references,
        is_sampled=context.is_sampled,
    )


@router.post("", response_model=SmartNoteResponse, status_code=status.HTTP_201_CREATED)
def save_smart_note(
    request: SmartNoteCreateRequest,
    current_user: CurrentUser,
) -> SmartNoteResponse:
    document = _load_owned_document(current_user.id, request.document_id)
    try:
        note = smart_notes_store.create_smart_note(
            current_user.id,
            {
                "document_id": str(request.document_id),
                "source_file_name": document["file_name"],
                "title": request.title,
                "note_type": request.note_type,
                "content_markdown": request.content_markdown,
            },
        )
    except LookupError as error:
        logger.warning("Smart Notes insert returned no record.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Your notes couldn't be saved. Please try again.",
        ) from error
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    return SmartNoteResponse.model_validate(note)


@router.get("/{note_id}", response_model=SmartNoteResponse)
def get_smart_note(note_id: UUID, current_user: CurrentUser) -> SmartNoteResponse:
    try:
        note = smart_notes_store.get_smart_note(current_user.id, note_id)
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    if not note:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Smart Note not found.",
        )
    return SmartNoteResponse.model_validate(note)


@router.patch("/{note_id}", response_model=SmartNoteResponse)
def rename_smart_note(
    note_id: UUID,
    request: SmartNoteRenameRequest,
    current_user: CurrentUser,
) -> SmartNoteResponse:
    try:
        note = smart_notes_store.rename_smart_note(
            current_user.id,
            note_id,
            request.title,
        )
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    if not note:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Smart Note not found.",
        )
    return SmartNoteResponse.model_validate(note)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_smart_note(note_id: UUID, current_user: CurrentUser) -> Response:
    try:
        existing_note = smart_notes_store.get_smart_note(current_user.id, note_id)
        if not existing_note:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Smart Note not found.",
            )
        smart_notes_store.delete_smart_note(current_user.id, note_id)
    except HTTPException:
        raise
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
