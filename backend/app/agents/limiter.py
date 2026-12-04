import threading
import time
from collections import deque

from app.core.config import settings
from app.core.errors import AppError

MINUTE = 60
DAY = 24 * 60 * 60


class RateLimiter:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.calls: deque[float] = deque()

    def acquire(self) -> None:
        with self.lock:
            now = time.monotonic()
            while self.calls and now - self.calls[0] > DAY:
                self.calls.popleft()
            if len(self.calls) >= settings.AI_REQUESTS_PER_DAY:
                raise AppError(
                    429,
                    "AI_DAILY_LIMIT",
                    "The AI has reached its daily limit. Please try again tomorrow.",
                    {"Retry-After": str(int(DAY - (now - self.calls[0])) + 1)},
                )
            last_minute = [t for t in self.calls if now - t < MINUTE]
            if len(last_minute) >= settings.AI_REQUESTS_PER_MINUTE:
                wait = int(MINUTE - (now - last_minute[0])) + 1
                raise AppError(
                    429,
                    "AI_BUSY",
                    f"The AI is busy right now. Please try again in {wait} seconds.",
                    {"Retry-After": str(wait)},
                )
            self.calls.append(now)

    def usage(self) -> dict:
        with self.lock:
            now = time.monotonic()
            return {
                "last_minute": sum(1 for t in self.calls if now - t < MINUTE),
                "last_day": sum(1 for t in self.calls if now - t < DAY),
                "per_minute_limit": settings.AI_REQUESTS_PER_MINUTE,
                "per_day_limit": settings.AI_REQUESTS_PER_DAY,
            }

    def reset(self) -> None:
        with self.lock:
            self.calls.clear()


limiter = RateLimiter()
