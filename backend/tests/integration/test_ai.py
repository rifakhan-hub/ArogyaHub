import json
from io import BytesIO

import httpx
import pytest
from PIL import Image

from app.core.config import settings
from app.core.errors import AppError
from app.services import gemini
from tests.conftest import kapoor_id, make_dicom
from tests.integration.test_consultations import appointment_now, url

CHAT = "/api/v1/ai/chat"


@pytest.fixture
def fake_gemini(monkeypatch):
    calls = []
    answers = {}

    def generate_json(system, prompt, schema, image_png=None):
        calls.append({"prompt": prompt, "image": image_png})
        return answers["next"]

    monkeypatch.setattr(gemini, "generate_json", generate_json)
    return calls, answers


def upload_shared_scan(patient, doctor_id):
    report = patient.post(
        "/api/v1/reports",
        data={"title": "CT Chest"},
        files={"file": ("chest.dcm", make_dicom(), "application/dicom")},
    ).json()
    patient.post(f"/api/v1/reports/{report['id']}/shares", json={"doctor_id": int(doctor_id)})
    return report["id"]


def test_chat_recommends_doctors_for_the_speciality(client, fake_gemini):
    calls, answers = fake_gemini
    answers["next"] = {"reply": "A skin doctor can help.", "urgent": False, "specialization": "Dermatology"}

    res = client.post(CHAT, json={"message": "I have an itchy rash"}).json()

    assert res["reply"] == "A skin doctor can help."
    assert res["specialization"] == "Dermatology"
    assert [d["name"] for d in res["doctors"]] == ["Dr. Ravi Kapoor"]
    assert calls[0]["prompt"] == "I have an itchy rash"


def test_chat_ignores_an_unknown_speciality(client, fake_gemini):
    _, answers = fake_gemini
    answers["next"] = {"reply": "Hello!", "urgent": False, "specialization": "None"}
    res = client.post(CHAT, json={"message": "hi"}).json()
    assert (res["specialization"], res["doctors"]) == (None, [])


def test_emergencies_never_call_gemini(client, fake_gemini):
    calls, _ = fake_gemini
    res = client.post(CHAT, json={"message": "My father has chest pain"}).json()
    assert res["urgent"] is True
    assert "112" in res["reply"]
    assert res["doctors"] == []
    assert calls == []


def test_chat_needs_an_api_key(client):
    res = client.post(CHAT, json={"message": "I have a fever"})
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "AI_NOT_CONFIGURED"


def test_doctor_gets_and_reviews_a_prescription_draft(session, verified, patient, fake_gemini):
    calls, answers = fake_gemini
    answers["next"] = {
        "medicines": [
            {"name": "Cetirizine", "dose": "10 mg", "frequency": "At night", "days": 5, "notes": "After food"},
            {"name": "", "frequency": "Twice a day"},
        ],
        "advice": "Avoid the new soap",
        "follow_up_days": 7,
        "warnings": ["Can cause drowsiness"],
    }
    appointment_id = appointment_now(session)
    draft_url = url(appointment_id, "/ai/prescription")
    body = {"symptoms": "Itchy rash", "diagnosis": "Contact dermatitis"}

    assert verified.post(draft_url, json=body).json()["error"]["code"] == "NOT_STARTED"
    verified.post(url(appointment_id, "/start"))
    draft = verified.post(draft_url, json=body).json()

    assert draft["status"] == "pending"
    assert [m["name"] for m in draft["content"]["medicines"]] == ["Cetirizine"]
    assert draft["content"]["follow_up_days"] == 7
    assert "Priya" not in calls[0]["prompt"]
    assert "Diagnosis: Contact dermatitis" in calls[0]["prompt"]

    accepted = verified.post(f"/api/v1/ai/suggestions/{draft['id']}/accept").json()
    assert accepted["status"] == "accepted"
    assert accepted["reviewed_at"] is not None
    again = verified.post(f"/api/v1/ai/suggestions/{draft['id']}/reject")
    assert again.json()["error"]["code"] == "ALREADY_REVIEWED"


def test_only_the_appointments_doctor_can_draft_or_review(session, verified, doctor, patient, fake_gemini):
    _, answers = fake_gemini
    answers["next"] = {"medicines": [], "advice": "", "warnings": []}
    appointment_id = appointment_now(session)
    verified.post(url(appointment_id, "/start"))
    body = {"diagnosis": "Viral fever"}

    assert patient.post(url(appointment_id, "/ai/prescription"), json=body).status_code == 403
    assert doctor.post(url(appointment_id, "/ai/prescription"), json=body).status_code == 404

    draft = verified.post(url(appointment_id, "/ai/prescription"), json=body).json()
    assert doctor.post(f"/api/v1/ai/suggestions/{draft['id']}/accept").status_code == 404


def test_doctor_analyses_a_shared_scan_and_the_patient_sees_accepted_findings(patient, verified, fake_gemini):
    calls, answers = fake_gemini
    answers["next"] = {
        "findings": ["No obvious abnormality"],
        "impression": "Normal study",
        "confidence": "medium",
        "limitations": "Single image only",
    }
    report_id = upload_shared_scan(patient, kapoor_id(patient))
    ai_url = f"/api/v1/reports/{report_id}/dicom/ai"

    first = verified.post(ai_url).json()
    second = verified.post(ai_url).json()
    assert first["status"] == "pending"
    assert first["content"]["impression"] == "Normal study"
    assert calls[0]["image"].startswith(b"\x89PNG")
    assert "Modality: CT" in calls[0]["prompt"]

    assert patient.get(ai_url).json() == []
    verified.post(f"/api/v1/ai/suggestions/{first['id']}/accept")
    verified.post(f"/api/v1/ai/suggestions/{second['id']}/reject")

    seen = patient.get(ai_url).json()
    assert [(s["id"], s["doctor_name"]) for s in seen] == [(first["id"], "Dr. Ravi Kapoor")]
    assert {s["status"] for s in verified.get(ai_url).json()} == {"accepted", "rejected"}


def test_scan_analysis_needs_a_shared_scan(patient, verified, doctor, fake_gemini):
    report = patient.post(
        "/api/v1/reports",
        data={"title": "CT Chest"},
        files={"file": ("chest.dcm", make_dicom(), "application/dicom")},
    ).json()
    assert verified.post(f"/api/v1/reports/{report['id']}/dicom/ai").status_code == 404
    assert patient.post(f"/api/v1/reports/{report['id']}/dicom/ai").status_code == 403


def test_deleting_a_scan_removes_its_suggestions(patient, verified, fake_gemini):
    _, answers = fake_gemini
    answers["next"] = {"findings": [], "impression": "", "confidence": "low", "limitations": ""}
    report_id = upload_shared_scan(patient, kapoor_id(patient))
    verified.post(f"/api/v1/reports/{report_id}/dicom/ai")
    assert patient.delete(f"/api/v1/reports/{report_id}").status_code == 204


def test_gemini_request_and_reply(monkeypatch):
    sent = []

    def handler(request):
        sent.append((request.url.path, request.headers["x-goog-api-key"], json.loads(request.content)))
        text = json.dumps({"reply": "Hi", "urgent": False, "specialization": "None"})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    transport = httpx.MockTransport(handler)
    headers = {"x-goog-api-key": "test-key"}
    monkeypatch.setattr(
        gemini, "client", lambda: httpx.Client(base_url=gemini.API_URL, headers=headers, transport=transport)
    )

    answer = gemini.generate_json("system text", "hello", {"type": "OBJECT"}, image_png=b"png-bytes")

    assert answer == {"reply": "Hi", "urgent": False, "specialization": "None"}
    path, key, body = sent[0]
    assert key == "test-key"
    assert path.endswith(f"/{settings.GEMINI_MODEL}:generateContent")
    assert body["systemInstruction"]["parts"][0]["text"] == "system text"
    assert body["contents"][0]["parts"][1]["inline_data"]["mime_type"] == "image/png"
    assert body["generationConfig"]["responseMimeType"] == "application/json"


@pytest.mark.parametrize(
    "reply",
    [httpx.Response(500), httpx.Response(200, json={"candidates": []}), httpx.Response(200, json={"x": 1})],
)
def test_gemini_errors_become_ai_error(monkeypatch, reply):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    transport = httpx.MockTransport(lambda request: reply)
    monkeypatch.setattr(gemini, "client", lambda: httpx.Client(base_url=gemini.API_URL, transport=transport))
    with pytest.raises(AppError) as err:
        gemini.generate_json("system", "hello", {"type": "OBJECT"})
    assert err.value.code == "AI_ERROR"


def test_scan_image_is_a_small_png(patient):
    from app.models import DicomInstance, Report
    from app.services.dicom import instance_png

    report = Report(storage_path="scan.dcm")
    instance = DicomInstance(zip_entry=None)
    path = settings.UPLOAD_DIR / "scan.dcm"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(make_dicom())

    image = Image.open(BytesIO(instance_png(report, instance)))
    assert (image.format, image.size) == ("PNG", (2, 2))
