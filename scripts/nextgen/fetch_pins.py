#!/usr/bin/env python3
"""Fetch and verify the fonts pinned in scripts/nextgen/pins.json.

The NextGen package must be byte-for-byte reproducible, so the fonts it embeds
are pinned by immutable URL and SHA-256. A missing font is downloaded once into
the ignored cache; a cached font whose hash differs stops the run instead of
being replaced, because a silent refresh would change every rendered document.
`--check` verifies without touching the network.
"""

import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PINS = Path(__file__).resolve().parent / "pins.json"


def load_pins():
    return json.loads(PINS.read_text(encoding="utf-8"))


def font_dir():
    return ROOT / load_pins()["cache_dir"]


def sha256_of(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(fetch_missing=False):
    """Return {file name: path} for every pinned font, or raise SystemExit."""
    pins = load_pins()
    cache = ROOT / pins["cache_dir"]
    cache.mkdir(parents=True, exist_ok=True)
    found = {}
    for pin in pins["fonts"]:
        path = cache / pin["file"]
        if not path.exists():
            if not fetch_missing:
                raise SystemExit(f"Pinned font missing: {path}. Run scripts/nextgen/fetch_pins.py first.")
            partial = path.with_suffix(".part")
            subprocess.run(["curl", "-L", "--fail", "-sS", "-o", str(partial), pin["url"]], check=True)
            if sha256_of(partial) != pin["sha256"]:
                partial.unlink()
                raise SystemExit(f"Downloaded {pin['file']} does not match its pinned SHA-256; nothing was saved.")
            partial.rename(path)
        if path.stat().st_size != pin["bytes"] or sha256_of(path) != pin["sha256"]:
            raise SystemExit(f"Cached {pin['file']} does not match its pin; it is not refreshed silently. Inspect {path}.")
        found[pin["file"]] = path
    return found


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="Verify the cache only; never download.")
    args = parser.parse_args()
    fonts = verify(fetch_missing=not args.check)
    print(f"{len(fonts)} pinned fonts verified in {font_dir().relative_to(ROOT)}.")
    sys.exit(0)
