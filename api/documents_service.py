"""Document catalogue over the index: listing, chunk reading, RBAC and the built-in/uploaded split.

Ticket 05 extends this with upload/delete. The uploads dir is a first-class concept: a document is an
upload when its `source` (the path stored in the index, relative to the parent of its folder) lives under
the uploads dir's name; everything else is built-in. `is_builtin` is therefore derived from the source only.
"""

from pathlib import Path

from .auth import User, audience_for


class DocumentNotFound(Exception):
    pass


class DocumentForbidden(Exception):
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
    return [{"doc_id": d["doc_id"], "version": d["version"], "title": d["title"], "source": d["file"],
             "format": d["format"], "effective_from": d["effective_from"], "effective_to": d["effective_to"] or "",
             "owner": d["owner"], "access": d["access"], "language": d["language"], "doc_type": d["doc_type"],
             "chunk_count": counts.get(f"{d['doc_id']}@{d['version']}", 0),
             "is_builtin": is_builtin(d["file"], uploads_dir)}
            for d in store.documents() if _visible(d["access"], user)]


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
