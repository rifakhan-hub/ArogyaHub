from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents.limiter import limiter
from app.api.v1.dicom import find_scan
from app.core.deps import current_doctor, get_current_user, get_db, require_admin
from app.core.errors import AppError
from app.models import AiCall, Doctor, FractureCheck, ReviewStatus, User
from app.models.user import utcnow
from app.schemas.scan_ai import AiUsageOut, FractureCheckIn, FractureCheckOut, FractureReviewIn
from app.services.scan_check import run_check

router = APIRouter(tags=["ai"])


@router.post("/reports/{report_id}/dicom/fracture-checks", response_model=FractureCheckOut, status_code=201)
def start_check(
    report_id: int,
    body: FractureCheckIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not body.consent:
        raise AppError(400, "CONSENT_REQUIRED", "Agree to send the images to the AI first.")
    report = find_scan(db, report_id, user)
    check, cached = run_check(db, report, user)
    return FractureCheckOut.build(check, user, cached)


@router.get("/reports/{report_id}/dicom/fracture-checks", response_model=list[FractureCheckOut])
def list_checks(report_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    report = find_scan(db, report_id, user)
    checks = db.scalars(
        select(FractureCheck).where(FractureCheck.report_id == report.id).order_by(FractureCheck.id.desc())
    ).all()
    return [FractureCheckOut.build(c, user) for c in checks]


@router.post("/fracture-checks/{check_id}/review", response_model=FractureCheckOut)
def review_check(
    check_id: int,
    body: FractureReviewIn,
    doctor: Doctor = Depends(current_doctor),
    db: Session = Depends(get_db),
):
    check = db.get(FractureCheck, check_id)
    if not check:
        raise AppError(404, "NOT_FOUND", "We could not find that AI check.")
    find_scan(db, check.report_id, doctor.user)
    check.review_status = ReviewStatus.AGREED if body.agree else ReviewStatus.DISAGREED
    check.reviewed_by = doctor.id
    check.doctor_note = body.note
    check.reviewed_at = utcnow()
    db.commit()
    db.refresh(check)
    return FractureCheckOut.build(check, doctor.user)


@router.get("/admin/ai/usage", response_model=AiUsageOut)
def ai_usage(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    since = utcnow() - timedelta(days=1)
    rows = db.execute(
        select(
            AiCall.purpose,
            AiCall.outcome,
            func.count(),
            func.sum(AiCall.prompt_tokens + AiCall.output_tokens + AiCall.thinking_tokens),
            func.avg(AiCall.latency_ms),
        )
        .where(AiCall.created_at >= since)
        .group_by(AiCall.purpose, AiCall.outcome)
    ).all()
    by_purpose = [
        {"purpose": p, "outcome": o, "calls": n, "tokens": int(t or 0), "avg_latency_ms": int(a or 0)}
        for p, o, n, t, a in rows
    ]
    checks = db.scalar(select(func.count()).select_from(FractureCheck).where(FractureCheck.created_at >= since))
    return AiUsageOut(
        limits=limiter.usage(),
        last_24_hours={
            "fracture_checks": checks,
            "model_calls": sum(r["calls"] for r in by_purpose if r["outcome"] == "ok"),
            "tokens": sum(r["tokens"] for r in by_purpose),
        },
        by_purpose=by_purpose,
    )
