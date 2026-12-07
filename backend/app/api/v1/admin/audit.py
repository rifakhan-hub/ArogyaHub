from datetime import date, datetime, time, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_admin
from app.db.pagination import paginate
from app.models import User
from app.schemas.admin_tools import AuditEventOut
from app.schemas.common import Page
from app.services import audit
from app.services.slots import IST, to_utc

router = APIRouter(prefix="/admin/audit", tags=["admin: audit"], dependencies=[Depends(require_admin)])

Area = Literal[audit.AREAS]


def ist_start(day: date | None) -> datetime | None:
    return to_utc(datetime.combine(day, time.min, IST)) if day else None


def filtered(q: str | None, area: str | None, since: date | None, until: date | None):
    return audit.search(q, area, ist_start(since), ist_start(until + timedelta(days=1)) if until else None)


@router.get("", response_model=Page[AuditEventOut])
def list_events(
    q: str | None = None,
    area: Area | None = None,
    since: date | None = Query(None, alias="from"),
    until: date | None = Query(None, alias="to"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
):
    events, total = paginate(db, filtered(q, area, since, until), page, page_size)
    return Page(items=[AuditEventOut.build(e) for e in events], total=total, page=page, page_size=page_size)


@router.get("/export")
def export_events(
    request: Request,
    q: str | None = None,
    area: Area | None = None,
    since: date | None = Query(None, alias="from"),
    until: date | None = Query(None, alias="to"),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    events = db.scalars(filtered(q, area, since, until).limit(audit.EXPORT_LIMIT)).all()
    filters = {"q": q, "area": area, "from": str(since or ""), "to": str(until or "")}
    audit.record(db, admin, "audit.exported", "audit", None, f"Exported {len(events)} audit events", filters, request)
    db.commit()
    return Response(
        audit.to_csv(events),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="aarogyahub-audit-log.csv"'},
    )
