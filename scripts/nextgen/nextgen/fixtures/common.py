"""Shared pieces for the fixtures: a small document model and its renderers, and the canonical lookups.

A Doc (title, reference, date, fields, tables, paragraphs, signatures) can be
printed as a digital PDF, a Word file, a synthetic scan or a synthetic photo,
so the same paperwork appears in several formats with the same facts. On a
"filled-in" form the values are written in the handwriting face in blue ink,
on ruled lines, as on a printed form completed by hand. Interview transcripts
and table exports have their own small writers.
"""

import datetime as dt
from dataclasses import dataclass, field

from ..documents.canon import Canon
from ..documents.layout import DocPDF, check_glyphs
from ..documents.registers import name_on
from ..render import docx as docx_render
from ..render import fonts, scan
from ..render.pdf import LABEL
from ..rng import stream

INK = (24, 48, 140)


@dataclass
class Doc:
    title: str
    date: str
    ref: str = None
    subtitle: str = None
    to: str = None
    intro: list = field(default_factory=list)          # paragraphs before the fields
    fields: list = field(default_factory=list)         # (label, value)
    tables: list = field(default_factory=list)         # (heading, header, rows, widths)
    outro: list = field(default_factory=list)          # paragraphs after the tables
    sign: list = field(default_factory=list)           # (name, role)
    filled: bool = False                               # values written by hand on a printed form
    letterhead: bool = True
    columns: int = 1
    extra_page: tuple = None                           # (heading, fields) printed on a second page


def pdf_of(doc, label_extra=None):
    """The Doc as PDF bytes (also the source page of a scan or photo)."""
    pdf = DocPDF(doc.date, title=doc.title)
    if doc.letterhead:
        pdf.letterhead(doc.title, subtitle=doc.subtitle, ref=doc.ref, date=doc.date if not doc.filled else None,
                       extra=label_extra)
    else:
        pdf.add_page()
        pdf.line_text(doc.title, size=12, bold=True)
        pdf.ln(2)
    if doc.to:
        pdf.para(doc.to)
    for text in doc.intro:
        _paragraph(pdf, text, doc.filled)
    if doc.fields:
        if doc.filled:
            _filled_fields(pdf, doc.fields, doc.date)
        else:
            pdf.fields(doc.fields, columns=doc.columns, label_share=0.32 if doc.columns == 1 else 0.38)
    for heading, header, rows, widths in doc.tables:
        if heading:
            pdf.heading(heading)
        if doc.filled:
            _filled_table(pdf, header, rows, widths)
        else:
            pdf.table(header, rows, widths, size=8)
    for text in doc.outro:
        _paragraph(pdf, text, False)
    if doc.sign:
        pdf.signatures(doc.sign)
    if doc.extra_page:
        heading, pairs = doc.extra_page
        pdf.add_page()
        pdf.heading(heading)
        if doc.filled:
            _filled_fields(pdf, pairs, doc.date)
        else:
            pdf.fields(pairs, columns=1, label_share=0.32)
    return pdf.to_bytes(), len(pdf.pages)


def _paragraph(pdf, text, hand):
    if hand:
        _hand_text(pdf, text)
    else:
        pdf.para(text)


def _hand_text(pdf, text, size=13):
    check_glyphs(text)
    pdf.set_font(fonts.HAND, "", size)
    pdf.set_text_color(*INK)
    pdf.multi_cell(0, size * 0.5, text, new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(20, 20, 20)
    pdf.ln(1)


def _filled_fields(pdf, pairs, date):
    """Printed labels with ruled lines, the values written over the lines by hand."""
    width = pdf.text_width()
    label_w = width * 0.34
    for label, value in pairs + [("Date", dt.date.fromisoformat(date[:10]).strftime("%d/%m/%Y"))]:
        value = "" if value is None else str(value)
        check_glyphs(label + value)
        pdf.ensure(10)
        y = pdf.get_y()
        pdf.set_font(fonts.LATIN, "", 9)
        pdf.set_xy(pdf.l_margin, y + 2.5)
        pdf.cell(label_w, 5, label)
        pdf.line(pdf.l_margin + label_w, y + 7.8, pdf.l_margin + width, y + 7.8)
        pdf.set_font(fonts.HAND, "", 13.5)
        pdf.set_text_color(*INK)
        pdf.set_xy(pdf.l_margin + label_w + 2, y + 0.8)
        pdf.cell(width - label_w - 2, 6.5, value)
        pdf.set_text_color(20, 20, 20)
        pdf.set_xy(pdf.l_margin, y + 9.5)


def _filled_table(pdf, header, rows, widths):
    """A printed grid whose cells are filled in by hand."""
    total = sum(widths)
    widths = [w / total * pdf.text_width() for w in widths]
    pdf.set_font(fonts.LATIN, "B", 8.5)
    x0 = pdf.l_margin
    y = pdf.get_y()
    for text, w in zip(header, widths):
        pdf.set_xy(x0, y)
        pdf.cell(w, 6.5, str(text), border=1, align="C")
        x0 += w
    pdf.set_xy(pdf.l_margin, y + 6.5)
    for row in rows:
        pdf.ensure(7.5)
        y = pdf.get_y()
        x0 = pdf.l_margin
        for text, w in zip(row, widths):
            text = "" if text is None else str(text)
            check_glyphs(text)
            pdf.rect(x0, y, w, 7.5)
            pdf.set_font(fonts.HAND, "", 12.5)
            pdf.set_text_color(*INK)
            pdf.set_xy(x0 + 0.8, y + 0.6)
            pdf.cell(w - 1.6, 6.3, text, align="C" if len(text) <= 3 else "L")
            pdf.set_text_color(20, 20, 20)
            x0 += w
        pdf.set_xy(pdf.l_margin, y + 7.5)
    pdf.ln(2)


def docx_of(doc):
    document = docx_render.new_document()
    document.add_heading("NextGen Public School", level=1)
    document.add_heading(doc.title, level=2)
    if doc.subtitle:
        document.add_paragraph(doc.subtitle)
    meta = []
    if doc.ref:
        meta.append(f"Ref: {doc.ref}")
    meta.append(f"Date: {dt.date.fromisoformat(doc.date[:10]).strftime('%d %B %Y')}")
    document.add_paragraph("    ".join(meta))
    if doc.to:
        document.add_paragraph(doc.to)
    for text in doc.intro:
        document.add_paragraph(text)
    if doc.fields:
        table = document.add_table(rows=0, cols=2)
        table.style = "Table Grid"
        for label, value in doc.fields:
            cells = table.add_row().cells
            cells[0].text = label
            cells[1].text = "" if value is None else str(value)
    for heading, header, rows, _ in doc.tables:
        if heading:
            document.add_heading(heading, level=3)
        table = document.add_table(rows=1, cols=len(header))
        table.style = "Table Grid"
        for cell, text in zip(table.rows[0].cells, header):
            cell.text = str(text)
        for row in rows:
            cells = table.add_row().cells
            for cell, text in zip(cells, row):
                cell.text = "" if text is None else str(text)
    for text in doc.outro:
        document.add_paragraph(text)
    for name, role in doc.sign:
        document.add_paragraph(f"\n{name}\n{role}")
    for text in [doc.title] + doc.intro + doc.outro + [str(v) for _, v in doc.fields]:
        check_glyphs(text)
    data = docx_render.to_bytes(document, dt.date.fromisoformat(doc.date[:10]), title=doc.title)
    return data, None


def scan_of(doc, key, **effects):
    data, _ = pdf_of(doc, label_extra="Synthetic scan of a printed form")
    return scan.scan(data, key, **effects)


def photo_of(doc, key, **effects):
    data, _ = pdf_of(doc, label_extra="Synthetic photo of a printed page")
    return scan.photo(data, key, **effects)


def transcript(key, kind, who, when, lines, note=None):
    """TXT bytes: the label line first, then the header and timestamped turns [(speaker, text)]."""
    head = [LABEL, f"Synthetic {kind} transcript (typed; no audio recording exists).", "",
            f"Speakers: {who}", f"Recorded: {when}"]
    if note:
        head.append(f"Note: {note}")
    head.append("")
    rng = stream(f"transcript:{key}")
    seconds = 0
    body = []
    for speaker, text in lines:
        check_glyphs(text)
        body.append(f"[{seconds // 60:02d}:{seconds % 60:02d}] {speaker}: {text}")
        seconds += 6 + len(text) // 14 + rng.below(5)
    return ("\n".join(head + body) + "\n").encode("utf-8"), {"pages": None}


class Ctx:
    """Canonical lookups the fixtures draw on, and a seeded chooser per fixture."""

    def __init__(self, out):
        self.canon = Canon(out)
        c = self.canon
        self.pupils = c.by_id("pupils")
        self.guardians = c.by_id("guardians")
        self.families = c.by_id("families")
        self.staff = c.by_id("staff_members")
        self.enrolments = c.all("enrolments")
        self.enrolment_of = {(e["pupil_id"], e["session"]): e for e in self.enrolments}
        self.links = c.group("guardian_links", "pupil_id")

    def rng(self, key):
        return stream(f"fixture:{key}")

    def name(self, pupil, day):
        return name_on(pupil, day)["full_name"]

    def primary_guardian(self, pupil_id, day=None):
        links = sorted(self.links[pupil_id], key=lambda l: (not l["primary_contact"], l["guardian_id"]))
        if day:
            links = [l for l in links if l["effective_from"] <= day and (l["effective_to"] is None or l["effective_to"] >= day)] or links
        return self.guardians[links[0]["guardian_id"]], links[0]

    def class_section(self, pupil_id, session):
        e = self.enrolment_of.get((pupil_id, session))
        return f"{e['class']}-{e['section']}" if e else ""

    def staff_name(self, person_id):
        return self.canon.staff_name(person_id)


def session_of(day):
    year = int(day[:4])
    return f"{year}-{str(year + 1)[2:]}" if day[5:7] >= "04" else f"{year - 1}-{str(year)[2:]}"
