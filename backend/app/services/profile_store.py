import logging
from uuid import UUID, uuid4

import httpx
from postgrest.exceptions import APIError
from storage3.exceptions import StorageApiError

from app.core.config import SupabaseConfigurationError
from app.core.constants import PROFILE_AVATAR_BUCKET
from app.core.supabase import get_admin_client

logger = logging.getLogger(__name__)

PROFILE_COLUMNS = (
    "id,full_name,email,college_name,degree_program,department,academic_year,"
    "graduation_year,bio,phone_number,study_reminders_enabled,"
    "milestone_summaries_enabled,quiet_mode_enabled,default_quiz_question_count,"
    "default_quiz_difficulty,default_flashcard_set_size,daily_study_goal,"
    "avatar_path,created_at"
)


def get_profile(user_id: UUID) -> dict | None:
    result = (
        get_admin_client()
        .table("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", str(user_id))
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def update_profile(user_id: UUID, values: dict) -> dict | None:
    result = (
        get_admin_client()
        .table("profiles")
        .update(values)
        .eq("id", str(user_id))
        .select(PROFILE_COLUMNS)
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def upload_profile_avatar(
    user_id: UUID,
    contents: bytes,
    content_type: str,
    extension: str,
) -> dict | None:
    existing = get_profile(user_id)
    if not existing:
        return None

    client = get_admin_client()
    path = f"{user_id}/{uuid4()}.{extension}"
    client.storage.from_(PROFILE_AVATAR_BUCKET).upload(
        path,
        contents,
        file_options={
            "content-type": content_type,
            "upsert": "false",
        },
    )
    try:
        updated = update_profile(user_id, {"avatar_path": path})
        if not updated:
            raise LookupError("Profile record was not found.")
    except (APIError, httpx.HTTPError, SupabaseConfigurationError, LookupError):
        try:
            client.storage.from_(PROFILE_AVATAR_BUCKET).remove([path])
        except (StorageApiError, httpx.HTTPError, SupabaseConfigurationError):
            logger.warning("Could not clean up a failed profile avatar upload for user %s.", user_id)
        raise

    old_path = existing.get("avatar_path")
    if old_path and old_path != path:
        try:
            client.storage.from_(PROFILE_AVATAR_BUCKET).remove([old_path])
        except (StorageApiError, httpx.HTTPError, SupabaseConfigurationError):
            logger.warning("Could not remove a replaced profile avatar for user %s.", user_id)
    return updated


def remove_profile_avatar(user_id: UUID) -> dict | None:
    existing = get_profile(user_id)
    if not existing:
        return None
    if not existing.get("avatar_path"):
        return existing

    updated = update_profile(user_id, {"avatar_path": None})
    if not updated:
        return None

    try:
        get_admin_client().storage.from_(PROFILE_AVATAR_BUCKET).remove(
            [existing["avatar_path"]]
        )
    except (StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        try:
            update_profile(user_id, {"avatar_path": existing["avatar_path"]})
        except (APIError, httpx.HTTPError, SupabaseConfigurationError):
            logger.error("Could not restore the profile avatar path for user %s.", user_id)
        raise error
    return updated


def create_avatar_signed_url(path: str, expires_in: int) -> dict:
    return (
        get_admin_client()
        .storage.from_(PROFILE_AVATAR_BUCKET)
        .create_signed_url(path, expires_in)
    )
