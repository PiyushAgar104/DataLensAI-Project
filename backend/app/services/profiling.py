from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
import re

from app.schemas import ColumnProfile, DatasetProfile

_IDENTIFIER_COLUMN = re.compile(r"(?:^|[^a-z0-9])(?:id|key|identifier|index|row number)(?:$|[^a-z0-9])", re.I)
_REVENUE_COLUMN = re.compile(r"revenue|turnover|gross.?income", re.I)
_PROFIT_COLUMN = re.compile(r"profit|net.?income|earnings?", re.I)


def _json_value(value: Any) -> Any:
    if value is None or pd.isna(value):
        return None
    if isinstance(value, (np.integer, np.floating)):
        return value.item()
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat()
    return value


def _detect_type(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    parsed = pd.to_datetime(series, format="mixed", errors="coerce")
    if len(series) and parsed.notna().mean() >= 0.8:
        return "datetime"
    if series.nunique(dropna=True) <= min(50, max(10, len(series) // 5)):
        return "categorical"
    return "text"


def _clean_frame(frame: pd.DataFrame) -> pd.DataFrame:
    cleaned = frame.copy()
    cleaned.columns = [str(column).strip() or f"column_{index + 1}" for index, column in enumerate(cleaned.columns)]
    for column in cleaned.columns:
        if cleaned[column].dtype == "object":
            cleaned[column] = cleaned[column].map(
                lambda value: np.nan
                if isinstance(value, str) and not value.strip()
                else value.strip()
                if isinstance(value, str)
                else value
            )
    return cleaned


def _primary_numeric_column(columns: list[Any]) -> Any | None:
    measures = [column for column in columns if not _IDENTIFIER_COLUMN.search(str(column))]
    for pattern in (_REVENUE_COLUMN, re.compile(r"sales", re.I), re.compile(r"amount|total", re.I)):
        match = next((column for column in measures if pattern.search(str(column))), None)
        if match is not None:
            return match
    return measures[0] if measures else None


def profile_frame(dataset_id: str, name: str, frame: pd.DataFrame) -> DatasetProfile:
    frame = _clean_frame(frame)
    rows, columns_count = frame.shape
    duplicate_rows = int(frame.duplicated().sum())
    missing_cells = int(frame.isna().sum().sum())
    total_cells = max(rows * columns_count, 1)
    quality_score = round(max(0.0, 100 * (1 - (missing_cells + duplicate_rows) / total_cells)), 2)

    columns: list[ColumnProfile] = []
    numeric_summaries: dict[str, dict[str, float | int | None]] = {}
    categorical_summaries: dict[str, list[dict[str, Any]]] = {}
    grouped_summaries: dict[str, dict[str, list[dict[str, Any]]]] = {}
    datetime_columns: list[str] = []
    numeric_columns: list[str] = []

    for column in frame.columns:
        series = frame[column]
        detected_type = _detect_type(series)
        columns.append(
            ColumnProfile(
                name=str(column),
                type=detected_type,
                sample=_json_value(series.dropna().iloc[0]) if not series.dropna().empty else None,
                missing=int(series.isna().sum()),
                missing_pct=round(float(series.isna().mean() * 100), 2) if rows else 0,
                unique=int(series.nunique(dropna=True)),
            )
        )
        if detected_type == "numeric":
            numeric_columns.append(column)
            summary = series.describe()
            numeric_summaries[str(column)] = {
                **{key: _json_value(summary.get(key)) for key in ("count", "mean", "std", "min", "25%", "50%", "75%", "max")},
                "sum": _json_value(series.sum()),
            }
        elif detected_type == "categorical":
            counts = series.value_counts(dropna=True).head(10)
            categorical_summaries[str(column)] = [
                {"label": _json_value(label), "count": int(count), "percentage": round(float(count / max(rows, 1) * 100), 2)}
                for label, count in counts.items()
            ]
        elif detected_type == "datetime":
            datetime_columns.append(column)

    for categorical_column in categorical_summaries:
        for numeric_column in numeric_columns:
            grouped = (
                pd.DataFrame({
                    "label": frame[categorical_column],
                    "value": pd.to_numeric(frame[numeric_column], errors="coerce"),
                })
                .dropna(subset=["label", "value"])
                .groupby("label", as_index=False)
                .agg(total=("value", "sum"), mean=("value", "mean"), count=("value", "size"))
                .sort_values("total", ascending=False)
                .head(10)
            )
            grouped_summaries.setdefault(str(categorical_column), {})[str(numeric_column)] = [
                {
                    "label": _json_value(row.label),
                    "total": _json_value(row.total),
                    "mean": _json_value(row.mean),
                    "count": int(row.count),
                }
                for row in grouped.itertuples(index=False)
            ]

    time_series: list[dict[str, Any]] = []
    primary_numeric = _primary_numeric_column(numeric_columns)
    if datetime_columns and primary_numeric:
        date_column, value_column = datetime_columns[0], primary_numeric
        dates = pd.to_datetime(frame[date_column], format="mixed", errors="coerce")
        values = pd.to_numeric(frame[value_column], errors="coerce")
        grouped = pd.DataFrame({"date": dates, "value": values}).dropna().groupby("date", as_index=False)["value"].sum()
        time_series = [{"date": date.isoformat(), "value": _json_value(value)} for date, value in grouped.tail(100).itertuples(index=False)]

    metric_numeric_columns = [column for column in numeric_columns if not _IDENTIFIER_COLUMN.search(str(column))]
    correlation = {
        str(row): {str(column): round(float(value), 6) for column, value in values.items() if pd.notna(value)}
        for row, values in frame[metric_numeric_columns].corr().iterrows()
    } if len(metric_numeric_columns) >= 2 else {}

    preview = [
        {str(column): _json_value(value) for column, value in row.items()}
        for row in frame.head(10).to_dict(orient="index").values()
    ]
    filter_options = {
        str(column): sorted(str(value) for value in frame[column].dropna().unique()[:100])
        for column in frame.columns
        if column not in numeric_columns and column not in datetime_columns and frame[column].nunique(dropna=True) <= 100
    }
    histograms: dict[str, list[dict[str, Any]]] = {}
    for column in numeric_columns[:4]:
        values = pd.to_numeric(frame[column], errors="coerce").dropna()
        if len(values) >= 2:
            counts, edges = np.histogram(values.to_numpy(dtype=float), bins=min(10, max(3, int(np.sqrt(len(values))))))
            histograms[str(column)] = [
                {
                    "label": f"{edges[index]:,.2f}–{edges[index + 1]:,.2f}",
                    "count": int(counts[index]),
                    "start": _json_value(edges[index]),
                    "end": _json_value(edges[index + 1]),
                }
                for index in range(len(counts))
            ]

    warnings: list[str] = []
    if missing_cells:
        warnings.append(f"{missing_cells} missing cells detected.")
    if duplicate_rows:
        warnings.append(f"{duplicate_rows} duplicate rows detected.")
    for column in frame.columns:
        series = frame[column]
        if series.isna().all():
            warnings.append(f"Column '{column}' is empty.")
        values = series.dropna()
        if values.empty:
            continue
        if re.search(r"date|time", str(column), re.I):
            parsed_dates = pd.to_datetime(values, format="mixed", errors="coerce")
            invalid_count = int(parsed_dates.isna().sum())
            if invalid_count:
                warnings.append(
                    f"Column '{column}' contains {invalid_count} value(s) that could not be parsed as dates."
                )
        else:
            parsed_numbers = pd.to_numeric(values, errors="coerce")
            invalid_count = int(parsed_numbers.isna().sum())
            numeric_name = re.search(
                r"amount|price|cost|revenue|sales|profit|quantity|units?|count|total|balance|salary|age|year",
                str(column),
                re.I,
            )
            if invalid_count and (numeric_name or parsed_numbers.notna().any()):
                warnings.append(
                    f"Column '{column}' contains {invalid_count} value(s) that could not be parsed as numbers."
                )
    if not numeric_columns:
        warnings.append("No numeric columns are available for numeric analytics.")

    insights: list[dict[str, Any]] = []
    business_metrics: dict[str, Any] = {
        "primary_numeric_column": str(primary_numeric) if primary_numeric is not None else None,
    }
    profit_column = next((
        column for column in metric_numeric_columns
        if _PROFIT_COLUMN.search(str(column)) and not re.search(r"margin|rate|percent|pct", str(column), re.I)
    ), None)
    revenue_column = next((column for column in metric_numeric_columns if _REVENUE_COLUMN.search(str(column))), None)
    if revenue_column is None:
        revenue_column = next((column for column in metric_numeric_columns if re.search(r"sales", str(column), re.I)), None)
    if revenue_column:
        business_metrics["revenue_column"] = str(revenue_column)
    customer_column = next((column for column in frame.columns if re.search(r"customer|client|user|account", str(column), re.I)), None)
    order_column = next((
        column for column in frame.columns
        if re.search(r"(?:order|transaction|invoice)[ _-]?(?:id|number|no)\b", str(column), re.I)
    ), None)
    quantity_column = next((
        column for column in metric_numeric_columns
        if re.search(r"quantity|units?[_ -]?(?:sold|ordered)?$|(?:items?|products?)[_ -]?sold", str(column), re.I)
    ), None)
    region_column = next((column for column in frame.columns if re.search(r"region|country|state|city|territory", str(column), re.I)), None)
    category_column = next((column for column in frame.columns if re.search(r"category|product|item|department", str(column), re.I)), None)
    product_column = next((column for column in frame.columns if re.search(r"product|item|sku", str(column), re.I)), None)
    scatter_data: dict[str, Any] = {}
    if len(metric_numeric_columns) >= 2:
        x_column = revenue_column if revenue_column in metric_numeric_columns else metric_numeric_columns[0]
        y_column = profit_column if profit_column in metric_numeric_columns and profit_column != x_column else next(
            column for column in metric_numeric_columns if column != x_column
        )
        sample = frame[[x_column, y_column]].apply(pd.to_numeric, errors="coerce").dropna().head(150)
        scatter_data = {
            "x_column": str(x_column),
            "y_column": str(y_column),
            "points": [
                {"x": _json_value(row[x_column]), "y": _json_value(row[y_column])}
                for _, row in sample.iterrows()
            ],
        }

    stacked_data: dict[str, Any] = {}
    if region_column and category_column and primary_numeric and region_column != category_column:
        grouped = (
            pd.DataFrame({
                "region": frame[region_column].astype(str),
                "category": frame[category_column].astype(str),
                "value": pd.to_numeric(frame[primary_numeric], errors="coerce"),
            })
            .dropna(subset=["value"])
            .groupby(["region", "category"], as_index=False)["value"]
            .sum()
            .sort_values("value", ascending=False)
            .head(60)
        )
        stacked_data = {
            "region_column": str(region_column),
            "category_column": str(category_column),
            "value_column": str(primary_numeric),
            "items": [
                {"region": row.region, "category": row.category, "value": _json_value(row.value)}
                for row in grouped.itertuples(index=False)
            ],
        }
    total_orders = int(frame[order_column].nunique(dropna=True)) if order_column else None
    if total_orders is not None:
        business_metrics.update({"order_column": str(order_column), "total_orders": total_orders})
    if quantity_column:
        business_metrics.update({
            "quantity_column": str(quantity_column),
            "units_sold": _json_value(pd.to_numeric(frame[quantity_column], errors="coerce").sum()),
        })

    if datetime_columns and revenue_column:
        dates = pd.to_datetime(frame[datetime_columns[0]], format="mixed", errors="coerce")
        revenues = pd.to_numeric(frame[revenue_column], errors="coerce")
        monthly = (
            pd.DataFrame({"period": dates.dt.to_period("M"), "value": revenues})
            .dropna()
            .groupby("period")["value"]
            .sum()
            .sort_index()
        )
        if len(monthly) >= 2 and monthly.index[-1].ordinal - monthly.index[-2].ordinal == 1 and monthly.iloc[-2] != 0:
            period_change = float((monthly.iloc[-1] - monthly.iloc[-2]) / abs(monthly.iloc[-2]) * 100)
            business_metrics.update({"period_change_pct": round(period_change, 2)})
            insights.append({
                "category": "Trend analysis",
                "title": f"{revenue_column} changed {period_change:+.2f}% month over month",
                "explanation": f"The latest observed month ({monthly.index[-1]}) totaled {monthly.iloc[-1]:,.2f}, compared with {monthly.iloc[-2]:,.2f} in {monthly.index[-2]}.",
                "metric": {"column": str(revenue_column), "value": round(period_change, 2), "unit": "percent"},
                "importance": "Medium",
                "action": "Review the records and business context for these two periods before attributing the change to a specific cause.",
            })

    if total_orders is not None and revenue_column and total_orders:
        revenue_total = float(pd.to_numeric(frame[revenue_column], errors="coerce").sum())
        business_metrics["average_order_value"] = _json_value(revenue_total / total_orders)
    if primary_numeric:
        total = float(pd.to_numeric(frame[primary_numeric], errors="coerce").sum())
        average = float(pd.to_numeric(frame[primary_numeric], errors="coerce").mean())
        business_metrics.update({"total": _json_value(total), "average": _json_value(average)})
        if category_column:
            grouped = grouped_summaries.get(str(category_column), {}).get(str(primary_numeric), [])
            if grouped:
                top = grouped[0]
                share = round(float(top["total"]) / total * 100, 2) if total else 0
                insights.append({
                    "category": "Product performance",
                    "title": f"{top['label']} is the strongest contributor",
                    "explanation": f"{top['label']} generated {share}% of {primary_numeric} ({top['total']:,.2f}). This is the leading contributor in the uploaded data.",
                    "metric": {"column": str(primary_numeric), "value": top["total"], "share_pct": share},
                    "importance": "High" if share >= 50 else "Medium",
                    "action": f"Review {top['label']} inventory, pricing, and promotion before expanding lower-performing items.",
                })
        if len(numeric_columns) and len(frame) >= 4:
            values = pd.to_numeric(frame[primary_numeric], errors="coerce").dropna()
            if len(values) >= 4:
                q1, q3 = values.quantile([0.25, 0.75])
                outliers = int(((values < q1 - 1.5 * (q3 - q1)) | (values > q3 + 1.5 * (q3 - q1))).sum())
                business_metrics["outlier_count"] = outliers
                if outliers:
                    insights.append({
                        "category": "Anomalies & risks",
                        "title": f"{outliers} unusual {primary_numeric} value(s) detected",
                        "explanation": "A small number of records sit well outside the normal range and may affect averages or business decisions.",
                        "metric": {"column": str(primary_numeric), "value": outliers},
                        "importance": "Medium",
                        "action": "Review the flagged records for data-entry errors, exceptional transactions, or genuine one-off events.",
                    })
    if profit_column:
        profit_total = float(pd.to_numeric(frame[profit_column], errors="coerce").sum())
        business_metrics.update({"profit_column": str(profit_column), "profit_total": _json_value(profit_total)})
        if revenue_column and revenue_column != profit_column:
            revenue_total = float(pd.to_numeric(frame[revenue_column], errors="coerce").sum())
            margin = round(profit_total / revenue_total * 100, 2) if revenue_total else None
            business_metrics.update({
                "revenue_column": str(revenue_column),
                "revenue_total": _json_value(revenue_total),
                "profit_margin_pct": margin,
            })
        else:
            margin = None
        if margin is not None:
            insights.append({
                "category": "Profitability",
                "title": f"Profit margin is {margin}%",
                "explanation": f"{profit_column} totals {profit_total:,.2f} against {revenue_column} of {revenue_total:,.2f}.",
                "metric": {"column": str(profit_column), "value": profit_total, "margin_pct": margin},
                "importance": "High" if margin < 10 else "Informational",
                "action": "Compare margin by product or category before changing prices or discounts.",
            })
        if product_column:
            grouped_profit = (
                pd.DataFrame({
                    "label": frame[product_column],
                    "value": pd.to_numeric(frame[profit_column], errors="coerce"),
                })
                .dropna()
                .groupby("label")["value"]
                .sum()
                .sort_values(ascending=False)
            )
            if not grouped_profit.empty:
                best_product, best_profit = grouped_profit.index[0], float(grouped_profit.iloc[0])
                insights.append({
                    "category": "Product performance",
                    "title": f"{best_product} generated the highest {profit_column}",
                    "explanation": f"{best_product} contributed {best_profit:,.2f} in {profit_column}, calculated across its uploaded records.",
                    "metric": {"column": str(profit_column), "value": best_profit, "group": str(best_product)},
                    "importance": "Medium",
                    "action": "Review this product's performance alongside its revenue, costs, and availability before making portfolio decisions.",
                })
    if customer_column:
        unique_customers = int(frame[customer_column].nunique(dropna=True))
        business_metrics.update({"customer_column": str(customer_column), "unique_customers": unique_customers})
        insights.append({
            "category": "Customer behaviour",
            "title": f"{unique_customers:,} unique customers identified",
            "explanation": f"The dataset contains {unique_customers:,} distinct values in {customer_column}.",
            "metric": {"column": str(customer_column), "value": unique_customers},
            "importance": "Informational",
            "action": "Use this field for repeat-purchase and customer-value analysis when order history is available.",
        })
    if region_column and primary_numeric:
        grouped = grouped_summaries.get(str(region_column), {}).get(str(primary_numeric), [])
        if grouped:
            insights.append({
                "category": "Regional performance",
                "title": f"{grouped[0]['label']} leads by {primary_numeric}",
                "explanation": f"{grouped[0]['label']} has the largest grouped total at {grouped[0]['total']:,.2f}.",
                "metric": {"column": str(region_column), "value": grouped[0]["label"], "total": grouped[0]["total"]},
                "importance": "Medium",
                "action": "Compare the leading and trailing regions for distribution, demand, and growth opportunities.",
            })
            region_totals = (
                pd.DataFrame({
                    "label": frame[region_column],
                    "value": pd.to_numeric(frame[primary_numeric], errors="coerce"),
                })
                .dropna()
                .groupby("label")["value"]
                .sum()
                .sort_values()
            )
            if len(region_totals) > 1:
                lowest_region, lowest_total = region_totals.index[0], float(region_totals.iloc[0])
                insights.append({
                    "category": "Regional performance",
                    "title": f"{lowest_region} has the lowest observed {primary_numeric}",
                    "explanation": f"{lowest_region} totals {lowest_total:,.2f} in {primary_numeric}, the lowest grouped value in this dataset.",
                    "metric": {"column": str(primary_numeric), "value": lowest_total, "region": str(lowest_region)},
                    "importance": "Medium",
                    "action": "Check record coverage and local context before treating the lowest observed total as an underperformance.",
                })
    if missing_cells or duplicate_rows:
        insights.append({
            "category": "Data quality",
            "title": "Data quality needs attention",
            "explanation": f"The file contains {missing_cells:,} missing cells and {duplicate_rows:,} duplicate rows.",
            "metric": {"missing_cells": missing_cells, "duplicate_rows": duplicate_rows, "quality_score": quality_score},
            "importance": "High" if quality_score < 90 else "Medium",
            "action": "Clean or validate affected records before using the results for financial or operational decisions.",
        })

    return DatasetProfile(
        dataset_id=dataset_id,
        name=name,
        validation_status="Valid with Warnings" if warnings else "Valid",
        rows=rows,
        columns_count=columns_count,
        quality_score=quality_score,
        duplicate_rows=duplicate_rows,
        missing_cells=missing_cells,
        columns=columns,
        numeric_summaries=numeric_summaries,
        categorical_summaries=categorical_summaries,
        grouped_summaries=grouped_summaries,
        time_series=time_series,
        correlation=correlation,
        preview=preview,
        warnings=warnings,
        insights=insights,
        business_metrics=business_metrics,
        visualizations={
            "histograms": histograms,
            "scatter": scatter_data,
            "stacked": stacked_data,
        },
        filter_options=filter_options,
    )
