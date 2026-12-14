from uuid import UUID

from app.core.constants import PDF_BUCKET
from app.core.supabase import get_admin_client
from app.schemas.documents import DocumentResponse

DOCUMENT_COLUMNS = (
    "id,file_name,file_size,page_count,processing_status,processing_error,created_at"
)


def list_documents(user_id: UUID) -> list[DocumentResponse]:
    result = (
        get_admin_client()
        .table("documents")
        .select(DOCUMENT_COLUMNS)
        .eq("user_id", str(user_id))
        .order("created_at", desc=True)
        .execute()
    )
    return [DocumentResponse.model_validate(row) for row in result.data]


def get_document(user_id: UUID, document_id: UUID) -> dict | None:
    result = (
        get_admin_client()
        .table("documents")
        .select(
            "id,user_id,file_name,storage_path,file_size,page_count,"
            "processing_status,processing_error,created_at"
        )
        .eq("id", str(document_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    )
    if not result.data:
        return None
    return result.data[0]


def get_document_for_study_room(user_id: UUID, document_id: UUID) -> dict | None:
    result = (
        get_admin_client()
        .table("documents")
        .select("id,user_id,file_name,processing_status,extracted_text")
        .eq("id", str(document_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    )
    if not result.data:
        return None
    return result.data[0]


def create_document(record: dict) -> DocumentResponse:
    result = (
        get_admin_client()
        .table("documents")
        .insert(record)
        .select(DOCUMENT_COLUMNS)
        .execute()
    )
    return DocumentResponse.model_validate(result.data[0])


def update_document(user_id: UUID, document_id: UUID, values: dict) -> DocumentResponse:
    result = (
        get_admin_client()
        .table("documents")
        .update(values)
        .eq("id", str(document_id))
        .eq("user_id", str(user_id))
        .select(DOCUMENT_COLUMNS)
        .execute()
    )
    if not result.data:
        raise LookupError("Document record was not found.")
    return DocumentResponse.model_validate(result.data[0])


def delete_document_record(user_id: UUID, document_id: UUID) -> None:
    (
        get_admin_client()
        .table("documents")
        .delete()
        .eq("id", str(document_id))
        .eq("user_id", str(user_id))
        .execute()
    )


def upload_to_storage(storage_path: str, contents: bytes) -> None:
    get_admin_client().storage.from_(PDF_BUCKET).upload(
        storage_path,
        contents,
        file_options={
            "content-type": "application/pdf",
            "upsert": "false",
        },
    )


def remove_from_storage(storage_path: str) -> None:
    get_admin_client().storage.from_(PDF_BUCKET).remove([storage_path])


def create_document_signed_url(storage_path: str, expires_in: int) -> dict:
    return (
        get_admin_client()
        .storage.from_(PDF_BUCKET)
        .create_signed_url(storage_path, expires_in)
    )
