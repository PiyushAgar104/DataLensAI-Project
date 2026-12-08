from __future__ import annotations

from typing import Any
from urllib.parse import quote

import httpx

from app.config import settings

STORAGE_BUCKET = "datasets"

def _request(
    path: str,
    access_token: str,
    method: str = "GET",
    *,
    json: Any = None,
    content: bytes | None = None,
    headers: dict[str, str] | None = None,
    raw_response: bool = False,
) -> Any:
    if not settings.supabase_url or not settings.supabase_publishable_key:
        raise RuntimeError("Supabase database and storage are not configured.")
    request_headers = {
        "apikey": settings.supabase_publishable_key,
        "Authorization": f"Bearer {access_token}",
        **(headers or {}),
    }
    try:
        response = httpx.request(
            method,
            f"{settings.supabase_url.rstrip('/')}{path}",
            headers=request_headers,
            json=json,
            content=content,
            timeout=30,
        )
    except httpx.RequestError as exc:
        raise RuntimeError("Supabase database or storage is unavailable.") from exc
    if response.status_code in {401, 403}:
        raise PermissionError("Supabase denied access to this resource.")
    if response.status_code >= 400:
        raise RuntimeError(f"Supabase request failed with status {response.status_code}.")
    if not response.content:
        return None
    if raw_response:
        return response.content
    try:
        return response.json()
    except ValueError:
        return response.content


def get_account_summary(user: dict[str, Any]) -> dict[str, Any]:
    user_id = user["id"]
    token = user["access_token"]
    _request(
        "/rest/v1/user_profiles?on_conflict=id",
        token,
        "POST",
        json={
            "id": user_id,
            "email": user.get("email"),
            "full_name": user.get("full_name"),
        },
        headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
    )
    profiles = _request(
        f"/rest/v1/user_profiles?select=id,email,full_name,created_at&id=eq.{quote(user_id, safe='')}",
        token,
    )
    if not profiles:
        raise RuntimeError("Supabase profile could not be loaded.")
    profile = profiles[0]
    profile["auth_provider"] = user.get("auth_provider", "email")
    profile["dataset_count"] = len(_request(
        f"/rest/v1/datasets?select=id&user_id=eq.{quote(user_id, safe='')}",
        token,
    ))
    return profile


def upload_storage_file(access_token: str, storage_path: str, content: bytes, content_type: str) -> None:
    bucket = quote(STORAGE_BUCKET, safe="")
    path = quote(storage_path, safe="/")
    _request(
        f"/storage/v1/object/{bucket}/{path}",
        access_token,
        "POST",
        content=content,
        headers={"Content-Type": content_type, "x-upsert": "false"},
    )


def download_storage_file(access_token: str, storage_path: str) -> bytes:
    bucket = quote(STORAGE_BUCKET, safe="")
    path = quote(storage_path, safe="/")
    result = _request(f"/storage/v1/object/{bucket}/{path}", access_token, raw_response=True)
    if not isinstance(result, bytes):
        raise RuntimeError("Supabase Storage returned an invalid file response.")
    return result


def delete_storage_files(access_token: str, storage_paths: list[str]) -> None:
    if not storage_paths:
        return
    bucket = quote(STORAGE_BUCKET, safe="")
    _request(
        f"/storage/v1/object/{bucket}",
        access_token,
        "DELETE",
        json={"prefixes": storage_paths},
    )


def save_dataset(
    dataset_id: str,
    user_id: str,
    name: str,
    files: list[dict[str, Any]],
    access_token: str,
) -> None:
    _request(
        "/rest/v1/datasets",
        access_token,
        "POST",
        json={"id": dataset_id, "user_id": user_id, "name": name},
        headers={"Prefer": "return=minimal"},
    )
    if files:
        _request(
            "/rest/v1/dataset_files",
            access_token,
            "POST",
            json=[
                {
                    "dataset_id": dataset_id,
                    "user_id": user_id,
                    "storage_path": item["storage_path"],
                    "original_name": item["original_name"],
                    "content_type": item["content_type"],
                    "file_size": item["file_size"],
                }
                for item in files
            ],
            headers={"Prefer": "return=minimal"},
        )


def list_user_datasets(user_id: str, access_token: str) -> list[dict[str, Any]]:
    rows = _request(
        "/rest/v1/datasets?select=id,name,created_at,dataset_files(original_name)"
        f"&user_id=eq.{quote(user_id, safe='')}&order=created_at.desc",
        access_token,
    )
    return [
        {
            "dataset_id": row["id"],
            "name": row["name"],
            "created_at": row["created_at"],
            "files": [item["original_name"] for item in row.get("dataset_files", [])],
        }
        for row in rows
    ]


def get_dataset_info(dataset_id: str, user_id: str, access_token: str) -> dict[str, Any] | None:
    rows = _request(
        "/rest/v1/datasets?select=id,name,created_at"
        f"&id=eq.{quote(dataset_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
        access_token,
    )
    return rows[0] if rows else None


def get_dataset_files(dataset_id: str, user_id: str, access_token: str) -> list[dict[str, Any]]:
    return _request(
        "/rest/v1/dataset_files?select=storage_path,original_name,content_type"
        f"&dataset_id=eq.{quote(dataset_id, safe='')}&user_id=eq.{quote(user_id, safe='')}"
        "&order=created_at.asc",
        access_token,
    )


def delete_dataset(dataset_id: str, user_id: str, access_token: str) -> None:
    _request(
        "/rest/v1/datasets"
        f"?id=eq.{quote(dataset_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
        access_token,
        "DELETE",
    )


def record_analysis_history(
    user_id: str,
    dataset_id: str,
    event_type: str,
    question: str,
    answer: dict[str, Any],
    access_token: str,
) -> None:
    _request(
        "/rest/v1/analysis_history",
        access_token,
        "POST",
        json={
            "user_id": user_id,
            "dataset_id": dataset_id,
            "event_type": event_type,
            "question": question,
            "answer": answer,
        },
        headers={"Prefer": "return=minimal"},
    )
