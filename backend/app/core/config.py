from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=Path(__file__).parents[2] / ".env", extra="ignore")

    DATABASE_URL: str = "mysql+pymysql://root:root@localhost:3306/aarogyahub?charset=utf8mb4"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    JWT_SECRET: str = "dev-only-secret-change-it-in-backend-env-file"
    ACCESS_TOKEN_MINUTES: int = 15
    REFRESH_TOKEN_DAYS: int = 7
    COOKIE_SECURE: bool = False

    UPLOAD_DIR: Path = Path(__file__).parents[2] / "uploads"
    MAX_UPLOAD_MB: int = 20

    STUN_URLS: str = "stun:stun.l.google.com:19302"
    TURN_URL: str = ""
    TURN_USERNAME: str = ""
    TURN_PASSWORD: str = ""

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    AI_SCAN_ENABLED: bool = True
    AI_REQUESTS_PER_MINUTE: int = 8
    AI_REQUESTS_PER_DAY: int = 200
    AI_PATIENT_CHECKS_PER_DAY: int = 3
    AI_THINKING_BUDGET: int = 1024

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "AarogyaHub <no-reply@aarogyahub.in>"

    MFA_ISSUER: str = "AarogyaHub"
    MFA_REQUIRED_FOR_DOCTORS: bool = True

    GOOGLE_MAPS_API_KEY: str = ""

    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""


settings = Settings()
