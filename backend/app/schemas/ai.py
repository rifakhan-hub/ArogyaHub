from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.models import AiSuggestion, SuggestionKind, SuggestionStatus
from app.schemas.availability import DoctorCard
from app.schemas.common import as_utc, blank_to_none


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class ChatOut(BaseModel):
    reply: str
    urgent: bool
    specialization: str | None
    doctors: list[DoctorCard]
    sources: list[str] = []


class PrescriptionDraftIn(BaseModel):
    symptoms: str | None = Field(default=None, max_length=2000)
    diagnosis: str = Field(min_length=2, max_length=2000)

    @field_validator("symptoms", "diagnosis", mode="before")
    @classmethod
    def strip(cls, value):
        return blank_to_none(value)


class SuggestionOut(BaseModel):
    id: str
    kind: SuggestionKind
    status: SuggestionStatus
    content: dict
    model: str
    doctor_name: str
    created_at: datetime
    reviewed_at: datetime | None

    @field_validator("created_at", "reviewed_at")
    @classmethod
    def utc(cls, value):
        return as_utc(value)

    @classmethod
    def build(cls, suggestion: AiSuggestion) -> "SuggestionOut":
        return cls(
            id=str(suggestion.id),
            kind=suggestion.kind,
            status=suggestion.status,
            content=suggestion.content,
            model=suggestion.model,
            doctor_name=suggestion.doctor.user.name,
            created_at=suggestion.created_at,
            reviewed_at=suggestion.reviewed_at,
        )
