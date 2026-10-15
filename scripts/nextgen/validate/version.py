"""Version 2's own checks: nothing after the record cutoff, and the 2021-26 people are version 1's.

The founder added the 2026-27 session on 15 October 2026 (version 2), with every record stopping on 31 March 2027:

- records_by_cutoff: no date or timestamp anywhere in canonical/ is later than the cutoff (the 2027 Board
  results, second examinations, supplementaries and April papers are pending, not generated);
- v1_people_unchanged: the pupils, admissions, guardian links, guardians, staff and identity corrections that
  version 1 delivered are the same records in version 2. Their digests were taken from version 1's delivered
  package and are kept in v1_people.json; here the same digests are computed from version 2's records of the
  people who were already at NextGen by version 1's last session.

Usage to (re)write v1_people.json from a version 1 package: python -m validate.version <v1 package folder>.
"""

import hashlib
import json
import re
import sys
from pathlib import Path

from .base import CUTOFF, Check, Package

CMD = ".venv/bin/python validate_package.py --only version"
HERE = Path(__file__).resolve().parent
DIGESTS = HERE / "v1_people.json"
V1_LAST_SESSION = "2025-26"
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}")
# The identity of a guardian and of a staff member; later contact changes and leaving dates are new facts, not changes.
GUARDIAN_FIELDS = ("id", "given_name", "family_name", "full_name", "gender", "date_of_birth", "family_id", "occupation")
STAFF_FIELDS = ("id", "employee_no", "given_name", "family_name", "full_name", "gender", "date_of_birth", "joined_on")


def digest(records, fields=None):
    lines = sorted(json.dumps({k: r.get(k) for k in fields} if fields else r, sort_keys=True, ensure_ascii=False) for r in records)
    return {"records": len(lines), "sha256": hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()}


def people_digests(pkg, last_session):
    """Digests of the people at NextGen by `last_session` (all of a version 1 package)."""
    admissions = [a for a in pkg.all("admissions") if a["opening_pupil"] or a["session_of_entry"] <= last_session]
    pupil_ids = {a["pupil_id"] for a in admissions}
    links = [x for x in pkg.all("guardian_links") if x["pupil_id"] in pupil_ids]
    guardian_ids = {x["guardian_id"] for x in links}
    last_start = f"{last_session[:4]}-04-01"
    return {
        "pupils": digest(p for p in pkg.all("pupils") if p["id"] in pupil_ids),
        "admissions": digest(admissions),
        "guardian_links": digest(links),
        "guardians": digest((g for g in pkg.all("guardians") if g["id"] in guardian_ids), GUARDIAN_FIELDS),
        "staff_members": digest((s for s in pkg.all("staff_members") if s["joined_on"] <= last_start), STAFF_FIELDS),
        "identity_corrections": digest(pkg.all("identity_corrections")),
    }


def by_cutoff(pkg):
    check = Check("records_by_cutoff", f"No date or timestamp in any canonical record is later than the cutoff {CUTOFF}", CMD)

    def walk(value, family, path):
        if isinstance(value, dict):
            for key, inner in value.items():
                walk(inner, family, f"{path}.{key}" if path else key)
        elif isinstance(value, list):
            for inner in value:
                walk(inner, family, f"{path}[]")
        elif isinstance(value, str) and DATE.match(value):
            check.actual += 1
            check.require(value[:10] <= CUTOFF, f"{family}.{path}: {value}")
    for family in sorted(pkg.schema["families"]):
        for record in pkg.stream(family):
            walk(record, family, "")
    check.expected = check.actual
    return check


def people(pkg):
    check = Check("v1_people_unchanged", "The pupils, admissions, guardian links, guardians, staff and identity corrections of "
                  f"version 1 (to {V1_LAST_SESSION}) are the same records in this package", CMD)
    expected = json.loads(DIGESTS.read_text(encoding="utf-8"))
    got = people_digests(pkg, V1_LAST_SESSION)
    for family, want in sorted(expected["families"].items()):
        check.expected += want["records"]
        check.actual += got[family]["records"]
        check.require(got[family] == want, f"{family}: {got[family]['records']} records, digest {got[family]['sha256'][:12]}; "
                                           f"version 1 {want['records']}, {want['sha256'][:12]}")
    check.note(f"digests of version 1's delivered package, archive {expected['v1_archive_sha256'][:12]}")
    return check


def run(pkg, facts):
    return [by_cutoff(pkg), people(pkg)]


if __name__ == "__main__":
    v1 = Path(sys.argv[1]).resolve()
    archive = (v1.parent / f"nextgen-{v1.name}.zip.sha256").read_text(encoding="utf-8").split()[0]
    result = {"_purpose": "Digests of version 1's people, for validate/version.py (v1_people_unchanged)",
              "v1_archive_sha256": archive, "v1_last_session": V1_LAST_SESSION,
              "families": people_digests(Package(v1), V1_LAST_SESSION)}
    DIGESTS.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["families"], indent=1))
