from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MAX_QUESTION_LENGTH = 1_000
MAX_HISTORY_MESSAGES = 8
MAX_HISTORY_MESSAGE_LENGTH = 3_000


class StudyRoomHistoryMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_HISTORY_MESSAGE_LENGTH)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Conversation messages cannot be blank.")
        return cleaned


class StudyRoomQuestionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID | None = None
    question: str = Field(min_length=1, max_length=MAX_QUESTION_LENGTH)
    history: list[StudyRoomHistoryMessage] = Field(
        default_factory=list,
        max_length=MAX_HISTORY_MESSAGES,
    )

    @field_validator("question")
    @classmethod
    def question_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Enter a question about the selected document.")
        return cleaned

    @model_validator(mode="after")
    def history_must_contain_complete_turns(self) -> "StudyRoomQuestionRequest":
        if len(self.history) % 2:
            raise ValueError("Conversation history must contain complete turns.")
        for index, message in enumerate(self.history):
            expected_role = "user" if index % 2 == 0 else "assistant"
            if message.role != expected_role:
                raise ValueError("Conversation history is not in chronological order.")
        return self


class StudyRoomAnswerResponse(BaseModel):
    answer: str = Field(min_length=1, max_length=5_000)
    page_references: list[int] = Field(default_factory=list, max_length=8)
