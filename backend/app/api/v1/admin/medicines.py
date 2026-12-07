from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_admin
from app.core.errors import AppError
from app.db.pagination import paginate
from app.models import Medicine, User
from app.schemas.common import Page
from app.schemas.shop import MedicineIn, MedicineOut
from app.services import audit
from app.services.medicines import check_unique

router = APIRouter(prefix="/admin/medicines", tags=["admin: medicines"], dependencies=[Depends(require_admin)])


@router.get("", response_model=Page[MedicineOut])
def list_medicines(
    q: str | None = None,
    active: bool | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(Medicine)
    if q:
        q = q.strip()
        query = query.where(
            or_(Medicine.name.icontains(q), Medicine.composition.icontains(q), Medicine.manufacturer.icontains(q))
        )
    if active is not None:
        query = query.where(Medicine.is_active.is_(active))
    query = query.order_by(Medicine.name, Medicine.id)

    medicines, total = paginate(db, query, page, page_size)
    return Page(items=[MedicineOut.build(m) for m in medicines], total=total, page=page, page_size=page_size)


@router.post("", response_model=MedicineOut, status_code=201)
def add_medicine(
    body: MedicineIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    check_unique(db, body)
    medicine = Medicine(**body.model_dump())
    db.add(medicine)
    db.flush()
    audit.record(
        db, admin, "medicine.added", "medicine", medicine.id, f"Added {medicine.name} to the catalogue", None, request
    )
    db.commit()
    return MedicineOut.build(medicine)


@router.put("/{medicine_id}", response_model=MedicineOut)
def update_medicine(
    medicine_id: int,
    body: MedicineIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    medicine = db.get(Medicine, medicine_id)
    if not medicine:
        raise AppError(404, "NOT_FOUND", "We could not find that medicine.")
    check_unique(db, body, medicine.id)
    changed = {f: v for f, v in body.model_dump(mode="json").items() if getattr(medicine, f) != v}
    for field, value in body.model_dump().items():
        setattr(medicine, field, value)
    audit.record(
        db,
        admin,
        "medicine.updated",
        "medicine",
        medicine.id,
        f"Updated {medicine.name}",
        {"fields": sorted(changed)},
        request,
    )
    db.commit()
    return MedicineOut.build(medicine)
