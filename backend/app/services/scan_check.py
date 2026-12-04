from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents import fracture, guardrails, imaging
from app.agents.harness import Harness
from app.core.config import settings
from app.core.errors import AppError
from app.models import AiCall, DicomInstance, FractureCheck, Report, Role, User, Verdict
from app.models.user import utcnow
from app.services.dicom import read_instance_bytes


def run_check(db: Session, report: Report, user: User) -> tuple[FractureCheck, bool]:
    if not settings.AI_SCAN_ENABLED:
        raise AppError(503, "AI_DISABLED", "The AI fracture check is switched off right now.")
    if user.role == Role.PATIENT:
        check_patient_quota(db, user)

    images, hints = load_images(report)
    image_hash = imaging.fingerprint(images)
    cached = db.scalar(
        select(FractureCheck)
        .where(
            FractureCheck.report_id == report.id,
            FractureCheck.image_hash == image_hash,
            FractureCheck.prompt_version == fracture.PROMPT_VERSION,
            FractureCheck.model == settings.GEMINI_MODEL,
        )
        .order_by(FractureCheck.id.desc())
    )
    if cached:
        return cached, True

    if hints["modality"] and hints["modality"] not in guardrails.SUPPORTED_MODALITIES:
        read = guardrails.empty_read() | {"is_radiograph": False}
        result = guardrails.build_result(read, "not_xray", "high", ["unsupported_modality"], len(images))
        return save(db, report, user, result, image_hash, Harness()), False

    harness = Harness(thinking_budget=settings.AI_THINKING_BUDGET)
    try:
        result = fracture.run(images, hints, harness)
    except AppError:
        log_calls(db, harness, None)
        db.commit()
        raise
    return save(db, report, user, result, image_hash, harness), False


def check_patient_quota(db: Session, user: User) -> None:
    used = db.scalar(
        select(func.count())
        .select_from(FractureCheck)
        .where(
            FractureCheck.requested_by == user.id,
            FractureCheck.model_calls > 0,
            FractureCheck.created_at >= utcnow() - timedelta(days=1),
        )
    )
    if used >= settings.AI_PATIENT_CHECKS_PER_DAY:
        raise AppError(
            429,
            "CHECK_LIMIT",
            f"You can run {settings.AI_PATIENT_CHECKS_PER_DAY} AI checks a day. Please try again tomorrow.",
        )


def pick_instances(report: Report) -> list[DicomInstance]:
    series = [s for s in report.study.series if s.instances]
    if not series:
        raise AppError(422, "SCAN_NOT_READABLE", "This scan has no images to check.")
    if len(series) > 1 and all(len(s.instances) <= 2 for s in series):
        return [s.instances[len(s.instances) // 2] for s in series[: guardrails.MAX_IMAGES]]

    largest = max(series, key=lambda s: len(s.instances)).instances
    if len(largest) <= guardrails.MAX_IMAGES:
        return largest
    step = len(largest) / (guardrails.MAX_IMAGES + 1)
    return [largest[int(step * (k + 1))] for k in range(guardrails.MAX_IMAGES)]


def load_images(report: Report) -> tuple[list, dict]:
    images, modality, body_part = [], "", ""
    for instance in pick_instances(report):
        try:
            image, tags = imaging.from_dicom(read_instance_bytes(report, instance))
        except AppError:
            raise
        except Exception as err:
            raise AppError(422, "SCAN_NOT_READABLE", "We can't read the pixels of this scan for AI analysis.") from err
        if tags["burned_in"]:
            raise AppError(
                422,
                "TEXT_IN_IMAGE",
                "This scan has personal details printed on the image, so we won't send it to the AI.",
            )
        images.append(image)
        modality = modality or tags["modality"]
        body_part = body_part or tags["body_part"]
    return images, guardrails.safe_hints(modality, body_part)


def save(db: Session, report: Report, user: User, result: dict, image_hash: str, harness: Harness) -> FractureCheck:
    result = result | {"trace": harness.steps}
    check = FractureCheck(
        report_id=report.id,
        requested_by=user.id,
        verdict=Verdict(result["verdict"]),
        confidence=result["confidence"],
        result=result,
        image_hash=image_hash,
        model=settings.GEMINI_MODEL,
        prompt_version=fracture.PROMPT_VERSION,
        model_calls=harness.model_calls,
        total_tokens=harness.total_tokens,
        latency_ms=harness.latency_ms,
    )
    db.add(check)
    db.flush()
    log_calls(db, harness, check.id)
    db.commit()
    db.refresh(check)
    return check


def log_calls(db: Session, harness: Harness, check_id: int | None) -> None:
    for call in harness.calls:
        db.add(
            AiCall(
                purpose=f"fracture_check.{call['step']}",
                model=settings.GEMINI_MODEL,
                outcome=call["outcome"],
                error_code=call["error_code"],
                prompt_tokens=call["prompt_tokens"],
                output_tokens=call["output_tokens"],
                thinking_tokens=call["thinking_tokens"],
                latency_ms=call["latency_ms"],
                check_id=check_id,
            )
        )
