from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models import Medicine, Order, OrderStatus, PaymentMethod, PaymentStatus, PharmacyStock
from app.schemas.common import as_utc, blank_to_none

MEDICINE_FIELDS = {
    "name",
    "composition",
    "form",
    "pack",
    "manufacturer",
    "mrp",
    "prescription_required",
    "description",
    "is_active",
}


class MedicineIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    composition: str = Field(min_length=2, max_length=255)
    form: str = Field(min_length=2, max_length=40)
    pack: str = Field(min_length=2, max_length=60)
    manufacturer: str | None = Field(default=None, max_length=150)
    mrp: int = Field(ge=1, le=100_000)
    prescription_required: bool = False
    description: str | None = Field(default=None, max_length=2000)
    is_active: bool = True

    @field_validator("name", "composition", "form", "pack", "manufacturer", "description", mode="before")
    @classmethod
    def strip(cls, value):
        return blank_to_none(value)


class MedicineOut(BaseModel):
    id: str
    name: str
    composition: str
    form: str
    pack: str
    manufacturer: str | None
    mrp: int
    prescription_required: bool
    description: str | None
    is_active: bool
    lowest_price: int | None = None
    pharmacy_count: int = 0

    @classmethod
    def build(cls, medicine: Medicine, lowest_price: int | None = None, pharmacy_count: int = 0) -> "MedicineOut":
        return cls(
            id=str(medicine.id),
            **{field: getattr(medicine, field) for field in MEDICINE_FIELDS},
            lowest_price=lowest_price,
            pharmacy_count=pharmacy_count,
        )


class OfferOut(BaseModel):
    stock_id: str
    pharmacy_id: str
    pharmacy_name: str
    address: str
    open_now: bool
    delivery_fee: int
    min_order: int
    price: int
    quantity: int
    distance_km: float | None


class MedicineDetailOut(MedicineOut):
    offers: list[OfferOut]


class StockIn(BaseModel):
    price: int = Field(ge=1, le=100_000)
    quantity: int = Field(ge=0, le=100_000)


class NewStockIn(StockIn):
    medicine_id: int


class StockOut(BaseModel):
    id: str
    medicine: MedicineOut
    price: int
    quantity: int
    updated_at: datetime

    @field_validator("updated_at")
    @classmethod
    def utc(cls, value):
        return as_utc(value)

    @classmethod
    def build(cls, stock: PharmacyStock) -> "StockOut":
        return cls(
            id=str(stock.id),
            medicine=MedicineOut.build(stock.medicine),
            price=stock.price,
            quantity=stock.quantity,
            updated_at=stock.updated_at,
        )


class OrderItemIn(BaseModel):
    medicine_id: int
    quantity: int = Field(ge=1, le=50)


class OrderIn(BaseModel):
    pharmacy_id: int
    items: list[OrderItemIn] = Field(min_length=1, max_length=30)
    payment_method: PaymentMethod
    delivery_name: str = Field(min_length=2, max_length=150)
    delivery_phone: str = Field(pattern=r"^\+?[0-9]{10,15}$")
    delivery_address: str = Field(min_length=5, max_length=300)
    delivery_city: str = Field(min_length=2, max_length=100)
    delivery_pincode: str = Field(pattern=r"^[1-9][0-9]{5}$")
    prescription_appointment_id: int | None = None
    prescription_report_id: int | None = None

    @field_validator("delivery_name", "delivery_phone", "delivery_address", "delivery_city", mode="before")
    @classmethod
    def strip(cls, value):
        return blank_to_none(value)

    @model_validator(mode="after")
    def one_line_per_medicine(self):
        if len({item.medicine_id for item in self.items}) != len(self.items):
            raise ValueError("Each medicine can only be listed once")
        return self


class OrderItemOut(BaseModel):
    medicine_id: str
    name: str
    pack: str
    price: int
    quantity: int
    prescription_required: bool


class PrescriptionOut(BaseModel):
    kind: Literal["consultation", "report"]
    id: str
    label: str
    medicines: list[str] = []


class OrderOut(BaseModel):
    id: str
    status: OrderStatus
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    subtotal: int
    delivery_fee: int
    total: int
    pharmacy_id: str
    pharmacy_name: str
    pharmacy_phone: str
    patient_name: str
    delivery_name: str
    delivery_phone: str
    delivery_address: str
    delivery_city: str
    delivery_pincode: str
    reject_reason: str | None
    items: list[OrderItemOut]
    prescription: PrescriptionOut | None
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at")
    @classmethod
    def utc(cls, value):
        return as_utc(value)

    @classmethod
    def build(cls, order: Order, prescription: PrescriptionOut | None = None) -> "OrderOut":
        return cls(
            id=str(order.id),
            status=order.status,
            payment_method=order.payment_method,
            payment_status=order.payment_status,
            subtotal=order.subtotal,
            delivery_fee=order.delivery_fee,
            total=order.total,
            pharmacy_id=str(order.pharmacy_id),
            pharmacy_name=order.pharmacy.name,
            pharmacy_phone=order.pharmacy.phone,
            patient_name=order.patient.name,
            delivery_name=order.delivery_name,
            delivery_phone=order.delivery_phone,
            delivery_address=order.delivery_address,
            delivery_city=order.delivery_city,
            delivery_pincode=order.delivery_pincode,
            reject_reason=order.reject_reason,
            items=[
                OrderItemOut(
                    medicine_id=str(i.medicine_id),
                    name=i.name,
                    pack=i.pack,
                    price=i.price,
                    quantity=i.quantity,
                    prescription_required=i.prescription_required,
                )
                for i in order.items
            ],
            prescription=prescription,
            created_at=order.created_at,
            updated_at=order.updated_at,
        )


class CheckoutOptionsOut(BaseModel):
    online_payment: bool
    prescriptions: list[PrescriptionOut]


class PaymentStartOut(BaseModel):
    key_id: str
    razorpay_order_id: str
    amount: int
    currency: str = "INR"
    name: str
    email: str
    phone: str | None


class PaymentVerifyIn(BaseModel):
    razorpay_order_id: str = Field(max_length=50)
    razorpay_payment_id: str = Field(max_length=50)
    razorpay_signature: str = Field(max_length=200)


class OrderActionIn(BaseModel):
    action: Literal["confirm", "reject", "pack", "dispatch", "deliver"]
    reason: str | None = Field(default=None, max_length=500)
