from typing import Any, Literal
import json
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


def _validate_document_size(value: Any) -> Any:
    if len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) > 2_000_000:
        raise ValueError("JSON document cannot exceed 2 MiB.")
    return value


class ColumnProfile(BaseModel):
    name: str
    type: Literal["numeric", "categorical", "datetime", "boolean", "text"]
    sample: Any = None
    missing: int
    missing_pct: float
    unique: int


class DatasetProfile(BaseModel):
    dataset_id: str
    name: str
    validation_status: Literal["Valid", "Valid with Warnings", "Invalid"] = "Valid"
    rows: int
    columns_count: int
    quality_score: float
    duplicate_rows: int
    missing_cells: int
    columns: list[ColumnProfile]
    numeric_summaries: dict[str, dict[str, float | int | None]]
    categorical_summaries: dict[str, list[dict[str, Any]]]
    grouped_summaries: dict[str, dict[str, list[dict[str, Any]]]]
    time_series: list[dict[str, Any]]
    correlation: dict[str, dict[str, float]]
    preview: list[dict[str, Any]]
    warnings: list[str] = Field(default_factory=list)
    insights: list[dict[str, Any]] = Field(default_factory=list)
    business_metrics: dict[str, Any] = Field(default_factory=dict)
    visualizations: dict[str, Any] = Field(default_factory=dict)
    filter_options: dict[str, list[str]] = Field(default_factory=dict)
    worksheets: list[str] = Field(default_factory=list)
    selected_worksheet: str | None = None


class ChatHistoryMessage(BaseModel):
    sender: Literal["user", "bot", "assistant"]
    text: str = Field(max_length=1000)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    history: list[ChatHistoryMessage] = Field(default_factory=list, max_length=20)
    filters: dict[str, Any] = Field(default_factory=dict)
    worksheet: str | None = None


class ChatResponse(BaseModel):
    answer: str
    evidence: list[dict[str, Any]] = Field(default_factory=list)
    ai_explanation: str | None = None
    ai_status: Literal[
        "disabled",
        "available",
        "limit_reached",
        "error",
        "unavailable",
    ] = "disabled"
    ai_message: str | None = None
    ai_usage: dict[str, Any] | None = None
    chart_recommendation: dict[str, str] | None = None


class AIChatStatusResponse(BaseModel):
    enabled: bool
    reason: Literal[
        "provider_not_configured",
        "monthly_cap_not_configured",
        "usage_meter_not_configured",
        "limit_reached",
    ] | None = None
    plan: Literal["pro", "business"]
    used: int | None = None
    limit: int
    remaining: int | None = None
    resets_at: str | None = None


class ForecastRequest(BaseModel):
    date_column: str | None = None
    target_column: str | None = None
    periods: int = Field(default=6, ge=1, le=52)
    filters: dict[str, Any] = Field(default_factory=dict)
    worksheet: str | None = None


class DatasetFilterRequest(BaseModel):
    filters: dict[str, Any] = Field(default_factory=dict)
    worksheet: str | None = None


class AutoMLRequest(BaseModel):
    task: Literal["classification", "regression", "clustering"]
    target_column: str | None = None
    test_size: float = Field(default=0.2, ge=0.1, le=0.4)


class UpiPaymentDecision(BaseModel):
    decision: Literal["approved", "rejected"]
    review_note: str | None = Field(default=None, max_length=1000)


class SavedReportRequest(BaseModel):
    dataset_id: UUID
    title: str = Field(min_length=1, max_length=160)
    report_data: dict[str, Any]

    @field_validator("title")
    @classmethod
    def nonempty_title(cls, value: str) -> str:
        title = value.strip()
        if not title:
            raise ValueError("Report title cannot be blank.")
        return title

    @field_validator("report_data")
    @classmethod
    def report_document_size(cls, value: dict[str, Any]) -> dict[str, Any]:
        return _validate_document_size(value)


class DatasetExportRequest(BaseModel):
    kind: Literal["report", "insights", "forecast"]
    format: Literal["json", "csv", "pdf"]
    payload: dict[str, Any] | list[Any]

    @field_validator("payload")
    @classmethod
    def export_document_size(cls, value: dict[str, Any] | list[Any]) -> dict[str, Any] | list[Any]:
        return _validate_document_size(value)
