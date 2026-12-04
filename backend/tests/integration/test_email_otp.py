from datetime import timedelta

from sqlalchemy import update

from app.models import EmailCode
from app.models.user import utcnow
from tests.conftest import last_code

SEND = "/api/v1/auth/email-code"
VERIFY = "/api/v1/auth/email-code/verify"
EMAIL = "new.doctor@example.com"


def test_code_is_emailed_and_can_be_used_once(client, outbox):
    sent = client.post(SEND, json={"email": "New.Doctor@Example.com"})
    assert sent.status_code == 202
    assert sent.json() == {"expires_in": 600, "resend_in": 60}
    assert outbox[-1]["to"] == EMAIL

    code = last_code(outbox)
    ok = client.post(VERIFY, json={"email": EMAIL, "code": code})
    assert ok.status_code == 200
    assert ok.json()["email_token"]

    again = client.post(VERIFY, json={"email": EMAIL, "code": code})
    assert again.json()["error"]["code"] == "CODE_EXPIRED"


def test_resend_waits_a_minute(client, outbox):
    client.post(SEND, json={"email": EMAIL})
    res = client.post(SEND, json={"email": EMAIL})
    assert res.status_code == 429
    assert res.json()["error"]["code"] == "CODE_RECENTLY_SENT"
    assert len(outbox) == 1


def test_only_the_newest_code_works(client, outbox, session):
    client.post(SEND, json={"email": EMAIL})
    first = last_code(outbox)
    with session() as db:
        db.execute(update(EmailCode).values(created_at=utcnow() - timedelta(minutes=2)))
        db.commit()
    client.post(SEND, json={"email": EMAIL})
    newest = last_code(outbox)

    if first != newest:
        assert client.post(VERIFY, json={"email": EMAIL, "code": first}).status_code == 400
    assert client.post(VERIFY, json={"email": EMAIL, "code": newest}).status_code == 200


def test_wrong_codes_are_limited(client, outbox):
    client.post(SEND, json={"email": EMAIL})
    code = last_code(outbox)
    wrong = "000000" if code != "000000" else "111111"

    first = client.post(VERIFY, json={"email": EMAIL, "code": wrong})
    assert first.status_code == 400
    assert "4 tries left" in first.json()["error"]["message"]
    for _ in range(4):
        client.post(VERIFY, json={"email": EMAIL, "code": wrong})

    locked = client.post(VERIFY, json={"email": EMAIL, "code": code})
    assert locked.json()["error"]["code"] == "TOO_MANY_ATTEMPTS"


def test_expired_code_is_refused(client, outbox, session):
    client.post(SEND, json={"email": EMAIL})
    with session() as db:
        db.execute(update(EmailCode).values(expires_at=utcnow() - timedelta(seconds=1)))
        db.commit()
    res = client.post(VERIFY, json={"email": EMAIL, "code": last_code(outbox)})
    assert res.json()["error"]["code"] == "CODE_EXPIRED"


def test_taken_email_gets_no_code(client, outbox):
    res = client.post(SEND, json={"email": "priya@test.in"})
    assert res.json()["error"]["code"] == "EMAIL_TAKEN"
    assert outbox == []


def test_code_must_be_six_digits(client):
    assert client.post(VERIFY, json={"email": EMAIL, "code": "12ab56"}).status_code == 422
