"""In-memory per-IP sliding-window rate limiters (single and multi-window) for Live Ask and Uploads."""

import math
import os
import threading
import time
from collections import deque
from collections.abc import Sequence
from dataclasses import dataclass

from fastapi import Request

DEFAULT_RATE_LIMIT_PER_HOUR = 15
DEFAULT_LIVE_RATE_LIMIT_PER_MINUTE = 10
DEFAULT_LIVE_RATE_LIMIT_PER_DAY = 30
DEFAULT_UPLOAD_RATE_LIMIT_PER_DAY = 2
MINUTE_S = 60
WINDOW_S = 3600
DAY_S = 86400


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    return int(raw) if raw is not None and raw.strip() != "" else default


def default_rate_limit_per_hour() -> int:
    return _env_int("LIVE_RATE_LIMIT_PER_HOUR", DEFAULT_RATE_LIMIT_PER_HOUR)


def default_live_rate_limits() -> tuple[tuple[int, int], ...]:
    per_min = _env_int("LIVE_RATE_LIMIT_PER_MINUTE", DEFAULT_LIVE_RATE_LIMIT_PER_MINUTE)
    per_day = _env_int("LIVE_RATE_LIMIT_PER_DAY", DEFAULT_LIVE_RATE_LIMIT_PER_DAY)
    return ((per_min, MINUTE_S), (per_day, DAY_S))


def default_upload_rate_limit_per_day() -> int:
    return _env_int("UPLOAD_RATE_LIMIT_PER_DAY", DEFAULT_UPLOAD_RATE_LIMIT_PER_DAY)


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
        self.rules: tuple[tuple[int, int], ...] = ((limit, window_s),)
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


class MultiWindowRateLimiter:
    """Atomic multi-window sliding-window limiter (e.g. 10/minute AND 30/day) keyed by client IP."""

    def __init__(self, rules: Sequence[tuple[int, int]]):
        self.rules: tuple[tuple[int, int], ...] = tuple((int(limit), int(window_s)) for limit, window_s in rules)
        self._max_window_s = max((w for _, w in self.rules), default=0)
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> RateLimitDecision:
        now = time.monotonic()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            max_cutoff = now - self._max_window_s
            while hits and hits[0] <= max_cutoff:
                hits.popleft()

            for limit, window_s in self.rules:
                if limit <= 0:
                    return RateLimitDecision(False, window_s, limit, window_s)
                cutoff = now - window_s
                recent = [t for t in hits if t > cutoff]
                if len(recent) >= limit:
                    retry_after = max(1, math.ceil(recent[0] + window_s - now))
                    return RateLimitDecision(False, retry_after, limit, window_s)

            hits.append(now)
            return RateLimitDecision(True, 0, 0, 0)
