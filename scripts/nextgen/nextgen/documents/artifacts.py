"""Writes rendered documents and records each one as a source_artifact with its canonical_links.

A family module queues jobs (renderer, path, data) with the artifact's
metadata and the canonical records it carries; flush() renders the queue on a
process pool. Each worker renders and writes only its own file and returns the
file's hash, size and page/sheet count; results come back in queue order
(imap over the queued list), so neither the pool's scheduling nor the number
of workers can change any byte or the order of the provenance records.
Small files built in the main process (CSV exports, JSON) go through write().
"""

import hashlib
import importlib
import multiprocessing
from pathlib import Path

from ..ids import uid

MEDIA_TYPES = {
    ".pdf": "application/pdf",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".csv": "text/csv",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".eml": "message/rfc822",
    ".txt": "text/plain",
}

_OUT = None
_FUNCS = {}


def _init_worker(out):
    global _OUT
    _OUT = Path(out)


def _resolve(name):
    """'module:function' inside nextgen.documents (or nextgen.fixtures) -> the function, cached per process."""
    if name not in _FUNCS:
        module, _, function = name.partition(":")
        _FUNCS[name] = getattr(importlib.import_module(module), function)
    return _FUNCS[name]


def _store(out, path, data):
    target = out / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return {"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}


def _run(job):
    renderer, path, data = job
    payload, info = _resolve(renderer)(data)
    result = _store(_OUT, path, payload)
    result.update(info or {})
    return result


def media_type(path):
    return MEDIA_TYPES[Path(path).suffix.lower()]


class Artifacts:
    def __init__(self, out, workers=None, completeness="complete"):
        self.out = Path(out)
        self.workers = workers or max(1, min(9, (multiprocessing.cpu_count() or 2) - 1))
        self.completeness = completeness
        self.queue = []          # (job, meta, links)
        self.records = []        # source_artifact records, in the order documents were queued
        self.links = []          # canonical_link records

    # -- queueing -------------------------------------------------------------------------------------------
    def add(self, renderer, path, data, meta, links=()):
        """Queue one document. meta: family, title, issue_date and optional session/class/section/domain/version/supersedes_path."""
        self.queue.append(((renderer, path, data), meta, list(links)))

    def write(self, path, payload, meta, links=(), info=None):
        """Write a file built in the main process (a CSV or JSON export) and record it at once."""
        result = _store(self.out, path, payload)
        result.update(info or {})
        self._record(path, meta, list(links), result)

    def flush(self, log=None):
        if not self.queue:
            return
        jobs = [job for job, _, _ in self.queue]
        context = multiprocessing.get_context("spawn")
        with context.Pool(self.workers, initializer=_init_worker, initargs=(str(self.out),)) as pool:
            for index, result in enumerate(pool.imap(_run, jobs, chunksize=8)):
                job, meta, links = self.queue[index]
                self._record(job[1], meta, links, result)
                if log and index and index % 5000 == 0:
                    log(f"  {index:,} of {len(jobs):,} rendered")
        self.queue = []

    # -- provenance records ----------------------------------------------------------------------------
    def _record(self, path, meta, links, result):
        artifact_id = uid("source_artifact", path)
        issue = meta["issue_date"]
        record = {
            "id": artifact_id, "path": path, "media_type": media_type(path), "family": meta["family"], "title": meta["title"],
            "issue_date": issue, "recorded_at": meta.get("recorded_at") or f"{issue}T09:00:00+05:30",
            "version": meta.get("version", 1),
            "supersedes_id": uid("source_artifact", meta["supersedes_path"]) if meta.get("supersedes_path") else None,
            "session": meta.get("session"), "class": meta.get("class"), "section": meta.get("section"),
            "domain": meta.get("domain"), "language": "en", "completeness": meta.get("completeness", self.completeness),
            "label": meta.get("label", "Fictional demo data: NextGen Public School"),
            "sha256": result["sha256"], "bytes": result["bytes"],
            "pages": result.get("pages"), "sheets": result.get("sheets"), "rows": result.get("rows"),
        }
        self.records.append(record)
        for link in links:
            family = link["family"]
            if "record_id" in link:
                key = f"{artifact_id}:{family}:{link['record_id']}"
                self.links.append({"id": uid("canonical_link", key), "artifact_id": artifact_id, "family": family,
                                   "record_id": link["record_id"], "selector": None, "record_count": 1,
                                   "role": link.get("role", "carries")})
            else:
                selector = link["selector"]
                key = f"{artifact_id}:{family}:" + ",".join(f"{k}={selector[k]}" for k in sorted(selector))
                self.links.append({"id": uid("canonical_link", key), "artifact_id": artifact_id, "family": family,
                                   "record_id": None, "selector": selector, "record_count": link["record_count"],
                                   "role": link.get("role", "carries")})


def ids(family, records, role="carries"):
    """Links to each record in `records` (dicts with an id, or ids)."""
    return [{"family": family, "record_id": r if isinstance(r, str) else r["id"], "role": role} for r in records]


def selector(family, count, role="carries", **where):
    """A link to every record of `family` matching `where` (for families too large to list id by id).

    Each key is a field that must equal the value, except "part" (the per-session file the records sit in)
    and "via:<field>" (the record's <field> points at a record of another family matching the nested selector).
    `count` is how many records match, so a reader can check the link resolves completely.
    """
    return {"family": family, "selector": dict(sorted(where.items())), "record_count": count, "role": role}
