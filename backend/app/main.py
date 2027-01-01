
from __future__ import annotations

import csv
import copy
import io
import json
import logging
import re
import time
import uuid
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any
from urllib.parse import quote

import pandas as pd
from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Response,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import settings
from app.schemas import (
    AIChatStatusResponse,
    AutoMLRequest,
    ChatRequest,
    ChatResponse,
    DatasetFilterRequest,
    DatasetExportRequest,
    DatasetProfile,
    ForecastRequest,
    SavedReportRequest,
    UpiPaymentDecision,
)
from app.services.ai_chat import (
    AIProviderError,
    build_data_context,
    chart_recommendation,
    generate_explanation,
    monthly_cap_for_plan,
    provider_configuration_error,
)
from app.services.analyst import answer_question
from app.services.documents import (
    InvoiceConfigurationError,
    generate_invoice_pdf,
    generate_report_pdf,
    safe_filename,
)
from app.services.ingestion import OptionalDependencyError, read_dataset
from app.services.profiling import profile_frame


app = FastAPI(title=settings.app_name, version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

# Temporary dataset storage.
# Each dataset is associated with the account that uploaded it.
datasets: dict[str, dict[str, Any]] = {}

security = HTTPBearer(auto_error=False)
logger = logging.getLogger(__name__)


# ---------------------------------------------------------
# SUPABASE CONFIGURATION
# ---------------------------------------------------------

def _get_supabase_config() -> tuple[str, str]:
    supabase_url = settings.supabase_url.strip().rstrip("/")
    supabase_key = settings.supabase_anon_key.strip()

    if not supabase_url or not supabase_key:
        raise HTTPException(
            status_code=503,
            detail="Supabase backend configuration is missing.",
        )

    return supabase_url, supabase_key


def _supabase_admin_request(
    endpoint: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
) -> Any:
    supabase_url = settings.supabase_url.strip().rstrip("/")
    service_key = settings.supabase_service_role_key.strip()

    if not supabase_url or not service_key:
        raise HTTPException(
            status_code=503,
            detail="Subscription billing requires SUPABASE_URL and "
            "SUPABASE_SERVICE_ROLE_KEY on the backend.",
        )

    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        f"{supabase_url}{endpoint}",
        data=body,
        method=method,
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            response_body = response.read().decode("utf-8")
            return json.loads(response_body) if response_body else {}
    except urllib.error.HTTPError as exc:
        error_body = exc.read().decode("utf-8", errors="replace")
        try:
            error_data = json.loads(error_body)
            message = error_data.get("message") or error_data.get("error") or "Supabase billing request failed."
        except (ValueError, AttributeError):
            message = "Supabase billing request failed."
        raise HTTPException(status_code=502, detail=message) from exc
    except urllib.error.URLError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to Supabase billing storage.",
        ) from exc


def _supabase_admin_rpc(name: str, payload: dict[str, Any]) -> Any:
    return _supabase_admin_request(
        f"/rest/v1/rpc/{name}",
        method="POST",
        payload=payload,
    )


def _normalize_rpc_result(result: Any) -> dict[str, Any]:
    if isinstance(result, list):
        result = result[0] if result else {}
    if not isinstance(result, dict):
        raise HTTPException(
            status_code=502,
            detail="Invalid account response received from Supabase.",
        )
    return result


def _require_admin(user: dict[str, Any]) -> None:
    allowed_ids = {
        value.strip().lower()
        for value in settings.admin_user_ids.split(",")
        if value.strip()
    }
    if not user.get("id") or user["id"].lower() not in allowed_ids:
        raise HTTPException(status_code=403, detail="Administrator access is required.")


def _supabase_storage_request(
    object_path: str,
    method: str,
    data: bytes | None = None,
    content_type: str | None = None,
) -> bytes:
    supabase_url = settings.supabase_url.strip().rstrip("/")
    service_key = settings.supabase_service_role_key.strip()
    if not supabase_url or not service_key:
        raise HTTPException(
            status_code=503,
            detail="Payment evidence storage requires backend Supabase service-role configuration.",
        )

    encoded_path = quote(object_path, safe="/")
    request = urllib.request.Request(
        f"{supabase_url}/storage/v1/object/upi-payment-evidence/{encoded_path}",
        data=data,
        method=method,
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": content_type or "application/octet-stream",
            "Accept": "application/json",
            "x-upsert": "false",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read()
    except urllib.error.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail="Supabase could not store or retrieve payment evidence.",
        ) from exc
    except urllib.error.URLError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to private payment evidence storage.",
        ) from exc


def _validate_upi_screenshot(
    filename: str,
    content_type: str | None,
    data: bytes,
) -> tuple[str, str]:
    extension = Path(filename).suffix.lower()
    content_type = (content_type or "").split(";", 1)[0].strip().lower()
    signatures = {
        ".png": ("image/png", data.startswith(b"\x89PNG\r\n\x1a\n")),
        ".jpg": ("image/jpeg", data.startswith(b"\xff\xd8\xff")),
        ".jpeg": ("image/jpeg", data.startswith(b"\xff\xd8\xff")),
        ".webp": (
            "image/webp",
            len(data) >= 12 and data.startswith(b"RIFF") and data[8:12] == b"WEBP",
        ),
    }
    expected = signatures.get(extension)
    if expected is None:
        raise HTTPException(
            status_code=422,
            detail="Payment evidence must be a PNG, JPEG, or WebP image.",
        )
    expected_mime, signature_matches = expected
    if content_type != expected_mime or not signature_matches:
        raise HTTPException(
            status_code=422,
            detail="Payment screenshot extension, MIME type, and file signature must match.",
        )
    if not data:
        raise HTTPException(status_code=422, detail="Payment screenshot is empty.")
    return extension, expected_mime


def _remove_payment_evidence(object_path: str | None) -> None:
    if object_path:
        _supabase_storage_request(object_path, "DELETE")


def _require_feature(user: dict[str, Any], feature: str) -> dict[str, Any]:
    usage = _normalize_rpc_result(_supabase_request(
        "/rest/v1/rpc/datalensai_get_usage",
        user["access_token"],
        method="POST",
        payload={},
    ))
    plan = usage.get("plan", "free")
    allowed_plans = {
        "ai_insights": {"pro", "business"},
        "forecasting": {"pro", "business"},
        "business_analytics": {"business"},
        "dataset_history": {"pro", "business"},
        "saved_reports": {"pro", "business"},
        "exports": {"pro", "business"},
    }
    if plan not in allowed_plans[feature]:
        raise HTTPException(
            status_code=403,
            detail=f"{feature.replace('_', ' ').capitalize()} requires "
            f"{'Business' if feature == 'business_analytics' else 'Pro'} or higher.",
        )
    return usage


def _ai_chat_usage_rpc(
    user_id: str,
    reserve: bool,
) -> dict[str, Any]:
    result = _supabase_admin_request(
        "/rest/v1/rpc/datalensai_ai_chat_usage",
        method="POST",
        payload={
            "p_user_id": user_id,
            "p_pro_monthly_cap": settings.ai_chat_monthly_cap_pro,
            "p_business_monthly_cap": settings.ai_chat_monthly_cap_business,
            "p_reserve": reserve,
        },
    )
    return _normalize_rpc_result(result)


def _ai_chat_status(
    user: dict[str, Any],
    plan: str,
) -> dict[str, Any]:
    cap = monthly_cap_for_plan(plan)
    if provider_configuration_error():
        return {
            "enabled": False,
            "reason": "provider_not_configured",
            "plan": plan,
            "limit": cap,
        }
    if cap <= 0:
        return {
            "enabled": False,
            "reason": "monthly_cap_not_configured",
            "plan": plan,
            "limit": cap,
        }
    if not settings.supabase_service_role_key.strip():
        return {
            "enabled": False,
            "reason": "usage_meter_not_configured",
            "plan": plan,
            "limit": cap,
        }

    try:
        result = _ai_chat_usage_rpc(user["id"], reserve=False)
    except HTTPException as exc:
        logger.warning("AI chat usage metering unavailable (HTTP %s).", exc.status_code)
        return {
            "enabled": False,
            "reason": "usage_meter_not_configured",
            "plan": plan,
            "limit": cap,
        }

    result_plan = result.get("plan", plan)
    result_cap = int(result.get("limit", cap))
    result_used = int(result.get("used", 0))
    result_remaining = int(result.get("remaining", max(result_cap - result_used, 0)))
    allowed = bool(result.get("allowed"))
    return {
        "enabled": allowed,
        "reason": None if allowed else "limit_reached",
        "plan": result_plan,
        "used": result_used,
        "limit": result_cap,
        "remaining": result_remaining,
        "resets_at": result.get("resets_at"),
    }


def _require_owned_history(user: dict[str, Any], dataset_id: str) -> str:
    try:
        normalized_id = str(uuid.UUID(dataset_id))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Dataset was not found.") from exc
    result = _supabase_request(
        "/rest/v1/datalensai_dataset_history"
        f"?select=dataset_id&dataset_id=eq.{normalized_id}&limit=1",
        user["access_token"],
    )
    if not isinstance(result, list) or not result:
        raise HTTPException(status_code=404, detail="Dataset was not found.")
    return normalized_id


def _supabase_request(
    endpoint: str,
    access_token: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
) -> Any:
    supabase_url, supabase_key = _get_supabase_config()

    body = None
    if payload is not None:
        body = json.dumps(payload).encode("utf-8")

    request = urllib.request.Request(
        f"{supabase_url}{endpoint}",
        data=body,
        method=method,
        headers={
            "apikey": supabase_key,
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            response_body = response.read().decode("utf-8")
            return json.loads(response_body) if response_body else {}

    except urllib.error.HTTPError as exc:
        error_body = exc.read().decode("utf-8", errors="replace")

        try:
            error_data = json.loads(error_body)
            message = (
                error_data.get("msg")
                or error_data.get("message")
                or error_data.get("error_description")
                or "Supabase request failed."
            )
        except (ValueError, AttributeError):
            message = "Supabase request failed."

        raise HTTPException(
            status_code=exc.code if exc.code in (400, 401, 403, 404, 409, 429) else 502,
            detail=message,
        ) from exc

    except urllib.error.URLError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to Supabase. Please try again.",
        ) from exc


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
) -> dict[str, Any]:
    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Please log in to use DataLensAI.",
        )

    access_token = credentials.credentials

    if not access_token:
        raise HTTPException(
            status_code=401,
            detail="Your login session is invalid. Please log in again.",
        )

    user = _supabase_request(
        "/auth/v1/user",
        access_token,
    )

    user_id = user.get("id")

    if not user_id:
        raise HTTPException(
            status_code=401,
            detail="Unable to verify your account. Please log in again.",
        )
    if not user.get("email_confirmed_at") and not user.get("confirmed_at"):
        raise HTTPException(
            status_code=403,
            detail="Please verify your email address before using DataLensAI.",
        )

    return {
        "id": user_id,
        "email": user.get("email"),
        "access_token": access_token,
    }


# ---------------------------------------------------------
# RESPONSE CACHE CONTROL
# ---------------------------------------------------------

@app.middleware("http")
async def no_cache_api_responses(request, call_next):
    response = await call_next(request)

    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = (
            "no-store, no-cache, must-revalidate, max-age=0"
        )
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"

    return response


# ---------------------------------------------------------
# DATASET HELPERS
# ---------------------------------------------------------

def _get_dataset(
    dataset_id: str,
    user_id: str,
) -> pd.DataFrame:
    record = datasets.get(dataset_id)

    if record is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset is no longer available. Upload it again to continue.",
        )

    if record.get("user_id") != user_id:
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to access this dataset.",
        )

    if time.time() - record["created_at"] > settings.dataset_ttl_seconds:
        datasets.pop(dataset_id, None)

        raise HTTPException(
            status_code=404,
            detail="Dataset is no longer available. Upload it again to continue.",
        )

    return record["frame"]


def _validate_mime(
    filename: str,
    content_type: str | None,
) -> None:
    extension = Path(filename).suffix.lower()
    mime = (content_type or "").split(";", 1)[0].strip().lower()

    accepted = {
        ".csv": {
            "text/csv",
            "text/plain",
            "application/csv",
            "application/vnd.ms-excel",
        },
        ".xlsx": {
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/zip",
        },
        ".xls": {
            "application/vnd.ms-excel",
        },
        ".json": {
            "application/json",
            "text/json",
            "text/plain",
        },
        ".pdf": {
            "application/pdf",
        },
    }

    if extension in accepted and mime not in accepted[extension]:
        raise ValueError(
            f"The file content type '{mime or 'missing'}' does not match the "
            f"{extension or 'unknown'} file extension."
        )


def _invalid_upload_detail(message: str) -> dict[str, str]:
    return {"validation_status": "Invalid", "message": message}


def _apply_filters(
    frame: pd.DataFrame,
    filters: dict[str, Any],
) -> pd.DataFrame:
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
                filtered = filtered.loc[
                    dates < end + pd.Timedelta(days=1)
                ]

        elif isinstance(selected, list):
            allowed = {str(value) for value in selected}
            filtered = filtered.loc[
                filtered[column].astype(str).isin(allowed)
            ]

        else:
            filtered = filtered.loc[
                filtered[column].astype(str) == str(selected)
            ]

    return filtered


def _get_worksheet_frame(
    dataset_id: str,
    user_id: str,
    worksheet: str | None = None,
) -> tuple[pd.DataFrame, str | None, list[str]]:
    _get_dataset(dataset_id, user_id)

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
                raise ValueError(
                    f"Worksheet '{selected_worksheet}' is not present "
                    "in the uploaded workbook."
                )

            chosen = selected_worksheet
        else:
            chosen = default_worksheet

        frame = sheets[chosen]

        if frame.empty:
            raise ValueError(
                f"Worksheet '{chosen}' contains no non-empty data."
            )

        frames.append(frame)

    return (
        pd.concat(frames, ignore_index=True, sort=False),
        selected_worksheet,
        worksheet_options,
    )


# ---------------------------------------------------------
# HEALTH
# ---------------------------------------------------------

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# ---------------------------------------------------------
# ACCOUNT USAGE / ANALYSIS QUOTA
# ---------------------------------------------------------

@app.get("/api/account/usage")
def account_usage(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    result = _supabase_request(
        "/rest/v1/rpc/datalensai_get_usage",
        user["access_token"],
        method="POST",
        payload={},
    )

    return _normalize_rpc_result(result)


@app.get("/api/account/history")
def account_dataset_history(
    user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    _require_feature(user, "dataset_history")
    result = _supabase_request(
        "/rest/v1/datalensai_dataset_history"
        "?select=dataset_id,name,profile,created_at,updated_at"
        "&order=created_at.desc&limit=100",
        user["access_token"],
    )
    if not isinstance(result, list):
        raise HTTPException(status_code=502, detail="Invalid dataset history response.")
    return result


@app.get("/api/reports/saved")
def saved_reports(
    user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    _require_feature(user, "saved_reports")
    result = _supabase_request(
        "/rest/v1/datalensai_saved_reports"
        "?select=id,dataset_id,title,report_data,created_at,updated_at"
        "&order=updated_at.desc&limit=100",
        user["access_token"],
    )
    if not isinstance(result, list):
        raise HTTPException(status_code=502, detail="Invalid saved reports response.")
    return result


@app.post("/api/reports/saved")
def save_report(
    request: SavedReportRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    _require_feature(user, "saved_reports")
    dataset_id = _require_owned_history(user, str(request.dataset_id))
    result = _supabase_request(
        "/rest/v1/rpc/datalensai_save_report",
        user["access_token"],
        method="POST",
        payload={
            "p_dataset_id": dataset_id,
            "p_title": request.title,
            "p_report_data": request.report_data,
        },
    )
    return _normalize_rpc_result(result)


@app.delete("/api/reports/saved/{report_id}")
def delete_saved_report(
    report_id: uuid.UUID,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    _require_feature(user, "saved_reports")
    result = _supabase_request(
        "/rest/v1/rpc/datalensai_delete_saved_report",
        user["access_token"],
        method="POST",
        payload={"p_report_id": str(report_id)},
    )
    return _normalize_rpc_result(result)


def _csv_safe_text(value: str) -> str:
    if value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def _csv_bytes(payload: dict[str, Any] | list[Any]) -> bytes:
    rows = payload if isinstance(payload, list) else [payload]
    normalized = [
        row if isinstance(row, dict) else {"value": row}
        for row in rows
    ]
    columns = list(dict.fromkeys(
        key for row in normalized for key in row.keys()
    ))
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=columns, extrasaction="ignore")
    writer.writerow({column: _csv_safe_text(column) for column in columns})
    for row in normalized:
        clean = {}
        for column in columns:
            value = row.get(column)
            if isinstance(value, (dict, list)):
                value = json.dumps(value, ensure_ascii=False)
            elif value is None:
                value = ""
            elif isinstance(value, (int, float)) and not isinstance(value, bool):
                value = str(value)
            else:
                value = _csv_safe_text(str(value))
            clean[column] = value
        writer.writerow(clean)
    return output.getvalue().encode("utf-8-sig")


@app.post("/api/datasets/{dataset_id}/exports")
def export_dataset_artifact(
    dataset_id: str,
    request: DatasetExportRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    _require_feature(user, "exports")
    dataset_id = _require_owned_history(user, dataset_id)
    history = _supabase_request(
        "/rest/v1/datalensai_dataset_history"
        f"?select=name&dataset_id=eq.{dataset_id}&limit=1",
        user["access_token"],
    )
    dataset_name = history[0]["name"] if isinstance(history, list) and history else "dataset"

    if request.format == "json":
        content = json.dumps(
            request.payload,
            ensure_ascii=False,
            indent=2,
            default=str,
        ).encode("utf-8")
        media_type = "application/json"
    elif request.format == "csv":
        content = _csv_bytes(request.payload)
        media_type = "text/csv; charset=utf-8"
    else:
        if request.kind != "report" or not isinstance(request.payload, dict):
            raise HTTPException(status_code=422, detail="PDF export requires a report object.")
        content = generate_report_pdf(request.kind, request.payload)
        media_type = "application/pdf"

    filename = safe_filename(f"datalensai-{dataset_name}-{request.kind}", request.format)
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/subscription/payment-details")
def subscription_payment_details(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return {
        "configured": settings.upi_checkout_configured,
        "upi_id": settings.upi_id.strip() if settings.upi_checkout_configured else "",
        "payee_name": settings.upi_payee_name.strip() if settings.upi_checkout_configured else "",
        "qr_image_url": settings.upi_qr_image_url.strip(),
        "currency": "INR",
        "plans": {
            "pro": {"label": "Pro", "amount": 39900},
            "business": {"label": "Business", "amount": 99900},
        },
    }


@app.post("/api/subscription/payment-requests")
async def create_upi_payment_request(
    plan: str = Form(...),
    utr: str = Form(..., min_length=6, max_length=64),
    screenshot: UploadFile | None = File(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    if not settings.upi_checkout_configured:
        raise HTTPException(
            status_code=503,
            detail="Manual UPI checkout requires UPI_ID, UPI_PAYEE_NAME, and SUPABASE_SERVICE_ROLE_KEY configuration.",
        )
    if plan not in {"pro", "business"}:
        raise HTTPException(status_code=422, detail="Choose a supported subscription plan.")

    transaction_id = utr.strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{5,63}", transaction_id):
        raise HTTPException(
            status_code=422,
            detail="Enter a UPI transaction ID / UTR containing 6–64 letters, numbers, or hyphens.",
        )

    request_id = str(uuid.uuid4())
    evidence_path = None
    evidence_mime = None
    if screenshot is not None:
        screenshot_bytes = await screenshot.read(5 * 1024 * 1024 + 1)
        if len(screenshot_bytes) > 5 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Payment screenshot exceeds the 5 MiB limit.")
        extension, evidence_mime = _validate_upi_screenshot(
            screenshot.filename or "",
            screenshot.content_type,
            screenshot_bytes,
        )
        evidence_path = f"{user['id']}/{request_id}/{uuid.uuid4()}{extension}"
        _supabase_storage_request(
            evidence_path,
            "POST",
            data=screenshot_bytes,
            content_type=evidence_mime,
        )

    try:
        result = _normalize_rpc_result(_supabase_admin_rpc(
            "datalensai_create_upi_payment_request",
            {
                "p_id": request_id,
                "p_user_id": user["id"],
                "p_plan": plan,
                "p_utr": transaction_id,
                "p_evidence_path": evidence_path,
                "p_evidence_mime": evidence_mime,
            },
        ))
    except HTTPException as exc:
        try:
            _remove_payment_evidence(evidence_path)
        except HTTPException:
            logger.exception("Could not remove unlinked payment evidence after request failure.")
            raise HTTPException(
                status_code=502,
                detail="Payment request failed and its unlinked screenshot could not be cleaned up.",
            ) from exc
        raise

    if not result.get("created"):
        try:
            _remove_payment_evidence(evidence_path)
        except HTTPException as exc:
            logger.exception("Could not remove duplicate UPI payment evidence.")
            raise HTTPException(
                status_code=502,
                detail="Duplicate transaction ID was rejected, but its unlinked screenshot could not be cleaned up.",
            ) from exc
        raise HTTPException(
            status_code=409,
            detail="This UPI transaction ID has already been submitted for verification.",
        )
    return result


@app.get("/api/subscription/payment-requests")
def my_upi_payment_requests(
    user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    result = _supabase_request(
        "/rest/v1/datalensai_upi_payment_requests"
        "?select=id,plan,amount,currency,utr,status,submitted_at,reviewed_at,review_note,subscription_start,subscription_end"
        "&order=submitted_at.desc&limit=100",
        user["access_token"],
    )
    if not isinstance(result, list):
        raise HTTPException(status_code=502, detail="Invalid payment request history response.")
    return result


@app.get("/api/admin/access")
def admin_access(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, bool]:
    allowed_ids = {
        value.strip().lower()
        for value in settings.admin_user_ids.split(",")
        if value.strip()
    }
    return {"is_admin": bool(user.get("id") and user["id"].lower() in allowed_ids)}


@app.get("/api/admin/payment-requests")
def admin_upi_payment_requests(
    user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    _require_admin(user)
    result = _supabase_admin_request(
        "/rest/v1/datalensai_upi_payment_requests"
        "?select=id,user_id,plan,amount,currency,utr,status,evidence_path,evidence_mime,"
        "submitted_at,reviewed_at,reviewed_by,review_note,subscription_start,subscription_end"
        "&order=submitted_at.desc&limit=200"
    )
    if not isinstance(result, list):
        raise HTTPException(status_code=502, detail="Invalid administrator payment queue response.")
    return result


@app.get("/api/admin/payment-requests/{request_id}/evidence")
def admin_upi_payment_evidence(
    request_id: uuid.UUID,
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    _require_admin(user)
    rows = _supabase_admin_request(
        "/rest/v1/datalensai_upi_payment_requests"
        "?select=evidence_path,evidence_mime"
        f"&id=eq.{request_id}&limit=1"
    )
    if not isinstance(rows, list) or not rows or not rows[0].get("evidence_path"):
        raise HTTPException(status_code=404, detail="Payment evidence was not found.")
    evidence = rows[0]
    content = _supabase_storage_request(evidence["evidence_path"], "GET")
    return Response(
        content=content,
        media_type=evidence["evidence_mime"],
        headers={"X-Content-Type-Options": "nosniff"},
    )


@app.post("/api/admin/payment-requests/{request_id}/decision")
def review_upi_payment_request(
    request_id: uuid.UUID,
    decision: UpiPaymentDecision,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    result = _normalize_rpc_result(_supabase_admin_rpc(
        "datalensai_review_upi_payment_request",
        {
            "p_request_id": str(request_id),
            "p_decision": decision.decision,
            "p_admin_user_id": user["id"],
            "p_review_note": decision.review_note,
        },
    ))
    if not result.get("updated"):
        raise HTTPException(
            status_code=409,
            detail=f"Payment request is already {result.get('status', 'reviewed')}.",
        )
    return result


@app.post("/api/subscription/cancel")
def cancel_subscription(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    result = _supabase_request(
        "/rest/v1/rpc/datalensai_cancel_subscription",
        user["access_token"],
        method="POST",
        payload={},
    )
    return _normalize_rpc_result(result)


@app.get("/api/subscription/history")
def subscription_history(
    user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    result = _supabase_request(
        "/rest/v1/datalensai_upi_payment_requests"
        "?select=id,plan,amount,currency,utr,status,submitted_at,reviewed_at,review_note"
        "&order=submitted_at.desc&limit=100",
        user["access_token"],
    )
    if not isinstance(result, list):
        raise HTTPException(status_code=502, detail="Invalid billing history response.")
    return result


@app.get("/api/subscription/invoices")
def subscription_invoices(
    user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    result = _supabase_request(
        "/rest/v1/datalensai_invoices"
        "?select=invoice_number,order_id,payment_id,payment_request_id,plan,amount,currency,issued_at"
        "&order=issued_at.desc",
        user["access_token"],
    )
    if not isinstance(result, list):
        raise HTTPException(status_code=502, detail="Invalid invoice list response.")
    return result


@app.get("/api/subscription/invoices/{invoice_number}/download")
def download_subscription_invoice(
    invoice_number: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    if len(invoice_number) > 40:
        raise HTTPException(status_code=404, detail="Invoice was not found.")
    result = _supabase_request(
        "/rest/v1/datalensai_invoices"
        "?select=invoice_number,order_id,payment_id,payment_request_id,plan,amount,currency,customer_email,issued_at"
        f"&invoice_number=eq.{quote(invoice_number, safe='')}&limit=1",
        user["access_token"],
    )
    if not isinstance(result, list) or not result:
        raise HTTPException(status_code=404, detail="Invoice was not found.")
    try:
        content = generate_invoice_pdf(result[0])
    except InvoiceConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return Response(
        content=content,
        media_type="application/pdf",
        headers={
            "Content-Disposition":
                f'attachment; filename="{safe_filename(invoice_number, "pdf")}"'
        },
    )


@app.post("/api/datasets/{dataset_id}/consume")
def consume_analysis(
    dataset_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    # Confirm that the dataset belongs to this account.
    _get_dataset(dataset_id, user["id"])

    dataset_record = datasets[dataset_id]
    profile_snapshot = copy.deepcopy(dataset_record["profile"])
    profile_snapshot.pop("preview", None)
    profile_snapshot.pop("filter_options", None)
    for column in profile_snapshot.get("columns", []):
        if isinstance(column, dict):
            column.pop("sample", None)
    if len(json.dumps(
        profile_snapshot,
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")) > 2_000_000:
        raise HTTPException(
            status_code=413,
            detail="This dataset profile is too large to persist in account history.",
        )

    result = _supabase_request(
        "/rest/v1/rpc/datalensai_consume_analysis_with_history",
        user["access_token"],
        method="POST",
        payload={
            "p_dataset_id": dataset_id,
            "p_name": dataset_record["name"],
            "p_profile": profile_snapshot,
        },
    )

    if isinstance(result, list):
        result = result[0] if result else {}

    if not isinstance(result, dict):
        raise HTTPException(
            status_code=502,
            detail="Invalid usage response received from Supabase.",
        )

    allowed = result.get("allowed", False)

    if not allowed:
        raise HTTPException(
            status_code=403,
            detail=result.get(
                "message",
                "You have reached your analysis limit. Please upgrade your plan.",
            ),
        )

    return result


# ---------------------------------------------------------
# DATASET UPLOAD
# ---------------------------------------------------------

@app.post(
    "/api/datasets/upload",
    response_model=DatasetProfile,
)
async def upload_dataset(
    files: list[UploadFile] = File(default=[]),
    file: UploadFile | None = File(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> DatasetProfile:
    selected_files = list(files)

    if file is not None:
        selected_files.append(file)

    if not selected_files:
        raise HTTPException(
            status_code=422,
            detail=_invalid_upload_detail("Select at least one file to upload."),
        )

    if len(selected_files) > 5:
        raise HTTPException(
            status_code=413,
            detail=_invalid_upload_detail(
                "Upload limit exceeded. You can upload a maximum of 5 files at a time."
            ),
        )

    dataset_id = str(uuid.uuid4())

    try:
        frames = []
        filenames = []
        file_records = []
        total_bytes = 0

        for selected_file in selected_files:
            data = await selected_file.read(
                settings.max_upload_bytes - total_bytes + 1
            )

            total_bytes += len(data)

            if total_bytes > settings.max_upload_bytes:
                raise HTTPException(
                    status_code=413,
                    detail=_invalid_upload_detail(
                        "The upload batch exceeds the configured file size limit."
                    ),
                )

            filename = Path(
                selected_file.filename or "dataset"
            ).name

            _validate_mime(
                filename,
                selected_file.content_type,
            )

            sheets = read_dataset(filename, data)

            non_empty_sheets = [
                sheet
                for sheet in sheets.values()
                if not sheet.empty
            ]

            if not non_empty_sheets:
                raise ValueError(
                    f"{filename} contains no non-empty data."
                )

            default_worksheet = next(
                name
                for name, sheet in sheets.items()
                if not sheet.empty
            )

            frames.append(non_empty_sheets[0])
            filenames.append(filename)

            file_records.append({
                "filename": filename,
                "extension": Path(filename).suffix.lower(),
                "sheets": sheets,
                "default_worksheet": default_worksheet,
            })

        frame = pd.concat(
            frames,
            ignore_index=True,
            sort=False,
        )

        profile = profile_frame(
            dataset_id,
            ", ".join(filenames),
            frame,
        )

    except OptionalDependencyError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=_invalid_upload_detail(str(exc)),
        ) from exc

    worksheet_options = (
        list(file_records[0]["sheets"])
        if file_records[0]["extension"] in {".xls", ".xlsx"}
        else []
    )

    selected_worksheet = (
        file_records[0]["default_worksheet"]
        if worksheet_options
        else None
    )

    profile = profile.model_copy(update={
        "worksheets": worksheet_options,
        "selected_worksheet": selected_worksheet,
    })

    datasets[dataset_id] = {
        "created_at": time.time(),
        "user_id": user["id"],
        "frame": frame,
        "name": profile.name,
        "profile": profile.model_dump(mode="json"),
        "files": file_records,
    }

    return profile


# ---------------------------------------------------------
# DATASET PROFILE / FILTERS
# ---------------------------------------------------------

@app.post(
    "/api/datasets/{dataset_id}/profile",
    response_model=DatasetProfile,
)
def dataset_profile(
    dataset_id: str,
    request: DatasetFilterRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> DatasetProfile:
    try:
        frame, selected_worksheet, worksheet_options = (
            _get_worksheet_frame(
                dataset_id,
                user["id"],
                request.worksheet,
            )
        )

        frame = _apply_filters(
            frame,
            request.filters,
        )

        if frame.empty:
            raise ValueError(
                "No rows match the selected filters."
            )

        profile = profile_frame(
            dataset_id,
            datasets[dataset_id]["name"],
            frame,
        )

        return profile.model_copy(update={
            "worksheets": worksheet_options,
            "selected_worksheet": selected_worksheet,
        })

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc


# ---------------------------------------------------------
# AI DATA CHAT
# ---------------------------------------------------------

@app.get(
    "/api/account/ai-chat-status",
    response_model=AIChatStatusResponse,
)
def account_ai_chat_status(
    user: dict[str, Any] = Depends(get_current_user),
) -> AIChatStatusResponse:
    usage = _require_feature(user, "ai_insights")
    return AIChatStatusResponse(**_ai_chat_status(user, usage.get("plan", "free")))


@app.post(
    "/api/datasets/{dataset_id}/chat",
    response_model=ChatResponse,
)
def dataset_chat(
    dataset_id: str,
    request: ChatRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> ChatResponse:
    try:
        frame, selected_worksheet, _ = _get_worksheet_frame(
            dataset_id,
            user["id"],
            request.worksheet,
        )

        usage = _require_feature(user, "ai_insights")
        frame = _apply_filters(
            frame,
            request.filters,
        )

        dataset_record = datasets[dataset_id]
        chat_context = dataset_record.get("_chat_context")
        if (
            isinstance(chat_context, dict)
            and chat_context.get("worksheet") == selected_worksheet
            and chat_context.get("filters") == request.filters
            and isinstance(chat_context.get("messages"), list)
        ):
            prior_history = copy.deepcopy(chat_context["messages"])
        else:
            prior_history = []

        answer = answer_question(
            frame,
            request.question,
            prior_history,
        )
        answer["chart_recommendation"] = chart_recommendation(frame)
        dataset_record["_chat_context"] = {
            "worksheet": selected_worksheet,
            "filters": copy.deepcopy(request.filters),
            "messages": (
                prior_history
                + [
                    {"sender": "user", "text": request.question},
                    {
                        "sender": "bot",
                        "text": answer["answer"],
                        "evidence": copy.deepcopy(answer.get("evidence", [])),
                    },
                ]
            )[-20:],
        }

        plan = usage.get("plan", "free")
        cap = monthly_cap_for_plan(plan)
        configuration_issue = provider_configuration_error()
        if configuration_issue:
            answer.update({
                "ai_status": "disabled",
                "ai_message": (
                    "Generative AI is not configured on the server. "
                    "Dataset calculations and evidence remain available."
                ),
                "ai_usage": {"used": None, "limit": cap, "remaining": None},
            })
            return ChatResponse(**answer)
        if cap <= 0:
            answer.update({
                "ai_status": "disabled",
                "ai_message": (
                    "Generative AI is disabled until a separate monthly chat cap "
                    "is configured for this plan."
                ),
                "ai_usage": {"used": None, "limit": cap, "remaining": None},
            })
            return ChatResponse(**answer)
        if not settings.supabase_service_role_key.strip():
            answer.update({
                "ai_status": "disabled",
                "ai_message": (
                    "Generative AI is disabled because its server-side usage meter "
                    "is not configured."
                ),
                "ai_usage": {"used": None, "limit": cap, "remaining": None},
            })
            return ChatResponse(**answer)

        try:
            ai_usage = _ai_chat_usage_rpc(user["id"], reserve=True)
        except HTTPException as exc:
            logger.warning("AI chat usage metering unavailable (HTTP %s).", exc.status_code)
            answer.update({
                "ai_status": "unavailable",
                "ai_message": (
                    "Generative AI is unavailable because its server-side usage "
                    "meter is not ready. Dataset calculations remain available."
                ),
                "ai_usage": {"used": None, "limit": cap, "remaining": None},
            })
            return ChatResponse(**answer)

        answer["ai_usage"] = {
            "used": int(ai_usage.get("used", 0)),
            "limit": int(ai_usage.get("limit", cap)),
            "remaining": int(ai_usage.get("remaining", 0)),
            "resets_at": ai_usage.get("resets_at"),
        }
        if not ai_usage.get("allowed"):
            answer.update({
                "ai_status": "limit_reached",
                "ai_message": (
                    "The monthly generative chat limit for this plan has been reached. "
                    "Server-calculated answers remain available."
                ),
            })
            return ChatResponse(**answer)

        try:
            answer["ai_explanation"] = generate_explanation(
                request.question,
                build_data_context(frame, answer),
                prior_history,
            )
            answer.update({"ai_status": "available", "ai_message": None})
        except AIProviderError as exc:
            logger.warning("AI chat provider request failed: %s", exc)
            answer.update({
                "ai_status": "error",
                "ai_message": (
                    "The AI provider could not produce an explanation. "
                    "Server-calculated answers remain available."
                ),
            })
        return ChatResponse(**answer)

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc


# ---------------------------------------------------------
# FORECASTING
# ---------------------------------------------------------

@app.post("/api/datasets/{dataset_id}/forecast")
def dataset_forecast(
    dataset_id: str,
    request: ForecastRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        from app.services.forecasting import forecast

        frame, _, _ = _get_worksheet_frame(
            dataset_id,
            user["id"],
            request.worksheet,
        )

        _require_feature(user, "forecasting")
        filtered_frame = _apply_filters(
            frame,
            request.filters,
        )

        return forecast(
            filtered_frame,
            request.date_column,
            request.target_column,
            request.periods,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc


# ---------------------------------------------------------
# AUTOML
# ---------------------------------------------------------

@app.post("/api/datasets/{dataset_id}/automl")
def dataset_automl(
    dataset_id: str,
    request: AutoMLRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    frame = _get_dataset(
        dataset_id,
        user["id"],
    )
    _require_feature(user, "business_analytics")

    try:
        from app.services.automl import train_model

    except ImportError as exc:
        raise HTTPException(
            status_code=503,
            detail=(
                "AutoML is unavailable in this deployment because "
                "the optional scikit-learn dependency is not installed."
            ),
        ) from exc

    try:
        return train_model(
            frame,
            request.task,
            request.target_column,
            request.test_size,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc
