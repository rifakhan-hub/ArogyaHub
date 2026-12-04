import sys
from datetime import time

from sqlalchemy import delete, select

from app.db.base import Base
from app.db.session import SessionLocal, engine
from app.models import (
    Medicine,
    Order,
    OrderItem,
    Pharmacy,
    PharmacyStock,
    Role,
    User,
    VerificationStatus,
)
from app.models.user import utcnow
from scripts import seed_medicines

LICENCE_PREFIX = "DEMO-"

PARTNERS = [
    (
        "Sector 17 Care Pharmacy",
        "SCO 21, Sector 17-C",
        "Chandigarh",
        "160017",
        30.7410,
        76.7790,
        "08:00",
        "22:00",
        20,
        100,
    ),
    ("Sector 22 Health Mart", "Booth 14, Sector 22-B", "Chandigarh", "160022", 30.7333, 76.7728, None, None, 30, 150),
    (
        "Sector 35 MedPlus Chemists",
        "SCO 40, Sector 35-C",
        "Chandigarh",
        "160022",
        30.7228,
        76.7612,
        "09:00",
        "21:00",
        25,
        100,
    ),
    (
        "Manimajra Family Pharmacy",
        "Shop 6, Main Bazaar, Manimajra",
        "Chandigarh",
        "160101",
        30.7180,
        76.8320,
        "08:30",
        "21:30",
        15,
        0,
    ),
    ("Phase 7 Wellness Pharmacy", "SCO 33, Phase 7", "Mohali", "160062", 30.7110, 76.7200, "09:00", "22:00", 30, 200),
    ("Sector 70 City Chemist", "Booth 8, Sector 70", "Mohali", "160071", 30.6970, 76.7040, "10:00", "20:00", 40, 150),
    (
        "Panchkula Sector 9 Pharmacy",
        "SCO 12, Sector 9",
        "Panchkula",
        "134109",
        30.6930,
        76.8560,
        "08:00",
        "23:00",
        25,
        100,
    ),
    ("Zirakpur Highway Medicos", "Shop 3, VIP Road", "Zirakpur", "140603", 30.6425, 76.8173, None, None, 35, 200),
]


def clock(value: str | None) -> time | None:
    return time.fromisoformat(value) if value else None


def add_partners() -> None:
    Base.metadata.create_all(engine)
    seed_medicines.main()

    added = 0
    with SessionLocal() as db:
        medicines = db.scalars(select(Medicine).where(Medicine.is_active.is_(True)).order_by(Medicine.id)).all()
        for n, (name, address, city, pincode, lat, lng, opens, closes, fee, min_order) in enumerate(PARTNERS, 1):
            licence = f"{LICENCE_PREFIX}{city[:3].upper()}-{n:04d}"
            if db.scalar(select(Pharmacy.id).where(Pharmacy.drug_licence_number == licence)):
                continue

            owner = User(
                name=f"Demo owner {n}",
                email=f"demo.pharmacy{n}@example.com",
                phone=f"+9190000001{n:02d}",
                city=city,
                role=Role.PHARMACY,
                is_email_verified=True,
            )
            pharmacy = Pharmacy(
                owner=owner,
                name=f"{name} (Demo)",
                drug_licence_number=licence,
                address=address,
                city=city,
                pincode=pincode,
                phone=owner.phone,
                latitude=lat,
                longitude=lng,
                open_24_hours=opens is None,
                opens_at=clock(opens),
                closes_at=clock(closes),
                delivery_fee=fee,
                min_order=min_order,
                verification_status=VerificationStatus.VERIFIED,
                reviewed_at=utcnow(),
            )
            db.add(pharmacy)
            for i, medicine in enumerate(medicines):
                if (i + n) % 4 == 0:
                    continue
                discount = (n % 3) * 5
                db.add(
                    PharmacyStock(
                        pharmacy=pharmacy,
                        medicine=medicine,
                        price=medicine.mrp * (100 - discount) // 100,
                        quantity=10 + (i * 7 + n * 3) % 50,
                    )
                )
            added += 1
        db.commit()
    print(f"Added {added} demo partner pharmacies with stock.")


def remove_partners() -> None:
    with SessionLocal() as db:
        pharmacies = db.scalars(select(Pharmacy).where(Pharmacy.drug_licence_number.startswith(LICENCE_PREFIX))).all()
        ids = [p.id for p in pharmacies]
        owners = [p.owner_user_id for p in pharmacies]
        if ids:
            orders = select(Order.id).where(Order.pharmacy_id.in_(ids))
            db.execute(delete(OrderItem).where(OrderItem.order_id.in_(orders)))
            db.execute(delete(Order).where(Order.pharmacy_id.in_(ids)))
            db.execute(delete(PharmacyStock).where(PharmacyStock.pharmacy_id.in_(ids)))
            db.execute(delete(Pharmacy).where(Pharmacy.id.in_(ids)))
            db.execute(delete(User).where(User.id.in_(owners)))
        db.commit()
    print(f"Removed {len(ids)} demo partner pharmacies, their stock and their orders.")


if __name__ == "__main__":
    remove_partners() if "--remove" in sys.argv else add_partners()
