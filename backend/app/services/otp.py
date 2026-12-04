import hashlib
import hmac
import secrets
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.models.security import EmailCode
from app.models.user import utcnow
from app.services.mailer import send_email

CODE_MINUTES = 10
RESEND_SECONDS = 60
MAX_ATTEMPTS = 5


def digest(value: str) -> str:
    return hmac.new(settings.JWT_SECRET.encode(), value.encode(), hashlib.sha256).hexdigest()


def latest_code(db: Session, email: str, purpose: str) -> EmailCode | None:
    return db.scalar(
        select(EmailCode)
        .where(EmailCode.email == email, EmailCode.purpose == purpose, EmailCode.used_at.is_(None))
        .order_by(EmailCode.id.desc())
    )


def send_code(db: Session, email: str, purpose: str) -> None:
    now = utcnow()
    last = latest_code(db, email, purpose)
    if last and (now - last.created_at).total_seconds() < RESEND_SECONDS:
        wait = RESEND_SECONDS - int((now - last.created_at).total_seconds())
        raise AppError(429, "CODE_RECENTLY_SENT", f"We just sent a code. You can ask for a new one in {wait} seconds.")

    code = f"{secrets.randbelow(1_000_000):06d}"
    db.execute(
        update(EmailCode)
        .where(EmailCode.email == email, EmailCode.purpose == purpose, EmailCode.used_at.is_(None))
        .values(used_at=now)
    )
    db.add(
        EmailCode(
            email=email,
            purpose=purpose,
            code_hash=digest(f"{email}:{code}"),
            expires_at=now + timedelta(minutes=CODE_MINUTES),
        )
    )
    db.commit()
    send_email(
        email,
        f"{code} is your AarogyaHub verification code",
        f"Your AarogyaHub verification code is {code}.\n\n"
        f"It expires in {CODE_MINUTES} minutes. If you didn't ask for it, you can ignore this email.",
    )


def check_code(db: Session, email: str, purpose: str, code: str) -> None:
    entry = latest_code(db, email, purpose)
    if not entry or entry.expires_at < utcnow():
        raise AppError(410, "CODE_EXPIRED", "This code has expired. Ask for a new one.")
    if entry.attempts >= MAX_ATTEMPTS:
        raise AppError(429, "TOO_MANY_ATTEMPTS", "Too many wrong codes. Ask for a new one.")

    if not hmac.compare_digest(entry.code_hash, digest(f"{email}:{code}")):
        entry.attempts += 1
        db.commit()
        left = MAX_ATTEMPTS - entry.attempts
        raise AppError(400, "WRONG_CODE", f"That code isn't right. {left} {'try' if left == 1 else 'tries'} left.")

    entry.used_at = utcnow()
    db.commit()
