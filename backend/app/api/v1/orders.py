from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, require_patient
from app.core.errors import AppError
from app.db.pagination import paginate
from app.models import Order, OrderStatus, PaymentMethod, PaymentStatus, User
from app.schemas.common import Page
from app.schemas.shop import CheckoutOptionsOut, OrderIn, OrderOut, PaymentStartOut, PaymentVerifyIn
from app.services import orders, payments

router = APIRouter(prefix="/orders", tags=["orders"])


@router.get("/checkout-options", response_model=CheckoutOptionsOut)
def checkout_options(patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    return CheckoutOptionsOut(online_payment=payments.enabled(), prescriptions=orders.prescription_options(db, patient))


@router.post("", response_model=OrderOut, status_code=201)
def place_order(body: OrderIn, patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    order = orders.place_order(db, patient, body)
    return OrderOut.build(order, orders.order_prescription(db, order))


@router.get("/me", response_model=Page[OrderOut])
def my_orders(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    patient: User = Depends(require_patient),
    db: Session = Depends(get_db),
):
    query = select(Order).where(Order.patient_id == patient.id).order_by(Order.created_at.desc(), Order.id.desc())
    found, total = paginate(db, query, page, page_size)
    return Page(items=[OrderOut.build(o) for o in found], total=total, page=page, page_size=page_size)


@router.get("/{order_id}", response_model=OrderOut)
def get_order(order_id: int, patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    order = find_own_order(db, order_id, patient)
    return OrderOut.build(order, orders.order_prescription(db, order))


@router.post("/{order_id}/cancel", response_model=OrderOut)
def cancel_order(order_id: int, patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    order = find_own_order(db, order_id, patient)
    orders.cancel(db, order)
    return OrderOut.build(order, orders.order_prescription(db, order))


@router.post("/{order_id}/payment", response_model=PaymentStartOut)
def start_payment(order_id: int, patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    order = find_own_order(db, order_id, patient)
    if not awaiting_payment(order):
        raise AppError(409, "NOTHING_TO_PAY", "This order doesn't need an online payment.")
    if not order.razorpay_order_id:
        order.razorpay_order_id = payments.create_order(order.total, f"order-{order.id}")
        db.commit()
    return PaymentStartOut(
        key_id=settings.RAZORPAY_KEY_ID,
        razorpay_order_id=order.razorpay_order_id,
        amount=order.total * 100,
        name=patient.name,
        email=patient.email,
        phone=patient.phone,
    )


@router.post("/{order_id}/payment/verify", response_model=OrderOut)
def verify_payment(
    order_id: int,
    body: PaymentVerifyIn,
    patient: User = Depends(require_patient),
    db: Session = Depends(get_db),
):
    order = find_own_order(db, order_id, patient)
    if not awaiting_payment(order):
        raise AppError(409, "NOTHING_TO_PAY", "This order doesn't need an online payment.")
    valid = body.razorpay_order_id == order.razorpay_order_id and payments.valid_signature(
        body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature
    )
    if not valid:
        raise AppError(
            400, "PAYMENT_NOT_VERIFIED", "We couldn't confirm this payment. Contact support if money left your account."
        )

    order.payment_status = PaymentStatus.PAID
    order.razorpay_payment_id = body.razorpay_payment_id
    db.commit()
    return OrderOut.build(order, orders.order_prescription(db, order))


def awaiting_payment(order: Order) -> bool:
    return (
        order.payment_method == PaymentMethod.RAZORPAY
        and order.payment_status == PaymentStatus.PENDING
        and order.status == OrderStatus.PLACED
    )


def find_own_order(db: Session, order_id: int, patient: User) -> Order:
    order = db.get(Order, order_id)
    if not order or order.patient_id != patient.id:
        raise AppError(404, "NOT_FOUND", "We could not find that order.")
    return order
