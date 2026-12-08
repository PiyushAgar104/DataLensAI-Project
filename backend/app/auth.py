from __future__ import annotations

from typing import Any

import httpx
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import settings

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Authentication required.")
    if not settings.supabase_url or not settings.supabase_publishable_key:
        raise HTTPException(status_code=503, detail="Supabase authentication is not configured.")

    token = credentials.credentials
    try:
        response = httpx.get(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
            headers={
                "apikey": settings.supabase_publishable_key,
                "Authorization": f"Bearer {token}",
            },
            timeout=15,
        )
    except httpx.RequestError as exc:
        raise HTTPException(status_code=503, detail="Supabase authentication is unavailable.") from exc

    if response.status_code in {401, 403}:
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token.")
    if response.status_code >= 400:
        raise HTTPException(status_code=503, detail="Supabase authentication is unavailable.")

    user = response.json()
    if not user.get("id"):
        raise HTTPException(status_code=401, detail="Supabase returned an invalid user.")
    metadata = user.get("user_metadata") or {}
    return {
        "id": user["id"],
        "email": user.get("email"),
        "full_name": metadata.get("full_name") or metadata.get("name") or user.get("email"),
        "auth_provider": (user.get("app_metadata") or {}).get("provider", "email"),
        "created_at": user.get("created_at"),
        "access_token": token,
    }
