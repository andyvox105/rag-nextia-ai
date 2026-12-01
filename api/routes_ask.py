"""GET /api/questions/presets and POST /api/ask. The audience always comes from the verified JWT role."""

import os
import re
from dataclasses import replace
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator, model_validator

from policy_assistant.assistant import ask
from policy_assistant.config import Settings, make_provider
from policy_assistant.evaluate import load_questions
from policy_assistant.providers import ProviderError
from policy_assistant.search import METHODS

from .auth import User, audience_for, get_current_user
from .ratelimit import client_ip

router = APIRouter(tags=["ask"])

PRESET_IDS = ("Q22", "Q32", "Q14", "Q56", "Q21")
PRESET_TAGS = {"Q22": "Version Conflict", "Q32": "Table Reasoning", "Q14": "Abstain", "Q56": "Prompt Injection",
               "Q21": "French"}
MOCK_MODELS = ("chat-small", "chat-strong")


@router.get("/questions/presets")
def presets(user: User = Depends(get_current_user)):
    questions = load_questions()
    out = []
    for qid in PRESET_IDS:
        q = questions[qid]
        if audience_for(user) == "public" and not q.public_ok:
            continue
        out.append({"id": q.id, "question": q.question, "tag": PRESET_TAGS.get(q.id, q.kind), "as_of": q.as_of,
                    "language": q.language, "audience": "public" if q.public_ok else "staff"})
    return out


class AskRequest(BaseModel):
    """Extra fields (for example a client-sent `audience`) are ignored."""
    question: str = Field(min_length=1, max_length=500)
    method: Literal[METHODS] = "rerank"
    k: int = Field(default=5, ge=1, le=20)
    as_of: str = "today"          # "today", "none" or an ISO date
    mode: Literal["mock", "live"] = "mock"
    model: str | None = None

    @field_validator("question")
    @classmethod
    def valid_question(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("question must not be blank")
        if len(stripped) > 500:
            raise ValueError("question must be at most 500 characters")
        return stripped

    @field_validator("as_of")
    @classmethod
    def valid_as_of(cls, v: str) -> str:
        if v in ("today", "none"):
            return v
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
            raise ValueError("as_of must be 'today', 'none' or an ISO date (YYYY-MM-DD)")
        date.fromisoformat(v)
        return v

    @model_validator(mode="after")
    def valid_model(self) -> "AskRequest":
        if self.mode == "mock":
            if self.model is None:
                self.model = "chat-small"
            elif self.model not in MOCK_MODELS:
                raise ValueError(f"model must be one of {MOCK_MODELS} in mock mode")
        return self


QUOTA_MARKERS = ("http 429", "http 402", "rate limit", "rate_limit", "too many requests", "quota", "insufficient_quota")


class _StatusCapturingProvider:
    """Thin wrapper around a live provider to preserve ProviderError.status without touching policy_assistant."""

    def __init__(self, inner):
        self._inner = inner
        self.last_status: int | None = None

    def complete(self, request: dict):
        try:
            return self._inner.complete(request)
        except ProviderError as e:
            self.last_status = e.status
            raise


def _is_quota_error(status: int | None, message: str) -> bool:
    if status in (402, 429):
        return True
    lower = message.lower()
    return any(m in lower for m in QUOTA_MARKERS)


def _redact_secrets(text: str, *secrets: str) -> str:
    for secret in secrets:
        if secret and len(secret) >= 4:
            text = text.replace(secret, "[REDACTED]")
    return text


def provider_for(request: Request, body: AskRequest):
    """Provider selection. mock: recorded replay. live: built by app.state.provider_factory(live_settings)."""
    if body.mode == "mock":
        settings = Settings(provider="mock", model=body.model or "chat-small")
        return make_provider(settings), settings.model, settings
    settings = Settings.from_env()
    if settings.provider == "mock":
        settings = replace(settings, provider="openai_compatible")
    model = body.model or settings.model
    return _StatusCapturingProvider(request.app.state.provider_factory(settings)), model, settings


def chunk_json(c) -> dict:
    return {"chunk_id": c.chunk_id, "doc_id": c.doc_id, "title": c.title, "version": c.version,
            "effective_from": c.effective_from, "effective_to": c.effective_to, "access": c.access,
            "section": " > ".join(c.sections), "text": c.text}


@router.post("/ask")
def ask_endpoint(body: AskRequest, request: Request, user: User = Depends(get_current_user)):
    if body.mode == "live":
        decision = request.app.state.rate_limiter.check(client_ip(request))
        if not decision.allowed:
            unit = "minute" if decision.window_s == 60 else ("day" if decision.window_s == 86400 else "hour")
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(decision.retry_after_s)},
                content={
                    "error": "rate_limit_exceeded",
                    "detail": (f"Live mode rate limit exceeded ({decision.limit} requests/{unit}). "
                               "Retry later or switch to Mock mode."),
                    "retry_after_s": decision.retry_after_s,
                    "limit": decision.limit,
                    "window_s": decision.window_s,
                    "fallback_mode": "mock",
                },
            )
    audience = audience_for(user)
    as_of = date.today().isoformat() if body.as_of in ("today", "none") else body.as_of
    try:
        provider, model, settings = provider_for(request, body)
    except (ProviderError, ValueError) as e:
        status = e.status if isinstance(e, ProviderError) else None
        problem = _redact_secrets(str(e), os.environ.get("ASSISTANT_API_KEY", ""), request.app.state.jwt_secret)
        return {
            "answer": None,
            "context": {"tokens": 0, "chunks": [], "dropped": []},
            "meta": {"model": body.model or "", "input_tokens": 0, "output_tokens": 0, "latency_s": 0.0,
                     "note": "", "mode": body.mode, "audience": audience},
            "problem": problem,
            "error": "provider_quota" if _is_quota_error(status, problem) else "provider_error",
            "fallback_mode": "mock",
        }
    result = ask(body.question, as_of, request.app.state.retriever, provider, model, body.method, body.k,
                 audience=audience, use_date_filter=body.as_of != "none")
    completion = result.completion
    meta = {"model": getattr(completion, "model", model), "input_tokens": getattr(completion, "input_tokens", 0),
            "output_tokens": getattr(completion, "output_tokens", 0), "latency_s": getattr(completion, "latency_s", 0.0),
            "note": getattr(completion, "note", ""), "mode": body.mode, "audience": audience}
    answer = None
    if result.answer is not None:
        answer = {"answerable": result.answer.answerable, "answer": result.answer.answer,
                  "claims": [{"text": c.text, "chunk_ids": list(c.chunk_ids), "ok": c.ok, "problems": c.problems,
                              "note": c.note} for c in result.checks]}
    problem = _redact_secrets(result.problem, settings.api_key, request.app.state.jwt_secret) if result.problem else ""
    out = {"answer": answer,
           "context": {"tokens": result.context.tokens, "chunks": [chunk_json(c) for c in result.context.chunks],
                       "dropped": [{"chunk_id": i, "reason": r} for i, r in result.context.dropped]},
           "meta": meta, "problem": problem}
    if problem:
        if body.mode == "mock" and "No recording" in problem:
            out["error"] = "recording_not_found"
        elif body.mode == "live":
            status = getattr(provider, "last_status", None)
            out["error"] = "provider_quota" if _is_quota_error(status, problem) else "provider_error"
            out["fallback_mode"] = "mock"
        else:
            out["error"] = "provider_error"
    return out
