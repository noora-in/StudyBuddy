import io
import unittest
from datetime import datetime, timezone
from uuid import UUID
from unittest.mock import patch

import pymupdf
from fastapi.testclient import TestClient

from app.core.constants import SIGNED_URL_TTL_SECONDS
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app


def make_sample_pdf() -> bytes:
    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text((72, 72), "A short document for upload testing.")
    content = pdf.tobytes()
    pdf.close()
    return content


class DocumentUploadApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.user = AuthenticatedUser(
            id=UUID("00000000-0000-0000-0000-000000000001"),
            email="student@example.com",
        )
        app.dependency_overrides[get_current_user] = lambda: self.user

    def tearDown(self):
        app.dependency_overrides.pop(get_current_user, None)

    def _document_record(self, user_id, document_id):
        return {
            "id": str(document_id),
            "user_id": str(user_id),
            "file_name": "sample.pdf",
            "file_size": len(self.pdf),
            "page_count": 1,
            "processing_status": "completed",
            "processing_error": None,
            "storage_path": f"{user_id}/{document_id}.pdf",
            "created_at": datetime(2026, 12, 10, tzinfo=timezone.utc).isoformat(),
        }

    def test_upload_saves_extracts_and_returns_ready_document(self):
        self.pdf = make_sample_pdf()
        with (
            patch("app.api.routes.documents.document_store.create_document") as create,
            patch("app.api.routes.documents.document_store.upload_to_storage") as upload,
            patch("app.api.routes.documents.document_store.update_document") as update,
            patch(
                "app.api.routes.documents.document_store.get_document",
                side_effect=self._document_record,
            ),
        ):
            response = self.client.post(
                "/api/documents/upload",
                files={"file": ("sample.pdf", self.pdf, "application/pdf")},
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["processing_status"], "completed")
        self.assertEqual(response.json()["page_count"], 1)
        create.assert_called_once()
        upload.assert_called_once()
        self.assertEqual(update.call_count, 2)

    def test_authenticated_document_preview_returns_private_signed_url(self):
        self.pdf = make_sample_pdf()
        document_id = UUID("00000000-0000-0000-0000-000000000002")
        record = {
            **self._document_record(self.user.id, document_id),
            "storage_path": f"{self.user.id}/{document_id}.pdf",
        }
        with (
            patch(
                "app.api.routes.documents.document_store.get_document",
                return_value=record,
            ),
            patch(
                "app.api.routes.documents.document_store.create_document_signed_url",
                return_value={"signedURL": "https://storage.example/private.pdf?token=signed"},
            ) as create_signed_url,
        ):
            response = self.client.get(f"/api/documents/{document_id}/signed-url")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["signed_url"],
            "https://storage.example/private.pdf?token=signed",
        )
        self.assertEqual(
            create_signed_url.call_args.args,
            (record["storage_path"], SIGNED_URL_TTL_SECONDS),
        )


if __name__ == "__main__":
    unittest.main()
