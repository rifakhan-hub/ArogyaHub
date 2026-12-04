import base64
import hashlib
import secrets
from datetime import UTC, datetime, timedelta

import pyotp
import segno
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.models.security import BackupCode
from app.models.user import User, utcnow
from app.services.otp import digest

BACKUP_CODE_COUNT = 8
MAX_FAILS = 5
LOCK_MINUTES = 15


def fernet() -> Fernet:
    key = hashlib.sha256(f"mfa:{settings.JWT_SECRET}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt(secret: str) -> str:
    return fernet().encrypt(secret.encode()).decode()


def decrypt(value: str) -> str:
    try:
        return fernet().decrypt(value.encode()).decode()
    except InvalidToken as err:
        raise AppError(500, "MFA_UNREADABLE", "Your authenticator setup can't be read. Contact support.") from err


def new_secret() -> str:
    return pyotp.random_base32()


def setup_details(secret: str, email: str) -> dict:
    uri = pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=settings.MFA_ISSUER)
    qr = segno.make(uri, error="m").svg_data_uri(scale=5, border=2)
    return {"secret": secret, "uri": uri, "qr_code": qr}


def matching_step(secret: str, code: str) -> int | None:
    code = code.strip().replace(" ", "")
    if not code.isdigit() or len(code) != 6:
        return None
    totp = pyotp.TOTP(secret)
    now = totp.timecode(datetime.now(UTC))
    for step in (now - 1, now, now + 1):
        if secrets.compare_digest(totp.generate_otp(step), code):
            return step
    return None


def check_setup_code(secret: str, code: str) -> int:
    step = matching_step(secret, code)
    if step is None:
        raise AppError(400, "WRONG_CODE", "That code doesn't match. Check the time on your phone and try again.")
    return step


def enable(db: Session, user: User, secret: str, step: int) -> list[str]:
    user.mfa_enabled = True
    user.mfa_secret = encrypt(secret)
    user.mfa_last_step = step
    user.mfa_failed = 0
    user.mfa_locked_until = None
    return new_backup_codes(db, user)


def disable(db: Session, user: User) -> None:
    user.mfa_enabled = False
    user.mfa_secret = None
    user.mfa_last_step = None
    db.execute(delete(BackupCode).where(BackupCode.user_id == user.id))


def new_backup_codes(db: Session, user: User) -> list[str]:
    db.execute(delete(BackupCode).where(BackupCode.user_id == user.id))
    codes = [f"{secrets.token_hex(2)}-{secrets.token_hex(2)}" for _ in range(BACKUP_CODE_COUNT)]
    db.add_all(BackupCode(user_id=user.id, code_hash=digest(f"backup:{user.id}:{code}")) for code in codes)
    return codes


def backup_codes_left(db: Session, user: User) -> int:
    return db.scalar(select(func.count()).where(BackupCode.user_id == user.id, BackupCode.used_at.is_(None)))


def use_backup_code(db: Session, user: User, code: str) -> bool:
    clean = code.strip().lower().replace(" ", "").replace("-", "")
    if len(clean) != 8:
        return False
    entry = db.scalar(
        select(BackupCode).where(
            BackupCode.user_id == user.id,
            BackupCode.used_at.is_(None),
            BackupCode.code_hash == digest(f"backup:{user.id}:{clean[:4]}-{clean[4:]}"),
        )
    )
    if not entry:
        return False
    entry.used_at = utcnow()
    return True


def verify_user_code(db: Session, user: User, code: str) -> None:
    now = utcnow()
    if user.mfa_locked_until and user.mfa_locked_until > now:
        raise AppError(429, "MFA_LOCKED", "Too many wrong codes. Wait 15 minutes, then try again.")

    step = matching_step(decrypt(user.mfa_secret), code)
    fresh = step is not None and (user.mfa_last_step is None or step > user.mfa_last_step)
    if fresh:
        user.mfa_last_step = step
    if fresh or use_backup_code(db, user, code):
        user.mfa_failed = 0
        user.mfa_locked_until = None
        db.commit()
        return

    user.mfa_failed += 1
    if user.mfa_failed >= MAX_FAILS:
        user.mfa_failed = 0
        user.mfa_locked_until = now + timedelta(minutes=LOCK_MINUTES)
    db.commit()
    raise AppError(400, "WRONG_CODE", "That code isn't right. Use the newest code from your authenticator app.")
