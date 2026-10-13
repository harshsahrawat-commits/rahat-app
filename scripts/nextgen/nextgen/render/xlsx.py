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


def to_bytes(workbook, issue_date, title="", cached=None):
    """Workbook bytes. `cached` = {sheet number (1-based): {"F5": value}} stores a value beside each formula,
    as a spreadsheet program does when it saves; openpyxl writes formulas with an empty value, so the sheet XML
    is patched, and "recalculate on open" is switched off so a reader sees the stored value (stale or not)."""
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
    data = buffer.getvalue()
    if cached:
        data = _store_cached(data, cached)
    return normalise_office(data, issued)


def _store_cached(data, cached):
    import re
    import zipfile
    source = zipfile.ZipFile(io.BytesIO(data))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as target:
        for info in source.infolist():
            payload = source.read(info.filename)
            match = re.fullmatch(r"xl/worksheets/sheet(\d+)\.xml", info.filename)
            if match and int(match.group(1)) in cached:
                for ref, value in cached[int(match.group(1))].items():
                    pattern = re.compile(rb'(<c r="' + ref.encode() + rb'"[^>]*><f>[^<]*</f>)<v></v>')
                    payload, count = pattern.subn(rb"\g<1><v>" + str(value).encode() + rb"</v>", payload)
                    if count != 1:
                        raise ValueError(f"no formula cell {ref} in sheet {match.group(1)} to store a value in")
            if info.filename == "xl/workbook.xml":
                payload = payload.replace(b' fullCalcOnLoad="1"', b"")
            target.writestr(info, payload)
    return out.getvalue()
