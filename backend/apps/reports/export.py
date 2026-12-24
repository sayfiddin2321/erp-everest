"""Jadvalni Excel, PDF va CSV ga aylantirish."""

import csv
import re
from datetime import date, datetime
from decimal import Decimal
from io import BytesIO, StringIO
from pathlib import Path
from xml.sax.saxutils import escape

from django.conf import settings
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle

from apps.common.exceptions import Conflict

from .tables import Column, Table

PDF_MAX_ROWS = 2_000
NUMERIC = {"number", "money", "percent"}
FONT, BOLD = "DejaVuSansCondensed", "DejaVuSansCondensed-Bold"
FORMATS = {
    "number": "#,##0",
    "money": "#,##0",
    "percent": '0.0"%"',
    "date": "dd.mm.yyyy",
    "month": "mm.yyyy",
    "datetime": "dd.mm.yyyy hh:mm",
}
DATES = {"date": "%d.%m.%Y", "month": "%m.%Y", "datetime": "%d.%m.%Y %H:%M"}
CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f]")


def plain(value, kind: str):
    """Bo'sh, mahalliy vaqtdagi yoki boshqaruv belgilaridan tozalangan qiymat."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return timezone.localtime(value).replace(tzinfo=None)
    return CONTROL.sub(" ", str(value)) if kind == "text" else value


def shown(value, kind: str) -> str:
    """Odam o'qiydigan ko'rinish."""
    value = plain(value, kind)
    if value is None:
        return ""
    if kind in DATES:
        return value.strftime(DATES[kind])
    if kind in NUMERIC:
        digits = f"{value:,.2f}" if value != int(value) else f"{value:,.0f}"
        return digits.replace(",", " ").replace(".", ",") + ("%" if kind == "percent" else "")
    return value


def _total_row(table: Table) -> dict | None:
    totals = table.totals()
    if not totals or not table.rows:
        return None
    return {table.columns[0].key: "Jami", **totals}


def to_csv(title: str, period: str, table: Table) -> bytes:
    """O'zbek va rus tilidagi Excel to'g'ri ochadigan ko'rinish: `;`, kasr vergul bilan, BOM."""

    def cell(value, column: Column) -> str:
        value = plain(value, column.kind)
        if value is None:
            return ""
        if column.kind in DATES:
            return value.strftime(DATES[column.kind])
        if isinstance(value, int | Decimal):
            return str(value).replace(".", ",")
        # Excel matnni formula deb bajarib yubormasin.
        return f"'{value}" if value[:1] in ("=", "+", "-", "@", "\t") else value

    buffer = StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow([column.label for column in table.columns])
    for row in table.rows:
        writer.writerow([cell(row[column.key], column) for column in table.columns])
    return buffer.getvalue().encode("utf-8-sig")


def to_xlsx(title: str, period: str, table: Table) -> bytes:
    book = Workbook(write_only=True)
    sheet = book.create_sheet(title[:31])
    widths = _widths(table, limit=45)
    for index, width in enumerate(widths, start=1):
        sheet.column_dimensions[get_column_letter(index)].width = width + 3
    sheet.freeze_panes = "A4"

    def cell(value, kind: str = "text", bold: bool = False):
        value = plain(value, kind)
        made = WriteOnlyCell(sheet, value)
        if isinstance(value, str):
            made.data_type = "s"  # "=" bilan boshlangan ism formula bo'lib qolmasin
        made.number_format = FORMATS.get(kind, "General")
        if bold:
            made.font = Font(bold=True)
        return made

    heading = cell(f"{settings.COMPANY_NAME}: {title}", bold=True)
    heading.font = Font(bold=True, size=14)
    sheet.append([heading])
    sheet.append([cell(period)])
    head = [cell(column.label, bold=True) for column in table.columns]
    for made in head:
        made.fill = PatternFill("solid", fgColor="E8E8EB")
        made.alignment = Alignment(wrap_text=True, vertical="center")
    sheet.append(head)
    for row in table.rows:
        sheet.append([cell(row[column.key], column.kind) for column in table.columns])
    if table.rows:
        last = f"{get_column_letter(len(table.columns))}{len(table.rows) + 3}"
        sheet.auto_filter.ref = f"A3:{last}"
    if total := _total_row(table):
        kinds = ["text", *(column.kind for column in table.columns[1:])]
        cells = zip(table.columns, kinds, strict=True)
        sheet.append([cell(total.get(column.key), kind, bold=True) for column, kind in cells])
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def _widths(table: Table, limit: int) -> list[int]:
    result = []
    for column in table.columns:
        longest = max((len(shown(row[column.key], column.kind)) for row in table.rows), default=0)
        words = max(len(word) for word in column.label.split())
        total = table.totals().get(column.key) if column.total else None
        longest = max(longest, len(shown(total, column.kind)))
        result.append(min(max(longest, words, 5), limit))
    return result


def _fonts() -> None:
    if FONT not in pdfmetrics.getRegisteredFontNames():
        for name in (FONT, BOLD):
            path = Path(__file__).parent / "fonts" / f"{name}.ttf"
            pdfmetrics.registerFont(TTFont(name, str(path)))


def to_pdf(title: str, period: str, table: Table) -> bytes:
    if len(table.rows) > PDF_MAX_ROWS:
        raise Conflict(f"PDF uchun qator ko'p ({len(table.rows)}). Excel yoki CSV ni tanlang.")
    _fonts()
    size = 7 if len(table.columns) > 9 else 8
    left = ParagraphStyle("left", fontName=FONT, fontSize=size, leading=size * 1.3)
    right = ParagraphStyle("right", left, alignment=TA_RIGHT)
    bold = ParagraphStyle("bold", left, fontName=BOLD)
    bold_right = ParagraphStyle("bold_right", bold, alignment=TA_RIGHT)

    def line(row: dict, plain_style, number_style) -> list:
        cells = []
        for index, column in enumerate(table.columns):
            kind = "text" if index == 0 and row is total else column.kind
            style = number_style if kind in NUMERIC else plain_style
            cells.append(Paragraph(escape(shown(row.get(column.key), kind)), style))
        return cells

    total = _total_row(table)
    head = [
        Paragraph(escape(column.label), bold_right if column.kind in NUMERIC else bold)
        for column in table.columns
    ]
    body = [head, *(line(row, left, right) for row in table.rows)]
    if total:
        body.append(line(total, bold, bold_right))
    page = landscape(A4)
    margin = 12 * mm
    widths = _widths(table, limit=32)
    unit = (page[0] - 2 * margin) / sum(width + 3 for width in widths)
    grid = LongTable(body, colWidths=[(width + 3) * unit for width in widths], repeatRows=1)
    rules = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E8E8EB")),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, colors.HexColor("#D9DADE")),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]
    if total:
        rules.append(("LINEABOVE", (0, -1), (-1, -1), 1, colors.HexColor("#2D3035")))
    grid.setStyle(TableStyle(rules))

    def footer(canvas, document):
        canvas.setFont(FONT, 7)
        canvas.setFillColor(colors.HexColor("#62666E"))
        made = f"{timezone.localtime():%d.%m.%Y %H:%M}"
        canvas.drawString(margin, 7 * mm, f"{settings.COMPANY_NAME}, {made}")
        canvas.drawRightString(page[0] - margin, 7 * mm, f"{document.page}-bet")

    heading = ParagraphStyle("heading", fontName=BOLD, fontSize=14, leading=18)
    parts = [Paragraph(escape(title), heading), Paragraph(escape(period), left), Spacer(1, 4 * mm)]
    parts.append(grid if table.rows else Paragraph("Bu davrda ma'lumot yo'q.", left))
    if table.note:
        parts += [Spacer(1, 3 * mm), Paragraph(escape(table.note), left)]
    buffer = BytesIO()
    SimpleDocTemplate(
        buffer,
        pagesize=page,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=14 * mm,
        title=title,
        author=settings.COMPANY_NAME,
    ).build(parts, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


WRITERS = {
    "xlsx": (to_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    "pdf": (to_pdf, "application/pdf"),
    "csv": (to_csv, "text/csv; charset=utf-8"),
}


def period_label(start: date, end: date, dated: bool) -> str:
    if not dated:
        return f"Holat: {timezone.localdate():%d.%m.%Y}"
    return f"Davr: {start:%d.%m.%Y} - {end:%d.%m.%Y}"
