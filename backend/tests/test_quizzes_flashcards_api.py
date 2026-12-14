import unittest
from dataclasses import replace
from datetime import datetime, timezone
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient
from google.genai.errors import APIError as GeminiAPIError

from app.core.config import get_settings
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app
from app.services.study_materials import InvalidGeneratedContentError


class FakeGeminiApiError(GeminiAPIError):
    def __init__(self, code, message):
        Exception.__init__(self, message)
        self.code = code
        self.message = message


class QuizzesFlashcardsApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.user = AuthenticatedUser(
            id=UUID("00000000-0000-0000-0000-000000000001"),
            email="student@example.com",
        )
        self.document_id = UUID("00000000-0000-0000-0000-000000000002")
        self.attempt_id = UUID("00000000-0000-0000-0000-000000000003")
        self.set_id = UUID("00000000-0000-0000-0000-000000000004")
        app.dependency_overrides[get_current_user] = lambda: self.user

    def tearDown(self):
        app.dependency_overrides.pop(get_current_user, None)

    def _settings(self, **overrides):
        values = {"gemini_api_key": "test-key"}
        values.update(overrides)
        return replace(get_settings(), **values)

    def _document(self):
        return {
            "id": str(self.document_id),
            "user_id": str(self.user.id),
            "file_name": "biology.pdf",
            "processing_status": "completed",
            "extracted_text": "[[PAGE:1]]\nCells contain genetic material.",
        }

    def _public_question(self):
        return {
            "question": "What contains genetic material?",
            "options": {
                "A": "Cells",
                "B": "Rocks",
                "C": "Clouds",
                "D": "Light",
            },
            "page_references": [1],
        }

    def _quiz_record(self, status="in_progress"):
        completed = status == "completed"
        return {
            "id": str(self.attempt_id),
            "document_id": str(self.document_id),
            "source_file_name": "biology.pdf",
            "title": "Cell biology",
            "difficulty": "medium",
            "questions": [self._public_question()],
            "answers": {"0": "A"} if completed else None,
            "score": 1 if completed else None,
            "percentage": 100 if completed else None,
            "submitted_at": datetime.now(timezone.utc).isoformat() if completed else None,
            "status": status,
        }

    def test_quiz_generation_persists_answer_key_but_never_returns_it(self):
        generated = {
            "title": "Cell biology",
            "difficulty": "medium",
            "questions": [
                {
                    **self._public_question(),
                    "correct_answer": "A",
                    "explanation": "Cells contain genetic material.",
                }
            ],
        }
        with (
            patch("app.api.routes.quizzes.get_settings", return_value=self._settings()),
            patch(
                "app.api.routes.quizzes.document_store.get_document_for_study_room",
                return_value=self._document(),
            ),
            patch("app.api.routes.quizzes.generate_quiz", return_value=generated),
            patch(
                "app.api.routes.quizzes.quiz_store.create_quiz_attempt",
                return_value=self._quiz_record(),
            ) as save,
        ):
            response = self.client.post(
                "/api/quizzes/generate",
                json={
                    "document_id": str(self.document_id),
                    "difficulty": "medium",
                    "question_count": 1,
                },
            )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["attempt_id"], str(self.attempt_id))
        self.assertNotIn("correct_answer", payload["questions"][0])
        self.assertNotIn("explanation", payload["questions"][0])
        saved = save.call_args.args[1]
        self.assertEqual(saved["answer_key"][0]["correct_answer"], "A")
        self.assertEqual(save.call_args.args[0], self.user.id)

    def test_quiz_generation_handles_missing_key_timeout_and_provider_errors(self):
        with (
            patch(
                "app.api.routes.quizzes.get_settings",
                return_value=self._settings(gemini_api_key=""),
            ),
            patch(
                "app.api.routes.quizzes.document_store.get_document_for_study_room"
            ) as document_lookup,
        ):
            missing_key = self.client.post(
                "/api/quizzes/generate",
                json={
                    "document_id": str(self.document_id),
                    "difficulty": "easy",
                    "question_count": 1,
                },
            )
        self.assertEqual(missing_key.status_code, 503)
        document_lookup.assert_not_called()

        payload = {
            "document_id": str(self.document_id),
            "difficulty": "easy",
            "question_count": 1,
        }
        with (
            patch("app.api.routes.quizzes.get_settings", return_value=self._settings()),
            patch(
                "app.api.routes.quizzes.document_store.get_document_for_study_room",
                return_value=self._document(),
            ),
            patch(
                "app.api.routes.quizzes.generate_quiz",
                side_effect=TimeoutError,
            ),
        ):
            timeout = self.client.post("/api/quizzes/generate", json=payload)
        self.assertEqual(timeout.status_code, 504)

        provider_error = FakeGeminiApiError(503, "provider unavailable")
        with (
            patch("app.api.routes.quizzes.get_settings", return_value=self._settings()),
            patch(
                "app.api.routes.quizzes.document_store.get_document_for_study_room",
                return_value=self._document(),
            ),
            patch(
                "app.api.routes.quizzes.generate_quiz",
                side_effect=provider_error,
            ),
        ):
            provider_failure = self.client.post("/api/quizzes/generate", json=payload)
        self.assertEqual(provider_failure.status_code, 502)
        self.assertNotIn("provider unavailable", provider_failure.json()["detail"])

    def test_quiz_submission_scores_server_side_and_returns_review(self):
        with (
            patch(
                "app.api.routes.quizzes.quiz_store.get_quiz_attempt",
                return_value=self._quiz_record(),
            ) as get_attempt,
            patch(
                "app.api.routes.quizzes.quiz_store.get_quiz_answer_key",
                return_value={
                    "attempt_id": str(self.attempt_id),
                    "user_id": str(self.user.id),
                    "answer_key": [
                        {
                            "correct_answer": "A",
                            "explanation": "Cells contain genetic material.",
                        }
                    ],
                },
            ) as get_key,
            patch(
                "app.api.routes.quizzes.quiz_store.complete_quiz_attempt",
                return_value=self._quiz_record("completed"),
            ) as complete,
        ):
            response = self.client.post(
                f"/api/quizzes/attempts/{self.attempt_id}/submit",
                json={"answers": {"0": "A"}},
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["score"], 1)
        self.assertEqual(body["percentage"], 100)
        self.assertEqual(body["questions"][0]["correct_answer"], "A")
        self.assertEqual(body["questions"][0]["explanation"], "Cells contain genetic material.")
        self.assertEqual(get_attempt.call_args.args[0], self.user.id)
        self.assertEqual(get_key.call_args.args, (self.user.id, self.attempt_id))
        self.assertEqual(complete.call_args.args[3:], (1, 100.0))

    def test_quiz_submission_scores_unanswered_questions_as_incorrect(self):
        completed_record = self._quiz_record("completed")
        completed_record["answers"] = {}
        completed_record["score"] = 0
        completed_record["percentage"] = 0
        with patch(
            "app.api.routes.quizzes.quiz_store.get_quiz_attempt",
            return_value=self._quiz_record(),
        ), patch(
            "app.api.routes.quizzes.quiz_store.get_quiz_answer_key",
            return_value={
                "answer_key": [
                    {
                        "correct_answer": "A",
                        "explanation": "Cells contain genetic material.",
                    }
                ]
            },
        ), patch(
            "app.api.routes.quizzes.quiz_store.complete_quiz_attempt",
            return_value=completed_record,
        ) as complete:
            unanswered = self.client.post(
                f"/api/quizzes/attempts/{self.attempt_id}/submit",
                json={"answers": {}},
            )
        self.assertEqual(unanswered.status_code, 200)
        self.assertEqual(unanswered.json()["score"], 0)
        self.assertEqual(complete.call_args.args[2], {})

    def test_quiz_attempt_is_hidden_from_another_user(self):
        with patch(
            "app.api.routes.quizzes.quiz_store.get_quiz_attempt",
            return_value=None,
        ):
            hidden = self.client.get(f"/api/quizzes/attempts/{self.attempt_id}")
        self.assertEqual(hidden.status_code, 404)

    def test_quiz_submission_rejects_client_supplied_answer_keys(self):
        response = self.client.post(
            f"/api/quizzes/attempts/{self.attempt_id}/submit",
            json={
                "answers": {"0": "A"},
                "correct_answer": "A",
            },
        )
        self.assertEqual(response.status_code, 422)

    def test_flashcard_list_includes_progress_without_card_text(self):
        record = {
            "id": str(self.set_id),
            "document_id": str(self.document_id),
            "source_file_name": "biology.pdf",
            "title": "Cell terms",
            "cards": [
                {"id": "card-1", "front": "Front", "back": "Back", "status": "learned"},
                {
                    "id": "card-2",
                    "front": "Private front",
                    "back": "Private back",
                    "status": "needs_revision",
                },
            ],
            "created_at": "2026-12-10T10:00:00+00:00",
            "updated_at": "2026-12-10T10:00:00+00:00",
        }
        with patch(
            "app.api.routes.flashcards.flashcard_store.list_flashcard_sets",
            return_value=[record],
        ) as list_sets:
            response = self.client.get("/api/flashcards/sets")
        self.assertEqual(response.status_code, 200)
        body = response.json()[0]
        self.assertEqual(body["learned_count"], 1)
        self.assertEqual(body["needs_revision_count"], 1)
        self.assertEqual(body["progress_percentage"], 50)
        self.assertEqual(body["cards"][1]["status"], "needs_revision")
        self.assertNotIn("Private front", response.text)
        self.assertEqual(list_sets.call_args.args, (self.user.id,))

    def test_flashcard_progress_update_is_scoped_to_verified_user(self):
        record = {
            "id": str(self.set_id),
            "document_id": str(self.document_id),
            "source_file_name": "biology.pdf",
            "title": "Cell terms",
            "cards": [
                {
                    "id": "card-1",
                    "front": "Cell?",
                    "back": "A cell is a basic unit.",
                    "page_references": [1],
                    "status": "learned",
                }
            ],
            "created_at": "2026-12-10T10:00:00+00:00",
            "updated_at": "2026-12-10T10:00:00+00:00",
        }
        with patch(
            "app.api.routes.flashcards.flashcard_store.update_flashcard_status",
            return_value=record,
        ) as update:
            response = self.client.patch(
                f"/api/flashcards/sets/{self.set_id}/cards/card-1",
                json={"status": "learned"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            update.call_args.args,
            (self.user.id, self.set_id, "card-1", "learned"),
        )

    def test_saving_flashcards_validates_source_ownership_and_uses_server_filename(self):
        card = {
            "id": "card-1",
            "front": "Cell?",
            "back": "A cell is a basic unit.",
            "page_references": [1],
            "status": "needs_revision",
        }
        saved = {
            "id": str(self.set_id),
            "document_id": str(self.document_id),
            "source_file_name": "biology.pdf",
            "title": "Cell terms",
            "cards": [card],
            "created_at": "2026-12-10T10:00:00+00:00",
            "updated_at": "2026-12-10T10:00:00+00:00",
        }
        request = {
            "title": "Cell terms",
            "document_id": str(self.document_id),
            "source_file_name": "untrusted.pdf",
            "cards": [card],
        }
        with (
            patch(
                "app.api.routes.flashcards.document_store.get_document_for_study_room",
                return_value=self._document(),
            ) as document_lookup,
            patch(
                "app.api.routes.flashcards.flashcard_store.create_flashcard_set",
                return_value=saved,
            ) as create_set,
        ):
            response = self.client.post("/api/flashcards/sets", json=request)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["source_file_name"], "biology.pdf")
        self.assertEqual(document_lookup.call_args.args, (self.user.id, self.document_id))
        self.assertEqual(create_set.call_args.args[0], self.user.id)
        self.assertEqual(create_set.call_args.args[1]["source_file_name"], "biology.pdf")

        with (
            patch(
                "app.api.routes.flashcards.document_store.get_document_for_study_room",
                return_value=None,
            ),
            patch(
                "app.api.routes.flashcards.flashcard_store.create_flashcard_set"
            ) as create_unowned,
        ):
            denied = self.client.post("/api/flashcards/sets", json=request)
        self.assertEqual(denied.status_code, 404)
        create_unowned.assert_not_called()

    def test_flashcard_validation_logs_safe_reason_without_generated_content(self):
        private_text = "private document excerpt must not be logged"
        with (
            patch("app.api.routes.flashcards.get_settings", return_value=self._settings()),
            patch(
                "app.api.routes.flashcards.document_store.get_document_for_study_room",
                return_value=self._document(),
            ),
            patch(
                "app.api.routes.flashcards.generate_flashcards",
                side_effect=InvalidGeneratedContentError(
                    private_text,
                    reason_code="schema_validation",
                ),
            ),
            self.assertLogs("app.api.routes.flashcards", level="WARNING") as logs,
        ):
            response = self.client.post(
                "/api/flashcards/generate",
                json={"document_id": str(self.document_id), "card_count": 10},
            )

        self.assertEqual(response.status_code, 502)
        self.assertTrue(any("reason=schema_validation" in line for line in logs.output))
        self.assertNotIn(private_text, "\n".join(logs.output))
        self.assertNotIn(private_text, response.text)

    def test_flashcard_provider_errors_have_safe_feature_specific_messages(self):
        cases = [
            (
                429,
                429,
                "quota is currently limited",
            ),
            (
                503,
                503,
                "temporarily unavailable",
            ),
            (
                401,
                503,
                "configuration rejected",
            ),
            (
                400,
                503,
                "configuration rejected",
            ),
        ]
        for provider_status, expected_status, expected_detail in cases:
            with self.subTest(provider_status=provider_status):
                provider_error = FakeGeminiApiError(
                    provider_status,
                    "private provider response that must not be exposed",
                )
                with (
                    patch(
                        "app.api.routes.flashcards.get_settings",
                        return_value=self._settings(),
                    ),
                    patch(
                        "app.api.routes.flashcards.document_store.get_document_for_study_room",
                        return_value=self._document(),
                    ),
                    patch(
                        "app.api.routes.flashcards.generate_flashcards",
                        side_effect=provider_error,
                    ),
                ):
                    response = self.client.post(
                        "/api/flashcards/generate",
                        json={
                            "document_id": str(self.document_id),
                            "card_count": 10,
                        },
                    )

                self.assertEqual(response.status_code, expected_status)
                self.assertIn(expected_detail, response.json()["detail"])
                self.assertNotIn("private provider response", response.text)

    def test_routes_require_authentication(self):
        app.dependency_overrides.pop(get_current_user)
        responses = [
            self.client.post(
                "/api/quizzes/generate",
                json={
                    "document_id": str(self.document_id),
                    "difficulty": "easy",
                    "question_count": 2,
                },
            ),
            self.client.get("/api/quizzes/attempts"),
            self.client.get("/api/flashcards/sets"),
        ]
        self.assertEqual([response.status_code for response in responses], [401, 401, 401])


if __name__ == "__main__":
    unittest.main()
