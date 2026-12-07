from app.db.base import Base
from app.db.session import engine
from app.models import AuditEvent, KbArticle


def main() -> None:
    Base.metadata.create_all(engine, tables=[AuditEvent.__table__, KbArticle.__table__])
    print("Audit log and knowledge base tables are ready.")


if __name__ == "__main__":
    main()
