from sqlalchemy import select

from app.db.base import Base
from app.db.session import SessionLocal, engine
from app.models import Medicine

CATALOGUE = [
    ("Paracetamol 500", "Paracetamol 500 mg", "Tablet", "Strip of 15", 30, False),
    ("Paracetamol 650", "Paracetamol 650 mg", "Tablet", "Strip of 15", 35, False),
    ("Cetirizine 10", "Cetirizine 10 mg", "Tablet", "Strip of 10", 25, False),
    ("ORS Powder", "Oral rehydration salts", "Powder", "Sachet of 21 g", 22, False),
    ("Antacid Gel", "Aluminium hydroxide + Magnesium hydroxide", "Syrup", "Bottle of 170 ml", 120, False),
    ("Vitamin C 500", "Ascorbic acid 500 mg", "Chewable tablet", "Strip of 15", 40, False),
    ("Amoxicillin 500", "Amoxicillin 500 mg", "Capsule", "Strip of 10", 110, True),
    ("Azithromycin 500", "Azithromycin 500 mg", "Tablet", "Strip of 3", 120, True),
    ("Metformin 500", "Metformin 500 mg", "Tablet", "Strip of 20", 45, True),
    ("Amlodipine 5", "Amlodipine 5 mg", "Tablet", "Strip of 15", 50, True),
    ("Pantoprazole 40", "Pantoprazole 40 mg", "Tablet", "Strip of 15", 150, True),
]


def main() -> None:
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        added = 0
        for name, composition, form, pack, mrp, rx in CATALOGUE:
            if db.scalar(select(Medicine.id).where(Medicine.name == name, Medicine.pack == pack)):
                continue
            db.add(
                Medicine(
                    name=name,
                    composition=composition,
                    form=form,
                    pack=pack,
                    mrp=mrp,
                    prescription_required=rx,
                )
            )
            added += 1
        db.commit()
        print(f"Added {added} medicines. Check each MRP on the admin Medicines page before selling.")


if __name__ == "__main__":
    main()
