from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

QuizDifficulty = Literal["easy", "medium", "hard"]
AnswerChoice = Literal["A", "B", "C", "D"]
FlashcardStatus = Literal["needs_revision", "learned"]

MAX_QUIZ_QUESTIONS = 20
MAX_FLASHCARDS = 50
PageNumber = Annotated[int, Field(strict=True, ge=1)]


class QuizGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID
    difficulty: QuizDifficulty
    question_count: int = Field(ge=1, le=MAX_QUIZ_QUESTIONS)


class QuizOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    A: str = Field(min_length=1, max_length=500)
    B: str = Field(min_length=1, max_length=500)
    C: str = Field(min_length=1, max_length=500)
    D: str = Field(min_length=1, max_length=500)

    @field_validator("A", "B", "C", "D")
    @classmethod
    def option_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Quiz options cannot be blank.")
        return cleaned


class QuizQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=1_000)
    options: QuizOptions
    correct_answer: AnswerChoice
    explanation: str = Field(min_length=1, max_length=2_000)
    page_references: list[PageNumber] = Field(default_factory=list, max_length=32)

    @field_validator("question", "explanation")
    @classmethod
    def text_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Quiz text cannot be blank.")
        return cleaned


class QuizPublicQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=1_000)
    options: QuizOptions
    page_references: list[PageNumber] = Field(default_factory=list, max_length=32)


class QuizResultQuestion(QuizPublicQuestion):
    correct_answer: AnswerChoice
    explanation: str = Field(min_length=1, max_length=2_000)


class QuizGenerationResponse(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    document_id: UUID
    source_file_name: str = Field(min_length=1, max_length=255)
    difficulty: QuizDifficulty
    questions: list[QuizPublicQuestion] = Field(
        min_length=1,
        max_length=MAX_QUIZ_QUESTIONS,
    )
    attempt_id: UUID


class QuizSubmissionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answers: dict[str, AnswerChoice]

    @model_validator(mode="after")
    def answer_indices_must_be_valid(self) -> "QuizSubmissionRequest":
        if any(
            not key.isdigit() or int(key) >= MAX_QUIZ_QUESTIONS
            for key in self.answers
        ):
            raise ValueError("Quiz answers must use question indexes starting at zero.")
        return self


class QuizDraftResponse(QuizGenerationResponse):
    status: Literal["in_progress"] = "in_progress"


class QuizAttemptResponse(BaseModel):
    id: UUID
    document_id: UUID
    source_file_name: str
    title: str
    difficulty: QuizDifficulty
    questions: list[QuizResultQuestion]
    answers: dict[str, AnswerChoice]
    score: int = Field(ge=0)
    percentage: float = Field(ge=0, le=100)
    submitted_at: datetime
    status: Literal["completed"] = "completed"


class FlashcardGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID
    card_count: int = Field(ge=1, le=MAX_FLASHCARDS)


class Flashcard(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    front: str = Field(min_length=1, max_length=500)
    back: str = Field(min_length=1, max_length=2_000)
    page_references: list[PageNumber] = Field(default_factory=list, max_length=32)
    status: FlashcardStatus = "needs_revision"

    @field_validator("id", "front", "back")
    @classmethod
    def text_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Flashcard fields cannot be blank.")
        return cleaned


class FlashcardGenerationResponse(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    document_id: UUID
    source_file_name: str = Field(min_length=1, max_length=255)
    cards: list[Flashcard] = Field(min_length=1, max_length=MAX_FLASHCARDS)


class FlashcardSetSaveRequest(FlashcardGenerationResponse):
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def cards_must_have_unique_ids(self) -> "FlashcardSetSaveRequest":
        ids = [card.id for card in self.cards]
        if len(ids) != len(set(ids)):
            raise ValueError("Flashcard IDs must be unique.")
        if any(card.status != "needs_revision" for card in self.cards):
            raise ValueError("New flashcards must start as needs_revision.")
        return self


class FlashcardSetPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A flashcard set title cannot be blank.")
        return cleaned


class FlashcardProgressRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: FlashcardStatus


class FlashcardSetResponse(FlashcardGenerationResponse):
    id: UUID
    created_at: datetime
    updated_at: datetime


class FlashcardSetSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    document_id: UUID
    source_file_name: str
    title: str
    card_count: int = Field(ge=0)
    learned_count: int = Field(ge=0)
    needs_revision_count: int = Field(ge=0)
    progress_percentage: float = Field(ge=0, le=100)
    cards: list["FlashcardStatusSummary"]
    created_at: datetime
    updated_at: datetime


class FlashcardStatusSummary(BaseModel):
    id: str
    status: FlashcardStatus
