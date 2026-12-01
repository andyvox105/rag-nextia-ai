---
title: Larkfield Policy Assistant
emoji: 📚
colorFrom: gray
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# Larkfield Policy Assistant — Production-Ready Enterprise RAG

> **Live Demo:** [https://nguyet23-rag-nextai.hf.space](https://nguyet23-rag-nextai.hf.space) (Hugging Face Space: [Nguyet23/rag-nextai](https://huggingface.co/spaces/Nguyet23/rag-nextai))

---

## 1. Problem Statement

Enterprise policy assistants fail in production for four predictable reasons:
1. **Stale policy hallucinations** — answering with an outdated policy version instead of the version effective on the relevant date (`as_of`).
2. **Authorization leaks** — retrieving internal staff procedures for external customers when access control is only enforced in the UI instead of the retrieval layer.
3. **Unverifiable claims** — citing real document IDs while fabricating numbers or rules not present in the retrieved passages.
4. **Demo/production abuse** — public endpoints exposed to oversized PDFs, corpus deletion, or unbounded LLM API spend.

**Larkfield Policy Assistant** solves all four from first principles in Python 3.12 + FastAPI + React/TypeScript — with zero external vector-database or Redis dependencies, full offline replayability, and automated `pytest` coverage.

---

## 2. 30-Second Quick Demo Guide

Open the [Live Demo](https://nguyet23-rag-nextai.hf.space) — you land directly in the **Ask** workspace with a default **Public** session (no login gate):

1. **Test RBAC Isolation (`[Test RBAC Isolation]` — Q51):** Click `[Test RBAC Isolation]` while on **Public** → `0` staff chunks retrieved. Click **Staff** in the top-right 1-click Role Switcher → ask again → retrieves internal `staff-discount-and-perks` policy with verified citations.
2. **Test Temporal Versioning (`[Test Temporal as_of]` — Q22):** Compare return windows before vs. after `2026-11-01` (`returns-policy v3` 30 days vs. `v4` 45 days).
3. **Test Claim-Level Citation Audit (`[Test Citation Audit]` — Q32):** Inspect per-claim verification badges and click any chunk ID to open the exact source passage in `EvidencePanel`.
4. **Inspect Architecture & Benchmarks:** Click **Architecture & Eval** in the header to view the live pipeline flow, measured Recall@5 / MRR@5 / P95 latency table, RBAC pass rate, and active guardrails.
5. **Test Admin Upload & Guardrails:** Switch to **Admin** → open **Documents** → upload a `.md`, `.html`, or `.pdf` (≤ 1 MB, ≤ 5 PDF pages) and query it immediately. Built-in corpus policies are immutable (`403` protected); demo uploads auto-clean after 60 minutes.

---

## 3. Key Engineering Highlights & Architectural Trade-offs

| Decision | Choice Made | Trade-off & Rationale |
|---|---|---|
| **Storage & Search** | Single-file **SQLite FTS5 (BM25)** + **NumPy L2-normalized Dense** + **RRF** | Zero infrastructure cost vs. Elasticsearch/Pinecone; sub-15 ms P95 hybrid latency on enterprise policy corpora while preserving exact product-code matching (`exact-code` Recall@5 = 1.000). |
| **Access & Time Filtering** | **Pre-retrieval** `audience` + `as_of` SQL filtering (`filters.py`) | Eliminates post-hoc leak risk and prevents forbidden or expired chunks from consuming top-k slots (`100%` RBAC pass rate, `0` leaks). |
| **Reranking** | Multilingual Cross-Encoder (`mmarco-mMiniLMv2-L12-H384-v1`) on top-20 | Lifts **MRR@5** from `0.745` → **`0.831`** at the cost of CPU latency (~3.6s P95 on CPU); ideal when rank-1 accuracy and tight context budgets matter. |
| **Citation Verification** | Deterministic claim-level audit (`cite.py`) over structured JSON | Verifies every claim's chunk IDs, numbers, and lexical overlap without paying for a second LLM-as-a-judge call (**96.7%** claim grounding precision). |
| **Demo Rate Limiting** | Thread-safe in-memory `MultiWindowRateLimiter` (`ratelimit.py`) | Zero Redis dependency for single-container deployment; enforces `10 req/min & 30 req/day` (Live Ask) and `2 uploads/day` per IP (`X-Forwarded-For` aware) with 1-click Mock fallback. |

---

## 4. System Architecture

```
Browser (React 18 + TypeScript + Vite + Tailwind SPA)
   │  GET /                 (Pre-built SPA + Default Public Session + 1-click Role Switcher)
   │  POST /api/ask         (Bearer HS256 JWT + Per-IP 10/min & 30/day Live Rate Limiter)
   │  GET/POST/DEL /api/documents (RBAC + 1 MB / 5-page PDF / Magic-Bytes + 60m TTL Cleanup)
   │  GET /api/meta/benchmarks    (Live Pipeline & Benchmark Telemetry)
   ▼
FastAPI Backend (api/app.py — Port 7860)
   ├── 1. Optional LLM Query Rewriting (rewrite.py)
   ├── 2. Pre-Retrieval RBAC & Temporal Filter (filters.py: audience + as_of)
   ├── 3. Dual Retrieval: SQLite FTS5 (BM25) + multilingual-e5-small (NumPy Cosine)
   ├── 4. Reciprocal Rank Fusion (RRF, k=60, top-20 candidates)
   ├── 5. Cross-Encoder Reranking (mmarco-mMiniLMv2-L12-H384-v1 → top-k)
   └── 6. Structured Answer Generation + Deterministic Claim Audit (cite.py)
```

---

## 5. Quantitative Evaluation Benchmarks

Reproducible via `.venv/bin/python scripts/benchmark.py` (saved in [docs/benchmarks.json](docs/benchmarks.json)) on the frozen **67-question** benchmark (**59** answerable scored questions + **8** unanswerable abstention checks, `k = 5`, `audience = staff`):

### Retrieval Comparison (`k = 5`)

| Method | `hit@5` | `Recall@5` | `Precision@5` | `MRR@5` | P95 Latency (CPU) |
|---|---:|---:|---:|---:|---:|
| `bm25` (SQLite FTS5) | 0.831 | 0.771 | 0.207 | 0.655 | 0.5 ms |
| `dense` (`multilingual-e5-small`) | 0.915 | 0.862 | 0.234 | 0.769 | 10.8 ms |
| `hybrid` (BM25 + Dense + RRF) | 0.864 | 0.811 | 0.220 | 0.745 | 11.7 ms |
| **`rerank` (Hybrid top-20 → Cross-Encoder)** | **0.898** | **0.856** | **0.231** | **0.831** | 3599.0 ms |

### Retrieval Trade-off Across `k` (`rerank`)

| `k` | `hit@k` | `Recall@k` | `Precision@k` | `MRR@k` |
|---:|---:|---:|---:|---:|
| `1` | 0.797 | 0.641 | 0.797 | 0.797 |
| `5` (Default) | 0.898 | 0.856 | 0.231 | 0.831 |
| `10` | 0.966 | 0.921 | 0.125 | 0.840 |

### Security & Grounding Metrics

- **RBAC Security Pass Rate:** **`100.0%`** (`0` staff-chunk leaks across `8/8` staff-only queries evaluated under `audience="public"`).
- **Citation Grounding Precision (`cite.py`):** **`96.7%`** (`89 / 92` claims verified across `67` audited answers).
- **Automated Test Suite:** `165+` passing `pytest` unit & HTTP integration tests covering parsing, chunking, retrieval, citation audit, JWT/RBAC, upload guardrails, TTL cleanup, and multi-window rate limiting.

---

## 6. Production Demo Guardrails & Environment Variables

- **Immutable Built-in Corpus:** System policies carry `is_system_doc: true` and return `403` on delete.
- **Upload Guardrails:** Max `1 MB` (`413`), max `5 PDF pages` (`400`), real MIME/magic-bytes validation (`.md`, `.html`, `.pdf`), and automated **60-minute TTL cleanup** removing expired demo uploads from disk and SQLite.
- **Quota & Secret Protection:** Per-IP multi-window rate limiting (`10/min` & `30/day` for Live Ask; `2/day` for Uploads), `500`-char question cap, and automatic `[REDACTED]` secret scrubbing on all upstream error messages.
- **Infrastructure Hard Quota (Recommended):** Configure a **Hard Quota / Budget Alert** directly in Google AI Studio or Google Cloud Console for `ASSISTANT_API_KEY` as a billing-level circuit breaker.

### Demo Accounts (1-Click Quick Switch or `/login`)

| Role | Email | Password | Permissions |
|---|---|---|---|
| **Public** | `public@demo.local` | `public-demo` | Default guest session (`audience="public"`); public policies only |
| **Staff** | `staff@demo.local` | `staff-demo` | All public + internal staff policies; read-only Documents & chunk inspector |
| **Admin** | `admin@demo.local` | `admin-demo` | Full Staff access + upload `.md`/`.html`/`.pdf` (≤ 1 MB, ≤ 5 PDF pages) + delete demo uploads |

| Variable | Type | Default | Description |
|---|---|---|---|
| `ASSISTANT_API_KEY` | **Secret** | *(none)* | Upstream LLM API key for `Live` mode (server-only) |
| `JWT_SECRET` | **Secret** | dev fallback | HS256 signing key (≥ 32 bytes in production) |
| `ASSISTANT_PROVIDER` | Variable | `mock` | `openai_compatible` for Live LLM, `mock` for offline replay |
| `ASSISTANT_BASE_URL` | Variable | *(none)* | OpenAI-compatible endpoint URL (Gemini, OpenAI, Ollama) |
| `ASSISTANT_MODEL` | Variable | `chat-small` | Live LLM model identifier (e.g. `gemini-2.5-flash`) |
| `LIVE_RATE_LIMIT_PER_MINUTE` | Variable | `10` | Per-IP Live Ask burst limit per minute |
| `LIVE_RATE_LIMIT_PER_DAY` | Variable | `30` | Per-IP Live Ask daily quota |
| `UPLOAD_RATE_LIMIT_PER_DAY` | Variable | `2` | Per-IP Admin upload daily quota |

---

## 7. Running Locally & CLI Usage

```bash
# 1. Install dependencies (Python 3.12+)
python3.12 -m venv .venv && source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-api.txt

# 2. Run full test suite (offline, deterministic)
ASSISTANT_PROVIDER=mock ASSISTANT_MODEL=chat-small python -m pytest

# 3. Run quantitative benchmark script
python scripts/benchmark.py

# 4. Start FastAPI backend (:8000) + React Vite dev server (:5173)
uvicorn api.app:create_app --factory --reload --port 8000
npm --prefix frontend ci && npm --prefix frontend run dev

# 5. Core Python CLI (inventory, ingest, search, eval)
python -m policy_assistant inventory
python -m policy_assistant search "return window" --method rerank --k 5 --as-of 2026-10-09
python -m policy_assistant eval --method rerank --k 5
```

### Docker (Port 7860)

```bash
docker build -t policy-assistant .
docker run --rm -p 7860:7860 \
  -e JWT_SECRET="replace-with-a-32-byte-production-secret" \
  -e ASSISTANT_PROVIDER="openai_compatible" \
  -e ASSISTANT_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai/" \
  -e ASSISTANT_MODEL="gemini-2.5-flash" \
  -e ASSISTANT_API_KEY="your-api-key" \
  policy-assistant
```

---

## 8. Resume / CV Highlights

- **Architected an end-to-end Enterprise RAG system from scratch** (`Python 3.12`, `FastAPI`, `React/TypeScript`, `SQLite FTS5`) combining lexical BM25, `multilingual-e5-small` dense vectors, Reciprocal Rank Fusion (RRF), and multilingual Cross-Encoder reranking, lifting **MRR@5 from 0.655 to 0.831** and achieving **0.856 Recall@5** across 59 bilingual benchmark queries.
- **Engineered zero-leak RBAC & temporal (`as_of`) pre-retrieval filtering** paired with deterministic claim-level citation verification (`cite.py`), achieving **100% RBAC isolation (0 leaks)** and **96.7% citation grounding precision** verified by **165+ automated `pytest` tests**.
- **Hardened public cloud deployment on Hugging Face Spaces** with multi-window per-IP rate limiting (`10/min` & `30/day` Live Ask, `2/day` uploads), strict upload guardrails (`1 MB` / `5-page PDF` / magic-bytes validation), immutable system corpus protection, and 60-minute TTL background cleanup.

---

## License

Code is licensed under the [MIT License](LICENSE). Documents and evaluation questions are released under CC0.
