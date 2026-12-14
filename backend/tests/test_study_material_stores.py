import unittest
from unittest.mock import patch
from uuid import UUID

from app.services import flashcard_store, quiz_store


class FakeResult:
    def __init__(self, data):
        self.data = data


class QuerySpy:
    def __init__(self, data):
        self.data = data
        self.filters = []
        self.operations = []

    def select(self, columns):
        self.operations.append(("select", columns))
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def order(self, column, desc=False):
        self.operations.append(("order", column, desc))
        return self

    def limit(self, value):
        self.operations.append(("limit", value))
        return self

    def insert(self, values):
        self.operations.append(("insert", values))
        return self

    def update(self, values):
        self.operations.append(("update", values))
        return self

    def delete(self):
        self.operations.append(("delete",))
        return self

    def execute(self):
        return FakeResult(self.data)


class FakeClient:
    def __init__(self, responses):
        self.responses = responses
        self.queries = []

    def table(self, name):
        query = QuerySpy(self.responses.get(name, []))
        self.queries.append((name, query))
        return query


class StudyMaterialStoreTests(unittest.TestCase):
    def setUp(self):
        self.user_id = UUID("00000000-0000-0000-0000-000000000001")
        self.attempt_id = UUID("00000000-0000-0000-0000-000000000002")
        self.set_id = UUID("00000000-0000-0000-0000-000000000003")

    def test_quiz_reads_and_completion_always_filter_by_owner(self):
        record = {"id": str(self.attempt_id)}
        client = FakeClient(
            {
                "quiz_attempts": [record],
                "quiz_attempt_keys": [
                    {
                        "attempt_id": str(self.attempt_id),
                        "user_id": str(self.user_id),
                        "answer_key": [],
                    }
                ],
            }
        )
        with patch.object(quiz_store, "get_admin_client", return_value=client):
            quiz_store.list_quiz_attempts(self.user_id)
            quiz_store.get_quiz_attempt(self.user_id, self.attempt_id)
            quiz_store.get_quiz_answer_key(self.user_id, self.attempt_id)
            quiz_store.complete_quiz_attempt(
                self.user_id,
                self.attempt_id,
                {"0": "A"},
                1,
                100,
            )
            quiz_store.delete_quiz_attempt(self.user_id, self.attempt_id)

        self.assertEqual(
            [query.filters for table, query in client.queries if table == "quiz_attempts"],
            [
                [("user_id", str(self.user_id)), ("status", "completed")],
                [
                    ("id", str(self.attempt_id)),
                    ("user_id", str(self.user_id)),
                ],
                [
                    ("id", str(self.attempt_id)),
                    ("user_id", str(self.user_id)),
                    ("status", "in_progress"),
                ],
                [
                    ("id", str(self.attempt_id)),
                    ("user_id", str(self.user_id)),
                ],
            ],
        )
        key_query = next(query for table, query in client.queries if table == "quiz_attempt_keys")
        self.assertEqual(
            key_query.filters,
            [
                ("attempt_id", str(self.attempt_id)),
                ("user_id", str(self.user_id)),
            ],
        )

    def test_quiz_answer_key_is_written_only_to_private_table(self):
        client = FakeClient(
            {
                "quiz_attempts": [{"id": str(self.attempt_id), "status": "in_progress"}],
                "quiz_attempt_keys": [],
            }
        )
        answer_key = [{"correct_answer": "B", "explanation": "Server-only."}]
        with patch.object(quiz_store, "get_admin_client", return_value=client):
            quiz_store.create_quiz_attempt(
                self.user_id,
                {
                    "document_id": "doc",
                    "title": "Quiz",
                    "difficulty": "easy",
                    "questions": [{"question": "Q", "options": {}}],
                    "answer_key": answer_key,
                },
            )

        attempt_insert = next(
            values
            for table, query in client.queries
            if table == "quiz_attempts"
            for operation, values in query.operations
            if operation == "insert"
        )
        key_insert = next(
            values
            for table, query in client.queries
            if table == "quiz_attempt_keys"
            for operation, values in query.operations
            if operation == "insert"
        )
        self.assertNotIn("answer_key", attempt_insert)
        self.assertEqual(key_insert["answer_key"], answer_key)
        self.assertEqual(key_insert["user_id"], str(self.user_id))

    def test_flashcard_queries_filter_by_owner(self):
        record = {
            "id": str(self.set_id),
            "cards": [{"id": "c1", "status": "needs_revision"}],
        }
        client = FakeClient({"flashcard_sets": [record]})
        with patch.object(flashcard_store, "get_admin_client", return_value=client):
            flashcard_store.list_flashcard_sets(self.user_id)
            flashcard_store.get_flashcard_set(self.user_id, self.set_id)
            flashcard_store.rename_flashcard_set(self.user_id, self.set_id, "New title")
            flashcard_store.update_flashcard_status(
                self.user_id,
                self.set_id,
                "c1",
                "learned",
            )
            flashcard_store.delete_flashcard_set(self.user_id, self.set_id)

        for table, query in client.queries:
            if table == "flashcard_sets":
                self.assertIn(("user_id", str(self.user_id)), query.filters)


if __name__ == "__main__":
    unittest.main()
