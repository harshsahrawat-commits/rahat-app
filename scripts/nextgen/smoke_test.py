#!/usr/bin/env python3
"""Smoke-test the NextGen renderers before any school data is generated.

Renders one PDF with the package's typical text (identifiers with leading
zeros, the rupee sign, dashes) and a handwritten-looking entry, rasterises it
to PNG for a visual check, and renders the same PDF, DOCX, XLSX and PNG twice
to prove the bytes are identical. Writes only into --out.
"""

import argparse
import datetime as dt
import hashlib
import io
import sys
from pathlib import Path

import pypdfium2 as pdfium

from nextgen.render import docx as docx_render
from nextgen.render import fonts
from nextgen.render import xlsx as xlsx_render
from nextgen.render.pdf import NextGenPDF

ISSUE = dt.date(2025, 9, 26)
LINES = [
    ("Identifiers", "Mid-year report, Class VIII-B, session 2025–26. Admission no. A21-0042; employee E-0007; receipt R/2025-26/000117."),
    ("Money", "Tuition for September 2025: ₹ 6,000.00 (600000 paise), due 10 September 2025 — sibling concession 10%."),
    ("Subjects", "English Language and Literature (184), Hindi B (085), Sanskrit (122), Mathematics Standard (041) and Basic (241)."),
]
HANDWRITTEN = "Received Rs. 2,000 cash from Mr. Ramesh Kumar (father), 14/03/2025"


def make_pdf():
    pdf = NextGenPDF(ISSUE, title="Renderer smoke test")
    pdf.add_page()
    pdf.set_font(fonts.LATIN, "B", 14)
    pdf.cell(0, 9, "NextGen Public School: renderer smoke test", new_x="LMARGIN", new_y="NEXT")
    for name, text in LINES:
        pdf.set_font(fonts.LATIN, "B", 9)
        pdf.cell(0, 6, name, new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(fonts.LATIN, "", 11)
        pdf.multi_cell(0, 6.5, text, align="L", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)
    pdf.set_font(fonts.HAND, "", 16)
    pdf.multi_cell(0, 9, HANDWRITTEN, align="L", new_x="LMARGIN", new_y="NEXT")
    return pdf.to_bytes()


def make_docx():
    document = docx_render.new_document()
    document.add_heading("NextGen Public School: renderer smoke test", level=1)
    for _, text in LINES:
        document.add_paragraph(text)
    return docx_render.to_bytes(document, ISSUE, title="Renderer smoke test")


def make_xlsx():
    workbook = xlsx_render.new_workbook()
    sheet = workbook.active
    sheet.title = "Fees"
    sheet.append(["Fictional demo data: NextGen Public School"])
    sheet.append(["admission_no", "name", "tuition_paise"])
    sheet.append(["A21-0042", "Priya Sharma", 600000])
    sheet.append(["A21-0007", "Aarav Mehta", 600000])
    sheet["C5"] = "=SUM(C3:C4)"
    return xlsx_render.to_bytes(workbook, ISSUE, title="Renderer smoke test")


def make_png(pdf_bytes):
    document = pdfium.PdfDocument(pdf_bytes)
    image = document[0].render(scale=150 / 72).to_pil()
    text = document[0].get_textpage().get_text_range()
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=False)
    return buffer.getvalue(), text


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    failures = []
    missing = fonts.missing_glyphs("".join(text for _, text in LINES))
    hand_missing = fonts.missing_glyphs(HANDWRITTEN, family=fonts.HAND)
    if missing or hand_missing:
        failures.append(f"missing glyphs: {missing} {hand_missing}")
    pdf_bytes = make_pdf()
    results = {
        "smoke.pdf": (pdf_bytes, make_pdf()),
        "smoke.docx": (make_docx(), make_docx()),
        "smoke.xlsx": (make_xlsx(), make_xlsx()),
    }
    png_first, text = make_png(pdf_bytes)
    results["smoke.png"] = (png_first, make_png(results["smoke.pdf"][1])[0])
    for name, (first, second) in results.items():
        same = first == second
        print(f"{name}: {len(first)} bytes, sha256 {hashlib.sha256(first).hexdigest()[:16]}, second render identical: {same}")
        if not same:
            failures.append(f"{name} differs between renders")
        (args.out / name).write_bytes(first)
    for identifier in ("A21-0042", "E-0007", "R/2025-26/000117", "VIII-B", "600000"):
        if identifier not in text:
            failures.append(f"{identifier} not re-extracted from the PDF text")
    if failures:
        print("FAILED:", *failures, sep="\n  ")
        return 1
    print("Identifiers re-extracted from the PDF text; no missing glyphs.")
    print("Smoke test passed: all four formats byte-identical across two renders.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
