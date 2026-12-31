from __future__ import annotations

import numpy as np
import pandas as pd


def forecast(frame: pd.DataFrame, date_column: str | None, target_column: str | None, periods: int) -> dict:
    date_candidates = [date_column] if date_column else list(frame.columns)
    target_candidates = [target_column] if target_column else list(frame.columns)
    date_name = next((name for name in date_candidates if name and name in frame and pd.to_datetime(frame[name], errors="coerce").notna().sum() >= 3), None)
    target_name = next((name for name in target_candidates if name and name in frame and pd.to_numeric(frame[name], errors="coerce").notna().sum() >= 3), None)
    if not date_name or not target_name:
        raise ValueError("Forecasting requires a date column and a numeric target with at least three observations.")

    dates = pd.to_datetime(frame[date_name], errors="coerce")
    values = pd.to_numeric(frame[target_name], errors="coerce")
    series = (
        pd.DataFrame({"date": dates, "value": values})
        .dropna()
        .groupby("date", as_index=False)["value"]
        .sum()
        .sort_values("date")
    )
    if len(series) < 3:
        raise ValueError("Forecasting requires at least three distinct historical observations.")

    y = series["value"].to_numpy(dtype=float)
    alpha = 0.3
    beta = 0.1
    level = float(y[0])
    trend = float(y[1] - y[0])
    residuals = []
    for observation in y[1:]:
        one_step_prediction = level + trend
        residuals.append(float(observation - one_step_prediction))
        previous_level = level
        level = alpha * float(observation) + (1 - alpha) * (level + trend)
        trend = beta * (level - previous_level) + (1 - beta) * trend
    std_error = float(np.std(residuals, ddof=1)) if len(residuals) > 1 else 0.0
    frequency = pd.infer_freq(series["date"])
    if frequency is None:
        median_days = float(series["date"].diff().dt.total_seconds().dropna().median() / 86400)
        frequency = "MS" if median_days >= 21 else "W" if median_days >= 6 else "D"
    future_dates = pd.date_range(series["date"].iloc[-1], periods=periods + 1, freq=frequency)[1:]
    predictions = [
        {
            "date": date.isoformat(),
            "value": round(float(level + (index + 1) * trend), 6),
            "lower": round(float(level + (index + 1) * trend - 1.96 * std_error * np.sqrt(index + 1)), 6),
            "upper": round(float(level + (index + 1) * trend + 1.96 * std_error * np.sqrt(index + 1)), 6),
        }
        for index, date in enumerate(future_dates)
    ]
    return {
        "date_column": date_name,
        "target_column": target_name,
        "frequency": frequency,
        "method": "Holt linear exponential smoothing (alpha=0.3, beta=0.1)",
        "historical": [{"date": date.isoformat(), "value": float(value)} for date, value in series.tail(100).itertuples(index=False)],
        "forecast": predictions,
    }
