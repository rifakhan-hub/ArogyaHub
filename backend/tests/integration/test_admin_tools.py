import csv
import io
import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import gemini
from tests.conftest import kapoor_id, logged_in
from tests.integration.test_admin_doctors import doctor_id
from tests.integration.test_admin_patients import patient_id
from tests.integration.test_fracture_checks import fake_model, run, upload  # noqa: F401

AUDIT = "/api/v1/admin/audit"
KB = "/api/v1/admin/kb/articles"
AI = "/api/v1/admin/ai"
ARTICLE = {
    "title": "How refunds work",
    "category": "payments",
    "body": "If a doctor cancels, the full consultation fee is refunded to your card within 5 to 7 days.",
}


def actions(admin, **params) -> list[str]:
    return [e["action"] for e in admin.get(AUDIT, params=params).json()["items"]]


def test_admin_actions_are_audited(admin):
    doctor = doctor_id(admin, "mehta@test.in")
    admin.post(f"/api/v1/admin/doctors/{doctor}/verify", json={"action": "reject", "reason": "Licence photo is blurry"})
    patient = patient_id(admin, "priya@test.in")
    admin.patch(
        f"/api/v1/admin/patients/{patient}/block", json={"blocked": True, "reason": "Abusive messages to doctors"}
    )

    events = admin.get(AUDIT).json()["items"]
    assert [e["action"] for e in events] == ["patient.blocked", "doctor.rejected", "auth.admin_login"]
    assert events[0]["summary"] == "Blocked Priya Sharma"
    assert events[0]["details"] == {"reason": "Abusive messages to doctors"}
    assert events[1]["actor_name"] == "Admin"
    assert events[1]["target_id"] == doctor

    assert actions(admin, area="doctor") == ["doctor.rejected"]
    assert actions(admin, q="priya") == ["patient.blocked"]
    assert admin.get(AUDIT, params={"area": "nope"}).status_code == 422
    assert logged_in("mehta@test.in").get(AUDIT).status_code == 403


def test_failed_admin_sign_in_is_audited(client, admin):
    client.post("/api/v1/auth/login", json={"email": "admin@test.in", "password": "wrong-password-1"})
    client.post("/api/v1/auth/login", json={"email": "priya@test.in", "password": "wrong-password-1"})
    assert actions(admin, area="auth") == ["auth.admin_login_failed", "auth.admin_login"]


def test_audit_export_is_csv_safe_and_audited(admin):
    admin.post(KB, json={**ARTICLE, "title": "=HYPERLINK(evil) refunds"})

    res = admin.get(f"{AUDIT}/export", params={"area": "kb"})

    assert res.headers["content-type"].startswith("text/csv")
    rows = list(csv.reader(io.StringIO(res.text)))
    assert rows[0][:3] == ["time_utc", "actor", "action"]
    assert rows[1][2] == "kb.created"
    assert rows[1][5] == "Created draft “=HYPERLINK(evil) refunds”"
    assert actions(admin, area="audit") == ["audit.exported"]


def test_csv_cells_that_look_like_formulas_are_escaped():
    from app.services.audit import safe_cell

    assert safe_cell("=SUM(A1)") == "'=SUM(A1)"
    assert safe_cell("@cmd") == "'@cmd"
    assert safe_cell("Approved Dr. Mehta") == "Approved Dr. Mehta"


def test_knowledge_base_lifecycle(admin):
    assert admin.post(KB, json={**ARTICLE, "body": "too short"}).status_code == 422
    assert admin.post(KB, json={**ARTICLE, "category": "gossip"}).status_code == 422

    article = admin.post(KB, json=ARTICLE).json()
    assert (article["status"], article["updated_by"], article["published_at"]) == ("draft", "Admin", None)

    edited = admin.put(f"{KB}/{article['id']}", json={**ARTICLE, "title": "Refunds and cancellations"}).json()
    assert edited["title"] == "Refunds and cancellations"

    published = admin.post(f"{KB}/{article['id']}/publish").json()
    assert published["status"] == "published"
    assert published["published_at"] is not None
    assert admin.delete(f"{KB}/{article['id']}").json()["error"]["code"] == "ARTICLE_PUBLISHED"

    assert admin.get(KB, params={"status": "published"}).json()["total"] == 1
    assert admin.get(KB, params={"q": "card"}).json()["total"] == 1
    assert admin.get(KB, params={"category": "booking"}).json()["total"] == 0

    admin.post(f"{KB}/{article['id']}/unpublish")
    assert admin.delete(f"{KB}/{article['id']}").status_code == 204
    assert admin.get(f"{KB}/{article['id']}").status_code == 404
    assert actions(admin, area="kb") == ["kb.deleted", "kb.unpublished", "kb.published", "kb.updated", "kb.created"]
    assert logged_in("priya@test.in").post(KB, json=ARTICLE).status_code == 403


def test_chatbot_answers_from_published_articles(client, admin, monkeypatch):
    prompts = []

    def generate_json(system, prompt, schema, image_png=None):
        prompts.append(prompt)
        return {"reply": "Refunds take 5 to 7 days.", "urgent": False, "specialization": "None"}

    monkeypatch.setattr(gemini, "generate_json", generate_json)
    draft = admin.post(KB, json={**ARTICLE, "title": "Draft about refunds"}).json()
    article = admin.post(KB, json=ARTICLE).json()
    admin.post(f"{KB}/{article['id']}/publish")

    res = client.post("/api/v1/ai/chat", json={"message": "When will my refund arrive?"}).json()
    assert res["sources"] == ["How refunds work"]
    assert "full consultation fee is refunded" in prompts[0]
    assert "Draft about refunds" not in prompts[0]
    assert prompts[0].endswith("Patient message:\nWhen will my refund arrive?")

    res = client.post("/api/v1/ai/chat", json={"message": "hello there"}).json()
    assert res["sources"] == []
    assert prompts[1] == "hello there"

    res = client.post("/api/v1/ai/chat", json={"message": "chest pain, need a refund"}).json()
    assert (res["urgent"], res["sources"]) == (True, [])
    assert draft["status"] == "draft"


@pytest.mark.usefixtures("fake_model")
def test_ai_monitoring(patient, verified, admin):
    report_id = upload(patient)
    run(patient, report_id)
    patient.post(f"/api/v1/reports/{report_id}/shares", json={"doctor_id": int(kapoor_id(patient))})
    check = verified.get(f"/api/v1/reports/{report_id}/dicom/fracture-checks").json()[0]
    verified.post(f"/api/v1/fracture-checks/{check['id']}/review", json={"agree": True})

    summary = admin.get(f"{AI}/summary").json()
    assert summary["checks"]["total"] == 1
    assert summary["checks"]["by_patients"] == 1
    assert summary["verdicts"]["possible_fracture"] == 1
    assert summary["reviews"] == {"unreviewed": 0, "agreed": 1, "disagreed": 0, "agreement_rate": 1.0, "overdue": 0}
    assert summary["calls"]["ok"] == 1
    assert summary["calls"]["tokens"] == 850
    assert len(summary["daily"]) == 7
    assert summary["daily"][-1]["checks"] == 1
    assert len(admin.get(f"{AI}/summary", params={"days": "30"}).json()["daily"]) == 30
    assert admin.get(f"{AI}/summary", params={"days": 365}).status_code == 422

    rows = admin.get(f"{AI}/checks").json()["items"]
    assert rows[0]["patient_name"] == "Priya Sharma"
    assert rows[0]["report_title"] == "Wrist X-ray"
    assert rows[0]["reviewer_name"] == "Dr. Ravi Kapoor"
    assert admin.get(f"{AI}/checks", params={"q": "priya"}).json()["total"] == 1
    assert admin.get(f"{AI}/checks", params={"review": "unreviewed"}).json()["total"] == 0
    assert admin.get(f"{AI}/checks", params={"verdict": "unclear"}).json()["total"] == 0

    detail = admin.get(f"{AI}/checks/{check['id']}").json()
    assert detail["result"]["doctor_summary"] == "Distal radius fracture."
    assert actions(admin, area="ai") == ["ai.check_viewed"]
    assert patient.get(f"{AI}/summary").status_code == 403


def test_eval_runs_are_listed(admin, tmp_path, monkeypatch):
    from app.api.v1.admin import ai

    monkeypatch.setattr(ai, "EVAL_RESULTS", tmp_path)
    gates = {"specificity": {"value": 0.6, "target": ">= 0.5", "pass": True}}
    run_file = {
        "name": "live-10",
        "model": "gemini-2.5-flash",
        "prompt_version": "fracture-v1",
        "finished_at": "2026-12-04T10:00:00+00:00",
        "dry_run": False,
        "summary": {"cases": 10},
        "gates": gates,
    }
    (tmp_path / "live-10.json").write_text(json.dumps(run_file))
    (tmp_path / "dry.json").write_text(json.dumps({**run_file, "name": "dry", "dry_run": True}))
    (tmp_path / "broken.json").write_text("{")

    runs = admin.get(f"{AI}/evals").json()
    assert [(r["name"], r["passed"], r["cases"]) for r in runs] == [("live-10", True, 10)]


def test_overview(admin):
    body = admin.get("/api/v1/admin/overview").json()
    assert body["people"]["patients"] == 2
    assert body["people"]["doctors"] == 1
    assert body["attention"]["doctors_pending"] == 1
    assert len(body["daily_appointments"]) == 14
    assert body["recent_activity"][0]["action"] == "auth.admin_login"
    assert body["ai"]["daily_limit"] > 0
    assert TestClient(app).get("/api/v1/admin/overview").status_code == 401
