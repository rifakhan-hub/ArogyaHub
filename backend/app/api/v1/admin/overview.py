from collections import Counter
from datetime import datetime, time, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents.limiter import limiter
from app.core.config import settings
from app.core.deps import get_db, require_admin
from app.models import (
    Appointment,
    AppointmentStatus,
    AuditEvent,
    Doctor,
    FractureCheck,
    Order,
    OrderStatus,
    Pharmacy,
    ReviewStatus,
    Role,
    User,
    VerificationStatus,
)
from app.models.user import utcnow
from app.schemas.admin_tools import AuditEventOut, OverviewOut
from app.services.slots import IST, ist_date, to_utc

router = APIRouter(prefix="/admin/overview", tags=["admin: overview"], dependencies=[Depends(require_admin)])

CHART_DAYS = 14
OPEN_ORDERS = (OrderStatus.PLACED, OrderStatus.CONFIRMED, OrderStatus.PACKED, OrderStatus.OUT_FOR_DELIVERY)


@router.get("", response_model=OverviewOut)
def overview(db: Session = Depends(get_db)):
    now = utcnow()
    today = ist_date(now)
    today_start = to_utc(datetime.combine(today, time.min, IST))
    week_ago = now - timedelta(days=7)
    month_ago = now - timedelta(days=30)
    chart_start = today_start - timedelta(days=CHART_DAYS - 1)

    def count(query) -> int:
        return db.scalar(select(func.count()).select_from(query.subquery())) or 0

    patients = select(User.id).where(User.role == Role.PATIENT)
    booked = db.execute(
        select(Appointment.start_time, Appointment.status).where(
            Appointment.start_time >= chart_start, Appointment.start_time < today_start + timedelta(days=1)
        )
    ).all()
    per_day = Counter(ist_date(start) for start, status in booked if status != AppointmentStatus.CANCELLED)
    done_per_day = Counter(ist_date(start) for start, status in booked if status == AppointmentStatus.COMPLETED)
    days = [today - timedelta(days=n) for n in range(CHART_DAYS - 1, -1, -1)]
    recent = db.scalars(select(AuditEvent).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(8))

    return OverviewOut(
        people={
            "patients": count(patients),
            "new_patients_7d": count(patients.where(User.created_at >= week_ago)),
            "doctors": count(select(Doctor.id).where(Doctor.verification_status == VerificationStatus.VERIFIED)),
            "pharmacies": count(select(Pharmacy.id).where(Pharmacy.verification_status == VerificationStatus.VERIFIED)),
        },
        attention={
            "doctors_pending": count(select(Doctor.id).where(Doctor.verification_status == VerificationStatus.PENDING)),
            "pharmacies_pending": count(
                select(Pharmacy.id).where(Pharmacy.verification_status == VerificationStatus.PENDING)
            ),
            "orders_waiting": count(select(Order.id).where(Order.status == OrderStatus.PLACED)),
            "ai_unreviewed": count(
                select(FractureCheck.id).where(FractureCheck.review_status == ReviewStatus.UNREVIEWED)
            ),
        },
        appointments={
            "today": per_day[today],
            "upcoming": count(
                select(Appointment.id).where(
                    Appointment.status == AppointmentStatus.SCHEDULED, Appointment.start_time >= now
                )
            ),
            "completed_7d": count(
                select(Appointment.id).where(
                    Appointment.status == AppointmentStatus.COMPLETED, Appointment.start_time >= week_ago
                )
            ),
            "cancelled_7d": count(
                select(Appointment.id).where(
                    Appointment.status == AppointmentStatus.CANCELLED, Appointment.start_time >= week_ago
                )
            ),
        },
        orders={
            "open": count(select(Order.id).where(Order.status.in_(OPEN_ORDERS))),
            "delivered_30d": count(
                select(Order.id).where(Order.status == OrderStatus.DELIVERED, Order.created_at >= month_ago)
            ),
            "revenue_30d": db.scalar(
                select(func.coalesce(func.sum(Order.total), 0)).where(
                    Order.status == OrderStatus.DELIVERED, Order.created_at >= month_ago
                )
            ),
        },
        ai={
            "enabled": settings.AI_SCAN_ENABLED,
            "checks_7d": count(select(FractureCheck.id).where(FractureCheck.created_at >= week_ago)),
            "calls_today": limiter.usage()["last_day"],
            "daily_limit": settings.AI_REQUESTS_PER_DAY,
        },
        daily_appointments=[{"date": d.isoformat(), "booked": per_day[d], "completed": done_per_day[d]} for d in days],
        recent_activity=[AuditEventOut.build(e) for e in recent],
    )
