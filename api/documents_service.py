"""Document catalogue over the index: listing, chunk reading, RBAC and the built-in/uploaded split.

Ticket 05 extends this with upload/delete. The uploads dir is a first-class concept: a document is an
upload when its `source` (the path stored in the index, relative to the parent of its folder) lives under
the uploads dir's name; everything else is built-in. `is_builtin` is therefore derived from the source only.
"""

from datetime import date
import html
import io
from pathlib import Path
import re
import time

from policy_assistant.documents import slug

from .auth import User, audience_for

ALLOWED_SUFFIXES = (".md", ".html", ".pdf")
ALLOWED_ACCESS = ("public", "staff")
MAX_UPLOAD_BYTES = 1 * 1024 * 1024  # 1 MB demo limit
MAX_PDF_PAGES = 5
UPLOAD_TTL_S = 3600  # 60 minutes
META_KEYS = ("doc_id", "title", "version", "effective_from", "effective_to", "owner", "access", "language", "doc_type")
BINARY_MAGIC_PREFIXES = (b"%PDF-", b"\x89PNG\r\n\x1a\n", b"PK\x03\x04", b"\xff\xd8\xff", b"GIF87a", b"GIF89a")


class DocumentNotFound(Exception):
    pass


class DocumentForbidden(Exception):
    pass


class DocumentInvalid(Exception):
    pass


class DocumentBadRequest(Exception):
    pass


class DocumentTooLarge(Exception):
    pass


class DocumentConflict(Exception):
    pass


def uploads_source_prefix(uploads_dir: Path) -> str:
    """Source prefix of uploaded files, e.g. 'uploads/' (sources are relative to their folder's parent)."""
    return f"{Path(uploads_dir).name}/"


def is_builtin(source: str, uploads_dir: Path) -> bool:
    return not source.startswith(uploads_source_prefix(uploads_dir))


def _visible(access: str, user: User) -> bool:
    return audience_for(user) == "staff" or access == "public"


def list_documents(store, uploads_dir: Path, user: User) -> list[dict]:
    counts = dict(store.conn.execute("SELECT doc_id || '@' || version, COUNT(*) FROM chunks GROUP BY 1"))
    out = []
    for d in store.documents():
        if not _visible(d["access"], user):
            continue
        builtin = is_builtin(d["file"], uploads_dir)
        out.append({
            "doc_id": d["doc_id"], "version": d["version"], "title": d["title"], "source": d["file"],
            "format": d["format"], "effective_from": d["effective_from"], "effective_to": d["effective_to"] or "",
            "owner": d["owner"], "access": d["access"], "language": d["language"], "doc_type": d["doc_type"],
            "chunk_count": counts.get(f"{d['doc_id']}@{d['version']}", 0),
            "is_builtin": builtin, "is_system_doc": builtin,
        })
    return out


def document_chunks(store, doc_id: str, user: User) -> list[dict]:
    """The chunks of every version of doc_id, in reading order. Raises DocumentNotFound / DocumentForbidden."""
    chunks = [c for c in store.chunks() if c.doc_id == doc_id]
    if not chunks:
        raise DocumentNotFound(doc_id)
    if not all(_visible(c.access, user) for c in chunks):
        raise DocumentForbidden(doc_id)
    return [{"chunk_id": c.chunk_id, "doc_id": c.doc_id, "version": c.version, "position": c.position,
             "text": c.text, "sections": list(c.sections), "pages": list(c.pages), "access": c.access}
            for c in chunks]


def delete_document(store, uploads_dir: Path, doc_id: str) -> dict:
    """Delete an uploaded document from the index and uploads_dir. Built-in -> DocumentForbidden; missing -> DocumentNotFound."""
    docs = [d for d in store.documents() if d["doc_id"] == doc_id]
    if not docs:
        raise DocumentNotFound(doc_id)
    if any(is_builtin(d["file"], uploads_dir) for d in docs):
        raise DocumentForbidden(
            "Built-in demo policies are protected; you can delete documents uploaded during your demo session"
        )
    chunk_ids = [r[0] for r in store.conn.execute("SELECT chunk_id FROM chunks WHERE doc_id = ?", (doc_id,))]
    with store.conn:
        if chunk_ids:
            store.keywords.remove(chunk_ids)
            store.conn.executemany("DELETE FROM vectors WHERE chunk_id = ?", [(cid,) for cid in chunk_ids])
        store.conn.execute("DELETE FROM chunks WHERE doc_id = ?", (doc_id,))
        store.conn.execute("DELETE FROM documents WHERE doc_id = ?", (doc_id,))
    store._matrix = None
    prefix = uploads_source_prefix(uploads_dir)
    for d in docs:
        if d["file"].startswith(prefix):
            p = uploads_dir / d["file"][len(prefix):]
            if p.exists():
                p.unlink()
    return {"deleted": doc_id, "chunks_removed": len(chunk_ids)}


def _clean_field(name: str, value: str, *, required: bool = True) -> str:
    cleaned = value.strip()
    if required and not cleaned:
        raise DocumentInvalid(f"{name} is required")
    if "\n" in cleaned or "\r" in cleaned:
        raise DocumentInvalid(f"{name} must be a single line")
    return cleaned


def _parse_iso_date(name: str, value: str) -> date:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise DocumentInvalid(f"{name} must be an ISO date (YYYY-MM-DD)")
    try:
        return date.fromisoformat(value)
    except ValueError as e:
        raise DocumentInvalid(f"{name} is not a valid date") from e


def normalize_metadata(*, title: str, doc_type: str, access: str, language: str,
                       effective_from: str, effective_to: str = "", version: str = "1",
                       owner: str = "", doc_id: str = "") -> dict[str, str]:
    title = _clean_field("title", title)
    doc_type = _clean_field("doc_type", doc_type)
    access = _clean_field("access", access).lower()
    if access not in ALLOWED_ACCESS:
        raise DocumentInvalid(f"access must be one of {', '.join(ALLOWED_ACCESS)}")
    language = _clean_field("language", language).lower()
    effective_from = _clean_field("effective_from", effective_from)
    start = _parse_iso_date("effective_from", effective_from)
    effective_to = _clean_field("effective_to", effective_to, required=False)
    if effective_to:
        end = _parse_iso_date("effective_to", effective_to)
        if end < start:
            raise DocumentInvalid("effective_to must be on or after effective_from")
    version = _clean_field("version", version)
    if not re.fullmatch(r"[A-Za-z0-9._-]+", version):
        raise DocumentInvalid("version may only contain letters, digits, '.', '_' and '-'")
    owner = _clean_field("owner", owner)
    raw_id = _clean_field("doc_id", doc_id, required=False)
    resolved_id = raw_id.lower() if raw_id else slug(title)
    if not resolved_id or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", resolved_id):
        raise DocumentInvalid("doc_id must be a non-empty lowercase slug")
    return {
        "doc_id": resolved_id,
        "title": title,
        "version": version,
        "effective_from": effective_from,
        "effective_to": effective_to,
        "owner": owner,
        "access": access,
        "language": language,
        "doc_type": doc_type,
    }


def _prepare_markdown(raw: bytes, meta: dict[str, str]) -> bytes:
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        raise DocumentInvalid("Markdown file must be valid UTF-8") from e
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if text.startswith("---\n"):
        parts = text.split("---\n", 2)
        if len(parts) == 3:
            text = parts[2]
    body = text.strip()
    if not body:
        raise DocumentInvalid("Markdown file has no content")
    lines = ["---"]
    for k in META_KEYS:
        v = meta[k]
        lines.append(f'{k}: "{v}"' if v == "" or ":" in v else f"{k}: {v}")
    lines.append("---")
    return ("\n".join(lines) + "\n\n" + body + "\n").encode("utf-8")


def _prepare_html(raw: bytes, meta: dict[str, str]) -> bytes:
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        raise DocumentInvalid("HTML file must be valid UTF-8") from e
    if not text.strip():
        raise DocumentInvalid("HTML file has no content")
    keys_pat = "|".join(META_KEYS)
    text = re.sub(
        rf"<meta\b[^>]*\bname\s*=\s*(['\"])(?:{keys_pat})\1[^>]*>",
        "",
        text,
        flags=re.IGNORECASE,
    )
    meta_tags = "\n".join(
        f'  <meta name="{k}" content="{html.escape(meta[k], quote=True)}">'
        for k in META_KEYS
    )
    if re.search(r"</head>", text, flags=re.IGNORECASE):
        text = re.sub(r"</head>", f"{meta_tags}\n</head>", text, count=1, flags=re.IGNORECASE)
    elif re.search(r"<html\b[^>]*>", text, flags=re.IGNORECASE):
        text = re.sub(
            r"(<html\b[^>]*>)",
            rf"\1\n<head>\n{meta_tags}\n</head>",
            text,
            count=1,
            flags=re.IGNORECASE,
        )
    else:
        text = f"<!doctype html>\n<html>\n<head>\n{meta_tags}\n</head>\n<body>\n{text}\n</body>\n</html>\n"
    if not re.search(r"<article\b", text, flags=re.IGNORECASE):
        if re.search(r"<body\b[^>]*>.*?</body>", text, flags=re.IGNORECASE | re.DOTALL):
            text = re.sub(
                r"(<body\b[^>]*>)(.*?)(</body>)",
                r"\1\n<article>\2</article>\n\3",
                text,
                count=1,
                flags=re.IGNORECASE | re.DOTALL,
            )
        else:
            text = f"<article>\n{text}\n</article>\n"
    return text.encode("utf-8")


def _prepare_pdf(raw: bytes, meta: dict[str, str]) -> bytes:
    from pypdf import PdfReader, PdfWriter

    try:
        reader = PdfReader(io.BytesIO(raw))
        if not reader.pages:
            raise DocumentInvalid("PDF file has no pages")
        if len(reader.pages) > MAX_PDF_PAGES:
            raise DocumentBadRequest(f"Demo limit: PDF must not exceed {MAX_PDF_PAGES} pages (got {len(reader.pages)}).")
        writer = PdfWriter()
        writer.append(reader)
        keywords = "; ".join(f"{k}={meta[k].replace(';', ',')}" for k in META_KEYS)
        writer.add_metadata({"/Keywords": keywords})
        buf = io.BytesIO()
        writer.write(buf)
        return buf.getvalue()
    except (DocumentInvalid, DocumentBadRequest):
        raise
    except Exception as e:
        raise DocumentInvalid(f"Invalid or unreadable PDF file: {e}") from e


def _validate_content_signature(suffix: str, raw: bytes, content_type: str = "") -> None:
    """Validate actual file content/magic bytes (not just filename extension)."""
    mime = (content_type or "").split(";", 1)[0].strip().lower()
    if suffix == ".pdf":
        if not raw.lstrip().startswith(b"%PDF-"):
            raise DocumentBadRequest("File content is not a valid PDF document")
        if mime and mime not in ("application/pdf", "application/octet-stream"):
            raise DocumentBadRequest(f"Unexpected MIME type {mime!r} for PDF file")
    elif suffix in (".md", ".html"):
        if b"\x00" in raw or any(raw.startswith(sig) for sig in BINARY_MAGIC_PREFIXES):
            raise DocumentBadRequest(f"Binary file content is not allowed for {suffix} uploads")
        if mime and mime not in ("text/markdown", "text/plain", "text/html", "application/octet-stream"):
            raise DocumentBadRequest(f"Unexpected MIME type {mime!r} for {suffix} file")


def _prepare_upload_bytes(suffix: str, raw: bytes, meta: dict[str, str]) -> bytes:
    if suffix == ".md":
        return _prepare_markdown(raw, meta)
    if suffix == ".html":
        return _prepare_html(raw, meta)
    if suffix == ".pdf":
        return _prepare_pdf(raw, meta)
    raise DocumentInvalid(f"Unsupported file type: {suffix}")


def _document_record(store, uploads_dir: Path, doc_id: str, version: str, chunk_count: int) -> dict:
    for d in store.documents():
        if d["doc_id"] == doc_id and d["version"] == version:
            builtin = is_builtin(d["file"], uploads_dir)
            return {
                "doc_id": d["doc_id"], "version": d["version"], "title": d["title"], "source": d["file"],
                "format": d["format"], "effective_from": d["effective_from"], "effective_to": d["effective_to"] or "",
                "owner": d["owner"], "access": d["access"], "language": d["language"], "doc_type": d["doc_type"],
                "chunk_count": chunk_count, "is_builtin": builtin, "is_system_doc": builtin,
            }
    raise RuntimeError(f"Indexed document {doc_id}@{version} not found after insert")


def upload_document(store, embedder, uploads_dir: Path, filename: str, raw: bytes, meta: dict[str, str],
                    content_type: str = "") -> dict:
    """Validate, normalize metadata into the uploaded file, save to uploads_dir, and index into store."""
    suffix = Path(filename or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise DocumentInvalid(f"Unsupported file extension {suffix!r}: allowed {', '.join(ALLOWED_SUFFIXES)}")
    if not raw:
        raise DocumentInvalid("Uploaded file is empty")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise DocumentTooLarge("Demo limit: File size must not exceed 1 MB.")
    _validate_content_signature(suffix, raw, content_type)

    norm = normalize_metadata(**meta)
    existing = store.documents()
    if any(d["doc_id"] == norm["doc_id"] and is_builtin(d["file"], uploads_dir) for d in existing):
        raise DocumentConflict(f"doc_id {norm['doc_id']!r} conflicts with a built-in document")
    if any(d["doc_id"] == norm["doc_id"] and d["version"] == norm["version"] for d in existing):
        raise DocumentConflict(f"Document {norm['doc_id']}@{norm['version']} already exists")

    prepared = _prepare_upload_bytes(suffix, raw, norm)
    uploads_dir.mkdir(parents=True, exist_ok=True)
    target = uploads_dir / f"{norm['doc_id']}.v{norm['version']}{suffix}"
    source = f"{uploads_source_prefix(uploads_dir)}{target.name}"
    target.write_bytes(prepared)
    try:
        with store.conn:
            chunk_count = store.add_document(target, source, "structure", embedder)
            if chunk_count == 0:
                raise DocumentInvalid("Uploaded file produced no indexable text chunks")
    except Exception as e:
        if target.exists():
            target.unlink()
        store._matrix = None
        if isinstance(e, (DocumentInvalid, DocumentBadRequest, DocumentTooLarge, DocumentConflict)):
            raise
        raise DocumentInvalid(f"Failed to parse or index file: {e}") from e

    doc = _document_record(store, uploads_dir, norm["doc_id"], norm["version"], chunk_count)
    return {"document": doc, "chunk_count": chunk_count}


def cleanup_expired_uploads(store, uploads_dir: Path, max_age_s: float = UPLOAD_TTL_S,
                            now: float | None = None) -> list[str]:
    """Remove demo-uploaded documents older than max_age_s from both uploads_dir and store."""
    if not uploads_dir.exists():
        return []
    now_ts = time.time() if now is None else now
    prefix = uploads_source_prefix(uploads_dir)
    expired_doc_ids: list[str] = []
    seen: set[str] = set()
    for d in store.documents():
        if is_builtin(d["file"], uploads_dir) or d["doc_id"] in seen:
            continue
        if not d["file"].startswith(prefix):
            continue
        p = uploads_dir / d["file"][len(prefix):]
        if not p.exists() or (now_ts - p.stat().st_mtime) >= max_age_s:
            expired_doc_ids.append(d["doc_id"])
            seen.add(d["doc_id"])
    removed: list[str] = []
    for doc_id in expired_doc_ids:
        try:
            delete_document(store, uploads_dir, doc_id)
            removed.append(doc_id)
        except (DocumentNotFound, DocumentForbidden):
            continue
    return removed


def sync_uploads(store, uploads_dir: Path, embedder) -> int:
    """Index any valid files already present in uploads_dir that are missing from store."""
    if not uploads_dir.exists():
        return 0
    prefix = uploads_source_prefix(uploads_dir)
    indexed_sources = {d["file"] for d in store.documents()}
    added = 0
    for path in sorted(p for p in uploads_dir.iterdir() if p.is_file() and p.suffix.lower() in ALLOWED_SUFFIXES):
        source = f"{prefix}{path.name}"
        if source in indexed_sources:
            continue
        with store.conn:
            store.add_document(path, source, "structure", embedder)
        indexed_sources.add(source)
        added += 1
    return added
