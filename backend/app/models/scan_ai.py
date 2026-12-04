import enum
from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.ai import enum_values
from app.models.doctor import Doctor
from app.models.user import User, utcnow


class Verdict(enum.StrEnum):
    POSSIBLE_FRACTURE = "possible_fracture"
    NO_FRACTURE_SEEN = "no_fracture_seen"
    UNCLEAR = "unclear"
    NOT_XRAY = "not_xray"


class ReviewStatus(enum.StrEnum):
    UNREVIEWED = "unreviewed"
    AGREED = "agreed"
    DISAGREED = "disagreed"


class FractureCheck(Base):
    __tablename__ = "fracture_checks"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id"), index=True)
    requested_by: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    verdict: Mapped[Verdict] = mapped_column(Enum(Verdict, values_callable=enum_values))
    confidence: Mapped[str] = mapped_column(String(10))
    result: Mapped[dict] = mapped_column(JSON)
    image_hash: Mapped[str] = mapped_column(String(64), index=True)
    model: Mapped[str] = mapped_column(String(60))
    prompt_version: Mapped[str] = mapped_column(String(30))
    model_calls: Mapped[int] = mapped_column(default=0)
    total_tokens: Mapped[int] = mapped_column(default=0)
    latency_ms: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    review_status: Mapped[ReviewStatus] = mapped_column(
        Enum(ReviewStatus, values_callable=enum_values), default=ReviewStatus.UNREVIEWED
    )
    reviewed_by: Mapped[int | None] = mapped_column(ForeignKey("doctors.id"))
    doctor_note: Mapped[str | None] = mapped_column(Text)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime)

    requester: Mapped[User] = relationship(lazy="joined")
    reviewer: Mapped[Doctor | None] = relationship(lazy="joined")


class AiCall(Base):
    __tablename__ = "ai_calls"

    id: Mapped[int] = mapped_column(primary_key=True)
    purpose: Mapped[str] = mapped_column(String(40), index=True)
    model: Mapped[str] = mapped_column(String(60))
    outcome: Mapped[str] = mapped_column(String(20))
    error_code: Mapped[str | None] = mapped_column(String(40))
    prompt_tokens: Mapped[int] = mapped_column(default=0)
    output_tokens: Mapped[int] = mapped_column(default=0)
    thinking_tokens: Mapped[int] = mapped_column(default=0)
    latency_ms: Mapped[int] = mapped_column(default=0)
    check_id: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
