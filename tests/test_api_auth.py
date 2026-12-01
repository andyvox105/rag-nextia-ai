"""API skeleton + JWT auth, through HTTP (TestClient) against a real Store in a tmp dir."""

import time

import jwt
import pytest
from fastapi.testclient import TestClient

from api import create_app
from policy_assistant.documents import CORPUS

SECRET = "test-secret-at-least-32-bytes-long-0123456789"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("api")
    app = create_app(index_path=tmp / "index.sqlite", corpus_dir=CORPUS / "documents",
                     uploads_dir=tmp / "uploads", jwt_secret=SECRET)
    with TestClient(app) as c:  # runs the lifespan: loads Store, embedder, reranker, retriever once
        yield c


def login(client, role, password=None):
    return client.post("/api/auth/login", json={"email": f"{role}@demo.local", "password": password or f"{role}-demo"})


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize("role", ["public", "staff", "admin"])
def test_demo_accounts_log_in_and_get_a_token(client, role):
    r = login(client, role)
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer" and body["access_token"]
    assert body["user"]["email"] == f"{role}@demo.local"
    assert body["user"]["role"] == role
    assert body["user"]["display_name"]


@pytest.mark.parametrize("payload", [
    {"email": "staff@demo.local", "password": "wrong"},
    {"email": "nobody@demo.local", "password": "staff-demo"},
])
def test_bad_credentials_are_401(client, payload):
    assert client.post("/api/auth/login", json=payload).status_code == 401


def test_me_returns_the_user_and_permissions(client):
    token = login(client, "staff").json()["access_token"]
    r = client.get("/api/auth/me", headers=bearer(token))
    assert r.status_code == 200
    body = r.json()
    assert (body["email"], body["role"]) == ("staff@demo.local", "staff")
    assert body["display_name"] and isinstance(body["permissions"], list) and body["permissions"]


def test_me_without_token_is_401(client):
    r = client.get("/api/auth/me")
    assert r.status_code == 401
    assert r.json().get("code") == "MISSING_TOKEN"


def test_me_with_tampered_token_is_401(client):
    token = login(client, "admin").json()["access_token"]
    head, payload, sig = token.split(".")
    forged = jwt.encode({"sub": "admin@demo.local", "role": "admin", "exp": time.time() + 600}, "other-secret-at-least-32-bytes-long-0123456789", "HS256")
    for bad in (forged, f"{head}.{payload}.{sig[:-2]}xx", "garbage"):
        r = client.get("/api/auth/me", headers=bearer(bad))
        assert r.status_code == 401
        assert r.json().get("code") == "INVALID_TOKEN"


def test_me_with_expired_token_is_401(client):
    expired = jwt.encode({"sub": "admin@demo.local", "role": "admin", "exp": time.time() - 10}, SECRET, "HS256")
    r = client.get("/api/auth/me", headers=bearer(expired))
    assert r.status_code == 401
    assert r.json().get("code") == "TOKEN_EXPIRED"


def test_require_role_guard_allows_and_forbids(tmp_path):
    from fastapi import Depends

    from api.auth import require_role

    app = create_app(index_path=tmp_path / "i.sqlite", corpus_dir=tmp_path / "none", uploads_dir=tmp_path / "u",
                     jwt_secret=SECRET, load_retriever=False)

    @app.get("/api/_admin_only")
    def admin_only(user=Depends(require_role("admin"))):
        return {"ok": user.role}

    with TestClient(app) as c:
        staff = login(c, "staff").json()["access_token"]
        admin = login(c, "admin").json()["access_token"]
        assert c.get("/api/_admin_only").status_code == 401
        assert c.get("/api/_admin_only", headers=bearer(staff)).status_code == 403
        assert c.get("/api/_admin_only", headers=bearer(admin)).json() == {"ok": "admin"}


def test_lifespan_loads_singletons_once(client):
    s = client.app.state
    assert s.store is not None and s.embedder is not None and s.reranker is not None and s.retriever is not None
    assert len(s.store.chunks()) > 0
