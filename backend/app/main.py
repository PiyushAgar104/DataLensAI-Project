from __future__ import annotations

import time
import uuid
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app import auth_database
from app.auth import get_current_user
from app.config import settings
from app.schemas import AutoMLRequest, ChatRequest, ChatResponse, DatasetProfile, ForecastRequest
from app.services.analyst import answer_question
from app.services.automl import train_model
from app.services.forecasting import forecast
from app.services.ingestion import read_dataset
from app.services.profiling import profile_frame

app = FastAPI(title=settings.app_name, version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
datasets: dict[str, dict[str, Any]] = {}


@app.middleware("http")
async def no_cache_api_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


def _raise_storage_error(exc: Exception) -> None:
    if isinstance(exc, PermissionError):
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if isinstance(exc, RuntimeError):
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    raise exc


def _get_dataset(dataset_id: str, user: dict[str, Any]) -> pd.DataFrame:
    user_id = user["id"]
    record = datasets.get(dataset_id)
    if record and record["user_id"] == user_id and time.time() - record["created_at"] <= settings.dataset_ttl_seconds:
        return record["frame"]
    if record and record["user_id"] != user_id:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    try:
        stored_files = auth_database.get_dataset_files(dataset_id, user_id, user["access_token"])
        if not stored_files:
            raise HTTPException(status_code=404, detail="Dataset not found or unavailable.")
        frames = []
        for stored_file in stored_files:
            data = auth_database.download_storage_file(user["access_token"], stored_file["storage_path"])
            sheets = read_dataset(stored_file["original_name"], data)
            frame = next((sheet for sheet in sheets.values() if not sheet.empty), None)
            if frame is not None:
                frames.append(frame)
        if not frames:
            raise HTTPException(status_code=404, detail="Dataset files contain no non-empty data.")
        frame = pd.concat(frames, ignore_index=True, sort=False)
        datasets[dataset_id] = {"created_at": time.time(), "frame": frame, "user_id": user_id}
        return frame
    except HTTPException:
        raise
    except (PermissionError, RuntimeError) as exc:
        _raise_storage_error(exc)


def _cleanup_uploaded_dataset(user: dict[str, Any], dataset_id: str, storage_paths: list[str]) -> None:
    auth_database.delete_storage_files(user["access_token"], storage_paths)
    auth_database.delete_dataset(dataset_id, user["id"], user["access_token"])
    datasets.pop(dataset_id, None)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/auth/me")
def current_user(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {key: value for key, value in current_user.items() if key != "access_token"}


@app.get("/api/account/summary")
def account_summary(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    try:
        return auth_database.get_account_summary(current_user)
    except (PermissionError, RuntimeError) as exc:
        _raise_storage_error(exc)


@app.post("/api/datasets/upload", response_model=DatasetProfile)
async def upload_dataset(
    files: list[UploadFile] = File(default=[]),
    file: UploadFile | None = File(default=None),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> DatasetProfile:
    user_id = current_user["id"]
    selected_files = list(files)
    if file is not None:
        selected_files.append(file)
    if not selected_files:
        raise HTTPException(status_code=422, detail="Select at least one file to upload.")
    if len(selected_files) > 5:
        raise HTTPException(status_code=413, detail="Upload limit exceeded. You can upload a maximum of 5 files at a time.")

    dataset_id = str(uuid.uuid4())
    storage_paths: list[str] = []
    file_metadata: list[dict[str, Any]] = []
    try:
        frames = []
        names = []
        total_bytes = 0
        for selected_file in selected_files:
            data = await selected_file.read()
            total_bytes += len(data)
            if total_bytes > settings.max_upload_bytes:
                raise HTTPException(status_code=413, detail="The upload batch exceeds the configured 50 MB limit.")
            original_name = Path(selected_file.filename or "dataset").name
            sheets = read_dataset(original_name, data)
            frame = next((sheet for sheet in sheets.values() if not sheet.empty), None)
            if frame is None:
                raise ValueError(f"{original_name} contains no non-empty sheet.")

            storage_path = f"{user_id}/{dataset_id}/{len(file_metadata)}-{original_name}"
            auth_database.upload_storage_file(
                current_user["access_token"],
                storage_path,
                data,
                selected_file.content_type or "application/octet-stream",
            )
            storage_paths.append(storage_path)
            file_metadata.append({
                "storage_path": storage_path,
                "original_name": original_name,
                "content_type": selected_file.content_type or "application/octet-stream",
                "file_size": len(data),
            })
            frames.append(frame)
            names.append(original_name)

        frame = pd.concat(frames, ignore_index=True, sort=False)
        profile = profile_frame(dataset_id, ", ".join(names), frame)
        auth_database.save_dataset(
            dataset_id,
            user_id,
            ", ".join(names),
            file_metadata,
            current_user["access_token"],
        )
        auth_database.record_analysis_history(
            user_id,
            dataset_id,
            "dataset_upload",
            "",
            {
                "rows": profile.rows,
                "columns": profile.columns_count,
                "missing_values": profile.missing_cells,
                "duplicate_rows": profile.duplicate_rows,
            },
            current_user["access_token"],
        )
        datasets[dataset_id] = {"created_at": time.time(), "frame": frame, "user_id": user_id}
        return profile
    except HTTPException:
        if storage_paths:
            _cleanup_uploaded_dataset(current_user, dataset_id, storage_paths)
        raise
    except ValueError as exc:
        if storage_paths:
            _cleanup_uploaded_dataset(current_user, dataset_id, storage_paths)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (PermissionError, RuntimeError) as exc:
        if storage_paths:
            _cleanup_uploaded_dataset(current_user, dataset_id, storage_paths)
        _raise_storage_error(exc)


@app.get("/api/datasets")
def dataset_history(current_user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return auth_database.list_user_datasets(current_user["id"], current_user["access_token"])
    except (PermissionError, RuntimeError) as exc:
        _raise_storage_error(exc)


@app.get("/api/datasets/{dataset_id}", response_model=DatasetProfile)
def dataset_profile(dataset_id: str, current_user: dict[str, Any] = Depends(get_current_user)) -> DatasetProfile:
    try:
        info = auth_database.get_dataset_info(dataset_id, current_user["id"], current_user["access_token"])
        if not info:
            raise HTTPException(status_code=404, detail="Dataset not found.")
        return profile_frame(
            dataset_id,
            info["name"],
            _get_dataset(dataset_id, current_user),
        )
    except HTTPException:
        raise
    except (PermissionError, RuntimeError) as exc:
        _raise_storage_error(exc)


@app.post("/api/datasets/{dataset_id}/chat", response_model=ChatResponse)
def dataset_chat(
    dataset_id: str,
    request: ChatRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ChatResponse:
    frame = _get_dataset(dataset_id, current_user)
    answer = answer_question(frame, request.question, request.history)
    try:
        auth_database.record_analysis_history(
            current_user["id"],
            dataset_id,
            "copilot",
            request.question,
            answer,
            current_user["access_token"],
        )
    except (PermissionError, RuntimeError) as exc:
        _raise_storage_error(exc)
    return ChatResponse(**answer)


@app.post("/api/datasets/{dataset_id}/forecast")
def dataset_forecast(
    dataset_id: str,
    request: ForecastRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return forecast(
            _get_dataset(dataset_id, current_user),
            request.date_column,
            request.target_column,
            request.periods,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/datasets/{dataset_id}/automl")
def dataset_automl(
    dataset_id: str,
    request: AutoMLRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return train_model(
            _get_dataset(dataset_id, current_user),
            request.task,
            request.target_column,
            request.test_size,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
