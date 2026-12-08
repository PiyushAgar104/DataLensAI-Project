import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.config import settings
from app.auth import get_current_user
from app import auth_database
from app import main as main_module


client = TestClient(app)


def test_cors_origins_include_configured_frontend(monkeypatch):
    monkeypatch.setattr(settings, "allowed_origins", "https://api.example.test")
    monkeypatch.setattr(settings, "frontend_public_url", "https://app.example.test")

    assert settings.cors_origins == ["https://api.example.test", "https://app.example.test"]


@pytest.fixture(autouse=True)
def authenticated_test_user():
    user = auth_database.create_user(
        "Test User",
        f"test-{uuid.uuid4().hex}@example.com",
        "TestPassword1",
    )
    app.dependency_overrides[get_current_user] = lambda user_id=user["id"]: {"id": user_id}
    yield user


def test_upload_profiles_actual_values():
    response = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.csv", b"category,amount,date\nA,10,2024-01-01\nB,20,2024-01-02\nA,30,2024-01-03\n", "text/csv")},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["rows"] == 3
    assert payload["numeric_summaries"]["amount"]["sum"] == 60
    assert payload["categorical_summaries"]["category"][0]["label"] == "A"


def test_chat_uses_uploaded_dataset():
    upload = client.post("/api/datasets/upload", files={"file": ("data.csv", b"x,y\n1,2\n3,4\n", "text/csv")})
    dataset_id = upload.json()["dataset_id"]
    response = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "What is the average?"})
    assert response.status_code == 200
    assert "x=" in response.json()["answer"]


def test_upload_profiles_missing_and_duplicate_rows():
    dataset = b"category,amount,note\nA,10,x\nB,,y\nB,,y\n"
    response = client.post("/api/datasets/upload", files={"file": ("quality.csv", dataset, "text/csv")})

    assert response.status_code == 200
    profile = response.json()
    assert profile["rows"] == 3
    assert profile["missing_cells"] == 2
    assert profile["duplicate_rows"] == 1
    assert profile["numeric_summaries"]["amount"]["sum"] == 10
    assert any("2 missing cells" in warning for warning in profile["warnings"])


def test_real_csv_profiles_semantic_metrics_and_copilot_prompts():
    dataset = (
        b"order_id,revenue,profit,category,customer_id,order_date\n"
        b"1,100,20,A,C1,2024-01-01\n"
        b"2,120,24,B,C2,2024-02-01\n"
        b"3,110,22,A,C1,2024-03-01\n"
        b"4,130,26,B,C3,2024-04-01\n"
        b"5,140,28,A,C2,2024-05-01\n"
        b"6,1000,500,A,C1,2024-06-01\n"
    )
    upload = client.post("/api/datasets/upload", files={"file": ("sales.csv", dataset, "text/csv")})
    assert upload.status_code == 200
    profile = upload.json()
    dataset_id = profile["dataset_id"]

    assert profile["business_metrics"]["primary_numeric_column"] == "revenue"
    assert profile["business_metrics"]["profit_total"] == 620
    assert profile["business_metrics"]["profit_margin_pct"] == 38.75
    assert profile["business_metrics"]["unique_customers"] == 3
    assert len(profile["time_series"]) == 6
    assert "order_id" not in profile["correlation"]
    assert profile["business_metrics"]["outlier_count"] == 1

    unusual = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "Find unusual transactions"}).json()
    assert "Flagged 1 unusual revenue" in unusual["answer"]
    assert unusual["evidence"][-1]["value"] == [{"row": 7, "value": 1000.0}]

    report = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "Generate business report"}).json()
    assert "revenue=1,600.00" in report["answer"]
    assert "order_id=" not in report["answer"]

    recommendation = client.post(
        f"/api/datasets/{dataset_id}/chat",
        json={"question": "Which category should I focus on?"},
    ).json()
    assert "A leads category (1,350.00)" in recommendation["answer"]
    assert recommendation["evidence"][-1]["value"] == {"B": 250.0}

    latest_month = client.post(
        f"/api/datasets/{dataset_id}/chat",
        json={"question": "Show last month performance"},
    ).json()
    assert "latest observed month is 2024-06" in latest_month["answer"]
    assert "revenue totaling 1,000.00" in latest_month["answer"]

    drop_question = client.post(
        f"/api/datasets/{dataset_id}/chat",
        json={"question": "Why did sales drop?"},
    ).json()
    assert "Monthly revenue increased" in drop_question["answer"]
    assert "2024-05" in drop_question["answer"] and "2024-06" in drop_question["answer"]

    forecast = client.post(
        f"/api/datasets/{dataset_id}/chat",
        json={"question": "Predict next quarter revenue"},
    ).json()
    assert "Linear-trend forecast for revenue" in forecast["answer"]
    assert len(forecast["evidence"][-1]["value"]) == 3


def test_uploaded_same_name_files_survive_dataset_reload():
    first = ("same.csv", b"category,amount\nA,10\n", "text/csv")
    second = ("same.csv", b"category,amount\nB,20\n", "text/csv")
    upload = client.post("/api/datasets/upload", files=[("files", first), ("files", second)])
    assert upload.status_code == 200
    dataset_id = upload.json()["dataset_id"]
    history = client.get("/api/datasets")
    assert history.status_code == 200
    assert any(item["dataset_id"] == dataset_id and len(item["files"]) == 2 for item in history.json())

    main_module.datasets.pop(dataset_id, None)
    restored_profile = client.get(f"/api/datasets/{dataset_id}")
    response = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "What is the total amount?"})

    assert restored_profile.status_code == 200
    assert restored_profile.json()["rows"] == 2
    assert restored_profile.json()["numeric_summaries"]["amount"]["sum"] == 30
    assert response.status_code == 200
    assert "Total amount is 30.00" in response.json()["answer"]


def test_failed_multi_file_upload_cleans_staged_files(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "dataset_storage_dir", str(tmp_path))
    response = client.post(
        "/api/datasets/upload",
        files=[
            ("files", ("valid.csv", b"category,amount\nA,10\n", "text/csv")),
            ("files", ("unsupported.txt", b"not a dataset", "text/plain")),
        ],
    )

    assert response.status_code == 422
    assert not [path for path in tmp_path.rglob("*") if path.is_file()]


def test_remember_me_controls_session_cookie_persistence():
    user = auth_database.create_user(
        "Remember Test",
        f"remember-{uuid.uuid4().hex}@example.com",
        "TestPassword1",
    )
    session_cookie = settings.session_cookie_name

    temporary = client.post(
        "/api/auth/login",
        data={"email": user["email"], "password": "TestPassword1", "remember": "false"},
    )
    persistent = client.post(
        "/api/auth/login",
        data={"email": user["email"], "password": "TestPassword1", "remember": "true"},
    )

    assert temporary.status_code == persistent.status_code == 200
    assert "Max-Age=" not in temporary.headers["set-cookie"]
    assert f"Max-Age={settings.session_ttl_seconds}" in persistent.headers["set-cookie"]
    assert session_cookie in temporary.headers["set-cookie"]


def test_repeated_uploads_are_isolated_and_grouped_insights_are_fresh():
    dataset_a = b"Product,Category,Sales\nLaptop,Electronics,50000\nMobile,Electronics,30000\nChair,Furniture,10000\n"
    dataset_b = b"Employee,Department,Salary\nAmit,IT,25000\nRahul,HR,40000\nPriya,Finance,60000\n"

    upload_a = client.post("/api/datasets/upload", files={"file": ("a.csv", dataset_a, "text/csv")})
    upload_b = client.post("/api/datasets/upload", files={"file": ("b.csv", dataset_b, "text/csv")})
    upload_a_again = client.post("/api/datasets/upload", files={"file": ("a-again.csv", dataset_a, "text/csv")})

    assert upload_a.status_code == upload_b.status_code == upload_a_again.status_code == 200
    profile_a = upload_a.json()
    profile_b = upload_b.json()
    profile_a_again = upload_a_again.json()

    assert len({profile_a["dataset_id"], profile_b["dataset_id"], profile_a_again["dataset_id"]}) == 3
    assert profile_a["columns"][0]["name"] == "Product"
    assert profile_a["grouped_summaries"]["Product"]["Sales"][0]["label"] == "Laptop"
    assert profile_a["grouped_summaries"]["Category"]["Sales"][0]["label"] == "Electronics"
    assert profile_b["columns"][0]["name"] == "Employee"
    assert profile_b["grouped_summaries"]["Employee"]["Salary"][0]["label"] == "Priya"
    assert "Laptop" not in str(profile_b)
    assert "Sales" not in profile_b["numeric_summaries"]
    assert profile_a_again["grouped_summaries"]["Product"]["Sales"][0]["label"] == "Laptop"
    assert upload_b.headers["cache-control"].startswith("no-store")


def test_receipt_requires_verification_and_is_generated_once(monkeypatch):
    monkeypatch.setattr(settings, "admin_token", "test-admin-token")
    payment = client.post(
        "/api/payments",
        data={"plan_name": "Pro Terminal", "amount": "$49", "billing_duration": "Monthly"},
    )
    assert payment.status_code == 200
    reference = payment.json()["reference"]

    pending_status = client.get(f"/api/payments/{reference}/status")
    assert pending_status.json() == {"status": "PENDING", "receipt_number": None}
    assert client.get(f"/api/payments/{reference}/receipt").status_code == 409

    login = client.post("/api/admin/login", data={"admin_password": "test-admin-token"})
    assert login.status_code == 200
    approved = client.post(f"/api/admin/payments/{reference}/approve")
    assert approved.status_code == 200
    receipt_number = approved.json()["receipt_number"]
    assert receipt_number

    verified_status = client.get(f"/api/payments/{reference}/status").json()
    assert verified_status == {"status": "PAID", "receipt_number": receipt_number}
    receipt = client.get(f"/api/payments/{reference}/receipt")
    assert receipt.status_code == 200
    assert receipt_number.encode() in receipt.content
    assert client.post(f"/api/admin/payments/{reference}/approve").status_code == 409


def test_rejected_payment_has_no_receipt_or_acknowledgement(monkeypatch):
    monkeypatch.setattr(settings, "admin_token", "test-admin-token")
    payment = client.post(
        "/api/payments",
        data={"plan_name": "Business Vault", "amount": "$199", "billing_duration": "Monthly"},
    )
    reference = payment.json()["reference"]
    client.post("/api/admin/login", data={"admin_password": "test-admin-token"})
    rejected = client.post(f"/api/admin/payments/{reference}/reject")
    assert rejected.status_code == 200
    assert rejected.json()["receipt_number"] is None
    assert client.get(f"/api/payments/{reference}/receipt").status_code == 409


def test_protected_upload_requires_bearer_token():
    client.cookies.clear()
    app.dependency_overrides.pop(get_current_user, None)
    response = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    assert response.status_code == 401
    app.dependency_overrides[get_current_user] = lambda: {"uid": "test-user"}


def test_invalid_bearer_token_is_rejected(monkeypatch):
    client.cookies.clear()
    monkeypatch.setattr("app.auth_database.get_user_by_session", lambda token: None)
    app.dependency_overrides.pop(get_current_user, None)
    response = client.post(
        "/api/datasets/upload",
        headers={"Authorization": "Bearer definitely-not-a-firebase-token"},
        files={"file": ("sales.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    assert response.status_code == 401
    app.dependency_overrides[get_current_user] = lambda: {"uid": "test-user"}


def test_google_oauth_start_and_state_validation(monkeypatch):
    monkeypatch.setattr(settings, "google_client_id", "local-client-id")
    monkeypatch.setattr(settings, "google_client_secret", "local-test-secret")
    monkeypatch.setattr(settings, "backend_public_url", "http://localhost:8000")
    response = client.get("/api/auth/google/start", follow_redirects=False)
    assert response.status_code == 302
    assert response.headers["location"].startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    assert "redirect_uri=http%3A%2F%2Flocalhost%3A8000%2Fapi%2Fauth%2Fgoogle%2Fcallback" in response.headers["location"]
    assert "datalensai_oauth_state=" in response.headers["set-cookie"]

    invalid_state = client.get(
        "/api/auth/google/callback?code=not-real&state=wrong",
        follow_redirects=False,
    )
    assert invalid_state.status_code == 400


def test_google_oauth_denial_is_reported():
    response = client.get(
        "/api/auth/google/callback?error=access_denied",
        follow_redirects=False,
    )
    assert response.status_code == 400
    assert "not completed" in response.json()["detail"]


def test_dataset_access_is_scoped_to_authenticated_user():
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    dataset_id = upload.json()["dataset_id"]
    another_user = auth_database.create_user(
        "Another User",
        f"another-{uuid.uuid4().hex}@example.com",
        "TestPassword1",
    )
    app.dependency_overrides[get_current_user] = lambda user_id=another_user["id"]: {"id": user_id}
    response = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "What is the average?"})
    history = client.get("/api/datasets")
    profile = client.get(f"/api/datasets/{dataset_id}")
    assert response.status_code == 404
    assert all(item["dataset_id"] != dataset_id for item in history.json())
    assert profile.status_code == 404


def test_five_successful_analyses_are_atomic_and_sixth_is_blocked(authenticated_test_user):
    failed = client.post(
        "/api/datasets/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert failed.status_code in {400, 422}
    assert client.get("/api/account/summary").json()["analysis_credits_used"] == 0

    for expected_remaining in range(4, -1, -1):
        response = client.post(
            "/api/datasets/upload",
            files={"file": (f"dataset-{expected_remaining}.csv", b"category,amount\nA,10\nB,20\n", "text/csv")},
        )
        assert response.status_code == 200
        assert response.json()["analysis_credits_remaining"] == expected_remaining

    blocked = client.post(
        "/api/datasets/upload",
        files={"file": ("sixth.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    assert blocked.status_code == 402
    assert client.get("/api/account/summary").json()["analysis_credits_used"] == 5


def test_manual_upgrade_request_requires_admin_activation(monkeypatch):
    monkeypatch.setattr(settings, "admin_token", "test-admin-token")
    request = client.post("/api/account/upgrade-requests", data={"plan_name": "PRO_TERMINAL"})
    assert request.status_code == 200
    request_id = request.json()["id"]
    client.post("/api/admin/logout")
    assert client.get("/api/admin/upgrade-requests").status_code == 401

    login = client.post("/api/admin/login", data={"admin_password": "test-admin-token"})
    assert login.status_code == 200
    pending = client.get("/api/admin/upgrade-requests?status=PENDING")
    assert pending.status_code == 200
    assert any(item["id"] == request_id for item in pending.json())

    activated = client.post(f"/api/admin/upgrade-requests/{request_id}/activate")
    assert activated.status_code == 200
    assert activated.json()["status"] == "ACTIVE"
    summary = client.get("/api/account/summary").json()
    assert summary["plan_name"] == "PRO_TERMINAL"
    assert summary["analysis_credits_remaining"] == 100
