from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.consultations import find_consultation
from app.api.v1.dicom import find_scan
from app.core.config import settings
from app.core.deps import current_doctor, get_current_user, get_db
from app.core.errors import AppError
from app.models import (
    AiSuggestion,
    Doctor,
    Patient,
    Role,
    SuggestionKind,
    SuggestionStatus,
    User,
    VerificationStatus,
)
from app.models.user import utcnow
from app.schemas.ai import ChatIn, ChatOut, PrescriptionDraftIn, SuggestionOut
from app.schemas.availability import DoctorCard
from app.schemas.consultation import age
from app.services import ai, kb
from app.services.appointments import find_my_appointment
from app.services.dicom import instance_png
from app.services.slots import next_free_slot

router = APIRouter(tags=["ai"])


@router.post("/ai/chat", response_model=ChatOut)
def chat(body: ChatIn, db: Session = Depends(get_db)):
    articles = kb.relevant(db, body.message)
    answer = ai.chat(body.message, kb.as_context(articles))
    if answer["urgent"]:
        return ChatOut(**answer, doctors=[])
    doctors = recommend(db, answer["specialization"]) if answer["specialization"] else []
    return ChatOut(**answer, doctors=doctors, sources=[a.title for a in articles])


@router.post("/appointments/{appointment_id}/consultation/ai/prescription", response_model=SuggestionOut)
def draft_prescription(
    appointment_id: int,
    body: PrescriptionDraftIn,
    doctor: Doctor = Depends(current_doctor),
    db: Session = Depends(get_db),
):
    appointment = find_my_appointment(db, appointment_id, doctor.user)
    find_consultation(db, appointment)
    profile = db.scalar(select(Patient).where(Patient.user_id == appointment.patient_id))
    content = ai.draft_prescription(
        body.symptoms,
        body.diagnosis,
        age(profile.date_of_birth) if profile and profile.date_of_birth else None,
        profile.gender if profile else None,
        profile.allergies if profile else None,
    )
    return save(db, SuggestionKind.PRESCRIPTION, doctor, content, appointment_id=appointment.id)


@router.post("/reports/{report_id}/dicom/ai", response_model=SuggestionOut)
def analyse_scan(report_id: int, doctor: Doctor = Depends(current_doctor), db: Session = Depends(get_db)):
    report = find_scan(db, report_id, doctor.user)
    study = report.study
    instances = study.series[0].instances
    png = instance_png(report, instances[len(instances) // 2])
    content = ai.analyse_scan(png, study.modality, study.body_part, study.description)
    return save(db, SuggestionKind.SCAN, doctor, content, report_id=report.id)


@router.get("/reports/{report_id}/dicom/ai", response_model=list[SuggestionOut])
def scan_suggestions(report_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    report = find_scan(db, report_id, user)
    query = select(AiSuggestion).where(AiSuggestion.report_id == report.id)
    if user.role == Role.DOCTOR:
        query = query.join(Doctor).where(Doctor.user_id == user.id)
    else:
        query = query.where(AiSuggestion.status == SuggestionStatus.ACCEPTED)
    suggestions = db.scalars(query.order_by(AiSuggestion.created_at.desc(), AiSuggestion.id.desc())).all()
    return [SuggestionOut.build(s) for s in suggestions]


@router.post("/ai/suggestions/{suggestion_id}/accept", response_model=SuggestionOut)
def accept(suggestion_id: int, doctor: Doctor = Depends(current_doctor), db: Session = Depends(get_db)):
    return review(db, suggestion_id, doctor, SuggestionStatus.ACCEPTED)


@router.post("/ai/suggestions/{suggestion_id}/reject", response_model=SuggestionOut)
def reject(suggestion_id: int, doctor: Doctor = Depends(current_doctor), db: Session = Depends(get_db)):
    return review(db, suggestion_id, doctor, SuggestionStatus.REJECTED)


def recommend(db: Session, specialization: str) -> list[DoctorCard]:
    doctors = db.scalars(
        select(Doctor)
        .join(Doctor.user)
        .where(
            Doctor.specialization == specialization,
            Doctor.verification_status == VerificationStatus.VERIFIED,
            User.is_active.is_(True),
        )
    ).all()
    now = utcnow()
    cards = [DoctorCard.build(d, next_free_slot(db, d.id, now)) for d in doctors]
    cards.sort(key=lambda c: (c.next_slot is None, c.next_slot or now, c.name))
    return cards[:3]


def save(db: Session, kind: SuggestionKind, doctor: Doctor, content: dict, **link: int) -> SuggestionOut:
    suggestion = AiSuggestion(kind=kind, doctor_id=doctor.id, content=content, model=settings.GEMINI_MODEL, **link)
    db.add(suggestion)
    db.commit()
    db.refresh(suggestion)
    return SuggestionOut.build(suggestion)


def review(db: Session, suggestion_id: int, doctor: Doctor, status: SuggestionStatus) -> SuggestionOut:
    suggestion = db.get(AiSuggestion, suggestion_id)
    if not suggestion or suggestion.doctor_id != doctor.id:
        raise AppError(404, "NOT_FOUND", "We could not find that AI suggestion.")
    if suggestion.status != SuggestionStatus.PENDING:
        raise AppError(409, "ALREADY_REVIEWED", "You have already accepted or rejected this suggestion.")
    suggestion.status = status
    suggestion.reviewed_at = utcnow()
    db.commit()
    return SuggestionOut.build(suggestion)
