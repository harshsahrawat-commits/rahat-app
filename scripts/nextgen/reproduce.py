"""Generate the NextGen package a second time and compare it with the delivered one, byte for byte.

Usage (from scripts/nextgen, with the pinned virtual environment):
    .venv/bin/python reproduce.py [--out ../../artifacts/nextgen/v2] [--scratch <folder>]

Contract, "Validation and delivery gate" item 9: regenerate from the same pinned inputs, compare checksums, and
check the archive's contents and counts against the manifest. The scratch package is built with the same
command as the delivered one (generate.py: records, documents, fixtures, validation, package), from the same
pinned reference sources, fonts and wheels; then every file under the package folder and the
archive are compared. The result goes to validation/reproducibility.json in the delivered package. That file is
written after the manifest and archive, so it is the one file they do not list (as manifest.json.sha256 is
not listed in the manifest it hashes).
"""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SKIP = {"validation/reproducibility.json"}


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def tree(folder):
    """Every file the comparison covers: all of the package folder except the reproducibility record and hidden files (e.g. .DS_Store),
    which are not part of the package (nextgen/package.py `delivered`)."""
    return {p.relative_to(folder).as_posix(): p for p in sorted(folder.rglob("*")) if p.is_file()
            and p.relative_to(folder).as_posix() not in SKIP and "/." not in "/" + p.relative_to(folder).as_posix()}


def run(*args):
    print("+", " ".join(str(a) for a in args), file=sys.stderr, flush=True)
    subprocess.run([sys.executable, *map(str, args)], cwd=HERE, check=True)


def archive_against_manifest(out):
    """Every manifest entry is in the archive with the same SHA-256, and nothing else is but the manifest itself."""
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    listed = {f["path"]: f["sha256"] for f in manifest["files"]}
    problems = []
    with zipfile.ZipFile(out.parent / f"nextgen-{out.name}.zip") as archive:
        names = {i.filename[len(f"nextgen-{out.name}/"):]: i for i in archive.infolist()}
        for path, digest in listed.items():
            if path not in names:
                problems.append(f"{path} not in the archive")
                continue
            h = hashlib.sha256()
            with archive.open(names[path]) as handle:
                for chunk in iter(lambda: handle.read(1 << 20), b""):
                    h.update(chunk)
            if h.hexdigest() != digest:
                problems.append(f"{path}: archive copy differs from the manifest")
        extra = sorted(set(names) - set(listed) - {"manifest.json", "manifest.json.sha256"})
        problems += [f"{name} in the archive but not in the manifest" for name in extra]
        if manifest["file_count"] != len(listed):
            problems.append(f"manifest says {manifest['file_count']} files, lists {len(listed)}")
    return problems, len(listed)


def main():
    sys.path.insert(0, str(HERE))
    from nextgen.plan import plan
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", default=str(ROOT / plan()["output_location"]))
    parser.add_argument("--scratch", default=None, help="where to build the second copy (default: a new temporary folder)")
    args = parser.parse_args()
    out = Path(args.out).resolve()
    base = Path(args.scratch).resolve() if args.scratch else Path(tempfile.mkdtemp(prefix="nextgen-reproduce-"))
    second = base / out.name
    if second.exists():
        shutil.rmtree(second)
    second.mkdir(parents=True)
    # the pinned official sources are inputs fetched once (pin_sources.py), not generated: the same files are used
    shutil.copytree(out / "reference-sources", second / "reference-sources")
    run("generate.py", "--out", second)
    first_files, second_files = tree(out), tree(second)
    differences = sorted(p for p in set(first_files) | set(second_files)
                         if p not in first_files or p not in second_files or sha(first_files[p]) != sha(second_files[p]))
    archives = {"delivered": sha(out.parent / f"nextgen-{out.name}.zip"), "reproduced": sha(base / f"nextgen-{out.name}.zip")}
    problems, listed = archive_against_manifest(out)
    result = {
        "boundary": "same pinned wheels (scripts/nextgen/requirements.txt), Python 3.14.7, the pinned fonts and reference sources, "
                    "same macOS/arm64 machine",
        "command": "cd scripts/nextgen && .venv/bin/python reproduce.py",
        "files_compared": len(set(first_files) | set(second_files)),
        "identical": not differences and archives["delivered"] == archives["reproduced"],
        "differences": differences[:50], "difference_count": len(differences),
        "archive_sha256": archives,
        "manifest_sha256": {"delivered": sha(out / "manifest.json"), "reproduced": sha(second / "manifest.json")},
        "archive_against_manifest": {"entries_checked": listed, "problems": problems[:50], "problem_count": len(problems)},
    }
    (out / "validation").mkdir(exist_ok=True)
    (out / "validation" / "reproducibility.json").write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{result['files_compared']:,} files compared; {len(differences)} differ; archive "
          f"{'identical' if archives['delivered'] == archives['reproduced'] else 'differs'}; "
          f"{listed:,} manifest entries checked in the archive, {len(problems)} problems")
    if not args.scratch:
        shutil.rmtree(base)
    return 0 if result["identical"] and not problems else 1


if __name__ == "__main__":
    sys.exit(main())
