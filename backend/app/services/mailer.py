import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings
from app.core.errors import AppError

log = logging.getLogger("uvicorn.error")


def send_email(to: str, subject: str, body: str) -> None:
    if not settings.SMTP_HOST:
        log.warning("Email not set up (SMTP_HOST is empty). To %s: %s\n%s", to, subject, body)
        return

    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as smtp:
            smtp.starttls()
            if settings.SMTP_USERNAME:
                smtp.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            smtp.send_message(message)
    except (smtplib.SMTPException, OSError) as err:
        raise AppError(502, "EMAIL_FAILED", "We couldn't send the email just now. Please try again.") from err
