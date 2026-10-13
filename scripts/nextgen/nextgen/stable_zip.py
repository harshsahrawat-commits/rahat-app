"""Rewrite ZIP containers (DOCX, XLSX, the package archive) so their bytes depend only on content.

python-docx and openpyxl stamp ZIP entries, and openpyxl the workbook's
"modified" property, with the wall clock at save. Re-zipping with a fixed
timestamp, fixed attributes and a fixed compression level removes that, so a
second run produces the same file.
"""

import io
import re
import zipfile

COMPRESS_LEVEL = 6
_MODIFIED = re.compile(rb"(<dcterms:modified[^>]*>)[^<]*(</dcterms:modified>)")
_CREATED = re.compile(rb"(<dcterms:created[^>]*>)[^<]*(</dcterms:created>)")


def _entry(name, date_time):
    info = zipfile.ZipInfo(name, date_time=date_time)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.create_system = 3
    info.external_attr = 0o644 << 16
    return info


def write_entries(entries, date_time):
    """Bytes of a ZIP holding (name, data) pairs in the given order."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, data in entries:
            archive.writestr(_entry(name, date_time), data, compresslevel=COMPRESS_LEVEL)
    return buffer.getvalue()


def normalise_office(data, issued):
    """Re-zip a DOCX/XLSX produced in memory, pinning its timestamps to `issued` (a naive datetime)."""
    stamp = issued.strftime("%Y-%m-%dT%H:%M:%SZ").encode()
    entries = []
    with zipfile.ZipFile(io.BytesIO(data)) as source:
        for info in source.infolist():
            payload = source.read(info.filename)
            if info.filename == "docProps/core.xml":
                payload = _MODIFIED.sub(rb"\g<1>" + stamp + rb"\g<2>", payload)
                payload = _CREATED.sub(rb"\g<1>" + stamp + rb"\g<2>", payload)
            entries.append((info.filename, payload))
    date_time = (issued.year, issued.month, issued.day, issued.hour, issued.minute, issued.second)
    return write_entries(entries, date_time)
