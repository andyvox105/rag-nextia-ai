"""GET /api/questions/presets and POST /api/ask. The audience always comes from the verified JWT role."""

import re
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from policy_assistant.assistant import ask
from policy_assistant.config import Settings, make_provider
from policy_assistant.evaluate import load_questions
from policy_assistant.providers import ProviderError, RecordingNotFound
from policy_assistant.search import METHODS

from .auth import User, audience_for, get_current_user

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
    model: Literal[MOCK_MODELS] = "chat-small"

    @field_validator("as_of")
    @classmethod
    def valid_as_of(cls, v: str) -> str:
        if v in ("today", "none"):
            return v
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
            raise ValueError("as_of must be 'today', 'none' or an ISO date (YYYY-MM-DD)")
        date.fromisoformat(v)
        return v


def provider_for(request: Request, body: AskRequest):
    """Provider selection. mock: the recorded replay. live: built by the app's provider_factory (ticket 03)."""
    if body.mode == "mock":
        return make_provider(Settings(provider="mock", model=body.model))
    raise HTTPException(501, "Live mode is not available yet")


def chunk_json(c) -> dict:
    return {"chunk_id": c.chunk_id, "doc_id": c.doc_id, "title": c.title, "version": c.version,
            "effective_from": c.effective_from, "effective_to": c.effective_to, "access": c.access,
            "section": " > ".join(c.sections), "text": c.text}


@router.post("/ask")
def ask_endpoint(body: AskRequest, request: Request, user: User = Depends(get_current_user)):
    audience = audience_for(user)
    as_of = date.today().isoformat() if body.as_of in ("today", "none") else body.as_of
    provider = provider_for(request, body)
    result = ask(body.question, as_of, request.app.state.retriever, provider, body.model, body.method, body.k,
                 audience=audience, use_date_filter=body.as_of != "none")
    completion = result.completion
    meta = {"model": getattr(completion, "model", body.model), "input_tokens": getattr(completion, "input_tokens", 0),
            "output_tokens": getattr(completion, "output_tokens", 0), "latency_s": getattr(completion, "latency_s", 0.0),
            "note": getattr(completion, "note", ""), "mode": body.mode, "audience": audience}
    answer = None
    if result.answer is not None:
        answer = {"answerable": result.answer.answerable, "answer": result.answer.answer,
                  "claims": [{"text": c.text, "chunk_ids": list(c.chunk_ids), "ok": c.ok, "problems": c.problems,
                              "note": c.note} for c in result.checks]}
    out = {"answer": answer,
           "context": {"tokens": result.context.tokens, "chunks": [chunk_json(c) for c in result.context.chunks],
                       "dropped": [{"chunk_id": i, "reason": r} for i, r in result.context.dropped]},
           "meta": meta, "problem": result.problem}
    if result.problem:
        out["error"] = "recording_not_found" if body.mode == "mock" and "No recording" in result.problem \
            else "provider_error"
    return out
