"""create_app: the application factory (injectable paths, secret and provider; singleton lifespan)."""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI

from policy_assistant.config import Settings, make_provider
from policy_assistant.documents import CORPUS

from .auth import default_secret
from .ratelimit import WINDOW_S, SlidingWindowRateLimiter, default_rate_limit_per_hour
from .routes_ask import router as ask_router
from .routes_auth import router as auth_router
from .routes_documents import router as documents_router


def create_app(index_path=None, corpus_dir=None, uploads_dir=None, jwt_secret=None, provider_factory=None,
               rate_limit_per_hour=None, load_retriever=True) -> FastAPI:
    """Build the app. Every argument defaults to production configuration.

    state after startup: index_path, corpus_dir, uploads_dir, jwt_secret, provider_factory(mode_settings -> provider),
    rate_limit_per_hour, and (when load_retriever) store, embedder, reranker, retriever -- loaded once.
    """
    root = Path(__file__).resolve().parent.parent
    index_path = Path(index_path or root / "index.sqlite")
    corpus_dir = Path(corpus_dir or CORPUS / "documents")
    uploads_dir = Path(uploads_dir or root / "uploads")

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
            reranker = Reranker()
            app.state.store, app.state.embedder, app.state.reranker = store, embedder, reranker
            app.state.retriever = Retriever(store, embedder, reranker)
        yield

    app = FastAPI(title="Policy Assistant API", lifespan=lifespan)
    app.state.index_path, app.state.corpus_dir, app.state.uploads_dir = index_path, corpus_dir, uploads_dir
    app.state.jwt_secret = jwt_secret or default_secret()
    app.state.provider_factory = provider_factory or (lambda settings=None: make_provider(settings or Settings.from_env()))
    limit = default_rate_limit_per_hour() if rate_limit_per_hour is None else rate_limit_per_hour
    app.state.rate_limit_per_hour = limit
    app.state.rate_limiter = SlidingWindowRateLimiter(limit=limit, window_s=WINDOW_S)
    app.include_router(auth_router, prefix="/api/auth")
    app.include_router(ask_router, prefix="/api")
    app.include_router(documents_router, prefix="/api/documents")
    return app
