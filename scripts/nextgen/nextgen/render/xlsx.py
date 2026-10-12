"""Excel workbooks with fixed core properties and string-typed identifiers.

openpyxl defaults "created" to now and overwrites "modified" at save; both are
pinned to the issue date and the ZIP is rebuilt by stable_zip. Identifiers are
written as text cells so leading zeros survive.
"""

import datetime as dt
import io

from openpyxl import Workbook

from ..stable_zip import normalise_office
from .pdf import LABEL, PRODUCER


def new_workbook():
    return Workbook()


def to_bytes(workbook, issue_date, title=""):
    issued = dt.datetime(issue_date.year, issue_date.month, issue_date.day, 9, 0)
    props = workbook.properties
    props.creator = PRODUCER
    props.lastModifiedBy = PRODUCER
    props.created = issued
    props.modified = issued
    props.title = title
    props.description = LABEL
    buffer = io.BytesIO()
    workbook.save(buffer)
    return normalise_office(buffer.getvalue(), issued)
