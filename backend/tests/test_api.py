import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.config import settings
from app.auth import get_current_user
from app import auth_database


client = TestClient(app)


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
    app.dependency_overrides.pop(get_current_user, None)
    response = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    assert response.status_code == 401
    app.dependency_overrides[get_current_user] = lambda: {"uid": "test-user"}


def test_invalid_bearer_token_is_rejected(monkeypatch):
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
    assert response.status_code == 404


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
