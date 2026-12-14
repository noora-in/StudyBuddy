from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

SmartNoteType = Literal[
    "complete",
    "chapter_summary",
    "important_topics",
    "exam_prep",
    "quick_revision",
]

MAX_SMART_NOTE_TITLE_LENGTH = 200
MAX_SMART_NOTE_CONTENT_LENGTH = 50_000


class SmartNoteGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID
    note_type: SmartNoteType


class SmartNoteGenerationResponse(BaseModel):
    title: str = Field(min_length=1, max_length=MAX_SMART_NOTE_TITLE_LENGTH)
    document_id: UUID
    source_file_name: str
    note_type: SmartNoteType
    content_markdown: str = Field(min_length=1, max_length=MAX_SMART_NOTE_CONTENT_LENGTH)
    page_references: list[int] = Field(default_factory=list, max_length=32)
    is_sampled: bool = False


class SmartNoteCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID
    note_type: SmartNoteType
    title: str = Field(min_length=1, max_length=MAX_SMART_NOTE_TITLE_LENGTH)
    content_markdown: str = Field(
        min_length=1,
        max_length=MAX_SMART_NOTE_CONTENT_LENGTH,
    )

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A note title cannot be blank.")
        return cleaned

    @field_validator("content_markdown")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Notes cannot be empty.")
        return cleaned


class SmartNoteRenameRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=MAX_SMART_NOTE_TITLE_LENGTH)

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A note title cannot be blank.")
        return cleaned


class SmartNoteSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    document_id: UUID | None
    source_file_name: str
    title: str
    note_type: SmartNoteType
    created_at: datetime
    updated_at: datetime


class SmartNoteResponse(SmartNoteSummary):
    content_markdown: str = Field(min_length=1, max_length=MAX_SMART_NOTE_CONTENT_LENGTH)
