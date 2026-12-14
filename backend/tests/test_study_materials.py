import json
import unittest
from unittest.mock import patch
from uuid import UUID

from app.services.study_materials import (
    GeneratedFlashcardsJSON,
    InvalidGeneratedContentError,
    _parse_flashcards_response,
    generate_flashcards,
    generate_quiz,
)


class StudyMaterialsGenerationTests(unittest.TestCase):
    def setUp(self):
        self.settings = object()

    def _provider(self, response):
        return patch(
            "app.services.study_materials.generate_text_with_gemini",
            return_value=response,
        )

    def test_quiz_generation_validates_and_deduplicates_references(self):
        generated = {
            "title": "Cell biology",
            "difficulty": "medium",
            "questions": [
                {
                    "question": "What contains genetic material?",
                    "options": {
                        "A": "Cells",
                        "B": "Rocks",
                        "C": "Clouds",
                        "D": "Light",
                    },
                    "correct_answer": "A",
                    "explanation": "Cells contain genetic material.",
                    "page_references": [1, 1],
                }
            ],
        }
        with self._provider(json.dumps(generated)) as generate:
            quiz = generate_quiz(
                self.settings,
                "biology.pdf",
                "medium",
                1,
                "[Page 1]\nCells contain genetic material.",
                frozenset({1}),
            )

        self.assertEqual(quiz["questions"][0]["page_references"], [1])
        self.assertEqual(quiz["questions"][0]["correct_answer"], "A")
        self.assertEqual(generate.call_args.kwargs["response_mime_type"], "application/json")

    def test_quiz_generation_rejects_bad_citations_wrong_count_and_duplicates(self):
        question = {
            "question": "What contains genetic material?",
            "options": {"A": "Cells", "B": "Rocks", "C": "Clouds", "D": "Light"},
            "correct_answer": "A",
            "explanation": "Cells contain genetic material.",
            "page_references": [9],
        }
        invalid = {
            "title": "Cell biology",
            "difficulty": "medium",
            "questions": [question],
        }
        with self._provider(json.dumps(invalid)):
            with self.assertRaises(InvalidGeneratedContentError):
                generate_quiz(
                    self.settings,
                    "biology.pdf",
                    "medium",
                    1,
                    "[Page 1]\nCells contain genetic material.",
                    frozenset({1}),
                )

        question["page_references"] = []
        duplicate = {
            "title": "Cell biology",
            "difficulty": "medium",
            "questions": [question, dict(question)],
        }
        with self._provider(json.dumps(duplicate)):
            with self.assertRaises(InvalidGeneratedContentError):
                generate_quiz(
                    self.settings,
                    "biology.pdf",
                    "medium",
                    2,
                    "Cell biology",
                    frozenset(),
                )

    def test_flashcard_generation_requires_exact_distinct_count(self):
        response = {
            "title": "Cell revision",
            "cards": [
                {
                    "front": "What contains genetic material?",
                    "back": "Cells.",
                    "page_references": [1],
                }
            ],
        }
        with self._provider(json.dumps(response)) as generate:
            cards = generate_flashcards(
                self.settings,
                "biology.pdf",
                UUID("00000000-0000-0000-0000-000000000001"),
                1,
                "[Page 1]\nCells contain genetic material.",
                frozenset({1}),
            )
        self.assertEqual(
            generate.call_args.kwargs["response_mime_type"],
            "application/json",
        )
        self.assertEqual(generate.call_args.kwargs["max_attempts"], 3)
        self.assertEqual(generate.call_args.args[3], 4_096)
        self.assertEqual(cards["cards"][0]["status"], "needs_revision")
        self.assertEqual(cards["cards"][0]["page_references"], [1])
        self.assertTrue(cards["cards"][0]["id"])

        response["cards"][0]["page_references"] = [5]
        with self._provider(json.dumps(response)):
            with self.assertRaises(InvalidGeneratedContentError):
                generate_flashcards(
                    self.settings,
                    "biology.pdf",
                    UUID("00000000-0000-0000-0000-000000000001"),
                    1,
                    "[Page 1]\nCells contain genetic material.",
                    frozenset({1}),
                )

    def test_flashcard_prompt_discloses_when_document_context_is_sampled(self):
        response = {
            "title": "Cell revision",
            "cards": [
                {
                    "front": "What is a cell?",
                    "back": "The basic unit of life.",
                    "page_references": [],
                }
            ],
        }
        with self._provider(json.dumps(response)) as generate:
            generate_flashcards(
                self.settings,
                "biology.pdf",
                UUID("00000000-0000-0000-0000-000000000001"),
                1,
                "sampled excerpts",
                frozenset(),
                is_sampled=True,
            )

        self.assertIn("excerpts are sampled", generate.call_args.args[2])

    def test_flashcard_parser_accepts_fences_wrappers_and_safe_reference_formats(self):
        response = {
            "title": "Cell revision",
            "cards": [
                {
                    "front": "What is a cell?",
                    "back": "The basic unit of life.",
                    "page_references": ["Page 1"],
                }
            ],
        }
        cases = [
            json.dumps(response),
            f"```json\n{json.dumps(response)}\n```",
            f"Here are the cards:\n{json.dumps({'result': response})}",
            json.dumps({"flashcards": response["cards"], "title": response["title"]}),
            json.dumps(response["cards"]),
        ]

        parsed = [
            _parse_flashcards_response(value, "Fallback title")
            for value in cases
        ]

        self.assertTrue(all(isinstance(value, GeneratedFlashcardsJSON) for value in parsed))
        self.assertEqual([value.cards[0].page_references for value in parsed], [[1]] * len(cases))
        self.assertEqual(parsed[-1].title, "Fallback title")

    def test_flashcard_parser_rejects_malformed_json_missing_fields_and_duplicate_keys(self):
        invalid_responses = [
            '{"title":"Bad","cards": [',
            '{"title":"Bad","cards":[{"front":"Question"}]}',
            '{"title":"First","title":"Second","cards":[]}',
        ]
        for response in invalid_responses:
            with self.subTest(response=response):
                with self.assertRaises(InvalidGeneratedContentError):
                    _parse_flashcards_response(response, "Fallback")

    def test_flashcard_parser_rejects_unexpected_card_fields_and_invalid_reference_types(self):
        invalid_responses = [
            {
                "title": "Cell revision",
                "cards": [
                    {
                        "front": "What is a cell?",
                        "back": "The basic unit of life.",
                        "page_references": [True],
                    }
                ],
            },
            {
                "title": "Cell revision",
                "cards": [
                    {
                        "front": "What is a cell?",
                        "back": "The basic unit of life.",
                        "unexpected": "must not be accepted",
                    }
                ],
            },
        ]
        for response in invalid_responses:
            with self.subTest(response=response):
                with self.assertRaises(InvalidGeneratedContentError) as error:
                    _parse_flashcards_response(json.dumps(response), "Fallback")
                self.assertEqual(error.exception.reason_code, "schema_validation")


if __name__ == "__main__":
    unittest.main()
