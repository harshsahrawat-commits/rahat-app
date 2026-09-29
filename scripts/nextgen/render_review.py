#!/usr/bin/env python3
"""Build the editable NextGen review brief; render it separately with the document skill."""

import argparse
import datetime as dt
import re
from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "docs/nextgen-review-copy.md"
OUTPUT = ROOT / "output/docx/nextgen-school-brief-review.docx"


def element(tag, **attrs):
    node = OxmlElement(tag)
    for key, value in attrs.items():
        node.set(qn(f"w:{key}"), str(value))
    return node


def inline(paragraph, text):
    """Keep emphasis and useful source links editable, rather than rasterizing pages."""
    for token in re.split(r"(\*\*.*?\*\*|\[[^\]]+\]\([^)]+\))", text):
        link = re.fullmatch(r"\[([^\]]+)\]\(([^)]+)\)", token)
        if link:
            relationship = paragraph.part.relate_to(
                link.group(2),
                "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
                is_external=True,
            )
            hyperlink = OxmlElement("w:hyperlink")
            hyperlink.set(qn("r:id"), relationship)
            run = OxmlElement("w:r")
            properties = OxmlElement("w:rPr")
            properties.append(element("w:color", val="154F73"))
            properties.append(element("w:u", val="single"))
            run.append(properties)
            content = OxmlElement("w:t")
            content.text = link.group(1)
            run.append(content)
            hyperlink.append(run)
            paragraph._p.append(hyperlink)
        else:
            bold = token.startswith("**") and token.endswith("**")
            paragraph.add_run(token[2:-2] if bold else token).bold = True if bold else None


def table_widths(headers):
    if len(headers) == 3:
        if headers[0] == "Session":
            return [1.40, 2.60, 2.94]
        if headers[0] == "Simulated session":
            return [1.35, 2.95, 2.64]
        if headers[0] == "Classes":
            return [1.25, 3.05, 2.64]
        return [3.30, 1.82, 1.82]
    if headers[-1] in ("Posts", "Families", "Monthly tuition", "Initial pupils per Class"):
        return [5.14, 1.80]
    if headers[0] in ("Time", "Classes", "Stage"):
        return [1.45, 5.49]
    if headers[0] == "Combination":
        return [2.12, 4.82]
    return [2.10, 4.84]


def add_table(document, rows):
    headers, body = rows[0], rows[1:]
    widths = table_widths(headers)
    table = document.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    properties = table._tbl.tblPr
    borders = element("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        borders.append(element(f"w:{edge}", val="single", sz="4", color="D9D9D9"))
    properties.append(borders)
    margins = element("w:tblCellMar")
    for edge, size in (("top", 75), ("bottom", 75), ("left", 110), ("right", 110)):
        margins.append(element(f"w:{edge}", w=size, type="dxa"))
    properties.append(margins)
    for column, width in zip(table.columns, widths):
        column.width = Inches(width)
    for row_index, values in enumerate([headers, *body]):
        row = table.rows[0] if row_index == 0 else table.add_row()
        row._tr.get_or_add_trPr().append(element("w:cantSplit"))
        if row_index == 0:
            row._tr.get_or_add_trPr().append(element("w:tblHeader"))
        for index, (cell, value) in enumerate(zip(row.cells, values)):
            cell.width = Inches(widths[index])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            fill = "234C66" if row_index == 0 else ("F1F5F7" if row_index % 2 == 0 else "FFFFFF")
            cell._tc.get_or_add_tcPr().append(element("w:shd", fill=fill, val="clear"))
            paragraph = cell.paragraphs[0]
            paragraph.paragraph_format.space_before = Pt(0)
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.paragraph_format.line_spacing = 1.08
            paragraph.paragraph_format.keep_with_next = row_index == 0 or (
                len(rows) <= 3 and row_index < len(rows) - 1
            )
            if (index > 0 and re.fullmatch(r"[0-9, /]+", value)) or headers[index] in ("Posts", "Families", "Monthly tuition"):
                paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
            inline(paragraph, value)
            for run in paragraph.runs:
                run.font.size = Pt(10.5)
                run.font.color.rgb = RGBColor.from_string("FFFFFF" if row_index == 0 else "000000")
                if row_index == 0:
                    run.bold = True
    after = document.add_paragraph()
    after.paragraph_format.space_after = Pt(1)
    after.paragraph_format.space_before = Pt(0)
    after.paragraph_format.line_spacing = 0.3
    after.add_run().font.size = Pt(3)


def build(source=SOURCE, output=OUTPUT):
    document = Document()
    section = document.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = section.bottom_margin = Inches(0.72)
    section.left_margin = section.right_margin = Inches(0.78)
    section.header_distance = Inches(0.25)
    section.footer_distance = Inches(0.30)
    styles = document.styles
    for name in ("Normal", "Title", "Subtitle", "Heading 1", "Heading 2", "Heading 3", "List Bullet"):
        style = styles[name]
        style.font.name = "Arial"
        style.font.color.rgb = RGBColor(0, 0, 0)
        style._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), "Arial")
    styles["Normal"].font.size = Pt(11)
    styles["Normal"].paragraph_format.line_spacing = 1.12
    styles["Normal"].paragraph_format.space_after = Pt(6)
    styles["Normal"].paragraph_format.widow_control = True
    styles["Title"].font.size = Pt(24)
    styles["Title"].paragraph_format.space_after = Pt(9)
    styles["Heading 1"].font.size = Pt(16)
    styles["Heading 1"].paragraph_format.space_before = Pt(14)
    styles["Heading 1"].paragraph_format.space_after = Pt(7)
    styles["Heading 2"].font.size = Pt(12)
    styles["Heading 2"].paragraph_format.space_before = Pt(9)
    styles["Heading 2"].paragraph_format.space_after = Pt(5)
    for name in ("Title", "Heading 1", "Heading 2"):
        styles[name].paragraph_format.keep_with_next = True
    styles["List Bullet"].paragraph_format.space_after = Pt(4)
    styles["List Bullet"].paragraph_format.left_indent = Inches(0.16)
    styles["List Bullet"].paragraph_format.first_line_indent = Inches(-0.12)
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = footer.add_run("NextGen school brief  |  29 September 2026  |  ")
    run.font.size = Pt(8)
    run.font.color.rgb = RGBColor.from_string("666666")
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    footer._p.append(field)
    document.core_properties.title = "NextGen school brief"
    document.core_properties.subject = "School brief for founder review"
    document.core_properties.author = "Rahat"
    document.core_properties.keywords = "NextGen, school brief, review"
    document.core_properties.created = dt.datetime(2026, 9, 29, 0, 0)
    document.core_properties.modified = dt.datetime(2026, 9, 29, 0, 0)
    lines = source.read_text().splitlines()
    index = 0
    while index < len(lines):
        line = lines[index].strip()
        if not line or line.startswith("<!--"):
            index += 1
            continue
        if line.startswith("|"):
            rows = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                cells = [cell.strip() for cell in lines[index].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-+:?", cell) for cell in cells):
                    rows.append(cells)
                index += 1
            add_table(document, rows)
            continue
        if line.startswith("# "):
            paragraph = document.add_paragraph(style="Title")
            inline(paragraph, line[2:])
        elif line.startswith("## "):
            paragraph = document.add_paragraph(style="Heading 1")
            inline(paragraph, line[3:])
        elif line.startswith("### "):
            paragraph = document.add_paragraph(style="Heading 2")
            inline(paragraph, line[4:])
        elif line.startswith("- "):
            inline(document.add_paragraph(style="List Bullet"), line[2:])
        else:
            paragraph = document.add_paragraph()
            inline(paragraph, line)
            following = index + 1
            while following < len(lines) and not lines[following].strip():
                following += 1
            if following < len(lines) and lines[following].strip().startswith("|"):
                paragraph.paragraph_format.keep_with_next = True
        index += 1
    # The bundled default template may add a blue rule to Title. This review uses typography only.
    for container in (document.styles.element, document.element):
        for border in container.xpath(".//w:pBdr"):
            border.getparent().remove(border)
    output.parent.mkdir(parents=True, exist_ok=True)
    document.save(output)
    print(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    build(args.source, args.output)
