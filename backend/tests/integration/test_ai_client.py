import json

import httpx
import pytest

from app.agents.limiter import limiter
from app.core.config import settings
from app.core.errors import AppError
from app.services import gemini

OK = {
    "candidates": [{"content": {"parts": [{"text": "thinking...", "thought": True}, {"text": '{"a": 1}'}]}}],
    "usageMetadata": {"promptTokenCount": 300, "candidatesTokenCount": 20, "thoughtsTokenCount": 50},
}


def busy(delay: str) -> httpx.Response:
    detail = {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": delay}
    return httpx.Response(429, json={"error": {"code": 429, "details": [detail]}})


@pytest.fixture
def replies(monkeypatch):
    queue = []
    bodies = []

    def handler(request):
        bodies.append(json.loads(request.content))
        return queue.pop(0)

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(gemini, "client", lambda: httpx.Client(base_url=gemini.API_URL, transport=transport))
    return queue, bodies


def test_reply_skips_thoughts_and_reports_usage(replies):
    queue, bodies = replies
    queue.append(httpx.Response(200, json=OK))
    answer, used = gemini.generate("s", "p", {"type": "OBJECT"}, [b"a", b"b"], thinking_budget=512)

    assert answer == {"a": 1}
    assert used == {"prompt_tokens": 300, "output_tokens": 20, "thinking_tokens": 50}
    assert bodies[0]["generationConfig"]["thinkingConfig"] == {"thinkingBudget": 512}
    assert len(bodies[0]["contents"][0]["parts"]) == 3


def test_short_rate_limit_is_retried(replies):
    queue, bodies = replies
    queue += [busy("2s"), httpx.Response(200, json=OK)]
    assert gemini.generate("s", "p", {})[0] == {"a": 1}
    assert len(bodies) == 2


def test_long_rate_limit_becomes_ai_busy_with_retry_after(replies):
    queue, bodies = replies
    queue.append(busy("41s"))
    with pytest.raises(AppError) as err:
        gemini.generate("s", "p", {})
    assert err.value.code == "AI_BUSY"
    assert err.value.headers == {"Retry-After": "41"}
    assert len(bodies) == 1


def test_server_errors_are_retried_then_fail(replies):
    queue, bodies = replies
    queue += [httpx.Response(503)] * 3
    with pytest.raises(AppError) as err:
        gemini.generate("s", "p", {})
    assert err.value.code == "AI_ERROR"
    assert len(bodies) == 3


def test_limiter_stops_calls_per_minute(replies, monkeypatch):
    queue, bodies = replies
    monkeypatch.setattr(settings, "AI_REQUESTS_PER_MINUTE", 2)
    queue += [httpx.Response(200, json=OK)] * 3
    gemini.generate("s", "p", {})
    gemini.generate("s", "p", {})
    with pytest.raises(AppError) as err:
        gemini.generate("s", "p", {})
    assert err.value.code == "AI_BUSY"
    assert len(bodies) == 2
    assert limiter.usage()["last_minute"] == 2


def test_limiter_stops_calls_per_day(replies, monkeypatch):
    queue, _ = replies
    monkeypatch.setattr(settings, "AI_REQUESTS_PER_DAY", 1)
    queue.append(httpx.Response(200, json=OK))
    gemini.generate("s", "p", {})
    with pytest.raises(AppError) as err:
        gemini.generate("s", "p", {})
    assert err.value.code == "AI_DAILY_LIMIT"


def test_no_key_means_no_call_and_no_quota_used(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    with pytest.raises(AppError) as err:
        gemini.generate("s", "p", {})
    assert err.value.code == "AI_NOT_CONFIGURED"
    assert limiter.usage()["last_day"] == 0
