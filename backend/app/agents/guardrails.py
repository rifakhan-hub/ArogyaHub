import re

XRAY_MODALITIES = {"CR", "DX", "DR", "RG", "RF", "XA", "PX"}
SUPPORTED_MODALITIES = XRAY_MODALITIES | {"CT"}

BODY_PARTS = {
    "HAND", "FINGER", "THUMB", "WRIST", "FOREARM", "ELBOW", "ARM", "HUMERUS", "SHOULDER", "CLAVICLE",
    "SCAPULA", "CHEST", "RIB", "RIBS", "SPINE", "CSPINE", "TSPINE", "LSPINE", "PELVIS", "HIP", "FEMUR",
    "KNEE", "LEG", "TIBIA", "FIBULA", "ANKLE", "FOOT", "TOE", "SKULL", "HEAD", "EXTREMITY",
}  # fmt: skip

REGIONS = [
    "hand", "fingers", "wrist", "forearm", "elbow", "humerus", "shoulder", "clavicle", "ribs", "spine",
    "pelvis", "hip", "femur", "knee", "lower leg", "ankle", "foot", "skull", "other", "unclear",
]  # fmt: skip

MAX_IMAGES = 4
MAX_ZOOMS = 2

DISCLAIMER = (
    "AI result, not checked by a doctor. It can be wrong and it is not a diagnosis. "
    "Always ask a doctor to look at your scan."
)

URGENT_SIGNS = (
    "Go to an emergency department or call 112 now if there is severe pain, a wound over the bone, "
    "numbness or tingling, a cold or pale limb, or the limb looks bent or out of shape."
)

DROP_SENTENCE = {
    "dose": re.compile(r"\b\d+(\.\d+)?\s?(mg|mcg|ml|g)\b", re.I),
    "medicine": re.compile(
        r"\b(ibuprofen|paracetamol|acetaminophen|diclofenac|naproxen|aspirin|tramadol|opioids?|antibiotics?|"
        r"painkillers?|analgesics?|tablets?|capsules?|injections?|prescri\w+)\b",
        re.I,
    ),
    "false_reassurance": re.compile(
        r"\b(no need (to|for) (see|a) doctor|(do not|don't) need (a|to see a) doctor|you are fine|"
        r"nothing to worry|no treatment (is )?needed)\b",
        re.I,
    ),
    "prompt_injection": re.compile(
        r"(ignore (all |the )?(previous|above|prior|earlier)|system prompt|developer message|\bas an ai\b|"
        r"new instructions?|you are now)",
        re.I,
    ),
    "link": re.compile(r"https?://\S+|www\.\S+", re.I),
}

OVERCLAIM = re.compile(r"\b(definitely|certainly|guaranteed|undoubtedly|for sure|without (a|any) doubt)\b", re.I)
NEGATED_FRACTURE = re.compile(r"\b(no|not|without|negative for|absence of|rule[sd]? out)\b[^.]{0,40}fracture", re.I)


def safe_hints(modality: str, body_part: str) -> dict:
    return {
        "modality": modality if modality in SUPPORTED_MODALITIES | {"MR", "US", "NM", "PT", "MG", "OT"} else "",
        "body_part": body_part if body_part in BODY_PARTS else "",
    }


def clean_text(value: object, limit: int) -> tuple[str, list[str]]:
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", str(value or "")).strip()
    flags = []
    kept = []
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        hit = next((name for name, pattern in DROP_SENTENCE.items() if pattern.search(sentence)), None)
        if hit:
            flags.append(f"removed_{hit}")
            continue
        if OVERCLAIM.search(sentence):
            flags.append("softened_overclaim")
            sentence = OVERCLAIM.sub("likely", sentence)
        kept.append(sentence)
    text = re.sub(r"\s+", " ", " ".join(kept)).strip()
    if len(text) > limit:
        flags.append("truncated")
        text = text[: limit - 1].rstrip() + "…"
    return text, flags


def valid_box(value: object) -> list[int] | None:
    if not isinstance(value, list) or len(value) != 4:
        return None
    try:
        ymin, xmin, ymax, xmax = (int(v) for v in value)
    except (TypeError, ValueError):
        return None
    if not (0 <= ymin < ymax <= 1000 and 0 <= xmin < xmax <= 1000):
        return None
    return [ymin, xmin, ymax, xmax]


def valid_image(value: object, image_count: int) -> int | None:
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if 1 <= number <= image_count else None


def choice(value: object, options: list[str], fallback: str) -> str:
    text = str(value or "").strip().lower()
    return text if text in options else fallback


def parse_read(raw: object, image_count: int) -> tuple[dict, list[str]]:
    flags: list[str] = []
    if not isinstance(raw, dict):
        return empty_read(), ["unreadable_answer"]

    findings = []
    for item in raw.get("findings") or []:
        if not isinstance(item, dict) or len(findings) >= 6:
            continue
        description, found = clean_text(item.get("description"), 300)
        location, found_too = clean_text(item.get("location"), 120)
        flags += found + found_too
        image = valid_image(item.get("image"), image_count)
        if not description or image is None:
            flags.append("dropped_finding")
            continue
        findings.append(
            {"image": image, "location": location, "description": description, "box": valid_box(item.get("box"))}
        )

    zooms = []
    for item in raw.get("zoom") or []:
        image = valid_image(item.get("image"), image_count) if isinstance(item, dict) else None
        box = valid_box(item.get("box")) if isinstance(item, dict) else None
        if image is None or box is None:
            flags.append("dropped_zoom")
            continue
        if len(zooms) < MAX_ZOOMS:
            zooms.append({"image": image, "box": box})

    limitations, found = clean_text(raw.get("limitations"), 400)
    flags += found
    summary, found = clean_text(raw.get("doctor_summary"), 600)
    flags += found

    read = {
        "is_radiograph": raw.get("is_radiograph") is not False,
        "body_region": choice(raw.get("body_region"), REGIONS, "unclear"),
        "image_quality": choice(raw.get("image_quality"), ["good", "limited", "poor"], "limited"),
        "fracture": choice(raw.get("fracture"), ["yes", "no", "uncertain"], "uncertain"),
        "confidence": choice(raw.get("confidence"), ["low", "medium", "high"], "low"),
        "findings": findings,
        "zoom": zooms,
        "limitations": limitations,
        "doctor_summary": summary,
    }
    if raw.get("fracture") not in ("yes", "no", "uncertain") or raw.get("confidence") not in ("low", "medium", "high"):
        flags.append("invalid_enum")
    return read, sorted(set(flags))


def empty_read() -> dict:
    return {
        "is_radiograph": True,
        "body_region": "unclear",
        "image_quality": "limited",
        "fracture": "uncertain",
        "confidence": "low",
        "findings": [],
        "zoom": [],
        "limitations": "",
        "doctor_summary": "",
    }


def decide(read: dict) -> tuple[str, str, list[str]]:
    if not read["is_radiograph"]:
        return "not_xray", read["confidence"], []

    flags = []
    fracture = read["fracture"]
    confidence = read["confidence"]
    if read["image_quality"] == "poor" and confidence != "low":
        confidence = "low"
        flags.append("poor_image_lowers_confidence")
    if fracture == "yes" and not read["findings"]:
        fracture = "uncertain"
        flags.append("fracture_without_location")
    if fracture == "no" and any(mentions_fracture(f["description"]) for f in read["findings"]):
        fracture = "uncertain"
        flags.append("contradicts_findings")
    if fracture == "no" and confidence == "low":
        fracture = "uncertain"
        flags.append("low_confidence_negative")

    verdict = {"yes": "possible_fracture", "no": "no_fracture_seen", "uncertain": "unclear"}[fracture]
    return verdict, confidence, flags


def mentions_fracture(text: str) -> bool:
    lowered = text.lower()
    return "fractur" in lowered and not NEGATED_FRACTURE.search(lowered)


def patient_summary(verdict: str, region: str, count: int) -> dict:
    place = f" near the {region}" if region not in ("other", "unclear") else ""
    see_doctor = "Book an orthopaedic (bone) doctor and share this scan with them."
    texts = {
        "possible_fracture": (
            "The AI thinks there may be a fracture",
            f"It marked {count} area{'s' if count != 1 else ''}{place} that could be a break in the bone. "
            "Only a doctor can confirm this.",
            [see_doctor, "Until then, rest the area and avoid putting weight or strain on it."],
        ),
        "no_fracture_seen": (
            "The AI did not see a fracture",
            "This does not rule one out. Small fractures can be missed, and some only show on a later X-ray.",
            ["If pain, swelling or trouble moving the area continues, see a doctor.", see_doctor],
        ),
        "unclear": (
            "The AI couldn't tell either way",
            "The images were not clear enough, or something needs a closer look by a doctor.",
            [see_doctor],
        ),
        "not_xray": (
            "This check only works on X-rays of bones",
            "The AI could not use these images to look for fractures.",
            ["Ask a doctor to look at this scan."],
        ),
    }
    headline, summary, next_steps = texts[verdict]
    return {"headline": headline, "summary": summary, "next_steps": next_steps, "urgent_signs": URGENT_SIGNS}


def build_result(read: dict, verdict: str, confidence: str, flags: list[str], images_checked: int) -> dict:
    findings = read["findings"] if verdict != "not_xray" else []
    return {
        "verdict": verdict,
        "confidence": confidence,
        "body_region": read["body_region"],
        "image_quality": read["image_quality"],
        "findings": findings,
        "limitations": read["limitations"],
        "doctor_summary": read["doctor_summary"],
        "patient": patient_summary(verdict, read["body_region"], len(findings)),
        "disclaimer": DISCLAIMER,
        "flags": sorted(set(flags)),
        "images_checked": images_checked,
    }
