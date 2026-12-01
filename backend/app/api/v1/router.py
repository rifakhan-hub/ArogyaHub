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
    me,
    messages,
    patients,
    reports,
)
from app.api.v1.admin import appointments as admin_appointments
from app.api.v1.admin import doctors as admin_doctors
from app.api.v1.admin import patients as admin_patients

api_router = APIRouter(prefix="/api/v1")
for module in (
    auth,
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
    dicom,
    admin_doctors,
    admin_patients,
    admin_appointments,
):
    api_router.include_router(module.router)
