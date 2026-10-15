"""Check 7: every generated document re-opened and checked, and a stratified set rendered for visual review.

For every file under sources/complete: it exists with the size and SHA-256 its source_artifact records, and its
type opens. PDFs (pypdfium2): the page count matches, every page carries the fictional-data label, the identifiers
the record names (report, admission, roll, letter and order numbers) are in the text, every character is in the
pinned Noto Sans character map (no missing glyph), no character lies outside the page (no clipping), and the fonts
are embedded. XLSX: every sheet opens and starts with the label, and the sheet count matches. CSV: it parses, its
row count matches and its name carries the nextgen-demo- label. The 240 representative fixtures are checked against
their inventory (hash, 30 per format, 30 per area, every required feature and pair kind present) and for their
labels. A stratified set of pages (every template, stage, period, correction, simulated Board statement, scan and
photo) is rendered under validation-previews/ for the reviewer, up to 12 JPEG previews go in validation/previews/,
and the review notes in validate/review_notes.json are matched to the rendered pages by hash.
"""

import csv
import hashlib
import io
import json
import multiprocessing
import re
from collections import Counter
from pathlib import Path

from .base import LABEL, ROOT, SESSIONS, Check

CMD = ".venv/bin/python validate_package.py --only documents"
SIMULATED = "SIMULATED RESULT"
REQUIRED_FEATURES = {"multi_purpose", "multi_page", "rotated", "faint", "handwritten", "formula_with_cached_value", "stale_cached_total",
                     "leading_zero_ids", "identical_names", "alias_spelling", "reply_thread", "interview_transcript", "superseded_version",
                     "mistaken_statement", "repeated_content"}
PAIR_KINDS = {"superseded_policy", "mistaken_interviewee", "repeated_content"}
_COVERED = None


def font_cmap():
    """Code points of the pinned Noto Sans and Patrick Hand fonts, read from the font cache named in pins.json."""
    from fontTools.ttLib import TTFont
    pins = json.loads((ROOT / "scripts/nextgen/pins.json").read_text(encoding="utf-8"))
    covered = set()
    for pin in pins["fonts"]:
        covered |= set(TTFont(str(ROOT / pins["cache_dir"] / pin["file"]), lazy=True).getBestCmap())
    return frozenset(covered)


def _init():
    global _COVERED
    _COVERED = font_cmap()


def check_pdf(job):
    """Worker: (path, expected pages, identifiers, label) -> list of problems."""
    import pypdfium2 as pdfium
    path, pages, identifiers, label = job
    data = Path(path).read_bytes()
    problems = []
    try:
        document = pdfium.PdfDocument(data)
    except Exception as error:
        return [f"does not open: {error}"]
    if pages is not None and len(document) != pages:
        problems.append(f"{len(document)} pages, record says {pages}")
    text_all = []
    for index in range(len(document)):
        page = document[index]
        width, height = page.get_size()
        textpage = page.get_textpage()
        text = textpage.get_text_range()
        text_all.append(text)
        if label not in text:
            problems.append(f"page {index + 1} has no label")
        missing = sorted({ch for ch in text if ord(ch) >= 0x20 and not ch.isspace() and ord(ch) not in _COVERED and ch != "￾"})
        if missing:
            problems.append(f"page {index + 1}: characters outside the pinned fonts {missing[:5]}")
        for i in range(textpage.count_chars()):
            left, bottom, right, top = textpage.get_charbox(i)
            if right - left > 0 and (left < -0.5 or bottom < -0.5 or right > width + 0.5 or top > height + 0.5):
                problems.append(f"page {index + 1}: text outside the page at char {i}")
                break
        textpage.close()
        page.close()
    document.close()
    joined = " ".join(text_all).replace("\r", " ").replace("\n", " ")
    for ident in identifiers:
        if ident not in joined:
            problems.append(f"identifier {ident!r} not in the text")
    if b"/FontFile2" not in data or re.search(rb"/BaseFont\s*/(Helvetica|Times|Courier)", data):
        problems.append("fonts not embedded")
    return problems


class Documents:
    def __init__(self, pkg, facts):
        self.pkg, self.facts = pkg, facts
        self.out = pkg.out
        self.artifacts = pkg.all("source_artifacts")

    def identifiers(self, a):
        """The numbers a document must show, from the canonical records it carries."""
        fam = a["family"]
        if fam == "report_cards":
            report = self.reports.get(a["path"])
            return [report["report_no"], report["admission_no"]] if report else []
        if fam == "board_statements":
            return [SIMULATED, Path(a["path"]).stem.rsplit("-v", 1)[0]]
        if fam in ("appointment_letters", "authority_orders", "ptm_circulars", "orientation_notices"):
            number = self.numbers.get(Path(a["path"]).stem)
            return [number] if number else [f"(no record numbered {Path(a['path']).stem})"]
        return []

    def files_check(self):
        files = Check("document_files", "Every rendered document exists with the size and SHA-256 its source_artifact records", CMD)
        pdfs = Check("pdf_documents", "Every PDF opens with the recorded page count; every page carries the label; the identifiers are in "
                     "the text; no missing glyph; no text off the page; fonts embedded", CMD)
        sheets = Check("spreadsheet_and_csv_documents", "Every XLSX opens with the label on each sheet and the recorded sheet count; every "
                       "CSV parses with the recorded row count and a nextgen-demo- name", CMD)
        self.reports = {r["artifact_path"]: r for r in self.pkg.stream("reports")}
        # letter, order, circular and notice numbers, keyed as their file names spell them ("/" becomes "-")
        self.numbers = {}
        for family, field in (("appointments", "letter_no"), ("authority_changes", "order_no"), ("ptms", "circular_no"),
                              ("orientations", "notice_no")):
            for r in self.pkg.all(family):
                self.numbers[r[field].replace("/", "-")] = r[field]
        jobs = []
        for a in self.artifacts:
            path = self.out / a["path"]
            files.actual += 1
            if not files.require(path.exists(), f"{a['path']} missing"):
                continue
            data = path.read_bytes()
            files.require(len(data) == a["bytes"] and hashlib.sha256(data).hexdigest() == a["sha256"], f"{a['path']}: size or hash differs")
            if path.suffix == ".pdf":
                label = "SIMULATED RESULT - Fictional demo data: NextGen Public School" if a["family"] == "board_statements" else LABEL
                jobs.append((str(path), a["pages"], self.identifiers(a), label))
            elif path.suffix == ".xlsx":
                sheets.actual += 1
                try:
                    from openpyxl import load_workbook
                    book = load_workbook(io.BytesIO(data), read_only=True)
                    sheets.require(len(book.worksheets) == a["sheets"], f"{a['path']}: {len(book.worksheets)} sheets, record says {a['sheets']}")
                    for sheet in book.worksheets:
                        first = next(sheet.iter_rows(min_row=1, max_row=1, values_only=True), (None,))
                        sheets.require(first and first[0] == LABEL, f"{a['path']} sheet {sheet.title}: no label in row 1")
                    book.close()
                except Exception as error:
                    sheets.fail(f"{a['path']}: does not open ({error})")
            elif path.suffix == ".csv":
                sheets.actual += 1
                rows = list(csv.reader(io.StringIO(data.decode("utf-8"))))
                sheets.require(len(rows) - 1 == a["rows"] and path.name.startswith("nextgen-demo-"),
                               f"{a['path']}: {len(rows) - 1} rows, record says {a['rows']}")
        with multiprocessing.get_context("spawn").Pool(max(1, (multiprocessing.cpu_count() or 2) - 1), initializer=_init) as pool:
            for job, problems in zip(jobs, pool.imap(check_pdf, jobs, chunksize=16)):
                pdfs.actual += 1
                for p in problems:
                    pdfs.fail(f"{Path(job[0]).relative_to(self.out)}: {p}")
        files.expected = len(self.artifacts)
        pdfs.expected = len(jobs)
        sheets.expected = sheets.actual
        return [files, pdfs, sheets]

    def fixtures_check(self):
        check = Check("representative_fixtures", "240 representative files match their inventory (hash), 30 per format and per area, carry "
                      "their labels, and cover every required feature and matched-pair kind", CMD)
        inventory = json.loads((self.out / "sources/representative/inventory.json").read_text(encoding="utf-8"))
        files = inventory["files"]
        check.expected = 240
        formats, areas, features = Counter(), Counter(), set()
        for f in files:
            check.actual += 1
            path = self.out / f["path"]
            data = path.read_bytes() if path.exists() else b""
            check.require(hashlib.sha256(data).hexdigest() == f["sha256"], f"{f['path']}: hash differs from the inventory")
            formats[f["format"]] += 1
            areas[f["area"]] += 1
            features.update(f["features"])
            fmt = f["format"]
            if fmt == "csv":
                check.require(path.name.startswith("nextgen-demo-"), f"{f['path']}: CSV without the nextgen-demo- name")
            elif fmt == "txt":
                check.require(data.decode("utf-8").split("\n", 1)[0] == LABEL, f"{f['path']}: first line is not the label")
            elif fmt == "eml":
                text = data.decode("utf-8")
                check.require(f"X-NextGen-Demo: {LABEL}" in text and f"[{LABEL}]" in text, f"{f['path']}: no demo header or body line")
            elif fmt == "docx":
                from docx import Document
                header = Document(io.BytesIO(data)).sections[0].header.paragraphs[0].text
                check.require(header == LABEL, f"{f['path']}: no label in the page header")
            elif fmt == "xlsx":
                from openpyxl import load_workbook
                book = load_workbook(io.BytesIO(data), read_only=True)
                check.require(all(next(s.iter_rows(max_row=1, values_only=True))[0] == LABEL for s in book.worksheets), f"{f['path']}: no label")
            elif fmt == "pdf":
                check.require(not check_pdf_label(data), f"{f['path']}: a page without the label")
        check.require(set(formats.values()) == {30} and len(formats) == 8, f"per format {dict(formats)}")
        check.require(set(areas.values()) == {30} and len(areas) == 8, f"per area {dict(areas)}")
        check.require(REQUIRED_FEATURES <= features, f"features missing: {sorted(REQUIRED_FEATURES - features)}")
        kinds = {p["kind"] for p in inventory["pairs"]}
        check.require(PAIR_KINDS <= kinds, f"pair kinds missing: {sorted(PAIR_KINDS - kinds)}")
        check.note(f"{len(inventory['pairs'])} matched pairs; features covered: {', '.join(sorted(features))}")
        return check


def check_pdf_label(data):
    import pypdfium2 as pdfium
    document = pdfium.PdfDocument(data)
    bad = [i for i in range(len(document)) if LABEL not in document[i].get_textpage().get_text_range()]
    document.close()
    return bad


# -- stratified visual review -----------------------------------------------------------------------------------
def review_selection(pkg):
    """(review id, relative path, page) for every template, stage, period and edge case; deterministic."""
    artifacts = pkg.all("source_artifacts")
    by_family = {}
    for a in artifacts:
        by_family.setdefault(a["family"], []).append(a)
    reports = {r["artifact_path"]: r for r in pkg.stream("reports")}
    pick = []
    seen = set()
    for a in sorted(by_family.get("report_cards", []), key=lambda a: a["path"]):
        r = reports[a["path"]]
        key = (r["card"], r["period"], r["version"] > 1, bool(r["stage_end_summary_id"]))
        if key not in seen:
            seen.add(key)
            pick.append((f"report-{r['card']}-{r['period']}" + ("-corrected" if r["version"] > 1 else "") + ("-stage-end" if r["stage_end_summary_id"] else ""),
                         a["path"], a["pages"] if r["stage_end_summary_id"] else 1))
    for fam, wanted in (("institutional_packet", ("01-profile", "02-calendar", "05-staff", "07-transport", "10-safety", "12-circular")),
                        ("board_statements", ("/main/", "/second/", "/supplementary/", "-v2.pdf")),
                        ("appointment_letters", ("APPT-2004", "APPT-2022")), ("authority_orders", ("AUTH",)),
                        ("xii_completion_registers", (SESSIONS[-1],)), ("ptm_circulars", ("PTM-2", "PTM-4")),
                        ("orientation_notices", ("ORIENTATION",))):
        items = sorted(by_family.get(fam, []), key=lambda a: a["path"])
        for w in wanted:
            a = next((x for x in items if w in x["path"] and (fam != "institutional_packet" or SESSIONS[-1] in x["path"])), None)
            if a:
                pick.append((f"{fam.replace('_', '-')}-{w.strip('/').strip('-').lower().replace('.pdf', '')}", a["path"], 1))
    # a PTM moved off its ordinary date: its circular must give the new date and the reason
    moved = sorted(p["circular_no"] for p in pkg.all("ptms") if p["moved"])
    if moved:
        a = next((x for x in by_family.get("ptm_circulars", []) if x["path"].endswith(moved[0].replace("/", "-") + ".pdf")), None)
        if a:
            pick.append(("ptm-circulars-moved", a["path"], 1))
    inventory = json.loads((pkg.out / "sources/representative/inventory.json").read_text(encoding="utf-8"))
    taken = Counter()
    for f in inventory["files"]:
        if f["format"] in ("pdf", "png", "jpeg") and taken[f["format"]] < 3 and (f["format"] != "pdf" or taken["pdf"] < 2):
            if f["format"] == "png" and "multi_page" not in f["features"] and taken["png"] == 0:
                continue
            taken[f["format"]] += 1
            pick.append((f"fixture-{f['id']}", f["path"], 1))
    return pick


def render_previews(pkg):
    """Render the review set to validation-previews/ (PNG, not committed) and up to 12 JPEGs to validation/previews/."""
    import pypdfium2 as pdfium
    from PIL import Image
    out_dir = pkg.out / "validation-previews"
    keep_dir = pkg.out / "validation" / "previews"
    for folder in (out_dir, keep_dir):
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.iterdir():
            old.unlink()
    rendered = []
    for review_id, rel, page in review_selection(pkg):
        path = pkg.out / rel
        if path.suffix == ".pdf":
            document = pdfium.PdfDocument(str(path))
            image = document[page - 1].render(scale=1.3).to_pil().convert("RGB")
            document.close()
        else:
            image = Image.open(path).convert("RGB")
        buffer = io.BytesIO()
        image.save(buffer, format="PNG", optimize=False, compress_level=6)
        png = buffer.getvalue()
        (out_dir / f"{review_id}.png").write_bytes(png)
        rendered.append({"id": review_id, "path": rel, "page": page, "source_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                         "preview": f"validation-previews/{review_id}.png"})
    for item in rendered[:12]:
        image = Image.open(pkg.out / item["preview"]).convert("RGB")
        image.thumbnail((900, 1270))
        quality = 70
        while True:
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=quality, optimize=False, progressive=False, subsampling=2)
            if len(buffer.getvalue()) <= 120_000 or quality <= 30:
                break
            quality -= 10
        (keep_dir / f"{item['id']}.jpg").write_bytes(buffer.getvalue())
        item["committed_preview"] = f"validation/previews/{item['id']}.jpg"
    return rendered


def review_check(pkg, facts):
    check = Check("visual_review", "Every template, stage, period, correction, simulated statement, scan and photo in the stratified set "
                  "was looked at; each note names the exact file (SHA-256) it judged, so a changed template needs a new review", CMD)
    rendered = render_previews(pkg)
    notes_path = ROOT / "scripts/nextgen/validate/review_notes.json"
    notes = json.loads(notes_path.read_text(encoding="utf-8")) if notes_path.exists() else {}
    for item in rendered:
        check.actual += 1
        note = notes.get(item["id"])
        if not note:
            check.fail(f"{item['id']}: not reviewed yet")
        elif note.get("source_sha256") != item["source_sha256"]:
            check.fail(f"{item['id']}: the file changed since it was reviewed")
        elif note.get("verdict") != "ok":
            check.fail(f"{item['id']}: review found a problem: {note.get('finding')}")
        item["note"] = note
    check.expected = len(rendered)
    facts["review"] = rendered
    return check


def run(pkg, facts):
    d = Documents(pkg, facts)
    return d.files_check() + [d.fixtures_check(), review_check(pkg, facts)]
