from app.core.security import hash_password
from app.models import Role, User
from tests.conftest import PASSWORD, doctor_tokens, logged_in, login, next_code

REGISTER = "/api/v1/auth/register/doctor"

NEW_DOCTOR = {
    "name": "Dr. Kavya Rao",
    "email": "Kavya.Rao@Example.com",
    "phone": "+919811113333",
    "city": "Mohali",
    "password": "Strong-pass-123",
    "specialization": "Paediatrics",
    "license_number": "PMC-9090",
    "council": "Punjab Medical Council",
    "experience_years": 7,
    "consultation_fee": 550,
    "qualifications": "MBBS, DCH",
    "bio": "Child health and vaccinations.",
}

PROFILE = {
    key: NEW_DOCTOR[key]
    for key in (
        "specialization",
        "license_number",
        "council",
        "experience_years",
        "consultation_fee",
        "qualifications",
        "bio",
    )
}


def sign_up(client, outbox, changes=None):
    tokens, secret = doctor_tokens(client, outbox, "kavya.rao@example.com")
    return client.post(REGISTER, json={**NEW_DOCTOR, **tokens, **(changes or {})}), secret


def test_register_doctor_creates_a_pending_profile(client, outbox):
    res, _ = sign_up(client, outbox)
    assert res.status_code == 201
    body = res.json()
    assert body["doctor"]["email"] == "kavya.rao@example.com"
    assert body["doctor"]["specialization"] == "Paediatrics"
    assert body["doctor"]["verification_status"] == "pending"
    assert len(body["backup_codes"]) == 8
    assert "password" not in res.text


def test_pending_doctor_can_log_in_and_see_their_status(client, outbox):
    _, secret = sign_up(client, outbox)
    challenge = login(client, "kavya.rao@example.com", "Strong-pass-123").json()
    assert challenge["mfa_required"] is True

    body = {"mfa_token": challenge["mfa_token"], "code": next_code(secret)}
    signed_in = client.post("/api/v1/auth/login/mfa", json=body).json()
    assert signed_in["user"]["mfa_enabled"] is True
    assert signed_in["user"]["is_email_verified"] is True

    me = client.get("/api/v1/doctors/me", headers={"Authorization": f"Bearer {signed_in['access_token']}"})
    assert me.status_code == 200
    assert me.json()["verification_status"] == "pending"
    assert me.json()["license_number"] == "PMC-9090"


def test_register_doctor_rejects_a_used_licence_or_email(client, outbox):
    used_licence, _ = sign_up(client, outbox, {"license_number": "PMC-1001"})
    assert used_licence.json()["error"]["code"] == "LICENSE_TAKEN"

    used_email = client.post("/api/v1/auth/email-code", json={"email": "mehta@test.in"})
    assert used_email.json()["error"]["code"] == "EMAIL_TAKEN"


def test_register_doctor_needs_a_verified_email_and_authenticator(client, outbox):
    missing = client.post(REGISTER, json={**NEW_DOCTOR, "email_token": "x", "mfa_token": "y"})
    assert missing.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"

    other, _ = sign_up(client, outbox, {"email": "someone.else@example.com"})
    assert other.json()["error"]["code"] == "VERIFICATION_REQUIRED"


def test_register_doctor_checks_each_field(client):
    for bad in (
        {"specialization": ""},
        {"license_number": "1"},
        {"experience_years": -1},
        {"consultation_fee": "free"},
        {"qualifications": ""},
        {"password": "short"},
    ):
        res = client.post(REGISTER, json={**NEW_DOCTOR, "email_token": "x", "mfa_token": "y", **bad})
        assert res.status_code == 422, bad


def test_only_doctors_have_a_doctor_profile(patient, client):
    assert patient.get("/api/v1/doctors/me").status_code == 403
    assert client.get("/api/v1/doctors/me").status_code == 401


def test_rejected_doctor_updates_and_goes_back_for_review(doctor, admin):
    doctor_id = doctor.get("/api/v1/doctors/me").json()["id"]
    admin.post(
        f"/api/v1/admin/doctors/{doctor_id}/verify", json={"action": "reject", "reason": "Licence number unreadable"}
    )

    me = doctor.get("/api/v1/doctors/me").json()
    assert me["verification_status"] == "rejected"
    assert me["rejection_reason"] == "Licence number unreadable"

    res = doctor.put("/api/v1/doctors/me", json={**PROFILE, "license_number": "PMC-1001-B"})
    assert res.status_code == 200
    assert res.json()["verification_status"] == "pending"
    assert res.json()["rejection_reason"] is None


def test_profile_update_cannot_take_another_licence(doctor):
    res = doctor.put("/api/v1/doctors/me", json={**PROFILE, "license_number": "PMC-2002"})
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "LICENSE_TAKEN"


def add_doctor_without_profile(session):
    with session() as db:
        db.add(
            User(name="Dr. Old Account", email="old@test.in", role=Role.DOCTOR, password_hash=hash_password(PASSWORD))
        )
        db.commit()
    return logged_in("old@test.in")


def test_doctor_without_a_profile_can_finish_it(session):
    doctor = add_doctor_without_profile(session)

    missing = doctor.get("/api/v1/doctors/me")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NO_DOCTOR_PROFILE"

    res = doctor.put("/api/v1/doctors/me", json={**PROFILE, "license_number": "PMC-7777"})
    assert res.status_code == 200
    assert res.json()["verification_status"] == "pending"
    assert doctor.get("/api/v1/doctors/me").json()["license_number"] == "PMC-7777"


def test_finishing_a_profile_cannot_take_another_licence(session):
    res = add_doctor_without_profile(session).put("/api/v1/doctors/me", json={**PROFILE, "license_number": "PMC-2002"})
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "LICENSE_TAKEN"
