"""Run the independent NextGen package validators and write the results into validation/.

Usage (from scripts/nextgen, with the pinned virtual environment):
    .venv/bin/python validate_package.py [--out ../../artifacts/nextgen/v2] [--only name,name]

Writes validation/checks.json (every check with expected, actual and failure
counts, examples and its reproduction command), validation/report.md,
validation/expected_counts.json (the independently computed count of every
family, read by the manifest) and validation/document-review.md with the
JPEG previews. The validators live in validate/ and never import the
generator. Exit status is 1 if any check fails. `--only` prints the requested
validators' checks without writing validation/ (the validators they depend on
run first, unreported) and also exits 1 if one of them fails.
"""

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

MODULES = ["schema_refs", "coverage", "timetable", "marks", "exams", "fees", "transport", "documents", "negatives", "version",
           "counts"]
# A validator that reads facts another one sets: counts needs coverage's enumerations and fees' valid allocations.
DEPENDS = {"counts": ["coverage", "fees"]}


def main():
    from validate.base import PLAN, ROOT, Package
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", default=str(ROOT / PLAN["output_location"]))
    parser.add_argument("--only", default="", help="comma-separated validator names (default: all)")
    args = parser.parse_args()
    out = Path(args.out).resolve()
    only = [m for m in args.only.split(",") if m] or MODULES
    unknown = sorted(set(only) - set(MODULES))
    if unknown:
        parser.error(f"unknown validator(s): {', '.join(unknown)}")
    # run what the requested validators depend on too, so `--only counts` reproduces the full run's counts check
    needed = set(only) | {d for m in only for d in DEPENDS.get(m, [])}
    pkg = Package(out)
    facts = {}
    checks = []
    started = time.time()
    for name in MODULES:
        if name not in needed:
            continue
        module = __import__(f"validate.{name}", fromlist=["run"])
        result = module.run(pkg, facts) if name != "schema_refs" else module.run(pkg)
        if name in only:
            checks += result
        failed = sum(1 for c in result if c.failures)
        print(f"[{time.time() - started:6.0f}s] {name}: {len(result)} checks, {failed} with failures"
              + ("" if name in only else " (run for a dependency, not reported)"), file=sys.stderr, flush=True)
        pkg._cache.clear()   # each validator reads what it needs; keep memory bounded between them
    if only != MODULES:
        for check in checks:
            print(json.dumps(check.as_dict(), indent=1)[:3000])
        return 1 if any(c.failures for c in checks) else 0
    from validate.report import write_all
    write_all(out, pkg, checks, facts)
    failing = [c.name for c in checks if c.failures]
    print(f"{len(checks)} checks; {len(failing)} with failures" + (f": {', '.join(failing)}" if failing else ""))
    return 1 if failing else 0


if __name__ == "__main__":
    sys.exit(main())
