import unittest

from app.services.study_room_context import MAX_CONTEXT_CHARS, select_relevant_context


class StudyRoomContextTests(unittest.TestCase):
    def test_selects_relevant_page_and_keeps_its_page_reference(self):
        extracted_text = (
            "[[PAGE:1]]\nThe solar system contains eight planets.\n\n"
            "[[PAGE:2]]\nPhotosynthesis converts sunlight into chemical energy."
        )

        selected = select_relevant_context(extracted_text, "How does photosynthesis use sunlight?")

        self.assertIn("Photosynthesis converts sunlight", selected.text)
        self.assertIn("[Page 2]", selected.text)
        self.assertEqual(selected.page_numbers, frozenset({2}))

    def test_caps_context_and_supports_old_unpaginated_extractions(self):
        extracted_text = "A repeated term " + ("astronomy observations. " * 4_000)

        selected = select_relevant_context(extracted_text, "astronomy observations")

        self.assertLessEqual(len(selected.text), MAX_CONTEXT_CHARS)
        self.assertEqual(selected.page_numbers, frozenset())
        self.assertIn("astronomy observations", selected.text)


if __name__ == "__main__":
    unittest.main()
