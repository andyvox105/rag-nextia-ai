"""Demo accounts, HS256 JWT issue/verify, and the FastAPI guards get_current_user / require_role."""

import hmac
import os
import time
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

ALGORITHM = "HS256"
TOKEN_TTL_S = 8 * 3600
DEV_SECRET = "dev-only-insecure-secret-change-me"  # used only when JWT_SECRET is unset


@dataclass(frozen=True)
class User:
    email: str
    role: str
    display_name: str
    permissions: tuple[str, ...]


@dataclass(frozen=True)
class Account:
    user: User
    password: str


PERMISSIONS = {
    "public": ("ask", "view_public_presets"),
    "staff": ("ask", "view_all_presets", "read_documents"),
    "admin": ("ask", "view_all_presets", "read_documents", "upload_documents", "delete_documents"),
}
DISPLAY = {"public": "Public Visitor", "staff": "Staff Member", "admin": "Administrator"}
DEMO_ACCOUNTS = {
    f"{role}@demo.local": Account(User(f"{role}@demo.local", role, DISPLAY[role], PERMISSIONS[role]), f"{role}-demo")
    for role in ("public", "staff", "admin")
}


def default_secret() -> str:
    return os.environ.get("JWT_SECRET") or DEV_SECRET


def authenticate(email: str, password: str) -> User | None:
    account = DEMO_ACCOUNTS.get(email)
    if account is None or not hmac.compare_digest(account.password.encode(), password.encode()):
        return None
    return account.user


def issue_token(user: User, secret: str, ttl_s: int = TOKEN_TTL_S) -> str:
    now = int(time.time())
    return jwt.encode({"sub": user.email, "role": user.role, "iat": now, "exp": now + ttl_s}, secret, ALGORITHM)


class AuthError(Exception):
    def __init__(self, detail: str, code: str):
        super().__init__(detail)
        self.detail = detail
        self.code = code


def verify_token_or_raise(token: str, secret: str) -> User:
    """Decode and validate a JWT, raising AuthError with a specific code on failure."""
    try:
        claims = jwt.decode(token, secret, algorithms=[ALGORITHM], options={"require": ["exp", "sub", "role"]})
    except jwt.ExpiredSignatureError as e:
        raise AuthError("Your session has expired", "TOKEN_EXPIRED") from e
    except jwt.PyJWTError as e:
        raise AuthError("Invalid authentication token", "INVALID_TOKEN") from e
    account = DEMO_ACCOUNTS.get(claims["sub"])
    if account is None or account.user.role != claims["role"]:
        raise AuthError("Invalid authentication token", "INVALID_TOKEN")
    return account.user


def verify_token(token: str, secret: str) -> User | None:
    """The user a valid token names, or None (tampered, expired, malformed, unknown account, role mismatch)."""
    try:
        return verify_token_or_raise(token, secret)
    except AuthError:
        return None


_bearer = HTTPBearer(auto_error=False)


def get_current_user(request: Request, creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> User:
    if not creds or not creds.credentials:
        raise AuthError("Not authenticated", "MISSING_TOKEN")
    return verify_token_or_raise(creds.credentials, request.app.state.jwt_secret)


def require_role(*roles: str):
    """Dependency: the current user, only if their (verified) role is one of roles, else 403."""
    def guard(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "Forbidden for your role")
        return user
    return guard


def audience_for(user: User) -> str:
    """Role -> retrieval audience; derived only from the verified role."""
    return "public" if user.role == "public" else "staff"
