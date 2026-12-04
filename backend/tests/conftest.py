import re
import time
import zipfile
from datetime import datetime, timedelta
from io import BytesIO

import pyotp
import pytest
from fastapi.testclient import TestClient
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import CTImageStorage, ExplicitVRLittleEndian, generate_uid
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.agents.limiter import limiter
from app.core.config import settings
from app.core.deps import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models import Admin, Doctor, Role, User, VerificationStatus
from app.services import gemini, otp
from app.services.slots import IST

PASSWORD = "test-password-123"
PASSWORD_HASH = hash_password(PASSWORD)


def doctor_profile(licence: str, status: VerificationStatus) -> dict:
    return {
        "specialization": "Dermatology",
        "license_number": licence,
        "council": "Punjab Medical Council",
        "experience_years": 8,
        "consultation_fee": 500,
        "qualifications": "MBBS, MD",
        "verification_status": status,
    }


@pytest.fixture(autouse=True)
def uploads(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "")
    monkeypatch.setattr(settings, "MFA_REQUIRED_FOR_DOCTORS", False)
    monkeypatch.setattr(gemini, "pause", lambda seconds: None)
    limiter.reset()
    monkeypatch.setattr(settings, "SMTP_HOST", "")
    return tmp_path / "uploads"


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(otp, "send_email", lambda to, subject, body: sent.append({"to": to, "body": body}))
    return sent


@pytest.fixture
def session():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(engine)

    with TestSession() as db:
        admin = User(name="Admin", email="admin@test.in", role=Role.ADMIN, password_hash=PASSWORD_HASH)
        priya = User(
            name="Priya Sharma",
            email="priya@test.in",
            phone="+919800000001",
            role=Role.PATIENT,
            password_hash=PASSWORD_HASH,
        )
        rahul = User(name="Rahul Verma", email="rahul@test.in", city="Delhi", role=Role.PATIENT)
        mehta = User(name="Dr. Anjali Mehta", email="mehta@test.in", role=Role.DOCTOR, password_hash=PASSWORD_HASH)
        kapoor = User(name="Dr. Ravi Kapoor", email="kapoor@test.in", role=Role.DOCTOR, password_hash=PASSWORD_HASH)
        db.add_all([admin, priya, rahul, mehta, kapoor])
        db.flush()
        db.add_all(
            [
                Admin(user_id=admin.id),
                Doctor(user_id=mehta.id, **doctor_profile("PMC-1001", VerificationStatus.PENDING)),
                Doctor(user_id=kapoor.id, **doctor_profile("PMC-2002", VerificationStatus.VERIFIED)),
            ]
        )
        db.commit()

    def test_db():
        with TestSession() as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    yield TestSession
    app.dependency_overrides.clear()


@pytest.fixture
def client(session):
    return TestClient(app)


def logged_in(email: str) -> TestClient:
    client = TestClient(app)
    client.headers["Authorization"] = f"Bearer {login(client, email).json()['access_token']}"
    return client


@pytest.fixture
def admin(session):
    return logged_in("admin@test.in")


@pytest.fixture
def doctor(session):
    return logged_in("mehta@test.in")


@pytest.fixture
def verified(session):
    return logged_in("kapoor@test.in")


@pytest.fixture
def patient(session):
    return logged_in("priya@test.in")


def login(client, email, password=PASSWORD):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def last_code(outbox) -> str:
    return re.search(r"\d{6}", outbox[-1]["body"]).group(0)


def verify_email(client, outbox, email: str) -> str:
    client.post("/api/v1/auth/email-code", json={"email": email})
    res = client.post("/api/v1/auth/email-code/verify", json={"email": email, "code": last_code(outbox)})
    return res.json()["email_token"]


def next_code(secret: str) -> str:
    return pyotp.TOTP(secret).at(time.time() + 30)


def doctor_tokens(client, outbox, email: str) -> tuple[dict, str]:
    email_token = verify_email(client, outbox, email)
    setup = client.post("/api/v1/auth/register/doctor/mfa", json={"email_token": email_token}).json()
    code = pyotp.TOTP(setup["secret"]).now()
    body = {"setup_token": setup["setup_token"], "code": code}
    mfa_token = client.post("/api/v1/auth/register/doctor/mfa/verify", json=body).json()["mfa_token"]
    return {"email_token": email_token, "mfa_token": mfa_token}, setup["secret"]


def tomorrow_ist():
    return (datetime.now(IST) + timedelta(days=1)).date()


def open_morning_hours(doctor_client, day):
    body = {"day_of_week": day.weekday(), "start_time": "09:00", "end_time": "12:00", "slot_minutes": 30}
    return doctor_client.post("/api/v1/doctors/me/availability", json=body)


def kapoor_id(client):
    return client.get("/api/v1/doctors", params={"q": "kapoor"}).json()["items"][0]["id"]


def book_first_slot(patient_client, doctor_client):
    day = tomorrow_ist()
    open_morning_hours(doctor_client, day)
    doctor_id = kapoor_id(patient_client)
    slot = patient_client.get(f"/api/v1/doctors/{doctor_id}/slots", params={"date": day.isoformat()}).json()[0]
    return patient_client.post(
        "/api/v1/appointments", json={"doctor_id": doctor_id, "start_time": slot["start"], "reason": "Skin rash"}
    )


def make_dicom(study_uid=None, series_uid=None, series_number=1, instance_number=1) -> bytes:
    meta = FileMetaDataset()
    meta.MediaStorageSOPClassUID = CTImageStorage
    meta.MediaStorageSOPInstanceUID = generate_uid()
    meta.TransferSyntaxUID = ExplicitVRLittleEndian
    ds = FileDataset("scan.dcm", {}, file_meta=meta, preamble=b"\0" * 128)
    ds.SOPClassUID = CTImageStorage
    ds.SOPInstanceUID = meta.MediaStorageSOPInstanceUID
    ds.StudyInstanceUID = study_uid or generate_uid()
    ds.SeriesInstanceUID = series_uid or generate_uid()
    ds.StudyDate = "20260110"
    ds.StudyDescription = "CT Chest"
    ds.SeriesDescription = f"Series {series_number}"
    ds.Modality = "CT"
    ds.BodyPartExamined = "CHEST"
    ds.SeriesNumber = series_number
    ds.InstanceNumber = instance_number
    ds.Rows = 2
    ds.Columns = 2
    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = "MONOCHROME2"
    ds.BitsAllocated = 8
    ds.BitsStored = 8
    ds.HighBit = 7
    ds.PixelRepresentation = 0
    ds.PixelData = bytes(4)
    out = BytesIO()
    ds.save_as(out, enforce_file_format=True)
    return out.getvalue()


def make_zip(files: dict[str, bytes]) -> bytes:
    out = BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    return out.getvalue()
