# Kế hoạch triển khai UI & Deploy Portfolio — Policy Assistant

Tài liệu này mô tả kiến trúc, thiết kế phân quyền, đặc tả API/UI và lộ trình triển khai giao diện Web cho dự án **Policy Assistant** nhằm mục tiêu deploy công khai trên **Hugging Face Spaces** làm sản phẩm Portfolio.

---

## 1. Mục tiêu & Quyết định kiến trúc đã chốt

| Hạng mục | Quyết định | Lý do |
|---|---|---|
| **Mục đích** | Portfolio công khai để nhà tuyển dụng/người xem test trực tiếp | Cần trải nghiệm trực quan, dễ thử ngay trong 2 giây, không bị hỏng dữ liệu demo |
| **Tech Stack** | **FastAPI** (Backend) + **React + Vite + Tailwind CSS** (Frontend) | Tách biệt rõ ràng chuẩn production, UI sắc nét, dễ trình diễn Citation UX |
| **Đóng gói** | **1 Docker container duy nhất** (FastAPI serve `/api/*` và static `web/dist`) | Không lỗi CORS khi production, cấu hình deploy gọn nhẹ |
| **Nền tảng Deploy** | **Hugging Face Spaces (Docker SDK — miễn phí 16GB RAM / 2 vCPU)** | Gánh mượt `PyTorch` + `LocalEmbedder` + `Reranker` (~1.5–2GB RAM) không lo OOM |
| **Chế độ LLM** | **Hybrid**: Mặc định **Live API** (có IP rate-limit) + chế độ **Mock** (replay bộ câu hỏi mẫu) | Kiểm soát chi phí API; luôn test được ngay cả khi chạm ngưỡng quota |
| **Xác thực & Phân quyền** | **JWT Auth thật** ở Backend + **Quick Demo Login (1-click)** cho 3 vai trò: `public`, `staff`, `admin` | Thể hiện năng lực thiết kế RBAC thực tế đồng thời giúp recruiter test đủ 3 vai trò cực nhanh |
| **Quản lý tài liệu (Admin)** | Xem toàn bộ tài liệu & chunks, **Upload mới** (`.md`/`.html`/`.pdf`) + tự động `store.sync()`, **chỉ cho xóa tài liệu mới thêm** | Bảo vệ corpus gốc của hệ thống không bị người xem xóa mất |
| **Tương thích lõi cũ** | Giữ nguyên vẹn `policy_assistant/`, CLI và toàn bộ 77 unit tests hiện tại | Không phá vỡ tiến trình học các module tiếp theo (Module 5, 6) |

---

## 2. Kiến trúc tổng thể & Cấu trúc thư mục

```mermaid
flowchart LR
    User["Người xem / Recruiter (Browser)"] --> SPA["React + Vite + Tailwind (Static at /)"]
    SPA -->|"HTTP JSON + JWT Bearer"| API["FastAPI Backend (/api/*)"]
    subgraph Container["Single Docker Container (HF Spaces :7860)"]
        SPA
        API --> Auth["JWT Auth & RBAC Guard"]
        API --> RL["IP Rate Limiter (Live mode)"]
        API --> Engine["Singleton RAG Engine (Store + LocalEmbedder + Reranker)"]
        Engine --> Core["policy_assistant/ (ask, cite, store.sync)"]
        Core --> DB[("index.sqlite & corpus/")]
        Core --> Rec[("recordings/*.jsonl")]
    end
    Engine -->|"Live mode (API key ở Server)"| LLM["OpenAI-compatible LLM (VD: Gemini Flash)"]
    Engine -->|"Mock mode"| Rec
```

### Cấu trúc thư mục dự kiến

```text
policy-assistant/
├── policy_assistant/        # Giữ nguyên lõi RAG & CLI hiện có
├── api/                     # FastAPI backend mới
│   ├── __init__.py
│   ├── app.py               # Khởi tạo FastAPI, lifespan nạp model 1 lần, mount web/dist
│   ├── auth.py              # JWT encode/decode, demo accounts, FastAPI RBAC dependencies
│   ├── rate_limit.py        # Sliding-window IP rate limiter cho Live mode
│   ├── schemas.py           # Pydantic request/response schemas cho REST API
│   └── routes/
│       ├── auth.py          # /api/auth/login, /api/auth/me
│       ├── ask.py           # /api/ask, /api/questions/presets
│       └── documents.py     # /api/documents, chunks, upload, delete
├── web/                     # React + Vite + Tailwind SPA
│   ├── package.json
│   ├── vite.config.ts       # Proxy /api -> http://localhost:8000 khi dev local
│   ├── src/
│   │   ├── lib/api.ts       # API client gắn JWT header & xử lý lỗi 401/429
│   │   ├── pages/
│   │   │   ├── LoginPage.tsx
│   │   │   ├── AskPage.tsx
│   │   │   └── DocumentsPage.tsx
│   │   └── components/
│   │       ├── Header.tsx           # Role badge + chuyển tab theo quyền + Logout
│   │       ├── ClaimList.tsx        # Danh sách claim kèm badge OK / CHECK
│   │       ├── EvidencePanel.tsx    # Panel xem chi tiết đoạn trích dẫn gốc
│   │       └── UploadDocModal.tsx   # Form upload tài liệu mới cho Admin
│   └── dist/                # Static build được FastAPI serve trực tiếp
├── docs/
│   └── ui-deployment-plan.md
├── tests/
│   └── test_api.py          # Pytest kiểm thử FastAPI: Auth, RBAC, Ask, Upload/Delete
├── Dockerfile               # Multi-stage Node + Python 3.12 CPU + pre-cached weights
└── .dockerignore
```

---

## 3. Thiết kế Phân quyền (RBAC) & Bảo mật

Mọi kiểm tra quyền đều được **cưỡng chế tại Backend** thông qua FastAPI Dependencies (`require_role(...)`). Frontend chỉ ẩn/hiện giao diện tương ứng.

| Vai trò | Tab `Ask` | Tab `Documents` | Quyền dữ liệu (`audience`) | Upload / Xóa tài liệu |
|---|---|---|---|---|
| **`public`** | Có | Ẩn (hoặc chỉ xem list tài liệu `public`) | Cưỡng chế cứng `audience="public"` ở server (bỏ qua mọi tham số `audience` từ client) + lớp kiểm tra thứ 2 `not_allowed` từ `cite.py` | Không |
| **`staff`** | Có (đầy đủ cấu hình `method`, `as_of`, `Live`/`Mock`) | Xem danh sách tài liệu & đọc chunks (chỉ đọc) | `audience="staff"` (truy cập cả `public` và `staff`) | Không |
| **`admin`** | Có (như `staff`) | Quản lý toàn bộ tài liệu & chunks | `audience="staff"` | Upload `.md`/`.html`/`.pdf` kèm metadata + tự động re-ingest; chỉ được xóa tài liệu mới upload (`is_builtin=False`) |

### Tài khoản Demo (Quick Demo Login)
Màn hình đăng nhập cung cấp form đăng nhập email/password chuẩn **kèm 3 nút 1-click**:
- `public@demo.local` → Vai trò **`public`** (Khách hàng)
- `staff@demo.local` → Vai trò **`staff`** (Nhân viên nội bộ)
- `admin@demo.local` → Vai trò **`admin`** (Quản trị viên)

### Bảo vệ API Key & Chống lạm dụng
- `ASSISTANT_API_KEY` và `JWT_SECRET` chỉ lưu ở biến môi trường server (Hugging Face Spaces Secrets), tuyệt đối không expose ra client.
- **Rate-limit theo IP** cho chế độ `Live`: ví dụ tối đa `15 requests / giờ / IP`, giới hạn độ dài câu hỏi `<= 500` ký tự.
- Khi trả về `429 Too Many Requests` hoặc lỗi quota provider, UI tự động hiển thị thông báo và nút chuyển nhanh sang chế độ **Mock** để tiếp tục trải nghiệm.

---

## 4. Đặc tả REST API (FastAPI)

### Auth
- `POST /api/auth/login`
  - Body: `{ "email": "...", "password": "..." }`
  - Response: `{ "access_token": "<jwt>", "token_type": "bearer", "user": { "email", "role", "display_name" } }`
- `GET /api/auth/me`
  - Header: `Authorization: Bearer <jwt>`
  - Response: `{ "email", "role", "display_name", "permissions": [...] }`

### RAG Ask
- `GET /api/questions/presets`
  - Trả về danh sách câu hỏi mẫu đại diện cho từng thử thách RAG (`Q22` version conflict, `Q32` table reasoning, `Q14` abstain, `Q56` injection-bait, `Q21` multilingual FR).
  - Nếu role là `public`, tự động lọc bỏ các câu hỏi chỉ dành cho `staff`.
- `POST /api/ask`
  - Body: `{ "question": str, "method": "bm25"|"dense"|"hybrid"|"rerank", "k": 5, "as_of": "2026-10-09"|"today"|"none", "mode": "live"|"mock", "model": str|null }`
  - Xử lý: Backend lấy `role` từ JWT để ép `audience` (`public` vs `staff`), kiểm tra rate-limit nếu `mode == "live"`, gọi `policy_assistant.assistant.ask(...)`.
  - Response:
    - `answer`: `{ answerable, answer, claims: [{ text, chunk_ids, ok, problems, note }] }`
    - `context`: `{ tokens, chunks: [{ chunk_id, doc_id, title, version, effective_from, effective_to, access, section, text }], dropped: [{ chunk_id, reason }] }`
    - `meta`: `{ model, input_tokens, output_tokens, latency_s, note, mode, audience }`
    - `problem`: `""` hoặc chuỗi lỗi nếu có.

### Documents Management
- `GET /api/documents` *(yêu cầu `staff` hoặc `admin`; nếu `public` chỉ trả tài liệu `access == "public"`)*
  - Trả danh sách tài liệu kèm metadata và cờ `is_builtin: bool`.
- `GET /api/documents/{doc_id}/chunks` *(kiểm tra quyền theo `access` của tài liệu)*
  - Trả toàn bộ chunks đã tách của tài liệu đó (vị trí, section, pages, text).
- `POST /api/documents/upload` *(chỉ `admin` — `403` với `public`/`staff`)*
  - Multipart form: file (`.md`, `.html`, `.pdf`) + metadata (`title`, `doc_type`, `access`, `language`, `effective_from`, `effective_to`, `version`, `owner`).
  - Lưu vào thư mục upload riêng, dùng `asyncio.Lock` để chạy `store.sync()` an toàn, trả về báo cáo số chunks đã lập chỉ mục.
- `DELETE /api/documents/{doc_id}` *(chỉ `admin`)*
  - Trả `403` nếu `is_builtin == True` (bảo vệ corpus gốc).
  - Xóa file upload và đồng bộ lại `index.sqlite`.

---

## 5. Thiết kế giao diện (UI/UX)

1. **Login Page**:
   - Form email/password gọn gàng + khu vực **"Quick Demo Login"** gồm 3 thẻ vai trò mô tả rõ quyền hạn (`Public`, `Staff`, `Admin`) để recruiter bấm vào trải nghiệm ngay.
2. **Ask & Citation Verification Page (Bố cục 2 cột)**:
   - **Cột trái (Chat / Query & Answer)**:
     - Ô nhập câu hỏi + dải chip câu hỏi mẫu gắn tag kỹ thuật (`Version Conflict`, `Table Reasoning`, `Abstain`, `Prompt Injection`, `French`).
     - Thanh điều khiển gọn: `Method` (`bm25` / `dense` / `hybrid` / `rerank`), `As-of date`, công tắc `Live / Mock` (kèm chọn `chat-small` / `chat-strong` khi ở Mock).
     - Thẻ kết quả: Câu trả lời chính + trạng thái `Answerable` / `Abstained`, danh sách **Claims** kèm badge xanh **`OK`** hoặc badge cam/đỏ **`CHECK: <reason>`** và chip **`[chunk_id]`** bấm được.
     - Thanh thống kê cuối thẻ: `model`, `tokens in/out`, `latency_s`, và cảnh báo `Note` / `Dropped chunks` (nếu có).
   - **Cột phải (Evidence Inspector)**:
     - Hiển thị các đoạn văn bản gốc (`context.chunks`) với metadata (`doc_id`, `version`, `effective_from → to`, nhãn `public`/`staff`).
     - Khi người dùng click vào `[chunk_id]` trên bất kỳ claim nào, cột phải tự cuộn và highlight đoạn tương ứng.
3. **Documents Page (`staff`: Read-only | `admin`: Read + Upload/Delete)**:
   - Bảng danh sách tài liệu có tìm kiếm & lọc theo `access` (`public`/`staff`), `language`, `format`.
   - Bấm vào 1 tài liệu mở Drawer xem toàn bộ chunks đã tách.
   - Riêng `admin` hiển thị nút **+ Upload Document** (mở modal chọn file + metadata + re-ingest) và nút **Delete** trên các tài liệu mới upload.

---

## 6. Chiến lược Docker & Deploy lên Hugging Face Spaces

### Multi-stage `Dockerfile`
1. **Stage 1 (`node:20-slim`)**: Cài dependencies và build `web/` → tạo `web/dist`.
2. **Stage 2 (`python:3.12-slim`)**:
   - Cài **PyTorch CPU-only** (`--index-url https://download.pytorch.org/whl/cpu`) để giảm dung lượng image đáng kể.
   - Cài `requirements.txt` + các gói API (`fastapi`, `uvicorn[standard]`, `pyjwt`, `python-multipart`).
   - Copy `policy_assistant/`, `api/`, `corpus/`, `questions/`, `recordings/`, `index.sqlite` và `web/dist` từ Stage 1.
   - **Pre-cache weights ngay lúc build Docker**: chạy lệnh Python khởi tạo `LocalEmbedder()` và `Reranker()` với `HF_HOME=/app/.cache/huggingface` để container khởi động nhanh, không phải tải lại model từ Internet khi chạy trên HF Spaces.
   - Expose port **`7860`** và chạy `uvicorn api.app:app --host 0.0.0.0 --port 7860`.

### Cấu hình trên Hugging Face Spaces
- Tạo Space mới chọn **SDK: Docker** (Blank template), phần cứng **CPU basic (16GB RAM, 2 vCPU — Free)**.
- Khai báo trong **Settings → Variables and secrets**:
  - Secrets: `ASSISTANT_API_KEY`, `JWT_SECRET`
  - Variables: `ASSISTANT_PROVIDER=openai_compatible`, `ASSISTANT_BASE_URL`, `ASSISTANT_MODEL`, `LIVE_RATE_LIMIT_PER_HOUR=15`

---

## 7. Lộ trình thực hiện chi tiết

### Bước 0: Chuẩn hóa Git trước khi mở rộng
- [ ] Review `git status` và commit toàn bộ phần Module 4 (`context.py`, `answer.py`, `cite.py`, `assistant.py`, `__main__.py`, prompts, recordings, tests).
- [ ] Xác nhận `python -m pytest` vẫn đạt `77 passed, 1 deselected`.

### Bước 1: Xây dựng Backend FastAPI (`api/`)
- [ ] Thêm `requirements-api.txt` (hoặc bổ sung vào `requirements.txt`): `fastapi`, `uvicorn[standard]`, `pyjwt`, `python-multipart`, `httpx`.
- [ ] Viết `api/auth.py` (JWT + 3 demo users + RBAC dependencies).
- [ ] Viết `api/rate_limit.py` (rate-limit theo IP cho Live mode).
- [ ] Viết `api/schemas.py` và các route `auth.py`, `ask.py`, `documents.py`.
- [ ] Viết `api/app.py` (lifespan nạp singleton `Store`, `LocalEmbedder`, `Reranker`, `Retriever`; mount static `web/dist`).
- [ ] Viết `tests/test_api.py` kiểm thử:
  - Login thành công/thất bại & phân biệt token của 3 role.
  - `public` gọi `/api/ask` luôn bị ép `audience="public"`, không lấy được tài liệu `staff`.
  - `public` và `staff` bị chặn `403` khi gọi `POST /api/documents/upload` hoặc `DELETE`.
  - `admin` upload được file mới, re-ingest thành công, xóa được file mới nhưng bị chặn `403` khi thử xóa file gốc (`is_builtin=True`).
  - Chế độ `mock` và `live` rate-limit hoạt động đúng.

### Bước 2: Xây dựng Frontend SPA (`web/`)
- [ ] Khởi tạo `web/` bằng Vite (React + TypeScript) + Tailwind CSS.
- [ ] Xây dựng `LoginPage` với form chuẩn + 3 nút Quick Demo Login.
- [ ] Xây dựng `AskPage` (2 cột: Query/Answer/Claims + Evidence Inspector panel có click-to-highlight `[chunk_id]`).
- [ ] Xây dựng `DocumentsPage` (xem danh sách & chunks cho `staff`/`admin`; modal upload + delete cho `admin`).
- [ ] Kiểm thử end-to-end toàn bộ luồng của 3 vai trò trên local.

### Bước 3: Đóng gói Docker & Deploy Hugging Face Spaces
- [ ] Viết `Dockerfile` (multi-stage + pre-cache weights) và `.dockerignore`.
- [ ] Build và chạy thử container local tại `http://localhost:7860`, xác nhận cả UI, API, Live mode, Mock mode, Upload/Delete hoạt động ổn định.
- [ ] Cập nhật `README.md` (thêm YAML metadata cho HF Spaces, ảnh/GIF demo, hướng dẫn kiến trúc và tài khoản demo cho nhà tuyển dụng).
- [ ] Push lên Hugging Face Spaces, cấu hình Secrets và nghiệm thu bản live trên Internet.
