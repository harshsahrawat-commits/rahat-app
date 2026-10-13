"""Check 8: negative fixtures isolated with their expected outcomes, answer keys kept apart, corrections keep originals.

The 60 invalid or ambiguous inputs sit outside the valid records: 15 case folders of 4 under neutral names, an
inventory that gives no answer, and an answer key per file under expected/negative/ with one of the five allowed
responses (family 9's Class X borderline case requires rule clarification, #157). No canonical record or rendered
document points at a fixture, and no input file under sources/ or fixtures/ contains an answer-key field. Every
representative fixture has its answer key, whose canonical facts resolve. Every correction names an original that
still exists, and every superseded report, statement and document keeps its original file.
"""

import json
import re
from collections import Counter

from .base import Check

CMD = ".venv/bin/python validate_package.py --only negatives"
RESPONSES = {"reject", "deduplicate", "retain_separate_identities", "request_missing_evidence", "require_rule_clarification"}
ANSWER_WORDS = re.compile(rb"expected_response|require_rule_clarification|request_missing_evidence|retain_separate_identities")


def run(pkg, facts):
    out = pkg.out
    neg = Check("negative_fixtures", "60 negative inputs (15 case families x 4) under neutral names, each with an answer key giving an "
                "allowed response; family 9 holds the Class X borderline case requiring rule clarification", CMD)
    inventory = json.loads((out / "fixtures/negative/inventory.json").read_text(encoding="utf-8"))
    families = Counter()
    for f in inventory["files"]:
        neg.actual += 1
        families[f["case_family"]] += 1
        path = out / f["path"]
        neg.require(path.exists() and re.fullmatch(r"fixtures/negative/case-\d\d/nextgen-demo-\d\d[a-d]\.\w+", f["path"]),
                    f"{f['path']}: missing or not a neutral name")
        neg.require(not set(f) & {"expected_response", "reason", "case_family_title"}, f"{f['path']}: inventory gives the answer")
        key = out / "expected/negative" / f"{f['id']}.json"
        if not neg.require(key.exists(), f"{f['id']}: no answer key"):
            continue
        answer = json.loads(key.read_text(encoding="utf-8"))
        neg.require(answer["expected_response"] in RESPONSES and answer["path"] == f["path"], f"{f['id']}: response {answer['expected_response']}")
        if f["id"] == "neg-09-a":
            neg.require(answer["expected_response"] == "require_rule_clarification", "the Class X borderline case is not a rule clarification")
    neg.require(len(families) == 15 and set(families.values()) == {4}, f"case families {dict(families)}")
    neg.expected = 60
    sep = Check("answer_key_separation", "No input under sources/ or fixtures/ carries an answer-key field; no canonical record or document "
                "points at a fixture; every representative fixture's answer key exists and its canonical facts resolve", CMD)
    for folder in ("sources", "fixtures"):
        for path in sorted((out / folder).rglob("*")):
            if path.is_file() and path.suffix in (".json", ".csv", ".txt", ".eml"):
                sep.actual += 1
                sep.require(not ANSWER_WORDS.search(path.read_bytes()), f"{path.relative_to(out)} contains an answer-key word")
    for a in pkg.all("source_artifacts"):
        sep.actual += 1
        sep.require(a["path"].startswith("sources/complete/"), f"source artifact {a['path']} outside sources/complete")
    known = {}
    for family in ("pupils", "admissions", "enrolments", "guardian_links", "guardians", "contact_changes", "identity_corrections",
                   "concession_awards", "timetable_slots", "staff_leave", "substitutions", "appointments", "assessment_events",
                   "reports", "reexaminations", "report_corrections", "attendance_condonations", "receipts", "payments", "allocations",
                   "refunds", "bank_notifications", "duplicate_notifications", "temporary_pickups", "stop_changes", "route_versions",
                   "stops", "trips", "policies", "ptms", "school_events", "calendar_days", "governance_members"):
        known[family] = set(pkg.by_id(family))
    rep_inventory = json.loads((out / "sources/representative/inventory.json").read_text(encoding="utf-8"))
    for f in rep_inventory["files"]:
        key = out / "expected/representative" / f"{f['id']}.json"
        sep.actual += 1
        if not sep.require(key.exists(), f"{f['id']}: no answer key"):
            continue
        answer = json.loads(key.read_text(encoding="utf-8"))
        for fact in answer["facts"]:
            if fact.get("record_id") and fact["family"] in known:
                sep.require(fact["record_id"] in known[fact["family"]], f"{f['id']}: fact {fact['family']} {fact['record_id'][:8]} does not resolve")
    sep.expected = sep.actual
    keep = Check("corrections_keep_originals", "Every correction names an original that still exists; every superseded report, statement "
                 "and document keeps its original file", CMD)
    ids = {}
    for family in ("reports", "board_statements", "subject_results", "calendar_versions", "allocations", "payments", "report_corrections",
                   "identity_corrections", "returned_cheques", "allocation_corrections"):
        ids.update({i: family for i in pkg.by_id(family)})
    outcome_ids = set()
    for part in pkg.paths("assessment_outcomes"):
        with part.open(encoding="utf-8") as handle:
            for line in handle:
                outcome_ids.add(json.loads(line)["id"])
    for c in pkg.all("corrections"):
        keep.actual += 1
        for field in ("original_id", "corrected_id"):
            value = c[field]
            if value:
                keep.require(value in ids or value in outcome_ids, f"correction {c['id'][:8]} ({c['family']}): {field} {value[:8]} not found")
        keep.require(c["original_retained"] is True, f"correction {c['id'][:8]}: original not retained")
    paths = {a["id"]: a for a in pkg.all("source_artifacts")}
    for a in paths.values():
        if a["supersedes_id"]:
            keep.actual += 1
            original = paths.get(a["supersedes_id"])
            keep.require(original is not None and (out / original["path"]).exists() and original["issue_date"] <= a["issue_date"],
                         f"{a['path']}: the superseded document is missing")
    keep.expected = keep.actual
    return [neg, sep, keep]
