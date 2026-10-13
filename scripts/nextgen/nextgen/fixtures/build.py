"""Writes both fixture sets with their visible inventories and their private answer keys.

Visible to an importer: sources/representative/inventory.json (format, area,
pages/sheets, features, which files form a matched pair) and
fixtures/negative/inventory.json (path and format only). Private, under
expected/: each representative file's canonical facts and expected reading,
the pairs' resolutions, and each negative file's expected response, reason
and source-to-canonical mapping.
"""

import hashlib

from ..documents.artifacts import MEDIA_TYPES
from ..writers import write_json
from .common import Ctx
from .negative import MEDIA, build_negative
from .representative import AREAS, FORMATS, allocation, build_representative

LANGUAGE_NOTE = ("English only: the owner decided on 12 October 2026 that Rahat and the NextGen package are English only, so the contract's "
                 "three language categories (English, Hindi, mixed) became 30 English files per format; Hindi and Sanskrit remain only as subjects.")


def media_type(path):
    suffix = "." + path.rsplit(".", 1)[-1].lower()
    return MEDIA_TYPES.get(suffix) or MEDIA[suffix]


def build_fixtures(out, log):
    representative, pairs, rep_expected = build_representative(out, log)
    negative, neg_expected = build_negative(out, Ctx(out), log)
    for entry in representative + negative:
        data = (out / entry["path"]).read_bytes()
        entry["media_type"] = media_type(entry["path"])
        entry["bytes"] = len(data)
        entry["sha256"] = hashlib.sha256(data).hexdigest()
    counts = allocation()
    write_json(out / "sources/representative/inventory.json", {
        "label": "Fictional demo data: NextGen Public School", "total": len(representative), "language": LANGUAGE_NOTE,
        "per_format": {f: sum(counts[(f, a)] for a in AREAS) for f in FORMATS},
        "per_area": {a: sum(counts[(f, a)] for f in FORMATS) for a in AREAS},
        "note": "Representative examples of paperwork whose records are complete in canonical/; scans and photos are synthetic renderings, "
                "not real captures. Matched pairs are listed; which statement holds is not.",
        "files": representative, "pairs": pairs})
    write_json(out / "fixtures/negative/inventory.json", {
        "label": "Fictional demo data: NextGen Public School", "total": len(negative), "case_families": 15, "files_per_family": 4,
        "note": "Invalid or ambiguous inputs kept outside the valid school records. Their expected responses are not in this folder.",
        "files": negative})
    for fixture_id, entry in rep_expected.items():
        write_json(out / f"expected/representative/{fixture_id}.json", entry)
    for fixture_id, entry in neg_expected.items():
        write_json(out / f"expected/negative/{fixture_id}.json", entry)
    write_json(out / "expected/representative/pairs.json", {"pairs": [dict(p, resolution=rep_expected[p["fixture_ids"][0]]["pairs"][
        [q["pair_id"] for q in rep_expected[p["fixture_ids"][0]]["pairs"]].index(p["pair_id"])]["resolution"]) for p in pairs]})
    return representative, negative
