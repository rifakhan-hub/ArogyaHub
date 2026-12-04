from app.db.base import Base
from app.db.session import engine
from app.models import AiCall, FractureCheck


def main() -> None:
    Base.metadata.create_all(engine, tables=[FractureCheck.__table__, AiCall.__table__])
    print("AI fracture check and AI call tables are ready.")


if __name__ == "__main__":
    main()
