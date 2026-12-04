from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Medicine
from app.schemas.shop import MedicineIn


def check_unique(db: Session, body: MedicineIn, medicine_id: int | None = None) -> None:
    query = select(Medicine.id).where(
        func.lower(Medicine.name) == body.name.lower(), func.lower(Medicine.pack) == body.pack.lower()
    )
    if medicine_id:
        query = query.where(Medicine.id != medicine_id)
    if db.scalar(query):
        raise AppError(409, "MEDICINE_EXISTS", "This medicine and pack is already in the catalogue.")
