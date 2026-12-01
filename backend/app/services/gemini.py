import base64
import json

import httpx

from app.core.config import settings
from app.core.errors import AppError

API_URL = "https://generativelanguage.googleapis.com/v1beta/models"


def generate_json(system: str, prompt: str, schema: dict, image_png: bytes | None = None) -> dict:
    if not settings.GEMINI_API_KEY:
        raise AppError(503, "AI_NOT_CONFIGURED", "The AI assistant isn't set up yet. Add GEMINI_API_KEY to .env.")

    parts: list[dict] = [{"text": prompt}]
    if image_png:
        parts.append({"inline_data": {"mime_type": "image/png", "data": base64.b64encode(image_png).decode()}})
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": schema,
            "temperature": 0.2,
        },
    }

    try:
        with client() as http:
            res = http.post(f"/{settings.GEMINI_MODEL}:generateContent", json=body)
        res.raise_for_status()
        text = res.json()["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(text)
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as err:
        raise AppError(502, "AI_ERROR", "The AI assistant couldn't answer just now. Please try again.") from err


def client() -> httpx.Client:
    return httpx.Client(base_url=API_URL, headers={"x-goog-api-key": settings.GEMINI_API_KEY}, timeout=60)
