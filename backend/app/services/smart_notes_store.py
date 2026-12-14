from uuid import UUID

from app.core.supabase import get_admin_client

SUMMARY_COLUMNS = (
    "id,document_id,source_file_name,title,note_type,created_at,updated_at"
)
DETAIL_COLUMNS = f"{SUMMARY_COLUMNS},content_markdown"
MAX_SAVED_NOTES = 100


def list_smart_notes(user_id: UUID) -> list[dict]:
    result = (
        get_admin_client()
        .table("smart_notes")
        .select(SUMMARY_COLUMNS)
        .eq("user_id", str(user_id))
        .order("created_at", desc=True)
        .limit(MAX_SAVED_NOTES)
        .execute()
    )
    return result.data or []


def get_smart_note(user_id: UUID, note_id: UUID) -> dict | None:
    result = (
        get_admin_client()
        .table("smart_notes")
        .select(DETAIL_COLUMNS)
        .eq("id", str(note_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    )
    if not result.data:
        return None
    return result.data[0]


def create_smart_note(user_id: UUID, values: dict) -> dict:
    record = {**values, "user_id": str(user_id)}
    result = (
        get_admin_client()
        .table("smart_notes")
        .insert(record)
        .select(DETAIL_COLUMNS)
        .execute()
    )
    if not result.data:
        raise LookupError("Smart note could not be saved.")
    return result.data[0]


def rename_smart_note(user_id: UUID, note_id: UUID, title: str) -> dict | None:
    result = (
        get_admin_client()
        .table("smart_notes")
        .update({"title": title})
        .eq("id", str(note_id))
        .eq("user_id", str(user_id))
        .select(DETAIL_COLUMNS)
        .execute()
    )
    if not result.data:
        return None
    return result.data[0]


def delete_smart_note(user_id: UUID, note_id: UUID) -> None:
    (
        get_admin_client()
        .table("smart_notes")
        .delete()
        .eq("id", str(note_id))
        .eq("user_id", str(user_id))
        .execute()
    )
