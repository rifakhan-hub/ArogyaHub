import enum
from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.doctor import Doctor
from app.models.user import utcnow


class SuggestionKind(enum.StrEnum):
    PRESCRIPTION = "prescription"
    SCAN = "scan"


class SuggestionStatus(enum.StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    REJECTED = "rejected"


def enum_values(e):
    return [m.value for m in e]


class AiSuggestion(Base):
    __tablename__ = "ai_suggestions"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[SuggestionKind] = mapped_column(Enum(SuggestionKind, values_callable=enum_values))
    status: Mapped[SuggestionStatus] = mapped_column(
        Enum(SuggestionStatus, values_callable=enum_values), default=SuggestionStatus.PENDING
    )
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"), index=True)
    appointment_id: Mapped[int | None] = mapped_column(ForeignKey("appointments.id"), index=True)
    report_id: Mapped[int | None] = mapped_column(ForeignKey("reports.id"), index=True)
    content: Mapped[dict] = mapped_column(JSON)
    model: Mapped[str] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime)

    doctor: Mapped[Doctor] = relationship(lazy="joined")
