import unittest

from app.services.gemini_study_room import (
    build_system_instruction,
    output_token_budget,
    validate_page_references,
)


class GeminiStudyRoomTests(unittest.TestCase):
    def test_only_cites_pages_present_in_selected_context(self):
        answer, page_references = validate_page_references(
            "The process starts with evaporation [Page 2], not [Page 99].",
            frozenset({2}),
        )

        self.assertEqual(answer, "The process starts with evaporation [Page 2], not.")
        self.assertEqual(page_references, [2])

    def test_removes_duplicate_malformed_and_unsupported_page_references(self):
        answer, page_references = validate_page_references(
            "Supported claim [Page 1] [Page 1]. Unsupported [Page 9]. "
            "Malformed [Pages 1-2] and bare Page 7.",
            frozenset({1}),
        )

        self.assertEqual(
            answer,
            "Supported claim [Page 1]. Unsupported. Malformed and bare.",
        )
        self.assertEqual(page_references, [1])

    def test_answers_adapt_to_explicit_mark_value_without_asking(self):
        self.assertEqual(output_token_budget("Define osmosis for 2 marks"), 240)
        self.assertEqual(output_token_budget("Explain the process for 5-mark answer"), 500)
        self.assertEqual(output_token_budget("Discuss this for 10 marks"), 850)
        self.assertEqual(output_token_budget("What is osmosis?"), 500)

        instruction = build_system_instruction("What is osmosis?", document_grounded=True)
        self.assertIn("Never ask the student how many marks they want", instruction)
        self.assertIn("concise-to-moderate depth", instruction)
        self.assertIn("selected PDF excerpts", instruction)

    def test_instruction_covers_question_specific_answer_structures(self):
        instruction = build_system_instruction(
            "Compare these concepts and explain their process.",
            document_grounded=True,
        )

        self.assertIn("Definition: give the definition first", instruction)
        self.assertIn("Difference or comparison: use a concise Markdown table", instruction)
        self.assertIn("Processes or procedures: use numbered steps", instruction)
        self.assertIn("Multiple questions: answer each part under its own clear heading", instruction)
        self.assertIn("Advantages, disadvantages, features, or applications", instruction)

    def test_general_study_instruction_does_not_require_a_pdf(self):
        instruction = build_system_instruction(
            "Explain gravity",
            document_grounded=False,
        )

        self.assertIn("reliable general knowledge", instruction)
        self.assertIn("No PDF is selected", instruction)


if __name__ == "__main__":
    unittest.main()
