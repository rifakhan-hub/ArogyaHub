from datetime import timedelta

import pyotp
from sqlalchemy import select, update

from app.core.config import settings
from app.models import User
from app.models.user import utcnow
from tests.conftest import PASSWORD, login, next_code

MFA = "/api/v1/auth/mfa"
LOGIN_MFA = "/api/v1/auth/login/mfa"


def turn_on(client) -> tuple[str, list[str]]:
    setup = client.post(f"{MFA}/setup").json()
    assert setup["qr_code"].startswith("data:image/svg+xml")
    assert setup["uri"].startswith("otpauth://totp/AarogyaHub:")
    body = {"setup_token": setup["setup_token"], "code": pyotp.TOTP(setup["secret"]).now()}
    res = client.post(f"{MFA}/enable", json=body)
    assert res.status_code == 200
    return setup["secret"], res.json()["backup_codes"]


def challenge(client, email="priya@test.in") -> str:
    body = login(client, email).json()
    assert body["mfa_required"] is True
    assert "access_token" not in body
    return body["mfa_token"]


def test_patient_can_turn_on_mfa_and_log_in_with_a_code(patient, client):
    assert patient.get(MFA).json() == {"enabled": False, "required": False, "backup_codes_left": 0}
    secret, codes = turn_on(patient)
    assert len(codes) == 8
    assert patient.get(MFA).json()["backup_codes_left"] == 8

    res = client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": next_code(secret)})
    assert res.status_code == 200
    assert res.json()["user"]["email"] == "priya@test.in"
    assert "refresh_token" in res.cookies


def test_the_same_code_cannot_be_used_twice(patient, client):
    secret, _ = turn_on(patient)
    code = next_code(secret)
    assert client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": code}).status_code == 200
    reused = client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": code})
    assert reused.json()["error"]["code"] == "WRONG_CODE"


def test_setup_code_cannot_be_replayed_at_login(patient, client):
    setup = patient.post(f"{MFA}/setup").json()
    code = pyotp.TOTP(setup["secret"]).now()
    patient.post(f"{MFA}/enable", json={"setup_token": setup["setup_token"], "code": code})
    res = client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": code})
    assert res.json()["error"]["code"] == "WRONG_CODE"


def test_backup_code_works_once(patient, client):
    _, codes = turn_on(patient)
    assert client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": codes[0].upper()}).status_code == 200
    again = client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": codes[0]})
    assert again.status_code == 400
    assert patient.get(MFA).json()["backup_codes_left"] == 7


def test_wrong_codes_lock_mfa_for_a_while(patient, client, session):
    secret, _ = turn_on(patient)
    token = challenge(client)
    for _ in range(5):
        assert client.post(LOGIN_MFA, json={"mfa_token": token, "code": "000000"}).status_code == 400
    locked = client.post(LOGIN_MFA, json={"mfa_token": token, "code": next_code(secret)})
    assert locked.json()["error"]["code"] == "MFA_LOCKED"

    with session() as db:
        db.execute(update(User).values(mfa_locked_until=utcnow() - timedelta(seconds=1)))
        db.commit()
    assert client.post(LOGIN_MFA, json={"mfa_token": token, "code": next_code(secret)}).status_code == 200


def test_login_mfa_token_must_be_real(client):
    res = client.post(LOGIN_MFA, json={"mfa_token": "not-a-token", "code": "123456"})
    assert res.json()["error"]["code"] == "MFA_EXPIRED"


def test_setup_needs_a_matching_code(patient):
    setup = patient.post(f"{MFA}/setup").json()
    res = patient.post(f"{MFA}/enable", json={"setup_token": setup["setup_token"], "code": "12345"})
    assert res.json()["error"]["code"] == "WRONG_CODE"
    assert patient.get(MFA).json()["enabled"] is False


def test_setup_token_belongs_to_one_user(patient, verified):
    setup = patient.post(f"{MFA}/setup").json()
    body = {"setup_token": setup["setup_token"], "code": pyotp.TOTP(setup["secret"]).now()}
    assert verified.post(f"{MFA}/enable", json=body).json()["error"]["code"] == "SETUP_EXPIRED"


def test_secret_is_stored_encrypted(patient, session):
    secret, _ = turn_on(patient)
    with session() as db:
        stored = db.scalar(select(User.mfa_secret).where(User.email == "priya@test.in"))
    assert stored and secret not in stored


def test_patient_can_turn_mfa_off_with_password_and_code(patient, client):
    secret, _ = turn_on(patient)
    wrong = patient.post(f"{MFA}/disable", json={"password": "nope", "code": next_code(secret)})
    assert wrong.json()["error"]["code"] == "WRONG_PASSWORD"

    assert patient.post(f"{MFA}/disable", json={"password": PASSWORD, "code": next_code(secret)}).status_code == 204
    assert patient.get(MFA).json()["enabled"] is False
    assert "access_token" in login(client, "priya@test.in").json()


def test_new_backup_codes_replace_the_old_ones(patient, client):
    secret, old = turn_on(patient)
    new = patient.post(f"{MFA}/backup-codes", json={"code": next_code(secret)}).json()["backup_codes"]
    assert len(new) == 8
    assert client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": old[1]}).status_code == 400
    assert client.post(LOGIN_MFA, json={"mfa_token": challenge(client), "code": new[1]}).status_code == 200


def test_doctors_must_set_up_mfa_when_required(verified, monkeypatch):
    monkeypatch.setattr(settings, "MFA_REQUIRED_FOR_DOCTORS", True)
    blocked = verified.get("/api/v1/doctors/me")
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "MFA_SETUP_REQUIRED"
    assert verified.get(MFA).json()["required"] is True

    secret, _ = turn_on(verified)
    assert verified.get("/api/v1/doctors/me").status_code == 200

    res = verified.post(f"{MFA}/disable", json={"password": PASSWORD, "code": next_code(secret)})
    assert res.json()["error"]["code"] == "MFA_REQUIRED"
