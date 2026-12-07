from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.models import FractureCheck, ReviewStatus, Role, User, Verdict
from app.schemas.common import as_utc, blank_to_none

PATIENT_FIELDS = ("verdict", "confidence", "body_region", "image_quality", "patient", "disclaimer", "images_checked")


def patient_view(result: dict) -> dict:
    view = {key: result[key] for key in PATIENT_FIELDS if key in result}
    view["findings"] = [
        {"image": f["image"], "location": f["location"], "box": f["box"]} for f in result.get("findings", [])
    ]
    return view


class FractureCheckIn(BaseModel):
    consent: bool


class FractureReviewIn(BaseModel):
    agree: bool
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note", mode="before")
    @classmethod
    def strip(cls, value):
        return blank_to_none(value)


class FractureCheckOut(BaseModel):
    id: str
    report_id: str
    verdict: Verdict
    confidence: str
    result: dict
    model: str
    prompt_version: str
    model_calls: int
    total_tokens: int
    latency_ms: int
    requested_by_doctor: bool
    created_at: datetime
    review_status: ReviewStatus
    reviewer_name: str | None
    doctor_note: str | None
    reviewed_at: datetime | None
    cached: bool = False

    @field_validator("created_at", "reviewed_at")
    @classmethod
    def utc(cls, value):
        return as_utc(value)

    @classmethod
    def build(cls, check: FractureCheck, viewer: User, cached: bool = False) -> "FractureCheckOut":
        return cls(
            id=str(check.id),
            report_id=str(check.report_id),
            verdict=check.verdict,
            confidence=check.confidence,
            result=patient_view(check.result) if viewer.role == Role.PATIENT else check.result,
            model=check.model,
            prompt_version=check.prompt_version,
            model_calls=check.model_calls,
            total_tokens=check.total_tokens,
            latency_ms=check.latency_ms,
            requested_by_doctor=check.requester.role == Role.DOCTOR,
            created_at=check.created_at,
            review_status=check.review_status,
            reviewer_name=check.reviewer.user.name if check.reviewer else None,
            doctor_note=check.doctor_note,
            reviewed_at=check.reviewed_at,
            cached=cached,
        )


class AiUsageOut(BaseModel):
    limits: dict
    last_24_hours: dict
    by_purpose: list[dict]
