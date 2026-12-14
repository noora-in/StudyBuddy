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
from app.schemas.study_materials import (
    QuizAttemptResponse,
    QuizDraftResponse,
    QuizGenerateRequest,
    QuizPublicQuestion,
    QuizResultQuestion,
    QuizSubmissionRequest,
)
from app.services import document_store, quiz_store
from app.services.gemini_study_room import EmptyGeminiResponseError
from app.services.study_materials import (
    InvalidGeneratedContentError,
    generate_quiz,
)
from app.services.study_room_context import select_smart_notes_context

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/quizzes", tags=["quizzes"])


def _database_error(error: Exception) -> HTTPException:
    logger.warning("Quiz database operation failed.")
    if isinstance(error, SupabaseConfigurationError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Quiz storage is not configured on the server.",
        )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="The quiz could not be loaded or saved. Please try again.",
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
            detail="This document isn't ready for quizzes yet.",
        )
    if not (document.get("extracted_text") or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No selectable text was found in this PDF.",
        )
    return document


def _quiz_result(record: dict, answer_key: dict) -> QuizAttemptResponse:
    keyed_questions = answer_key.get("answer_key") or []
    questions = []
    for index, question in enumerate(record.get("questions") or []):
        if index >= len(keyed_questions):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="The saved quiz could not be loaded. Please try again.",
            )
        questions.append(
            QuizResultQuestion(
                **question,
                correct_answer=keyed_questions[index]["correct_answer"],
                explanation=keyed_questions[index]["explanation"],
            )
        )
    return QuizAttemptResponse(
        id=record["id"],
        document_id=record["document_id"],
        source_file_name=record["source_file_name"],
        title=record["title"],
        difficulty=record["difficulty"],
        questions=questions,
        answers=record["answers"] or {},
        score=record["score"],
        percentage=record["percentage"],
        submitted_at=record["submitted_at"],
        status="completed",
    )


def _draft_response(record: dict) -> QuizDraftResponse:
    return QuizDraftResponse(
        attempt_id=record["id"],
        title=record["title"],
        document_id=record["document_id"],
        source_file_name=record["source_file_name"],
        difficulty=record["difficulty"],
        questions=[QuizPublicQuestion.model_validate(question) for question in record["questions"]],
        status="in_progress",
    )


@router.get("/attempts", response_model=list[QuizAttemptResponse])
def list_quiz_attempts(current_user: CurrentUser) -> list[QuizAttemptResponse]:
    try:
        attempts = quiz_store.list_quiz_attempts(current_user.id)
        results = []
        for attempt in attempts:
            answer_key = quiz_store.get_quiz_answer_key(current_user.id, UUID(attempt["id"]))
            if not answer_key:
                logger.warning("A completed quiz attempt is missing its server-side answer key.")
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="A saved quiz result couldn't be loaded. Please try again.",
                )
            results.append(_quiz_result(attempt, answer_key))
        return results
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error


@router.post(
    "/generate",
    response_model=QuizDraftResponse,
    dependencies=[Depends(rate_limit_dependency("quiz_generation", 5))],
)
async def generate_document_quiz(
    request: QuizGenerateRequest,
    current_user: CurrentUser,
) -> QuizDraftResponse:
    settings = get_settings()
    try:
        settings.require_gemini()
    except GeminiConfigurationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Quiz generation is not configured on the server.",
        ) from error

    document = _load_owned_document(current_user.id, request.document_id)
    context = select_smart_notes_context(document["extracted_text"])
    if not context.text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No selectable text was found in this PDF.",
        )

    try:
        generated = await run_in_threadpool(
            generate_quiz,
            settings,
            document["file_name"],
            request.difficulty,
            request.question_count,
            context.text,
            context.page_numbers,
        )
    except (TimeoutError, httpx.TimeoutException) as error:
        logger.warning("Quiz Gemini request timed out.")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Quiz generation took too long. Please try again.",
        ) from error
    except GeminiAPIError as error:
        raise gemini_error_to_http_exception(error, "Quiz generation") from error
    except EmptyGeminiResponseError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned an empty quiz. Please try again.",
        ) from error
    except InvalidGeneratedContentError as error:
        logger.warning("Gemini returned invalid quiz content.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned an invalid quiz. Please try again.",
        ) from error
    except httpx.HTTPError as error:
        logger.warning("Quiz Gemini request could not reach the provider.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service couldn't be reached. Please try again.",
        ) from error

    public_questions = []
    answer_key = []
    for question in generated["questions"]:
        public_questions.append(
            {
                key: question[key]
                for key in ("question", "options", "page_references")
            }
        )
        answer_key.append(
            {
                "correct_answer": question["correct_answer"],
                "explanation": question["explanation"],
            }
        )

    try:
        record = quiz_store.create_quiz_attempt(
            current_user.id,
            {
                "document_id": str(request.document_id),
                "source_file_name": document["file_name"],
                "title": generated["title"],
                "difficulty": request.difficulty,
                "questions": public_questions,
                "answer_key": answer_key,
            },
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The generated quiz couldn't be saved. Please try again.",
        ) from error
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    return _draft_response(record)


@router.post(
    "/attempts/{attempt_id}/submit",
    response_model=QuizAttemptResponse,
)
def submit_quiz_attempt(
    attempt_id: UUID,
    request: QuizSubmissionRequest,
    current_user: CurrentUser,
) -> QuizAttemptResponse:
    try:
        record = quiz_store.get_quiz_attempt(current_user.id, attempt_id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Quiz attempt not found.",
            )
        if record["status"] != "in_progress":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This quiz attempt has already been submitted.",
            )
        question_count = len(record["questions"])
        expected = {str(index) for index in range(question_count)}
        if not set(request.answers).issubset(expected):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="One or more submitted answers don't match this quiz.",
            )
        answer_key = quiz_store.get_quiz_answer_key(current_user.id, attempt_id)
        if not answer_key:
            logger.warning("A generated quiz is missing its server-side answer key.")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="The saved quiz could not be submitted. Please try again.",
            )
        correct_answers = answer_key["answer_key"]
        if len(correct_answers) != question_count:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="The saved quiz could not be submitted. Please try again.",
            )
        score = sum(
            request.answers.get(str(index)) == item["correct_answer"]
            for index, item in enumerate(correct_answers)
        )
        percentage = round(score * 100 / question_count, 2)
        completed = quiz_store.complete_quiz_attempt(
            current_user.id,
            attempt_id,
            request.answers,
            score,
            percentage,
        )
        if not completed:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This quiz attempt has already been submitted.",
            )
        return _quiz_result(completed, answer_key)
    except HTTPException:
        raise
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error


@router.get("/attempts/{attempt_id}")
def get_quiz_attempt(
    attempt_id: UUID,
    current_user: CurrentUser,
) -> QuizDraftResponse | QuizAttemptResponse:
    try:
        record = quiz_store.get_quiz_attempt(current_user.id, attempt_id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Quiz attempt not found.",
            )
        if record["status"] == "in_progress":
            return _draft_response(record)
        answer_key = quiz_store.get_quiz_answer_key(current_user.id, attempt_id)
        if not answer_key:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="The saved quiz could not be loaded. Please try again.",
            )
        return _quiz_result(record, answer_key)
    except HTTPException:
        raise
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error


@router.delete("/attempts/{attempt_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_quiz_attempt(attempt_id: UUID, current_user: CurrentUser) -> Response:
    try:
        deleted = quiz_store.delete_quiz_attempt(current_user.id, attempt_id)
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_error(error) from error
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quiz attempt not found.",
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
