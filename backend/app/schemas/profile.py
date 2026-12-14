import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    ValidationInfo,
    field_validator,
)


class ProfileResponse(BaseModel):
    id: UUID
    full_name: str
    email: str
    college_name: str | None = None
    degree_program: str | None = None
    department: str | None = None
    academic_year: str | None = None
    graduation_year: int | None = None
    bio: str | None = None
    phone_number: str | None = None
    study_reminders_enabled: bool = True
    milestone_summaries_enabled: bool = True
    quiet_mode_enabled: bool = False
    default_quiz_question_count: int = 10
    default_quiz_difficulty: str = "Medium"
    default_flashcard_set_size: int = 15
    daily_study_goal: int = 20
    avatar_url: str | None = None
    created_at: datetime


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    college_name: str | None = Field(default=None, max_length=160)
    degree_program: str | None = Field(default=None, max_length=120)
    department: str | None = Field(default=None, max_length=120)
    academic_year: str | None = Field(default=None, max_length=40)
    graduation_year: int | None = Field(default=None, ge=1950, le=2100)
    bio: str | None = Field(default=None, max_length=500)
    phone_number: str | None = Field(default=None, max_length=20)
    study_reminders_enabled: StrictBool | None = None
    milestone_summaries_enabled: StrictBool | None = None
    quiet_mode_enabled: StrictBool | None = None
    default_quiz_question_count: StrictInt | None = None
    default_quiz_difficulty: Literal["Easy", "Medium", "Hard"] | None = None
    default_flashcard_set_size: StrictInt | None = None
    daily_study_goal: StrictInt | None = None

    @field_validator(
        "study_reminders_enabled",
        "milestone_summaries_enabled",
        "quiet_mode_enabled",
        mode="before",
    )
    @classmethod
    def notification_preferences_must_not_be_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("Notification preferences must be boolean values.")
        return value

    @field_validator(
        "default_quiz_question_count",
        "default_quiz_difficulty",
        "default_flashcard_set_size",
        "daily_study_goal",
        mode="before",
    )
    @classmethod
    def study_preferences_must_not_be_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("Study preferences must have valid values.")
        return value

    @field_validator(
        "default_quiz_question_count",
        "default_flashcard_set_size",
        "daily_study_goal",
    )
    @classmethod
    def study_preference_number_must_be_allowed(
        cls,
        value: int,
        info: ValidationInfo,
    ) -> int:
        allowed_values = {
            "default_quiz_question_count": {5, 10, 15, 20},
            "default_flashcard_set_size": {10, 15, 20},
            "daily_study_goal": {10, 20, 30},
        }
        if value not in allowed_values[info.field_name]:
            raise ValueError("Choose one of the available study preference options.")
        return value

    @field_validator("full_name")
    @classmethod
    def full_name_must_not_be_blank(cls, value: str | None) -> str:
        if value is None or len(value.strip()) < 2:
            raise ValueError("Full name must contain at least two characters.")
        return value.strip()

    @field_validator(
        "college_name",
        "degree_program",
        "department",
        "academic_year",
        "bio",
        mode="before",
    )
    @classmethod
    def normalize_optional_text(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @field_validator("phone_number", mode="before")
    @classmethod
    def normalize_phone_number(cls, value: object) -> object:
        if isinstance(value, str):
            normalized = re.sub(r"[\s().-]", "", value)
            if not normalized:
                return None
            if not re.fullmatch(r"\+?[1-9][0-9]{6,14}", normalized):
                raise ValueError(
                    "Enter a phone number with 7 to 15 digits, optionally starting with +."
                )
            return normalized
        return value
