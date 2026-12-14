from uuid import UUID

from app.core.supabase import get_admin_client

SUMMARY_COLUMNS = (
    "id,document_id,source_file_name,title,cards,created_at,updated_at"
)
DETAIL_COLUMNS = SUMMARY_COLUMNS
MAX_FLASHCARD_SETS = 100


def list_flashcard_sets(user_id: UUID) -> list[dict]:
    result = (
        get_admin_client()
        .table("flashcard_sets")
        .select(SUMMARY_COLUMNS)
        .eq("user_id", str(user_id))
        .order("created_at", desc=True)
        .limit(MAX_FLASHCARD_SETS)
        .execute()
    )
    return result.data or []


def get_flashcard_set(user_id: UUID, set_id: UUID) -> dict | None:
    result = (
        get_admin_client()
        .table("flashcard_sets")
        .select(DETAIL_COLUMNS)
        .eq("id", str(set_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def create_flashcard_set(user_id: UUID, values: dict) -> dict:
    result = (
        get_admin_client()
        .table("flashcard_sets")
        .insert({**values, "user_id": str(user_id)})
        .select(DETAIL_COLUMNS)
        .execute()
    )
    if not result.data:
        raise LookupError("Flashcard set could not be saved.")
    return result.data[0]


def rename_flashcard_set(user_id: UUID, set_id: UUID, title: str) -> dict | None:
    result = (
        get_admin_client()
        .table("flashcard_sets")
        .update({"title": title})
        .eq("id", str(set_id))
        .eq("user_id", str(user_id))
        .select(DETAIL_COLUMNS)
        .execute()
    )
    return result.data[0] if result.data else None


def update_flashcard_status(
    user_id: UUID,
    set_id: UUID,
    card_id: str,
    card_status: str,
) -> dict | None:
    existing = get_flashcard_set(user_id, set_id)
    if not existing:
        return None
    cards = existing.get("cards") or []
    updated = False
    for card in cards:
        if card.get("id") == card_id:
            card["status"] = card_status
            updated = True
            break
    if not updated:
        return None
    result = (
        get_admin_client()
        .table("flashcard_sets")
        .update({"cards": cards})
        .eq("id", str(set_id))
        .eq("user_id", str(user_id))
        .select(DETAIL_COLUMNS)
        .execute()
    )
    return result.data[0] if result.data else None


def delete_flashcard_set(user_id: UUID, set_id: UUID) -> bool:
    result = (
        get_admin_client()
        .table("flashcard_sets")
        .delete()
        .eq("id", str(set_id))
        .eq("user_id", str(user_id))
        .select("id")
        .execute()
    )
    return bool(result.data)
