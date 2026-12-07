from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.models import AuditEvent, FractureCheck, KbArticle
from app.schemas.common import as_utc
from app.services.kb import CATEGORIES


class AuditEventOut(BaseModel):
    id: str
    actor_name: str
    action: str
    target_type: str
    target_id: str | None
    summary: str
    details: dict | None
    ip_address: str | None
    created_at: datetime

    @classmethod
    def build(cls, event: AuditEvent) -> "AuditEventOut":
        return cls(
            id=str(event.id),
            actor_name=event.actor_name,
            action=event.action,
            target_type=event.target_type,
            target_id=event.target_id,
            summary=event.summary,
            details=event.details,
            ip_address=event.ip_address,
            created_at=as_utc(event.created_at),
        )


class KbArticleIn(BaseModel):
    title: str = Field(min_length=5, max_length=200)
    category: Literal[CATEGORIES]
    body: str = Field(min_length=20, max_length=5000)

    @field_validator("title", "body", mode="before")
    @classmethod
    def strip(cls, value):
        return value.strip() if isinstance(value, str) else value


class KbArticleOut(BaseModel):
    id: str
    title: str
    category: str
    body: str
    status: str
    updated_by: str | None
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None

    @classmethod
    def build(cls, article: KbArticle) -> "KbArticleOut":
        return cls(
            id=str(article.id),
            title=article.title,
            category=article.category,
            body=article.body,
            status=article.status,
            updated_by=article.editor.name if article.editor else None,
            created_at=as_utc(article.created_at),
            updated_at=as_utc(article.updated_at),
            published_at=as_utc(article.published_at),
        )


class AiCheckRow(BaseModel):
    id: str
    report_id: str
    report_title: str
    patient_name: str
    requested_by_doctor: bool
    verdict: str
    confidence: str
    review_status: str
    reviewer_name: str | None
    flags: list[str]
    model_calls: int
    total_tokens: int
    latency_ms: int
    created_at: datetime

    @classmethod
    def build(cls, check: FractureCheck, title: str, patient: str) -> "AiCheckRow":
        return cls(
            id=str(check.id),
            report_id=str(check.report_id),
            report_title=title,
            patient_name=patient,
            requested_by_doctor=check.requester.role == "doctor",
            verdict=check.verdict,
            confidence=check.confidence,
            review_status=check.review_status,
            reviewer_name=check.reviewer.user.name if check.reviewer else None,
            flags=check.result.get("flags", []),
            model_calls=check.model_calls,
            total_tokens=check.total_tokens,
            latency_ms=check.latency_ms,
            created_at=as_utc(check.created_at),
        )


class AiSummaryOut(BaseModel):
    days: int
    enabled: bool
    model: str
    prompt_version: str
    limits: dict
    usage: dict
    checks: dict
    verdicts: dict[str, int]
    reviews: dict
    flags: dict[str, int]
    calls: dict
    daily: list[dict]


class EvalRunOut(BaseModel):
    name: str
    model: str
    prompt_version: str
    finished_at: str
    cases: int
    passed: bool
    gates: dict
    summary: dict


class OverviewOut(BaseModel):
    people: dict
    attention: dict
    appointments: dict
    orders: dict
    ai: dict
    daily_appointments: list[dict]
    recent_activity: list[AuditEventOut]
