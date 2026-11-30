"""SPA static bundle mount and client-side fallback routing through HTTP (TestClient)."""

from fastapi.testclient import TestClient

from api import create_app

SECRET = "test-secret-at-least-32-bytes-long-0123456789"


def _make_spa_dir(tmp_path):
    spa_dir = tmp_path / "dist"
    assets_dir = spa_dir / "assets"
    assets_dir.mkdir(parents=True)
    (spa_dir / "index.html").write_text("<!doctype html><html><body><div id='root'>SPA</div></body></html>")
    (assets_dir / "main.js").write_text("console.log('policy-assistant');")
    (tmp_path / "secret.txt").write_text("top-secret")
    return spa_dir


def test_spa_serves_index_assets_and_client_fallback_without_shadowing_api(tmp_path):
    spa_dir = _make_spa_dir(tmp_path)
    app = create_app(
        index_path=tmp_path / "i.sqlite",
        corpus_dir=tmp_path / "none",
        uploads_dir=tmp_path / "u",
        jwt_secret=SECRET,
        spa_dir=spa_dir,
        load_retriever=False,
    )
    with TestClient(app) as client:
        root = client.get("/")
        assert root.status_code == 200
        assert "text/html" in root.headers["content-type"]
        assert "<div id='root'>SPA</div>" in root.text

        asset = client.get("/assets/main.js")
        assert asset.status_code == 200
        assert "policy-assistant" in asset.text

        fallback = client.get("/documents/some-id")
        assert fallback.status_code == 200
        assert "<div id='root'>SPA</div>" in fallback.text

        # API routes and unknown /api/* paths must never fall back to index.html
        assert client.get("/api/auth/me").status_code == 401
        missing_api = client.get("/api/does-not-exist")
        assert missing_api.status_code == 404
        assert "SPA" not in missing_api.text


def test_spa_blocks_path_traversal_outside_dist(tmp_path):
    spa_dir = _make_spa_dir(tmp_path)
    app = create_app(
        index_path=tmp_path / "i.sqlite",
        corpus_dir=tmp_path / "none",
        uploads_dir=tmp_path / "u",
        jwt_secret=SECRET,
        spa_dir=spa_dir,
        load_retriever=False,
    )
    with TestClient(app) as client:
        resp = client.get("/%2e%2e/secret.txt")
        assert "top-secret" not in resp.text


def test_app_works_when_spa_dir_does_not_exist(tmp_path):
    app = create_app(
        index_path=tmp_path / "i.sqlite",
        corpus_dir=tmp_path / "none",
        uploads_dir=tmp_path / "u",
        jwt_secret=SECRET,
        spa_dir=tmp_path / "missing-dist",
        load_retriever=False,
    )
    with TestClient(app) as client:
        assert client.get("/").status_code == 404
        assert client.get("/api/auth/me").status_code == 401
