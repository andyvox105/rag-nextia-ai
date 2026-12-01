"""Architecture & benchmark metadata endpoint tests."""

from fastapi.testclient import TestClient

from api import create_app
from policy_assistant.documents import CORPUS

SECRET = "test-meta-secret-at-least-32-bytes-long-012345"


def test_benchmarks_endpoint_requires_auth_and_returns_schema(tmp_path):
    app = create_app(
        index_path=tmp_path / "index.sqlite",
        corpus_dir=CORPUS / "documents",
        uploads_dir=tmp_path / "uploads",
        jwt_secret=SECRET,
    )
    with TestClient(app) as client:
        assert client.get("/api/meta/benchmarks").status_code == 401

        tok = client.post("/api/auth/login", json={"email": "public@demo.local", "password": "public-demo"}).json()[
            "access_token"
        ]
        r = client.get("/api/meta/benchmarks", headers={"Authorization": f"Bearer {tok}"})
        assert r.status_code == 200
        body = r.json()
        assert len(body["pipeline_stages"]) >= 5
        assert len(body["benchmarks"]["retrieval"]) == 4
        assert body["benchmarks"]["rbac"]["pass_rate_pct"] == 100.0
        assert body["corpus_stats"]["builtin_documents"] >= 30
        assert body["corpus_stats"]["total_chunks"] > 0
        assert body["guardrails"]["max_upload_mb"] == 1
        assert body["guardrails"]["max_pdf_pages"] == 5
        assert body["guardrails"]["upload_ttl_minutes"] == 60
