from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.errors import AppError
from app.models import Medicine, Pharmacy, PharmacyStock, VerificationStatus
from app.schemas.common import Page
from app.schemas.shop import MedicineDetailOut, MedicineOut, OfferOut
from app.services.pharmacies import distance_km, is_open, now_in_india

router = APIRouter(prefix="/medicines", tags=["medicines"])


def available_stock():
    return (
        select(PharmacyStock)
        .join(Pharmacy, Pharmacy.id == PharmacyStock.pharmacy_id)
        .where(Pharmacy.verification_status == VerificationStatus.VERIFIED, PharmacyStock.quantity > 0)
    )


@router.get("", response_model=Page[MedicineOut])
def search_medicines(
    q: str | None = Query(None, max_length=100),
    pharmacy_id: int | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stock = available_stock().with_only_columns(
        PharmacyStock.medicine_id,
        func.min(PharmacyStock.price).label("lowest"),
        func.count().label("pharmacies"),
    )
    if pharmacy_id:
        stock = stock.where(PharmacyStock.pharmacy_id == pharmacy_id)
    stock = stock.group_by(PharmacyStock.medicine_id).subquery()

    query = (
        select(Medicine, stock.c.lowest, stock.c.pharmacies)
        .outerjoin(stock, stock.c.medicine_id == Medicine.id)
        .where(Medicine.is_active.is_(True))
    )
    if pharmacy_id:
        query = query.where(stock.c.medicine_id.is_not(None))
    if q:
        q = q.strip()
        query = query.where(
            or_(Medicine.name.icontains(q), Medicine.composition.icontains(q), Medicine.manufacturer.icontains(q))
        )

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(stock.c.medicine_id.is_(None), Medicine.name, Medicine.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    items = [MedicineOut.build(medicine, lowest, count or 0) for medicine, lowest, count in rows]
    return Page(items=items, total=total, page=page, page_size=page_size)


@router.get("/{medicine_id}", response_model=MedicineDetailOut)
def get_medicine(
    medicine_id: int,
    lat: float | None = Query(None, ge=-90, le=90),
    lng: float | None = Query(None, ge=-180, le=180),
    db: Session = Depends(get_db),
):
    medicine = db.get(Medicine, medicine_id)
    if not medicine or not medicine.is_active:
        raise AppError(404, "NOT_FOUND", "We could not find that medicine.")

    stocks = db.scalars(available_stock().where(PharmacyStock.medicine_id == medicine.id)).all()
    now = now_in_india().time()
    located = lat is not None and lng is not None
    offers = [
        OfferOut(
            stock_id=str(s.id),
            pharmacy_id=str(s.pharmacy_id),
            pharmacy_name=s.pharmacy.name,
            address=f"{s.pharmacy.address}, {s.pharmacy.city}",
            open_now=is_open(s.pharmacy, now),
            delivery_fee=s.pharmacy.delivery_fee,
            min_order=s.pharmacy.min_order,
            price=s.price,
            quantity=s.quantity,
            distance_km=round(distance_km(lat, lng, s.pharmacy.latitude, s.pharmacy.longitude), 1) if located else None,
        )
        for s in stocks
    ]
    offers.sort(key=lambda o: (o.distance_km or 0, o.price))
    summary = MedicineOut.build(medicine, min((o.price for o in offers), default=None), len(offers))
    return MedicineDetailOut(**summary.model_dump(), offers=offers)
