from fastapi import APIRouter

from app.api.v1 import (
    ai,
    appointments,
    auth,
    availability,
    consultations,
    dicom,
    doctors,
    documents,
    fracture_checks,
    me,
    medicines,
    messages,
    mfa,
    orders,
    patients,
    pharmacies,
    pharmacy_portal,
    reports,
)
from app.api.v1.admin import ai as admin_ai
from app.api.v1.admin import appointments as admin_appointments
from app.api.v1.admin import audit as admin_audit
from app.api.v1.admin import doctors as admin_doctors
from app.api.v1.admin import kb as admin_kb
from app.api.v1.admin import medicines as admin_medicines
from app.api.v1.admin import orders as admin_orders
from app.api.v1.admin import overview as admin_overview
from app.api.v1.admin import patients as admin_patients
from app.api.v1.admin import pharmacies as admin_pharmacies

api_router = APIRouter(prefix="/api/v1")
for module in (
    auth,
    mfa,
    me,
    availability,
    documents,
    doctors,
    patients,
    appointments,
    consultations,
    reports,
    messages,
    ai,
    fracture_checks,
    dicom,
    admin_doctors,
    admin_patients,
    admin_appointments,
    pharmacies,
    medicines,
    orders,
    pharmacy_portal,
    admin_pharmacies,
    admin_medicines,
    admin_orders,
    admin_overview,
    admin_audit,
    admin_kb,
    admin_ai,
):
    api_router.include_router(module.router)
