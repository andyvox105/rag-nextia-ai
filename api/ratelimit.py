"""In-memory per-IP sliding-window rate limiter for live mode requests."""

import math
import os
import threading
import time
from collections import deque
from dataclasses import dataclass

from fastapi import Request

DEFAULT_RATE_LIMIT_PER_HOUR = 15
WINDOW_S = 3600


def default_rate_limit_per_hour() -> int:
    raw = os.environ.get("LIVE_RATE_LIMIT_PER_HOUR")
    return int(raw) if raw is not None and raw.strip() != "" else DEFAULT_RATE_LIMIT_PER_HOUR


def client_ip(request: Request) -> str:
    """First hop of X-Forwarded-For (behind reverse proxies like HF Spaces), else socket peer."""
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        first = xff.split(",", 1)[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


@dataclass(frozen=True)
class RateLimitDecision:
    allowed: bool
    retry_after_s: int
    limit: int
    window_s: int


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client IP."""

    def __init__(self, limit: int = DEFAULT_RATE_LIMIT_PER_HOUR, window_s: int = WINDOW_S):
        self.limit = limit
        self.window_s = window_s
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> RateLimitDecision:
        now = time.monotonic()
        cutoff = now - self.window_s
        with self._lock:
            if self.limit <= 0:
                return RateLimitDecision(False, self.window_s, self.limit, self.window_s)
            hits = self._hits.setdefault(key, deque())
            while hits and hits[0] <= cutoff:
                hits.popleft()
            if len(hits) >= self.limit:
                retry_after = max(1, math.ceil(hits[0] + self.window_s - now))
                return RateLimitDecision(False, retry_after, self.limit, self.window_s)
            hits.append(now)
            return RateLimitDecision(True, 0, self.limit, self.window_s)
