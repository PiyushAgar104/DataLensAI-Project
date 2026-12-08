from __future__ import annotations

import time
import uuid
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.schemas import AutoMLRequest, ChatRequest, ChatResponse, DatasetFilterRequest, DatasetProfile, ForecastRequest
from app.services.analyst import answer_question
from app.services.ingestion import OptionalDependencyError, read_dataset
from app.services.profiling import profile_frame

app = FastAPI(title=settings.app_name, version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Dataset frames are temporary: serverless instances may discard them between requests.
datasets: dict[str, dict[str, Any]] = {}


@app.middleware("http")
async def no_cache_api_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


def _get_dataset(dataset_id: str) -> pd.DataFrame:
    record = datasets.get(dataset_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Dataset is no longer available. Upload it again to continue.")
    if time.time() - record["created_at"] > settings.dataset_ttl_seconds:
        datasets.pop(dataset_id, None)
        raise HTTPException(status_code=404, detail="Dataset is no longer available. Upload it again to continue.")
    return record["frame"]


def _validate_mime(filename: str, content_type: str | None) -> None:
    if not content_type or content_type == "application/octet-stream":
        return
    extension = Path(filename).suffix.lower()
    mime = content_type.split(";", 1)[0].strip().lower()
    accepted = {
        ".csv": {"text/csv", "text/plain", "application/csv", "application/vnd.ms-excel"},
        ".xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/zip"},
        ".xls": {"application/vnd.ms-excel"},
        ".json": {"application/json", "text/json", "text/plain"},
        ".pdf": {"application/pdf"},
    }
    if extension in accepted and mime not in accepted[extension]:
        raise ValueError(f"The file content type '{mime}' does not match the {extension or 'unknown'} file extension.")


def _apply_filters(frame: pd.DataFrame, filters: dict[str, Any]) -> pd.DataFrame:
    filtered = frame
    for column, selected in filters.items():
        if column not in filtered.columns:
            raise ValueError(f"Unknown filter column: {column}")
        if selected is None or selected == "" or selected == []:
            continue
        if isinstance(selected, dict):
            dates = pd.to_datetime(filtered[column], errors="coerce")
            start = pd.to_datetime(selected.get("start"), errors="coerce")
            end = pd.to_datetime(selected.get("end"), errors="coerce")
            if not pd.isna(start):
                filtered = filtered.loc[dates >= start]
                dates = dates.loc[filtered.index]
            if not pd.isna(end):
                filtered = filtered.loc[dates < end + pd.Timedelta(days=1)]
        elif isinstance(selected, list):
            allowed = {str(value) for value in selected}
            filtered = filtered.loc[filtered[column].astype(str).isin(allowed)]
        else:
            filtered = filtered.loc[filtered[column].astype(str) == str(selected)]
    return filtered


def _get_worksheet_frame(dataset_id: str, worksheet: str | None = None) -> tuple[pd.DataFrame, str | None, list[str]]:
    _get_dataset(dataset_id)
    record = datasets[dataset_id]
    file_records = record["files"]
    frames = []
    selected_worksheet = None
    worksheet_options = []
    for index, file_record in enumerate(file_records):
        sheets = file_record["sheets"]
        default_worksheet = file_record["default_worksheet"]
        if index == 0 and file_record["extension"] in {".xls", ".xlsx"}:
            worksheet_options = list(sheets)
            selected_worksheet = worksheet or default_worksheet
            if selected_worksheet not in sheets:
                raise ValueError(f"Worksheet '{selected_worksheet}' is not present in the uploaded workbook.")
            chosen = selected_worksheet
        else:
            chosen = default_worksheet
        frame = sheets[chosen]
        if frame.empty:
            raise ValueError(f"Worksheet '{chosen}' contains no non-empty data.")
        frames.append(frame)
    return pd.concat(frames, ignore_index=True, sort=False), selected_worksheet, worksheet_options


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/datasets/upload", response_model=DatasetProfile)
async def upload_dataset(
    files: list[UploadFile] = File(default=[]),
    file: UploadFile | None = File(default=None),
) -> DatasetProfile:
    selected_files = list(files)
    if file is not None:
        selected_files.append(file)
    if not selected_files:
        raise HTTPException(status_code=422, detail="Select at least one file to upload.")
    if len(selected_files) > 5:
        raise HTTPException(status_code=413, detail="Upload limit exceeded. You can upload a maximum of 5 files at a time.")

    dataset_id = str(uuid.uuid4())
    try:
        frames = []
        filenames = []
        file_records = []
        total_bytes = 0
        for selected_file in selected_files:
            data = await selected_file.read(settings.max_upload_bytes - total_bytes + 1)
            total_bytes += len(data)
            if total_bytes > settings.max_upload_bytes:
                raise HTTPException(status_code=413, detail="The upload batch exceeds the configured file size limit.")
            filename = Path(selected_file.filename or "dataset").name
            _validate_mime(filename, selected_file.content_type)
            sheets = read_dataset(filename, data)
            non_empty_sheets = [sheet for sheet in sheets.values() if not sheet.empty]
            if not non_empty_sheets:
                raise ValueError(f"{filename} contains no non-empty data.")
            default_worksheet = next(name for name, sheet in sheets.items() if not sheet.empty)
            frames.append(non_empty_sheets[0])
            filenames.append(filename)
            file_records.append({
                "filename": filename,
                "extension": Path(filename).suffix.lower(),
                "sheets": sheets,
                "default_worksheet": default_worksheet,
            })

        frame = pd.concat(frames, ignore_index=True, sort=False)
        profile = profile_frame(dataset_id, ", ".join(filenames), frame)
    except OptionalDependencyError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    worksheet_options = list(file_records[0]["sheets"]) if file_records[0]["extension"] in {".xls", ".xlsx"} else []
    selected_worksheet = file_records[0]["default_worksheet"] if worksheet_options else None
    profile = profile.model_copy(update={
        "worksheets": worksheet_options,
        "selected_worksheet": selected_worksheet,
    })
    datasets[dataset_id] = {
        "created_at": time.time(),
        "frame": frame,
        "name": profile.name,
        "files": file_records,
    }
    return profile


@app.post("/api/datasets/{dataset_id}/profile", response_model=DatasetProfile)
def dataset_profile(dataset_id: str, request: DatasetFilterRequest) -> DatasetProfile:
    try:
        frame, selected_worksheet, worksheet_options = _get_worksheet_frame(dataset_id, request.worksheet)
        frame = _apply_filters(frame, request.filters)
        if frame.empty:
            raise ValueError("No rows match the selected filters.")
        profile = profile_frame(dataset_id, datasets[dataset_id]["name"], frame)
        return profile.model_copy(update={
            "worksheets": worksheet_options,
            "selected_worksheet": selected_worksheet,
        })
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/datasets/{dataset_id}/chat", response_model=ChatResponse)
def dataset_chat(dataset_id: str, request: ChatRequest) -> ChatResponse:
    try:
        frame, _, _ = _get_worksheet_frame(dataset_id, request.worksheet)
        frame = _apply_filters(frame, request.filters)
        answer = answer_question(frame, request.question, request.history)
        return ChatResponse(**answer)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/datasets/{dataset_id}/forecast")
def dataset_forecast(dataset_id: str, request: ForecastRequest) -> dict[str, Any]:
    try:
        from app.services.forecasting import forecast

        return forecast(
            _apply_filters(_get_worksheet_frame(dataset_id, request.worksheet)[0], request.filters),
            request.date_column,
            request.target_column,
            request.periods,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/datasets/{dataset_id}/automl")
def dataset_automl(dataset_id: str, request: AutoMLRequest) -> dict[str, Any]:
    frame = _get_dataset(dataset_id)
    try:
        from app.services.automl import train_model
    except ImportError as exc:
        raise HTTPException(
            status_code=503,
            detail="AutoML is unavailable in this deployment because the optional scikit-learn dependency is not installed.",
        ) from exc

    try:
        return train_model(frame, request.task, request.target_column, request.test_size)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
