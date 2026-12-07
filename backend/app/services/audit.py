import csv
import io

from fastapi import Request
from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session

from app.models import AuditEvent, User

AREAS = ("auth", "doctor", "patient", "pharmacy", "medicine", "kb", "ai", "audit")
EXPORT_LIMIT = 5000
CSV_COLUMNS = ["time_utc", "actor", "action", "target_type", "target_id", "summary", "ip_address"]


def record(
    db: Session,
    actor: User | None,
    action: str,
    target_type: str,
    target_id: object,
    summary: str,
    details: dict | None = None,
    request: Request | None = None,
) -> None:
    db.add(
        AuditEvent(
            actor_id=actor.id if actor else None,
            actor_name=actor.name if actor else "Unknown",
            action=action,
            target_type=target_type,
            target_id=str(target_id) if target_id is not None else None,
            summary=summary[:300],
            details=details,
            ip_address=request.client.host if request and request.client else None,
        )
    )


def search(q: str | None, area: str | None, since, until) -> Select:
    query = select(AuditEvent)
    if q:
        q = q.strip()
        query = query.where(
            or_(AuditEvent.summary.icontains(q), AuditEvent.actor_name.icontains(q), AuditEvent.target_id == q)
        )
    if area:
        query = query.where(AuditEvent.action.startswith(f"{area}."))
    if since:
        query = query.where(AuditEvent.created_at >= since)
    if until:
        query = query.where(AuditEvent.created_at < until)
    return query.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())


def safe_cell(value: object) -> str:
    text = "" if value is None else str(value)
    return f"'{text}" if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def to_csv(events: list[AuditEvent]) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(CSV_COLUMNS)
    for e in events:
        row = [e.created_at.isoformat(timespec="seconds"), e.actor_name, e.action, e.target_type]
        writer.writerow([safe_cell(v) for v in [*row, e.target_id, e.summary, e.ip_address]])
    return out.getvalue()
