from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import pandas as pd

ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls", ".json", ".pdf"}


class OptionalDependencyError(RuntimeError):
    pass


def _read_pdf(data: bytes) -> pd.DataFrame:
    try:
        import pdfplumber
    except ImportError as exc:
        raise OptionalDependencyError(
            "PDF support is unavailable in this deployment because the optional pdfplumber dependency is not installed."
        ) from exc

    rows: list[list[Any]] = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables() or []:
                rows.extend(table)
    if not rows:
        raise ValueError("No tabular data was found in the PDF.")
    header = [str(value or f"column_{index + 1}") for index, value in enumerate(rows[0])]
    return pd.DataFrame(rows[1:], columns=header)


def read_dataset(filename: str, data: bytes) -> dict[str, pd.DataFrame]:
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError("Unsupported file type. Use CSV, XLSX, XLS, JSON, or a tabular PDF.")
    if not data:
        raise ValueError("The uploaded file is empty.")

    if extension == ".csv":
        try:
            return {"default": pd.read_csv(io.BytesIO(data), sep=None, engine="python", encoding="utf-8-sig")}
        except Exception as exc:
            raise ValueError(f"Unable to parse CSV: {exc}") from exc
    if extension in {".xlsx", ".xls"}:
        is_xlsx = data.startswith(b"PK\x03\x04")
        is_xls = data.startswith(bytes.fromhex("D0CF11E0A1B11AE1"))
        if extension == ".xlsx" and not is_xlsx:
            raise ValueError("The file extension is XLSX, but the file contents are not a valid XLSX workbook.")
        if extension == ".xls" and not is_xls:
            raise ValueError("The file extension is XLS, but the file contents are not a valid XLS workbook.")
        try:
            sheets = pd.read_excel(io.BytesIO(data), sheet_name=None)
            return {str(name): frame for name, frame in sheets.items()}
        except Exception as exc:
            raise ValueError(f"Unable to parse Excel workbook: {exc}") from exc
    if extension == ".json":
        try:
            payload = json.loads(data.decode("utf-8"))
            if isinstance(payload, dict):
                payload = payload.get("data", payload)
            frame = pd.json_normalize(payload)
            return {"default": frame}
        except Exception as exc:
            raise ValueError(f"Unable to parse JSON: {exc}") from exc
    if not data.startswith(b"%PDF-"):
        raise ValueError("The file extension is PDF, but the file contents are not a valid PDF.")
    return {"default": _read_pdf(data)}
