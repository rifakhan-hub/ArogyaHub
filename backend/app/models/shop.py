import enum
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.pharmacy import Pharmacy
from app.models.user import User, utcnow


class OrderStatus(enum.StrEnum):
    PLACED = "placed"
    CONFIRMED = "confirmed"
    PACKED = "packed"
    OUT_FOR_DELIVERY = "out_for_delivery"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"
    REJECTED = "rejected"


class PaymentMethod(enum.StrEnum):
    COD = "cod"
    RAZORPAY = "razorpay"


class PaymentStatus(enum.StrEnum):
    PENDING = "pending"
    PAID = "paid"
    REFUND_DUE = "refund_due"


def enum_column(kind: type[enum.Enum]) -> Enum:
    return Enum(kind, values_callable=lambda e: [m.value for m in e])


class Medicine(Base):
    __tablename__ = "medicines"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150), index=True)
    composition: Mapped[str] = mapped_column(String(255))
    form: Mapped[str] = mapped_column(String(40))
    pack: Mapped[str] = mapped_column(String(60))
    manufacturer: Mapped[str | None] = mapped_column(String(150))
    mrp: Mapped[int]
    prescription_required: Mapped[bool] = mapped_column(default=False)
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class PharmacyStock(Base):
    __tablename__ = "pharmacy_stock"
    __table_args__ = (UniqueConstraint("pharmacy_id", "medicine_id", name="uq_pharmacy_stock_pharmacy_medicine"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    pharmacy_id: Mapped[int] = mapped_column(ForeignKey("pharmacies.id"), index=True)
    medicine_id: Mapped[int] = mapped_column(ForeignKey("medicines.id"), index=True)
    price: Mapped[int]
    quantity: Mapped[int]
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    medicine: Mapped[Medicine] = relationship(lazy="joined")
    pharmacy: Mapped[Pharmacy] = relationship(lazy="joined")


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    pharmacy_id: Mapped[int] = mapped_column(ForeignKey("pharmacies.id"), index=True)
    status: Mapped[OrderStatus] = mapped_column(enum_column(OrderStatus), default=OrderStatus.PLACED)
    payment_method: Mapped[PaymentMethod] = mapped_column(enum_column(PaymentMethod))
    payment_status: Mapped[PaymentStatus] = mapped_column(enum_column(PaymentStatus), default=PaymentStatus.PENDING)
    subtotal: Mapped[int]
    delivery_fee: Mapped[int]
    total: Mapped[int]
    delivery_name: Mapped[str] = mapped_column(String(150))
    delivery_phone: Mapped[str] = mapped_column(String(20))
    delivery_address: Mapped[str] = mapped_column(String(300))
    delivery_city: Mapped[str] = mapped_column(String(100))
    delivery_pincode: Mapped[str] = mapped_column(String(10))
    prescription_appointment_id: Mapped[int | None] = mapped_column(ForeignKey("appointments.id"))
    prescription_report_id: Mapped[int | None] = mapped_column(ForeignKey("reports.id"))
    reject_reason: Mapped[str | None] = mapped_column(String(500))
    razorpay_order_id: Mapped[str | None] = mapped_column(String(50))
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    patient: Mapped[User] = relationship(lazy="joined")
    pharmacy: Mapped[Pharmacy] = relationship(lazy="joined")
    items: Mapped[list["OrderItem"]] = relationship(cascade="all, delete-orphan", lazy="selectin")


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    medicine_id: Mapped[int] = mapped_column(ForeignKey("medicines.id"))
    name: Mapped[str] = mapped_column(String(150))
    pack: Mapped[str] = mapped_column(String(60))
    price: Mapped[int]
    quantity: Mapped[int]
    prescription_required: Mapped[bool]
