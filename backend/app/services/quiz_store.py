from datetime import datetime, timezone
import logging
from uuid import UUID

import httpx
from postgrest.exceptions import APIError as PostgrestAPIError

from app.core.config import SupabaseConfigurationError
from app.core.supabase import get_admin_client

logger = logging.getLogger(__name__)

QUIZ_COLUMNS = (
    "id,document_id,source_file_name,title,difficulty,questions,answers,"
    "score,percentage,submitted_at,status"
)
ANSWER_KEY_COLUMNS = "attempt_id,user_id,answer_key"
MAX_QUIZ_ATTEMPTS = 100


def list_quiz_attempts(user_id: UUID) -> list[dict]:
    result = (
        get_admin_client()
        .table("quiz_attempts")
        .select(QUIZ_COLUMNS)
        .eq("user_id", str(user_id))
        .eq("status", "completed")
        .order("submitted_at", desc=True)
        .limit(MAX_QUIZ_ATTEMPTS)
        .execute()
    )
    return result.data or []


def get_quiz_attempt(user_id: UUID, attempt_id: UUID) -> dict | None:
    result = (
        get_admin_client()
        .table("quiz_attempts")
        .select(QUIZ_COLUMNS)
        .eq("id", str(attempt_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def create_quiz_attempt(user_id: UUID, values: dict) -> dict:
    record = dict(values)
    answer_key = record.pop("answer_key")
    result = (
        get_admin_client()
        .table("quiz_attempts")
        .insert({**record, "user_id": str(user_id), "status": "in_progress"})
        .select(QUIZ_COLUMNS)
        .execute()
    )
    if not result.data:
        raise LookupError("Quiz attempt could not be saved.")
    attempt = result.data[0]
    try:
        get_admin_client().table("quiz_attempt_keys").insert(
            {
                "attempt_id": attempt["id"],
                "user_id": str(user_id),
                "answer_key": answer_key,
            }
        ).execute()
    except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError):
        try:
            delete_quiz_attempt(user_id, UUID(attempt["id"]))
        except (PostgrestAPIError, httpx.HTTPError, SupabaseConfigurationError):
            logger.warning(
                "Could not remove incomplete quiz attempt after answer-key storage failed."
            )
        raise
    return attempt


def get_quiz_answer_key(user_id: UUID, attempt_id: UUID) -> dict | None:
    result = (
        get_admin_client()
        .table("quiz_attempt_keys")
        .select(ANSWER_KEY_COLUMNS)
        .eq("attempt_id", str(attempt_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def complete_quiz_attempt(
    user_id: UUID,
    attempt_id: UUID,
    answers: dict,
    score: int,
    percentage: float,
) -> dict | None:
    result = (
        get_admin_client()
        .table("quiz_attempts")
        .update(
            {
                "answers": answers,
                "score": score,
                "percentage": percentage,
                "status": "completed",
                "submitted_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        .eq("id", str(attempt_id))
        .eq("user_id", str(user_id))
        .eq("status", "in_progress")
        .select(QUIZ_COLUMNS)
        .execute()
    )
    return result.data[0] if result.data else None


def delete_quiz_attempt(user_id: UUID, attempt_id: UUID) -> bool:
    result = (
        get_admin_client()
        .table("quiz_attempts")
        .delete()
        .eq("id", str(attempt_id))
        .eq("user_id", str(user_id))
        .select("id")
        .execute()
    )
    return bool(result.data)
