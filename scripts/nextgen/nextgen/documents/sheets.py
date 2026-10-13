"""Spreadsheet and CSV exports for the register families.

Every XLSX sheet opens with the fictional-data label (row 1), its title (row 2)
and a note (row 3); the header is row 4 and data starts on row 5, frozen below
the header. Identifiers are written as text so leading zeros survive; dates are
ISO text so no spreadsheet reinterprets them. Stored values only: formulas
with cached values belong to the representative fixtures, not the complete
registers. CSV exports carry their label in the file name (nextgen-demo-...)
and stay plain, parseable tables.
"""

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from ..render import xlsx as xlsx_render
from ..render.pdf import LABEL
from ..writers import csv_bytes

HEADER_ROW = 4
BOLD = Font(bold=True)
MUTED = Font(italic=True, color="555555")
TITLE = Font(bold=True, size=12)
HEADER_FILL = PatternFill("solid", fgColor="E6E6E6")
CLOSED_FILL = PatternFill("solid", fgColor="D9D9D9")
WRAP = Alignment(wrap_text=True, vertical="top")


def new_book():
    book = Workbook()
    book.remove(book.active)
    return book


def clean(value):
    if isinstance(value, str) and value.startswith("="):
        raise ValueError(f"a register value would be read as a formula: {value[:40]!r}")
    return value


def add_sheet(book, name, title, header, rows, widths=None, note="", freeze_cols=0):
    """Append a labelled sheet; returns it. `rows` are lists in header order."""
    sheet = book.create_sheet(name[:31])
    sheet.append([LABEL])
    sheet["A1"].font = MUTED
    sheet.append([title])
    sheet["A2"].font = TITLE
    sheet.append([note])
    sheet["A3"].font = MUTED
    sheet.append(list(header))
    for cell in sheet[HEADER_ROW]:
        cell.font = BOLD
        cell.fill = HEADER_FILL
    count = 0
    for row in rows:
        sheet.append([clean(v) for v in row])
        count += 1
    for index, width in enumerate(widths or [], start=1):
        sheet.column_dimensions[get_column_letter(index)].width = width
    sheet.freeze_panes = sheet.cell(row=HEADER_ROW + 1, column=freeze_cols + 1)
    return sheet


def book_bytes(book, issue_date, title):
    return xlsx_render.to_bytes(book, _date(issue_date), title=title)


def csv_export(header, rows):
    return csv_bytes(header, rows)


def _date(value):
    import datetime as dt
    return dt.date.fromisoformat(value[:10]) if isinstance(value, str) else value


def render_book(data):
    """Worker entry for a plain multi-sheet register: data = {issue_date, title, sheets: [{name, title, header, rows, widths, note}]}."""
    book = new_book()
    rows = 0
    for spec in data["sheets"]:
        add_sheet(book, spec["name"], spec["title"], spec["header"], spec["rows"], spec.get("widths"), spec.get("note", ""),
                  spec.get("freeze_cols", 0))
        rows += len(spec["rows"])
    return book_bytes(book, data["issue_date"], data["title"]), {"sheets": len(data["sheets"]), "rows": rows}
