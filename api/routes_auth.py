"""POST /api/auth/login, GET /api/auth/me."""

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from .auth import User, authenticate, get_current_user, issue_token

router = APIRouter(tags=["auth"])


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/login")
def login(body: LoginRequest, request: Request):
    user = authenticate(body.email, body.password)
    if user is None:
        raise HTTPException(401, "Invalid email or password")
    return {"access_token": issue_token(user, request.app.state.jwt_secret), "token_type": "bearer",
            "user": {"email": user.email, "role": user.role, "display_name": user.display_name}}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"email": user.email, "role": user.role, "display_name": user.display_name,
            "permissions": list(user.permissions)}
