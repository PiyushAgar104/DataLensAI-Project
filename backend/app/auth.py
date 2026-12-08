from __future__ import annotations

import secrets
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import Cookie, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from app import auth_database
from app.config import settings

bearer_scheme = HTTPBearer(auto_error=False)


def _session_cookie_kwargs(remember: bool = True) -> dict[str, Any]:
    options = {
        "httponly": True,
        "secure": settings.production_cookie_secure,
        "samesite": "none" if settings.production_cookie_secure else "lax",
        "path": "/",
    }
    if remember:
        options["max_age"] = settings.session_ttl_seconds
    return options


def set_session_cookie(response: Any, token: str, remember: bool = True) -> None:
    response.set_cookie(settings.session_cookie_name, token, **_session_cookie_kwargs(remember))


def clear_session_cookie(response: Any) -> None:
    response.delete_cookie(settings.session_cookie_name, path="/")


def get_current_user(
    request: Request,
    session_cookie: str | None = Cookie(default=None, alias=settings.session_cookie_name),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    token = session_cookie
    if not token and credentials and credentials.scheme.lower() == "bearer":
        token = credentials.credentials
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.", headers={"WWW-Authenticate": "Bearer"})
    try:
        user = auth_database.get_user_by_session(token)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail="Authentication database is not configured.") from exc
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session is invalid or expired.", headers={"WWW-Authenticate": "Bearer"})
    return user


def google_start() -> RedirectResponse:
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(status_code=503, detail="Google OAuth is not configured.")
    state = secrets.token_urlsafe(32)
    query = urlencode({
        "client_id": settings.google_client_id,
        "redirect_uri": f"{settings.backend_public_url.rstrip('/')}/api/auth/google/callback",
        "response_type": "code",
        "scope": settings.google_oauth_scopes,
        "state": state,
        "access_type": "offline",
        "prompt": "select_account",
    })
    response = RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{query}", status_code=302)
    response.set_cookie("datalensai_oauth_state", state, httponly=True, secure=settings.production_cookie_secure, samesite="lax", max_age=600, path="/")
    return response


async def google_callback(code: str | None, state: str | None, state_cookie: str | None, oauth_error: str | None = None) -> RedirectResponse:
    if oauth_error:
        raise HTTPException(status_code=400, detail=f"Google authorization was not completed: {oauth_error}.")
    if not code or not state or not state_cookie or not secrets.compare_digest(state, state_cookie):
        raise HTTPException(status_code=400, detail="Invalid OAuth state.")
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(status_code=503, detail="Google OAuth is not configured.")
    async with httpx.AsyncClient(timeout=15) as client:
        token_response = await client.post("https://oauth2.googleapis.com/token", data={
            "code": code,
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "redirect_uri": f"{settings.backend_public_url.rstrip('/')}/api/auth/google/callback",
            "grant_type": "authorization_code",
        })
    if token_response.status_code != 200:
        raise HTTPException(status_code=401, detail="Google authorization failed.")
    payload = token_response.json()
    try:
        claims = id_token.verify_oauth2_token(payload["id_token"], google_requests.Request(), settings.google_client_id)
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Google identity verification failed.") from exc
    email = claims.get("email")
    google_id = claims.get("sub")
    if not email or not google_id:
        raise HTTPException(status_code=401, detail="Google did not return a usable identity.")
    try:
        user = auth_database.find_or_create_google_user(google_id, email, claims.get("name", ""), bool(claims.get("email_verified")))
        session = auth_database.create_session(user["id"])
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    response = RedirectResponse(settings.frontend_public_url, status_code=303)
    set_session_cookie(response, session)
    response.delete_cookie("datalensai_oauth_state", path="/")
    return response
