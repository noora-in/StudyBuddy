import unittest
from dataclasses import replace
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient
from google.genai.errors import APIError as GeminiAPIError

from app.core.config import get_settings
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app


class FakeGeminiApiError(GeminiAPIError):
    def __init__(self, code, message):
        Exception.__init__(self, message)
        self.code = code
        self.message = message


class SmartNotesApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.user = AuthenticatedUser(
            id=UUID("00000000-0000-0000-0000-000000000001"),
            email="student@example.com",
        )
        self.document_id = UUID("00000000-0000-0000-0000-000000000002")
        self.note_id = UUID("00000000-0000-0000-0000-000000000003")
        app.dependency_overrides[get_current_user] = lambda: self.user

    def tearDown(self):
        app.dependency_overrides.pop(get_current_user, None)

    def _settings(self, **overrides):
        values = {"gemini_api_key": "test-key"}
        values.update(overrides)
        return replace(get_settings(), **values)

    def _document(self, status="completed", text="[[PAGE:1]]\nCells contain genetic material."):
        return {
            "id": str(self.document_id),
            "user_id": str(self.user.id),
            "file_name": "biology.pdf",
            "processing_status": status,
            "extracted_text": text,
        }

    def _saved_note(self, title="Complete notes"):
        return {
            "id": str(self.note_id),
            "user_id": str(self.user.id),
            "document_id": str(self.document_id),
            "source_file_name": "biology.pdf",
            "title": title,
            "note_type": "complete",
            "content_markdown": "## Overview\nCells contain genetic material. [Page 1]",
            "created_at": "2026-12-10T10:00:00+00:00",
            "updated_at": "2026-12-10T10:00:00+00:00",
        }

    def _generate(self, **overrides):
        body = {"document_id": str(self.document_id), "note_type": "complete"}
        body.update(overrides)
        return self.client.post("/api/smart-notes/generate", json=body)

    def test_smart_notes_routes_require_a_bearer_token(self):
        app.dependency_overrides.pop(get_current_user)
        responses = [
            self.client.get("/api/smart-notes"),
            self._generate(),
            self.client.get(f"/api/smart-notes/{self.note_id}"),
        ]

        self.assertEqual([response.status_code for response in responses], [401, 401, 401])

    def test_generate_notes_uses_owned_pdf_and_validates_citations(self):
        with (
            patch(
                "app.api.routes.smart_notes.get_settings",
                return_value=self._settings(),
            ),
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=self._document(),
            ) as document_lookup,
            patch(
                "app.api.routes.smart_notes.generate_smart_notes",
                return_value=(
                    "biology - Complete notes",
                    "## Overview\nCells store genetic material [Page 1] [Page 99].",
                ),
            ) as generate,
        ):
            response = self._generate()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["page_references"], [1])
        self.assertNotIn("[Page 99]", response.json()["content_markdown"])
        self.assertEqual(document_lookup.call_args.args, (self.user.id, self.document_id))
        self.assertEqual(generate.call_args.args[2], "complete")

    def test_other_users_documents_are_not_used_for_note_generation(self):
        with (
            patch(
                "app.api.routes.smart_notes.get_settings",
                return_value=self._settings(),
            ),
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=None,
            ) as document_lookup,
            patch("app.api.routes.smart_notes.generate_smart_notes") as generate,
        ):
            response = self._generate()

        self.assertEqual(response.status_code, 404)
        self.assertEqual(document_lookup.call_args.args[0], self.user.id)
        generate.assert_not_called()

    def test_missing_gemini_configuration_returns_safe_error(self):
        with (
            patch(
                "app.api.routes.smart_notes.get_settings",
                return_value=self._settings(gemini_api_key=""),
            ),
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room"
            ) as document_lookup,
        ):
            response = self._generate()

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["detail"],
            "Smart Notes is not configured on the server.",
        )
        document_lookup.assert_not_called()

    def test_invalid_document_id_is_rejected(self):
        response = self._generate(document_id="not-a-uuid")

        self.assertEqual(response.status_code, 422)

    def test_invalid_note_id_is_rejected(self):
        response = self.client.get("/api/smart-notes/not-a-uuid")

        self.assertEqual(response.status_code, 422)

    def test_unprocessed_or_empty_documents_are_rejected(self):
        with (
            patch(
                "app.api.routes.smart_notes.get_settings",
                return_value=self._settings(),
            ),
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=self._document(status="failed", text=""),
            ),
            patch("app.api.routes.smart_notes.generate_smart_notes") as generate,
        ):
            unprocessed = self._generate()

        with (
            patch(
                "app.api.routes.smart_notes.get_settings",
                return_value=self._settings(),
            ),
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=self._document(text="  "),
            ),
            patch("app.api.routes.smart_notes.generate_smart_notes") as generate,
        ):
            empty = self._generate()

        self.assertEqual(unprocessed.status_code, 409)
        self.assertEqual(empty.status_code, 422)
        generate.assert_not_called()

    def test_gemini_timeout_and_quota_errors_are_handled(self):
        document = self._document()
        with (
            patch(
                "app.api.routes.smart_notes.get_settings",
                return_value=self._settings(),
            ),
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=document,
            ),
            patch(
                "app.api.routes.smart_notes.generate_smart_notes",
                side_effect=TimeoutError,
            ),
        ):
            timed_out = self._generate()

        with (
            patch(
                "app.api.routes.smart_notes.get_settings",
                return_value=self._settings(),
            ),
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=document,
            ),
            patch(
                "app.api.routes.smart_notes.generate_smart_notes",
                side_effect=FakeGeminiApiError(429, "quota exceeded"),
            ),
        ):
            rate_limited = self._generate()

        self.assertEqual(timed_out.status_code, 504)
        self.assertEqual(rate_limited.status_code, 429)
        self.assertNotIn("quota exceeded", rate_limited.json()["detail"])

    def test_invalid_note_type_is_rejected(self):
        response = self._generate(note_type="flashcards")

        self.assertEqual(response.status_code, 422)

    def test_create_read_rename_and_delete_saved_note(self):
        note = self._saved_note()
        with (
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=self._document(),
            ) as document_lookup,
            patch(
                "app.api.routes.smart_notes.smart_notes_store.create_smart_note",
                return_value=note,
            ) as create_note,
        ):
            created = self.client.post(
                "/api/smart-notes",
                json={
                    "document_id": str(self.document_id),
                    "note_type": "complete",
                    "title": "Complete notes",
                    "content_markdown": note["content_markdown"],
                },
            )

        self.assertEqual(created.status_code, 201)
        self.assertEqual(document_lookup.call_args.args[0], self.user.id)
        self.assertEqual(create_note.call_args.args[0], self.user.id)
        self.assertEqual(create_note.call_args.args[1]["source_file_name"], "biology.pdf")

        with patch(
            "app.api.routes.smart_notes.smart_notes_store.get_smart_note",
            return_value=note,
        ) as get_note:
            retrieved = self.client.get(f"/api/smart-notes/{self.note_id}")

        self.assertEqual(retrieved.status_code, 200)
        self.assertIn("content_markdown", retrieved.json())
        self.assertEqual(get_note.call_args.args[0], self.user.id)

        renamed_note = self._saved_note(title="Cell biology revision")
        with patch(
            "app.api.routes.smart_notes.smart_notes_store.rename_smart_note",
            return_value=renamed_note,
        ) as rename_note:
            renamed = self.client.patch(
                f"/api/smart-notes/{self.note_id}",
                json={"title": "Cell biology revision"},
            )

        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.json()["title"], "Cell biology revision")
        self.assertEqual(rename_note.call_args.args[0], self.user.id)

        with (
            patch(
                "app.api.routes.smart_notes.smart_notes_store.get_smart_note",
                return_value=note,
            ),
            patch(
                "app.api.routes.smart_notes.smart_notes_store.delete_smart_note"
            ) as delete_note,
        ):
            deleted = self.client.delete(f"/api/smart-notes/{self.note_id}")

        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(delete_note.call_args.args, (self.user.id, self.note_id))

    def test_list_notes_uses_the_verified_user_id(self):
        summary = {
            key: value
            for key, value in self._saved_note().items()
            if key != "content_markdown" and key != "user_id"
        }
        with patch(
            "app.api.routes.smart_notes.smart_notes_store.list_smart_notes",
            return_value=[summary],
        ) as list_notes:
            response = self.client.get("/api/smart-notes")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 1)
        self.assertEqual(list_notes.call_args.args, (self.user.id,))

    def test_frontend_cannot_supply_a_user_id(self):
        with patch(
            "app.api.routes.smart_notes.document_store.get_document_for_study_room"
        ) as document_lookup:
            response = self.client.post(
                "/api/smart-notes",
                json={
                    "document_id": str(self.document_id),
                    "user_id": "00000000-0000-0000-0000-000000000099",
                    "note_type": "complete",
                    "title": "Notes",
                    "content_markdown": "## Notes",
                },
            )

        self.assertEqual(response.status_code, 422)
        document_lookup.assert_not_called()

    def test_note_owned_by_another_user_is_not_read_renamed_or_deleted(self):
        with (
            patch(
                "app.api.routes.smart_notes.smart_notes_store.get_smart_note",
                return_value=None,
            ) as get_note,
            patch(
                "app.api.routes.smart_notes.smart_notes_store.rename_smart_note",
                return_value=None,
            ) as rename_note,
            patch(
                "app.api.routes.smart_notes.smart_notes_store.delete_smart_note"
            ) as delete_note,
        ):
            read = self.client.get(f"/api/smart-notes/{self.note_id}")
            rename = self.client.patch(
                f"/api/smart-notes/{self.note_id}",
                json={"title": "Changed"},
            )
            delete = self.client.delete(f"/api/smart-notes/{self.note_id}")

        self.assertEqual([read.status_code, rename.status_code, delete.status_code], [404, 404, 404])
        self.assertEqual(get_note.call_args.args[0], self.user.id)
        self.assertEqual(rename_note.call_args.args[0], self.user.id)
        delete_note.assert_not_called()

    def test_save_rejects_an_unowned_source_document(self):
        with (
            patch(
                "app.api.routes.smart_notes.document_store.get_document_for_study_room",
                return_value=None,
            ),
            patch(
                "app.api.routes.smart_notes.smart_notes_store.create_smart_note"
            ) as create_note,
        ):
            response = self.client.post(
                "/api/smart-notes",
                json={
                    "document_id": str(self.document_id),
                    "note_type": "complete",
                    "title": "Private notes",
                    "content_markdown": "## Notes",
                },
            )

        self.assertEqual(response.status_code, 404)
        create_note.assert_not_called()


if __name__ == "__main__":
    unittest.main()
