"""GET /api/documents, GET /api/documents/{doc_id}/chunks (staff/admin; public sees public documents only)."""

from fastapi import APIRouter, Depends, HTTPException, Request

from . import documents_service as svc
from .auth import User, get_current_user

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
