from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.schemas.doctor import DoctorOut, DoctorRegisterRequest


class EmailCodeRequest(BaseModel):
    email: EmailStr


class EmailCodeSent(BaseModel):
    expires_in: int
    resend_in: int


class EmailCodeVerify(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")


class EmailTokenOut(BaseModel):
    email_token: str


class SignupMfaRequest(BaseModel):
    email_token: str


class MfaSetupOut(BaseModel):
    secret: str
    uri: str
    qr_code: str
    setup_token: str


class MfaConfirmRequest(BaseModel):
    setup_token: str
    code: str = Field(max_length=10)


class MfaTokenOut(BaseModel):
    mfa_token: str


class DoctorSignupRequest(DoctorRegisterRequest):
    email_token: str
    mfa_token: str


class DoctorSignupOut(BaseModel):
    doctor: DoctorOut
    backup_codes: list[str]


class MfaChallenge(BaseModel):
    mfa_required: Literal[True] = True
    mfa_token: str


class LoginMfaRequest(BaseModel):
    mfa_token: str
    code: str = Field(max_length=20)


class MfaStatus(BaseModel):
    enabled: bool
    required: bool
    backup_codes_left: int


class CodeRequest(BaseModel):
    code: str = Field(max_length=20)


class MfaDisableRequest(CodeRequest):
    password: str = Field(max_length=128)


class BackupCodesOut(BaseModel):
    backup_codes: list[str]
