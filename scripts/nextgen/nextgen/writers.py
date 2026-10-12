"""Canonical file writers: UTF-8 JSONL and CSV with one fixed serialisation.

JSON keys are sorted, non-ASCII is kept as text, separators are fixed and
every line ends in "\\n", so the same records always produce the same bytes.
Callers pass records already in their family's documented order.
"""

import csv
import io
import json
from contextlib import contextmanager
from pathlib import Path


def dumps(record):
    return json.dumps(record, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def write_jsonl(path, records):
    """Write records to path (parents created); returns the record count."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for record in records:
            handle.write(dumps(record))
            handle.write("\n")
            count += 1
    return count


@contextmanager
def jsonl_stream(path):
    """Yield a function that appends one record; for families too large to hold in memory."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        def emit(record):
            handle.write(dumps(record))
            handle.write("\n")
        yield emit


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, sort_keys=True, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def csv_bytes(header, rows):
    """CSV text with "\\n" line endings and every value written as text (leading zeros kept)."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(header)
    for row in rows:
        writer.writerow(["" if value is None else value for value in row])
    return buffer.getvalue().encode("utf-8")


def read_jsonl(path):
    with Path(path).open(encoding="utf-8") as handle:
        for line in handle:
            yield json.loads(line)
