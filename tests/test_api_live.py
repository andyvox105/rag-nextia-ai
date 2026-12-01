"""Live mode, per-IP rate limiting, provider error mapping, and secret protection through HTTP."""

import json
import pytest
from fastapi.testclient import TestClient

from api import create_app
from policy_assistant.documents import CORPUS
from policy_assistant.providers import Completion, ProviderError

SECRET = "test-live-jwt-secret-at-least-32-bytes-012345"
Q22 = "An order was delivered on 20 October 2026. Can the customer return an unused item on 1 December 2026?"


class FakeLiveProvider:
    """In-memory fake provider for live mode tests. Never touches the network."""

    def __init__(self, error: Exception | None = None, model_name: str | None = None):
        self.error = error
        self.model_name = model_name
        self.requests: list[dict] = []

    def complete(self, request: dict) -> Completion:
        self.requests.append(request)
        if self.error is not None:
            raise self.error
        payload = {
            "answerable": True,
            "answer": "Unused items may be returned within the policy window.",
            "claims": [{"text": "Unused items may be returned within the policy window.", "chunk_ids": []}],
        }
        return Completion(
            text=json.dumps(payload),
            finish_reason="stop",
            refusal=None,
            model=self.model_name or request.get("model", "gpt-4o-mini"),
            input_tokens=120,
            output_tokens=30,
            reasoning_tokens=0,
            latency_s=0.12,
            raw={},
        )


@pytest.fixture(scope="module")
def shared_index(tmp_path_factory):
    """Build the SQLite index once per module so each test app starts fast."""
    tmp = tmp_path_factory.mktemp("api_live_index")
    app = create_app(index_path=tmp / "index.sqlite", corpus_dir=CORPUS / "documents",
                     uploads_dir=tmp / "uploads", jwt_secret=SECRET)
    with TestClient(app):
        pass
    return tmp


def make_client(shared_index, tmp_path, *, provider_factory, rate_limit_per_hour=None, jwt_secret=SECRET):
    app = create_app(index_path=shared_index / "index.sqlite", corpus_dir=CORPUS / "documents",
                     uploads_dir=tmp_path / "uploads", jwt_secret=jwt_secret,
                     provider_factory=provider_factory, rate_limit_per_hour=rate_limit_per_hour)
    return TestClient(app)


def auth_headers(client, role="staff", **extra):
    r = client.post("/api/auth/login", json={"email": f"{role}@demo.local", "password": f"{role}-demo"})
    return {"Authorization": f"Bearer {r.json()['access_token']}", **extra}


# --- Slice 1: live mode with injected fake provider

def test_live_mode_succeeds_with_injected_fake_provider_and_arbitrary_model(shared_index, tmp_path, monkeypatch):
    monkeypatch.setenv("ASSISTANT_MODEL", "gpt-4o-mini")
    fake = FakeLiveProvider()
    seen_settings = []

    def factory(settings):
        seen_settings.append(settings)
        return fake

    with make_client(shared_index, tmp_path, provider_factory=factory) as client:
        r = client.post(
            "/api/ask",
            json={"question": Q22, "mode": "live", "model": "gpt-4o-mini", "as_of": "2026-10-20"},
            headers=auth_headers(client, "staff"),
        )
        assert r.status_code == 200
        body = r.json()
        assert body["problem"] == ""
        assert body["answer"]["answerable"] is True
        assert body["meta"]["mode"] == "live"
        assert body["meta"]["model"] == "gpt-4o-mini"
        assert body["meta"]["audience"] == "staff"
        assert body["meta"]["input_tokens"] == 120
        assert body["meta"]["output_tokens"] == 30
        assert len(seen_settings) == 1
        assert len(fake.requests) == 1
        assert fake.requests[0]["model"] == "gpt-4o-mini"

        # Omitting model in live mode defaults to Settings.from_env().model
        r2 = client.post(
            "/api/ask",
            json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
            headers=auth_headers(client, "public"),
        )
        assert r2.status_code == 200
        assert r2.json()["meta"]["model"] == "gpt-4o-mini"
        assert r2.json()["meta"]["audience"] == "public"
        assert all(c["access"] == "public" for c in r2.json()["context"]["chunks"])


# --- Slice 2: per-IP sliding-window rate limit

def test_live_rate_limit_returns_429_with_retry_metadata_and_respects_xff(shared_index, tmp_path):
    fake = FakeLiveProvider()
    with make_client(shared_index, tmp_path, provider_factory=lambda s: fake, rate_limit_per_hour=2) as client:
        hdr_ip1_a = auth_headers(client, "staff", **{"X-Forwarded-For": "203.0.113.10, 10.0.0.1"})
        hdr_ip1_b = auth_headers(client, "staff", **{"X-Forwarded-For": "203.0.113.10, 10.0.0.2"})
        hdr_ip2 = auth_headers(client, "staff", **{"X-Forwarded-For": "198.51.100.7, 10.0.0.1"})

        assert client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                           headers=hdr_ip1_a).status_code == 200
        assert client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                           headers=hdr_ip1_b).status_code == 200
        assert len(fake.requests) == 2

        # 3rd live request from same first-hop IP is rejected with 429 and retry metadata
        r = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                        headers=hdr_ip1_a)
        assert r.status_code == 429
        assert int(r.headers["Retry-After"]) >= 1
        assert int(r.headers["Retry-After"]) <= 3600
        body = r.json()
        assert body["error"] == "rate_limit_exceeded"
        assert body["retry_after_s"] == int(r.headers["Retry-After"])
        assert body["limit"] == 2
        assert body["window_s"] == 3600
        assert body["fallback_mode"] == "mock"
        assert body["detail"]
        assert len(fake.requests) == 2   # provider was not invoked

        # Different IP still has its own quota
        r_other = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                              headers=hdr_ip2)
        assert r_other.status_code == 200
        assert len(fake.requests) == 3

        # Mock mode is unaffected when live quota is exhausted
        r_mock = client.post("/api/ask", json={"question": Q22, "mode": "mock", "as_of": "2026-10-20"},
                             headers=hdr_ip1_a)
        assert r_mock.status_code == 200
        assert r_mock.json()["meta"]["mode"] == "mock"


def test_rate_limit_defaults_to_multi_window_and_reads_hourly_env(shared_index, tmp_path, monkeypatch):
    monkeypatch.delenv("LIVE_RATE_LIMIT_PER_HOUR", raising=False)
    app_default = create_app(index_path=shared_index / "index.sqlite", corpus_dir=CORPUS / "documents",
                             uploads_dir=tmp_path / "uploads1", jwt_secret=SECRET, load_retriever=False)
    assert app_default.state.rate_limiter.rules == ((10, 60), (30, 86400))

    monkeypatch.setenv("LIVE_RATE_LIMIT_PER_HOUR", "1")
    fake = FakeLiveProvider()
    with make_client(shared_index, tmp_path, provider_factory=lambda s: fake) as client:
        assert client.app.state.rate_limit_per_hour == 1
        hdr = auth_headers(client, "staff")
        assert client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                           headers=hdr).status_code == 200
        assert client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                           headers=hdr).status_code == 429


def test_rate_limit_sliding_window_expires(shared_index, tmp_path, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr("api.ratelimit.time.monotonic", lambda: now[0])
    fake = FakeLiveProvider()
    with make_client(shared_index, tmp_path, provider_factory=lambda s: fake, rate_limit_per_hour=1) as client:
        hdr = auth_headers(client, "staff")
        assert client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                           headers=hdr).status_code == 200
        now[0] += 1800.0   # half hour later: still limited, Retry-After ~ 1800s
        r = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                        headers=hdr)
        assert r.status_code == 429
        assert 1799 <= r.json()["retry_after_s"] <= 1800

        now[0] += 1801.0   # past the 1-hour sliding window: allowed again
        assert client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                           headers=hdr).status_code == 200


# --- Slice 3: ProviderError / quota mapped to structured error for Mock fallback

@pytest.mark.parametrize("err", [
    ProviderError("HTTP 429: Too Many Requests", status=429),
    ProviderError("upstream busy", status=429),
    ProviderError("You exceeded your current quota (insufficient_quota)", status=402),
])
def test_provider_quota_or_rate_limit_maps_to_provider_quota_with_mock_fallback(shared_index, tmp_path, err):
    fake = FakeLiveProvider(error=err)
    with make_client(shared_index, tmp_path, provider_factory=lambda s: fake) as client:
        r = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                        headers=auth_headers(client, "staff"))
        assert r.status_code == 200
        body = r.json()
        assert body["answer"] is None
        assert body["error"] == "provider_quota"
        assert body["fallback_mode"] == "mock"
        assert body["problem"]
        assert body["context"]["chunks"]
        assert body["meta"]["mode"] == "live"


def test_general_provider_error_and_factory_error_map_to_provider_error_with_mock_fallback(shared_index, tmp_path):
    fake = FakeLiveProvider(error=ProviderError("The provider did not answer within the timeout."))
    with make_client(shared_index, tmp_path, provider_factory=lambda s: fake) as client:
        r = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                        headers=auth_headers(client, "staff"))
        assert r.status_code == 200
        body = r.json()
        assert body["answer"] is None
        assert body["error"] == "provider_error"
        assert body["fallback_mode"] == "mock"
        assert "timeout" in body["problem"].lower()

    def broken_factory(_settings):
        raise ValueError("Set ASSISTANT_BASE_URL, for example http://localhost:11434/v1 for Ollama.")

    with make_client(shared_index, tmp_path, provider_factory=broken_factory) as client:
        r = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                        headers=auth_headers(client, "staff"))
        assert r.status_code == 200
        body = r.json()
        assert body["answer"] is None
        assert body["error"] == "provider_error"
        assert body["fallback_mode"] == "mock"
        assert body["context"] == {"tokens": 0, "chunks": [], "dropped": []}
        assert "ASSISTANT_BASE_URL" in body["problem"]


# --- Slice 4: API key and JWT secret never in responses or logs

def test_secrets_never_leak_in_responses_or_logs(shared_index, tmp_path, monkeypatch, caplog):
    api_key = "sk-super-secret-live-key-987654321"
    jwt_secret = "jwt-super-secret-signing-key-0123456789"
    monkeypatch.setenv("ASSISTANT_API_KEY", api_key)

    leaking_err = ProviderError(f"HTTP 401: Incorrect API key provided: {api_key} ({jwt_secret})", status=401)
    fake = FakeLiveProvider(error=leaking_err)

    with caplog.at_level("DEBUG"):
        with make_client(shared_index, tmp_path, provider_factory=lambda s: fake, jwt_secret=jwt_secret) as client:
            r = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"},
                            headers=auth_headers(client, "staff"))
            assert r.status_code == 200
            assert api_key not in r.text
            assert jwt_secret not in r.text
            assert "[REDACTED]" in r.json()["problem"]

    assert api_key not in caplog.text
    assert jwt_secret not in caplog.text


# --- Slice 5: multi-window Live ask limits (10/min & 30/day) and upload limit (2/day)

def test_default_live_rate_limit_is_10_per_minute_and_30_per_day(shared_index, tmp_path):
    fake = FakeLiveProvider()
    with make_client(shared_index, tmp_path, provider_factory=lambda s: fake) as client:
        assert client.app.state.rate_limiter.rules == ((10, 60), (30, 86400))
        hdr = auth_headers(client, "staff", **{"X-Forwarded-For": "203.0.113.55"})
        for _ in range(10):
            r = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"}, headers=hdr)
            assert r.status_code == 200
        blocked = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"}, headers=hdr)
        assert blocked.status_code == 429
        assert blocked.json()["error"] == "rate_limit_exceeded"
        assert blocked.json()["fallback_mode"] == "mock"
        assert int(blocked.headers["retry-after"]) >= 1

        # A different IP is unaffected
        hdr_other = auth_headers(client, "staff", **{"X-Forwarded-For": "198.51.100.88"})
        r_other = client.post("/api/ask", json={"question": Q22, "mode": "live", "as_of": "2026-10-20"}, headers=hdr_other)
        assert r_other.status_code == 200


def test_upload_rate_limit_blocks_after_2_files_per_day_per_ip(shared_index, tmp_path):
    fake = FakeLiveProvider()
    with make_client(shared_index, tmp_path, provider_factory=lambda s: fake) as client:
        hdr_ip1 = auth_headers(client, "admin", **{"X-Forwarded-For": "203.0.113.70"})
        hdr_ip2 = auth_headers(client, "admin", **{"X-Forwarded-For": "198.51.100.71"})
        md = b"# Demo Policy\n\n## Details\n\nContent for rate limit test.\n"

        def form(slug):
            return {
                "title": f"Policy {slug}", "doc_id": f"rl-doc-{slug}", "doc_type": "policy",
                "access": "public", "language": "en", "effective_from": "2026-01-01",
                "effective_to": "", "version": "1", "owner": "Ops",
            }

        assert client.post("/api/documents/upload", data=form("1"),
                           files={"file": ("p1.md", md, "text/markdown")}, headers=hdr_ip1).status_code == 201
        assert client.post("/api/documents/upload", data=form("2"),
                           files={"file": ("p2.md", md, "text/markdown")}, headers=hdr_ip1).status_code == 201
        r3 = client.post("/api/documents/upload", data=form("3"),
                         files={"file": ("p3.md", md, "text/markdown")}, headers=hdr_ip1)
        assert r3.status_code == 429
        assert int(r3.headers["retry-after"]) >= 1

        # Different IP still allowed
        assert client.post("/api/documents/upload", data=form("4"),
                           files={"file": ("p4.md", md, "text/markdown")}, headers=hdr_ip2).status_code == 201




