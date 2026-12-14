import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from app.services import document_store


class QuerySpy:
    def __init__(self):
        self.filters = []

    def select(self, _columns):
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def limit(self, _count):
        return self

    def execute(self):
        return SimpleNamespace(data=[])


class FakeSupabaseClient:
    def __init__(self):
        self.query = QuerySpy()

    def table(self, _table_name):
        return self.query


class DocumentOwnershipTests(unittest.TestCase):
    def test_document_lookup_filters_by_id_and_verified_user_id(self):
        user_id = uuid4()
        document_id = uuid4()
        client = FakeSupabaseClient()

        with patch("app.services.document_store.get_admin_client", return_value=client):
            record = document_store.get_document(user_id, document_id)

        self.assertIsNone(record)
        self.assertEqual(
            client.query.filters,
            [("id", str(document_id)), ("user_id", str(user_id))],
        )

    def test_study_room_document_lookup_filters_by_verified_user_id(self):
        user_id = uuid4()
        document_id = uuid4()
        client = FakeSupabaseClient()

        with patch("app.services.document_store.get_admin_client", return_value=client):
            record = document_store.get_document_for_study_room(user_id, document_id)

        self.assertIsNone(record)
        self.assertEqual(
            client.query.filters,
            [("id", str(document_id)), ("user_id", str(user_id))],
        )


if __name__ == "__main__":
    unittest.main()
