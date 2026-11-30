"""Documents API: list, read chunks, and admin upload/delete with index sync."""

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile

from policy_assistant.search import Retriever

from . import documents_service as svc
from .auth import User, get_current_user, require_role

router = APIRouter(tags=["documents"])


@router.get("")
def list_documents(request: Request, user: User = Depends(get_current_user)):
    return svc.list_documents(request.app.state.store, request.app.state.uploads_dir, user)


@router.get("/{doc_id}/chunks")
def chunks(doc_id: str, request: Request, user: User = Depends(get_current_user)):
    try:
        return svc.document_chunks(request.app.state.store, doc_id, user)
    except svc.DocumentNotFound:
        raise HTTPException(404, "Document not found")
    except svc.DocumentForbidden:
        raise HTTPException(403, "Forbidden for your role")


@router.post("/upload", status_code=201)
async def upload(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(...),
    doc_type: str = Form(...),
    access: str = Form(...),
    language: str = Form(...),
    effective_from: str = Form(...),
    effective_to: str = Form(""),
    version: str = Form("1"),
    owner: str = Form(...),
    doc_id: str = Form(""),
    user: User = Depends(require_role("admin")),
):
    raw = await file.read()
    meta = {
        "title": title, "doc_type": doc_type, "access": access, "language": language,
        "effective_from": effective_from, "effective_to": effective_to, "version": version,
        "owner": owner, "doc_id": doc_id,
    }
    async with request.app.state.index_lock:
        try:
            result = svc.upload_document(
                request.app.state.store, request.app.state.embedder, request.app.state.uploads_dir,
                file.filename or "", raw, meta,
            )
        except svc.DocumentInvalid as e:
            raise HTTPException(422, str(e))
        except svc.DocumentConflict as e:
            raise HTTPException(409, str(e))
        request.app.state.retriever = Retriever(
            request.app.state.store, request.app.state.embedder, request.app.state.reranker
        )
        return result


@router.delete("/{doc_id}")
async def delete(doc_id: str, request: Request, user: User = Depends(require_role("admin"))):
    async with request.app.state.index_lock:
        try:
            result = svc.delete_document(request.app.state.store, request.app.state.uploads_dir, doc_id)
        except svc.DocumentNotFound:
            raise HTTPException(404, "Document not found")
        except svc.DocumentForbidden as e:
            raise HTTPException(403, str(e))
        request.app.state.retriever = Retriever(
            request.app.state.store, request.app.state.embedder, request.app.state.reranker
        )
        return result
