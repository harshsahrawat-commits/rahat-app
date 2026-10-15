"""Assembles the delivered package: the frozen approved brief, the README, the manifest and the archive.

Contract, "Reproducible structure" and "Validation and delivery gate". The
approved planning documents are copied unchanged into approved-brief/ with
their SHA-256 sums; the reference registry is copied beside the pinned
originals. The manifest has one entry per payload file (path, media type,
size, SHA-256, record count, scope, completeness category, provenance,
producer and seed) and, per family, the generator's actual count beside the
independently computed expected count from validation/expected_counts.json.
Its own digest goes in manifest.json.sha256, and the archive
(artifacts/nextgen/nextgen-<version>.zip, sorted entries, fixed 1980-01-01
timestamps) gets its checksum beside it.
"""

import hashlib
import json
import shutil
import zipfile
from pathlib import Path

from .dictionary import FAMILIES
from .plan import FORMAT_VERSION, PRODUCER, ROOT, SEED, plan
from .writers import dumps, write_json

APPROVED = ("nextgen-school-brief.md", "nextgen-assessment-specification.md", "nextgen-generation-contract.md", "nextgen-plan.json",
            "nextgen-current-rulebook.md", "nextgen-staff-and-authority.md", "nextgen-reference-sources.json", "nextgen-planning-validation.md")
SOURCE_LIMITS = [
    "Class X's pass wording is ambiguous. Canonical outcomes agree under either reading; the borderline case is a "
    "require_rule_clarification fixture (#157).",
    "The Delhi new-IX order's R3 Board-entry clause is not encoded. A 19 August 2026 Delhi correction was reported, but its original "
    "was never retrieved; it is not claimed as verified.",
    "Individuals in Society and IX CT/AI have no retrieved official numeric scheme, so their evidence is labelled school assessment.",
    "The package certifies no building, vehicle permit, fee increase or CBSE affiliation. Fictional safety, staff-validity and "
    "school-authority records are not real certificates.",
]
STORED = {".pdf", ".png", ".jpg", ".jpeg", ".xlsx", ".docx", ".odt", ".heic", ".zip"}
ARCHIVE_TIME = (1980, 1, 1, 0, 0, 0)
# reproduce.py writes this after the manifest and archive it describes; a later re-package must not carry the old one
WRITTEN_AFTER = {"validation/reproducibility.json"}


def delivered(rel):
    """Whether a file under the package folder is part of the delivered package, for the manifest and the archive alike: not a local
    preview render, not the reproducibility record, and not a hidden file such as the .DS_Store Finder leaves."""
    return not (rel.startswith("validation-previews/") or rel in WRITTEN_AFTER or "/." in "/" + rel)
MEDIA = {".md": "text/markdown", ".jsonl": "application/x-ndjson", ".json": "application/json", ".html": "text/html", ".htm": "text/html",
         ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".csv": "text/csv", ".txt": "text/plain",
         ".eml": "message/rfc822", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
         ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".odt": "application/vnd.oasis.opendocument.text",
         ".rtf": "application/rtf", ".heic": "image/heic", ".sha256": "text/plain", ".xls": "application/vnd.ms-excel", ".zip": "application/zip"}


def sha256_file(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def freeze_brief(out):
    """Copy the approved planning documents unchanged, with a SHA256SUMS file, and the registry beside the references."""
    folder = out / "approved-brief"
    if folder.exists():
        shutil.rmtree(folder)
    folder.mkdir(parents=True)
    lines = []
    for name in APPROVED:
        data = (ROOT / "docs" / name).read_bytes()
        (folder / name).write_bytes(data)
        lines.append(f"{hashlib.sha256(data).hexdigest()}  {name}")
    (folder / "SHA256SUMS").write_text("\n".join(lines) + "\n", encoding="utf-8")
    registry = (ROOT / "docs" / "nextgen-reference-sources.json").read_bytes()
    (out / "reference-sources" / "registry.json").write_bytes(registry)


def _jsonl_count(path):
    with path.open("rb") as handle:
        return sum(1 for _ in handle)


def build_manifest(out, status_note=None):
    """Write manifest.json and manifest.json.sha256; returns the manifest's top-level summary."""
    canonical = out / "canonical"
    schema = json.loads((canonical / "schema.json").read_text(encoding="utf-8"))
    artifacts = {}
    with (canonical / "source_artifacts.jsonl").open(encoding="utf-8") as handle:
        for line in handle:
            record = json.loads(line)
            artifacts[record["path"]] = record
    links = {}
    with (canonical / "canonical_links.jsonl").open(encoding="utf-8") as handle:
        for line in handle:
            record = json.loads(line)
            links[record["artifact_id"]] = links.get(record["artifact_id"], 0) + 1
    representative = {f["path"]: f for f in json.loads((out / "sources/representative/inventory.json").read_text(encoding="utf-8"))["files"]}
    negative = {f["path"]: f for f in json.loads((out / "fixtures/negative/inventory.json").read_text(encoding="utf-8"))["files"]}
    registry = {s["reference_filename"]: s for s in json.loads((ROOT / "docs/nextgen-reference-sources.json").read_text(encoding="utf-8"))["sources"]
                if s.get("reference_filename")}
    family_of_file = {}
    for family, info in schema["families"].items():
        for path, count in info["files"].items():
            family_of_file[path] = (family, count)
    expected_path = out / "validation" / "expected_counts.json"
    expected = json.loads(expected_path.read_text(encoding="utf-8")) if expected_path.exists() else {}
    checks_path = out / "validation" / "checks.json"
    checks = json.loads(checks_path.read_text(encoding="utf-8")) if checks_path.exists() else None

    files = []
    skip = {"manifest.json", "manifest.json.sha256"}  # archived, but the manifest cannot list itself
    for path in sorted(p for p in out.rglob("*") if p.is_file()):
        rel = path.relative_to(out).as_posix()
        if rel in skip or not delivered(rel):
            continue
        entry = {"path": rel, "media_type": MEDIA.get(path.suffix.lower(), "application/octet-stream"), "bytes": path.stat().st_size,
                 "sha256": sha256_file(path), "producer": PRODUCER, "seed": SEED}
        top = rel.split("/", 1)[0]
        scope = {"language": "en"}
        if rel in family_of_file:
            family, count = family_of_file[rel]
            entry.update(category="canonical", records=count,
                         provenance={"family": family, "generated_by": "scripts/nextgen/generate.py --stage canonical"})
            scope["domain"] = FAMILIES.get(family, {}).get("group")
            if "/" in rel[len("canonical/"):]:
                scope["session"] = path.stem
        elif rel in artifacts:
            a = artifacts[rel]
            # issue date, version and the superseded version are on the source_artifact record itself
            entry.update(category="complete_source_document", records=a.get("rows") or a.get("pages"),
                         provenance={"source_artifact_id": a["id"], "canonical_links": links.get(a["id"], 0)})
            scope.update({k: a[k] for k in ("session", "class", "section", "domain") if a.get(k)})
        elif rel in representative:
            f = representative[rel]
            entry.update(category="representative_fixture", records=f.get("rows") or f.get("pages") or f.get("sheets"),
                         provenance={"fixture_id": f["id"], "answer_key": f"expected/representative/{f['id']}.json", "pair_ids": f["pair_ids"]})
            scope["domain"] = f["area"]
        elif rel in negative:
            f = negative[rel]
            entry.update(category="negative_fixture", provenance={"fixture_id": f["id"], "answer_key": f"expected/negative/{f['id']}.json"})
        elif top == "reference-sources":
            source = registry.get(path.name)
            entry.update(category="reference_source", provenance={"registry_id": source["id"], "url": source["url"], "pinned_sha256": source["sha256"]}
                         if source else {"registry_copy": "docs/nextgen-reference-sources.json"})
            scope["language"] = "as published"
        elif top == "approved-brief":
            entry.update(category="approved_brief", provenance={"copied_from": f"docs/{path.name}" if path.name != "SHA256SUMS" else "approved-brief"})
        elif top == "expected":
            entry.update(category="expected_private", provenance={"private": True, "not_for_importers": True})
            if path.suffix == ".jsonl":
                entry["records"] = _jsonl_count(path)
        elif top == "validation":
            entry.update(category="validation_result", provenance={"produced_by": "scripts/nextgen/validate_package.py"})
        else:
            entry.update(category="documentation", provenance={"produced_by": "scripts/nextgen/generate.py --stage package"})
        if path.suffix == ".jsonl" and "records" not in entry:
            entry["records"] = _jsonl_count(path)
        entry["scope"] = scope
        files.append(entry)

    families = {}
    for family, info in schema["families"].items():
        families[f"canonical:{family}"] = {"category": "canonical", "actual": info["records"], "expected": expected.get(f"canonical:{family}")}
    doc_counts = {}
    for a in artifacts.values():
        doc_counts[a["family"]] = doc_counts.get(a["family"], 0) + 1
    for family, count in sorted(doc_counts.items()):
        families[f"documents:{family}"] = {"category": "complete_source_document", "actual": count, "expected": expected.get(f"documents:{family}")}
    families["fixtures:representative"] = {"category": "representative_fixture", "actual": len(representative), "expected": expected.get("fixtures:representative")}
    families["fixtures:negative"] = {"category": "negative_fixture", "actual": len(negative), "expected": expected.get("fixtures:negative")}
    mismatched = sorted(k for k, v in families.items() if v["expected"] is not None and v["expected"] != v["actual"])
    unchecked = sorted(k for k, v in families.items() if v["expected"] is None)
    failed_checks = [c["name"] for c in (checks or {}).get("checks", []) if c.get("failures")]
    complete = bool(expected) and not mismatched and not unchecked and checks is not None and not failed_checks
    manifest = {
        "format": FORMAT_VERSION, "seed": SEED, "producer": PRODUCER, "label": "Fictional demo data: NextGen Public School",
        "plan_sha256": hashlib.sha256((ROOT / "docs/nextgen-plan.json").read_bytes()).hexdigest(),
        "status": "complete" if complete else "incomplete",
        "status_reasons": ([] if complete else
                           (["validation not yet run"] if not expected or checks is None else []) + [f"count mismatch: {k}" for k in mismatched]
                           + [f"no expected count: {k}" for k in unchecked if expected] + [f"failed check: {c}" for c in failed_checks]
                           + ([status_note] if status_note else [])),
        "demo_exclusions": plan()["demo_exclusions"], "source_limits": SOURCE_LIMITS,
        "languages": "English only (owner, 12 October 2026); official reference sources are kept as published",
        "reproducibility_boundary": "same pinned wheels (scripts/nextgen/requirements.txt), Python 3.14.7, same macOS/arm64 machine",
        "archive": f"../nextgen-{out.name}.zip (checksum in ../nextgen-{out.name}.zip.sha256); it holds every file listed here plus manifest.json and its checksum",
        "families": families, "file_count": len(files), "total_bytes": sum(f["bytes"] for f in files), "files": files,
    }
    text = "{\n" + ",\n".join(f"  {json.dumps(k)}: {dumps(v)}" for k, v in manifest.items() if k != "files")
    text += ',\n  "files": [\n' + ",\n".join("    " + dumps(f) for f in files) + "\n  ]\n}\n"
    (out / "manifest.json").write_text(text, encoding="utf-8")
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    (out / "manifest.json.sha256").write_text(f"{digest}  manifest.json\n", encoding="utf-8")
    return {k: v for k, v in manifest.items() if k not in ("files", "families")}


def build_archive(out, log=None):
    """artifacts/nextgen/nextgen-<version>.zip: every file under the package folder (except local previews) in sorted order, fixed timestamps."""
    archive = out.parent / f"nextgen-{out.name}.zip"
    names = sorted(rel for rel in (p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file()) if delivered(rel))
    with zipfile.ZipFile(archive, "w", allowZip64=True, compresslevel=6) as z:
        for index, name in enumerate(names):
            info = zipfile.ZipInfo(f"nextgen-{out.name}/{name}", date_time=ARCHIVE_TIME)
            info.compress_type = zipfile.ZIP_STORED if Path(name).suffix.lower() in STORED else zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o644 << 16
            with (out / name).open("rb") as source, z.open(info, "w", force_zip64=True) as target:
                shutil.copyfileobj(source, target, 1 << 20)
            if log and index and index % 10000 == 0:
                log(f"  archived {index:,} of {len(names):,} files")
    digest = sha256_file(archive)
    (out.parent / f"nextgen-{out.name}.zip.sha256").write_text(f"{digest}  nextgen-{out.name}.zip\n", encoding="utf-8")
    return archive, digest, len(names)
