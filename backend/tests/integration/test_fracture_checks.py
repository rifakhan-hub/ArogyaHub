from io import BytesIO

import pytest
from PIL import Image
from pydicom import dcmread
from sqlalchemy import select

from app.core.config import settings
from app.core.errors import AppError
from app.models import AiCall, FractureCheck
from app.services import gemini
from tests.conftest import kapoor_id, logged_in, make_dicom

FRACTURE = {
    "is_radiograph": True,
    "body_region": "wrist",
    "image_quality": "good",
    "fracture": "yes",
    "confidence": "high",
    "findings": [{"image": 1, "location": "distal radius", "description": "Lucent line.", "box": [500, 300, 600, 450]}],
    "zoom": [],
    "limitations": "One view.",
    "doctor_summary": "Distal radius fracture.",
}


@pytest.fixture
def fake_model(monkeypatch):
    sent = []
    answers = []

    def generate(system, prompt, schema, images=None, thinking_budget=None):
        sent.append({"prompt": prompt, "images": images or [], "thinking_budget": thinking_budget})
        answer = answers.pop(0) if answers else FRACTURE
        if isinstance(answer, AppError):
            raise answer
        return answer, {"prompt_tokens": 400, "output_tokens": 150, "thinking_tokens": 300}

    monkeypatch.setattr(gemini, "generate", generate)
    return sent, answers


def dicom(**tags) -> bytes:
    ds = dcmread(BytesIO(make_dicom()))
    for name, value in tags.items():
        setattr(ds, name, value)
    out = BytesIO()
    ds.save_as(out, enforce_file_format=True)
    return out.getvalue()


def upload(patient, data=None, title="Wrist X-ray") -> str:
    files = {"file": ("scan.dcm", data or dicom(Modality="DX"), "application/dicom")}
    return patient.post("/api/v1/reports", data={"title": title}, files=files).json()["id"]


def run(client, report_id, consent=True):
    return client.post(f"/api/v1/reports/{report_id}/dicom/fracture-checks", json={"consent": consent})


def test_patient_runs_a_check_and_gets_a_warned_result(patient, fake_model, session):
    sent, _ = fake_model
    report_id = upload(patient)

    assert run(patient, report_id, consent=False).json()["error"]["code"] == "CONSENT_REQUIRED"
    res = run(patient, report_id)

    assert res.status_code == 201
    body = res.json()
    assert body["verdict"] == "possible_fracture"
    assert body["review_status"] == "unreviewed"
    assert body["model_calls"] == 1
    assert body["total_tokens"] == 850
    assert body["result"]["disclaimer"].startswith("AI result, not checked by a doctor")
    assert body["result"]["patient"]["headline"] == "The AI thinks there may be a fracture"
    assert {"doctor_summary", "limitations", "flags", "trace"}.isdisjoint(body["result"])
    assert body["result"]["findings"][0]["location"] == "distal radius"
    assert "description" not in body["result"]["findings"][0]

    assert "Priya" not in sent[0]["prompt"]
    assert "Scan type from the file: DX." in sent[0]["prompt"]
    assert sent[0]["thinking_budget"] == settings.AI_THINKING_BUDGET
    assert Image.open(BytesIO(sent[0]["images"][0])).format == "PNG"

    with session() as db:
        call = db.scalar(select(AiCall))
        assert (call.purpose, call.outcome, call.check_id) == ("fracture_check.first_read", "ok", int(body["id"]))


def test_same_scan_is_answered_from_the_cache(patient, fake_model):
    sent, _ = fake_model
    report_id = upload(patient)
    first = run(patient, report_id).json()
    again = run(patient, report_id).json()

    assert again["id"] == first["id"]
    assert again["cached"] is True
    assert len(sent) == 1


def test_patients_have_a_daily_limit(patient, fake_model, monkeypatch):
    monkeypatch.setattr(settings, "AI_PATIENT_CHECKS_PER_DAY", 1)
    first = run(patient, upload(patient))
    second = run(patient, upload(patient, title="Second"))
    assert first.status_code == 201
    assert second.status_code == 429
    assert second.json()["error"]["code"] == "CHECK_LIMIT"


def test_unsupported_scans_are_not_sent_to_the_ai(patient, fake_model):
    sent, _ = fake_model
    body = run(patient, upload(patient, dicom(Modality="MR"))).json()
    assert body["verdict"] == "not_xray"
    assert body["model_calls"] == 0
    assert sent == []


def test_scans_with_printed_details_are_blocked(patient, fake_model):
    sent, _ = fake_model
    res = run(patient, upload(patient, dicom(Modality="DX", BurnedInAnnotation="YES")))
    assert res.json()["error"]["code"] == "TEXT_IN_IMAGE"
    assert sent == []


def test_rate_limits_are_reported_and_logged(patient, fake_model, session):
    _, answers = fake_model
    answers.append(AppError(429, "AI_BUSY", "The AI is busy right now. Please try again in 30 seconds."))
    res = run(patient, upload(patient))
    assert res.status_code == 429
    assert res.json()["error"]["code"] == "AI_BUSY"
    with session() as db:
        assert db.scalar(select(FractureCheck)) is None
        assert db.scalar(select(AiCall)).outcome == "rate_limited"


def test_switch_off(patient, fake_model, monkeypatch):
    monkeypatch.setattr(settings, "AI_SCAN_ENABLED", False)
    assert run(patient, upload(patient)).json()["error"]["code"] == "AI_DISABLED"


def test_shared_doctor_reviews_and_patient_sees_it(patient, verified, doctor, fake_model):
    report_id = upload(patient)
    check = run(patient, report_id).json()

    assert doctor.get(f"/api/v1/reports/{report_id}/dicom/fracture-checks").status_code == 404
    patient.post(f"/api/v1/reports/{report_id}/shares", json={"doctor_id": int(kapoor_id(patient))})

    listed = verified.get(f"/api/v1/reports/{report_id}/dicom/fracture-checks").json()
    assert [c["id"] for c in listed] == [check["id"]]
    review = {"agree": False, "note": "Old healed fracture, not acute."}
    assert doctor.post(f"/api/v1/fracture-checks/{check['id']}/review", json=review).status_code == 404
    reviewed = verified.post(f"/api/v1/fracture-checks/{check['id']}/review", json=review).json()
    assert reviewed["review_status"] == "disagreed"

    seen = patient.get(f"/api/v1/reports/{report_id}/dicom/fracture-checks").json()[0]
    assert seen["reviewer_name"] == "Dr. Ravi Kapoor"
    assert seen["doctor_note"] == "Old healed fracture, not acute."
    assert patient.post(f"/api/v1/fracture-checks/{check['id']}/review", json=review).status_code == 403


def test_doctor_can_run_a_check_on_a_shared_scan(patient, verified, fake_model):
    report_id = upload(patient)
    patient.post(f"/api/v1/reports/{report_id}/shares", json={"doctor_id": int(kapoor_id(patient))})
    body = run(verified, report_id).json()
    assert body["requested_by_doctor"] is True
    assert body["result"]["doctor_summary"] == "Distal radius fracture."
    assert [s["step"] for s in body["result"]["trace"]][:2] == ["prepare_images", "first_read"]


def test_deleting_the_scan_removes_its_checks(patient, fake_model, session):
    report_id = upload(patient)
    run(patient, report_id)
    assert patient.delete(f"/api/v1/reports/{report_id}").status_code == 204
    with session() as db:
        assert db.scalar(select(FractureCheck)) is None
        assert db.scalar(select(AiCall)) is not None


def test_admin_sees_ai_usage(patient, admin, fake_model):
    run(patient, upload(patient))
    usage = admin.get("/api/v1/admin/ai/usage").json()
    assert usage["last_24_hours"] == {"fracture_checks": 1, "model_calls": 1, "tokens": 850}
    assert usage["limits"]["per_day_limit"] == settings.AI_REQUESTS_PER_DAY
    assert logged_in("priya@test.in").get("/api/v1/admin/ai/usage").status_code == 403
