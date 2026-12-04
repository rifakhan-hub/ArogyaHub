from datetime import datetime, time
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models import Pharmacy, VerificationStatus
from app.schemas.auth import AccountFields
from app.schemas.common import as_utc, blank_to_none

SETTINGS_FIELDS = {"phone", "open_24_hours", "opens_at", "closes_at", "delivery_fee", "min_order"}
PROFILE_FIELDS = SETTINGS_FIELDS | {
    "name",
    "drug_licence_number",
    "gstin",
    "address",
    "city",
    "pincode",
    "latitude",
    "longitude",
}


class PharmacySettingsIn(BaseModel):
    phone: str = Field(pattern=r"^\+?[0-9]{10,15}$")
    open_24_hours: bool = False
    opens_at: time | None = None
    closes_at: time | None = None
    delivery_fee: int = Field(default=0, ge=0, le=1000)
    min_order: int = Field(default=0, ge=0, le=10_000)

    @field_validator("phone", "opens_at", "closes_at", mode="before")
    @classmethod
    def strip_settings(cls, value):
        return blank_to_none(value)

    @model_validator(mode="after")
    def check_hours(self):
        if self.open_24_hours:
            self.opens_at = None
            self.closes_at = None
        elif not self.opens_at or not self.closes_at or self.opens_at == self.closes_at:
            raise ValueError("Give the opening and closing times, or mark it as open 24 hours")
        return self


class PharmacyProfileIn(PharmacySettingsIn):
    pharmacy_name: str = Field(min_length=2, max_length=150)
    drug_licence_number: str = Field(min_length=5, max_length=50)
    gstin: str | None = Field(default=None, pattern=r"^[0-9A-Z]{15}$")
    address: str = Field(min_length=5, max_length=300)
    pharmacy_city: str = Field(min_length=2, max_length=100)
    pincode: str = Field(pattern=r"^[1-9][0-9]{5}$")
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)

    @field_validator("pharmacy_name", "drug_licence_number", "address", "pharmacy_city", mode="before")
    @classmethod
    def strip_profile(cls, value):
        return blank_to_none(value)

    @field_validator("gstin", mode="before")
    @classmethod
    def upper_gstin(cls, value):
        value = blank_to_none(value)
        return value.upper() if isinstance(value, str) else value

    def profile(self) -> dict:
        return {**self.model_dump(include=PROFILE_FIELDS), "name": self.pharmacy_name, "city": self.pharmacy_city}


class PharmacyRegisterRequest(AccountFields, PharmacyProfileIn):
    phone: str = Field(pattern=r"^\+?[0-9]{10,15}$")


class PartnerOut(BaseModel):
    id: str
    owner_name: str
    email: str
    name: str
    drug_licence_number: str
    gstin: str | None
    address: str
    city: str
    pincode: str
    phone: str
    latitude: float
    longitude: float
    open_24_hours: bool
    opens_at: time | None
    closes_at: time | None
    delivery_fee: int
    min_order: int
    verification_status: VerificationStatus
    rejection_reason: str | None
    created_at: datetime
    reviewed_at: datetime | None

    @field_validator("created_at", "reviewed_at")
    @classmethod
    def utc(cls, value):
        return as_utc(value)

    @classmethod
    def build(cls, pharmacy: Pharmacy) -> "PartnerOut":
        return cls(
            id=str(pharmacy.id),
            owner_name=pharmacy.owner.name,
            email=pharmacy.owner.email,
            **{field: getattr(pharmacy, field) for field in PROFILE_FIELDS},
            verification_status=pharmacy.verification_status,
            rejection_reason=pharmacy.rejection_reason,
            created_at=pharmacy.created_at,
            reviewed_at=pharmacy.reviewed_at,
        )


class PharmacyOut(BaseModel):
    id: str
    source: Literal["partner", "google"]
    partner_id: str | None = None
    name: str
    address: str
    phone: str | None
    latitude: float
    longitude: float
    open_now: bool | None
    hours: str | None
    rating: float | None = None
    rating_count: int | None = None
    maps_url: str
    delivery_fee: int | None = None
    distance_km: float | None = None


class PharmacyListOut(BaseModel):
    items: list[PharmacyOut]
    live: bool
