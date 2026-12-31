import builtins
from io import BytesIO
import uuid

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app import main as main_module


client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_datasets():
    main_module.datasets.clear()
    yield
    main_module.datasets.clear()


def upload(filename="sales.csv", content=b"category,amount\nA,10\nB,20\n"):
    return client.post(
        "/api/datasets/upload",
        files={"file": (filename, content, "text/csv")},
    )


def test_health_and_cors():
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    preflight = client.options(
        "/api/datasets/upload",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_upload_without_login_profiles_actual_values():
    response = upload(
        "sales.csv",
        b"category,amount,date\nA,10,2024-01-01\nB,20,2024-01-02\nA,30,2024-01-03\n",
    )

    assert response.status_code == 200
    profile = response.json()
    assert profile["rows"] == 3
    assert profile["columns_count"] == 3
    assert profile["numeric_summaries"]["amount"]["sum"] == 60
    assert profile["categorical_summaries"]["category"][0]["label"] == "A"
    assert profile["dataset_id"] in main_module.datasets
    assert response.headers["cache-control"].startswith("no-store")


def test_excel_analysis_exposes_and_profiles_selected_worksheets():
    workbook = BytesIO()
    with pd.ExcelWriter(workbook, engine="openpyxl") as writer:
        pd.DataFrame({"Product": ["A", "B"], "Revenue": [120, 80]}).to_excel(
            writer, sheet_name="Sales_Data", index=False,
        )
        pd.DataFrame({"Product": ["A"], "Unit_Cost": [30]}).to_excel(
            writer, sheet_name="Product_Master", index=False,
        )
        pd.DataFrame({"Metric": ["Revenue"]}).to_excel(
            writer, sheet_name="Metric_Guide", index=False,
        )

    response = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.xlsx", workbook.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )

    assert response.status_code == 200
    profile = response.json()
    assert profile["rows"] == 2
    assert [column["name"] for column in profile["columns"]] == ["Product", "Revenue"]
    assert profile["numeric_summaries"]["Revenue"]["sum"] == 200
    assert profile["worksheets"] == ["Sales_Data", "Product_Master", "Metric_Guide"]
    assert profile["selected_worksheet"] == "Sales_Data"

    selected = client.post(
        f"/api/datasets/{profile['dataset_id']}/profile",
        json={"worksheet": "Product_Master"},
    )
    assert selected.status_code == 200
    assert selected.json()["rows"] == 1
    assert selected.json()["numeric_summaries"]["Unit_Cost"]["sum"] == 30

    invalid_sheet = client.post(
        f"/api/datasets/{profile['dataset_id']}/profile",
        json={"worksheet": "Missing_Sheet"},
    )
    assert invalid_sheet.status_code == 422
    assert "not present" in invalid_sheet.json()["detail"]


def test_profile_filters_are_applied_to_uploaded_rows():
    response = upload(
        "regional_sales.csv",
        b"Product,Region,Revenue,Date\n"
        b"A,North,100,2024-01-01\n"
        b"B,South,200,2024-01-02\n"
        b"C,North,300,2024-02-01\n",
    )
    dataset_id = response.json()["dataset_id"]

    filtered = client.post(
        f"/api/datasets/{dataset_id}/profile",
        json={"filters": {"Region": "North", "Date": {"start": "2024-02-01", "end": "2024-02-01"}}},
    )

    assert filtered.status_code == 200
    assert filtered.json()["rows"] == 1
    assert filtered.json()["numeric_summaries"]["Revenue"]["sum"] == 300


def test_utf8_bom_mixed_dates_and_copilot_use_uploaded_data():
    dataset = (
        b"\xef\xbb\xbforder_id,revenue,order_date\n"
        b"1,10,2025-01-02\n"
        b"2,20,01/03/2025\n"
        b"3,5,2025-02-01\n"
        b"4,15,02/03/2025\n"
    )
    response = upload("mixed_dates.csv", dataset)

    assert response.status_code == 200
    profile = response.json()
    assert [column["name"] for column in profile["columns"]] == ["order_id", "revenue", "order_date"]
    assert next(column for column in profile["columns"] if column["name"] == "order_date")["type"] == "datetime"
    assert len(profile["time_series"]) == 4

    answer = client.post(
        f"/api/datasets/{profile['dataset_id']}/chat",
        json={"question": "Show monthly sales trends"},
    ).json()
    assert "2025-01=30.00" in answer["answer"]
    assert "2025-02=20.00" in answer["answer"]


def test_missing_values_duplicates_and_grouped_metrics_are_real():
    response = upload(
        "quality.csv",
        b"Product,Region,Revenue,Profit,Customer_ID,Note\nA,North,100,20,C1,x\nB,South,,15,C2,y\nB,South,,15,C2,y\n",
    )

    assert response.status_code == 200
    profile = response.json()
    assert profile["rows"] == 3
    assert profile["missing_cells"] == 2
    assert profile["duplicate_rows"] == 1
    assert profile["numeric_summaries"]["Revenue"]["sum"] == 100
    assert profile["business_metrics"]["profit_total"] == 50
    assert profile["business_metrics"]["unique_customers"] == 2
    assert profile["grouped_summaries"]["Product"]["Revenue"][0]["label"] == "A"
    assert any("2 missing cells" in warning for warning in profile["warnings"])


def test_copilot_answers_from_current_dataset_and_returns_evidence():
    response = upload(
        "sales.csv",
        b"order_id,revenue,profit,product,region,date\n"
        b"1,100,20,A,North,2024-01-01\n"
        b"2,200,80,B,South,2024-02-01\n"
        b"3,150,30,A,North,2024-03-01\n",
    )
    dataset_id = response.json()["dataset_id"]

    total = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "What is total revenue?"})
    leader = client.post(f"/api/datasets/{dataset_id}/chat", json={"question": "Which product generated the highest revenue?"})

    assert total.status_code == leader.status_code == 200
    assert "450.00" in total.json()["answer"]
    assert "B" in leader.json()["answer"]
    assert total.json()["evidence"]
    assert leader.json()["evidence"]


def test_forecast_uses_uploaded_dataset():
    response = upload(
        "trend.csv",
        b"date,revenue\n2024-01-01,10\n2024-02-01,20\n2024-03-01,30\n2024-04-01,40\n",
    )
    dataset_id = response.json()["dataset_id"]
    forecast = client.post(
        f"/api/datasets/{dataset_id}/forecast",
        json={"date_column": "date", "target_column": "revenue", "periods": 2},
    )

    assert forecast.status_code == 200
    assert forecast.json()["target_column"] == "revenue"
    assert len(forecast.json()["forecast"]) == 2


def test_separate_uploads_have_distinct_isolated_profiles():
    first = upload("first.csv", b"Product,Sales\nLaptop,50\nMobile,30\n")
    second = upload("second.csv", b"Department,Salary\nIT,25000\nHR,40000\n")

    assert first.status_code == second.status_code == 200
    first_profile = first.json()
    second_profile = second.json()
    assert first_profile["dataset_id"] != second_profile["dataset_id"]
    assert first_profile["grouped_summaries"]["Product"]["Sales"][0]["label"] == "Laptop"
    assert second_profile["grouped_summaries"]["Department"]["Salary"][0]["label"] == "HR"
    assert "Product" not in second_profile["grouped_summaries"]


@pytest.mark.parametrize(
    ("filename", "content", "message"),
    [
        ("empty.csv", b"", "empty"),
        ("header_only.csv", b"order_id,revenue\n", "no non-empty data"),
        ("invalid.txt", b"not a dataset", "Unsupported file type"),
    ],
)
def test_invalid_uploads_return_clear_validation_errors(filename, content, message):
    response = upload(filename, content)

    assert response.status_code == 422
    assert message.lower() in response.json()["detail"].lower()
    assert not main_module.datasets


def test_upload_rejects_files_over_configured_limit(monkeypatch):
    monkeypatch.setattr(settings, "max_upload_bytes", 8)

    response = upload("large.csv", b"column\n123456789\n")

    assert response.status_code == 413
    assert "configured file size limit" in response.json()["detail"]
    assert not main_module.datasets


def test_upload_rejects_mismatched_mime_type_and_workbook_contents():
    response = client.post(
        "/api/datasets/upload",
        files={"file": ("sales.xlsx", b"category,amount\nA,10\n", "text/csv")},
    )

    assert response.status_code == 422
    assert "does not match" in response.json()["detail"]
    assert not main_module.datasets


def test_expired_or_unknown_dataset_is_unavailable(monkeypatch):
    response = upload()
    dataset_id = response.json()["dataset_id"]
    main_module.datasets.pop(dataset_id)

    unavailable = client.post(
        f"/api/datasets/{dataset_id}/chat",
        json={"question": "What is the total amount?"},
    )
    random_id = client.post(
        f"/api/datasets/{uuid.uuid4()}/chat",
        json={"question": "What is the total amount?"},
    )

    assert unavailable.status_code == random_id.status_code == 404
    assert "upload it again" in unavailable.json()["detail"].lower()


def test_removed_account_and_history_routes_are_not_exposed():
    assert client.get("/api/auth/me").status_code == 404
    assert client.get("/api/account/summary").status_code == 404
    assert client.get("/api/datasets").status_code == 404
    assert client.get("/api/datasets/any-dataset").status_code == 404


def test_optional_pdf_dependency_returns_service_unavailable(monkeypatch):
    original_import = builtins.__import__

    def without_pdfplumber(name, *args, **kwargs):
        if name == "pdfplumber":
            raise ModuleNotFoundError("No module named 'pdfplumber'", name="pdfplumber")
        return original_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", without_pdfplumber)
    response = client.post(
        "/api/datasets/upload",
        files={"file": ("table.pdf", b"%PDF-1.7", "application/pdf")},
    )

    assert response.status_code == 503
    assert "optional pdfplumber dependency" in response.json()["detail"]


def test_optional_automl_dependency_returns_service_unavailable(monkeypatch):
    uploaded = upload("ml.csv", b"feature,target\n1,10\n2,20\n")
    dataset_id = uploaded.json()["dataset_id"]
    original_import = builtins.__import__

    def without_sklearn(name, *args, **kwargs):
        if name == "sklearn" or name.startswith("sklearn."):
            raise ModuleNotFoundError("No module named 'sklearn'", name="sklearn")
        return original_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", without_sklearn)
    response = client.post(
        f"/api/datasets/{dataset_id}/automl",
        json={"task": "regression", "target_column": "target"},
    )

    assert response.status_code == 503
    assert "optional scikit-learn dependency" in response.json()["detail"]


def test_automl_remains_available_with_optional_dependencies_installed():
    pytest.importorskip("sklearn")
    rows = "\n".join(f"{value},{value * 3 + 2}" for value in range(1, 21))
    uploaded = upload("ml.csv", f"feature,target\n{rows}\n".encode())
    dataset_id = uploaded.json()["dataset_id"]

    response = client.post(
        f"/api/datasets/{dataset_id}/automl",
        json={"task": "regression", "target_column": "target"},
    )

    assert response.status_code == 200
    assert response.json()["rows_train"] == 16
    assert response.json()["rows_test"] == 4
    assert "rmse" in response.json()["metrics"]
