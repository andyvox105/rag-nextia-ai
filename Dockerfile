# Stage 1: Build React + Vite + Tailwind SPA
FROM node:20-slim AS frontend-builder

WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Python 3.12 FastAPI + RAG Runtime (CPU-only PyTorch)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/.cache/huggingface

WORKDIR /app

# Create non-root user (UID 1000) for Hugging Face Spaces compatibility
RUN useradd -m -u 1000 user

# Install CPU-only PyTorch first to avoid downloading CUDA wheels
COPY requirements.txt requirements-api.txt ./
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir torch==2.14.1 --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements.txt -r requirements-api.txt

# Copy backend, core RAG package, corpus, benchmark questions, and recordings
COPY policy_assistant/ ./policy_assistant/
COPY api/ ./api/
COPY corpus/ ./corpus/
COPY questions/ ./questions/
COPY recordings/ ./recordings/

# Copy built SPA bundle
COPY --from=frontend-builder /frontend/dist ./frontend/dist

# Prepare writable directories, pre-cache HF model weights, and build initial SQLite index
RUN mkdir -p /app/uploads /app/.cache/huggingface \
    && python -c "from pathlib import Path; from policy_assistant.embed import LocalEmbedder; from policy_assistant.rerank import Reranker; from policy_assistant.store import Store; e = LocalEmbedder(); Store(Path('/app/index.sqlite')).sync(Path('/app/corpus/documents'), 'structure', e); Reranker()" \
    && chown -R user:user /app

USER user

EXPOSE 7860

CMD ["uvicorn", "api.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "7860"]
