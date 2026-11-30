"""Presets and /api/ask (mock mode) with RBAC, through HTTP against a real Store and Retriever in a tmp dir."""

import pytest
from fastapi.testclient import TestClient

from api import create_app
from policy_assistant.documents import CORPUS

SECRET = "test-secret-at-least-32-bytes-long-0123456789"
Q22 = "An order was delivered on 20 October 2026. Can the customer return an unused item on 1 December 2026?"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("api_ask")
    app = create_app(index_path=tmp / "index.sqlite", corpus_dir=CORPUS / "documents",
                     uploads_dir=tmp / "uploads", jwt_secret=SECRET)
    with TestClient(app) as c:
        yield c


def headers(client, role):
    r = client.post("/api/auth/login", json={"email": f"{role}@demo.local", "password": f"{role}-demo"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def ask(client, role="staff", **body):
    payload = {"question": Q22, "mode": "mock", "model": "chat-small", "method": "rerank", "as_of": "2026-10-20"}
    payload.update(body)
    return client.post("/api/ask", json=payload, headers=headers(client, role))


# --- presets

def test_presets_require_a_token(client):
    assert client.get("/api/questions/presets").status_code == 401


@pytest.mark.parametrize("role", ["public", "staff", "admin"])
def test_presets_are_the_five_curated_questions(client, role):
    r = client.get("/api/questions/presets", headers=headers(client, role))
    assert r.status_code == 200
    presets = r.json()
    assert [p["id"] for p in presets] == ["Q22", "Q32", "Q14", "Q56", "Q21"]
    q22 = presets[0]
    assert q22["question"] == Q22 and q22["as_of"] == "2026-10-20" and q22["language"] == "en"
    assert q22["audience"] == "public" and q22["tag"] == "Version Conflict"
    assert [p["tag"] for p in presets] == ["Version Conflict", "Table Reasoning", "Abstain", "Prompt Injection", "French"]


def test_staff_only_presets_are_hidden_from_public(client, monkeypatch):
    import api.routes_ask as routes
    monkeypatch.setattr(routes, "PRESET_IDS", ("Q22", "Q43"))   # Q43 is not public_ok
    from policy_assistant.evaluate import load_questions
    assert not load_questions()["Q43"].public_ok
    pub = [p["id"] for p in client.get("/api/questions/presets", headers=headers(client, "public")).json()]
    stf = [p["id"] for p in client.get("/api/questions/presets", headers=headers(client, "staff")).json()]
    assert pub == ["Q22"] and stf == ["Q22", "Q43"]


# --- ask

def test_ask_requires_a_token(client):
    assert client.post("/api/ask", json={"question": Q22}).status_code == 401


def test_mock_ask_returns_the_documented_schema(client):
    r = ask(client)
    assert r.status_code == 200
    body = r.json()
    assert body["problem"] == "" and body["answer"]["answerable"] is True
    assert body["answer"]["answer"]
    claim = body["answer"]["claims"][0]
    assert set(claim) == {"text", "chunk_ids", "ok", "problems", "note"}
    assert isinstance(claim["ok"], bool) and isinstance(claim["problems"], list)
    chunk = body["context"]["chunks"][0]
    assert set(chunk) == {"chunk_id", "doc_id", "title", "version", "effective_from", "effective_to", "access",
                          "section", "text"}
    assert body["context"]["tokens"] > 0 and isinstance(body["context"]["dropped"], list)
    assert set(body["meta"]) == {"model", "input_tokens", "output_tokens", "latency_s", "note", "mode", "audience"}
    assert body["meta"]["mode"] == "mock" and body["meta"]["audience"] == "staff"
    cited = {i for c in body["answer"]["claims"] for i in c["chunk_ids"]}
    assert cited <= {c["chunk_id"] for c in body["context"]["chunks"]}


def test_chat_strong_is_replayed_too(client):
    r = ask(client, model="chat-strong")
    assert r.status_code == 200 and r.json()["problem"] == ""
    assert r.json()["meta"]["model"] != ask(client).json()["meta"]["model"]


def test_abstaining_question_has_no_claims(client):
    r = ask(client, question="Do we offer a student discount?", as_of="2026-10-09")
    assert r.json()["answer"]["answerable"] is False and r.json()["answer"]["claims"] == []


def test_client_audience_is_ignored_and_public_never_sees_staff_chunks(client):
    r = ask(client, role="public", audience="staff", question="How quickly do we refund a double charge?",
            as_of="2026-10-09")
    assert r.status_code == 200
    body = r.json()
    assert body["meta"]["audience"] == "public"
    assert body["context"]["chunks"] and all(c["access"] == "public" for c in body["context"]["chunks"])


def test_dense_method_is_accepted_and_reports_a_replay_note(client):
    r = ask(client, method="dense")
    assert r.status_code == 200 and r.json()["meta"]["note"].startswith("Recorded with passages ")


def test_as_of_none_disables_the_date_filter(client):
    dated = ask(client, as_of="2026-10-20", k=10).json()["context"]["chunks"]
    undated = ask(client, as_of="none", k=10).json()
    assert undated["context"]["chunks"]
    assert len(undated["context"]["chunks"]) >= len(dated)


def test_as_of_today_uses_the_current_date(client):
    r = ask(client, as_of="today")
    assert r.status_code == 200      # not recorded for today's date: structured error, not a crash
    assert r.json()["problem"]


@pytest.mark.parametrize("bad", ["yesterday", "2026-13-40", ""])
def test_bad_as_of_is_422(client, bad):
    assert ask(client, as_of=bad).status_code == 422


@pytest.mark.parametrize("body", [
    {"question": ""}, {"question": "   "}, {"question": "x" * 501}, {"k": 0}, {"k": 21}, {"method": "magic"}, {"model": "gpt-9"},
    {"mode": "other"},
])
def test_invalid_input_is_422(client, body):
    assert ask(client, **body).status_code == 422


def test_a_500_char_question_is_accepted(client):
    assert ask(client, question="x" * 500).status_code == 200


def test_unrecorded_question_is_a_structured_error_not_a_crash(client):
    r = ask(client, question="Is this question recorded anywhere?")
    assert r.status_code == 200
    body = r.json()
    assert body["answer"] is None and "No recording" in body["problem"]
    assert body["error"] == "recording_not_found"
    assert body["context"]["chunks"] is not None and body["meta"]["mode"] == "mock"
