import unittest
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient

from app.core.config import SupabaseConfigurationError
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app


class ApiAuthTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_health_endpoint_remains_public(self):
        response = self.client.get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "healthy"})

    def test_document_and_profile_endpoints_require_a_bearer_token(self):
        protected_requests = [
            ("get", "/api/profile"),
            ("get", "/api/documents"),
            ("get", "/api/documents/00000000-0000-0000-0000-000000000001"),
            ("delete", "/api/documents/00000000-0000-0000-0000-000000000001"),
            ("get", "/api/smart-notes"),
        ]

        for method, path in protected_requests:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path)
                self.assertEqual(response.status_code, 401)

    def test_upload_endpoint_rejects_missing_bearer_token(self):
        response = self.client.post(
            "/api/documents/upload",
            files={"file": ("notes.pdf", b"%PDF-sample", "application/pdf")},
        )

        self.assertEqual(response.status_code, 401)

    def test_document_routes_are_published_in_openapi(self):
        paths = self.client.get("/openapi.json").json()["paths"]

        self.assertIn("/api/documents", paths)
        self.assertIn("/api/documents/upload", paths)
        self.assertIn("/api/documents/{document_id}", paths)
        self.assertIn("/api/documents/{document_id}/signed-url", paths)
        self.assertIn("/api/profile", paths)
        self.assertIn("/api/study-room/ask", paths)
        self.assertIn("/api/smart-notes", paths)
        self.assertIn("/api/smart-notes/generate", paths)
        self.assertIn("/api/smart-notes/{note_id}", paths)

    def test_smart_note_write_endpoints_require_a_bearer_token(self):
        requests = [
            (
                "/api/smart-notes/generate",
                {"document_id": "00000000-0000-0000-0000-000000000001", "note_type": "complete"},
            ),
            (
                "/api/smart-notes",
                {
                    "document_id": "00000000-0000-0000-0000-000000000001",
                    "note_type": "complete",
                    "title": "Notes",
                    "content_markdown": "## Notes",
                },
            ),
        ]
        for path, body in requests:
            with self.subTest(path=path):
                response = self.client.post(path, json=body)
                self.assertEqual(response.status_code, 401)

    def test_missing_server_credentials_return_service_unavailable(self):
        test_user = AuthenticatedUser(
            id=UUID("00000000-0000-0000-0000-000000000001"),
            email="student@example.com",
        )
        app.dependency_overrides[get_current_user] = lambda: test_user
        try:
            with patch(
                "app.services.document_store.get_admin_client",
                side_effect=SupabaseConfigurationError(
                    "Set SUPABASE_SERVICE_ROLE_KEY in backend/.env."
                ),
            ):
                response = self.client.get("/api/documents")
        finally:
            app.dependency_overrides.pop(get_current_user, None)

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["detail"],
            "Document storage is not configured on the server.",
        )
        self.assertNotIn("SUPABASE_SERVICE_ROLE_KEY", response.text)
        self.assertNotIn("backend/.env", response.text)


if __name__ == "__main__":
    unittest.main()
