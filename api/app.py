"""create_app: the application factory (injectable paths, secret and provider; singleton lifespan)."""

import asyncio
from contextlib import asynccontextmanager
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from policy_assistant.config import Settings, make_provider
from policy_assistant.documents import CORPUS

from .auth import AuthError, default_secret
from .documents_service import UPLOAD_TTL_S, cleanup_expired_uploads, sync_uploads
from .ratelimit import (
    DAY_S,
    WINDOW_S,
    MultiWindowRateLimiter,
    SlidingWindowRateLimiter,
    default_live_rate_limits,
    default_upload_rate_limit_per_day,
)
from .routes_ask import router as ask_router
from .routes_auth import router as auth_router
from .routes_documents import router as documents_router
from .routes_meta import router as meta_router


def _mount_spa(app: FastAPI, spa_dir: Path) -> None:
    index_file = spa_dir / "index.html"
    if not spa_dir.is_dir() or not index_file.is_file():
        return
    spa_root = spa_dir.resolve()
    assets_dir = spa_dir / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="spa-assets")

    @app.exception_handler(StarletteHTTPException)
    async def spa_fallback(request: Request, exc: StarletteHTTPException):
        path = request.url.path
        if exc.status_code != 404 or request.method not in ("GET", "HEAD") or path == "/api" or path.startswith("/api/"):
            return await http_exception_handler(request, exc)
        rel = path.lstrip("/")
        if rel:
            candidate = (spa_root / rel).resolve()
            if candidate.is_file() and candidate.is_relative_to(spa_root):
                return FileResponse(candidate)
        return FileResponse(index_file)


def create_app(index_path=None, corpus_dir=None, uploads_dir=None, jwt_secret=None, provider_factory=None,
               rate_limit_per_hour=None, live_rate_limits=None, upload_rate_limit_per_day=None,
               spa_dir=None, load_retriever=True) -> FastAPI:
    """Build the app. Every argument defaults to production configuration.

    state after startup: index_path, corpus_dir, uploads_dir, jwt_secret, provider_factory(mode_settings -> provider),
    rate_limit_per_hour, spa_dir, and (when load_retriever) store, embedder, reranker, retriever -- loaded once.
    """
    root = Path(__file__).resolve().parent.parent
    index_path = Path(index_path or root / "index.sqlite")
    corpus_dir = Path(corpus_dir or CORPUS / "documents")
    uploads_dir = Path(uploads_dir or root / "uploads")
    spa_dir = Path(spa_dir) if spa_dir is not None else root / "frontend" / "dist"

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.store = app.state.embedder = app.state.reranker = app.state.retriever = None
        if load_retriever:
            from policy_assistant.embed import LocalEmbedder
            from policy_assistant.rerank import Reranker
            from policy_assistant.search import Retriever
            from policy_assistant.store import Store

            embedder = LocalEmbedder()
            store = Store(index_path)
            if not store.chunks() and corpus_dir.exists():
                store.sync(corpus_dir, "structure", embedder)
            sync_uploads(store, uploads_dir, embedder)
            reranker = Reranker()
            app.state.store, app.state.embedder, app.state.reranker = store, embedder, reranker
            app.state.retriever = Retriever(store, embedder, reranker)
        cleanup_task = None
        if load_retriever:
            async def _cleanup_loop():
                while True:
                    await asyncio.sleep(300)
                    async with app.state.index_lock:
                        removed = cleanup_expired_uploads(app.state.store, uploads_dir, max_age_s=UPLOAD_TTL_S)
                        if removed:
                            app.state.retriever = Retriever(app.state.store, app.state.embedder, app.state.reranker)

            cleanup_task = asyncio.create_task(_cleanup_loop())
        try:
            yield
        finally:
            if cleanup_task is not None:
                cleanup_task.cancel()
                try:
                    await cleanup_task
                except asyncio.CancelledError:
                    pass

    app = FastAPI(title="Policy Assistant API", lifespan=lifespan)

    @app.exception_handler(AuthError)
    async def auth_error_handler(_request: Request, exc: AuthError):
        return JSONResponse(
            status_code=401,
            content={"detail": exc.detail, "code": exc.code},
            headers={"WWW-Authenticate": "Bearer"},
        )
    app.state.index_path, app.state.corpus_dir, app.state.uploads_dir = index_path, corpus_dir, uploads_dir
    app.state.index_lock = asyncio.Lock()
    app.state.jwt_secret = jwt_secret or default_secret()
    app.state.provider_factory = provider_factory or (lambda settings=None: make_provider(settings or Settings.from_env()))
    env_hourly = os.environ.get("LIVE_RATE_LIMIT_PER_HOUR")
    if rate_limit_per_hour is not None:
        app.state.rate_limit_per_hour = rate_limit_per_hour
        app.state.rate_limiter = SlidingWindowRateLimiter(limit=rate_limit_per_hour, window_s=WINDOW_S)
    elif env_hourly is not None and env_hourly.strip() != "":
        hourly = int(env_hourly)
        app.state.rate_limit_per_hour = hourly
        app.state.rate_limiter = SlidingWindowRateLimiter(limit=hourly, window_s=WINDOW_S)
    else:
        rules = live_rate_limits if live_rate_limits is not None else default_live_rate_limits()
        app.state.rate_limit_per_hour = rules[0][0] if rules else 0
        app.state.rate_limiter = MultiWindowRateLimiter(rules)
    upload_limit = default_upload_rate_limit_per_day() if upload_rate_limit_per_day is None else upload_rate_limit_per_day
    app.state.upload_rate_limiter = SlidingWindowRateLimiter(limit=upload_limit, window_s=DAY_S)
    app.state.spa_dir = spa_dir
    app.include_router(auth_router, prefix="/api/auth")
    app.include_router(ask_router, prefix="/api")
    app.include_router(documents_router, prefix="/api/documents")
    app.include_router(meta_router, prefix="/api/meta")
    _mount_spa(app, spa_dir)
    return app
