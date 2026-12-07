import re

from pydantic import ValidationError

from app.schemas.consultation import MedicineIn
from app.services import gemini

SPECIALITIES = [
    "General Physician",
    "Paediatrics",
    "Dermatology",
    "Gynaecology",
    "ENT",
    "Psychiatry",
    "Cardiology",
    "Orthopaedics",
]

EMERGENCY_WORDS = [
    "chest pain",
    "can't breathe",
    "cannot breathe",
    "unconscious",
    "fainted",
    "heavy bleeding",
    "heart attack",
    "stroke",
    "suicide",
]

URGENT_REPLY = (
    "This sounds urgent. Please call 112 or go to the nearest hospital now. "
    "An online consultation isn't the right place for this."
)

CHAT_SYSTEM = f"""You are the assistant on AarogyaHub,
an Indian website for online video consultations with verified doctors.
Patients describe how they feel. Reply in 2 to 4 short, kind sentences in the language they wrote in.
Never diagnose, never name medicines or doses, and never say a condition is certain.
Pick the one speciality that fits best from this list: {", ".join(SPECIALITIES)}.
Use "None" if the message is not about health.
Set urgent to true for anything that may need emergency care, and then tell them to call 112.
You can also answer questions about using AarogyaHub: booking, fees, reports and video calls."""

CHAT_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "reply": {"type": "STRING"},
        "urgent": {"type": "BOOLEAN"},
        "specialization": {"type": "STRING", "enum": [*SPECIALITIES, "None"]},
    },
    "required": ["reply", "urgent", "specialization"],
}

PRESCRIPTION_SYSTEM = """You help a licensed doctor in India draft a prescription.
The doctor reviews and edits every line.
Suggest common, guideline-based first-line medicines with generic names,
age-appropriate doses, how often and for how many days.
Never suggest anything the patient is allergic to. Keep it short: usually 1 to 4 medicines.
Put drug interactions, allergy concerns and anything the doctor should double-check in warnings."""

PRESCRIPTION_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "medicines": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "name": {"type": "STRING"},
                    "dose": {"type": "STRING"},
                    "frequency": {"type": "STRING"},
                    "days": {"type": "INTEGER"},
                    "notes": {"type": "STRING"},
                },
                "required": ["name", "frequency"],
            },
        },
        "advice": {"type": "STRING"},
        "follow_up_days": {"type": "INTEGER"},
        "warnings": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": ["medicines", "advice", "warnings"],
}

SCAN_SYSTEM = """You give decision support to a doctor looking at one image from a medical scan.
Describe what you see in plain clinical language: notable findings, an overall impression, and how confident you are.
This is not a diagnosis. Say clearly what one image cannot show, and when the image quality limits what you can say."""

SCAN_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "findings": {"type": "ARRAY", "items": {"type": "STRING"}},
        "impression": {"type": "STRING"},
        "confidence": {"type": "STRING", "enum": ["low", "medium", "high"]},
        "limitations": {"type": "STRING"},
    },
    "required": ["findings", "impression", "confidence", "limitations"],
}


def is_emergency(message: str) -> bool:
    text = message.lower()
    return any(re.search(rf"(^|[^a-z]){re.escape(word)}", text) for word in EMERGENCY_WORDS)


def chat(message: str, context: str = "") -> dict:
    if is_emergency(message):
        return {"reply": URGENT_REPLY, "urgent": True, "specialization": None}
    prompt = f"{context}\n\nPatient message:\n{message}" if context else message
    answer = gemini.generate_json(CHAT_SYSTEM, prompt, CHAT_SCHEMA)
    specialization = answer.get("specialization")
    return {
        "reply": str(answer.get("reply", "")).strip() or "Could you tell me a little more?",
        "urgent": bool(answer.get("urgent")),
        "specialization": specialization if specialization in SPECIALITIES else None,
    }


def draft_prescription(
    symptoms: str | None, diagnosis: str, age: int | None, gender: str | None, allergies: str | None
) -> dict:
    prompt = "\n".join(
        [
            f"Diagnosis: {diagnosis}",
            f"Symptoms: {symptoms or 'not given'}",
            f"Age: {age if age is not None else 'unknown'}",
            f"Gender: {gender or 'unknown'}",
            f"Allergies: {allergies or 'none recorded'}",
        ]
    )
    answer = gemini.generate_json(PRESCRIPTION_SYSTEM, prompt, PRESCRIPTION_SCHEMA)

    medicines = []
    for item in answer.get("medicines") or []:
        try:
            medicines.append(MedicineIn.model_validate(item).model_dump())
        except ValidationError:
            continue
    follow_up = answer.get("follow_up_days")
    return {
        "medicines": medicines[:10],
        "advice": str(answer.get("advice") or "").strip(),
        "follow_up_days": follow_up if isinstance(follow_up, int) and 0 < follow_up <= 365 else None,
        "warnings": [str(w) for w in answer.get("warnings") or []][:10],
    }


def analyse_scan(png: bytes, modality: str | None, body_part: str | None, description: str | None) -> dict:
    prompt = "\n".join(
        [
            f"Modality: {modality or 'unknown'}",
            f"Body part: {body_part or 'unknown'}",
            f"Study: {description or 'unknown'}",
            "Describe this image.",
        ]
    )
    answer = gemini.generate_json(SCAN_SYSTEM, prompt, SCAN_SCHEMA, image_png=png)
    confidence = answer.get("confidence")
    return {
        "findings": [str(f) for f in answer.get("findings") or []][:10],
        "impression": str(answer.get("impression") or "").strip(),
        "confidence": confidence if confidence in ("low", "medium", "high") else "low",
        "limitations": str(answer.get("limitations") or "").strip(),
    }
