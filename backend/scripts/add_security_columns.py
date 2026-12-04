from sqlalchemy import inspect, text

from app.db.base import Base
from app.db.session import engine
from app.models import BackupCode, EmailCode

COLUMNS = {
    "mfa_enabled": "BOOLEAN NOT NULL DEFAULT FALSE",
    "mfa_secret": "VARCHAR(255) NULL",
    "mfa_last_step": "INTEGER NULL",
    "mfa_failed": "INTEGER NOT NULL DEFAULT 0",
    "mfa_locked_until": "DATETIME NULL",
}


def main() -> None:
    existing = {column["name"] for column in inspect(engine).get_columns("users")}
    with engine.begin() as conn:
        for name, kind in COLUMNS.items():
            if name not in existing:
                conn.execute(text(f"ALTER TABLE users ADD COLUMN {name} {kind}"))
    Base.metadata.create_all(engine, tables=[EmailCode.__table__, BackupCode.__table__])
    print("Email code, backup code and MFA columns are ready.")


if __name__ == "__main__":
    main()
