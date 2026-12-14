import unittest
from unittest.mock import Mock, call, patch
from uuid import UUID

from app.services import profile_store


class ProfileStoreTests(unittest.TestCase):
    def setUp(self):
        self.user_id = UUID("00000000-0000-0000-0000-000000000001")
        self.old_path = f"{self.user_id}/old-avatar.png"
        self.client = Mock()
        self.bucket = self.client.storage.from_.return_value

    def test_profile_queries_select_and_update_study_and_notification_preferences_by_user_id(self):
        preferences = {
            "study_reminders_enabled": False,
            "milestone_summaries_enabled": True,
            "quiet_mode_enabled": True,
            "default_quiz_question_count": 20,
            "default_quiz_difficulty": "Hard",
            "default_flashcard_set_size": 10,
            "daily_study_goal": 30,
        }
        record = {"id": str(self.user_id), **preferences}
        query = self.client.table.return_value
        query.select.return_value = query
        query.eq.return_value = query
        query.limit.return_value = query
        query.update.return_value = query
        query.execute.side_effect = [
            Mock(data=[record]),
            Mock(data=[record]),
        ]

        with patch(
            "app.services.profile_store.get_admin_client",
            return_value=self.client,
        ):
            fetched = profile_store.get_profile(self.user_id)
            updated = profile_store.update_profile(self.user_id, preferences)

        self.assertEqual(fetched, record)
        self.assertEqual(updated, record)
        self.client.table.assert_called_with("profiles")
        query.select.assert_any_call(profile_store.PROFILE_COLUMNS)
        query.update.assert_called_once_with(preferences)
        query.eq.assert_has_calls(
            [
                call("id", str(self.user_id)),
                call("id", str(self.user_id)),
            ]
        )
        self.assertIn("study_reminders_enabled", profile_store.PROFILE_COLUMNS)
        self.assertIn("milestone_summaries_enabled", profile_store.PROFILE_COLUMNS)
        self.assertIn("quiet_mode_enabled", profile_store.PROFILE_COLUMNS)
        self.assertIn("default_quiz_question_count", profile_store.PROFILE_COLUMNS)
        self.assertIn("default_quiz_difficulty", profile_store.PROFILE_COLUMNS)
        self.assertIn("default_flashcard_set_size", profile_store.PROFILE_COLUMNS)
        self.assertIn("daily_study_goal", profile_store.PROFILE_COLUMNS)

    def test_avatar_upload_is_stored_in_the_verified_users_folder_and_replaces_old_file(self):
        old_record = {"id": str(self.user_id), "avatar_path": self.old_path}
        updated_record = {"id": str(self.user_id), "avatar_path": "new-path"}
        with (
            patch("app.services.profile_store.get_profile", return_value=old_record),
            patch(
                "app.services.profile_store.update_profile",
                return_value=updated_record,
            ) as update_profile,
            patch("app.services.profile_store.get_admin_client", return_value=self.client),
        ):
            result = profile_store.upload_profile_avatar(
                self.user_id,
                b"image bytes",
                "image/png",
                "png",
            )

        upload_path = self.bucket.upload.call_args.args[0]
        self.assertTrue(upload_path.startswith(f"{self.user_id}/"))
        self.assertTrue(upload_path.endswith(".png"))
        self.assertEqual(update_profile.call_args.args, (self.user_id, {"avatar_path": upload_path}))
        self.bucket.remove.assert_called_once_with([self.old_path])
        self.assertEqual(result, updated_record)

    def test_avatar_removal_clears_the_profile_path_and_removes_only_that_object(self):
        record = {"id": str(self.user_id), "avatar_path": self.old_path}
        updated_record = {"id": str(self.user_id), "avatar_path": None}
        with (
            patch("app.services.profile_store.get_profile", return_value=record),
            patch(
                "app.services.profile_store.update_profile",
                return_value=updated_record,
            ) as update_profile,
            patch("app.services.profile_store.get_admin_client", return_value=self.client),
        ):
            result = profile_store.remove_profile_avatar(self.user_id)

        update_profile.assert_called_once_with(self.user_id, {"avatar_path": None})
        self.bucket.remove.assert_called_once_with([self.old_path])
        self.assertEqual(result, updated_record)

    def test_avatar_removal_is_a_no_op_when_no_picture_is_set(self):
        record = {"id": str(self.user_id), "avatar_path": None}
        with (
            patch("app.services.profile_store.get_profile", return_value=record),
            patch("app.services.profile_store.update_profile") as update_profile,
            patch("app.services.profile_store.get_admin_client") as get_admin_client,
        ):
            result = profile_store.remove_profile_avatar(self.user_id)

        self.assertEqual(result, record)
        update_profile.assert_not_called()
        get_admin_client.assert_not_called()


if __name__ == "__main__":
    unittest.main()
