from datetime import timedelta

import pytest
from sqlalchemy import select

from app.models import Appointment, AppointmentStatus, Doctor, User
from app.models.user import utcnow
from tests.conftest import book_first_slot, kapoor_id, logged_in

URL = "/api/v1/messages"


def add_appointment(session, patient_email: str, status: AppointmentStatus) -> None:
    with session() as db:
        patient = db.scalar(select(User).where(User.email == patient_email))
        doctor = db.scalar(select(Doctor).join(Doctor.user).where(User.email == "kapoor@test.in"))
        start = utcnow() - timedelta(days=3)
        db.add(
            Appointment(
                patient_id=patient.id,
                doctor_id=doctor.id,
                start_time=start,
                end_time=start + timedelta(minutes=30),
                fee=500,
                status=status,
            )
        )
        db.commit()


def test_no_appointment_no_chat(patient, verified):
    doctor_id = kapoor_id(patient)
    assert patient.get(f"{URL}/contacts").json() == []
    res = patient.post(f"{URL}/{doctor_id}", json={"body": "Hello"})
    assert (res.status_code, res.json()["error"]["code"]) == (404, "NOT_FOUND")


def test_patient_and_doctor_chat_after_booking(patient, verified):
    book_first_slot(patient, verified)
    [doctor] = patient.get(f"{URL}/contacts").json()
    assert (doctor["name"], doctor["detail"], doctor["last_message"]) == ("Dr. Ravi Kapoor", "Dermatology", None)
    assert doctor["attended"] is False

    sent = patient.post(f"{URL}/{doctor['id']}", json={"body": "  Is the rash cream safe?  "})
    assert sent.status_code == 201
    assert (sent.json()["sender"], sent.json()["body"], sent.json()["read"]) == (
        "patient",
        "Is the rash cream safe?",
        False,
    )

    [contact] = verified.get(f"{URL}/contacts").json()
    assert (contact["name"], contact["unread"], contact["last_message"]) == (
        "Priya Sharma",
        1,
        "Is the rash cream safe?",
    )

    thread = verified.get(f"{URL}/{contact['id']}").json()
    assert [m["body"] for m in thread] == ["Is the rash cream safe?"]
    assert verified.get(f"{URL}/contacts").json()[0]["unread"] == 0

    verified.post(f"{URL}/{contact['id']}", json={"body": "Yes, twice a day."})
    thread = patient.get(f"{URL}/{doctor['id']}").json()
    assert [(m["sender"], m["body"], m["read"]) for m in thread] == [
        ("patient", "Is the rash cream safe?", True),
        ("doctor", "Yes, twice a day.", True),
    ]


def test_doctor_can_write_first_to_an_attended_patient(session, patient, verified):
    add_appointment(session, "priya@test.in", AppointmentStatus.COMPLETED)
    [contact] = verified.get(f"{URL}/contacts").json()
    assert contact["attended"] is True

    assert verified.post(f"{URL}/{contact['id']}", json={"body": "How is the rash now?"}).status_code == 201
    [doctor] = patient.get(f"{URL}/contacts").json()
    assert (doctor["unread"], doctor["last_sender"]) == (1, "doctor")


def test_newest_conversation_comes_first(session, verified):
    add_appointment(session, "priya@test.in", AppointmentStatus.COMPLETED)
    add_appointment(session, "rahul@test.in", AppointmentStatus.SCHEDULED)
    rahul = next(c for c in verified.get(f"{URL}/contacts").json() if c["name"] == "Rahul Verma")
    assert rahul["attended"] is False

    verified.post(f"{URL}/{rahul['id']}", json={"body": "See you soon"})
    assert [c["name"] for c in verified.get(f"{URL}/contacts").json()] == ["Rahul Verma", "Priya Sharma"]


def test_other_patients_cannot_join(session, verified):
    add_appointment(session, "priya@test.in", AppointmentStatus.COMPLETED)
    with session() as db:
        db.scalar(select(User).where(User.email == "rahul@test.in")).password_hash = db.scalar(
            select(User).where(User.email == "priya@test.in")
        ).password_hash
        db.commit()
    rahul = logged_in("rahul@test.in")
    doctor_id = kapoor_id(rahul)
    assert rahul.get(f"{URL}/{doctor_id}").status_code == 404
    assert rahul.post(f"{URL}/{doctor_id}", json={"body": "Hi"}).status_code == 404
    assert verified.get(f"{URL}/999").status_code == 404


def test_only_patients_and_approved_doctors(doctor, admin):
    assert doctor.get(f"{URL}/contacts").json()["error"]["code"] == "DOCTOR_NOT_VERIFIED"
    assert admin.get(f"{URL}/contacts").json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize("body", ["", "   ", "x" * 2001])
def test_message_must_have_text(patient, verified, body):
    book_first_slot(patient, verified)
    doctor_id = kapoor_id(patient)
    assert patient.post(f"{URL}/{doctor_id}", json={"body": body}).status_code == 422
