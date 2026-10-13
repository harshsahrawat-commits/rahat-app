"""Page furniture shared by every rendered NextGen document: letterhead, headings, fields, tables, signatures.

Tables wrap long cell text onto extra lines instead of clipping it, and repeat
their header row on a new page, so no value is ever cut off or hidden (the
document check in the contract fails on clipping). Before any text is drawn it
is checked against the font's character map, so a missing glyph stops the run
instead of printing a box.
"""

import datetime as dt

from ..render import fonts
from ..render.pdf import NextGenPDF

SCHOOL = "NextGen Public School"
ADDRESS = "Plot 7, Sector 9, Rohini, Delhi 110085 (fictional campus)"
AFFILIATION = "CBSE (fictional affiliation; no real affiliation number)"
INK = (20, 20, 20)
MUTED = (90, 90, 90)
RULE = (150, 150, 150)
SHADE = (236, 236, 236)
ACCENT = (40, 64, 110)

MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


def long_date(value):
    """'2025-09-26' or a date -> '26 September 2025'."""
    if value is None:
        return ""
    if isinstance(value, str):
        value = dt.date.fromisoformat(value[:10])
    return f"{value.day} {MONTHS[value.month - 1]} {value.year}"


def short_date(value):
    """'2025-09-26' -> '26-09-2025' (the day-first form Indian school registers use)."""
    if not value:
        return ""
    return f"{value[8:10]}-{value[5:7]}-{value[0:4]}"


def rupees(paise):
    """Integer paise -> 'Rs 6,000.00' with Indian digit grouping."""
    sign = "-" if paise < 0 else ""
    paise = abs(paise)
    whole, part = divmod(paise, 100)
    digits = str(whole)
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join(groups) + "," + tail
    return f"{sign}Rs {digits}.{part:02d}"


def check_glyphs(text):
    missing = fonts.missing_glyphs(text)
    if missing:
        raise ValueError(f"text has characters the pinned font cannot draw: {missing!r} in {text[:80]!r}")


class DocPDF(NextGenPDF):
    """A NextGen document page with the school letterhead and wrapping tables."""

    def __init__(self, issue_date, title="", orientation="P", label=None):
        if isinstance(issue_date, str):
            issue_date = dt.date.fromisoformat(issue_date[:10])
        kwargs = {"label": label} if label else {}
        super().__init__(issue_date, title=title, orientation=orientation, **kwargs)
        self.set_text_color(*INK)
        self.set_draw_color(*RULE)
        self.set_line_width(0.2)

    # -- text primitives ------------------------------------------------------------------------------
    def font(self, size=9.5, bold=False, family=fonts.LATIN):
        self.set_font(family, "B" if bold else "", size)

    def text_width(self):
        return self.w - self.l_margin - self.r_margin

    def line_text(self, text, size=9.5, bold=False, h=None, align="L", color=INK):
        text = str(text)
        check_glyphs(text)
        self.font(size, bold)
        self.set_text_color(*color)
        self.multi_cell(0, h or size * 0.48, text, align=align, new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(*INK)

    def para(self, text, size=9.5, gap=1.5, bold=False, color=INK):
        self.line_text(text, size=size, bold=bold, color=color)
        self.ln(gap)

    def heading(self, text, size=10.5, gap=1.2):
        self.ensure(14)
        self.ln(1.5)
        self.font(size, True)
        self.set_text_color(*ACCENT)
        check_glyphs(text)
        self.cell(0, size * 0.55, text, new_x="LMARGIN", new_y="NEXT")
        self.set_draw_color(*ACCENT)
        self.line(self.l_margin, self.get_y() + 0.4, self.w - self.r_margin, self.get_y() + 0.4)
        self.set_draw_color(*RULE)
        self.set_text_color(*INK)
        self.ln(gap + 0.6)

    def ensure(self, height):
        """Start a new page if fewer than `height` mm remain above the bottom margin."""
        if self.get_y() + height > self.page_break_trigger:
            self.add_page()

    # -- letterhead -------------------------------------------------------------------------------------
    def letterhead(self, title, subtitle=None, ref=None, date=None, extra=None):
        """School name and address, the document title, and its reference number and date."""
        self.add_page()
        self.font(15, True)
        self.set_text_color(*ACCENT)
        self.cell(0, 7.5, SCHOOL, align="C", new_x="LMARGIN", new_y="NEXT")
        self.font(8.2)
        self.set_text_color(*MUTED)
        self.cell(0, 4.2, ADDRESS, align="C", new_x="LMARGIN", new_y="NEXT")
        self.cell(0, 4.2, f"{AFFILIATION}  |  Fictional demo data", align="C", new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(*INK)
        self.set_draw_color(*ACCENT)
        self.set_line_width(0.5)
        self.line(self.l_margin, self.get_y() + 1.2, self.w - self.r_margin, self.get_y() + 1.2)
        self.set_line_width(0.2)
        self.set_draw_color(*RULE)
        self.ln(3.2)
        check_glyphs(title)
        self.font(12.5, True)
        self.multi_cell(0, 6.2, title, align="C", new_x="LMARGIN", new_y="NEXT")
        if subtitle:
            self.font(9.5)
            check_glyphs(subtitle)
            self.multi_cell(0, 4.8, subtitle, align="C", new_x="LMARGIN", new_y="NEXT")
        if ref or date or extra:
            self.ln(1)
            self.font(8.5)
            left = f"Ref: {ref}" if ref else ""
            right = f"Date: {long_date(date)}" if date else ""
            half = self.text_width() / 2
            check_glyphs(left + right)
            self.cell(half, 4.6, left)
            self.cell(half, 4.6, right, align="R", new_x="LMARGIN", new_y="NEXT")
            if extra:
                check_glyphs(extra)
                self.set_text_color(*MUTED)
                self.multi_cell(0, 4.2, extra, align="L", new_x="LMARGIN", new_y="NEXT")
                self.set_text_color(*INK)
        self.ln(2)

    # -- labelled fields ---------------------------------------------------------------------------------
    def fields(self, pairs, columns=2, size=8.8, label_share=0.38):
        """A grid of 'label: value' pairs, `columns` across, wrapping long values."""
        width = self.text_width() / columns
        label_w = width * label_share
        value_w = width - label_w
        line_h = size * 0.47
        rows = [pairs[i:i + columns] for i in range(0, len(pairs), columns)]
        for row in rows:
            heights = []
            wrapped = []
            for label, value in row:
                value = "" if value is None else str(value)
                check_glyphs(label + value)
                self.font(size)
                lines = self._wrap(value, value_w - 1.5) or [""]
                self.font(size, True)
                label_lines = self._wrap(label, label_w - 1.5) or [""]
                wrapped.append((label_lines, lines))
                heights.append(max(len(lines), len(label_lines)) * line_h + 1.4)
            row_h = max(heights)
            self.ensure(row_h)
            y = self.get_y()
            for index, (label_lines, lines) in enumerate(wrapped):
                x = self.l_margin + index * width
                self.font(size, True)
                self.set_text_color(*MUTED)
                for n, text in enumerate(label_lines):
                    self.set_xy(x, y + 0.7 + n * line_h)
                    self.cell(label_w, line_h, text)
                self.set_text_color(*INK)
                self.font(size)
                for n, text in enumerate(lines):
                    self.set_xy(x + label_w, y + 0.7 + n * line_h)
                    self.cell(value_w, line_h, text)
            self.set_xy(self.l_margin, y + row_h)
        self.ln(1)

    # -- tables --------------------------------------------------------------------------------------------
    def _wrap(self, text, width):
        """Greedy word wrap at the current font; a word longer than the width is split by characters."""
        text = str(text)
        if not text:
            return []
        if width < 4:
            raise ValueError(f"column too narrow to wrap text ({width:.1f} mm): {text[:40]!r}")
        lines = []
        for paragraph in text.split("\n"):
            current = ""
            for word in paragraph.split(" "):
                candidate = word if not current else current + " " + word
                if self.get_string_width(candidate) <= width:
                    current = candidate
                    continue
                if current:
                    lines.append(current)
                while self.get_string_width(word) > width:
                    cut = len(word)
                    while cut > 1 and self.get_string_width(word[:cut]) > width:
                        cut -= 1
                    lines.append(word[:cut])
                    word = word[cut:]
                current = word
            lines.append(current)
        return lines

    def table(self, header, rows, widths, aligns=None, size=8, line_h=None, header_fill=SHADE, shade_rows=None, bold_rows=None):
        """A bordered table across the text width; `widths` are relative column weights.

        Cells wrap; a row never splits across pages; the header repeats on each new page.
        """
        total = sum(widths)
        widths = [w / total * self.text_width() for w in widths]
        aligns = aligns or ["L"] * len(widths)
        line_h = line_h or size * 0.46
        shade_rows = shade_rows or set()
        bold_rows = bold_rows or set()

        def draw(cells, bold=False, fill=None):
            self.font(size, bold)
            wrapped = []
            for value, width in zip(cells, widths):
                value = "" if value is None else str(value)
                check_glyphs(value)
                # cell() pads the text by c_margin on each side, inside the 0.8 mm inset
                wrapped.append(self._wrap(value, width - 1.6 - 2 * self.c_margin) or [""])
            row_h = max(len(lines) for lines in wrapped) * line_h + 1.2
            if self.get_y() + row_h > self.page_break_trigger:
                self.add_page()
                if header and not bold:
                    draw(header, True, header_fill)
                    self.font(size, bold)
            x0, y0 = self.l_margin, self.get_y()
            x = x0
            for lines, width, align in zip(wrapped, widths, aligns):
                if fill:
                    self.set_fill_color(*fill)
                    self.rect(x, y0, width, row_h, style="DF")
                else:
                    self.rect(x, y0, width, row_h)
                for n, text in enumerate(lines):
                    self.set_xy(x + 0.8, y0 + 0.6 + n * line_h)
                    self.cell(width - 1.6, line_h, text, align=align)
                x += width
            self.set_xy(x0, y0 + row_h)

        if header:
            self.ensure(line_h * 2 + 4)
            draw(header, True, header_fill)
        for index, row in enumerate(rows):
            draw(row, index in bold_rows, SHADE if index in shade_rows else None)
        self.ln(1.5)

    # -- closing ---------------------------------------------------------------------------------------
    def signatures(self, entries, gap=12):
        """Signature blocks side by side: (name, role) pairs. The documents are unsigned prints; the line names the signatory."""
        self.ensure(gap + 12)
        self.ln(gap)
        width = self.text_width() / max(len(entries), 1)
        y = self.get_y()
        for index, (name, role) in enumerate(entries):
            x = self.l_margin + index * width
            self.line(x + 4, y, x + width - 6, y)
            self.font(8.5, True)
            check_glyphs(name + role)
            self.set_xy(x + 4, y + 1)
            self.cell(width - 10, 4.4, name)
            self.font(8)
            self.set_text_color(*MUTED)
            self.set_xy(x + 4, y + 5.2)
            self.cell(width - 10, 4.2, role)
            self.set_text_color(*INK)
        self.set_xy(self.l_margin, y + 11)

    def note_box(self, text, size=8.5, fill=SHADE):
        """A shaded box for a status line (pending result, correction notice, simulated label)."""
        check_glyphs(text)
        self.font(size, True)
        lines = self._wrap(text, self.text_width() - 4)
        h = len(lines) * size * 0.47 + 3
        self.ensure(h + 2)
        y = self.get_y()
        self.set_fill_color(*fill)
        self.rect(self.l_margin, y, self.text_width(), h, style="DF")
        for n, line in enumerate(lines):
            self.set_xy(self.l_margin + 2, y + 1.5 + n * size * 0.47)
            self.cell(self.text_width() - 4, size * 0.47, line)
        self.set_xy(self.l_margin, y + h + 2)
