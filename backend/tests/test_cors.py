import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import LOCAL_FRONTEND_ORIGINS, Settings
from app.main import app


class CorsTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_preflight_allows_both_local_frontend_origins_and_required_headers(self):
        for origin in LOCAL_FRONTEND_ORIGINS:
            for path, method in (
                ("/health", "GET"),
                ("/api/documents", "POST"),
                ("/api/smart-notes/00000000-0000-0000-0000-000000000003", "PATCH"),
            ):
                with self.subTest(origin=origin, path=path, method=method):
                    response = self.client.options(
                        path,
                        headers={
                            "Origin": origin,
                            "Access-Control-Request-Method": method,
                            "Access-Control-Request-Headers": "authorization,content-type",
                        },
                    )

                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(
                        response.headers["access-control-allow-origin"],
                        origin,
                    )
                    allowed_headers = {
                        header.strip().lower()
                        for header in response.headers["access-control-allow-headers"].split(",")
                    }
                    self.assertTrue({"authorization", "content-type"} <= allowed_headers)
                    self.assertIn(
                        method.lower(),
                        response.headers["access-control-allow-methods"].lower(),
                    )

    def test_unlisted_origin_is_not_allowed(self):
        response = self.client.options(
            "/health",
            headers={
                "Origin": "http://example.com",
                "Access-Control-Request-Method": "GET",
            },
        )

        self.assertNotIn("access-control-allow-origin", response.headers)

    def test_security_headers_are_present_on_responses(self):
        response = self.client.get("/health")

        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        self.assertEqual(response.headers["x-frame-options"], "DENY")
        self.assertEqual(
            response.headers["referrer-policy"],
            "strict-origin-when-cross-origin",
        )

    def test_cors_defaults_to_explicit_local_frontend_origins(self):
        with patch.dict(os.environ, {"CORS_ORIGINS": ""}):
            settings = Settings.from_environment()

        self.assertEqual(settings.cors_origins, LOCAL_FRONTEND_ORIGINS)

    def test_wildcard_origin_configuration_is_rejected(self):
        with patch.dict(os.environ, {"CORS_ORIGINS": "*"}):
            with self.assertRaisesRegex(ValueError, "explicit origins"):
                Settings.from_environment()


if __name__ == "__main__":
    unittest.main()
