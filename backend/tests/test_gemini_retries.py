import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import httpx
from google.genai.errors import APIError as GeminiAPIError

from app.services.gemini_study_room import generate_text_with_gemini


class GeminiRetryTests(unittest.TestCase):
    def setUp(self):
        self.settings = SimpleNamespace(
            gemini_api_key="test-key",
            gemini_model="test-model",
        )

    def _client(self, side_effect):
        client = SimpleNamespace(
            models=SimpleNamespace(generate_content=Mock(side_effect=side_effect)),
            close=Mock(),
        )
        return client

    def _api_error(self, code, retry_after=None):
        headers = {"Retry-After": retry_after} if retry_after is not None else {}
        return GeminiAPIError(
            code=code,
            response_json={"error": {"message": "provider failure"}},
            response=httpx.Response(code, headers=headers),
        )

    def _generate(self, attempts=3):
        return generate_text_with_gemini(
            self.settings,
            [],
            "test instruction",
            max_output_tokens=100,
            max_attempts=attempts,
        )

    def test_transient_errors_retry_with_exponential_backoff(self):
        client = self._client(
            [
                self._api_error(503),
                self._api_error(502),
                SimpleNamespace(text=" flashcards "),
            ]
        )
        with (
            patch("app.services.gemini_study_room.genai.Client", return_value=client),
            patch("app.services.gemini_study_room.time.sleep") as sleep,
        ):
            result = self._generate()

        self.assertEqual(result, "flashcards")
        self.assertEqual(client.models.generate_content.call_count, 3)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [0.5, 1.0])
        client.close.assert_called_once()

    def test_retry_after_header_is_respected(self):
        client = self._client(
            [
                self._api_error(503, retry_after="2.5"),
                SimpleNamespace(text="flashcards"),
            ]
        )
        with (
            patch("app.services.gemini_study_room.genai.Client", return_value=client),
            patch("app.services.gemini_study_room.time.sleep") as sleep,
        ):
            result = self._generate()

        self.assertEqual(result, "flashcards")
        sleep.assert_called_once_with(2.5)

    def test_http_date_retry_after_is_parsed(self):
        client = self._client(
            [
                self._api_error(503, retry_after="Wed, 21 Oct 2015 07:28:00 GMT"),
                SimpleNamespace(text="flashcards"),
            ]
        )
        with (
            patch("app.services.gemini_study_room.genai.Client", return_value=client),
            patch("app.services.gemini_study_room.time.sleep") as sleep,
        ):
            result = self._generate()

        self.assertEqual(result, "flashcards")
        sleep.assert_called_once_with(0.0)

    def test_retry_after_longer_than_bound_does_not_retry_early(self):
        client = self._client([self._api_error(429, retry_after="31")])
        with (
            patch("app.services.gemini_study_room.genai.Client", return_value=client),
            patch("app.services.gemini_study_room.time.sleep") as sleep,
        ):
            with self.assertRaises(GeminiAPIError):
                self._generate()

        self.assertEqual(client.models.generate_content.call_count, 1)
        sleep.assert_not_called()

    def test_permanent_request_error_is_not_retried(self):
        client = self._client([self._api_error(400)])
        with (
            patch("app.services.gemini_study_room.genai.Client", return_value=client),
            patch("app.services.gemini_study_room.time.sleep") as sleep,
        ):
            with self.assertRaises(GeminiAPIError):
                self._generate()

        self.assertEqual(client.models.generate_content.call_count, 1)
        sleep.assert_not_called()

    def test_existing_callers_keep_the_single_attempt_default(self):
        client = self._client([self._api_error(503)])
        with (
            patch("app.services.gemini_study_room.genai.Client", return_value=client),
            patch("app.services.gemini_study_room.time.sleep") as sleep,
        ):
            with self.assertRaises(GeminiAPIError):
                generate_text_with_gemini(
                    self.settings,
                    [],
                    "test instruction",
                    max_output_tokens=100,
                )

        self.assertEqual(client.models.generate_content.call_count, 1)
        sleep.assert_not_called()

    def test_timeout_is_retried_with_a_bound(self):
        client = self._client([TimeoutError(), SimpleNamespace(text="flashcards")])
        with (
            patch("app.services.gemini_study_room.genai.Client", return_value=client),
            patch("app.services.gemini_study_room.time.sleep") as sleep,
        ):
            result = self._generate(attempts=2)

        self.assertEqual(result, "flashcards")
        self.assertEqual(client.models.generate_content.call_count, 2)
        sleep.assert_called_once_with(0.5)


if __name__ == "__main__":
    unittest.main()
