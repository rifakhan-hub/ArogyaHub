from sqlalchemy import text

from app.db.base import Base
from app.db.session import engine
from app.models import Role


def main() -> None:
    if engine.dialect.name == "mysql":
        roles = ", ".join(f"'{role.value}'" for role in Role)
        with engine.begin() as conn:
            conn.execute(text(f"ALTER TABLE users MODIFY role ENUM({roles}) NOT NULL"))
    Base.metadata.create_all(engine)
    print("Pharmacy, medicine and order tables are ready.")


if __name__ == "__main__":
    main()
