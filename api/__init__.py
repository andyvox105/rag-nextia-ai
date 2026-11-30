"""Web API for the Policy Assistant (FastAPI). Core behavior stays in policy_assistant."""

from .app import create_app

__all__ = ["create_app"]
