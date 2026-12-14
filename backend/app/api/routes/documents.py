import logging
import re
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from postgrest.exceptions import APIError
from storage3.exceptions import StorageApiError

from app.core.config import SupabaseConfigurationError
from app.core.constants import MAX_PDF_SIZE_BYTES, SIGNED_URL_TTL_SECONDS
from app.core.security import CurrentUser
from app.core.rate_limit import rate_limit_dependency
from app.schemas.documents import DocumentResponse, SignedUrlResponse
from app.services import document_store
from app.services.pdf_processing import InvalidPdfError, extract_pdf_text

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/documents", tags=["documents"])
SAFE_FILENAME_CHARS = re.compile(r"[^A-Za-z0-9._() -]")


def _safe_file_name(filename: str | None) -> str:
    if not filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Choose a PDF file to upload.",
        )
    base_name = filename.replace("\\", "/").rsplit("/", maxsplit=1)[-1].strip()
    safe_name = SAFE_FILENAME_CHARS.sub("_", base_name)[:255]
    if not safe_name or not safe_name.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF files are supported.",
        )
    return safe_name


def _read_pdf(file: UploadFile) -> bytes:
    if file.content_type != "application/pdf":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF files are supported.",
        )
    if file.size is not None and file.size > MAX_PDF_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="PDFs must be 10 MB or smaller.",
        )

    contents = file.file.read(MAX_PDF_SIZE_BYTES + 1)
    if len(contents) > MAX_PDF_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="PDFs must be 10 MB or smaller.",
        )
    if not contents or b"%PDF-" not in contents[:1024]:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="The selected file is not a readable PDF.",
        )
    return contents


def _database_unavailable(error: Exception) -> HTTPException:
    logger.warning("A document database operation failed.")
    return HTTPException(
        status_code=(
            status.HTTP_503_SERVICE_UNAVAILABLE
            if isinstance(error, SupabaseConfigurationError)
            else status.HTTP_502_BAD_GATEWAY
        ),
        detail=(
            "Document storage is not configured on the server."
            if isinstance(error, SupabaseConfigurationError)
            else "Document information could not be saved or loaded."
        ),
    )


def _document_response(current_user: CurrentUser, document_id: UUID) -> DocumentResponse:
    record = document_store.get_document(current_user.id, document_id)
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    return DocumentResponse.model_validate(record)


@router.get("", response_model=list[DocumentResponse])
def list_documents(current_user: CurrentUser) -> list[DocumentResponse]:
    try:
        return document_store.list_documents(current_user.id)
    except (APIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_unavailable(error) from error


@router.post(
    "/upload",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("document_upload", 10))],
)
def upload_document(
    current_user: CurrentUser,
    file: UploadFile = File(...),
) -> DocumentResponse:
    safe_name = _safe_file_name(file.filename)
    contents = _read_pdf(file)
    document_id = uuid4()
    storage_path = f"{current_user.id}/{document_id}.pdf"
    initial_record = {
        "id": str(document_id),
        "user_id": str(current_user.id),
        "file_name": safe_name,
        "storage_path": storage_path,
        "file_size": len(contents),
        "processing_status": "uploading",
    }

    try:
        document_store.create_document(initial_record)
    except (APIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_unavailable(error) from error

    try:
        document_store.upload_to_storage(storage_path, contents)
    except (StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        logger.warning("Storage upload failed for document %s.", document_id)
        try:
            document_store.update_document(
                current_user.id,
                document_id,
                {
                    "processing_status": "failed",
                    "processing_error": "The PDF could not be saved. Please try again.",
                },
            )
        except (APIError, httpx.HTTPError, SupabaseConfigurationError):
            logger.warning("Could not update failed upload status for %s.", document_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The PDF could not be saved. Please try again.",
        ) from error

    try:
        document_store.update_document(
            current_user.id,
            document_id,
            {"processing_status": "processing"},
        )
        processing = extract_pdf_text(contents)
    except InvalidPdfError:
        try:
            document_store.update_document(
                current_user.id,
                document_id,
                {
                    "processing_status": "failed",
                    "processing_error": "This PDF could not be read. Try another PDF file.",
                },
            )
        except (APIError, httpx.HTTPError, SupabaseConfigurationError) as error:
            raise _database_unavailable(error) from error
        return _document_response(current_user, document_id)
    except (APIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_unavailable(error) from error

    try:
        document_store.update_document(
            current_user.id,
            document_id,
            {
                "page_count": processing.page_count,
                "extracted_text": processing.extracted_text,
                "processing_status": processing.processing_status,
                "processing_error": processing.processing_error,
            },
        )
        return _document_response(current_user, document_id)
    except (APIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_unavailable(error) from error


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(document_id: UUID, current_user: CurrentUser) -> DocumentResponse:
    try:
        return _document_response(current_user, document_id)
    except (APIError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _database_unavailable(error) from error


@router.get("/{document_id}/signed-url", response_model=SignedUrlResponse)
def get_document_signed_url(
    document_id: UUID,
    current_user: CurrentUser,
) -> SignedUrlResponse:
    try:
        record = document_store.get_document(current_user.id, document_id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )
        result = document_store.create_document_signed_url(
            record["storage_path"],
            SIGNED_URL_TTL_SECONDS,
        )
    except HTTPException:
        raise
    except (StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        logger.warning("Could not create a signed URL for document %s.", document_id)
        raise HTTPException(
            status_code=(
                status.HTTP_503_SERVICE_UNAVAILABLE
                if isinstance(error, SupabaseConfigurationError)
                else status.HTTP_502_BAD_GATEWAY
            ),
            detail=(
                "Document storage is not configured on the server."
                if isinstance(error, SupabaseConfigurationError)
                else "The PDF could not be opened. Please try again."
            ),
        ) from error
    except (APIError, SupabaseConfigurationError) as error:
        raise _database_unavailable(error) from error

    signed_url = result.get("signedURL") or result.get("signedUrl")
    if not signed_url:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The PDF could not be opened. Please try again.",
        )
    return SignedUrlResponse(
        signed_url=signed_url,
        expires_in=SIGNED_URL_TTL_SECONDS,
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: UUID, current_user: CurrentUser) -> Response:
    try:
        record = document_store.get_document(current_user.id, document_id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )
        document_store.remove_from_storage(record["storage_path"])
        document_store.delete_document_record(current_user.id, document_id)
    except HTTPException:
        raise
    except (StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        logger.warning("Could not delete the stored PDF for document %s.", document_id)
        raise HTTPException(
            status_code=(
                status.HTTP_503_SERVICE_UNAVAILABLE
                if isinstance(error, SupabaseConfigurationError)
                else status.HTTP_502_BAD_GATEWAY
            ),
            detail=(
                "Document storage is not configured on the server."
                if isinstance(error, SupabaseConfigurationError)
                else "The PDF could not be deleted. Please try again."
            ),
        ) from error
    except APIError as error:
        raise _database_unavailable(error) from error

    return Response(status_code=status.HTTP_204_NO_CONTENT)
