from datetime import UTC, datetime
from typing import NamedTuple

from fastapi import Depends
from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.core.errors import AppError
from app.models import Appointment, AppointmentStatus, Doctor, Message, Role, User, VerificationStatus
from app.models.user import utcnow
from app.schemas.message import ContactOut

HISTORY = 200
NEVER = datetime.min.replace(tzinfo=UTC)


class Me(NamedTuple):
    side: str
    id: int


def current_side(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Me:
    if user.role == Role.PATIENT:
        return Me("patient", user.id)
    if user.role == Role.DOCTOR:
        doctor = db.scalar(select(Doctor).where(Doctor.user_id == user.id))
        if not doctor:
            raise AppError(404, "NO_DOCTOR_PROFILE", "Finish your doctor profile so an admin can review it.")
        if doctor.verification_status != VerificationStatus.VERIFIED:
            raise AppError(403, "DOCTOR_NOT_VERIFIED", "An admin has to approve your profile first.")
        return Me("doctor", doctor.id)
    raise AppError(403, "FORBIDDEN", "Only patients and doctors can send messages.")


def columns(model, me: Me):
    if me.side == "patient":
        return model.patient_id, model.doctor_id
    return model.doctor_id, model.patient_id


def find_pair(db: Session, me: Me, contact_id: int) -> tuple[int, int]:
    patient_id, doctor_id = (me.id, contact_id) if me.side == "patient" else (contact_id, me.id)
    booked = db.scalar(
        select(Appointment.id).where(Appointment.patient_id == patient_id, Appointment.doctor_id == doctor_id).limit(1)
    )
    if not booked:
        raise AppError(404, "NOT_FOUND", "You can only message people you have an appointment with.")
    return patient_id, doctor_id


def contacts(db: Session, me: Me) -> list[ContactOut]:
    mine, other = columns(Appointment, me)
    visits = db.execute(
        select(
            other,
            func.max(Appointment.start_time),
            func.max(case((Appointment.status == AppointmentStatus.COMPLETED, 1), else_=0)),
        )
        .where(mine == me.id)
        .group_by(other)
    ).all()

    my_messages, other_messages = columns(Message, me)
    last_ids = select(func.max(Message.id)).where(my_messages == me.id).group_by(other_messages)
    last = {getattr(m, other_messages.key): m for m in db.scalars(select(Message).where(Message.id.in_(last_ids)))}
    unread = dict(
        db.execute(
            select(other_messages, func.count())
            .where(my_messages == me.id, Message.sender != me.side, Message.read_at.is_(None))
            .group_by(other_messages)
        ).all()
    )

    ids = [contact_id for contact_id, _, _ in visits]
    if me.side == "patient":
        doctors = db.scalars(select(Doctor).where(Doctor.id.in_(ids))).all()
        people = {d.id: (d.user.name, d.specialization) for d in doctors}
    else:
        users = db.scalars(select(User).where(User.id.in_(ids))).all()
        people = {u.id: (u.name, u.phone) for u in users}

    items = []
    for contact_id, last_visit, attended in visits:
        message = last.get(contact_id)
        name, detail = people[contact_id]
        items.append(
            ContactOut(
                id=str(contact_id),
                name=name,
                detail=detail,
                last_message=message.body if message else None,
                last_sender=message.sender if message else None,
                last_at=message.created_at if message else None,
                unread=unread.get(contact_id, 0),
                attended=bool(attended),
                last_visit=last_visit,
            )
        )
    return sorted(items, key=lambda c: (c.last_at or NEVER, c.last_visit), reverse=True)


def conversation(db: Session, me: Me, patient_id: int, doctor_id: int) -> list[Message]:
    pair = (Message.patient_id == patient_id, Message.doctor_id == doctor_id)
    db.execute(
        update(Message).where(*pair, Message.sender != me.side, Message.read_at.is_(None)).values(read_at=utcnow())
    )
    db.commit()
    newest = db.scalars(
        select(Message).where(*pair).order_by(Message.created_at.desc(), Message.id.desc()).limit(HISTORY)
    ).all()
    return list(reversed(newest))
