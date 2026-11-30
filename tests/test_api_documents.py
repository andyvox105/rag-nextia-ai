"""Read-only documents API with RBAC, through HTTP against a real Store in a tmp dir."""

import shutil

import pytest
from fastapi.testclient import TestClient

from api import create_app
from policy_assistant.documents import CORPUS

SECRET = "test-secret-at-least-32-bytes-long-0123456789"
UPLOAD_MD = """---
doc_id: uploaded-staff-note
title: Uploaded note
version: 1
effective_from: 2026-01-01
owner: Tester
access: staff
language: en
doc_type: guide
---

# Uploaded note

## Body

Some uploaded text.
"""


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("docs")
    uploads = tmp / "uploads"
    uploads.mkdir()
    (uploads / "uploaded-staff-note.md").write_text(UPLOAD_MD)
    app = create_app(index_path=tmp / "index.sqlite", corpus_dir=CORPUS / "documents", uploads_dir=uploads,
                     jwt_secret=SECRET)
    with TestClient(app) as c:
        # an uploaded document lives in the same index, with a source under the uploads dir
        app.state.store.add_document(uploads / "uploaded-staff-note.md", "uploads/uploaded-staff-note.md",
                                     "structure", app.state.embedder)
        yield c


def headers(client, role):
    token = client.post("/api/auth/login", json={"email": f"{role}@demo.local", "password": f"{role}-demo"})
    return {"Authorization": f"Bearer {token.json()['access_token']}"}


def test_unauthenticated_is_401(client):
    assert client.get("/api/documents").status_code == 401
    assert client.get("/api/documents/returns-policy/chunks").status_code == 401


def test_staff_lists_everything_with_metadata_and_is_builtin(client):
    docs = client.get("/api/documents", headers=headers(client, "staff")).json()
    by_id = {d["doc_id"]: d for d in docs}
    assert {"public", "staff"} <= {d["access"] for d in docs}
    d = by_id["account-and-security"]
    for key in ("title", "version", "effective_from", "effective_to", "owner", "access", "language",
                "doc_type", "format", "chunk_count"):
        assert key in d
    assert d["is_builtin"] is True and d["chunk_count"] > 0
    assert by_id["uploaded-staff-note"]["is_builtin"] is False


def test_public_sees_only_public_documents(client):
    docs = client.get("/api/documents", headers=headers(client, "public")).json()
    assert docs and {d["access"] for d in docs} == {"public"}
    assert "damaged-in-transit-claims" not in {d["doc_id"] for d in docs}


def test_staff_and_admin_read_chunks(client):
    for role in ("staff", "admin"):
        r = client.get("/api/documents/damaged-in-transit-claims/chunks", headers=headers(client, role))
        assert r.status_code == 200
        chunks = r.json()
        assert chunks and all(c["text"] and c["chunk_id"] for c in chunks)
        assert [c["position"] for c in chunks] == sorted(c["position"] for c in chunks)
        assert {"doc_id", "version", "sections", "pages"} <= set(chunks[0])


def test_public_reads_public_chunks_but_not_staff_chunks(client):
    h = headers(client, "public")
    assert client.get("/api/documents/account-and-security/chunks", headers=h).status_code == 200
    assert client.get("/api/documents/damaged-in-transit-claims/chunks", headers=h).status_code == 403
    assert client.get("/api/documents/uploaded-staff-note/chunks", headers=h).status_code == 403


def test_missing_document_is_404(client):
    for role in ("public", "staff"):
        assert client.get("/api/documents/nope/chunks", headers=headers(client, role)).status_code == 404
