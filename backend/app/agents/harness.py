import time
from collections.abc import Callable

from app.core.errors import AppError
from app.services import gemini

Model = Callable[..., tuple[dict, dict]]


class Harness:
    def __init__(self, model: Model | None = None, max_model_calls: int = 2, thinking_budget: int | None = None):
        self.model = model or gemini.generate
        self.max_model_calls = max_model_calls
        self.thinking_budget = thinking_budget
        self.steps: list[dict] = []
        self.calls: list[dict] = []
        self.flags: list[str] = []
        self.started = time.perf_counter()

    def can_ask(self) -> bool:
        return len(self.calls) < self.max_model_calls

    def tool(self, name: str, action: Callable, *args):
        began = time.perf_counter()
        result = action(*args)
        self.steps.append({"step": name, "type": "tool", "ms": elapsed(began)})
        return result

    def ask(self, name: str, system: str, prompt: str, schema: dict, images: list[bytes]) -> dict:
        if not self.can_ask():
            raise AppError(500, "AI_BUDGET", "The AI check used up its step budget.")
        began = time.perf_counter()
        try:
            answer, used = self.model(system, prompt, schema, images, self.thinking_budget)
        except AppError as err:
            outcome = "rate_limited" if err.status == 429 else "error"
            self.record(name, outcome, began, {}, err.code)
            raise
        self.record(name, "ok", began, used, None)
        return answer

    def guard(self, name: str, flags: list[str]) -> None:
        self.flags += flags
        self.steps.append({"step": name, "type": "guard", "flags": flags})

    def record(self, name: str, outcome: str, began: float, used: dict, error_code: str | None) -> None:
        call = {
            "step": name,
            "outcome": outcome,
            "error_code": error_code,
            "prompt_tokens": used.get("prompt_tokens", 0),
            "output_tokens": used.get("output_tokens", 0),
            "thinking_tokens": used.get("thinking_tokens", 0),
            "latency_ms": elapsed(began),
        }
        self.calls.append(call)
        self.steps.append({"type": "model", "ms": call["latency_ms"], "outcome": outcome, "step": name})

    @property
    def model_calls(self) -> int:
        return sum(1 for c in self.calls if c["outcome"] == "ok")

    @property
    def total_tokens(self) -> int:
        return sum(c["prompt_tokens"] + c["output_tokens"] + c["thinking_tokens"] for c in self.calls)

    @property
    def latency_ms(self) -> int:
        return elapsed(self.started)


def elapsed(began: float) -> int:
    return int((time.perf_counter() - began) * 1000)
