from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    file_name: str
    file_size: int = Field(ge=0)
    page_count: int | None = Field(default=None, ge=0)
    processing_status: Literal["uploading", "processing", "completed", "failed"]
    processing_error: str | None = None
    created_at: datetime


class SignedUrlResponse(BaseModel):
    signed_url: str
    expires_in: int
