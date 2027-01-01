from __future__ import annotations

import csv
import io
import json
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls", ".json", ".pdf"}
MAX_ROWS = 250_000
MAX_COLUMNS = 500
MAX_CELLS = 2_000_000
MAX_XLSX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024


class OptionalDependencyError(RuntimeError):
    pass


def _validate_table(frame: pd.DataFrame, name: str) -> None:
    if frame.shape[1] == 0:
        raise ValueError(f"{name} has no columns.")
    blank_cells = frame.apply(
        lambda column: column.map(
            lambda value: isinstance(value, str) and not value.strip()
        )
    )
    if frame.shape[0] == 0 or (frame.isna() | blank_cells).all(axis=1).all():
        raise ValueError(f"{name} contains no non-empty data rows.")
    if frame.shape[0] > MAX_ROWS or frame.shape[1] > MAX_COLUMNS or frame.size > MAX_CELLS:
        raise ValueError(
            f"{name} exceeds dataset limits (maximum {MAX_ROWS:,} rows, "
            f"{MAX_COLUMNS:,} columns, and {MAX_CELLS:,} cells)."
        )

    names = [
        ""
        if column is None or pd.isna(column)
        else str(column).strip()
        for column in frame.columns
    ]
    if any(not column for column in names):
        raise ValueError(f"{name} has a missing or blank column name.")
    normalized = [column.casefold() for column in names]
    if len(set(normalized)) != len(normalized):
        raise ValueError(f"{name} has duplicate column names.")


def _read_csv(data: bytes) -> pd.DataFrame:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("CSV must be valid UTF-8 text.") from exc
    if "\x00" in text:
        raise ValueError("CSV contains invalid null bytes.")

    try:
        try:
            delimiter = csv.Sniffer().sniff(
                text[:65536], delimiters=",;\t|",
            ).delimiter
        except csv.Error:
            delimiter = ","

        rows: list[list[str]] = []
        reader = csv.reader(
            io.StringIO(text, newline=""),
            delimiter=delimiter,
            strict=True,
        )
        for row in reader:
            rows.append(row)
            if len(rows) > MAX_ROWS + 1:
                raise ValueError(f"CSV exceeds the supported {MAX_ROWS:,}-row limit.")
            if rows and len(rows[0]) > MAX_COLUMNS:
                raise ValueError(f"CSV exceeds the supported {MAX_COLUMNS:,}-column limit.")
            if rows and len(rows) * max(len(rows[0]), 1) > MAX_CELLS:
                raise ValueError(f"CSV exceeds the supported {MAX_CELLS:,}-cell limit.")
            if rows and any(len(current) != len(rows[0]) for current in rows[1:]):
                raise ValueError(
                    "CSV rows have inconsistent column counts. Check the delimiter and quoting."
                )
    except csv.Error as exc:
        raise ValueError(f"CSV is malformed: {exc}") from exc

    if not rows:
        raise ValueError("CSV contains no header or data.")
    header = rows[0]
    if not header or any(not value.strip() for value in header):
        raise ValueError("CSV has a missing or blank column name.")
    if len({value.strip().casefold() for value in header}) != len(header):
        raise ValueError("CSV has duplicate column names.")
    if len(rows) < 2:
        raise ValueError("CSV has headers but no non-empty data rows.")
    if (
        len(header) == 1
        and len(header[0].split()) >= 4
        and all(len(row[0].split()) >= 4 for row in rows[1:])
    ):
        raise ValueError(
            "CSV appears to contain unstructured text rather than tabular data."
        )

    frame = pd.DataFrame(rows[1:], columns=header)
    for column in frame.columns:
        series = frame[column].map(
            lambda value: np.nan if isinstance(value, str) and not value.strip() else value
        )
        numeric = pd.to_numeric(series, errors="coerce")
        populated = series.notna()
        if populated.any() and numeric[populated].notna().all():
            frame[column] = numeric
    return frame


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
                if len(rows) > MAX_ROWS + 1:
                    raise ValueError(f"PDF exceeds the supported {MAX_ROWS:,}-row limit.")
    if not rows:
        raise ValueError("No tabular data was found in the PDF.")
    return pd.DataFrame(rows[1:], columns=rows[0])


def _read_excel(data: bytes, extension: str) -> dict[str, pd.DataFrame]:
    is_xlsx = data.startswith(b"PK\x03\x04")
    is_xls = data.startswith(bytes.fromhex("D0CF11E0A1B11AE1"))
    if extension == ".xlsx" and not is_xlsx:
        raise ValueError("The file extension is XLSX, but the file contents are not a valid XLSX workbook.")
    if extension == ".xls" and not is_xls:
        raise ValueError("The file extension is XLS, but the file contents are not a valid XLS workbook.")
    if extension == ".xlsx":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                entries = archive.infolist()
                if sum(entry.file_size for entry in entries) > MAX_XLSX_UNCOMPRESSED_BYTES:
                    raise ValueError("XLSX expanded contents exceed the 200 MiB safety limit.")
                if len(entries) > 10_000:
                    raise ValueError("XLSX contains too many internal files.")
        except zipfile.BadZipFile as exc:
            raise ValueError("The file extension is XLSX, but the workbook archive is corrupted.") from exc

    try:
        raw_sheets = pd.read_excel(io.BytesIO(data), sheet_name=None, header=None)
    except Exception as exc:
        raise ValueError(f"Unable to parse Excel workbook: {exc}") from exc

    sheets: dict[str, pd.DataFrame] = {}
    total_cells = 0
    for name, raw in raw_sheets.items():
        if raw.empty:
            sheets[str(name)] = pd.DataFrame()
            continue
        frame = raw.iloc[1:].copy()
        frame.columns = raw.iloc[0].tolist()
        frame = frame.reset_index(drop=True)
        if frame.shape[1] > MAX_COLUMNS or frame.shape[0] > MAX_ROWS or frame.size > MAX_CELLS:
            raise ValueError(
                f"Worksheet {name} exceeds dataset limits (maximum {MAX_ROWS:,} rows, "
                f"{MAX_COLUMNS:,} columns, and {MAX_CELLS:,} cells)."
            )
        total_cells += frame.size
        if total_cells > MAX_CELLS:
            raise ValueError(
                f"Workbook exceeds the supported {MAX_CELLS:,}-cell total across worksheets."
            )
        sheets[str(name)] = frame
    return sheets


def read_dataset(filename: str, data: bytes) -> dict[str, pd.DataFrame]:
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError("Unsupported file type. Use CSV, XLSX, XLS, JSON, or a tabular PDF.")
    if not data:
        raise ValueError("The uploaded file is empty.")

    if extension == ".csv":
        frame = _read_csv(data)
        _validate_table(frame, "CSV")
        return {"default": frame}

    if extension in {".xlsx", ".xls"}:
        sheets = _read_excel(data, extension)
        for name, frame in sheets.items():
            if not frame.empty:
                _validate_table(frame, f"Worksheet {name}")
        return sheets

    if extension == ".json":
        try:
            payload = json.loads(data.decode("utf-8"))
            if isinstance(payload, dict):
                payload = payload.get("data", payload)
            frame = pd.json_normalize(payload)
        except (UnicodeDecodeError, json.JSONDecodeError, RecursionError, ValueError) as exc:
            raise ValueError(f"Unable to parse JSON: {exc}") from exc
        _validate_table(frame, "JSON dataset")
        return {"default": frame}

    if not data.startswith(b"%PDF-"):
        raise ValueError("The file extension is PDF, but the file contents are not a valid PDF.")
    try:
        frame = _read_pdf(data)
    except (OptionalDependencyError, ValueError):
        raise
    except Exception as exc:
        raise ValueError(f"Unable to parse PDF: {exc}") from exc
    _validate_table(frame, "PDF dataset")
    return {"default": frame}
