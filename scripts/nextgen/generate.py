"""Generate the NextGen offline package.

Usage (from scripts/nextgen, with the pinned virtual environment):
    .venv/bin/python generate.py [--out ../../artifacts/nextgen/v1]

Builds every canonical record family from docs/nextgen-plan.json and the
seed, and writes canonical/<family>.jsonl (large families per session),
canonical/schema.json, canonical/dictionaries.json and the private
expected/ reference data. Output is deterministic: no clock, no global
randomness, sorted keys; PYTHONHASHSEED is fixed so no set order can leak.
Only canonical/ and expected/ are replaced; reference-sources/ is left alone.
"""

import argparse
import os
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def main():
    if os.environ.get("PYTHONHASHSEED") != "0":
        os.execve(sys.executable, [sys.executable, *sys.argv], {**os.environ, "PYTHONHASHSEED": "0"})
    from nextgen.canonical import CanonicalSink
    from nextgen.pipeline import Pipeline
    from nextgen.plan import ROOT, plan

    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", default=str(ROOT / plan()["output_location"]), help="package folder (default: the plan's output location)")
    args = parser.parse_args()
    out = Path(args.out).resolve()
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
    return pipeline


if __name__ == "__main__":
    main()
