import os
import unittest
from dataclasses import replace
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.security import AuthenticatedUser, get_current_user
from app.api.routes.study_room import _gemini_error
from app.main import app


class MockGeminiError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


class StudyRoomApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.user = AuthenticatedUser(
            id=UUID("00000000-0000-0000-0000-000000000001"),
            email="student@example.com",
        )
        app.dependency_overrides[get_current_user] = lambda: self.user

    def tearDown(self):
        app.dependency_overrides.pop(get_current_user, None)

    def _configured_settings(self, **overrides):
        values = {"gemini_api_key": "test-key"}
        values.update(overrides)
        return replace(get_settings(), **values)

    def _ask(self, **overrides):
        payload = {
            "document_id": "00000000-0000-0000-0000-000000000002",
            "question": "What is the main idea?",
        }
        payload.update(overrides)
        return self.client.post("/api/study-room/ask", json=payload)

    def test_ask_requires_a_valid_bearer_token(self):
        app.dependency_overrides.pop(get_current_user)
        response = self.client.post(
            "/api/study-room/ask",
            json={
                "document_id": "00000000-0000-0000-0000-000000000002",
                "question": "What is the main idea?",
            },
        )

        self.assertEqual(response.status_code, 401)

    def test_missing_gemini_key_returns_safe_service_unavailable(self):
        with (
            patch(
                "app.api.routes.study_room.get_settings",
                return_value=self._configured_settings(gemini_api_key=""),
            ),
            patch("app.api.routes.study_room.document_store.get_document_for_study_room") as lookup,
        ):
            response = self._ask()

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["detail"],
            "The AI Study Room is not configured on the server.",
        )
        lookup.assert_not_called()

    def test_document_owned_by_another_user_is_not_answered(self):
        with (
            patch(
                "app.api.routes.study_room.get_settings",
                return_value=self._configured_settings(),
            ),
            patch(
                "app.api.routes.study_room.document_store.get_document_for_study_room",
                return_value=None,
            ) as lookup,
            patch("app.api.routes.study_room.generate_document_answer") as generate,
        ):
            response = self._ask()

        self.assertEqual(response.status_code, 404)
        self.assertEqual(lookup.call_args.args[0], self.user.id)
        generate.assert_not_called()

    def test_successful_answer_returns_only_valid_page_references(self):
        document = {
            "id": "00000000-0000-0000-0000-000000000002",
            "user_id": str(self.user.id),
            "file_name": "sample.pdf",
            "processing_status": "completed",
            "extracted_text": "[[PAGE:1]]\nPlants use sunlight to make food.",
        }
        with (
            patch(
                "app.api.routes.study_room.get_settings",
                return_value=self._configured_settings(),
            ),
            patch(
                "app.api.routes.study_room.document_store.get_document_for_study_room",
                return_value=document,
            ),
            patch(
                "app.api.routes.study_room.generate_document_answer",
                return_value="Plants use sunlight to make food [Page 1] [Page 9].",
            ) as generate,
        ):
            response = self._ask(
                history=[
                    {"role": "user", "content": "What do plants use?"},
                    {"role": "assistant", "content": "The PDF discusses plants."},
                ]
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["page_references"], [1])
        self.assertNotIn("[Page 9]", response.json()["answer"])
        self.assertEqual(generate.call_args.args[0].gemini_model, "gemini-3.5-flash-lite")

    def test_general_study_chat_does_not_require_a_document(self):
        with (
            patch(
                "app.api.routes.study_room.get_settings",
                return_value=self._configured_settings(),
            ),
            patch(
                "app.api.routes.study_room.document_store.get_document_for_study_room"
            ) as lookup,
            patch(
                "app.api.routes.study_room.generate_document_answer",
                return_value="Gravity attracts objects with mass.",
            ) as generate,
        ):
            response = self._ask(document_id=None)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["page_references"], [])
        self.assertIsNone(generate.call_args.args[3])
        lookup.assert_not_called()

    def test_frontend_cannot_supply_a_user_id(self):
        with patch(
            "app.api.routes.study_room.get_settings",
            return_value=self._configured_settings(),
        ):
            response = self._ask(user_id=str(self.user.id))

        self.assertEqual(response.status_code, 422)

    def test_question_and_history_limits_are_enforced(self):
        long_question = self._ask(question="x" * 1_001)
        incomplete_history = self._ask(
            history=[{"role": "user", "content": "Previous question"}]
        )

        self.assertEqual(long_question.status_code, 422)
        self.assertEqual(incomplete_history.status_code, 422)

    def test_gemini_model_can_be_configured_from_environment(self):
        with patch.dict(
            os.environ,
            {
                "GEMINI_API_KEY": "test-key",
                "GEMINI_MODEL": "gemini-3.1-flash-lite",
            },
        ):
            settings = Settings.from_environment()

        self.assertEqual(settings.gemini_api_key, "test-key")
        self.assertEqual(settings.gemini_model, "gemini-3.1-flash-lite")

    def test_unprocessed_document_is_not_sent_to_gemini(self):
        with (
            patch(
                "app.api.routes.study_room.get_settings",
                return_value=self._configured_settings(),
            ),
            patch(
                "app.api.routes.study_room.document_store.get_document_for_study_room",
                return_value={"processing_status": "processing", "extracted_text": None},
            ),
            patch("app.api.routes.study_room.generate_document_answer") as generate,
        ):
            response = self._ask()

        self.assertEqual(response.status_code, 409)
        generate.assert_not_called()

    def test_upstream_quota_and_invalid_key_errors_are_safe(self):
        quota_error = _gemini_error(MockGeminiError(429, "quota exceeded"))
        invalid_key_error = _gemini_error(
            MockGeminiError(400, "API key should never be returned to the user")
        )

        self.assertEqual(quota_error.status_code, 429)
        self.assertEqual(invalid_key_error.status_code, 503)
        self.assertNotIn("API key", invalid_key_error.detail)

    def test_gemini_timeout_returns_gateway_timeout(self):
        document = {
            "processing_status": "completed",
            "extracted_text": "[[PAGE:1]]\nA short sample.",
        }
        with (
            patch(
                "app.api.routes.study_room.get_settings",
                return_value=self._configured_settings(),
            ),
            patch(
                "app.api.routes.study_room.document_store.get_document_for_study_room",
                return_value=document,
            ),
            patch(
                "app.api.routes.study_room.generate_document_answer",
                side_effect=TimeoutError,
            ),
        ):
            response = self._ask()

        self.assertEqual(response.status_code, 504)
        self.assertNotIn("TimeoutError", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
