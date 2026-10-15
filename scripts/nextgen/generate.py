"""Generate the NextGen offline package.

Usage (from scripts/nextgen, with the pinned virtual environment):
    .venv/bin/python generate.py [--out ../../artifacts/nextgen/v2] [--stage all|canonical|documents|fixtures|validate|package]

Stage "canonical" builds every canonical record family from
docs/nextgen-plan.json and the seed, and writes canonical/<family>.jsonl
(large families per session), canonical/schema.json, canonical/dictionaries.json
and the private expected/ reference data. Stage "documents" renders the
complete source-document families from those records into sources/complete/
and adds the source_artifacts and canonical_links families. Stage "fixtures"
writes the 240 representative and 60 negative fixtures with their inventories
and private answer keys. Stage "validate" runs the independent validators
(validate_package.py) into validation/. Stage "package" freezes the approved
brief, writes the README, the manifest (with the validation's expected counts)
and the archive. "all" (the default) runs the five in order, each in its own
process so each starts with free memory. Output is deterministic: no clock,
no global randomness, sorted keys; PYTHONHASHSEED is fixed so no set order can
leak. The pinned files in reference-sources/ are left alone.
"""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
PROVENANCE = ("source_artifacts", "canonical_links")


def log(message):
    print(message, file=sys.stderr, flush=True)


def canonical_stage(out):
    from nextgen.canonical import CanonicalSink
    from nextgen.pipeline import Pipeline
    for folder in ("canonical", "expected"):
        if (out / folder).exists():
            shutil.rmtree(out / folder)
    holder = {}
    sink = CanonicalSink(out, lambda: holder["pipeline"].world)
    pipeline = Pipeline(sink)
    holder["pipeline"] = pipeline
    pipeline.run()
    schema = sink.finish()
    total = sum(f["records"] for f in schema["families"].values())
    print(f"{len(schema['families'])} families, {total:,} records written to {out / 'canonical'}")


def documents_stage(out):
    from nextgen.canonical import CanonicalSink
    from nextgen.documents.build import build_documents
    sink = CanonicalSink.resume(out, drop=PROVENANCE)
    records, links = build_documents(out, log)
    sink.records("source_artifacts", records)
    sink.records("canonical_links", links)
    sink.finish()
    print(f"{len(records):,} documents written to {out / 'sources' / 'complete'}; {len(links):,} canonical links")


def fixtures_stage(out):
    from nextgen.fixtures.build import build_fixtures
    for folder in ("expected/representative", "expected/negative"):
        if (out / folder).exists():
            shutil.rmtree(out / folder)
    representative, negative = build_fixtures(out, log)
    print(f"{len(representative)} representative and {len(negative)} negative fixtures written")


def package_stage(out):
    from nextgen.package import build_archive, build_manifest, freeze_brief
    from nextgen.readme import write_readme
    freeze_brief(out)
    write_readme(out)
    summary = build_manifest(out)
    archive, digest, count = build_archive(out, log)
    print(f"manifest status {summary['status']} ({'; '.join(summary['status_reasons']) or 'no open reasons'}); "
          f"{count:,} files archived in {archive.name}, SHA-256 {digest[:16]}...")


def validate_stage(out):
    """The independent validators (validate_package.py); a failure is recorded in validation/ and the manifest, not fatal here."""
    code = subprocess.run([sys.executable, str(HERE / "validate_package.py"), "--out", str(out)], cwd=HERE).returncode
    print("validation: all checks passed" if code == 0 else "validation: failures recorded in validation/report.md")


STAGES = {"canonical": canonical_stage, "documents": documents_stage, "fixtures": fixtures_stage, "validate": validate_stage,
          "package": package_stage}


def main():
    if os.environ.get("PYTHONHASHSEED") != "0":
        os.execve(sys.executable, [sys.executable, *sys.argv], {**os.environ, "PYTHONHASHSEED": "0"})
    from nextgen.plan import ROOT, plan

    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", default=str(ROOT / plan()["output_location"]), help="package folder (default: the plan's output location)")
    parser.add_argument("--stage", choices=("all", *STAGES), default="all", help="which part to (re)build")
    args = parser.parse_args()
    out = Path(args.out).resolve()
    if args.stage == "all":
        for stage in STAGES:
            subprocess.run([sys.executable, str(Path(__file__).resolve()), "--out", str(out), "--stage", stage], check=True)
    else:
        STAGES[args.stage](out)


if __name__ == "__main__":
    main()
