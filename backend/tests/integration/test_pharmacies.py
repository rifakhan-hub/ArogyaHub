from datetime import time

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.models import Pharmacy
from app.services import pharmacies, places
from tests.conftest import PASSWORD, logged_in

REGISTER = "/api/v1/auth/register/pharmacy"
ADMIN = "/api/v1/admin/pharmacies"
NEARBY = "/api/v1/pharmacies/nearby"
HERE = {"lat": 30.7333, "lng": 76.7794}

SIGN_UP = {
    "name": "Ramesh Kumar",
    "email": "careplus@test.in",
    "phone": "+919800000010",
    "password": PASSWORD,
    "pharmacy_name": "Care Plus Pharmacy",
    "drug_licence_number": "PB-CHD-20B-1234",
    "gstin": "04abcde1234f1z5",
    "address": "SCO 12, Sector 17-C",
    "pharmacy_city": "Chandigarh",
    "pincode": "160017",
    "latitude": 30.7398,
    "longitude": 76.7827,
    "opens_at": "09:00",
    "closes_at": "21:00",
    "delivery_fee": 30,
    "min_order": 100,
}

GOOGLE_PLACES = [
    {
        "id": "g-near",
        "displayName": {"text": "Near Chemist"},
        "formattedAddress": "Madhya Marg, Chandigarh",
        "location": {"latitude": 30.7340, "longitude": 76.7800},
        "nationalPhoneNumber": "0172 000 0000",
        "currentOpeningHours": {"openNow": True},
        "regularOpeningHours": {"weekdayDescriptions": [f"Day {d}: Open 24 hours" for d in range(7)]},
        "rating": 4.4,
        "userRatingCount": 120,
        "googleMapsUri": "https://maps.google.com/?cid=1",
    },
    {
        "id": "g-twin",
        "displayName": {"text": "Care Plus Chemists"},
        "location": {"latitude": 30.73982, "longitude": 76.78272},
        "rating": 4.8,
        "userRatingCount": 9,
        "googleMapsUri": "https://maps.google.com/?cid=2",
    },
    {"id": "g-far", "displayName": {"text": "Far Chemist"}, "location": {"latitude": 30.9, "longitude": 76.9}},
    {"id": "g-nowhere", "displayName": {"text": "No Location"}},
]


def register(client, **changes):
    return client.post(REGISTER, json={**SIGN_UP, **changes})


def approve(admin, pharmacy_id, action="approve", reason=None):
    return admin.post(f"{ADMIN}/{pharmacy_id}/verify", json={"action": action, "reason": reason})


@pytest.fixture
def partner(client, admin):
    pharmacy = register(client).json()
    approve(admin, pharmacy["id"])
    return pharmacy


@pytest.fixture
def google(monkeypatch):
    calls = []

    def answer(path, body):
        calls.append((path, body))
        return GOOGLE_PLACES

    monkeypatch.setattr(places, "request", answer)
    return calls


def test_pharmacy_signs_up_and_waits_for_approval(client):
    res = register(client)
    assert res.status_code == 201
    body = res.json()
    assert body["name"] == "Care Plus Pharmacy"
    assert body["owner_name"] == "Ramesh Kumar"
    assert body["city"] == "Chandigarh"
    assert body["gstin"] == "04ABCDE1234F1Z5"
    assert body["verification_status"] == "pending"

    me = logged_in("careplus@test.in")
    assert me.get("/api/v1/users/me").json()["role"] == "pharmacy"
    assert me.get("/api/v1/pharmacy/me").json()["verification_status"] == "pending"
    assert me.get("/api/v1/pharmacy/me/stock").json()["error"]["code"] == "PHARMACY_NOT_VERIFIED"


def test_sign_up_checks_licence_and_details(client):
    register(client)
    again = register(client, email="other@test.in", phone="+919800000011")
    assert (again.status_code, again.json()["error"]["code"]) == (409, "LICENCE_TAKEN")
    assert register(client, email="x@test.in", phone="+919800000012", pincode="12").status_code == 422
    assert register(client, email="y@test.in", phone="+919800000013", opens_at="", closes_at="").status_code == 422
    assert (
        register(client, email="z@test.in", phone="+919800000014", password="short").json()["error"]["code"]
        == "VALIDATION_ERROR"
    )


def test_admin_approves_or_rejects(client, admin):
    first = register(client).json()
    second = register(client, email="b@test.in", phone="+919800000015", drug_licence_number="PB-CHD-99").json()

    assert admin.get(ADMIN, params={"status": "pending"}).json()["total"] == 2
    assert approve(admin, first["id"]).json()["verification_status"] == "verified"
    assert approve(admin, first["id"]).status_code == 409
    assert approve(admin, second["id"], "reject", "short").status_code == 422
    rejected = approve(admin, second["id"], "reject", "Drug licence number could not be checked")
    assert rejected.json()["rejection_reason"] == "Drug licence number could not be checked"
    assert [p["name"] for p in admin.get(ADMIN, params={"q": "care"}).json()["items"]] == ["Care Plus Pharmacy"] * 2


def test_admin_adds_a_partner_pharmacy(client, admin, patient):
    res = admin.post(ADMIN, json=SIGN_UP)
    assert res.status_code == 201
    assert res.json()["verification_status"] == "verified"
    assert [p["name"] for p in client.get(NEARBY, params=HERE).json()["items"]] == ["Care Plus Pharmacy"]
    assert logged_in("careplus@test.in").get("/api/v1/pharmacy/me").status_code == 200

    again = admin.post(ADMIN, json={**SIGN_UP, "email": "b@test.in", "phone": "+919800000015"})
    assert again.json()["error"]["code"] == "LICENCE_TAKEN"
    assert patient.post(ADMIN, json=SIGN_UP).status_code == 403


def test_only_admins_review_pharmacies(client, patient):
    pharmacy = register(client).json()
    assert approve(patient, pharmacy["id"]).status_code == 403


def test_pharmacy_updates_its_hours_and_delivery(partner):
    me = logged_in("careplus@test.in")
    body = {"phone": "+919800000099", "open_24_hours": True, "delivery_fee": 0, "min_order": 0}
    res = me.put("/api/v1/pharmacy/me", json=body).json()
    assert (res["open_24_hours"], res["opens_at"], res["delivery_fee"]) == (True, None, 0)


def test_without_google_the_locator_shows_partners(client, partner):
    res = client.get(NEARBY, params=HERE).json()
    assert res["live"] is False
    [care] = res["items"]
    assert care["source"] == "partner"
    assert care["partner_id"] == partner["id"]
    assert care["distance_km"] == 0.8
    assert care["hours"] == "09:00 – 21:00"
    assert care["address"] == "SCO 12, Sector 17-C, Chandigarh 160017"


def test_pending_pharmacies_are_hidden(client):
    register(client)
    assert client.get(NEARBY, params=HERE).json()["items"] == []
    assert client.get("/api/v1/pharmacies").json()["items"] == []


def test_nearby_merges_live_google_results(client, partner, google):
    res = client.get(NEARBY, params={**HERE, "radius_km": 5}).json()

    assert res["live"] is True
    assert [p["name"] for p in res["items"]] == ["Near Chemist", "Care Plus Pharmacy"]
    near, care = res["items"]
    assert near["source"] == "google"
    assert (near["open_now"], near["hours"], near["rating"]) == (True, "Open 24 hours", 4.4)
    assert near["maps_url"] == "https://maps.google.com/?cid=1"
    assert (care["source"], care["rating"], care["rating_count"]) == ("partner", 4.8, 9)

    path, body = google[0]
    assert path == "places:searchNearby"
    assert body["includedTypes"] == ["pharmacy"]
    assert body["locationRestriction"]["circle"]["radius"] == 5000


def test_text_search_uses_google_and_partners(client, partner, google):
    res = client.get("/api/v1/pharmacies", params={"q": "Sector 17"}).json()
    assert google[0][1]["textQuery"] == "pharmacy in Sector 17"
    assert [p["name"] for p in res["items"]] == ["Care Plus Pharmacy", "Near Chemist", "Far Chemist"]

    assert client.get("/api/v1/pharmacies").json()["live"] is True
    assert len(google) == 1


def test_google_errors_fall_back_to_partners(client, partner, monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "test-key")

    def offline(*args, **kwargs):
        raise places.httpx.ConnectError("offline")

    monkeypatch.setattr(places.httpx, "post", offline)
    res = client.get(NEARBY, params=HERE).json()
    assert res["live"] is False
    assert [p["name"] for p in res["items"]] == ["Care Plus Pharmacy"]


def test_nearby_checks_its_inputs(client):
    assert client.get(NEARBY, params={"lat": 200, "lng": 76}).status_code == 422
    assert client.get(NEARBY, params={**HERE, "radius_km": 50}).status_code == 422


@pytest.mark.parametrize(
    ("hours", "now", "expected"),
    [
        ({"opens_at": time(9), "closes_at": time(21)}, time(10), True),
        ({"opens_at": time(9), "closes_at": time(21)}, time(21), False),
        ({"opens_at": time(20), "closes_at": time(8)}, time(2), True),
        ({"opens_at": time(20), "closes_at": time(8)}, time(12), False),
        ({"open_24_hours": True}, time(3), True),
    ],
)
def test_partner_open_now(hours, now, expected):
    assert pharmacies.is_open(Pharmacy(**{"open_24_hours": False, **hours}), now) is expected


def test_new_pharmacy_can_log_in(client):
    register(client)
    res = TestClient(app).post("/api/v1/auth/login", json={"email": "careplus@test.in", "password": PASSWORD})
    assert res.json()["user"]["role"] == "pharmacy"
