import unittest
from datetime import datetime, timezone
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient

from app.core.constants import MAX_PROFILE_AVATAR_SIZE_BYTES
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app


class ProfileApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.user_id = UUID("00000000-0000-0000-0000-000000000001")
        self.other_user_id = UUID("00000000-0000-0000-0000-000000000002")
        self.user = AuthenticatedUser(id=self.user_id, email="student@example.com")
        app.dependency_overrides[get_current_user] = lambda: self.user

    def tearDown(self):
        app.dependency_overrides.pop(get_current_user, None)

    def _profile_record(self, **overrides):
        record = {
            "id": str(self.user_id),
            "full_name": "Taylor Student",
            "email": "student@example.com",
            "college_name": "North College",
            "degree_program": "Computer Science",
            "department": "Engineering",
            "academic_year": "2nd year",
            "graduation_year": 2028,
            "bio": "Learning every day.",
            "phone_number": None,
            "study_reminders_enabled": True,
            "milestone_summaries_enabled": True,
            "quiet_mode_enabled": False,
            "default_quiz_question_count": 10,
            "default_quiz_difficulty": "Medium",
            "default_flashcard_set_size": 15,
            "daily_study_goal": 20,
            "avatar_path": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        record.update(overrides)
        return record

    def test_fetch_profile_returns_owner_record_and_avatar_url(self):
        record = self._profile_record(
            avatar_path=f"{self.user_id}/e4d154e5-2d12-4a64-a5d1-ae8b99a4866d.png"
        )
        with (
            patch(
                "app.api.routes.profile.profile_store.get_profile",
                return_value=record,
            ) as get_profile,
            patch(
                "app.api.routes.profile.profile_store.create_avatar_signed_url",
                return_value={"signedURL": "https://storage.example/signed-avatar"},
            ) as sign_url,
        ):
            response = self.client.get("/api/profile")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["full_name"], "Taylor Student")
        self.assertEqual(response.json()["college_name"], "North College")
        self.assertTrue(response.json()["study_reminders_enabled"])
        self.assertTrue(response.json()["milestone_summaries_enabled"])
        self.assertFalse(response.json()["quiet_mode_enabled"])
        self.assertEqual(response.json()["default_quiz_question_count"], 10)
        self.assertEqual(response.json()["default_quiz_difficulty"], "Medium")
        self.assertEqual(response.json()["default_flashcard_set_size"], 15)
        self.assertEqual(response.json()["daily_study_goal"], 20)
        self.assertEqual(
            response.json()["avatar_url"],
            "https://storage.example/signed-avatar",
        )
        self.assertNotIn("avatar_path", response.json())
        get_profile.assert_called_once_with(self.user_id)
        sign_url.assert_called_once()

    def test_update_profile_uses_verified_user_and_only_allowed_fields(self):
        updated_record = self._profile_record(
            full_name="Taylor Morgan",
            academic_year="3rd year",
        )
        with patch(
            "app.api.routes.profile.profile_store.update_profile",
            return_value=updated_record,
        ) as update_profile:
            response = self.client.patch(
                "/api/profile",
                json={
                    "full_name": "Taylor Morgan",
                    "academic_year": "3rd year",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["full_name"], "Taylor Morgan")
        self.assertEqual(response.json()["academic_year"], "3rd year")
        update_profile.assert_called_once_with(
            self.user_id,
            {"full_name": "Taylor Morgan", "academic_year": "3rd year"},
        )

    def test_notification_preferences_are_updated_for_the_authenticated_user(self):
        updated_record = self._profile_record(
            study_reminders_enabled=False,
            milestone_summaries_enabled=False,
            quiet_mode_enabled=True,
        )
        with patch(
            "app.api.routes.profile.profile_store.update_profile",
            return_value=updated_record,
        ) as update_profile:
            response = self.client.patch(
                "/api/profile",
                json={
                    "study_reminders_enabled": False,
                    "milestone_summaries_enabled": False,
                    "quiet_mode_enabled": True,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["study_reminders_enabled"])
        self.assertFalse(response.json()["milestone_summaries_enabled"])
        self.assertTrue(response.json()["quiet_mode_enabled"])
        update_profile.assert_called_once_with(
            self.user_id,
            {
                "study_reminders_enabled": False,
                "milestone_summaries_enabled": False,
                "quiet_mode_enabled": True,
            },
        )

    def test_study_preferences_are_read_and_updated_for_the_authenticated_user(self):
        updated_record = self._profile_record(
            default_quiz_question_count=20,
            default_quiz_difficulty="Hard",
            default_flashcard_set_size=10,
            daily_study_goal=30,
        )
        with patch(
            "app.api.routes.profile.profile_store.update_profile",
            return_value=updated_record,
        ) as update_profile:
            response = self.client.patch(
                "/api/profile",
                json={
                    "default_quiz_question_count": 20,
                    "default_quiz_difficulty": "Hard",
                    "default_flashcard_set_size": 10,
                    "daily_study_goal": 30,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["default_quiz_question_count"], 20)
        self.assertEqual(response.json()["default_quiz_difficulty"], "Hard")
        self.assertEqual(response.json()["default_flashcard_set_size"], 10)
        self.assertEqual(response.json()["daily_study_goal"], 30)
        update_profile.assert_called_once_with(
            self.user_id,
            {
                "default_quiz_question_count": 20,
                "default_quiz_difficulty": "Hard",
                "default_flashcard_set_size": 10,
                "daily_study_goal": 30,
            },
        )

    def test_profile_update_rejects_invalid_values_and_user_supplied_ids(self):
        invalid_requests = [
            {"full_name": "  "},
            {"graduation_year": 1940},
            {"study_reminders_enabled": "true"},
            {"milestone_summaries_enabled": 1},
            {"quiet_mode_enabled": []},
            {"quiet_mode_enabled": None},
            {"default_quiz_question_count": 4},
            {"default_quiz_question_count": "10"},
            {"default_quiz_question_count": 10.0},
            {"default_quiz_question_count": True},
            {"default_quiz_difficulty": "medium"},
            {"default_quiz_difficulty": "Extreme"},
            {"default_quiz_difficulty": None},
            {"default_flashcard_set_size": 25},
            {"daily_study_goal": 15},
            {"daily_study_goal": None},
            {"id": str(self.other_user_id), "full_name": "Taylor Student"},
            {"user_id": str(self.other_user_id), "full_name": "Taylor Student"},
        ]
        with patch("app.api.routes.profile.profile_store.update_profile") as update_profile:
            for body in invalid_requests:
                with self.subTest(body=body):
                    response = self.client.patch("/api/profile", json=body)
                    self.assertEqual(response.status_code, 422)
            update_profile.assert_not_called()

    def test_profile_update_rejects_empty_patch(self):
        response = self.client.patch("/api/profile", json={})

        self.assertEqual(response.status_code, 400)

    def test_phone_number_is_normalized_and_saved_unverified(self):
        record = self._profile_record(phone_number="+14155552671")
        with patch(
            "app.api.routes.profile.profile_store.update_profile",
            return_value=record,
        ) as update_profile:
            response = self.client.patch(
                "/api/profile",
                json={"phone_number": "+1 (415) 555-2671"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["phone_number"], "+14155552671")
        update_profile.assert_called_once_with(
            self.user_id,
            {"phone_number": "+14155552671"},
        )

    def test_phone_number_can_be_cleared_and_invalid_values_are_rejected(self):
        cleared_record = self._profile_record(phone_number=None)
        with patch(
            "app.api.routes.profile.profile_store.update_profile",
            return_value=cleared_record,
        ) as update_profile:
            cleared = self.client.patch(
                "/api/profile",
                json={"phone_number": "   "},
            )
        self.assertEqual(cleared.status_code, 200)
        update_profile.assert_called_once_with(self.user_id, {"phone_number": None})

        with patch("app.api.routes.profile.profile_store.update_profile") as invalid_update:
            invalid = self.client.patch(
                "/api/profile",
                json={"phone_number": "not a phone"},
            )
        self.assertEqual(invalid.status_code, 422)
        invalid_update.assert_not_called()

    def test_avatar_upload_validates_image_and_uses_verified_user(self):
        record = self._profile_record(
            avatar_path=f"{self.user_id}/e4d154e5-2d12-4a64-a5d1-ae8b99a4866d.png"
        )
        image_bytes = b"\x89PNG\r\n\x1a\nsmall-image"
        with (
            patch(
                "app.api.routes.profile.profile_store.upload_profile_avatar",
                return_value=record,
            ) as upload_avatar,
            patch(
                "app.api.routes.profile.profile_store.create_avatar_signed_url",
                return_value={"signedUrl": "https://storage.example/avatar"},
            ),
        ):
            response = self.client.post(
                "/api/profile/avatar",
                files={"file": ("profile.png", image_bytes, "image/png")},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["avatar_url"], "https://storage.example/avatar")
        upload_avatar.assert_called_once_with(
            self.user_id,
            image_bytes,
            "image/png",
            "png",
        )

    def test_avatar_upload_rejects_mismatched_or_unsupported_content(self):
        unsupported = self.client.post(
            "/api/profile/avatar",
            files={"file": ("profile.svg", b"<svg></svg>", "image/svg+xml")},
        )
        mismatched = self.client.post(
            "/api/profile/avatar",
            files={"file": ("profile.png", b"\xff\xd8\xffjpeg", "image/png")},
        )

        self.assertEqual(unsupported.status_code, 415)
        self.assertEqual(mismatched.status_code, 415)

    def test_avatar_upload_rejects_files_over_the_size_limit(self):
        contents = b"\x89PNG\r\n\x1a\n" + (
            b"x" * (MAX_PROFILE_AVATAR_SIZE_BYTES - 7)
        )
        with patch(
            "app.api.routes.profile.profile_store.upload_profile_avatar"
        ) as upload_avatar:
            response = self.client.post(
                "/api/profile/avatar",
                files={"file": ("profile.png", contents, "image/png")},
            )

        self.assertEqual(response.status_code, 413)
        upload_avatar.assert_not_called()

    def test_avatar_removal_is_scoped_to_verified_user(self):
        record = self._profile_record(avatar_path=None)
        with patch(
            "app.api.routes.profile.profile_store.remove_profile_avatar",
            return_value=record,
        ) as remove_avatar:
            response = self.client.delete("/api/profile/avatar")

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["avatar_url"])
        remove_avatar.assert_called_once_with(self.user_id)

    def test_profile_avatar_path_cannot_reference_another_user(self):
        record = self._profile_record(
            avatar_path=f"{self.other_user_id}/someone-elses-avatar.png"
        )
        with (
            patch(
                "app.api.routes.profile.profile_store.get_profile",
                return_value=record,
            ),
            patch(
                "app.api.routes.profile.profile_store.create_avatar_signed_url"
            ) as sign_url,
        ):
            response = self.client.get("/api/profile")

        self.assertEqual(response.status_code, 500)
        sign_url.assert_not_called()

    def test_profile_write_and_avatar_routes_require_authentication(self):
        app.dependency_overrides.pop(get_current_user)
        requests = [
            self.client.patch("/api/profile", json={"full_name": "Taylor Student"}),
            self.client.post(
                "/api/profile/avatar",
                files={"file": ("profile.png", b"\x89PNG\r\n\x1a\n", "image/png")},
            ),
            self.client.delete("/api/profile/avatar"),
        ]

        self.assertEqual([response.status_code for response in requests], [401, 401, 401])


if __name__ == "__main__":
    unittest.main()
