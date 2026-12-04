from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (
    Appointment,
    AppointmentStatus,
    Consultation,
    ConsultationReport,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
    Pharmacy,
    PharmacyStock,
    Report,
    ReportType,
    User,
    VerificationStatus,
)
from app.schemas.shop import OrderIn, PrescriptionOut
from app.services import payments

NEXT_STATUS = {
    "confirm": (OrderStatus.PLACED, OrderStatus.CONFIRMED),
    "reject": (OrderStatus.PLACED, OrderStatus.REJECTED),
    "pack": (OrderStatus.CONFIRMED, OrderStatus.PACKED),
    "dispatch": (OrderStatus.PACKED, OrderStatus.OUT_FOR_DELIVERY),
    "deliver": (OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED),
}
CANCELLABLE = {OrderStatus.PLACED, OrderStatus.CONFIRMED}
DELIVERY_FIELDS = {"delivery_name", "delivery_phone", "delivery_address", "delivery_city", "delivery_pincode"}


def place_order(db: Session, patient: User, body: OrderIn) -> Order:
    pharmacy = db.get(Pharmacy, body.pharmacy_id)
    if not pharmacy or pharmacy.verification_status != VerificationStatus.VERIFIED:
        raise AppError(404, "NOT_FOUND", "We could not find that pharmacy.")
    if body.payment_method == PaymentMethod.RAZORPAY and not payments.enabled():
        raise AppError(409, "PAYMENT_UNAVAILABLE", "Online payment isn't set up. Choose cash on delivery.")

    stocks = db.scalars(
        select(PharmacyStock)
        .where(
            PharmacyStock.pharmacy_id == pharmacy.id,
            PharmacyStock.medicine_id.in_([item.medicine_id for item in body.items]),
        )
        .with_for_update()
    ).all()
    by_medicine = {stock.medicine_id: stock for stock in stocks}

    items = []
    for line in body.items:
        stock = by_medicine.get(line.medicine_id)
        if not stock or not stock.medicine.is_active:
            raise AppError(409, "OUT_OF_STOCK", "This pharmacy doesn't sell one of these medicines any more.")
        if stock.quantity < line.quantity:
            raise AppError(
                409, "OUT_OF_STOCK", f"Only {stock.quantity} of {stock.medicine.name} left at this pharmacy."
            )
        stock.quantity -= line.quantity
        items.append(
            OrderItem(
                medicine_id=stock.medicine_id,
                name=stock.medicine.name,
                pack=stock.medicine.pack,
                price=stock.price,
                quantity=line.quantity,
                prescription_required=stock.medicine.prescription_required,
            )
        )

    subtotal = sum(item.price * item.quantity for item in items)
    if subtotal < pharmacy.min_order:
        raise AppError(422, "BELOW_MIN_ORDER", f"This pharmacy needs an order of at least ₹{pharmacy.min_order}.")

    needs_prescription = any(item.prescription_required for item in items)
    if needs_prescription and not prescription_for(db, patient, body):
        raise AppError(
            422, "PRESCRIPTION_REQUIRED", "Some medicines need a doctor's prescription. Choose one to continue."
        )

    order = Order(
        patient=patient,
        pharmacy=pharmacy,
        payment_method=body.payment_method,
        subtotal=subtotal,
        delivery_fee=pharmacy.delivery_fee,
        total=subtotal + pharmacy.delivery_fee,
        items=items,
        **body.model_dump(include=DELIVERY_FIELDS),
        prescription_appointment_id=body.prescription_appointment_id if needs_prescription else None,
        prescription_report_id=body.prescription_report_id if needs_prescription else None,
    )
    db.add(order)
    db.commit()
    return order


def prescription_for(db: Session, patient: User, body: OrderIn) -> bool:
    if body.prescription_appointment_id:
        appointment = db.get(Appointment, body.prescription_appointment_id)
        return bool(appointment and appointment.patient_id == patient.id and consultation_report(db, appointment))
    if body.prescription_report_id:
        report = db.get(Report, body.prescription_report_id)
        return bool(report and report.patient_id == patient.id and report.report_type != ReportType.DICOM)
    return False


def consultation_report(db: Session, appointment: Appointment) -> ConsultationReport | None:
    if appointment.status != AppointmentStatus.COMPLETED:
        return None
    return db.scalar(
        select(ConsultationReport)
        .join(Consultation, Consultation.id == ConsultationReport.consultation_id)
        .where(Consultation.appointment_id == appointment.id)
    )


def consultation_option(appointment: Appointment, report: ConsultationReport) -> PrescriptionOut:
    return PrescriptionOut(
        kind="consultation",
        id=str(appointment.id),
        label=f"{appointment.doctor.user.name}, {appointment.start_time:%d %b %Y}",
        medicines=[" ".join(filter(None, [m.name, m.dose, m.frequency])) for m in report.medicines],
    )


def report_option(report: Report) -> PrescriptionOut:
    return PrescriptionOut(kind="report", id=str(report.id), label=report.title)


def prescription_options(db: Session, patient: User) -> list[PrescriptionOut]:
    appointments = db.scalars(
        select(Appointment)
        .where(Appointment.patient_id == patient.id, Appointment.status == AppointmentStatus.COMPLETED)
        .order_by(Appointment.start_time.desc())
    ).all()
    options = [consultation_option(a, r) for a in appointments if (r := consultation_report(db, a))]
    reports = db.scalars(
        select(Report)
        .where(Report.patient_id == patient.id, Report.report_type != ReportType.DICOM)
        .order_by(Report.uploaded_at.desc())
    ).all()
    return options + [report_option(r) for r in reports]


def order_prescription(db: Session, order: Order) -> PrescriptionOut | None:
    if order.prescription_appointment_id:
        appointment = db.get(Appointment, order.prescription_appointment_id)
        report = consultation_report(db, appointment)
        return consultation_option(appointment, report) if report else None
    if order.prescription_report_id:
        return report_option(db.get(Report, order.prescription_report_id))
    return None


def restock(db: Session, order: Order) -> None:
    for item in order.items:
        stock = db.scalar(
            select(PharmacyStock).where(
                PharmacyStock.pharmacy_id == order.pharmacy_id, PharmacyStock.medicine_id == item.medicine_id
            )
        )
        if stock:
            stock.quantity += item.quantity
    if order.payment_status == PaymentStatus.PAID:
        order.payment_status = PaymentStatus.REFUND_DUE


def cancel(db: Session, order: Order) -> None:
    if order.status not in CANCELLABLE:
        raise AppError(409, "CANNOT_CANCEL", "This order is already on its way and can't be cancelled.")
    order.status = OrderStatus.CANCELLED
    restock(db, order)
    db.commit()


def move(db: Session, order: Order, action: str, reason: str | None) -> None:
    current, target = NEXT_STATUS[action]
    if order.status != current:
        raise AppError(409, "WRONG_STATUS", f"This order is {order.status.value.replace('_', ' ')}.")
    if action == "confirm" and order.payment_method == PaymentMethod.RAZORPAY:
        if order.payment_status != PaymentStatus.PAID:
            raise AppError(409, "NOT_PAID", "Wait until the patient has paid online.")
    if action == "reject":
        reason = (reason or "").strip()
        if len(reason) < 5:
            raise AppError(422, "VALIDATION_ERROR", "Tell the patient why, in at least 5 characters.")
        order.reject_reason = reason
        restock(db, order)
    if action == "deliver" and order.payment_method == PaymentMethod.COD:
        order.payment_status = PaymentStatus.PAID
    order.status = target
    db.commit()
