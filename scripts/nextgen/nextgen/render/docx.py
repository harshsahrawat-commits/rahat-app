"""Word documents with fixed core properties and the fictional-data label in the page header.

The font is named, not embedded (Word documents rarely embed fonts): Noto Sans,
the same face as the PDFs.
"""

import datetime as dt
import io

from docx import Document

from ..stable_zip import normalise_office
from .pdf import LABEL, PRODUCER


def new_document(label=LABEL):
    document = Document()
    document.styles["Normal"].font.name = "Noto Sans"
    header = document.sections[0].header.paragraphs[0]
    header.text = label
    return document


def to_bytes(document, issue_date, title=""):
    issued = dt.datetime(issue_date.year, issue_date.month, issue_date.day, 9, 0)
    props = document.core_properties
    props.author = PRODUCER
    props.last_modified_by = PRODUCER
    props.created = issued
    props.modified = issued
    props.last_printed = issued
    props.revision = 1
    props.title = title
    props.comments = LABEL
    buffer = io.BytesIO()
    document.save(buffer)
    return normalise_office(buffer.getvalue(), issued)
