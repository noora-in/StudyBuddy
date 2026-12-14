import logging
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.concurrency import run_in_threadpool
from google.genai.errors import APIError as GeminiAPIError
from postgrest.exceptions import APIError as PostgrestAPIError
from pydantic import ValidationError

from app.api.gemini_errors import gemini_error_to_http_exception
from app.core.config import (
    GeminiConfigurationError,
    SupabaseConfigurationError,
    get_settings,
)
from app.core.security import CurrentUser
from app.core.rate_limit import rate_limit_dependency
from app.schemas.study_materials import (
    FlashcardGenerateRequest,
    FlashcardGenerationResponse,
    FlashcardProgressRequest,
    FlashcardSetPatchRequest,
    FlashcardSetResponse,
    FlashcardSetSaveRequest,
    FlashcardSetSummary,
)
from app.services import document_store, flashcard_store
from app.services.gemini_study_room import EmptyGeminiResponseError
from app.services.study_materials import (
    InvalidGeneratedContentError,
    generate_flashcards,
)
from app.services.study_room_context import select_flashcards_context

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/flashcards", tags=["flashcards"])


def _database_error(error: Exception) -> HTTPException:
    logger.warning("Flashcard database operation failed.")
    if isinstance(error, SupabaseConfigurationError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Flashcard storage is not configured on the server.",
        )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="The flashcards could not be loaded or saved. Please try again.",
    )


def _flashcard_gemini_error(error: GeminiAPIError) -> HTTPException:
    status_code = getattr(error, "code", None)
    logger.warning("Flashcard Gemini provider error status=%s.", status_code)

    if status_code == 429:
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Gemini's generation quota is currently limited. Please wait before trying again.",
        )
    if status_code in {500, 502, 503}:
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini is temporarily unavailable. Please try generating flashcards again shortly.",
        )
    if status_code in {408, 504}:
        return HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Gemini did not finish generating flashcards in time. Please try again.",
        )
    if status_code in {400, 401, 403, 404}:
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Gemini configuration rejected the request. Please contact the administrator "
                "to check the server-side API key and model configuration."
            ),
        )
    return gemini_error_to_http_exception(error, "Flashcard generation")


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
            detail="This document isn't ready for flashcards yet.",
        )
    if not (document.get("extracted_text") or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No selectable text was found in this PDF.",
        )
    return document


def _summary(record: dict) -> FlashcardSetSummary:
    cards = record.get("cards") or []
    status_items = [{"id": card["id"], "status": card["status"]} for card in cards]
    learned_count = sum(card["status"] == "learned" for card in cards)
    return FlashcardSetSummary(
        id=record["id"],
        document_id=record["document_id"],
        source_file_name=record["source_file_name"],
        title=record["title"],
        card_count=len(cards),
        learned_count=learned_count,
        needs_revision_count=len(cards) - learned_count,
        progress_percentage=round(learned_count * 100 / len(cards), 2) if cards else 0,
        cards=status_items,
        created_at=record["created_at"],
        updated_at=record["updated_at"],
    )


@router.get("/sets", response_model=list[FlashcardSetSummary])
def list_flashcard_sets(current_user: CurrentUser) -> list[FlashcardSetSummary]:
    try:
        return [
            _summary(record)
            for record in flashcard_store.list_flashcard_sets(current_user.id)
        ]
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error


@router.post(
    "/generate",
    response_model=FlashcardGenerationResponse,
    dependencies=[Depends(rate_limit_dependency("flashcard_generation", 5))],
)
async def generate_document_flashcards(
    request: FlashcardGenerateRequest,
    current_user: CurrentUser,
) -> FlashcardGenerationResponse:
    settings = get_settings()
    try:
        settings.require_gemini()
    except GeminiConfigurationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Flashcard generation is not configured on the server.",
        ) from error

    document = _load_owned_document(current_user.id, request.document_id)
    context = select_flashcards_context(document["extracted_text"])
    if not context.text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No selectable text was found in this PDF.",
        )

    try:
        generated = await run_in_threadpool(
            generate_flashcards,
            settings,
            document["file_name"],
            request.document_id,
            request.card_count,
            context.text,
            context.page_numbers,
            context.is_sampled,
        )
    except (TimeoutError, httpx.TimeoutException) as error:
        logger.warning("Flashcard Gemini request timed out.")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Flashcard generation took too long. Please try again.",
        ) from error
    except GeminiAPIError as error:
        raise _flashcard_gemini_error(error) from error
    except EmptyGeminiResponseError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned empty flashcards. Please try again.",
        ) from error
    except InvalidGeneratedContentError as error:
        cause = error.__cause__
        validation_summary = []
        if isinstance(cause, ValidationError):
            validation_summary = [
                {
                    "field": ".".join(str(part) for part in item["loc"]),
                    "type": item["type"],
                }
                for item in cause.errors()
            ]
        logger.warning(
            "Gemini flashcard validation failed: reason=%s validation=%s cause=%s",
            error.reason_code,
            validation_summary,
            type(cause).__name__ if cause else "none",
        )
        details = {
            "wrong_card_count": (
                "The AI couldn't create the requested number of distinct cards. "
                "Try a smaller set or another PDF."
            ),
            "duplicate_cards": (
                "The AI returned duplicate cards. Please retry or choose another PDF."
            ),
            "invalid_page_reference": (
                "The AI returned unsupported PDF page references. Please retry."
            ),
        }
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=details.get(
                error.reason_code,
                "The AI returned flashcards in an unexpected format. Please try again.",
            ),
        ) from error
    except httpx.HTTPError as error:
        logger.warning("Flashcard Gemini request could not reach the provider.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service couldn't be reached. Please try again.",
        ) from error
    return FlashcardGenerationResponse.model_validate(generated)


@router.post("/sets", response_model=FlashcardSetResponse, status_code=status.HTTP_201_CREATED)
def save_flashcard_set(
    request: FlashcardSetSaveRequest,
    current_user: CurrentUser,
) -> FlashcardSetResponse:
    document = _load_owned_document(current_user.id, request.document_id)
    try:
        record = flashcard_store.create_flashcard_set(
            current_user.id,
            {
                "document_id": str(request.document_id),
                "source_file_name": document["file_name"],
                "title": request.title,
                "cards": [
                    card.model_dump(mode="json")
                    for card in request.cards
                ],
            },
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The flashcard set couldn't be saved. Please try again.",
        ) from error
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    return FlashcardSetResponse.model_validate(record)


@router.get("/sets/{set_id}", response_model=FlashcardSetResponse)
def get_flashcard_set(set_id: UUID, current_user: CurrentUser) -> FlashcardSetResponse:
    try:
        record = flashcard_store.get_flashcard_set(current_user.id, set_id)
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Flashcard set not found.",
        )
    return FlashcardSetResponse.model_validate(record)


@router.patch("/sets/{set_id}", response_model=FlashcardSetResponse)
def rename_flashcard_set(
    set_id: UUID,
    request: FlashcardSetPatchRequest,
    current_user: CurrentUser,
) -> FlashcardSetResponse:
    try:
        record = flashcard_store.rename_flashcard_set(
            current_user.id,
            set_id,
            request.title,
        )
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Flashcard set not found.",
        )
    return FlashcardSetResponse.model_validate(record)


@router.patch("/sets/{set_id}/cards/{card_id}", response_model=FlashcardSetResponse)
def update_flashcard_progress(
    set_id: UUID,
    card_id: str,
    request: FlashcardProgressRequest,
    current_user: CurrentUser,
) -> FlashcardSetResponse:
    try:
        record = flashcard_store.update_flashcard_status(
            current_user.id,
            set_id,
            card_id,
            request.status,
        )
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Flashcard set or card not found.",
        )
    return FlashcardSetResponse.model_validate(record)


@router.delete("/sets/{set_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_flashcard_set(set_id: UUID, current_user: CurrentUser) -> Response:
    try:
        deleted = flashcard_store.delete_flashcard_set(current_user.id, set_id)
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Flashcard set not found.",
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
