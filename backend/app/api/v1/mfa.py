from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user, get_db
from app.core.errors import AppError
from app.core.security import create_purpose_token, read_purpose_token, verify_password
from app.models import Role, User
from app.schemas.security import (
    BackupCodesOut,
    CodeRequest,
    MfaConfirmRequest,
    MfaDisableRequest,
    MfaSetupOut,
    MfaStatus,
)
from app.services import mfa

router = APIRouter(prefix="/auth/mfa", tags=["auth"])

SETUP_MINUTES = 15


def is_required(user: User) -> bool:
    return user.role == Role.DOCTOR and settings.MFA_REQUIRED_FOR_DOCTORS


def must_be_on(user: User) -> None:
    if not user.mfa_enabled:
        raise AppError(409, "MFA_OFF", "Two-step sign-in is not turned on.")


@router.get("", response_model=MfaStatus)
def mfa_status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    left = mfa.backup_codes_left(db, user) if user.mfa_enabled else 0
    return MfaStatus(enabled=user.mfa_enabled, required=is_required(user), backup_codes_left=left)


@router.post("/setup", response_model=MfaSetupOut)
def start_setup(user: User = Depends(get_current_user)):
    if user.mfa_enabled:
        raise AppError(409, "MFA_ALREADY_ON", "Two-step sign-in is already on.")
    secret = mfa.new_secret()
    token = create_purpose_token("mfa_setup", {"sub": str(user.id), "secret": mfa.encrypt(secret)}, SETUP_MINUTES)
    return MfaSetupOut(**mfa.setup_details(secret, user.email), setup_token=token)


@router.post("/enable", response_model=BackupCodesOut)
def enable(body: MfaConfirmRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    claims = read_purpose_token(body.setup_token, "mfa_setup")
    if not claims or claims["sub"] != str(user.id):
        raise AppError(400, "SETUP_EXPIRED", "This setup has expired. Start again to get a new QR code.")
    if user.mfa_enabled:
        raise AppError(409, "MFA_ALREADY_ON", "Two-step sign-in is already on.")

    secret = mfa.decrypt(claims["secret"])
    step = mfa.check_setup_code(secret, body.code)
    codes = mfa.enable(db, user, secret, step)
    db.commit()
    return BackupCodesOut(backup_codes=codes)


@router.post("/disable", status_code=204)
def disable(body: MfaDisableRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if is_required(user):
        raise AppError(403, "MFA_REQUIRED", "Doctors have to keep two-step sign-in on.")
    must_be_on(user)
    if not verify_password(body.password, user.password_hash):
        raise AppError(400, "WRONG_PASSWORD", "That password isn't right.")

    mfa.verify_user_code(db, user, body.code)
    mfa.disable(db, user)
    db.commit()


@router.post("/backup-codes", response_model=BackupCodesOut)
def replace_backup_codes(body: CodeRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    must_be_on(user)
    mfa.verify_user_code(db, user, body.code)
    codes = mfa.new_backup_codes(db, user)
    db.commit()
    return BackupCodesOut(backup_codes=codes)
