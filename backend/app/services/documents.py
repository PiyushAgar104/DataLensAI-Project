from __future__ import annotations

import json
import re
import unicodedata
from io import BytesIO
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.config import settings


class InvoiceConfigurationError(RuntimeError):
    pass


def _ascii(value: Any) -> str:
    text = str(value if value is not None else "")
    return unicodedata.normalize("NFKD", text).encode("ascii", "replace").decode("ascii")


def _document(story: list[Any]) -> bytes:
    buffer = BytesIO()
    pdf = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="DataLensAI document",
        author="DataLensAI",
    )
    pdf.build(story)
    return buffer.getvalue()


def generate_report_pdf(kind: str, payload: dict[str, Any] | list[Any]) -> bytes:
    styles = getSampleStyleSheet()
    title = ParagraphStyle(
        "DataLensTitle",
        parent=styles["Title"],
        alignment=TA_LEFT,
        textColor=colors.HexColor("#302d59"),
    )
    code = ParagraphStyle(
        "DataLensCode",
        parent=styles["Code"],
        fontName="Courier",
        fontSize=7,
        leading=9,
        wordWrap="CJK",
    )
    content = json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    story: list[Any] = [
        Paragraph(f"DataLensAI {escape(_ascii(kind.title()))}", title),
        Spacer(1, 8 * mm),
    ]
    for line in content.splitlines():
        story.append(Paragraph(escape(_ascii(line)) or " ", code))
    return _document(story)


def generate_invoice_pdf(invoice: dict[str, Any]) -> bytes:
    if not settings.invoice_seller_name.strip() or not settings.invoice_seller_address.strip():
        raise InvoiceConfigurationError(
            "Invoice downloads require INVOICE_SELLER_NAME and "
            "INVOICE_SELLER_ADDRESS to be configured on the backend."
        )

    styles = getSampleStyleSheet()
    heading = ParagraphStyle(
        "InvoiceHeading",
        parent=styles["Heading1"],
        textColor=colors.HexColor("#302d59"),
    )
    normal = styles["BodyText"]
    small = ParagraphStyle("InvoiceSmall", parent=normal, fontSize=8, leading=11)

    amount = int(invoice["amount"]) / 100
    issued_at = _ascii(invoice.get("issued_at", ""))
    order_id = invoice.get("order_id")
    payment_id = invoice.get("payment_id")
    payment_reference = (
        f"Order: {escape(_ascii(order_id))}<br/>Payment: {escape(_ascii(payment_id))}"
        if order_id
        else f"UPI UTR: {escape(_ascii(payment_id))}"
    )
    seller_details = [
        escape(_ascii(settings.invoice_seller_name)),
        escape(_ascii(settings.invoice_seller_address)).replace("\n", "<br/>"),
    ]
    if settings.invoice_seller_email.strip():
        seller_details.append(escape(_ascii(settings.invoice_seller_email)))
    if settings.invoice_gstin.strip():
        seller_details.append(f"GSTIN: {escape(_ascii(settings.invoice_gstin))}")

    story: list[Any] = [
        Paragraph("DataLensAI subscription invoice / payment receipt", heading),
        Spacer(1, 4 * mm),
        Paragraph("<br/>".join(seller_details), normal),
        Spacer(1, 7 * mm),
        Paragraph(
            f"<b>Invoice number:</b> {escape(_ascii(invoice['invoice_number']))}<br/>"
            f"<b>Issued:</b> {escape(issued_at)}<br/>"
            f"<b>Bill to:</b> {escape(_ascii(invoice.get('customer_email') or 'Customer'))}",
            normal,
        ),
        Spacer(1, 7 * mm),
    ]

    line_item = f"{_ascii(invoice['plan']).title()} monthly subscription"
    if settings.invoice_sac_code.strip():
        line_item += f" (SAC {escape(_ascii(settings.invoice_sac_code.strip()))})"
    rows = [
        ["Description", "Order / payment reference", "Amount"],
        [
            Paragraph(escape(line_item), small),
            Paragraph(payment_reference, small),
            f"INR {amount:,.2f}",
        ],
        ["", "Total paid", f"INR {amount:,.2f}"],
    ]
    table = Table(rows, colWidths=[60 * mm, 82 * mm, 30 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f0effa")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#302d59")),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d9d8e5")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ALIGN", (2, 1), (2, -1), "RIGHT"),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME", (1, -1), (-1, -1), "Helvetica-Bold"),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.extend([
        table,
        Spacer(1, 7 * mm),
        Paragraph(
            "Payment status: paid. This document records the subscription "
            "payment and is not a GST tax invoice. GST/tax treatment and buyer "
            "billing address are not configured in this deployment.",
            small,
        ),
    ])
    return _document(story)


def safe_filename(value: str, suffix: str) -> str:
    stem = re.sub(r"[^A-Za-z0-9._-]+", "-", value).strip("-._") or "datalensai-export"
    return f"{stem[:100]}.{suffix}"
