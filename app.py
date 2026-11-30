"""Entrypoint for Hugging Face Spaces (Gradio SDK).

Serves the FastAPI backend (/api/*) and the pre-built React SPA (frontend/dist)
on port 7860 without requiring the paid Docker SDK.
"""

import os

import uvicorn

from api.app import create_app

app = create_app()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "7860"))
    uvicorn.run(app, host="0.0.0.0", port=port)
