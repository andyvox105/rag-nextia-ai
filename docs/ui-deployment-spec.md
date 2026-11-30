---
title: Policy Assistant Web UI, RBAC API & Hugging Face Spaces Deployment
status: ready-for-agent
source: docs/ui-deployment-plan.md
---

## Problem Statement

Policy Assistant hiện chỉ tương tác qua dòng lệnh (CLI). Nhà tuyển dụng hoặc người xem portfolio không thể trực tiếp trải nghiệm các năng lực cốt lõi của hệ thống RAG — như lọc theo ngày hiệu lực (`as_of`), phân quyền dữ liệu theo đối tượng (`audience`), đối chiếu trích dẫn theo từng claim (`ClaimCheck`), xử lý câu hỏi không thể trả lời (`abstain`), hay quản trị nạp tài liệu mới — nếu phải tự cài đặt môi trường Python, tải model và chạy lệnh local. Ngoài ra, khi mở công khai lên Internet, hệ thống cần bảo vệ khóa LLM API ở phía server, chống lạm dụng quota theo IP, cho phép kiểm thử đủ 3 vai trò (`public`, `staff`, `admin`) chỉ trong vài giây, và ngăn người xem xóa hoặc làm hỏng tập tài liệu gốc (`corpus`).

## Solution

Xây dựng một ứng dụng Web hoàn chỉnh gồm Backend REST API bằng FastAPI và Frontend SPA bằng React + Vite + Tailwind CSS, đóng gói thành một Docker container duy nhất và deploy công khai trên Hugging Face Spaces (Docker SDK — CPU basic 16GB RAM / 2 vCPU).

Người dùng truy cập thẳng vào giao diện Web, đăng nhập nhanh bằng 1 cú click (Quick Demo Login) hoặc form email/password với 3 vai trò `public`, `staff`, `admin` được cưỡng chế phân quyền thực sự ở Backend bằng JWT. Trên giao diện **Ask & Citation Verification**, người dùng có thể chọn câu hỏi mẫu gắn nhãn thử thách RAG hoặc nhập câu hỏi tự do, điều chỉnh phương pháp truy hồi (`bm25`, `dense`, `hybrid`, `rerank`), ngày hiệu lực (`as_of`), chuyển đổi linh hoạt giữa chế độ **Live** (có giới hạn tần suất theo IP) và **Mock** (replay câu hỏi đã ghi sẵn), đồng thời bấm trực tiếp vào từng `[chunk_id]` trên mỗi claim để cuộn và highlight đoạn bằng chứng gốc ở panel bên phải. Nhân viên (`staff`) có thể tra cứu danh sách tài liệu và nội dung từng chunk ở chế độ chỉ đọc; quản trị viên (`admin`) có thêm quyền tải lên tài liệu mới (`.md`, `.html`, `.pdf`) kèm metadata để tự động đồng bộ lại chỉ mục, và chỉ được xóa các tài liệu mới tải lên trong khi tập tài liệu gốc luôn được bảo vệ.

## User Stories

### Xác thực & Trải nghiệm đăng nhập

1. As a portfolio visitor, I want to see a clean login screen with both a standard email/password form and three 1-click Quick Demo Login cards (`Public`, `Staff`, `Admin`), so that I can test any role within two seconds without remembering credentials.
2. As a portfolio visitor, I want each Quick Demo Login card to clearly describe the role's permissions, so that I understand what differs between `public`, `staff`, and `admin` before signing in.
3. As a user, I want to authenticate with email and password against the backend and receive a signed JWT bearer token, so that my session is verified securely on every API request.
4. As a user, I want to see a clear error message when I submit invalid credentials, so that I know why login failed.
5. As an authenticated user, I want the header to display my active role badge, display name, navigation tabs permitted for my role, and a Logout button, so that I always know which persona I am testing and can switch roles easily.
6. As an authenticated user, I want the application to restore my session from my stored JWT via a current-user endpoint on page reload, so that refreshing the browser does not unexpectedly log me out.
7. As a user whose token is missing, invalid, or expired, I want the application to reject protected API calls with `401 Unauthorized` and redirect me cleanly to the login screen, so that I can re-authenticate without seeing broken UI states.

### Truy vấn RAG & Cấu hình tìm kiếm

8. As a user on the Ask page, I want to type a free-form policy question up to 500 characters and submit it, so that I can test the Policy Assistant on my own queries.
9. As a user, I want to see a clear validation error if my question is empty or exceeds 500 characters, so that oversized or blank requests are prevented cleanly.
10. As a portfolio visitor, I want a strip of curated preset question chips tagged by RAG challenge (`Version Conflict`, `Table Reasoning`, `Abstain`, `Prompt Injection`, `French`), so that I can immediately observe how the system handles hard RAG failure modes.
11. As a `public` user, I want the preset question list to automatically exclude staff-only questions, so that I only see presets relevant to a customer audience.
12. As a user, I want to choose the retrieval `method` (`bm25`, `dense`, `hybrid`, or `rerank`), so that I can compare retrieval quality across lexical, dense, hybrid, and reranked pipelines.
13. As a user, I want to configure the `as_of` effective date (a specific date such as `2026-10-09`, `today`, or `none`), so that I can verify temporal policy filtering and version conflict resolution.
14. As a user, I want to configure the top-`k` passage count (default `5`), so that I can inspect how context size affects answers.
15. As a user, I want to toggle between `Live` mode (real server-side LLM API) and `Mock` mode (replaying recorded answers), so that I can test both real-time generation and deterministic course recordings.
16. As a user in `Mock` mode, I want to select between `chat-small` and `chat-strong`, so that I can compare recorded outputs across model tiers.
17. As a user in `Mock` mode who submits an unrecorded question, I want to receive a clear, non-crashing message explaining that no recording exists for that request and suggesting switching to `Live` mode or picking a preset, so that I understand the boundary of Mock replay.
18. As a user waiting for an answer, I want a clear loading state while the query is running, so that I know the system is processing my request.

### Xác minh trích dẫn (Citation UX) & Evidence Inspector

19. As a user reviewing an answer, I want to see whether the assistant marked the question as `Answerable` or `Abstained`, so that I can immediately tell when the system refused to guess beyond the documents.
20. As a user reviewing an answer, I want each claim listed individually with a green `OK` badge when all citation checks pass or an orange/red `CHECK: <reason>` badge when any `ClaimCheck` problem is detected (`missing_id`, `not_in_context`, `not_allowed`, `no_citation`, `number_not_found`, `unsupported`), so that I can audit grounding at a glance.
21. As a user reviewing an answer, I want any claim-level `note` (such as cross-language word check skipped) displayed alongside the claim, so that I understand why a check behaved the way it did.
22. As a user reviewing an answer, I want clickable `[chunk_id]` chips attached to every claim, so that I can jump straight to the underlying evidence.
23. As a user inspecting evidence, I want a right-hand Evidence Inspector panel listing every passage in `context.chunks` with its `chunk_id`, `doc_id`, `title`, `version`, `effective_from → effective_to`, `access` badge (`public`/`staff`), `section`, and full text, so that I can read the exact source material given to the model.
24. As a user, I want clicking a `[chunk_id]` chip on any claim to smoothly scroll to and visually highlight the matching passage card in the Evidence Inspector panel, so that verifying a citation takes one click.
25. As a user, I want a metadata footer on the answer card showing `model`, `input_tokens`, `output_tokens`, `latency_s`, `mode`, `audience`, plus any `Completion.note` warning (e.g., Mock replay with mismatched passages) and any `dropped` chunks with their drop reasons, so that I have full observability into the RAG pipeline run.

### Phân quyền (RBAC) & Bảo mật

26. As a `public` user, I want the server to strictly enforce `audience="public"` regardless of any parameters sent by the client, so that customer sessions can never retrieve or cite `staff`-only documents.
27. As a security-conscious reviewer, I want `public` queries to also pass through the second-layer `not_allowed` check in the citation verifier, so that defense-in-depth is verifiable end-to-end.
28. As a `staff` or `admin` user, I want my queries to run with `audience="staff"`, so that I can search across both `public` and `staff` documents.
29. As a `public` user, I want the Documents management tab to be hidden (or restricted strictly to `public` documents if accessed via API), and I want any attempt to read `staff` document chunks to be rejected with `403 Forbidden`, so that internal documents remain inaccessible.
30. As a `public` or `staff` user, I want any request to upload or delete a document to be rejected at the backend with `403 Forbidden`, so that authorization does not rely on frontend UI hiding.
31. As the site operator, I want `ASSISTANT_API_KEY` and `JWT_SECRET` to exist only in server environment variables and never be exposed in API responses, logs, or frontend bundles, so that credentials remain protected on a public deployment.
32. As the site operator, I want `Live` mode requests to be rate-limited per client IP using a sliding window (configurable, default 15 requests/hour/IP), so that public traffic cannot exhaust my LLM API budget.
33. As a user who hits the `Live` mode IP rate limit (`429 Too Many Requests`) or encounters an upstream LLM provider/quota error, I want the UI to show a clear notice with a 1-click button to switch to `Mock` mode, so that I can keep exploring the app without interruption.

### Quản lý tài liệu & Đồng bộ chỉ mục (Documents Management)

34. As a `staff` or `admin` user, I want a Documents page displaying all indexed documents with their metadata (`doc_id`, `title`, `version`, `access`, `language`, `format`, `effective_from`, `effective_to`, `owner`, `doc_type`) and whether each document is built-in (`is_builtin`), so that I can inspect the corpus inventory.
35. As a `staff` or `admin` user, I want to search documents by text and filter them by `access` (`public`/`staff`), `language`, and `format`, so that I can quickly locate specific policies.
36. As a `staff` or `admin` user, I want to click any document row to open a drawer showing all of its indexed chunks (including `chunk_id`, `position`, `sections`, `pages`, and chunk `text`), so that I can inspect how the document was parsed and chunked.
37. As a `staff` user, I want the Documents page to be strictly read-only (no Upload or Delete controls), so that my UI matches my permissions.
38. As an `admin` user, I want an `+ Upload Document` button that opens a modal where I can select a `.md`, `.html`, or `.pdf` file and supply its metadata (`title`, `doc_type`, `access`, `language`, `effective_from`, `effective_to`, `version`, `owner`), so that I can ingest new policy documents into the live system.
39. As an `admin` user, I want uploading a valid document to store it in a dedicated uploads location, safely trigger index re-sync under concurrency control, and return a report of the indexed document and chunk count, so that the new document becomes immediately searchable on the Ask page.
40. As an `admin` user, I want invalid uploads (unsupported file extensions, missing required metadata, or malformed files) to be rejected with `400`/`422` without corrupting the existing index, so that the knowledge base stays healthy.
41. As an `admin` user, I want to delete documents that were uploaded (`is_builtin = false`) and have the index automatically re-synced, so that I can clean up test documents.
42. As the site operator, I want any attempt—even by an `admin`—to delete a built-in corpus document (`is_builtin = true`) to be rejected with `403 Forbidden`, so that portfolio visitors can never destroy the core demo corpus.

### Đóng gói, Hiệu năng & Triển khai (Docker & HF Spaces)

43. As the site operator, I want the backend to initialize `Store`, `LocalEmbedder`, `Reranker`, and `Retriever` once at application startup (singleton lifespan), so that every query responds quickly without reloading ML weights per request.
44. As the site operator, I want a single multi-stage Docker image that builds the React SPA, installs CPU-only PyTorch and API dependencies on Python 3.12, pre-caches Hugging Face embedding and reranker weights at build time, and serves both `/api/*` and the static SPA on port `7860`, so that the app deploys cleanly to Hugging Face Spaces with zero CORS issues and fast cold starts.
45. As the repository maintainer, I want the existing `policy_assistant` core package, CLI, and all 77 existing unit tests to remain completely intact and passing, so that future course modules are unaffected.

## Implementation Decisions

- **Preservation of Core Package**: Keep the existing `policy_assistant` package, CLI entry point, corpus inventory, recordings, and all 77 existing unit tests unmodified in behavior. All web-facing concerns (HTTP routing, JWT auth, RBAC, rate limiting, upload storage, and static SPA serving) live in a new backend API package and a new frontend SPA workspace.
- **Single-Container Serving Architecture**: The FastAPI application serves all REST endpoints under `/api/*` and mounts the compiled SPA static bundle at `/` with SPA fallback routing for client-side routes, eliminating CORS configuration in production. During local development, the Vite dev server proxies `/api` to the local FastAPI server.
- **Application Factory & Singleton Lifespan**: Expose an application factory (`create_app`) accepting injectable dependencies/paths (index database path, built-in corpus directory, uploads directory, provider factory or override, rate limiter config, JWT secret) while defaulting to production environment configuration. In lifespan startup, load the singleton `Store`, `LocalEmbedder`, `Reranker`, and `Retriever` once and attach them to application state.
- **Authentication & RBAC Module**:
  - Issue and verify HS256 JWT bearer tokens signed with `JWT_SECRET` from environment variables (with a safe dev-only fallback if unset locally, and explicit secret in HF Spaces).
  - Seed three demo accounts (`public@demo.local`, `staff@demo.local`, `admin@demo.local`) mapped to roles `public`, `staff`, and `admin`, each with a display name and permission list.
  - Enforce authorization exclusively on the server via FastAPI dependency guards (`get_current_user`, `require_role(...)`).
  - Role-to-audience mapping is derived solely from the verified JWT role (`public` → `audience="public"`, `staff`/`admin` → `audience="staff"`); any client-supplied `audience` value is ignored.
- **Hybrid LLM Mode & Rate Limiting**:
  - Support `mode: "live" | "mock"` per `/api/ask` request. `mock` uses `MockProvider` with `chat-small` or `chat-strong`. `live` uses `OpenAICompatibleProvider` configured via server environment variables (`ASSISTANT_BASE_URL`, `ASSISTANT_API_KEY`, `ASSISTANT_MODEL`, `ASSISTANT_TIMEOUT_S`).
  - Enforce a sliding-window in-memory IP rate limiter on `live` mode requests (respecting `X-Forwarded-For` behind reverse proxies such as HF Spaces, default `LIVE_RATE_LIMIT_PER_HOUR=15`). Return HTTP `429` with retry metadata when exceeded.
  - Enforce question validation (`1 <= len(question.strip()) <= 500`).
  - Handle `RecordingNotFound` and `ProviderError` cleanly in the API response (mapping upstream quota/rate-limit errors or returning structured error details so the UI can offer 1-click fallback to `mock` mode).
- **REST API Contracts**:
  - `POST /api/auth/login`: accepts `{ email, password }`; returns `{ access_token, token_type: "bearer", user: { email, role, display_name } }`; returns `401` on invalid credentials.
  - `GET /api/auth/me`: requires bearer JWT; returns `{ email, role, display_name, permissions }`.
  - `GET /api/questions/presets`: requires bearer JWT; returns curated preset questions (`Q22`, `Q32`, `Q14`, `Q56`, `Q21`) with tags, `as_of`, `language`, and `audience`; filters out `staff`-only presets when the caller's role is `public`.
  - `POST /api/ask`: requires bearer JWT; accepts `{ question, method, k, as_of, mode, model }`; calls `policy_assistant.assistant.ask(...)` with server-enforced `audience` (handling `as_of == "today"` as current ISO date and `as_of == "none"` by disabling date filtering); returns `{ answer: { answerable, answer, claims: [{ text, chunk_ids, ok, problems, note }] }, context: { tokens, chunks: [{ chunk_id, doc_id, title, version, effective_from, effective_to, access, section, text }], dropped: [{ chunk_id, reason }] }, meta: { model, input_tokens, output_tokens, latency_s, note, mode, audience }, problem }`.
  - `GET /api/documents`: requires bearer JWT; returns indexed documents with metadata and `is_builtin: bool`. For `public` callers, returns only documents where `access == "public"`.
  - `GET /api/documents/{doc_id}/chunks`: requires bearer JWT; enforces `access` check (`public` callers receive `403` for `staff` documents, `404` if document does not exist); returns ordered chunks with `chunk_id`, `version`, `position`, `sections`, `pages`, `text`.
  - `POST /api/documents/upload`: requires `admin` role (`403` otherwise); accepts multipart upload (`.md`, `.html`, `.pdf`) plus metadata fields (`title`, `doc_type`, `access`, `language`, `effective_from`, `effective_to`, `version`, `owner`); validates extension and metadata; saves file into a dedicated uploads directory; synchronizes the index under an `asyncio.Lock`; returns the new document record and indexed chunk count.
  - `DELETE /api/documents/{doc_id}`: requires `admin` role (`403` otherwise); returns `403` if `is_builtin == true`; returns `404` if not found; removes the uploaded file and re-syncs the index under the same `asyncio.Lock`.
- **Upload Storage & Index Sync Strategy**:
  - Store uploaded files in a dedicated uploads directory separate from the built-in corpus so built-in files are never modified or deleted.
  - Determine `is_builtin` deterministically by whether a document's source originates from the built-in corpus vs. the uploads directory.
  - Because core `Store.sync()` rebuilds from a folder and expects `doc_id` and `version` in parsed metadata, the backend document service manages metadata normalization for uploaded files (generating/validating `doc_id` and preserving form metadata across `.md`, `.html`, and `.pdf` uploads) and performs full index synchronization across both the built-in corpus and the uploads directory inside an `asyncio.Lock`, resetting cached vectors cleanly without altering `policy_assistant`'s existing API contracts.
- **Frontend SPA Modules**:
  - Built with React, TypeScript, Vite, and Tailwind CSS.
  - Central API client module attaching the JWT `Authorization` header, persisting session state, and handling `401` (redirect to login) and `429`/provider errors (surfacing the 1-click Mock fallback prompt).
  - Three pages (`LoginPage`, `AskPage`, `DocumentsPage`) and focused UI components (`Header`, `ClaimList`, `EvidencePanel`, `UploadDocModal`).
  - `AskPage` uses a two-column layout: left column for query input, preset chips, retrieval/mode controls, answer card, claims with `OK`/`CHECK` badges, clickable `[chunk_id]` chips, and observability footer; right column for `EvidencePanel` with scroll-and-highlight behavior triggered by clicking any `[chunk_id]`.
- **Multi-Stage Docker & Hugging Face Spaces Deployment**:
  - Stage 1 (`node:20-slim`): install frontend dependencies and build the static SPA bundle.
  - Stage 2 (`python:3.12-slim`): install CPU-only PyTorch, project requirements, and API requirements; copy backend, core package, corpus, questions, recordings, index, and compiled SPA assets; pre-cache `LocalEmbedder` and `Reranker` Hugging Face weights during image build with `HF_HOME` inside the container; expose port `7860` and run `uvicorn`.
  - Document Hugging Face Spaces YAML metadata, environment variables/secrets (`ASSISTANT_API_KEY`, `JWT_SECRET`, `ASSISTANT_PROVIDER`, `ASSISTANT_BASE_URL`, `ASSISTANT_MODEL`, `LIVE_RATE_LIMIT_PER_HOUR`), architecture overview, and demo accounts in the project README.

## Testing Decisions

- **What Makes a Good Test**: Tests verify observable external behavior (HTTP status codes, JSON response contracts, enforced RBAC boundaries, citation verification outputs, rate-limit rejection, and persistence/removal of uploaded documents in subsequent searches) rather than internal helper functions or private implementation details. No automated test ever calls a live external LLM API or reads real API keys, following the project's existing `conftest` guarantee.
- **Primary Testing Seam (Single High-Level Boundary)**:
  - Test the entire backend through the **FastAPI HTTP/ASGI seam** using `create_app(...)` with FastAPI's `TestClient` (backed by `httpx`).
  - Reuse the **existing `policy_assistant` provider seam** (`MockProvider` for deterministic replay tests, and an injected fake/stub provider for `Live` mode success, upstream quota/provider failure, and IP rate-limit enforcement) rather than mocking internal retrieval or citation functions.
  - Run against a **real `Store` (SQLite) and real `Retriever` (`LocalEmbedder` + `Reranker`)** initialized in a temporary directory (`tmp_path_factory`) with a temporary uploads directory, so upload → re-sync → search → delete flows are verified end-to-end without mutating the repository's built-in corpus or index.
- **Modules & Behaviors Covered**:
  - **Auth & Session**: valid/invalid login for all 3 demo roles, `/api/auth/me` token verification, rejection of missing/tampered/expired tokens (`401`).
  - **RBAC & Audience Enforcement**: `public` queries strictly forced to `audience="public"` even if client payload attempts to pass `staff`, preset filtering for `public`, `public` blocked (`403`) from reading `staff` document chunks, `public` and `staff` blocked (`403`) from uploading or deleting documents.
  - **Ask & Citation Verification**: `mock` mode replay with `chat-small`/`chat-strong`, retrieval method and `as_of` handling, unrecorded question error handling, claim check badges/problems surfaced accurately in response schema, question length validation (`> 500` chars rejected).
  - **Live Mode & Rate Limiting**: injected live provider succeeds up to configured per-IP hourly limit, returns `429` once exceeded, and surfaces upstream provider errors cleanly.
  - **Admin Document Lifecycle**: `admin` uploads a new document (`.md` / `.html` / `.pdf`) with metadata, receives chunk count, can list/read its chunks and retrieve it via `/api/ask`, can delete the uploaded document and confirm it is removed from the index, and receives `403` when attempting to delete any `is_builtin=true` document.
  - **Core Regression**: all 77 existing unit tests continue to pass unchanged.
- **Prior Art**: Follows the module-scoped real `Store` + `LocalEmbedder` + `Reranker` + `Retriever` fixture pattern in the existing end-to-end ask test suite (`test_ask`) and the autouse mock-provider safety fixture in `conftest`.
- **Frontend & Container Verification**: Verified via production SPA build, Docker image build, and end-to-end smoke checks against the running container on `http://localhost:7860` across all 3 roles (`public`, `staff`, `admin`), both `Live` and `Mock` modes, click-to-highlight citations, and upload/delete flows.

## Out of Scope

- User self-registration, password reset, OAuth/SSO providers, or persistent external user database (the 3 demo accounts with real JWT signing are sufficient for portfolio demonstration).
- Multi-turn conversational memory / chat history persistence across sessions or across container restarts.
- Modifying the core `policy_assistant` retrieval, chunking, parsing, or citation-checking algorithms (reserved for future course modules).
- Persistent cloud object storage or external managed database for uploaded documents (HF Spaces ephemeral container filesystem is acceptable for portfolio demo uploads).
- Automated headless browser (Playwright/Cypress) or granular frontend component unit test suites in CI.
- Streaming token-by-token responses (standard JSON request/response is used to preserve atomic structured `Answer` + `ClaimCheck` verification).

## Further Notes

- **Pre-implementation Git Hygiene**: Before adding the new API and SPA packages, commit the existing Module 4 work and confirm the baseline test suite passes (`77 passed, 1 deselected`).
- **HF Spaces Ephemeral Storage**: Because Hugging Face Spaces resets container storage on rebuild/restart, uploaded documents are intentionally treated as temporary demo additions while the built-in corpus and pre-cached model weights are baked into the Docker image.
- **PDF/HTML Upload Metadata**: Ensure the upload handler cleanly bridges form-supplied metadata into the parsing/chunking pipeline for `.html` and `.pdf` files (which do not use Markdown YAML front matter) so that all three supported formats ingest with complete `doc_id`, `version`, `access`, `language`, and effective date metadata.
