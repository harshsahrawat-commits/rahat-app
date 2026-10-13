"""The base PDF every NextGen document is drawn on.

The creation date is the document's fictional issue date at 09:00 IST, so
fpdf2's file ID (derived from content plus that date) is stable; no XMP block
is written because fpdf2 would stamp it with the wall clock. Every page carries
the fictional-data label in its footer.
"""

import datetime as dt

from fpdf import FPDF

from . import fonts

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
LABEL = "Fictional demo data: NextGen Public School"
PRODUCER = "NextGen generator v1"


def issue_datetime(issue_date):
    return dt.datetime(issue_date.year, issue_date.month, issue_date.day, 9, 0, tzinfo=IST)


class NextGenPDF(FPDF):
    def __init__(self, issue_date, title="", label=LABEL, orientation="P"):
        super().__init__(orientation=orientation, unit="mm", format="A4")
        self.set_creation_date(issue_datetime(issue_date))
        self.set_producer(PRODUCER)
        self.set_creator(PRODUCER)
        if title:
            self.set_title(title)
        self.set_author("NextGen Public School (fictional)")
        self.label = label
        fonts.register(self)
        self.set_auto_page_break(True, margin=16)
        self.set_margins(14, 14, 14)
        self.alias_nb_pages()

    def footer(self):
        self.set_y(-11)
        self.set_font(fonts.LATIN, size=7.5)
        self.set_text_color(70, 70, 70)
        self.cell(0, 5, f"{self.label}  |  page {self.page_no()} of {{nb}}", align="C")
        self.set_text_color(0, 0, 0)

    def to_bytes(self):
        return bytes(self.output())
