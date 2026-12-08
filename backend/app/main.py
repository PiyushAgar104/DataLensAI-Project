from __future__ import annotations

import time
import uuid
import smtplib
from email.message import EmailMessage
from pathlib import Path
from typing import Any
from sqlite3 import IntegrityError

import pandas as pd
from pymongo.errors import PyMongoError
from fastapi import Cookie, Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app import auth_database
from app.auth import clear_session_cookie, get_current_user, google_callback, google_start, set_session_cookie
from app.schemas import AutoMLRequest, ChatRequest, ChatResponse, DatasetProfile, ForecastRequest
from app.services.analyst import answer_question
from app.services.automl import train_model
from app.services.forecasting import forecast
from app.services.history import record_chat_turn
from app.services.ingestion import read_dataset
from app.services.profiling import profile_frame
from app.services.database import init_database
from app.services.payments import (
    admin_session_is_valid,
    build_receipt_pdf,
    create_admin_session,
    create_payment,
    delete_admin_session,
    get_payment,
    list_payments,
    review_payment as update_payment_status,
)

app = FastAPI(title=settings.app_name, version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
datasets: dict[str, dict[str, Any]] = {}
init_database()
auth_database.init_auth_database()
auth_attempts: dict[str, list[float]] = {}


@app.middleware("http")
async def no_cache_api_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


def _get_dataset(dataset_id: str, user_id: str) -> pd.DataFrame:
    record = datasets.get(dataset_id)
    if record and record["user_id"] == user_id and time.time() - record["created_at"] <= settings.dataset_ttl_seconds:
        return record["frame"]
    if record and record["user_id"] != user_id:
        raise HTTPException(status_code=404, detail="Dataset not found or expired. Upload it again.")
    try:
        stored_files = auth_database.get_dataset_files(dataset_id, user_id)
        if stored_files:
            frames = []
            for stored_file in stored_files:
                path = Path(stored_file["file_path"])
                if not path.is_file():
                    raise HTTPException(status_code=404, detail="Dataset files are unavailable. Upload it again.")
                sheets = read_dataset(stored_file["original_name"], path.read_bytes())
                frame = next((sheet for sheet in sheets.values() if not sheet.empty), None)
                if frame is not None:
                    frames.append(frame)
            if frames:
                frame = pd.concat(frames, ignore_index=True, sort=False)
                datasets[dataset_id] = {"created_at": time.time(), "frame": frame, "user_id": user_id}
                return frame
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    raise HTTPException(status_code=404, detail="Dataset not found or expired. Upload it again.")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _rate_limit(request: Request) -> None:
    now = time.time()
    key = request.client.host if request.client else "unknown"
    recent = [stamp for stamp in auth_attempts.get(key, []) if now - stamp < 60]
    if len(recent) >= 20:
        raise HTTPException(status_code=429, detail="Too many authentication attempts. Try again later.")
    recent.append(now)
    auth_attempts[key] = recent


def _validate_password(password: str) -> None:
    if len(password) < 8 or not any(char.isalpha() for char in password) or not any(char.isdigit() for char in password):
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters and contain a letter and a number.")


@app.post("/api/auth/register")
def register(
    request: Request,
    full_name: str = Form(...),
    email: str = Form(...),
    password: str = Form(...),
) -> Response:
    _rate_limit(request)
    _validate_password(password)
    if not full_name.strip() or "@" not in email:
        raise HTTPException(status_code=422, detail="Full name and a valid email address are required.")
    try:
        user = auth_database.create_user(full_name.strip(), email.strip(), password)
        session = auth_database.create_session(user["id"])
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    response = Response(content='{"authenticated":true}', media_type="application/json")
    set_session_cookie(response, session)
    return response


@app.post("/api/auth/login")
def login(request: Request, email: str = Form(...), password: str = Form(...), remember: bool = Form(True)) -> Response:
    _rate_limit(request)
    try:
        user = auth_database.authenticate_user(email.strip(), password)
        session = auth_database.create_session(user["id"])
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    response = Response(content='{"authenticated":true}', media_type="application/json")
    set_session_cookie(response, session, remember)
    return response


@app.get("/api/auth/me")
def current_user(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return current_user


@app.get("/api/account/summary")
def account_summary(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    try:
        return auth_database.get_account_summary(current_user["id"])
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@app.post("/api/account/upgrade-requests")
def request_upgrade(
    plan_name: str = Form(...),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return auth_database.create_upgrade_request(current_user["id"], plan_name)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/auth/logout")
def logout(request: Request, session_cookie: str | None = Cookie(default=None, alias=settings.session_cookie_name)) -> Response:
    auth_database.delete_session(session_cookie)
    response = Response(content='{"authenticated":false}', media_type="application/json")
    clear_session_cookie(response)
    return response


@app.post("/api/auth/forgot-password")
def forgot_password(request: Request, email: str = Form(...)) -> dict[str, str]:
    _rate_limit(request)
    try:
        result = auth_database.create_reset_token(email.strip())
        if result and settings.smtp_host and settings.smtp_from_email:
            token, address = result
            message = EmailMessage()
            message["Subject"] = "Reset your DataLensAI password"
            message["From"] = settings.smtp_from_email
            message["To"] = address
            message.set_content(f"Reset your password: {settings.frontend_public_url}/?reset_token={token}")
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
                smtp.starttls()
                if settings.smtp_username and settings.smtp_password:
                    smtp.login(settings.smtp_username, settings.smtp_password)
                smtp.send_message(message)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"message": "If an account exists for this email, reset instructions have been sent."}


@app.post("/api/auth/reset-password")
def reset_password(token: str = Form(...), password: str = Form(...)) -> dict[str, str]:
    _validate_password(password)
    try:
        auth_database.reset_password(token, password)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"message": "Password updated successfully."}


@app.get("/api/auth/google/start")
def google_oauth_start() -> Response:
    return google_start()


@app.get("/api/auth/google/callback")
async def google_oauth_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> Response:
    return await google_callback(code, state, request.cookies.get("datalensai_oauth_state"), error)


@app.post("/api/payments")
async def submit_payment(
    customer_name: str | None = Form(default=None),
    customer_email: str | None = Form(default=None),
    plan_name: str = Form(...),
    amount: str = Form(...),
    billing_duration: str = Form("Monthly"),
    transaction_reference: str | None = Form(default=None),
    screenshot: UploadFile | None = File(None),
) -> dict:
    image = await screenshot.read() if screenshot else None
    try:
        return create_payment(customer_name, customer_email, plan_name, amount, billing_duration, transaction_reference, screenshot.filename if screenshot else None, image)
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="This UPI transaction reference has already been submitted.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/api/payments/config")
def payment_config() -> dict[str, str | None]:
    return {"merchant_upi_id": settings.merchant_upi_id}


@app.get("/api/payments/{reference}/status")
def payment_status(reference: str) -> dict[str, str | None]:
    payment = get_payment(reference)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment submission not found.")
    return {
        "status": payment["status"],
        "receipt_number": payment["receipt_number"] if payment["status"] == "PAID" else None,
    }


def _require_admin(admin_session: str | None) -> None:
    if not settings.admin_token or not admin_session_is_valid(admin_session):
        raise HTTPException(status_code=401, detail="Admin authorization required.")


@app.get("/api/admin/payments")
def admin_payment_list(status: str | None = None, admin_session: str | None = Cookie(default=None)) -> list[dict]:
    _require_admin(admin_session)
    if status and status not in {"PENDING", "PAID", "REJECTED"}:
        raise HTTPException(status_code=400, detail="Unknown payment status.")
    return list_payments(status)


@app.get("/api/admin/upgrade-requests")
def admin_upgrade_requests(status: str | None = None, admin_session: str | None = Cookie(default=None)) -> list[dict[str, Any]]:
    _require_admin(admin_session)
    if status and status not in {"PENDING", "ACTIVE", "REJECTED"}:
        raise HTTPException(status_code=400, detail="Unknown upgrade request status.")
    return auth_database.list_all_upgrade_requests(status)


@app.post("/api/admin/upgrade-requests/{request_id}/{decision}")
def review_upgrade_request(request_id: str, decision: str, admin_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    _require_admin(admin_session)
    try:
        return auth_database.review_upgrade_request(request_id, decision, "admin")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.post("/api/admin/payments/{reference}/{decision}")
def review_payment(reference: str, decision: str, admin_session: str | None = Cookie(default=None)) -> dict:
    _require_admin(admin_session)
    try:
        return update_payment_status(reference, decision, "admin")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.post("/api/admin/login")
def admin_login(admin_password: str = Form(...)) -> Response:
    if not settings.admin_token or admin_password != settings.admin_token:
        raise HTTPException(status_code=401, detail="Invalid admin credentials.")
    response = Response(content='{"authenticated":true}', media_type="application/json")
    response.set_cookie("admin_session", create_admin_session(), httponly=True, samesite="lax", secure=False, max_age=settings.admin_session_ttl_seconds)
    return response


@app.post("/api/admin/logout")
def admin_logout(admin_session: str | None = Cookie(default=None)) -> Response:
    delete_admin_session(admin_session)
    response = Response(content='{"authenticated":false}', media_type="application/json")
    response.delete_cookie("admin_session")
    return response


@app.get("/api/admin/session")
def admin_session(admin_session: str | None = Cookie(default=None)) -> dict[str, bool]:
    return {"authenticated": bool(settings.admin_token and admin_session_is_valid(admin_session))}


@app.get("/api/admin/payments/{reference}/screenshot")
def payment_screenshot(reference: str, admin_session: str | None = Cookie(default=None)) -> Response:
    _require_admin(admin_session)
    payment = get_payment(reference)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment submission not found.")
    screenshot_path = payment.get("screenshot_path")
    if not screenshot_path:
        raise HTTPException(status_code=404, detail="No screenshot was submitted.")
    from pathlib import Path
    path = Path(screenshot_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Screenshot file is unavailable.")
    media_type = "image/jpeg" if path.suffix.lower() in {".jpg", ".jpeg"} else f"image/{path.suffix.lower().lstrip('.')}"
    return Response(content=path.read_bytes(), media_type=media_type)


@app.get("/api/payments/{reference}/receipt")
def payment_receipt(reference: str) -> Response:
    payment = get_payment(reference)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment submission not found.")
    if payment["status"] != "PAID" or not payment["receipt_number"]:
        raise HTTPException(status_code=409, detail="Receipt is available only after successful payment verification.")
    return Response(content=build_receipt_pdf(payment, "PAID"), media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{payment["receipt_number"]}.pdf"'})


@app.post("/api/datasets/upload", response_model=DatasetProfile)
async def upload_dataset(
    files: list[UploadFile] = File(default=[]),
    file: UploadFile | None = File(default=None),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> DatasetProfile:
    user_id = current_user.get("id") or current_user.get("uid")
    if not user_id:
        raise HTTPException(status_code=401, detail="Authenticated user identity is missing.")
    selected_files = list(files)
    if file is not None:
        selected_files.append(file)
    if not selected_files:
        raise HTTPException(status_code=422, detail="Select at least one file to upload.")
    if len(selected_files) > 5:
        raise HTTPException(status_code=413, detail="Upload limit exceeded. You can upload a maximum of 5 files at a time.")
    persisted_files = []
    try:
        frames = []
        names = []
        dataset_id = str(uuid.uuid4())
        total_bytes = 0
        for selected_file in selected_files:
            data = await selected_file.read()
            total_bytes += len(data)
            if total_bytes > settings.max_upload_bytes:
                raise HTTPException(status_code=413, detail="The upload batch exceeds the configured 50 MB limit.")
            sheets = read_dataset(selected_file.filename or "dataset", data)
            frame = next((sheet for sheet in sheets.values() if not sheet.empty), None)
            if frame is None:
                raise ValueError(f"{selected_file.filename or 'Dataset'} contains no non-empty sheet.")
            frames.append(frame)
            original_name = Path(selected_file.filename or "dataset").name
            names.append(original_name)
            storage_dir = Path(settings.dataset_storage_dir) / user_id / dataset_id
            storage_dir.mkdir(parents=True, exist_ok=True)
            stored_path = storage_dir / f"{len(persisted_files)}-{original_name}"
            persisted_files.append((str(stored_path), original_name))
            stored_path.write_bytes(data)
        frame = pd.concat(frames, ignore_index=True, sort=False)
        profile = profile_frame(dataset_id, ", ".join(names), frame)
        try:
            account = auth_database.consume_analysis_credit(user_id)
        except auth_database.CreditLimitError as exc:
            for path, _ in persisted_files:
                Path(path).unlink(missing_ok=True)
            raise HTTPException(status_code=402, detail=str(exc)) from exc
        except ValueError as exc:
            for path, _ in persisted_files:
                Path(path).unlink(missing_ok=True)
            raise HTTPException(status_code=401, detail=str(exc)) from exc
        try:
            auth_database.save_dataset(dataset_id, user_id, ", ".join(names), persisted_files)
        except Exception:
            auth_database.refund_analysis_credit(user_id)
            for path, _ in persisted_files:
                Path(path).unlink(missing_ok=True)
            raise
        datasets[dataset_id] = {"created_at": time.time(), "frame": frame, "user_id": user_id}
        profile.analysis_credits_remaining = account["analysis_credits_remaining"]
        profile.plan_name = account["plan_name"]
        return profile
    except HTTPException:
        for path, _ in persisted_files:
            Path(path).unlink(missing_ok=True)
        raise
    except ValueError as exc:
        for path, _ in persisted_files:
            Path(path).unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception:
        for path, _ in persisted_files:
            Path(path).unlink(missing_ok=True)
        raise


@app.get("/api/datasets")
def dataset_history(current_user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    user_id = current_user.get("id") or current_user.get("uid")
    if not user_id:
        raise HTTPException(status_code=401, detail="Authenticated user identity is missing.")
    return auth_database.list_user_datasets(user_id)


@app.get("/api/datasets/{dataset_id}", response_model=DatasetProfile)
def dataset_profile(dataset_id: str, current_user: dict[str, Any] = Depends(get_current_user)) -> DatasetProfile:
    user_id = current_user.get("id") or current_user.get("uid")
    if not user_id:
        raise HTTPException(status_code=401, detail="Authenticated user identity is missing.")
    info = auth_database.get_dataset_info(dataset_id, user_id)
    if not info:
        raise HTTPException(status_code=404, detail="Dataset not found or expired.")
    return profile_frame(dataset_id, info["name"], _get_dataset(dataset_id, user_id))


@app.post("/api/datasets/{dataset_id}/chat", response_model=ChatResponse)
def dataset_chat(dataset_id: str, request: ChatRequest, current_user: dict[str, Any] = Depends(get_current_user)) -> ChatResponse:
    user_id = current_user.get("id") or current_user.get("uid")
    answer = answer_question(_get_dataset(dataset_id, user_id), request.question, request.history)
    try:
        record_chat_turn(user_id, dataset_id, request.question, answer)
    except (PyMongoError, ImportError) as exc:
        if settings.mongodb_url:
            raise HTTPException(status_code=503, detail="MongoDB chat history is unavailable.") from exc
    return ChatResponse(**answer)


@app.post("/api/datasets/{dataset_id}/forecast")
def dataset_forecast(dataset_id: str, request: ForecastRequest, current_user: dict[str, Any] = Depends(get_current_user)) -> dict:
    try:
        return forecast(_get_dataset(dataset_id, current_user.get("id") or current_user.get("uid")), request.date_column, request.target_column, request.periods)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/datasets/{dataset_id}/automl")
def dataset_automl(dataset_id: str, request: AutoMLRequest, current_user: dict[str, Any] = Depends(get_current_user)) -> dict:
    try:
        return train_model(_get_dataset(dataset_id, current_user.get("id") or current_user.get("uid")), request.task, request.target_column, request.test_size)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
