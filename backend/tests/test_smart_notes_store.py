import unittest
from uuid import UUID
from unittest.mock import patch

from app.services import smart_notes_store


class FakeResult:
    def __init__(self, data=None):
        self.data = data or []


class QuerySpy:
    def __init__(self, data=None):
        self.data = data or []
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
    def __init__(self, query):
        self.query = query
        self.table_name = None

    def table(self, name):
        self.table_name = name
        return self.query


class SmartNotesStoreTests(unittest.TestCase):
    def setUp(self):
        self.user_id = UUID("00000000-0000-0000-0000-000000000001")
        self.note_id = UUID("00000000-0000-0000-0000-000000000003")

    def test_list_notes_filters_by_owner(self):
        query = QuerySpy()
        client = FakeClient(query)
        with patch.object(smart_notes_store, "get_admin_client", return_value=client):
            notes = smart_notes_store.list_smart_notes(self.user_id)

        self.assertEqual(notes, [])
        self.assertEqual(client.table_name, "smart_notes")
        self.assertEqual(query.filters, [("user_id", str(self.user_id))])
        self.assertIn(("order", "created_at", True), query.operations)

    def test_read_rename_and_delete_always_filter_by_owner(self):
        query = QuerySpy(data=[{"id": str(self.note_id)}])
        client = FakeClient(query)
        with patch.object(smart_notes_store, "get_admin_client", return_value=client):
            smart_notes_store.get_smart_note(self.user_id, self.note_id)
        self.assertEqual(
            query.filters,
            [("id", str(self.note_id)), ("user_id", str(self.user_id))],
        )

        query = QuerySpy(data=[{"id": str(self.note_id)}])
        client = FakeClient(query)
        with patch.object(smart_notes_store, "get_admin_client", return_value=client):
            smart_notes_store.rename_smart_note(
                self.user_id,
                self.note_id,
                "Updated title",
            )
        self.assertEqual(
            query.filters,
            [("id", str(self.note_id)), ("user_id", str(self.user_id))],
        )
        self.assertIn(("update", {"title": "Updated title"}), query.operations)

        query = QuerySpy()
        client = FakeClient(query)
        with patch.object(smart_notes_store, "get_admin_client", return_value=client):
            smart_notes_store.delete_smart_note(self.user_id, self.note_id)
        self.assertEqual(
            query.filters,
            [("id", str(self.note_id)), ("user_id", str(self.user_id))],
        )
        self.assertIn(("delete",), query.operations)

    def test_create_overwrites_any_supplied_user_id_with_verified_owner(self):
        query = QuerySpy(data=[{"id": str(self.note_id)}])
        client = FakeClient(query)
        with patch.object(smart_notes_store, "get_admin_client", return_value=client):
            result = smart_notes_store.create_smart_note(
                self.user_id,
                {"user_id": "untrusted", "title": "Notes"},
            )

        inserted = next(value for name, value in query.operations if name == "insert")
        self.assertEqual(inserted["user_id"], str(self.user_id))
        self.assertEqual(result["id"], str(self.note_id))


if __name__ == "__main__":
    unittest.main()
