from fastapi import APIRouter, Cookie, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    create_purpose_token,
    create_refresh_token,
    hash_password,
    read_purpose_token,
    read_token,
    verify_password,
)
from app.models import Doctor, Patient, Pharmacy, Role, User
from app.models.user import utcnow
from app.schemas.auth import AccountFields, LoginRequest, RegisterRequest, TokenResponse
from app.schemas.doctor import PROFILE_FIELDS, DoctorOut
from app.schemas.pharmacy import PartnerOut, PharmacyRegisterRequest
from app.schemas.security import (
    DoctorSignupOut,
    DoctorSignupRequest,
    EmailCodeRequest,
    EmailCodeSent,
    EmailCodeVerify,
    EmailTokenOut,
    LoginMfaRequest,
    MfaChallenge,
    MfaConfirmRequest,
    MfaSetupOut,
    MfaTokenOut,
    SignupMfaRequest,
)
from app.schemas.user import UserOut
from app.services import audit, mfa, otp

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_NAME = "refresh_token"
COOKIE_PATH = "/api/v1/auth"
SIGNUP = "signup"
EMAIL_TOKEN_MINUTES = 30
SETUP_TOKEN_MINUTES = 15
SIGNUP_MFA_MINUTES = 30
LOGIN_MFA_MINUTES = 5


@router.post("/register", response_model=UserOut, status_code=201)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    user = new_user(db, body, Role.PATIENT)
    db.add(Patient(user=user))
    save(db)
    return UserOut.model_validate(user)


@router.post("/email-code", response_model=EmailCodeSent, status_code=202)
def send_email_code(body: EmailCodeRequest, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise AppError(409, "EMAIL_TAKEN", "An account with this email already exists.")
    otp.send_code(db, email, SIGNUP)
    return EmailCodeSent(expires_in=otp.CODE_MINUTES * 60, resend_in=otp.RESEND_SECONDS)


@router.post("/email-code/verify", response_model=EmailTokenOut)
def verify_email_code(body: EmailCodeVerify, db: Session = Depends(get_db)):
    email = body.email.lower()
    otp.check_code(db, email, SIGNUP, body.code)
    return EmailTokenOut(email_token=create_purpose_token("email", {"email": email}, EMAIL_TOKEN_MINUTES))


@router.post("/register/doctor/mfa", response_model=MfaSetupOut)
def start_doctor_mfa(body: SignupMfaRequest):
    email = verified_email(body.email_token)
    secret = mfa.new_secret()
    claims = {"email": email, "secret": mfa.encrypt(secret)}
    token = create_purpose_token("signup_setup", claims, SETUP_TOKEN_MINUTES)
    return MfaSetupOut(**mfa.setup_details(secret, email), setup_token=token)


@router.post("/register/doctor/mfa/verify", response_model=MfaTokenOut)
def confirm_doctor_mfa(body: MfaConfirmRequest):
    claims = read_purpose_token(body.setup_token, "signup_setup")
    if not claims:
        raise AppError(400, "SETUP_EXPIRED", "This setup has expired. Start again to get a new QR code.")
    step = mfa.check_setup_code(mfa.decrypt(claims["secret"]), body.code)
    kept = {"email": claims["email"], "secret": claims["secret"], "step": step}
    return MfaTokenOut(mfa_token=create_purpose_token("signup_mfa", kept, SIGNUP_MFA_MINUTES))


@router.post("/register/doctor", response_model=DoctorSignupOut, status_code=201)
def register_doctor(body: DoctorSignupRequest, db: Session = Depends(get_db)):
    email = body.email.lower()
    secured = read_purpose_token(body.mfa_token, "signup_mfa")
    if verified_email(body.email_token) != email or not secured or secured["email"] != email:
        raise AppError(400, "VERIFICATION_REQUIRED", "Verify your email and set up your authenticator app first.")

    user = new_user(db, body, Role.DOCTOR)
    if db.scalar(select(Doctor.id).where(Doctor.license_number == body.license_number)):
        raise AppError(409, "LICENSE_TAKEN", "Another doctor has already registered this licence number.")

    user.is_email_verified = True
    doctor = Doctor(user=user, **body.model_dump(include=PROFILE_FIELDS))
    db.add(doctor)
    db.flush()
    codes = mfa.enable(db, user, mfa.decrypt(secured["secret"]), secured["step"])
    save(db)
    return DoctorSignupOut(doctor=DoctorOut.from_doctor(doctor), backup_codes=codes)


@router.post("/register/pharmacy", response_model=PartnerOut, status_code=201)
def register_pharmacy(body: PharmacyRegisterRequest, db: Session = Depends(get_db)):
    user = new_user(db, body, Role.PHARMACY)
    if db.scalar(select(Pharmacy.id).where(Pharmacy.drug_licence_number == body.drug_licence_number)):
        raise AppError(409, "LICENCE_TAKEN", "Another pharmacy has already registered this drug licence number.")

    pharmacy = Pharmacy(owner=user, **body.profile())
    db.add(pharmacy)
    save(db)
    return PartnerOut.build(pharmacy)


@router.post("/login", response_model=TokenResponse | MfaChallenge)
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if not user or not verify_password(body.password, user.password_hash):
        if user and user.role == Role.ADMIN:
            audit.record(db, user, "auth.admin_login_failed", "user", user.id, "Wrong password", None, request)
            db.commit()
        raise AppError(401, "INVALID_CREDENTIALS", "That email and password don't match. Check them and try again.")
    if not user.is_active:
        raise AppError(403, "ACCOUNT_BLOCKED", "This account is blocked. Contact support.")
    if user.mfa_enabled:
        return MfaChallenge(mfa_token=create_purpose_token("login_mfa", {"sub": str(user.id)}, LOGIN_MFA_MINUTES))

    return finish_login(db, user, request, response)


@router.post("/login/mfa", response_model=TokenResponse)
def login_mfa(body: LoginMfaRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    claims = read_purpose_token(body.mfa_token, "login_mfa")
    user = db.get(User, int(claims["sub"])) if claims else None
    if not user or not user.is_active or not user.mfa_enabled:
        raise AppError(401, "MFA_EXPIRED", "Your sign-in timed out. Enter your email and password again.")

    mfa.verify_user_code(db, user, body.code)
    return finish_login(db, user, request, response)


def finish_login(db: Session, user: User, request: Request, response: Response) -> TokenResponse:
    user.last_login_at = utcnow()
    if user.role == Role.ADMIN:
        audit.record(db, user, "auth.admin_login", "user", user.id, "Signed in to the admin portal", None, request)
    db.commit()
    return sign_in(user, response)


@router.post("/refresh", response_model=TokenResponse)
def refresh(response: Response, refresh_token: str | None = Cookie(None), db: Session = Depends(get_db)):
    user_id = read_token(refresh_token, "refresh") if refresh_token else None
    user = db.get(User, user_id) if user_id else None
    if not user or not user.is_active:
        raise AppError(401, "NO_SESSION", "Log in to continue.")
    return sign_in(user, response)


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH)


def verified_email(token: str) -> str:
    claims = read_purpose_token(token, "email")
    if not claims:
        raise AppError(400, "EMAIL_NOT_VERIFIED", "Your email check has expired. Verify your email again.")
    return claims["email"]


def new_user(db: Session, body: AccountFields, role: Role) -> User:
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise AppError(409, "EMAIL_TAKEN", "An account with this email already exists.")
    if body.phone and db.scalar(select(User.id).where(User.phone == body.phone)):
        raise AppError(409, "PHONE_TAKEN", "An account with this phone number already exists.")
    return User(
        name=body.name,
        email=email,
        phone=body.phone,
        city=body.city,
        role=role,
        password_hash=hash_password(body.password),
    )


def save(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "ALREADY_EXISTS", "An account with these details already exists.") from None


def sign_in(user: User, response: Response) -> TokenResponse:
    response.set_cookie(
        COOKIE_NAME,
        create_refresh_token(user),
        max_age=settings.REFRESH_TOKEN_DAYS * 24 * 60 * 60,
        path=COOKIE_PATH,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
    )
    return TokenResponse(access_token=create_access_token(user), user=UserOut.model_validate(user))
