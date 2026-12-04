import base64
import json
import time

import httpx

from app.agents.limiter import limiter
from app.core.config import settings
from app.core.errors import AppError

API_URL = "https://generativelanguage.googleapis.com/v1beta/models"
ATTEMPTS = 3
LONGEST_WAIT = 5
pause = time.sleep


def generate(
    system: str,
    prompt: str,
    schema: dict,
    images: list[bytes] | None = None,
    thinking_budget: int | None = None,
) -> tuple[dict, dict]:
    if not settings.GEMINI_API_KEY:
        raise AppError(503, "AI_NOT_CONFIGURED", "The AI assistant isn't set up yet. Add GEMINI_API_KEY to .env.")

    parts: list[dict] = [{"text": prompt}]
    for image in images or []:
        parts.append({"inline_data": {"mime_type": "image/png", "data": base64.b64encode(image).decode()}})
    config: dict = {"responseMimeType": "application/json", "responseSchema": schema, "temperature": 0.2}
    if thinking_budget is not None:
        config["thinkingConfig"] = {"thinkingBudget": thinking_budget}
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": config,
    }

    limiter.acquire()
    try:
        res = send(body)
        data = res.json()
        candidate = data["candidates"][0]
        text = "".join(p.get("text", "") for p in candidate["content"]["parts"] if not p.get("thought"))
        return json.loads(text), usage(data.get("usageMetadata") or {})
    except AppError:
        raise
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as err:
        raise AppError(502, "AI_ERROR", "The AI assistant couldn't answer just now. Please try again.") from err


def generate_json(system: str, prompt: str, schema: dict, image_png: bytes | None = None) -> dict:
    return generate(system, prompt, schema, [image_png] if image_png else None)[0]


def send(body: dict) -> httpx.Response:
    for attempt in range(ATTEMPTS):
        with client() as http:
            res = http.post(f"/{settings.GEMINI_MODEL}:generateContent", json=body)
        if res.status_code not in (429, 500, 503):
            res.raise_for_status()
            return res
        wait = retry_delay(res, attempt)
        if attempt == ATTEMPTS - 1 or wait > LONGEST_WAIT:
            break
        pause(wait)

    if res.status_code == 429:
        wait = max(int(retry_delay(res, 0)), 1)
        raise AppError(
            429,
            "AI_BUSY",
            f"The AI is busy right now. Please try again in {wait} seconds.",
            {"Retry-After": str(wait)},
        )
    res.raise_for_status()
    return res


def retry_delay(res: httpx.Response, attempt: int) -> float:
    try:
        for detail in res.json()["error"]["details"]:
            if str(detail.get("@type", "")).endswith("RetryInfo"):
                return float(str(detail["retryDelay"]).rstrip("s"))
    except (ValueError, KeyError, TypeError):
        pass
    return float(2**attempt)


def usage(meta: dict) -> dict:
    return {
        "prompt_tokens": int(meta.get("promptTokenCount") or 0),
        "output_tokens": int(meta.get("candidatesTokenCount") or 0),
        "thinking_tokens": int(meta.get("thoughtsTokenCount") or 0),
    }


def client() -> httpx.Client:
    return httpx.Client(base_url=API_URL, headers={"x-goog-api-key": settings.GEMINI_API_KEY}, timeout=60)
