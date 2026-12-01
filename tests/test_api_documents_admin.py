"""Admin upload/delete and index sync through HTTP against a real Store and Retriever in a tmp dir."""

import pytest
from fastapi.testclient import TestClient

from api import create_app
from policy_assistant.documents import CORPUS

SECRET = "test-secret-at-least-32-bytes-long-0123456789"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("docs_admin")
    uploads = tmp / "uploads"
    uploads.mkdir()
    app = create_app(index_path=tmp / "index.sqlite", corpus_dir=CORPUS / "documents",
                     uploads_dir=uploads, jwt_secret=SECRET, upload_rate_limit_per_day=100)
    with TestClient(app) as c:
        yield c


def headers(client, role):
    token = client.post("/api/auth/login", json={"email": f"{role}@demo.local", "password": f"{role}-demo"})
    return {"Authorization": f"Bearer {token.json()['access_token']}"}


def valid_form(**overrides):
    data = {
        "title": "Zephyr Solar Lantern Guide",
        "doc_type": "guide",
        "access": "public",
        "language": "en",
        "effective_from": "2026-01-01",
        "effective_to": "",
        "version": "1",
        "owner": "Operations",
    }
    data.update(overrides)
    return data


# --- Slice 1: auth, RBAC, 404, built-in protection

def test_upload_and_delete_require_auth(client):
    files = {"file": ("note.md", b"# Note\n\n## Info\n\nHello.\n", "text/markdown")}
    assert client.post("/api/documents/upload", data=valid_form(), files=files).status_code == 401
    assert client.delete("/api/documents/account-and-security").status_code == 401


@pytest.mark.parametrize("role", ["public", "staff"])
def test_non_admin_is_403_on_upload_and_delete(client, role):
    h = headers(client, role)
    files = {"file": ("note.md", b"# Note\n\n## Info\n\nHello.\n", "text/markdown")}
    assert client.post("/api/documents/upload", data=valid_form(), files=files, headers=h).status_code == 403
    assert client.delete("/api/documents/account-and-security", headers=h).status_code == 403


def test_admin_cannot_delete_builtin_document(client):
    r = client.delete("/api/documents/account-and-security", headers=headers(client, "admin"))
    assert r.status_code == 403
    assert "Built-in demo policies are protected" in r.json()["detail"]


def test_admin_delete_missing_document_is_404(client):
    r = client.delete("/api/documents/does-not-exist", headers=headers(client, "admin"))
    assert r.status_code == 404


# --- Slice 2: .md upload -> ask finds it -> delete removes it

def test_md_upload_searchable_then_delete_removes_it(client):
    h = headers(client, "admin")
    md_bytes = (
        b"# Zephyr Solar Lantern Guide\n\n"
        b"## Battery Replacement\n\n"
        b"The Zephyr Solar Lantern model ZSL-9900 uses a replaceable lithium-iron battery pack "
        b"rated for 4500 charging cycles.\n"
    )
    r = client.post(
        "/api/documents/upload",
        data=valid_form(),
        files={"file": ("lantern.md", md_bytes, "text/markdown")},
        headers=h,
    )
    assert r.status_code == 201, r.text
    body = r.json()
    doc = body["document"]
    assert body["chunk_count"] >= 1
    assert doc["doc_id"] == "zephyr-solar-lantern-guide"
    assert doc["version"] == "1"
    assert doc["title"] == "Zephyr Solar Lantern Guide"
    assert doc["access"] == "public"
    assert doc["language"] == "en"
    assert doc["doc_type"] == "guide"
    assert doc["owner"] == "Operations"
    assert doc["effective_from"] == "2026-01-01"
    assert doc["effective_to"] == ""
    assert doc["format"] == "md"
    assert doc["is_builtin"] is False
    assert doc["chunk_count"] == body["chunk_count"]

    # Listed in GET /api/documents and chunks readable
    docs = {d["doc_id"]: d for d in client.get("/api/documents", headers=h).json()}
    assert "zephyr-solar-lantern-guide" in docs
    assert docs["zephyr-solar-lantern-guide"]["is_builtin"] is False
    chunks = client.get("/api/documents/zephyr-solar-lantern-guide/chunks", headers=h).json()
    assert len(chunks) == body["chunk_count"]
    assert any("ZSL-9900" in c["text"] for c in chunks)

    # Searchable via /api/ask across bm25, dense and rerank
    q = "What battery does the Zephyr Solar Lantern ZSL-9900 use?"
    for method in ("bm25", "dense", "rerank"):
        ask_r = client.post(
            "/api/ask",
            json={"question": q, "method": method, "as_of": "2026-06-01", "mode": "mock"},
            headers=h,
        )
        assert ask_r.status_code == 200
        found_ids = {c["doc_id"] for c in ask_r.json()["context"]["chunks"]}
        assert "zephyr-solar-lantern-guide" in found_ids, f"not found with {method}"

    # Delete removes it from index, chunks, and search
    del_r = client.delete("/api/documents/zephyr-solar-lantern-guide", headers=h)
    assert del_r.status_code == 200
    assert del_r.json() == {"deleted": "zephyr-solar-lantern-guide", "chunks_removed": body["chunk_count"]}

    docs_after = {d["doc_id"] for d in client.get("/api/documents", headers=h).json()}
    assert "zephyr-solar-lantern-guide" not in docs_after
    assert client.get("/api/documents/zephyr-solar-lantern-guide/chunks", headers=h).status_code == 404

    for method in ("bm25", "dense", "rerank"):
        ask_after = client.post(
            "/api/ask",
            json={"question": q, "method": method, "as_of": "2026-06-01", "mode": "mock"},
            headers=h,
        )
        assert ask_after.status_code == 200
        found_after = {c["doc_id"] for c in ask_after.json()["context"]["chunks"]}
        assert "zephyr-solar-lantern-guide" not in found_after, f"still found with {method}"


# --- Slice 3: .html and .pdf uploads with metadata bridging

def test_html_upload_bridges_form_metadata_and_handles_missing_article(client):
    h = headers(client, "admin")
    html_bytes = (
        b"<html><head><meta name='doc_id' content='stale-id'></head>"
        b"<body><h1>Aurora Greenhouse Care</h1>"
        b"<h2>Winter Venting</h2>"
        b"<p>Open the Aurora-XG7 roof vents whenever indoor humidity exceeds 85 percent.</p>"
        b"</body></html>"
    )
    form = valid_form(
        title="Aurora Greenhouse Care",
        doc_id="aurora-greenhouse-care",
        version="3",
        access="public",
        language="en",
        effective_from="2026-02-01",
        effective_to="2027-02-01",
        owner="Horticulture",
        doc_type="guide",
    )
    r = client.post(
        "/api/documents/upload",
        data=form,
        files={"file": ("aurora.html", html_bytes, "text/html")},
        headers=h,
    )
    assert r.status_code == 201, r.text
    doc = r.json()["document"]
    assert doc["doc_id"] == "aurora-greenhouse-care"
    assert doc["version"] == "3"
    assert doc["format"] == "html"
    assert doc["effective_to"] == "2027-02-01"
    assert doc["owner"] == "Horticulture"
    assert doc["is_builtin"] is False
    assert r.json()["chunk_count"] >= 1

    ask_r = client.post(
        "/api/ask",
        json={"question": "When should I open the Aurora-XG7 roof vents?", "method": "bm25",
              "as_of": "2026-06-01", "mode": "mock"},
        headers=h,
    )
    assert "aurora-greenhouse-care" in {c["doc_id"] for c in ask_r.json()["context"]["chunks"]}

    assert client.delete("/api/documents/aurora-greenhouse-care", headers=h).status_code == 200


def test_pdf_upload_bridges_form_metadata_and_enforces_access(client):
    h_admin = headers(client, "admin")
    h_public = headers(client, "public")
    pdf_bytes = (CORPUS / "documents" / "product-care-pw2200.pdf").read_bytes()
    form = valid_form(
        title="Uploaded PW2200 Internal Copy",
        doc_id="uploaded-pw2200-copy",
        version="2",
        access="staff",
        language="en",
        effective_from="2026-03-01",
        effective_to="2027-03-01",
        owner="Service Desk",
        doc_type="procedure",
    )
    r = client.post(
        "/api/documents/upload",
        data=form,
        files={"file": ("manual.pdf", pdf_bytes, "application/pdf")},
        headers=h_admin,
    )
    assert r.status_code == 201, r.text
    doc = r.json()["document"]
    assert doc["doc_id"] == "uploaded-pw2200-copy"
    assert doc["version"] == "2"
    assert doc["format"] == "pdf"
    assert doc["access"] == "staff"
    assert doc["effective_from"] == "2026-03-01"
    assert doc["effective_to"] == "2027-03-01"
    assert doc["is_builtin"] is False
    assert r.json()["chunk_count"] >= 1

    # Public cannot read staff PDF chunks; admin can and sees PDF page numbers
    assert client.get("/api/documents/uploaded-pw2200-copy/chunks", headers=h_public).status_code == 403
    chunks = client.get("/api/documents/uploaded-pw2200-copy/chunks", headers=h_admin).json()
    assert chunks and any(c["pages"] for c in chunks)

    assert client.delete("/api/documents/uploaded-pw2200-copy", headers=h_admin).status_code == 200


# --- Slice 4: invalid inputs -> 400/422, index and uploads_dir untouched

@pytest.mark.parametrize("filename,content,overrides", [
    ("notes.txt", b"Plain text", {}),
    ("notes.docx", b"Binary", {}),
    ("empty.md", b"", {}),
    ("blank.md", b"   \n\n  ", {}),
    ("title-only.md", b"# Just a title\n", {}),
    ("broken.pdf", b"%PDF-1.4 not actually a valid pdf", {}),
    ("bad-utf8.md", b"\xff\xfe\x00\x01", {}),
    ("ok.md", b"# T\n\n## S\n\nBody.\n", {"access": "secret"}),
    ("ok.md", b"# T\n\n## S\n\nBody.\n", {"effective_from": "not-a-date"}),
    ("ok.md", b"# T\n\n## S\n\nBody.\n", {"effective_to": "2025-01-01"}),   # before effective_from
    ("ok.md", b"# T\n\n## S\n\nBody.\n", {"title": "   "}),
    ("ok.md", b"# T\n\n## S\n\nBody.\n", {"version": "../bad"}),
])
def test_invalid_uploads_return_400_or_422_and_leave_index_intact(client, filename, content, overrides):
    h = headers(client, "admin")
    before_docs = client.get("/api/documents", headers=h).json()
    before_files = sorted(p.name for p in client.app.state.uploads_dir.iterdir())

    r = client.post(
        "/api/documents/upload",
        data=valid_form(**overrides),
        files={"file": (filename, content, "application/octet-stream")},
        headers=h,
    )
    assert r.status_code in (400, 422), f"expected 400/422, got {r.status_code}: {r.text}"
    assert client.get("/api/documents", headers=h).json() == before_docs
    assert sorted(p.name for p in client.app.state.uploads_dir.iterdir()) == before_files


def test_missing_required_metadata_is_422(client):
    h = headers(client, "admin")
    form = valid_form()
    del form["title"]
    r = client.post(
        "/api/documents/upload",
        data=form,
        files={"file": ("note.md", b"# T\n\n## S\n\nBody.\n", "text/markdown")},
        headers=h,
    )
    assert r.status_code == 422


def test_builtin_doc_id_collision_is_rejected_without_touching_index(client):
    h = headers(client, "admin")
    before_docs = client.get("/api/documents", headers=h).json()
    r = client.post(
        "/api/documents/upload",
        data=valid_form(doc_id="account-and-security"),
        files={"file": ("collide.md", b"# T\n\n## S\n\nBody.\n", "text/markdown")},
        headers=h,
    )
    assert r.status_code in (400, 409, 422)
    assert client.get("/api/documents", headers=h).json() == before_docs


# --- Slice 5: startup re-adds pre-existing uploads missing from the index (idempotently)

def test_startup_reindexes_existing_uploads_missing_from_index(tmp_path):
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    (uploads / "preexisting.v1.md").write_text(
        "---\n"
        "doc_id: preexisting-upload\n"
        "title: Preexisting Upload\n"
        "version: 1\n"
        "effective_from: 2026-01-01\n"
        "effective_to: \"\"\n"
        "owner: Ops\n"
        "access: public\n"
        "language: en\n"
        "doc_type: guide\n"
        "---\n\n"
        "# Preexisting Upload\n\n"
        "## Overview\n\n"
        "Preexisting startup upload content.\n",
        encoding="utf-8",
    )
    index_path = tmp_path / "index.sqlite"

    # First startup: builds corpus index AND adds the pre-existing upload
    app1 = create_app(index_path=index_path, corpus_dir=CORPUS / "documents", uploads_dir=uploads, jwt_secret=SECRET)
    with TestClient(app1) as c1:
        h = headers(c1, "admin")
        docs = {d["doc_id"]: d for d in c1.get("/api/documents", headers=h).json()}
        assert "preexisting-upload" in docs
        assert docs["preexisting-upload"]["is_builtin"] is False

    # Second startup against the same index: idempotent (no duplicate error)
    app2 = create_app(index_path=index_path, corpus_dir=CORPUS / "documents", uploads_dir=uploads, jwt_secret=SECRET)
    with TestClient(app2) as c2:
        h = headers(c2, "admin")
        docs = [d for d in c2.get("/api/documents", headers=h).json() if d["doc_id"] == "preexisting-upload"]
        assert len(docs) == 1


# --- Slice 6: demo guardrails (1 MB -> 413, PDF > 5 pages -> 400, MIME/magic check, is_system_doc, 60m TTL cleanup)

def _make_pdf_bytes(num_pages: int) -> bytes:
    import io
    from pypdf import PdfWriter

    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_list_documents_exposes_is_system_doc_flag(client):
    h = headers(client, "admin")
    docs = {d["doc_id"]: d for d in client.get("/api/documents", headers=h).json()}
    assert docs["account-and-security"]["is_system_doc"] is True


def test_upload_exceeding_1mb_returns_413(client):
    h = headers(client, "admin")
    oversized = b"# Huge\n\n## Section\n\n" + (b"a" * (1 * 1024 * 1024 + 10))
    r = client.post(
        "/api/documents/upload",
        data=valid_form(title="Oversized Policy", doc_id="oversized-policy"),
        files={"file": ("huge.md", oversized, "text/markdown")},
        headers=h,
    )
    assert r.status_code == 413
    assert "1 MB" in r.json()["detail"]


def test_pdf_exceeding_5_pages_returns_400(client):
    h = headers(client, "admin")
    six_page_pdf = _make_pdf_bytes(6)
    r = client.post(
        "/api/documents/upload",
        data=valid_form(title="Six Page PDF", doc_id="six-page-pdf"),
        files={"file": ("six.pdf", six_page_pdf, "application/pdf")},
        headers=h,
    )
    assert r.status_code == 400
    assert "5" in r.json()["detail"]


def test_disguised_binary_in_markdown_or_pdf_rejected(client):
    h = headers(client, "admin")
    fake_md = client.post(
        "/api/documents/upload",
        data=valid_form(title="Fake MD", doc_id="fake-md"),
        files={"file": ("fake.md", b"%PDF-1.4\nnot markdown", "application/pdf")},
        headers=h,
    )
    assert fake_md.status_code in (400, 422)

    fake_pdf = client.post(
        "/api/documents/upload",
        data=valid_form(title="Fake PDF", doc_id="fake-pdf"),
        files={"file": ("fake.pdf", b"# Just markdown disguised as pdf", "text/markdown")},
        headers=h,
    )
    assert fake_pdf.status_code in (400, 422)


def test_cleanup_expired_uploads_removes_old_but_keeps_fresh_and_builtin(tmp_path):
    import os
    import time
    from api.documents_service import cleanup_expired_uploads

    uploads = tmp_path / "uploads"
    uploads.mkdir()
    app = create_app(index_path=tmp_path / "index.sqlite", corpus_dir=CORPUS / "documents",
                     uploads_dir=uploads, jwt_secret=SECRET)
    with TestClient(app) as c:
        h = headers(c, "admin")
        md = b"# Temp Demo Doc\n\n## Section\n\nTemporary uploaded content.\n"
        r1 = c.post("/api/documents/upload", data=valid_form(title="Old Demo Doc", doc_id="old-demo-doc"),
                    files={"file": ("old.md", md, "text/markdown")}, headers=h)
        assert r1.status_code == 201
        r2 = c.post("/api/documents/upload", data=valid_form(title="Fresh Demo Doc", doc_id="fresh-demo-doc"),
                    files={"file": ("fresh.md", md, "text/markdown")}, headers=h)
        assert r2.status_code == 201

        now = time.time()
        old_file = uploads / "old-demo-doc.v1.md"
        os.utime(old_file, (now - 3700, now - 3700))  # 61+ minutes old

        removed = cleanup_expired_uploads(c.app.state.store, uploads, max_age_s=3600, now=now)
        assert removed == ["old-demo-doc"]
        assert not old_file.exists()

        remaining = {d["doc_id"] for d in c.get("/api/documents", headers=h).json()}
        assert "old-demo-doc" not in remaining
        assert "fresh-demo-doc" in remaining
        assert "account-and-security" in remaining





