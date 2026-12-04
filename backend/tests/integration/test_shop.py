import hashlib
import hmac
from datetime import timedelta

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models import (
    Appointment,
    AppointmentStatus,
    Consultation,
    ConsultationMedicine,
    ConsultationReport,
    Doctor,
    User,
)
from app.models.user import utcnow
from app.services import payments
from tests.conftest import logged_in
from tests.integration.test_pharmacies import approve, register

MEDICINES = "/api/v1/admin/medicines"
STOCK = "/api/v1/pharmacy/me/stock"
ORDERS = "/api/v1/orders"
PHARMACY_ORDERS = "/api/v1/pharmacy/me/orders"

PARACETAMOL = {
    "name": "Paracetamol 500",
    "composition": "Paracetamol 500 mg",
    "form": "Tablet",
    "pack": "Strip of 15",
    "manufacturer": "Generic",
    "mrp": 30,
}
AMOXICILLIN = {**PARACETAMOL, "name": "Amoxicillin 500", "composition": "Amoxicillin 500 mg", "mrp": 120}

DELIVERY = {
    "delivery_name": "Priya Sharma",
    "delivery_phone": "+919800000001",
    "delivery_address": "House 12, Sector 22-B",
    "delivery_city": "Chandigarh",
    "delivery_pincode": "160022",
}


@pytest.fixture
def shop(client, admin):
    pharmacy = register(client).json()
    approve(admin, pharmacy["id"])
    store = logged_in("careplus@test.in")
    paracetamol = admin.post(MEDICINES, json=PARACETAMOL).json()
    amoxicillin = admin.post(MEDICINES, json={**AMOXICILLIN, "prescription_required": True}).json()
    store.post(STOCK, json={"medicine_id": int(paracetamol["id"]), "price": 25, "quantity": 20})
    store.post(STOCK, json={"medicine_id": int(amoxicillin["id"]), "price": 110, "quantity": 5})
    return {"pharmacy": pharmacy, "store": store, "paracetamol": paracetamol, "amoxicillin": amoxicillin}


def order_body(shop, *lines, **changes):
    items = [{"medicine_id": int(shop[name]["id"]), "quantity": qty} for name, qty in lines]
    return {"pharmacy_id": int(shop["pharmacy"]["id"]), "items": items, "payment_method": "cod", **DELIVERY, **changes}


def stock_of(shop, name):
    return next(s["quantity"] for s in shop["store"].get(STOCK).json() if s["medicine"]["name"] == name)


def completed_consultation(session) -> int:
    with session() as db:
        patient = db.scalar(select(User).where(User.email == "priya@test.in"))
        doctor = db.scalar(select(Doctor).join(Doctor.user).where(User.email == "kapoor@test.in"))
        start = utcnow() - timedelta(days=2)
        appointment = Appointment(
            patient_id=patient.id,
            doctor_id=doctor.id,
            start_time=start,
            end_time=start + timedelta(minutes=30),
            fee=500,
            status=AppointmentStatus.COMPLETED,
        )
        consultation = Consultation(appointment=appointment, started_at=start, ended_at=start)
        db.add_all([appointment, consultation])
        db.flush()
        report = ConsultationReport(consultation_id=consultation.id, diagnosis="Throat infection")
        report.medicines.append(
            ConsultationMedicine(position=0, name="Amoxicillin", dose="500 mg", frequency="Thrice a day")
        )
        db.add(report)
        db.commit()
        return appointment.id


def test_admin_manages_the_catalogue(admin, client):
    added = admin.post(MEDICINES, json=PARACETAMOL)
    assert added.status_code == 201
    assert (
        admin.post(MEDICINES, json={**PARACETAMOL, "name": "paracetamol 500"}).json()["error"]["code"]
        == "MEDICINE_EXISTS"
    )
    assert admin.post(MEDICINES, json={**PARACETAMOL, "mrp": 0}).status_code == 422

    medicine_id = added.json()["id"]
    changed = admin.put(f"{MEDICINES}/{medicine_id}", json={**PARACETAMOL, "is_active": False}).json()
    assert changed["is_active"] is False
    assert client.get("/api/v1/medicines").json()["total"] == 0
    assert client.get(f"/api/v1/medicines/{medicine_id}").status_code == 404
    assert admin.get(MEDICINES, params={"active": False}).json()["total"] == 1


def test_patients_cannot_edit_the_catalogue(patient):
    assert patient.post(MEDICINES, json=PARACETAMOL).status_code == 403


def test_pharmacy_manages_its_stock(shop):
    store = shop["store"]
    paracetamol_id = int(shop["paracetamol"]["id"])
    again = store.post(STOCK, json={"medicine_id": paracetamol_id, "price": 20, "quantity": 1})
    assert again.json()["error"]["code"] == "ALREADY_STOCKED"
    above_mrp = store.post(STOCK, json={"medicine_id": int(shop["amoxicillin"]["id"]), "price": 500, "quantity": 1})
    assert above_mrp.json()["error"]["code"] == "PRICE_ABOVE_MRP"

    [low] = store.get(STOCK, params={"low": True}).json()
    assert low["medicine"]["name"] == "Amoxicillin 500"
    updated = store.put(f"{STOCK}/{low['id']}", json={"price": 999, "quantity": 9})
    assert updated.json()["error"]["code"] == "PRICE_ABOVE_MRP"
    assert store.put(f"{STOCK}/{low['id']}", json={"price": 100, "quantity": 50}).json()["quantity"] == 50
    assert store.delete(f"{STOCK}/{low['id']}").status_code == 204
    assert [s["medicine"]["name"] for s in store.get(STOCK).json()] == ["Paracetamol 500"]


def test_pharmacy_adds_a_new_medicine_to_the_catalogue(shop, client):
    added = shop["store"].post("/api/v1/pharmacy/me/medicines", json={**PARACETAMOL, "name": "Cetirizine 10"})
    assert added.status_code == 201
    names = [m["name"] for m in client.get("/api/v1/medicines").json()["items"]]
    assert names == ["Amoxicillin 500", "Paracetamol 500", "Cetirizine 10"]


def test_shop_lists_medicines_with_prices(shop, client):
    page = client.get("/api/v1/medicines", params={"q": "para"}).json()
    [item] = page["items"]
    assert (item["lowest_price"], item["pharmacy_count"], item["mrp"]) == (25, 1, 30)

    detail = client.get(f"/api/v1/medicines/{item['id']}", params={"lat": 30.7333, "lng": 76.7794}).json()
    [offer] = detail["offers"]
    assert offer["pharmacy_name"] == "Care Plus Pharmacy"
    assert (offer["price"], offer["quantity"], offer["delivery_fee"], offer["distance_km"]) == (25, 20, 30, 0.8)

    only_here = client.get("/api/v1/medicines", params={"pharmacy_id": shop["pharmacy"]["id"]}).json()
    assert only_here["total"] == 2


def test_cash_on_delivery_order_flow(shop, patient):
    res = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 4)))
    assert res.status_code == 201
    order = res.json()
    assert (order["subtotal"], order["delivery_fee"], order["total"]) == (100, 30, 130)
    assert (order["status"], order["payment_status"]) == ("placed", "pending")
    assert stock_of(shop, "Paracetamol 500") == 16

    store = shop["store"]
    assert store.get(PHARMACY_ORDERS).json()["total"] == 1
    for action, status in [("confirm", "confirmed"), ("pack", "packed"), ("dispatch", "out_for_delivery")]:
        assert store.post(f"{PHARMACY_ORDERS}/{order['id']}/status", json={"action": action}).json()["status"] == status
    assert patient.post(f"{ORDERS}/{order['id']}/cancel").json()["error"]["code"] == "CANNOT_CANCEL"

    done = store.post(f"{PHARMACY_ORDERS}/{order['id']}/status", json={"action": "deliver"}).json()
    assert (done["status"], done["payment_status"]) == ("delivered", "paid")
    assert store.get(PHARMACY_ORDERS, params={"group": "done"}).json()["total"] == 1
    assert patient.get(f"{ORDERS}/me").json()["items"][0]["status"] == "delivered"


def test_status_changes_follow_the_order(shop, patient):
    order = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 4))).json()
    url = f"{PHARMACY_ORDERS}/{order['id']}/status"
    assert shop["store"].post(url, json={"action": "deliver"}).json()["error"]["code"] == "WRONG_STATUS"
    assert shop["store"].post(url, json={"action": "reject", "reason": "no"}).status_code == 422
    rejected = shop["store"].post(url, json={"action": "reject", "reason": "Closed for stock-taking today"}).json()
    assert (rejected["status"], rejected["reject_reason"]) == ("rejected", "Closed for stock-taking today")
    assert stock_of(shop, "Paracetamol 500") == 20


def test_patient_cancels_and_stock_comes_back(shop, patient):
    order = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 5))).json()
    assert stock_of(shop, "Paracetamol 500") == 15
    assert patient.post(f"{ORDERS}/{order['id']}/cancel").json()["status"] == "cancelled"
    assert stock_of(shop, "Paracetamol 500") == 20


def test_order_rules(shop, patient):
    short = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 21)))
    assert (short.status_code, short.json()["error"]["code"]) == (409, "OUT_OF_STOCK")
    small = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 1)))
    assert small.json()["error"]["code"] == "BELOW_MIN_ORDER"
    twice = order_body(shop, ("paracetamol", 4), ("paracetamol", 1))
    assert patient.post(ORDERS, json=twice).status_code == 422
    online = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 4), payment_method="razorpay"))
    assert online.json()["error"]["code"] == "PAYMENT_UNAVAILABLE"
    assert stock_of(shop, "Paracetamol 500") == 20


def test_prescription_medicines_need_a_prescription(shop, patient, session):
    missing = patient.post(ORDERS, json=order_body(shop, ("amoxicillin", 1)))
    assert missing.json()["error"]["code"] == "PRESCRIPTION_REQUIRED"

    appointment_id = completed_consultation(session)
    [option] = patient.get(f"{ORDERS}/checkout-options").json()["prescriptions"]
    assert option["kind"] == "consultation"
    assert option["medicines"] == ["Amoxicillin 500 mg Thrice a day"]

    res = patient.post(ORDERS, json=order_body(shop, ("amoxicillin", 1), prescription_appointment_id=appointment_id))
    assert res.status_code == 201
    [seen] = shop["store"].get(PHARMACY_ORDERS).json()["items"]
    assert seen["prescription"]["label"].startswith("Dr. Ravi Kapoor")


def test_uploaded_prescription_can_be_opened_by_the_pharmacy(shop, patient):
    report = patient.post(
        "/api/v1/reports", data={"title": "Prescription"}, files={"file": ("rx.pdf", b"%PDF-1.4 rx", "application/pdf")}
    ).json()
    order = patient.post(
        ORDERS, json=order_body(shop, ("amoxicillin", 1), prescription_report_id=int(report["id"]))
    ).json()
    assert order["prescription"] == {"kind": "report", "id": report["id"], "label": "Prescription", "medicines": []}
    assert shop["store"].get(f"{PHARMACY_ORDERS}/{order['id']}/prescription").content == b"%PDF-1.4 rx"


def test_orders_are_private(shop, patient, admin):
    order = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 4))).json()
    other = logged_in("kapoor@test.in")
    assert other.get(f"{ORDERS}/{order['id']}").status_code == 403
    assert admin.get("/api/v1/admin/orders").json()["items"][0]["patient_name"] == "Priya Sharma"
    assert admin.get("/api/v1/admin/orders", params={"status": "delivered"}).json()["total"] == 0


def test_online_payment_with_razorpay(shop, patient, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_key")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "test-secret")
    monkeypatch.setattr(payments, "create_order", lambda amount, receipt: f"order_{amount}")

    assert patient.get(f"{ORDERS}/checkout-options").json()["online_payment"] is True
    order = patient.post(ORDERS, json=order_body(shop, ("paracetamol", 4), payment_method="razorpay")).json()
    url = f"{PHARMACY_ORDERS}/{order['id']}/status"
    assert shop["store"].post(url, json={"action": "confirm"}).json()["error"]["code"] == "NOT_PAID"

    start = patient.post(f"{ORDERS}/{order['id']}/payment").json()
    assert (start["key_id"], start["razorpay_order_id"], start["amount"]) == ("rzp_test_key", "order_130", 13000)

    wrong = {"razorpay_order_id": "order_130", "razorpay_payment_id": "pay_1", "razorpay_signature": "bad"}
    assert (
        patient.post(f"{ORDERS}/{order['id']}/payment/verify", json=wrong).json()["error"]["code"]
        == "PAYMENT_NOT_VERIFIED"
    )

    signature = hmac.new(b"test-secret", b"order_130|pay_1", hashlib.sha256).hexdigest()
    paid = patient.post(
        f"{ORDERS}/{order['id']}/payment/verify", json={**wrong, "razorpay_signature": signature}
    ).json()
    assert paid["payment_status"] == "paid"
    assert shop["store"].post(url, json={"action": "confirm"}).json()["status"] == "confirmed"

    cancelled = patient.post(f"{ORDERS}/{order['id']}/cancel").json()
    assert cancelled["payment_status"] == "refund_due"
