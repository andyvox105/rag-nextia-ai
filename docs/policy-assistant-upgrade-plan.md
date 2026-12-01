# 🛡️ Kế Hoạch Nâng Cấp Toàn Diện Dự Án `Policy Assistant` (Chuẩn Portfolio AI Engineer)

> **Mục tiêu:** Chuyển hóa `Policy Assistant` (`Nguyet23/rag-nextai`) từ một bản demo kỹ thuật tốt thành một **sản phẩm mẫu chuẩn Production (Production-Ready Portfolio)** có khả năng bảo vệ tài nguyên hạ tầng, ngăn chặn lạm dụng tài khoản Demo Admin, và phô diễn trọn vẹn chiều sâu kiến trúc RAG trước Hiring Manager / Tech Lead.

---

## 📊 Tóm Tắt Đánh Giá Hiện Trạng (Executive Diagnostic)

| Tiêu chí | Điểm mạnh hiện tại (Giữ vững & Phát huy) | Lỗ hổng / Rủi ro cần xử lý (Ưu tiên khắc phục) |
| :--- | :--- | :--- |
| **Kiến trúc Lõi RAG** | Hybrid Search (SQLite FTS5 + Dense), RRF, Cross-Encoder Reranking, kiểm chứng trích dẫn cấp mệnh đề (`cite.py`). | Chưa hiển thị trực quan sơ đồ luồng xử lý và số liệu benchmark (Recall@K, Latency, Citation Precision) cho người chấm bài. |
| **Nghiệp vụ Doanh nghiệp** | Phân quyền tầng truy xuất (`RBAC`: `public`, `staff`, `admin` trả về `403`) và lọc phiên bản theo thời gian (`as_of`). | Người dùng mới vào chưa biết câu hỏi mẫu nào để kích hoạt và kiểm chứng sự khác biệt của `RBAC` và `as_of`. |
| **Trải nghiệm Người dùng (UX)** | Có sẵn **Quick Demo Login 1-click** cho 3 vai trò (`Public`, `Staff`, `Admin`) giúp test nhanh không cần đăng ký. | Hiển thị banner cảnh báo *"Your session expired or is no longer valid"* ngay lần đầu truy cập khi chưa hề có phiên đăng nhập. |
| **Bảo mật & Vận hành Demo** | Deploy thành công trên Hugging Face Spaces với chi phí tối ưu. | Tài khoản `Admin` mở công khai tiềm ẩn rủi ro bị spam upload file lớn (tràn RAM container), xóa nhầm corpus mẫu, hoặc rút cạn quota LLM API. |

---

## 🗺️ Lộ Trình Triển Khai Theo 4 Giai Đoạn (Actionable Roadmap)

### Giai Đoạn 1: Khắc Phục Lỗi Trải Nghiệm Đầu Tiên (P0 — Làm ngay trong 1–2 giờ)
*Mục tiêu: Đảm bảo nhà tuyển dụng mở link lần đầu thấy giao diện sạch sẽ, không hiểu nhầm ứng dụng đang bị lỗi.*

- [ ] **1.1. Sửa logic hiển thị banner `Session Expired`:**
  - **Vấn đề:** Hiện tại frontend đang hiển thị cảnh báo màu vàng *"Your session expired or is no longer valid. Please sign in again."* ngay khi người dùng lần đầu tải trang (do chưa có token trong `localStorage`/`cookie` hoặc token rỗng).
  - **Giải pháp:** Chỉ kích hoạt thông báo này khi client thực sự gửi một `JWT token` cũ lên server và nhận về HTTP status `401 Unauthorized` kèm mã lỗi `TOKEN_EXPIRED`. Nếu không có token, hiển thị trạng thái chào mừng mặc định.
- [ ] **1.2. Cân nhắc chế độ tự động đăng nhập mặc định (`Default Guest/Public Session`):**
  - Mở trang vào thẳng giao diện chat ở quyền `Public` kèm nút chuyển đổi nhanh sang `Staff` / `Admin` trên thanh header, giúp nhà tuyển dụng có thể đặt câu hỏi ngay trong **3 giây đầu tiên** mà không bị chặn bởi màn hình Login.

---

### Giai Đoạn 2: Gia Cố Bảo Mật & Giới Hạn Tài Nguyên Demo (P0 — Làm trong 1 ngày)
*Mục tiêu: Giữ nguyên trải nghiệm upload/xóa tài liệu cho nút 1-click `Admin`, nhưng khóa chặt các bề mặt tấn công ở tầng backend FastAPI.*

- [ ] **2.1. Bảo vệ Corpus Gốc (Immutable System Documents):**
  - Gắn cờ `is_system_doc: bool = True` cho toàn bộ bộ tài liệu chính sách mặc định của hệ thống.
  - Ở endpoint `DELETE /documents/{doc_id}`, chặn thao tác xóa nếu `is_system_doc == True` (trả về thông báo: *"Built-in demo policies are protected; you can delete documents uploaded during your demo session"*).
  - Tự động dọn dẹp các file do khách demo tải lên sau mỗi **60 phút** bằng background task (`asyncio` / `APScheduler`) để giữ dung lượng ổ đĩa sạch sẽ.

- [ ] **2.2. Guardrails cho Endpoint `/upload` (Chống tràn RAM & Spam Embedding):**
  - Kiểm tra nghiêm ngặt ở backend trước khi chạy parser/chunking:
    - **Kích thước file:** Tối đa `1 MB` (`1 * 1024 * 1024` bytes).
    - **Số trang PDF:** Tối đa `5 trang` (dùng `pypdf` đếm số trang ngay khi nhận file; từ chối ngay với mã `400 Bad Request` nếu vượt ngưỡng).
    - **Định dạng cho phép:** Chỉ chấp nhận `.md`, `.txt`, `.pdf` (kiểm tra MIME type thực tế, không chỉ dựa vào đuôi file).

- [ ] **2.3. Rate Limiting & Quản Lý Quota API (Không cần Redis):**
  - Tích hợp thư viện `slowapi` (lưu trạng thái in-memory phù hợp với single-worker container trên HF Space) theo địa chỉ IP:
    - Endpoint `/chat`: Tối đa **5 requests/phút** và **30 requests/ngày** mỗi IP.
    - Endpoint `/upload`: Tối đa **2 files/ngày** mỗi IP.
    - Giới hạn độ dài câu hỏi đầu vào (`query`): Tối đa **500 ký tự** để tránh prompt injection dài hoặc đốt token context.
  - Thiết lập **Hard Quota / Budget Alert** trực tiếp trên Google AI Studio / Google Cloud Console để chặn cứng chi phí phát sinh ở tầng hạ tầng.

#### 💻 Code Mẫu Tham Khảo Cho Backend (`FastAPI`)

```python
import time
from collections import defaultdict
from fastapi import FastAPI, HTTPException, Request, UploadFile, File

app = FastAPI()

# In-memory rate limiter đơn giản theo IP (không cần Redis cho HF Space)
CHAT_HISTORY: dict[str, list[float]] = defaultdict(list)
MAX_CHAT_PER_MINUTE = 5
MAX_FILE_SIZE_BYTES = 1 * 1024 * 1024  # 1 MB

def check_rate_limit(client_ip: str):
    now = time.time()
    # Giữ lại các timestamp trong vòng 60 giây gần nhất
    CHAT_HISTORY[client_ip] = [t for t in CHAT_HISTORY[client_ip] if now - t < 60]
    if len(CHAT_HISTORY[client_ip]) >= MAX_CHAT_PER_MINUTE:
        raise HTTPException(
            status_code=429,
            detail="Demo rate limit exceeded (max 5 requests/minute). Please wait a moment."
        )
    CHAT_HISTORY[client_ip].append(now)

@app.post("/api/upload")
async def upload_policy_document(file: UploadFile = File(...)):
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Demo limit: File size must not exceed 1 MB."
        )
    if not file.filename.endswith((".md", ".txt", ".pdf")):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Allowed: .md, .txt, .pdf"
        )
    # Tiếp tục kiểm tra số trang nếu là PDF trước khi chạy embedding...
    return {"status": "uploaded", "filename": file.filename}
```

---

### Giai Đoạn 3: Phô Diễn Chiều Sâu Kỹ Thuật & Benchmark (P1 — Làm trong 1–2 ngày)
*Mục tiêu: Giúp Hiring Manager nhìn thấy "phần chìm của tảng băng trôi" (Hybrid Search, Reranking, Citation Verification, Pytest).*

- [ ] **3.1. Bổ sung Tab / Modal `"Architecture & Eval"` ngay trên UI:**
  - Thêm một nút nhỏ trên thanh điều hướng mở ra bảng tóm tắt kiến trúc hệ thống (Sơ đồ luồng dữ liệu: *Query Rewriting → Pre-retrieval RBAC/Temporal Filter → SQLite FTS5 + Dense Vector → RRF → Cross-Encoder → `cite.py` Verification*).
- [ ] **3.2. Chạy và công bố bảng số liệu đánh giá định lượng (Evaluation Metrics):**
  - Viết script benchmark chạy qua bộ câu hỏi chuẩn (`golden_qa.json`) và cập nhật kết quả thực tế vào `README.md`:
    - **RBAC Security Pass Rate:** `100%` (`0%` rò rỉ dữ liệu chéo giữa các role trong bộ test `pytest`).
    - **Retrieval Recall@5:** So sánh trực tiếp giữa *Dense-only* vs. *Hybrid (FTS5 + Dense + RRF) + Cross-Encoder*.
    - **Citation Grounding Precision:** Tỷ lệ mệnh đề được `cite.py` xác thực khớp hoàn toàn với nguồn trích dẫn.
    - **P95 Latency:** Thời gian phản hồi trung bình của từng bước (Retrieval vs. Reranking vs. LLM Generation).
- [ ] **3.3. Tối ưu kịch bản dẫn dắt người chấm (Guided Challenge Presets):**
  - Gắn nhãn rõ ràng cho các nút **RAG Challenge Presets** để người dùng biết nút nào đang test tính năng gì:
    - `[Test RBAC 403]` — Hỏi về chính sách lương nội bộ khi đang ở quyền `Public`.
    - `[Test Temporal as_of]` — So sánh chính sách làm việc từ xa năm 2024 vs. 2026.
    - `[Test Citation Audit]` — Câu hỏi tổng hợp nhiều điều khoản để xem `cite.py` gắn thẻ trích dẫn từng câu.

---

### Giai Đoạn 4: Đóng Gói Hồ Sơ Tuyển Dụng & GitHub/HF README (P1 — Làm trong 2 giờ)
*Mục tiêu: Tối ưu hóa tỷ lệ chuyển đổi từ người xem CV sang lời mời phỏng vấn.*

- [ ] **4.1. Cập nhật `README.md` chuẩn Engineering:**
  - Trình bày theo cấu trúc: *Problem Statement → Key Engineering Highlights → System Architecture Diagram → Evaluation Benchmarks → Quick Demo Guide*.
  - Nhấn mạnh tư duy **Architectural Trade-offs** (ví dụ: chọn *SQLite FTS5 + RRF* thay vì Elasticsearch để tối ưu chi phí hạ tầng nhưng vẫn giữ độ chính xác cao cho mã chính sách).
- [ ] **4.2. Chuẩn hóa 3–4 gạch đầu dòng (Bullet Points) đưa vào CV:**
  - Tập trung vào động từ hành động mạnh, công nghệ lõi và kết quả đo lường được (`Python 3.12`, `FastAPI`, `SQLite FTS5`, `RRF`, `Cross-Encoder`, `RBAC`, `pytest`).

---

## ✅ Checklist Nghiệm Thu Trước Khi Gửi Link Cho Nhà Tuyển Dụng

- [ ] Mở link Hugging Face Space ở trình duyệt ẩn danh (Incognito): **Không còn** thông báo đỏ/vàng *"Your session expired"*.
- [ ] Thử bấm vào role `Public` và hỏi thông tin mật của `Staff`: Hệ thống từ chối lịch sự và log ghi nhận đúng cơ chế chặn ở tầng retrieval.
- [ ] Thử bấm vào role `Admin` và upload thử 1 file `> 2MB`: Hệ thống chặn ngay lập tức với thông báo lỗi `413` rõ ràng, không làm treo app.
- [ ] Thử bấm nút Xóa trên tài liệu gốc: Tài liệu gốc được bảo vệ an toàn.
- [ ] Trang `README.md` trên GitHub và tab thông tin trên Hugging Face Space hiển thị đầy đủ sơ đồ kiến trúc, bảng benchmark và hướng dẫn test 30 giây.
