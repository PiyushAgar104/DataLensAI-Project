import uuid

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.config import settings
from app.auth import get_current_user
from fastapi.security import HTTPAuthorizationCredentials
from app import auth_database
from app import main as main_module


client = TestClient(app)


def test_cors_origins_include_configured_frontend(monkeypatch):
    monkeypatch.setattr(settings, "allowed_origins", "https://app.example.test,https://preview.example.test")

    assert settings.cors_origins == ["https://app.example.test", "https://preview.example.test"]


@pytest.fixture(autouse=True)
def authenticated_test_user(monkeypatch):
    user = {
        "id": str(uuid.uuid4()),
        "email": f"test-{uuid.uuid4().hex}@example.com",
        "full_name": "Test User",
        "auth_provider": "email",
        "access_token": "test-access-token",
    }
    store = {"datasets": {}, "files": {}, "history": []}

    def upload_storage_file(_token, path, content, _content_type):
        store["files"][path] = content

    def download_storage_file(_token, path):
        return store["files"][path]

    def delete_storage_files(_token, paths):
        for path in paths:
            store["files"].pop(path, None)

    def save_dataset(dataset_id, user_id, name, files, _token):
        store["datasets"][dataset_id] = {
            "id": dataset_id,
            "user_id": user_id,
            "name": name,
            "created_at": "2025-01-01T00:00:00+00:00",
            "files": files,
        }

    def delete_dataset(dataset_id, user_id, _token):
        record = store["datasets"].get(dataset_id)
        if record and record["user_id"] == user_id:
            del store["datasets"][dataset_id]

    def get_dataset_files(dataset_id, user_id, _token):
        record = store["datasets"].get(dataset_id)
        if not record or record["user_id"] != user_id:
            return []
        return record["files"]

    def get_dataset_info(dataset_id, user_id, _token):
        record = store["datasets"].get(dataset_id)
        return record if record and record["user_id"] == user_id else None

    def list_user_datasets(user_id, _token):
        return [
            {
                "dataset_id": record["id"],
                "name": record["name"],
                "created_at": record["created_at"],
                "files": [item["original_name"] for item in record["files"]],
            }
            for record in store["datasets"].values()
            if record["user_id"] == user_id
        ]

    def record_analysis_history(user_id, dataset_id, event_type, question, answer, _token):
        store["history"].append({
            "user_id": user_id,
            "dataset_id": dataset_id,
            "event_type": event_type,
            "question": question,
            "answer": answer,
        })

    monkeypatch.setattr(auth_database, "upload_storage_file", upload_storage_file)
    monkeypatch.setattr(auth_database, "download_storage_file", download_storage_file)
    monkeypatch.setattr(auth_database, "delete_storage_files", delete_storage_files)
    monkeypatch.setattr(auth_database, "save_dataset", save_dataset)
    monkeypatch.setattr(auth_database, "delete_dataset", delete_dataset)
    monkeypatch.setattr(auth_database, "get_dataset_files", get_dataset_files)
    monkeypatch.setattr(auth_database, "get_dataset_info", get_dataset_info)
    monkeypatch.setattr(auth_database, "list_user_datasets", list_user_datasets)
    monkeypatch.setattr(auth_database, "record_analysis_history", record_analysis_history)
    monkeypatch.setattr(
        auth_database,
        "get_account_summary",
        lambda current_user: {
            "id": current_user["id"],
            "email": current_user["email"],
            "full_name": current_user["full_name"],
            "created_at": "2025-01-01T00:00:00+00:00",
            "auth_provider": "email",
            "dataset_count": len(store["datasets"]),
        },
    )
    app.dependency_overrides[get_current_user] = lambda: user
    yield {"user": user, "store": store}
    app.dependency_overrides.pop(get_current_user, None)
    main_module.datasets.clear()


def test_upload_profiles_actual_values(authenticated_test_user):
    response = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.csv", b"category,amount,date\nA,10,2024-01-01\nB,20,2024-01-02\nA,30,2024-01-03\n", "text/csv")},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["rows"] == 3
    assert payload["numeric_summaries"]["amount"]["sum"] == 60
    assert payload["categorical_summaries"]["category"][0]["label"] == "A"
    stored = authenticated_test_user["store"]["datasets"][payload["dataset_id"]]
    assert authenticated_test_user["store"]["files"][stored["files"][0]["storage_path"]].startswith(b"category,amount")
    assert authenticated_test_user["store"]["history"][0]["event_type"] == "dataset_upload"


def test_utf8_bom_and_mixed_date_formats_are_profiled_and_trended():
    dataset = (
        b"\xef\xbb\xbforder_id,revenue,order_date\n"
        b"1,10,2025-01-02\n"
        b"2,20,01/03/2025\n"
        b"3,5,2025-02-01\n"
        b"4,15,02/03/2025\n"
    )
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("mixed_dates.csv", dataset, "text/csv")},
    )

    assert upload.status_code == 200
    profile = upload.json()
    assert [column["name"] for column in profile["columns"]] == ["order_id", "revenue", "order_date"]
    assert next(column for column in profile["columns"] if column["name"] == "order_date")["type"] == "datetime"
    assert len(profile["time_series"]) == 4

    trend = client.post(
        f"/api/datasets/{profile['dataset_id']}/chat",
        json={"question": "Show monthly sales trends"},
    ).json()
    assert "2025-01=30.00" in trend["answer"]
    assert "2025-02=20.00" in trend["answer"]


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


def test_failed_multi_file_upload_cleans_stored_objects(authenticated_test_user):
    response = client.post(
        "/api/datasets/upload",
        files=[
            ("files", ("valid.csv", b"category,amount\nA,10\n", "text/csv")),
            ("files", ("unsupported.txt", b"not a dataset", "text/plain")),
        ],
    )

    assert response.status_code == 422
    assert authenticated_test_user["store"]["files"] == {}
    assert authenticated_test_user["store"]["datasets"] == {}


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


def test_protected_upload_requires_bearer_token():
    app.dependency_overrides.pop(get_current_user, None)
    response = client.get("/api/auth/me")
    assert response.status_code == 401


def test_invalid_bearer_token_is_rejected(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_publishable_key", "test-publishable-key")
    monkeypatch.setattr(
        "app.auth.httpx.get",
        lambda *_args, **_kwargs: httpx.Response(401, json={"message": "invalid token"}),
    )
    app.dependency_overrides.pop(get_current_user, None)
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer definitely-not-a-valid-token"},
    )
    assert response.status_code == 401


def test_supabase_access_token_is_verified_with_auth_service(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_publishable_key", "test-publishable-key")
    captured = {}

    def get_user(url, headers, timeout):
        captured.update({"url": url, "headers": headers, "timeout": timeout})
        return httpx.Response(200, json={
            "id": "test-user-id",
            "email": "verified@example.test",
            "user_metadata": {"full_name": "Verified User"},
            "app_metadata": {"provider": "email"},
            "created_at": "2025-01-01T00:00:00Z",
        })

    monkeypatch.setattr("app.auth.httpx.get", get_user)
    result = get_current_user(HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials="verified-access-token",
    ))

    assert result["id"] == "test-user-id"
    assert result["full_name"] == "Verified User"
    assert result["access_token"] == "verified-access-token"
    assert captured["url"] == "https://example.supabase.co/auth/v1/user"
    assert captured["headers"]["apikey"] == "test-publishable-key"
    assert captured["headers"]["Authorization"] == "Bearer verified-access-token"


def test_supabase_rest_requests_use_publishable_key_and_user_token(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_publishable_key", "test-publishable-key")
    captured = {}

    def request(method, url, headers, json, content, timeout):
        captured.update({
            "method": method,
            "url": url,
            "headers": headers,
            "json": json,
            "content": content,
            "timeout": timeout,
        })
        return httpx.Response(200, json=[{"id": "dataset-id"}])

    monkeypatch.setattr("app.auth_database.httpx.request", request)
    result = auth_database._request(
        "/rest/v1/datasets",
        "user-access-token",
        "POST",
        json={"user_id": "owner-id"},
    )

    assert result == [{"id": "dataset-id"}]
    assert captured["method"] == "POST"
    assert captured["url"] == "https://example.supabase.co/rest/v1/datasets"
    assert captured["headers"]["apikey"] == "test-publishable-key"
    assert captured["headers"]["Authorization"] == "Bearer user-access-token"


def test_supabase_storage_is_not_used_without_configuration(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", None)
    monkeypatch.setattr(settings, "supabase_publishable_key", None)

    with pytest.raises(RuntimeError, match="Supabase database and storage are not configured"):
        auth_database._request("/rest/v1/datasets", "user-token")


def test_dataset_access_is_scoped_to_authenticated_user():
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.csv", b"category,amount\nA,10\n", "text/csv")},
    )
    dataset_id = upload.json()["dataset_id"]
    another_user = {
        "id": str(uuid.uuid4()),
        "email": "another@example.test",
        "full_name": "Another User",
        "auth_provider": "email",
        "access_token": "another-access-token",
    }
    app.dependency_overrides[get_current_user] = lambda: another_user
    response = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "What is the average?"})
    history = client.get("/api/datasets")
    profile = client.get(f"/api/datasets/{dataset_id}")
    assert response.status_code == 404
    assert all(item["dataset_id"] != dataset_id for item in history.json())
    assert profile.status_code == 404
