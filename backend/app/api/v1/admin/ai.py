import json
from collections import Counter
from datetime import timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.agents.fracture import PROMPT_VERSION
from app.agents.limiter import limiter
from app.core.config import settings
from app.core.deps import get_db, require_admin
from app.core.errors import AppError
from app.db.pagination import paginate
from app.models import AiCall, FractureCheck, Report, ReviewStatus, Role, User, Verdict
from app.models.user import utcnow
from app.schemas.admin_tools import AiCheckRow, AiSummaryOut, EvalRunOut
from app.schemas.common import Page
from app.schemas.scan_ai import FractureCheckOut
from app.services import audit
from app.services.slots import ist_date

router = APIRouter(prefix="/admin/ai", tags=["admin: ai"], dependencies=[Depends(require_admin)])

EVAL_RESULTS = Path(__file__).resolve().parents[4] / "evals" / "results"
OVERDUE_HOURS = 48


@router.get("/summary", response_model=AiSummaryOut)
def summary(days: int = Query(7, ge=1, le=90), db: Session = Depends(get_db)):
    now = utcnow()
    since = now - timedelta(days=days)
    checks = db.scalars(select(FractureCheck).where(FractureCheck.created_at >= since)).all()
    calls = db.scalars(select(AiCall).where(AiCall.created_at >= since)).all()
    overdue = db.scalar(
        select(func.count()).where(
            FractureCheck.review_status == ReviewStatus.UNREVIEWED,
            FractureCheck.created_at < now - timedelta(hours=OVERDUE_HOURS),
        )
    )

    answered = [c for c in checks if c.model_calls > 0]
    reviews = Counter(c.review_status.value for c in checks)
    decided = reviews["agreed"] + reviews["disagreed"]
    outcomes = Counter(c.outcome for c in calls)
    day_list = [ist_date(now) - timedelta(days=n) for n in range(days - 1, -1, -1)]
    check_days = Counter(ist_date(c.created_at) for c in checks)
    call_days = Counter(ist_date(c.created_at) for c in calls)
    error_days = Counter(ist_date(c.created_at) for c in calls if c.outcome != "ok")

    return AiSummaryOut(
        days=days,
        enabled=settings.AI_SCAN_ENABLED,
        model=settings.GEMINI_MODEL,
        prompt_version=PROMPT_VERSION,
        limits={
            "per_minute": settings.AI_REQUESTS_PER_MINUTE,
            "per_day": settings.AI_REQUESTS_PER_DAY,
            "patient_checks_per_day": settings.AI_PATIENT_CHECKS_PER_DAY,
            "thinking_budget": settings.AI_THINKING_BUDGET,
        },
        usage=limiter.usage(),
        checks={
            "total": len(checks),
            "by_patients": sum(c.requester.role == Role.PATIENT for c in checks),
            "by_doctors": sum(c.requester.role == Role.DOCTOR for c in checks),
            "avg_model_calls": average([c.model_calls for c in answered], 2),
            "avg_tokens": average([c.total_tokens for c in answered]),
            "avg_latency_ms": average([c.latency_ms for c in answered]),
            "zoom_rate": rate(sum(c.model_calls > 1 for c in answered), len(answered)),
        },
        verdicts={v.value: sum(c.verdict == v for c in checks) for v in Verdict},
        reviews={
            "unreviewed": reviews["unreviewed"],
            "agreed": reviews["agreed"],
            "disagreed": reviews["disagreed"],
            "agreement_rate": rate(reviews["agreed"], decided),
            "overdue": overdue,
        },
        flags=dict(Counter(f for c in checks for f in c.result.get("flags", [])).most_common(10)),
        calls={
            "total": len(calls),
            "ok": outcomes["ok"],
            "rate_limited": outcomes["rate_limited"],
            "error": outcomes["error"],
            "error_rate": rate(len(calls) - outcomes["ok"], len(calls)),
            "tokens": sum(c.prompt_tokens + c.output_tokens + c.thinking_tokens for c in calls),
            "avg_latency_ms": average([c.latency_ms for c in calls if c.outcome == "ok"]),
        },
        daily=[
            {"date": d.isoformat(), "checks": check_days[d], "calls": call_days[d], "errors": error_days[d]}
            for d in day_list
        ],
    )


@router.get("/checks", response_model=Page[AiCheckRow])
def list_checks(
    q: str | None = None,
    verdict: Verdict | None = None,
    review: ReviewStatus | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(FractureCheck).join(Report, Report.id == FractureCheck.report_id)
    if q:
        q = q.strip()
        patients = select(User.id).where(User.name.icontains(q))
        query = query.where(or_(Report.title.icontains(q), Report.patient_id.in_(patients)))
    if verdict:
        query = query.where(FractureCheck.verdict == verdict)
    if review:
        query = query.where(FractureCheck.review_status == review)
    query = query.order_by(FractureCheck.created_at.desc(), FractureCheck.id.desc())

    checks, total = paginate(db, query, page, page_size)
    reports = {
        r.id: (r.title, name)
        for r, name in db.execute(
            select(Report, User.name)
            .join(User, User.id == Report.patient_id)
            .where(Report.id.in_({c.report_id for c in checks}))
        ).all()
    }
    rows = [AiCheckRow.build(c, *reports[c.report_id]) for c in checks]
    return Page(items=rows, total=total, page=page, page_size=page_size)


@router.get("/checks/{check_id}", response_model=FractureCheckOut)
def get_check(check_id: int, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    check = db.get(FractureCheck, check_id)
    if not check:
        raise AppError(404, "NOT_FOUND", "We could not find that AI check.")
    audit.record(
        db, admin, "ai.check_viewed", "fracture_check", check.id, f"Viewed AI fracture check #{check.id}", None, request
    )
    db.commit()
    return FractureCheckOut.build(check, admin)


@router.get("/evals", response_model=list[EvalRunOut])
def eval_runs():
    if not EVAL_RESULTS.is_dir():
        return []
    runs = []
    for path in EVAL_RESULTS.glob("*.json"):
        try:
            run = json.loads(path.read_text(encoding="utf-8"))
            if run.get("dry_run"):
                continue
            gates = run["gates"]
            runs.append(
                EvalRunOut(
                    name=run["name"],
                    model=run["model"],
                    prompt_version=run["prompt_version"],
                    finished_at=run["finished_at"],
                    cases=run["summary"]["cases"],
                    passed=all(g["pass"] for g in gates.values()),
                    gates=gates,
                    summary=run["summary"],
                )
            )
        except (OSError, ValueError, KeyError):
            continue
    return sorted(runs, key=lambda r: r.finished_at, reverse=True)[:10]


def average(values: list[int], digits: int = 0) -> float | None:
    if not values:
        return None
    value = sum(values) / len(values)
    return round(value, digits) if digits else int(value)


def rate(part: int, whole: int) -> float | None:
    return round(part / whole, 3) if whole else None
