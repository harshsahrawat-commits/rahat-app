"""Writes the validation results: checks.json, expected_counts.json, report.md and document-review.md.

Contract, "Validation and delivery gate": the report names each check, its expected and actual counts, its failure
count, the command that reproduces it, the hashes of the artifacts checked and the coverage that is not supported.
Nothing here records a time or a machine, so a second validation of the same package writes the same bytes.
"""

import hashlib
import json

from .base import PLAN, ROOT, write_json

UNSUPPORTED = [
    "Hindi and mixed-language representative fixtures: dropped by the owner's English-only decision of 12 October 2026 "
    "(the contract's 8 x 3 x 10 became 8 x 30 English files).",
    "Text inside PNG scans and JPEG photos is not read back by machine (no OCR is used); they are covered by the "
    "visual review and by the facts in their answer keys.",
    "Board grades are positional against a synthetic reference distribution kept under expected/; they are not recomputed "
    "here, while every Board total, pass and attempt link is.",
    "The RTE Schedule's teacher working and preparation hours are not encoded: the Act could not be fetched on 12 October 2026.",
    "The legal and regulatory scope is the approved demo scope only; omitted areas are listed in manifest.json, not certified.",
]
HASHED = ["canonical/schema.json", "canonical/dictionaries.json", "canonical/source_artifacts.jsonl", "canonical/canonical_links.jsonl",
          "sources/representative/inventory.json", "fixtures/negative/inventory.json", "expected/representative/pairs.json"]


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_all(out, pkg, checks, facts):
    folder = out / "validation"
    folder.mkdir(parents=True, exist_ok=True)
    hashes = {rel: sha(out / rel) for rel in HASHED if (out / rel).exists()}
    hashes["docs/nextgen-plan.json"] = sha(ROOT / "docs/nextgen-plan.json")
    total_failures = sum(c.failures for c in checks)
    result = {"format": "nextgen.validation.v1", "seed": PLAN["generation_seed"],
              "reproduce": "cd scripts/nextgen && .venv/bin/python validate_package.py",
              "checks": [c.as_dict() for c in checks], "failures": total_failures,
              "status": "all checks passed with zero failures" if total_failures == 0 else "failures found",
              "artifact_hashes": hashes, "unsupported": UNSUPPORTED}
    write_json(folder / "checks.json", result)
    counts = {key: dict(value, actual=facts["actual_counts"].get(key)) for key, value in sorted(facts["expected_counts"].items())}
    write_json(folder / "expected_counts.json", {key: value["expected"] for key, value in counts.items()})
    write_json(folder / "count_bases.json", counts)
    lines = ["# NextGen package validation", "", "Fictional demo data: NextGen Public School.", "",
             "Produced by `scripts/nextgen/validate_package.py`, whose validators (`scripts/nextgen/validate/`) never import the "
             "generator: every rule is re-derived from `docs/nextgen-plan.json`, the approved documents and the package's own files.",
             "", f"Reproduce: `{result['reproduce']}`. Result: **{result['status']}** "
             f"({len(checks)} checks, {total_failures} failures).", "",
             "| Check | What it verifies | Expected | Actual | Failures |", "| --- | --- | ---: | ---: | ---: |"]
    for c in checks:
        lines.append(f"| `{c.name}` | {c.title} | {c.expected:,} | {c.actual:,} | {c.failures:,} |")
    lines += ["", "## Notes and failure examples", ""]
    for c in checks:
        if c.notes or c.examples:
            lines.append(f"- `{c.name}`: " + "; ".join(c.notes + [f"e.g. {e}" for e in c.examples[:3]]))
    mismatched = [k for k, v in counts.items() if v["expected"] != v["actual"]]
    lines += ["", "## Family counts", "",
              f"{len(counts)} families have an independently computed expected count beside the actual one "
              f"(`validation/expected_counts.json`, bases in `validation/count_bases.json`); {len(mismatched)} differ.", "",
              "| Family | Basis | Expected | Actual |", "| --- | --- | ---: | ---: |"]
    for key, v in counts.items():
        lines.append(f"| {key} | {v['kind']}: {v['basis']} | {v['expected']:,} | {(v['actual'] if v['actual'] is not None else 0):,} |")
    lines += ["", "## Artifact hashes checked", ""]
    lines += [f"- `{rel}`: `{digest}`" for rel, digest in sorted(hashes.items())]
    lines += ["", "## Not supported", ""] + [f"- {u}" for u in UNSUPPORTED] + [
        "", "Reproducibility of the whole package (a second generation compared byte for byte) is recorded separately in "
        "`validation/reproducibility.json` by `scripts/nextgen/reproduce.py`, after the manifest and archive exist.", ""]
    (folder / "report.md").write_text("\n".join(lines), encoding="utf-8")
    review = facts.get("review", [])
    lines = ["# NextGen document review", "", "Fictional demo data: NextGen Public School.", "",
             "A stratified set of rendered pages, chosen by `validate/documents.py` (every report-card layout and period, a "
             "corrected card, stage-end pages, the yearly documents, letters and orders, every kind of simulated Board statement, "
             "the XII register, a moved PTM circular and representative scans and photos). Each was looked at as an image; the "
             "note records the SHA-256 of the exact file judged, so a regenerated template needs a fresh look. The PNG renders are "
             "in `validation-previews/` (not committed); up to 12 JPEG previews are in `validation/previews/`.", "",
             "| Item | File | Page | Verdict | What was checked |", "| --- | --- | ---: | --- | --- |"]
    for item in review:
        note = item.get("note") or {}
        lines.append(f"| {item['id']} | `{item['path']}` | {item['page']} | {note.get('verdict', 'not reviewed')} | {note.get('finding', '')} |")
    lines.append("")
    (folder / "document-review.md").write_text("\n".join(lines), encoding="utf-8")
