from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.models import Message
from app.schemas.message import ContactOut, MessageIn, MessageOut
from app.services.messages import Me, contacts, conversation, current_side, find_pair

router = APIRouter(prefix="/messages", tags=["messages"])


@router.get("/contacts", response_model=list[ContactOut])
def list_contacts(me: Me = Depends(current_side), db: Session = Depends(get_db)):
    return contacts(db, me)


@router.get("/{contact_id}", response_model=list[MessageOut])
def read_messages(contact_id: int, me: Me = Depends(current_side), db: Session = Depends(get_db)):
    patient_id, doctor_id = find_pair(db, me, contact_id)
    return [MessageOut.build(m) for m in conversation(db, me, patient_id, doctor_id)]


@router.post("/{contact_id}", response_model=MessageOut, status_code=201)
def send_message(contact_id: int, body: MessageIn, me: Me = Depends(current_side), db: Session = Depends(get_db)):
    patient_id, doctor_id = find_pair(db, me, contact_id)
    message = Message(patient_id=patient_id, doctor_id=doctor_id, sender=me.side, body=body.body)
    db.add(message)
    db.commit()
    return MessageOut.build(message)
