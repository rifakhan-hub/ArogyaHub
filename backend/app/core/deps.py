from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import read_token
from app.db.session import SessionLocal
from app.models import Doctor, Pharmacy, Role, User, VerificationStatus

bearer = HTTPBearer(auto_error=False)


def get_db():
    with SessionLocal() as db:
        yield db


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    user_id = read_token(credentials.credentials, "access") if credentials else None
    user = db.get(User, user_id) if user_id else None
    if not user:
        raise AppError(401, "UNAUTHENTICATED", "Your session has ended. Log in again.")
    if not user.is_active:
        raise AppError(403, "ACCOUNT_BLOCKED", "This account is blocked. Contact support.")
    return user


def require_role(role: Role):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role != role:
            raise AppError(403, "FORBIDDEN", f"Only {role.value}s can do this.")
        return user

    return checker


require_admin = require_role(Role.ADMIN)
require_doctor = require_role(Role.DOCTOR)
require_patient = require_role(Role.PATIENT)
require_pharmacy = require_role(Role.PHARMACY)


def current_doctor(user: User = Depends(require_doctor), db: Session = Depends(get_db)) -> Doctor:
    doctor = db.scalar(select(Doctor).where(Doctor.user_id == user.id))
    if not doctor:
        raise AppError(404, "NO_DOCTOR_PROFILE", "Finish your doctor profile so an admin can review it.")
    if settings.MFA_REQUIRED_FOR_DOCTORS and not user.mfa_enabled:
        raise AppError(403, "MFA_SETUP_REQUIRED", "Set up an authenticator app to keep your account safe.")
    return doctor


def verified_doctor(doctor: Doctor = Depends(current_doctor)) -> Doctor:
    if doctor.verification_status != VerificationStatus.VERIFIED:
        raise AppError(403, "DOCTOR_NOT_VERIFIED", "An admin has to approve your profile first.")
    return doctor


def current_pharmacy(user: User = Depends(require_pharmacy), db: Session = Depends(get_db)) -> Pharmacy:
    pharmacy = db.scalar(select(Pharmacy).where(Pharmacy.owner_user_id == user.id))
    if not pharmacy:
        raise AppError(404, "NO_PHARMACY_PROFILE", "We could not find your pharmacy profile.")
    return pharmacy


def verified_pharmacy(pharmacy: Pharmacy = Depends(current_pharmacy)) -> Pharmacy:
    if pharmacy.verification_status != VerificationStatus.VERIFIED:
        raise AppError(403, "PHARMACY_NOT_VERIFIED", "An admin has to approve your pharmacy first.")
    return pharmacy
