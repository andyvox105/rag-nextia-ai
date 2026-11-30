"""Entrypoint for Hugging Face Spaces (Gradio / ZeroGPU SDK).

Serves the FastAPI backend (/api/*) and the pre-built React SPA (frontend/dist)
on port 7860. On ZeroGPU hardware, registers a @spaces.GPU Gradio handler mounted
at /_gradio so ZeroGPU's startup scanner succeeds while `/` serves the React SPA.
"""

import os

try:  # Pre-installed by Hugging Face on ZeroGPU Spaces; must be imported before torch
    import spaces
except ImportError:
    spaces = None

try:
    import gradio as gr
except ImportError:
    gr = None

import uvicorn

from api.app import create_app


def _gpu_decorator(fn):
    return spaces.GPU(fn) if spaces is not None else fn


@_gpu_decorator
def zerogpu_healthcheck(text: str = "ping") -> str:
    """Satisfies ZeroGPU's mandatory @spaces.GPU startup check."""
    return f"ok: {text}"


app = create_app()

if gr is not None:
    demo = gr.Interface(fn=zerogpu_healthcheck, inputs="text", outputs="text")
    app = gr.mount_gradio_app(app, demo, path="/_gradio")


if __name__ == "__main__":
    port = int(os.environ.get("GRADIO_SERVER_PORT", "7860"))
    uvicorn.run(app, host="0.0.0.0", port=port)
