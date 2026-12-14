import unittest
from uuid import UUID

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.rate_limit import (
    InMemorySlidingWindowRateLimiter,
    rate_limit_dependency,
)
from app.core.security import AuthenticatedUser, get_current_user


class RateLimiterTests(unittest.TestCase):
    def test_api_returns_429_and_retry_after_then_reset_allows_requests(self):
        limiter = InMemorySlidingWindowRateLimiter()
        test_app = FastAPI()
        test_user = AuthenticatedUser(
            id=UUID("00000000-0000-0000-0000-000000000001"),
            email="student@example.com",
        )
        test_app.dependency_overrides[get_current_user] = lambda: test_user

        @test_app.get(
            "/limited",
            dependencies=[
                Depends(
                    rate_limit_dependency(
                        "test",
                        limit=2,
                        window_seconds=60,
                        limiter=limiter,
                    )
                )
            ],
        )
        def limited_endpoint():
            return {"status": "ok"}

        client = TestClient(test_app)
        self.assertEqual(client.get("/limited").status_code, 200)
        self.assertEqual(client.get("/limited").status_code, 200)

        limited = client.get("/limited")
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(
            limited.json(),
            {"detail": "Too many requests. Please try again shortly."},
        )
        self.assertGreaterEqual(int(limited.headers["Retry-After"]), 1)

        limiter.reset()
        self.assertEqual(client.get("/limited").status_code, 200)

    def test_ip_fallback_is_available_when_no_user_is_provided(self):
        limiter = InMemorySlidingWindowRateLimiter()
        test_app = FastAPI()
        test_app.dependency_overrides[get_current_user] = lambda: None

        @test_app.get(
            "/limited",
            dependencies=[
                Depends(
                    rate_limit_dependency(
                        "test",
                        limit=1,
                        window_seconds=60,
                        limiter=limiter,
                    )
                )
            ],
        )
        def limited_endpoint():
            return {"status": "ok"}

        client = TestClient(test_app)
        response = client.get("/limited")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(client.get("/limited").status_code, 429)

    def test_sliding_window_expires_events_and_separates_keys(self):
        limiter = InMemorySlidingWindowRateLimiter()

        self.assertIsNone(limiter.check("user:one", 1, 60, now=10))
        self.assertEqual(limiter.check("user:one", 1, 60, now=11), 59)
        self.assertIsNone(limiter.check("user:two", 1, 60, now=11))
        self.assertIsNone(limiter.check("user:one", 1, 60, now=70))


if __name__ == "__main__":
    unittest.main()
