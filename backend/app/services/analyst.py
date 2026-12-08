from __future__ import annotations

import re
from typing import Any

import pandas as pd

from app.services.analytics import dataset_metrics


_METRIC_WORDS = {
    "revenue": r"revenue|sales|turnover|income",
    "profit": r"profit|margin",
    "quantity": r"quantity|units|volume",
    "orders": r"order|orders|transaction|count",
}
_GROUP_WORDS = {
    "product": r"product|item|sku",
    "category": r"categor|department|class",
    "region": r"region|country|state|city|territory|area",
    "customer": r"customer|client|account|user",
    "segment": r"segment|cohort|tier",
}
_IDENTIFIER_COLUMN = re.compile(r"(?:^|[^a-z0-9])(?:id|key|identifier|index|row number)(?:$|[^a-z0-9])", re.I)


def _columns(frame: pd.DataFrame, pattern: str) -> list[str]:
    return [str(column) for column in frame.columns if re.search(pattern, str(column), re.I)]


def _numeric_columns(frame: pd.DataFrame) -> list[str]:
    return [
        str(column)
        for column in frame.select_dtypes(include="number").columns
        if not _IDENTIFIER_COLUMN.search(str(column))
    ]


def _date_columns(frame: pd.DataFrame) -> list[str]:
    found = []
    for column in frame.columns:
        if pd.api.types.is_datetime64_any_dtype(frame[column]):
            found.append(str(column))
            continue
        if re.search(r"date|time|month|year", str(column), re.I):
            parsed = pd.to_datetime(frame[column], format="mixed", errors="coerce")
            if parsed.notna().mean() >= 0.6:
                found.append(str(column))
    return found


def _monthly_totals(frame: pd.DataFrame, date_column: str, metric: str) -> pd.Series:
    dates = pd.to_datetime(frame[date_column], format="mixed", errors="coerce")
    values = pd.to_numeric(frame[metric], errors="coerce")
    return (
        pd.DataFrame({"period": dates.dt.to_period("M"), "value": values})
        .dropna()
        .groupby("period")["value"]
        .sum()
        .sort_index()
    )


def _choose_metric(frame: pd.DataFrame, question: str) -> str | None:
    numeric = _numeric_columns(frame)
    for key, pattern in _METRIC_WORDS.items():
        if re.search(pattern, question, re.I):
            match = [column for column in numeric if re.search(pattern, column, re.I)]
            if match:
                return match[0]
            if key == "orders" and re.search(r"\bhow many\b|\bnumber of\b|\bcount of\b|\border count\b|\btransaction count\b", question, re.I):
                return None
    return numeric[0] if numeric else None


def _choose_group(frame: pd.DataFrame, question: str) -> str | None:
    for _, pattern in _GROUP_WORDS.items():
        match = _columns(frame, pattern)
        if match and re.search(pattern, question, re.I):
            return match[0]
    for pattern in _GROUP_WORDS.values():
        match = _columns(frame, pattern)
        if match:
            return match[0]
    categorical = frame.select_dtypes(exclude="number").columns
    return str(categorical[0]) if len(categorical) else None


def _money(value: float) -> str:
    return f"{value:,.2f}"


def _evidence(metric: str, value: Any, **extra: Any) -> dict[str, Any]:
    return {"metric": metric, "value": value, **extra}


def _history_context(history: list[dict[str, str]] | None) -> tuple[str | None, list[dict[str, Any]]]:
    if not history:
        return None, []
    for item in reversed(history):
        if item.get("sender") == "bot":
            return item.get("text"), item.get("evidence") or []
    return None, []


def answer_question(frame: pd.DataFrame, question: str, history: list[dict[str, str]] | None = None) -> dict[str, Any]:
    frame = frame.copy()
    metrics = dataset_metrics(frame)
    text = " ".join(question.lower().strip().split())
    previous_answer, previous_evidence = _history_context(history)
    evidence: list[dict[str, Any]] = [_evidence("rows", metrics["rows"]), _evidence("columns", metrics["columns"])]

    if text in {"why", "why?", "explain the previous result", "can you explain the previous result"} or "previous result" in text:
        if previous_answer:
            return {
                "answer": f"The previous result was: {previous_answer} The figures were calculated from the current uploaded dataset; this does not prove causation without additional business context.",
                "evidence": previous_evidence or evidence,
            }
        return {"answer": "There is no previous analytical result in this conversation to explain.", "evidence": evidence}

    if "show the numbers" in text or text in {"numbers", "show numbers"}:
        if previous_evidence:
            return {"answer": "Here are the supporting values from the previous result: " + "; ".join(f"{item.get('metric')}: {item.get('value')}" for item in previous_evidence), "evidence": previous_evidence}
        return {"answer": "Ask a data question first and I will show the supporting values.", "evidence": evidence}

    if "missing" in text:
        value = metrics["missing_cells"]
        evidence.append(_evidence("missing_cells", value))
        return {"answer": f"There are {value:,} missing cells across {metrics['rows']:,} rows. This is a data-quality fact; the affected columns should be reviewed before using the results for decisions.", "evidence": evidence}

    if "duplicate" in text:
        value = metrics["duplicate_rows"]
        evidence.append(_evidence("duplicate_rows", value))
        return {"answer": f"I found {value:,} duplicate rows in the uploaded dataset. Remove or confirm them before interpreting totals if each row is expected to represent a unique record.", "evidence": evidence}

    if "column" in text or "field" in text or "schema" in text:
        fields = [str(column) for column in frame.columns]
        evidence.append(_evidence("fields", fields))
        return {"answer": "The uploaded dataset contains these fields: " + ", ".join(fields) + ".", "evidence": evidence}

    if re.search(r"\boutlier|unusual|anomal|spike", text):
        metric = _choose_metric(frame, text)
        if not metric:
            return {"answer": "Unusual-value detection needs a numeric measure in the uploaded dataset.", "evidence": evidence}
        values = pd.to_numeric(frame[metric], errors="coerce").dropna()
        if len(values) < 4:
            return {"answer": f"I need at least four valid {metric} values to apply the 1.5×IQR outlier check.", "evidence": evidence}
        q1, q3 = values.quantile([0.25, 0.75])
        spread = q3 - q1
        lower, upper = float(q1 - 1.5 * spread), float(q3 + 1.5 * spread)
        positions = [index for index, value in enumerate(values) if value < lower or value > upper]
        found = [{"row": int(index + 2), "value": float(values.iloc[index])} for index in positions[:10]]
        evidence.extend([
            _evidence("outlier_count", len(positions), numeric_column=metric),
            _evidence("iqr_bounds", {"lower": lower, "upper": upper}, numeric_column=metric),
            _evidence("sample_outliers", found),
        ])
        if not positions:
            return {"answer": f"No {metric} values exceeded the 1.5×IQR bounds ({_money(lower)} to {_money(upper)}).", "evidence": evidence}
        rows = ", ".join(f"row {item['row']} ({_money(item['value'])})" for item in found)
        return {
            "answer": f"Flagged {len(positions)} unusual {metric} record(s) using the 1.5×IQR rule; examples: {rows}. This flags statistical extremes, not confirmed errors.",
            "evidence": evidence,
        }

    if "business report" in text or "overall business performance" in text or "overall performance" in text:
        numeric = _numeric_columns(frame)
        totals = {
            column: float(pd.to_numeric(frame[column], errors="coerce").sum())
            for column in numeric
        }
        evidence.extend([
            _evidence("numeric_totals", totals),
            _evidence("missing_cells", metrics["missing_cells"]),
            _evidence("duplicate_rows", metrics["duplicate_rows"]),
        ])
        summary = (
            ", ".join(f"{key}={_money(value)}" for key, value in totals.items())
            if totals else "not available"
        )
        return {
            "answer": (
                f"Dataset report: {metrics['rows']:,} records, {metrics['columns']:,} fields; "
                f"numeric totals: {summary}. Data quality: {metrics['missing_cells']:,} missing cells "
                f"and {metrics['duplicate_rows']:,} duplicate rows. These are descriptive statistics, "
                "not causal conclusions."
            ),
            "evidence": evidence,
        }

    if "forecast" in text or "predict" in text:
        dates = _date_columns(frame)
        metric = _choose_metric(frame, text)
        if not dates or not metric:
            return {"answer": "Forecasting needs a usable date column and a numeric measure in the uploaded data.", "evidence": evidence}
        try:
            from app.services.forecasting import forecast

            result = forecast(frame, dates[0], metric, 3 if "quarter" in text else 6)
        except ValueError as exc:
            return {"answer": str(exc), "evidence": evidence}
        forecast_values = result["forecast"]
        evidence.append(_evidence(
            "forecast",
            forecast_values,
            date_column=result["date_column"],
            numeric_column=result["target_column"],
            frequency=result["frequency"],
        ))
        rendered = ", ".join(
            f"{item['date'][:10]}={_money(item['value'])}" for item in forecast_values
        )
        return {
            "answer": f"{result['method']} forecast for {metric} ({result['frequency']} periods): {rendered}. Prediction intervals are included in the evidence; this is a statistical projection, not a guarantee.",
            "evidence": evidence,
        }

    if ("best and worst month" in text or "best month" in text or "worst month" in text):
        date_column = _date_columns(frame)
        metric = _choose_metric(frame, text)
        if not date_column or not metric:
            return {"answer": "I need both a date column and a numeric measure to compare months.", "evidence": evidence}
        grouped = _monthly_totals(frame, date_column[0], metric)
        if grouped.empty:
            return {"answer": "There are no valid monthly values to compare.", "evidence": evidence}
        best, worst = grouped.idxmax(), grouped.idxmin()
        evidence.append(_evidence("best_month", float(grouped.max()), period=str(best), numeric_column=metric))
        evidence.append(_evidence("worst_month", float(grouped.min()), period=str(worst), numeric_column=metric))
        return {"answer": f"{best} was the strongest month at {_money(grouped.max())}; {worst} was the weakest at {_money(grouped.min())}. This is a comparison, not proof of why the difference occurred.", "evidence": evidence}

    if "last month" in text or "latest month" in text:
        date_column = _date_columns(frame)
        metric = _choose_metric(frame, text)
        if not date_column or not metric:
            return {"answer": "Latest-month performance needs a usable date column and a numeric measure.", "evidence": evidence}
        monthly = _monthly_totals(frame, date_column[0], metric)
        if monthly.empty:
            return {"answer": "No valid dated numeric records were available for the latest month.", "evidence": evidence}
        period, value = monthly.index[-1], float(monthly.iloc[-1])
        evidence.append(_evidence("latest_month_total", value, period=str(period), numeric_column=metric))
        return {"answer": f"The latest observed month is {period}, with {metric} totaling {_money(value)}. This reports the latest month present in the dataset, not necessarily the previous calendar month.", "evidence": evidence}

    if "monthly" in text or "month" in text or "trend" in text:
        date_column = _date_columns(frame)
        metric = _choose_metric(frame, text)
        if not date_column or not metric:
            return {"answer": "I cannot calculate a monthly trend because the dataset needs a usable date column and a numeric measure such as sales or revenue.", "evidence": evidence}
        trend = _monthly_totals(frame, date_column[0], metric)
        values = {str(period): float(value) for period, value in trend.items()}
        evidence.append(_evidence("monthly_totals", values, date_column=date_column[0], numeric_column=metric))
        if not values:
            return {"answer": "No valid dated numeric records were available for a monthly trend.", "evidence": evidence}
        return {"answer": f"Monthly {metric} totals are: " + ", ".join(f"{period}={_money(value)}" for period, value in values.items()) + ".", "evidence": evidence}

    if "average order value" in text or re.search(r"\baov\b", text):
        metric = _choose_metric(frame, "revenue")
        if not metric:
            return {"answer": "Average order value is unavailable because no revenue-like numeric column was detected.", "evidence": evidence}
        order_columns = _columns(frame, r"order.?id|transaction.?id")
        denominator = frame[order_columns[0]].nunique(dropna=True) if order_columns else len(frame)
        total = pd.to_numeric(frame[metric], errors="coerce").sum()
        value = float(total / denominator) if denominator else 0.0
        evidence.extend([_evidence("revenue_column", metric), _evidence("revenue_total", float(total)), _evidence("order_count", int(denominator))])
        return {"answer": f"Average order value is {_money(value)}, calculated as {_money(total)} of {metric} divided by {denominator:,} orders.", "evidence": evidence}

    if "low profitability" in text or "profitability" in text or "profit margin" in text:
        profit = [column for column in _numeric_columns(frame) if re.search(_METRIC_WORDS["profit"], column, re.I)]
        revenue = [column for column in _numeric_columns(frame) if re.search(_METRIC_WORDS["revenue"], column, re.I)]
        group = _choose_group(frame, text)
        if not profit or not revenue or not group:
            return {"answer": "Profitability analysis is unavailable because the dataset needs profit, revenue, and a grouping field.", "evidence": evidence}
        temp = pd.DataFrame({group: frame[group], "_profit": pd.to_numeric(frame[profit[0]], errors="coerce"), "_revenue": pd.to_numeric(frame[revenue[0]], errors="coerce")}).dropna()
        grouped = temp.groupby(group)[["_profit", "_revenue"]].sum()
        grouped["margin"] = grouped["_profit"] / grouped["_revenue"].replace(0, pd.NA) * 100
        grouped = grouped.dropna(subset=["margin"]).sort_values("margin")
        values = {str(index): float(row["margin"]) for index, row in grouped.head(5).iterrows()}
        evidence.append(_evidence("lowest_margins", values, group_column=group))
        return {"answer": f"The lowest observed profitability by {group} is: " + ", ".join(f"{key}={value:.2f}%" for key, value in values.items()) + ".", "evidence": evidence}

    if "opportunit" in text or "recommend three" in text or "improve revenue" in text or "focus on" in text:
        metric = _choose_metric(frame, "revenue")
        group = _choose_group(frame, text)
        if not metric or not group:
            return {"answer": "I cannot produce dataset-supported opportunities without a numeric business measure and a grouping field.", "evidence": evidence}
        grouped = (
            pd.DataFrame({group: frame[group], metric: pd.to_numeric(frame[metric], errors="coerce")})
            .dropna(subset=[group, metric])
            .groupby(group)[metric]
            .sum()
            .sort_values(ascending=False)
        )
        if grouped.empty:
            return {"answer": f"No valid {metric} values could be grouped by {group}.", "evidence": evidence}
        top = grouped.head(3)
        bottom = grouped.tail(1)
        evidence.extend([
            _evidence("top_opportunity_segments", {str(key): float(value) for key, value in top.items()}, group_column=group, numeric_column=metric),
            _evidence("lowest_segment", {str(bottom.index[0]): float(bottom.iloc[0])}, group_column=group, numeric_column=metric),
        ])
        return {"answer": f"Based on observed {metric} totals, {top.index[0]} leads {group} ({_money(top.iloc[0])}) and {bottom.index[0]} is lowest ({_money(bottom.iloc[0])}). Prioritize the leader if the goal is to protect current contribution; investigate the lowest segment before investing. This is descriptive, not a causal recommendation.", "evidence": evidence}

    if "why did" in text and ("decrease" in text or "drop" in text or "declin" in text):
        metric = _choose_metric(frame, "revenue")
        dates = _date_columns(frame)
        if not metric or not dates:
            return {"answer": "I cannot investigate a decrease without a revenue-like numeric field and a date column.", "evidence": evidence}
        monthly = _monthly_totals(frame, dates[0], metric)
        if len(monthly) < 2:
            return {"answer": "There are not enough distinct months with valid numeric observations to compare a decrease.", "evidence": evidence}
        previous, latest = float(monthly.iloc[-2]), float(monthly.iloc[-1])
        change = latest - previous
        evidence.extend([
            _evidence("previous_period", previous, period=str(monthly.index[-2]), numeric_column=metric),
            _evidence("latest_period", latest, period=str(monthly.index[-1]), numeric_column=metric),
            _evidence("change", change),
        ])
        direction = "decreased" if change < 0 else "increased" if change > 0 else "was unchanged"
        return {"answer": f"Monthly {metric} {direction} from {_money(previous)} in {monthly.index[-2]} to {_money(latest)} in {monthly.index[-1]} (change: {_money(change)}). The data shows what changed, not the business cause.", "evidence": evidence}

    if "compare" in text:
        metric = _choose_metric(frame, text)
        group = _choose_group(frame, text)
        if not metric or not group:
            return {"answer": "I need a numeric measure and grouping field to compare values.", "evidence": evidence}
        values = frame.groupby(group)[metric].sum()
        requested = [value for value in values.index if str(value).lower() in text]
        selected = values.loc[requested] if requested else values.sort_values(ascending=False).head(2)
        result = {str(key): float(value) for key, value in selected.items()}
        evidence.append(_evidence("comparison", result, group_column=group, numeric_column=metric))
        return {"answer": f"Using {metric} grouped by {group}: " + ", ".join(f"{key}={_money(value)}" for key, value in result.items()) + ".", "evidence": evidence}

    if "top five" in text or "top 5" in text or "highest" in text or "best" in text or "lowest" in text or "worst" in text or "most" in text or "contributes" in text:
        metric = _choose_metric(frame, text)
        group = _choose_group(frame, text)
        if not metric or not group:
            return {"answer": "I cannot rank results because the dataset does not contain both a numeric measure and a categorical grouping field.", "evidence": evidence}
        ascending = "lowest" in text or "worst" in text
        grouped = frame.groupby(group)[metric].sum().sort_values(ascending=ascending).head(5)
        values = {str(key): float(value) for key, value in grouped.items()}
        evidence.append(_evidence("ranked_values", values, group_column=group, numeric_column=metric, ascending=ascending))
        direction = "lowest" if ascending else "highest"
        return {"answer": f"The {direction} {metric} values by {group} are: " + ", ".join(f"{key}={_money(value)}" for key, value in values.items()) + ".", "evidence": evidence}

    if "total" in text or "sum" in text:
        metric = _choose_metric(frame, text)
        if not metric:
            return {"answer": "No numeric column is available for that total.", "evidence": evidence}
        values = pd.to_numeric(frame[metric], errors="coerce").dropna()
        if values.empty:
            return {"answer": f"No valid numeric values were found in {metric}.", "evidence": evidence}
        value = float(values.sum())
        evidence.append(_evidence("total", value, numeric_column=metric))
        return {"answer": f"Total {metric} is {_money(value)}, calculated by summing the uploaded records.", "evidence": evidence}

    if "average" in text or "mean" in text:
        metric = _choose_metric(frame, text)
        if not metric:
            return {"answer": "No numeric column is available for that average.", "evidence": evidence}
        values = pd.to_numeric(frame[metric], errors="coerce").dropna()
        if values.empty:
            return {"answer": f"No valid numeric values were found in {metric}.", "evidence": evidence}
        value = float(values.mean())
        evidence.append(_evidence("average", value, numeric_column=metric))
        return {"answer": f"Average {metric} is {_money(value)} ({metric}={_money(value)}), calculated across the uploaded records.", "evidence": evidence}

    return {"answer": "I could not map that question to a supported calculation. Ask about totals, rankings, comparisons, trends, averages, profitability, duplicates, missing values, or business opportunities.", "evidence": evidence}
