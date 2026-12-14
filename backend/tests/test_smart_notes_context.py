import unittest

from app.services.study_room_context import (
    MAX_FLASHCARD_CONTEXT_CHARS,
    MAX_FLASHCARD_CONTEXT_CHUNKS,
    MAX_SMART_NOTES_CONTEXT_CHARS,
    MAX_SMART_NOTES_CONTEXT_CHUNKS,
    select_flashcards_context,
    select_smart_notes_context,
)


class SmartNotesContextTests(unittest.TestCase):
    def test_selects_all_short_pages_and_keeps_citations(self):
        context = select_smart_notes_context(
            "[[PAGE:1]]\nChapter One introduces cells.\n"
            "[[PAGE:2]]\nChapter Two describes tissues."
        )

        self.assertFalse(context.is_sampled)
        self.assertEqual(context.page_numbers, frozenset({1, 2}))
        self.assertIn("[Page 1]", context.text)
        self.assertIn("[Page 2]", context.text)

    def test_samples_large_documents_across_their_page_range(self):
        extracted_text = "".join(
            f"[[PAGE:{page}]]\n"
            + (f"Content from page {page}. " * 150)
            + "\n"
            for page in range(1, MAX_SMART_NOTES_CONTEXT_CHUNKS + 9)
        )

        context = select_smart_notes_context(extracted_text)

        self.assertTrue(context.is_sampled)
        self.assertLessEqual(len(context.text), MAX_SMART_NOTES_CONTEXT_CHARS)
        self.assertIn(1, context.page_numbers)
        self.assertIn(MAX_SMART_NOTES_CONTEXT_CHUNKS + 8, context.page_numbers)
        self.assertLessEqual(len(context.page_numbers), MAX_SMART_NOTES_CONTEXT_CHUNKS)

    def test_empty_extraction_returns_empty_context(self):
        context = select_smart_notes_context(" \n ")

        self.assertEqual(context.text, "")
        self.assertFalse(context.page_numbers)
        self.assertFalse(context.is_sampled)

    def test_flashcard_context_has_a_smaller_documented_bound(self):
        extracted_text = "".join(
            f"[[PAGE:{page}]]\n"
            + (f"Content from page {page}. " * 150)
            + "\n"
            for page in range(1, MAX_SMART_NOTES_CONTEXT_CHUNKS + 9)
        )

        context = select_flashcards_context(extracted_text)

        self.assertTrue(context.is_sampled)
        self.assertLessEqual(len(context.text), MAX_FLASHCARD_CONTEXT_CHARS)
        self.assertLessEqual(len(context.page_numbers), MAX_FLASHCARD_CONTEXT_CHUNKS)
        self.assertIn(1, context.page_numbers)
        self.assertIn(MAX_SMART_NOTES_CONTEXT_CHUNKS + 8, context.page_numbers)


if __name__ == "__main__":
    unittest.main()
