from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import current_pharmacy, get_db, verified_pharmacy
from app.core.errors import AppError
from app.core.storage import send_file
from app.db.pagination import paginate
from app.models import Medicine, Order, OrderStatus, Pharmacy, PharmacyStock, Report
from app.schemas.common import Page
from app.schemas.pharmacy import PartnerOut, PharmacySettingsIn
from app.schemas.shop import MedicineIn, MedicineOut, NewStockIn, OrderActionIn, OrderOut, StockIn, StockOut
from app.services import orders
from app.services.medicines import check_unique

router = APIRouter(prefix="/pharmacy/me", tags=["pharmacy portal"])

LOW_STOCK = 10
ORDER_GROUPS = {
    "new": [OrderStatus.PLACED],
    "active": [OrderStatus.CONFIRMED, OrderStatus.PACKED, OrderStatus.OUT_FOR_DELIVERY],
    "done": [OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.REJECTED],
}


@router.get("", response_model=PartnerOut)
def my_pharmacy(pharmacy: Pharmacy = Depends(current_pharmacy)):
    return PartnerOut.build(pharmacy)


@router.put("", response_model=PartnerOut)
def update_settings(
    body: PharmacySettingsIn,
    pharmacy: Pharmacy = Depends(current_pharmacy),
    db: Session = Depends(get_db),
):
    for field, value in body.model_dump().items():
        setattr(pharmacy, field, value)
    db.commit()
    return PartnerOut.build(pharmacy)


@router.get("/stock", response_model=list[StockOut])
def list_stock(
    q: str | None = None,
    low: bool = False,
    pharmacy: Pharmacy = Depends(verified_pharmacy),
    db: Session = Depends(get_db),
):
    query = select(PharmacyStock).join(PharmacyStock.medicine).where(PharmacyStock.pharmacy_id == pharmacy.id)
    if q:
        q = q.strip()
        query = query.where(or_(Medicine.name.icontains(q), Medicine.composition.icontains(q)))
    if low:
        query = query.where(PharmacyStock.quantity < LOW_STOCK)
    return [StockOut.build(s) for s in db.scalars(query.order_by(Medicine.name)).all()]


@router.post("/stock", response_model=StockOut, status_code=201)
def add_stock(body: NewStockIn, pharmacy: Pharmacy = Depends(verified_pharmacy), db: Session = Depends(get_db)):
    medicine = db.get(Medicine, body.medicine_id)
    if not medicine or not medicine.is_active:
        raise AppError(404, "NOT_FOUND", "We could not find that medicine.")
    check_price(body.price, medicine)
    stock = PharmacyStock(pharmacy_id=pharmacy.id, medicine=medicine, price=body.price, quantity=body.quantity)
    db.add(stock)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "ALREADY_STOCKED", "This medicine is already in your stock. Edit it instead.") from None
    return StockOut.build(stock)


@router.put("/stock/{stock_id}", response_model=StockOut)
def update_stock(
    stock_id: int,
    body: StockIn,
    pharmacy: Pharmacy = Depends(verified_pharmacy),
    db: Session = Depends(get_db),
):
    stock = find_stock(db, stock_id, pharmacy)
    check_price(body.price, stock.medicine)
    stock.price = body.price
    stock.quantity = body.quantity
    db.commit()
    return StockOut.build(stock)


@router.delete("/stock/{stock_id}", status_code=204)
def remove_stock(stock_id: int, pharmacy: Pharmacy = Depends(verified_pharmacy), db: Session = Depends(get_db)):
    db.delete(find_stock(db, stock_id, pharmacy))
    db.commit()


@router.post("/medicines", response_model=MedicineOut, status_code=201)
def add_medicine(body: MedicineIn, pharmacy: Pharmacy = Depends(verified_pharmacy), db: Session = Depends(get_db)):
    check_unique(db, body)
    medicine = Medicine(**body.model_dump(exclude={"is_active"}))
    db.add(medicine)
    db.commit()
    return MedicineOut.build(medicine)


@router.get("/orders", response_model=Page[OrderOut])
def list_orders(
    group: Literal["new", "active", "done"] = "new",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    pharmacy: Pharmacy = Depends(verified_pharmacy),
    db: Session = Depends(get_db),
):
    query = (
        select(Order)
        .where(Order.pharmacy_id == pharmacy.id, Order.status.in_(ORDER_GROUPS[group]))
        .order_by(Order.created_at.desc() if group == "done" else Order.created_at.asc(), Order.id)
    )
    found, total = paginate(db, query, page, page_size)
    items = [OrderOut.build(o, orders.order_prescription(db, o)) for o in found]
    return Page(items=items, total=total, page=page, page_size=page_size)


@router.post("/orders/{order_id}/status", response_model=OrderOut)
def change_status(
    order_id: int,
    body: OrderActionIn,
    pharmacy: Pharmacy = Depends(verified_pharmacy),
    db: Session = Depends(get_db),
):
    order = find_order(db, order_id, pharmacy)
    orders.move(db, order, body.action, body.reason)
    return OrderOut.build(order, orders.order_prescription(db, order))


@router.get("/orders/{order_id}/prescription")
def open_prescription(order_id: int, pharmacy: Pharmacy = Depends(verified_pharmacy), db: Session = Depends(get_db)):
    order = find_order(db, order_id, pharmacy)
    report = db.get(Report, order.prescription_report_id) if order.prescription_report_id else None
    if not report:
        raise AppError(404, "NOT_FOUND", "This order has no uploaded prescription.")
    return send_file(report.storage_path, report.file_name, report.content_type)


def check_price(price: int, medicine: Medicine) -> None:
    if price > medicine.mrp:
        raise AppError(422, "PRICE_ABOVE_MRP", f"The price can't be more than the MRP of ₹{medicine.mrp}.")


def find_stock(db: Session, stock_id: int, pharmacy: Pharmacy) -> PharmacyStock:
    stock = db.get(PharmacyStock, stock_id)
    if not stock or stock.pharmacy_id != pharmacy.id:
        raise AppError(404, "NOT_FOUND", "We could not find that stock item.")
    return stock


def find_order(db: Session, order_id: int, pharmacy: Pharmacy) -> Order:
    order = db.get(Order, order_id)
    if not order or order.pharmacy_id != pharmacy.id:
        raise AppError(404, "NOT_FOUND", "We could not find that order.")
    return order
