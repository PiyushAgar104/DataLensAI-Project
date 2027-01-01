import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app import main as main_module
from app.services.documents import InvoiceConfigurationError, generate_invoice_pdf


client = TestClient(app)
USER_ID = "00000000-0000-0000-0000-000000000001"
PAYMENT_REQUEST_ID = "00000000-0000-0000-0000-000000000099"


def configure_upi(monkeypatch, admin=True):
    monkeypatch.setattr(settings, "upi_id", "merchant@upi")
    monkeypatch.setattr(settings, "upi_payee_name", "DataLensAI")
    monkeypatch.setattr(settings, "upi_qr_image_url", "")
    monkeypatch.setattr(settings, "supabase_service_role_key", "test-service-role-key")
    monkeypatch.setattr(settings, "admin_user_ids", USER_ID if admin else "")


@pytest.mark.parametrize(("plan", "amount"), [("pro", 39900), ("business", 99900)])
def test_payment_request_uses_fixed_server_price_and_is_pending(monkeypatch, plan, amount):
    configure_upi(monkeypatch)
    calls = []

    def create_request(name, payload):
        calls.append((name, payload))
        return {
            "created": True,
            "id": PAYMENT_REQUEST_ID,
            "plan": payload["p_plan"],
            "amount": amount,
            "currency": "INR",
            "status": "pending",
        }

    monkeypatch.setattr(main_module, "_supabase_admin_rpc", create_request)
    response = client.post(
        "/api/subscription/payment-requests",
        data={"plan": plan, "utr": "UPI123456789", "amount": "1", "status": "approved"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "pending"
    assert response.json()["amount"] == amount
    assert calls[0][0] == "datalensai_create_upi_payment_request"
    assert calls[0][1]["p_user_id"] == USER_ID
    assert calls[0][1]["p_plan"] == plan
    assert calls[0][1]["p_utr"] == "UPI123456789"
    assert calls[0][1]["p_evidence_path"] is None


def test_manual_payment_request_requires_checkout_configuration(monkeypatch):
    monkeypatch.setattr(settings, "upi_id", "")
    monkeypatch.setattr(settings, "upi_payee_name", "")
    monkeypatch.setattr(settings, "supabase_service_role_key", "")

    response = client.post(
        "/api/subscription/payment-requests",
        data={"plan": "pro", "utr": "UPI123456789"},
    )

    assert response.status_code == 503


def test_paid_subscription_endpoints_require_authentication():
    app.dependency_overrides.pop(main_module.get_current_user, None)

    response = client.get("/api/subscription/payment-requests")

    assert response.status_code == 401


@pytest.mark.parametrize(
    ("plan", "status", "limit"),
    [
        ("free", "inactive", 5),
        ("pro", "active", 100),
        ("business", "active", 500),
    ],
)
def test_usage_screen_reflects_server_plan_and_monthly_limit(
    monkeypatch, plan, status, limit
):
    monkeypatch.setattr(
        main_module,
        "_supabase_request",
        lambda *_args, **_kwargs: {
            "plan": plan,
            "status": status,
            "usage": 3,
            "limit": limit,
            "remaining": limit - 3,
        },
    )

    response = client.get("/api/account/usage")

    assert response.status_code == 200
    assert response.json()["plan"] == plan
    assert response.json()["limit"] == limit
    assert response.json()["remaining"] == limit - 3


def test_invalid_plan_and_utr_are_rejected(monkeypatch):
    configure_upi(monkeypatch)

    invalid_plan = client.post(
        "/api/subscription/payment-requests",
        data={"plan": "free", "utr": "UPI123456789"},
    )
    invalid_utr = client.post(
        "/api/subscription/payment-requests",
        data={"plan": "pro", "utr": "bad!"},
    )

    assert invalid_plan.status_code == 422
    assert invalid_utr.status_code == 422


def test_payment_history_uses_the_authenticated_user_scope(monkeypatch):
    calls = []

    def scoped_request(endpoint, token, *_args, **_kwargs):
        calls.append((endpoint, token))
        return []

    monkeypatch.setattr(main_module, "_supabase_request", scoped_request)

    response = client.get("/api/subscription/payment-requests")

    assert response.status_code == 200
    assert calls[0][1] == "test-access-token"
    assert "datalensai_upi_payment_requests" in calls[0][0]
    assert "user_id=eq." not in calls[0][0]


def test_duplicate_utr_is_rejected_without_activation(monkeypatch):
    configure_upi(monkeypatch)
    calls = []
    monkeypatch.setattr(
        main_module,
        "_supabase_admin_rpc",
        lambda name, payload: calls.append((name, payload))
        or {"created": False, "reason": "duplicate_utr"},
    )

    response = client.post(
        "/api/subscription/payment-requests",
        data={"plan": "business", "utr": "UPI123456789"},
    )

    assert response.status_code == 409
    assert [name for name, _ in calls] == ["datalensai_create_upi_payment_request"]


def test_screenshot_is_private_and_removed_when_duplicate_utr(monkeypatch):
    configure_upi(monkeypatch)
    storage_calls = []
    rpc_calls = []
    monkeypatch.setattr(
        main_module,
        "_supabase_storage_request",
        lambda path, method, data=None, content_type=None: storage_calls.append(
            (path, method, data, content_type)
        ),
    )
    monkeypatch.setattr(
        main_module,
        "_supabase_admin_rpc",
        lambda name, payload: rpc_calls.append((name, payload))
        or {"created": False, "reason": "duplicate_utr"},
    )

    response = client.post(
        "/api/subscription/payment-requests",
        data={"plan": "pro", "utr": "UPI123456789"},
        files={"screenshot": ("proof.png", b"\x89PNG\r\n\x1a\nproof", "image/png")},
    )

    assert response.status_code == 409
    assert storage_calls[0][1] == "POST"
    assert storage_calls[0][2] == b"\x89PNG\r\n\x1a\nproof"
    assert storage_calls[0][3] == "image/png"
    assert storage_calls[1][1] == "DELETE"
    assert rpc_calls[0][1]["p_evidence_path"] == storage_calls[0][0]
    assert storage_calls[0][0].startswith(f"{USER_ID}/{rpc_calls[0][1]['p_id']}/")


@pytest.mark.parametrize(
    ("filename", "content_type", "content"),
    [
        ("proof.png", "image/png", b"not a png"),
        ("proof.jpg", "image/png", b"\xff\xd8\xffjpeg"),
        ("proof.svg", "image/svg+xml", b"<svg></svg>"),
    ],
)
def test_payment_screenshot_requires_matching_safe_image_type(
    monkeypatch, filename, content_type, content
):
    configure_upi(monkeypatch)
    response = client.post(
        "/api/subscription/payment-requests",
        data={"plan": "pro", "utr": "UPI123456789"},
        files={"screenshot": (filename, content, content_type)},
    )

    assert response.status_code == 422


def test_payment_screenshot_size_is_limited(monkeypatch):
    configure_upi(monkeypatch)
    response = client.post(
        "/api/subscription/payment-requests",
        data={"plan": "pro", "utr": "UPI123456789"},
        files={"screenshot": ("proof.png", b"\x89PNG\r\n\x1a\n" + b"x" * (5 * 1024 * 1024), "image/png")},
    )

    assert response.status_code == 413


@pytest.mark.parametrize("decision", ["approved", "rejected"])
def test_admin_decision_is_recorded_with_authenticated_admin(monkeypatch, decision):
    configure_upi(monkeypatch)
    calls = []
    monkeypatch.setattr(
        main_module,
        "_supabase_admin_rpc",
        lambda name, payload: calls.append((name, payload))
        or {"updated": True, "status": decision, "request_id": PAYMENT_REQUEST_ID},
    )

    response = client.post(
        f"/api/admin/payment-requests/{PAYMENT_REQUEST_ID}/decision",
        json={"decision": decision, "review_note": "Checked against bank record"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == decision
    assert calls[0][0] == "datalensai_review_upi_payment_request"
    assert calls[0][1]["p_admin_user_id"] == USER_ID
    assert calls[0][1]["p_review_note"] == "Checked against bank record"


def test_non_admin_cannot_review_payment_requests(monkeypatch):
    configure_upi(monkeypatch, admin=False)
    monkeypatch.setattr(
        main_module,
        "_supabase_admin_rpc",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("must not review")),
    )

    response = client.post(
        f"/api/admin/payment-requests/{PAYMENT_REQUEST_ID}/decision",
        json={"decision": "approved"},
    )

    assert response.status_code == 403


def test_already_reviewed_payment_cannot_activate_twice(monkeypatch):
    configure_upi(monkeypatch)
    calls = []
    monkeypatch.setattr(
        main_module,
        "_supabase_admin_rpc",
        lambda name, payload: calls.append((name, payload))
        or {"updated": False, "status": "approved", "request_id": PAYMENT_REQUEST_ID},
    )

    response = client.post(
        f"/api/admin/payment-requests/{PAYMENT_REQUEST_ID}/decision",
        json={"decision": "approved"},
    )

    assert response.status_code == 409
    assert calls[0][0] == "datalensai_review_upi_payment_request"


def test_admin_queue_and_evidence_require_admin_allowlist(monkeypatch):
    configure_upi(monkeypatch, admin=False)
    response = client.get("/api/admin/payment-requests")
    evidence = client.get(
        f"/api/admin/payment-requests/{PAYMENT_REQUEST_ID}/evidence"
    )
    assert response.status_code == evidence.status_code == 403


def test_payment_details_expose_only_configured_checkout_information(monkeypatch):
    configure_upi(monkeypatch, admin=False)
    response = client.get("/api/subscription/payment-details")

    assert response.status_code == 200
    assert response.json()["configured"] is True
    assert response.json()["upi_id"] == "merchant@upi"
    assert response.json()["plans"]["pro"]["amount"] == 39900
    assert response.json()["plans"]["business"]["amount"] == 99900


def test_free_plan_cannot_call_premium_backend_endpoint(monkeypatch):
    monkeypatch.setattr(
        main_module,
        "_supabase_request",
        lambda *_args, **_kwargs: {"plan": "free", "status": "inactive"},
    )

    uploaded = client.post(
        "/api/datasets/upload",
        files={"file": ("sample.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    dataset_id = uploaded.json()["dataset_id"]
    response = client.post(
        f"/api/datasets/{dataset_id}/chat",
        json={"question": "Summarize this dataset"},
    )

    assert response.status_code == 403
    assert "requires Pro" in response.json()["detail"]


def test_plan_feature_tiers_are_enforced_server_side(monkeypatch):
    current_plan = {"value": "pro"}
    monkeypatch.setattr(
        main_module,
        "_supabase_request",
        lambda *_args, **_kwargs: {"plan": current_plan["value"]},
    )
    user = {"access_token": "test-access-token"}

    main_module._require_feature(user, "ai_insights")
    main_module._require_feature(user, "forecasting")

    with pytest.raises(HTTPException) as error:
        main_module._require_feature(user, "business_analytics")
    assert error.value.status_code == 403

    current_plan["value"] = "business"
    main_module._require_feature(user, "business_analytics")


def test_monthly_quota_decision_from_database_is_enforced(monkeypatch):
    uploaded = client.post(
        "/api/datasets/upload",
        files={"file": ("sample.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    dataset_id = uploaded.json()["dataset_id"]
    monkeypatch.setattr(
        main_module,
        "_supabase_request",
        lambda *_args, **_kwargs: {
            "allowed": False,
            "plan": "free",
            "usage": 5,
            "limit": 5,
            "remaining": 0,
            "message": "monthly quota reached",
        },
    )

    response = client.post(f"/api/datasets/{dataset_id}/consume")

    assert response.status_code == 403
    assert response.json()["detail"] == "monthly quota reached"


def test_free_plan_cannot_export_or_read_persistent_history(monkeypatch):
    monkeypatch.setattr(
        main_module,
        "_supabase_request",
        lambda *_args, **_kwargs: {"plan": "free", "status": "inactive"},
    )

    history = client.get("/api/account/history")
    export = client.post(
        f"/api/datasets/{USER_ID}/exports",
        json={"kind": "report", "format": "json", "payload": {"rows": 1}},
    )

    assert history.status_code == 403
    assert export.status_code == 403


def test_paid_exports_are_server_generated_and_dataset_scoped(monkeypatch):
    def supabase_request(endpoint, *_args, **_kwargs):
        if "datalensai_get_usage" in endpoint:
            return {"plan": "pro", "status": "active"}
        if "select=dataset_id" in endpoint:
            return [{"dataset_id": USER_ID}]
        if "select=name" in endpoint:
            return [{"name": "sales report"}]
        raise AssertionError(f"Unexpected Supabase request: {endpoint}")

    monkeypatch.setattr(main_module, "_supabase_request", supabase_request)

    json_response = client.post(
        f"/api/datasets/{USER_ID}/exports",
        json={"kind": "report", "format": "json", "payload": {"rows": 1}},
    )
    csv_response = client.post(
        f"/api/datasets/{USER_ID}/exports",
        json={
            "kind": "insights",
            "format": "csv",
            "payload": [{"=HEADER": "heading", "label": "=SUM(A1:A2)", "amount": -15}],
        },
    )

    assert json_response.status_code == 200
    assert json_response.headers["content-type"].startswith("application/json")
    assert json_response.headers["content-disposition"].endswith(
        'filename="datalensai-sales-report-report.json"'
    )
    assert csv_response.status_code == 200
    csv_content = csv_response.content.decode("utf-8-sig")
    assert csv_content.startswith("'=HEADER")
    assert "'=SUM(A1:A2)" in csv_content
    assert ",-15" in csv_content


def test_saved_report_requires_owned_persistent_dataset(monkeypatch):
    calls = []

    def supabase_request(endpoint, *_args, **_kwargs):
        if "datalensai_get_usage" in endpoint:
            return {"plan": "pro", "status": "active"}
        if "select=dataset_id" in endpoint:
            return []
        calls.append(endpoint)
        return {"id": "report-1"}

    monkeypatch.setattr(main_module, "_supabase_request", supabase_request)
    response = client.post(
        "/api/reports/saved",
        json={
            "dataset_id": USER_ID,
            "title": "Quarterly report",
            "report_data": {"rows": 1},
        },
    )

    assert response.status_code == 404
    assert calls == []


def test_paid_owner_can_save_report_for_persistent_dataset(monkeypatch):
    calls = []

    def supabase_request(endpoint, _token, method="GET", payload=None):
        if "datalensai_get_usage" in endpoint:
            return {"plan": "business", "status": "active"}
        if "select=dataset_id" in endpoint:
            return [{"dataset_id": USER_ID}]
        calls.append((endpoint, method, payload))
        return {"id": "report-1", "title": "Quarterly report"}

    monkeypatch.setattr(main_module, "_supabase_request", supabase_request)
    response = client.post(
        "/api/reports/saved",
        json={
            "dataset_id": USER_ID,
            "title": " Quarterly report ",
            "report_data": {"rows": 1},
        },
    )

    assert response.status_code == 200
    assert response.json()["id"] == "report-1"
    assert calls[0][0].endswith("/rpc/datalensai_save_report")
    assert calls[0][2]["p_title"] == "Quarterly report"


def test_invoice_requires_seller_configuration_and_generates_pdf(monkeypatch):
    invoice = {
        "invoice_number": "DL-202701-0000001",
        "amount": 39900,
        "plan": "pro",
        "order_id": None,
        "payment_id": "UPI123456789",
        "payment_request_id": PAYMENT_REQUEST_ID,
        "customer_email": "test@example.com",
        "issued_at": "2027-01-01T00:00:00Z",
    }
    monkeypatch.setattr(settings, "invoice_seller_name", "")
    monkeypatch.setattr(settings, "invoice_seller_address", "")

    with pytest.raises(InvoiceConfigurationError):
        generate_invoice_pdf(invoice)

    monkeypatch.setattr(settings, "invoice_seller_name", "DataLensAI")
    monkeypatch.setattr(settings, "invoice_seller_address", "Pune, India")
    content = generate_invoice_pdf(invoice)
    assert content.startswith(b"%PDF-")


def test_cancel_subscription_requests_period_end_cancellation(monkeypatch):
    calls = []

    def supabase_request(endpoint, *_args, **_kwargs):
        calls.append(endpoint)
        return {
            "plan": "pro",
            "status": "canceling",
            "cancel_at_period_end": True,
            "renews_at": "2027-02-01T00:00:00Z",
        }

    monkeypatch.setattr(main_module, "_supabase_request", supabase_request)
    response = client.post("/api/subscription/cancel")

    assert response.status_code == 200
    assert response.json()["cancel_at_period_end"] is True
    assert "datalensai_cancel_subscription" in calls[0]


def test_analysis_persists_only_sanitized_profile_for_paid_plan(monkeypatch):
    uploaded = client.post(
        "/api/datasets/upload",
        files={"file": ("sample.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    dataset_id = uploaded.json()["dataset_id"]
    calls = []

    def supabase_request(endpoint, _token, method="GET", payload=None):
        calls.append((endpoint, method, payload))
        return {
            "allowed": True,
            "plan": "pro",
            "usage": 1,
            "limit": 100,
            "remaining": 99,
        }

    monkeypatch.setattr(main_module, "_supabase_request", supabase_request)
    response = client.post(f"/api/datasets/{dataset_id}/consume")

    assert response.status_code == 200
    endpoint, method, payload = calls[0]
    profile = payload["p_profile"]
    assert "consume_analysis_with_history" in endpoint
    assert method == "POST"
    assert "preview" not in profile
    assert "filter_options" not in profile
    assert all("sample" not in column for column in profile["columns"])


def test_authenticated_owner_can_download_invoice_pdf(monkeypatch):
    invoice = {
        "invoice_number": "DL-202701-0000001",
        "amount": 39900,
        "plan": "pro",
        "order_id": None,
        "payment_id": "UPI123456789",
        "payment_request_id": PAYMENT_REQUEST_ID,
        "customer_email": "test@example.com",
        "issued_at": "2027-01-01T00:00:00Z",
    }
    monkeypatch.setattr(settings, "invoice_seller_name", "DataLensAI")
    monkeypatch.setattr(settings, "invoice_seller_address", "Pune, India")
    calls = []

    def supabase_request(endpoint, access_token, *_args, **_kwargs):
        calls.append((endpoint, access_token))
        return [invoice]

    monkeypatch.setattr(main_module, "_supabase_request", supabase_request)

    response = client.get("/api/subscription/invoices/DL-202701-0000001/download")

    assert response.status_code == 200
    assert calls[0][1] == "test-access-token"
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF-")
