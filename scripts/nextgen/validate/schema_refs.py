"""Check 1: schema, identifiers, references, chronology, person persistence, family ages and the agreed population flow.

One pass over every canonical record checks each field against schema.json and
that a field missing from some records is one the dictionary declares optional
(schema.json is inferred from the records, so the optional list, written by
hand in the generator's dictionary, is what makes this a check), each id's
uniqueness, and each reference (*_id, *_ids, at any depth, including those
inside nested lists such as a Board statement's subjects) against the ids in
the package; a reference that is not a UUID must name a source in the registry
(docs/nextgen-reference-sources.json). Then the
population is checked against the plan: 35 per Section, 175 per Class, 2,625
per session, 175 new Balvatika-I pupils at each later opening, 3,325 pupils,
one Class up each April, a Section kept except at XI entry, no withdrawals,
returns or repeats, ages on 31 March before entry of 3+ for Balvatika-I and one
more for each Class above, and no reserved-admission or alternative-medium
record anywhere.
"""

import datetime as dt
import json
import re
from collections import Counter, defaultdict

from .base import CLASSES, CUTOFF, PLAN, ROOT, SESSIONS, Check, start_year

UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
BIG = {"pupil_attendance", "boarding", "staff_attendance", "feedback", "club_participation",
       "event_participation", "canonical_links"}
TYPE = {str: "string", int: "integer", float: "number", bool: "boolean", type(None): "null", list: "array", dict: "object"}
REGISTRY_FIELDS = {"source_id", "source_ids", "card_source_id"}
CMD = ".venv/bin/python validate_package.py --only "


def run(pkg):
    schema_check = Check("schema_types", "Every record's fields and JSON types match canonical/schema.json, and a field missing from some records is declared optional", CMD + "schema_refs")
    ids_check = Check("ids_unique", "Ids are unique within each family and across the package (the staff-parent person exception only)", CMD + "schema_refs")
    refs_check = Check("references_resolve", "Every *_id / *_ids value, nested ones included, resolves to a record in the package (registry ids to the registry)", CMD + "schema_refs")
    registry = {s["id"] for s in json.loads((ROOT / "docs/nextgen-reference-sources.json").read_text(encoding="utf-8"))["sources"]}
    known = {}
    shared = 0
    families = sorted(pkg.schema["families"])
    # pass 1: ids of every family that other records may point at
    for family in families:
        if family in BIG:
            continue
        seen = set()
        for record in pkg.stream(family):
            rid = record["id"]
            ids_check.actual += 1
            if rid in seen:
                ids_check.fail(f"{family}: duplicate id {rid}")
            seen.add(rid)
            if rid in known and known[rid] != family:
                if {known[rid], family} == {"guardians", "staff_members"}:
                    shared += 1
                else:
                    ids_check.fail(f"id {rid} in both {known[rid]} and {family}")
            known.setdefault(rid, family)
    staff_guardians = sum(1 for g in pkg.stream("guardians") if g["is_nextgen_staff"])
    ids_check.require(shared == staff_guardians, f"{shared} ids shared by guardians and staff_members, but {staff_guardians} guardians are staff")
    ids_check.note(f"{shared} people are both a staff member and a guardian and keep one person id in both families (documented exception)")
    # pass 2: every record's types, field presence and references, and the big families' ids
    external = set()
    dictionary = json.loads((pkg.out / "canonical" / "dictionaries.json").read_text(encoding="utf-8"))["families"]

    def resolve(family, path, field, value):
        for v in (value if isinstance(value, list) else [value]):
            if v is None:
                continue
            refs_check.actual += 1
            if not isinstance(v, str):
                refs_check.fail(f"{family}.{path}: reference {v!r} is not a string")
            elif not UUID.match(v):
                # not a package id, so it must be a pinned reference source
                refs_check.require(v in registry, f"{family}.{path}: {v!r} is neither a package id nor a registry source")
            elif family == "governance_members" and field == "person_id" and v not in known:
                external.add(v)     # a Society or SMC member from outside the school: the member record is their record
            else:
                refs_check.require(v in known, f"{family}.{path} -> {v} not found")

    def walk(family, path, value):
        """References inside nested objects and lists (e.g. board_statements.subjects[].attempt_id)."""
        if isinstance(value, dict):
            for key, inner in value.items():
                if key.endswith("_id") or key.endswith("_ids") or key in REGISTRY_FIELDS:
                    resolve(family, f"{path}.{key}", key, inner)
                elif isinstance(inner, (dict, list)):
                    walk(family, f"{path}.{key}", inner)
        elif isinstance(value, list):
            for inner in value:
                if isinstance(inner, (dict, list)):
                    walk(family, f"{path}[]", inner)

    for family in families:
        fields = pkg.schema["families"][family]["fields"]
        optional = set(dictionary.get(family, {}).get("optional", []))
        present = Counter()
        count = 0
        seen = set() if family in BIG else None
        for record in pkg.stream(family):
            schema_check.actual += 1
            count += 1
            present.update(record.keys())
            for field, value in record.items():
                allowed = fields.get(field)
                if allowed is None or TYPE[type(value)] not in allowed:
                    schema_check.fail(f"{family}.{field}: {TYPE[type(value)]} not in {allowed}")
                if field == "id":
                    continue
                if field.endswith("_id") or field.endswith("_ids") or field in REGISTRY_FIELDS:
                    resolve(family, field, field, value)
                elif isinstance(value, (dict, list)) and not (family == "canonical_links" and field == "selector"):
                    # a link's selector is a filter over records (e.g. {"via:trip_id": {...}}), not a reference
                    walk(family, field, value)
            if seen is not None:
                ids_check.actual += 1
                if record["id"] in seen:
                    ids_check.fail(f"{family}: duplicate id {record['id']}")
                seen.add(record["id"])
            if family == "canonical_links" and record["record_id"]:
                found = known.get(record["record_id"])
                person = {found, record["family"]} <= {"guardians", "staff_members"}
                refs_check.require(found == record["family"] or person,
                                   f"canonical link {record['id']} names {record['family']} but its record is in {known.get(record['record_id'])}")
        # a field some records lack must be declared optional; an undeclared sparse field is a leak or a dropped value
        for field in sorted(fields):
            if present[field] != count and field not in optional:
                schema_check.fail(f"{family}.{field}: on {present[field]} of {count} records but not declared optional in the dictionary")
    schema_check.expected = sum(f["records"] for f in pkg.schema["families"].values())
    ids_check.expected = schema_check.expected
    refs_check.expected = refs_check.actual
    refs_check.note("expected = every reference value found, at any depth; a failure is one that does not resolve")
    schema_check.note("a field on only some records of a family must be listed as optional in canonical/dictionaries.json")
    refs_check.note(f"{len(external)} Society/SMC members from outside the school are identified by their governance_members record only")
    ids_check.note("ids in the seven largest families (pupil and staff attendance, boarding, feedback, club and event participation, links) are checked within their family")
    return [schema_check, ids_check, refs_check] + population(pkg)


def age_on(dob, day):
    b, d = dt.date.fromisoformat(dob), dt.date.fromisoformat(day)
    return d.year - b.year - ((d.month, d.day) < (b.month, b.day))


def population(pkg):
    pupil_total = 2625 + 175 * (len(SESSIONS) - 1)
    flow = Check("population_flow", f"35 per Section, 175 per Class, 2,625 per session, 175 new Balvatika-I a year, {pupil_total:,} pupils, "
                 "one Class up each April, no withdrawal, return, repeat or Section move except at XI", CMD + "schema_refs")
    ages = Check("ages_and_chronology", "Age on 31 March before entry (Balvatika-I 3+, one more per Class), birth before admission, "
                 "admission before enrolment, guardians old enough for their children, dated records inside the record period", CMD + "schema_refs")
    excluded = Check("excluded_scenarios_absent", "No withdrawal, transfer, return, repeat, reserved-admission or alternative-medium record",
                     CMD + "schema_refs")
    pupils = pkg.by_id("pupils")
    enrolments = pkg.all("enrolments")
    admissions = {a["pupil_id"]: a for a in pkg.all("admissions")}
    by_section = Counter((e["session"], e["class"], e["section"]) for e in enrolments)
    by_class = Counter((e["session"], e["class"]) for e in enrolments)
    flow.expected = len(SESSIONS) * 75 + len(SESSIONS) * 15 + len(SESSIONS) + 3
    for session in SESSIONS:
        for c in CLASSES:
            flow.actual += 1
            flow.require(by_class[(session, c)] == 175, f"{session} {c}: {by_class[(session, c)]} enrolments")
            for s in PLAN["sections"]:
                flow.actual += 1
                flow.require(by_section[(session, c, s)] == 35, f"{session} {c}-{s}: {by_section[(session, c, s)]} enrolments")
        flow.actual += 1
        flow.require(sum(v for (se, _), v in by_class.items() if se == session) == 2625, f"{session}: not 2,625 enrolments")
    flow.actual += 1
    flow.require(len(pupils) == pupil_total, f"{len(pupils)} pupils, not {pupil_total:,}")
    flow.actual += 1
    flow.require(len(enrolments) == 2625 * len(SESSIONS), f"{len(enrolments)} enrolments, not {2625 * len(SESSIONS):,}")
    new_by_session = Counter(a["session_of_entry"] for a in admissions.values() if not a["opening_pupil"])
    flow.actual += 1
    flow.require(all(new_by_session[s] == 175 for s in SESSIONS[1:]) and new_by_session[SESSIONS[0]] == 0,
                 f"new admissions by session {dict(new_by_session)}")
    history = defaultdict(list)
    for e in enrolments:
        history[e["pupil_id"]].append(e)
        start, end = f"{start_year(e['session'])}-04-01", f"{start_year(e['session']) + 1}-03-31"
        excluded.actual += 1
        excluded.require(e["starts_on"] == start and e["ends_on"] == end, f"enrolment {e['id']} runs {e['starts_on']}..{e['ends_on']} (not the whole session)")
    completions = {c["pupil_id"] for c in pkg.all("xii_completions")}
    moves = 0
    for pupil_id, rows in history.items():
        rows.sort(key=lambda e: e["session"])
        for a, b in zip(rows, rows[1:]):
            flow.actual += 1
            consecutive = start_year(b["session"]) == start_year(a["session"]) + 1
            flow.require(consecutive and CLASSES.index(b["class"]) == CLASSES.index(a["class"]) + 1,
                         f"{pupils[pupil_id]['admission_no']}: {a['session']} {a['class']} then {b['session']} {b['class']}")
            if a["section"] != b["section"]:
                moves += 1
                excluded.require(b["class"] == "XI", f"{pupils[pupil_id]['admission_no']}: Section changed {a['class']}-{a['section']} to {b['class']}-{b['section']}")
        last = rows[-1]
        flow.actual += 1
        flow.require(last["session"] == SESSIONS[-1] or last["class"] == "XII",
                     f"{pupils[pupil_id]['admission_no']} leaves after {last['session']} {last['class']} without completing XII")
        if last["class"] == "XII":
            flow.require(pupil_id in completions, f"{pupils[pupil_id]['admission_no']} finished XII without a completion record")
        first = rows[0]
        if first["session"] != SESSIONS[0]:
            flow.require(first["class"] == "Balvatika-I", f"{pupils[pupil_id]['admission_no']} joins {first['class']} in {first['session']}")
    flow.note(f"{moves} Section changes, all at XI entry (stream allocation)")
    flow.expected = flow.actual
    # ages and chronology
    links = defaultdict(list)
    for link in pkg.all("guardian_links"):
        links[link["pupil_id"]].append(link)
    guardians = pkg.by_id("guardians")
    for e in enrolments:
        pupil = pupils[e["pupil_id"]]
        ages.actual += 1
        expected_age = CLASSES.index(e["class"]) + 3
        got = age_on(pupil["date_of_birth"], f"{start_year(e['session'])}-03-31")
        ages.require(got == expected_age, f"{pupil['admission_no']} in {e['class']} {e['session']}: age {got} on 31 March, expected {expected_age}")
    for pupil_id, pupil in pupils.items():
        a = admissions[pupil_id]
        ages.actual += 2
        ages.require(pupil["date_of_birth"] < a["admitted_on"], f"{pupil['admission_no']} admitted before birth")
        ages.require(a["admitted_on"] <= min(e["starts_on"] for e in history[pupil_id]), f"{pupil['admission_no']} enrolled before admission")
        for link in links[pupil_id]:
            g = guardians[link["guardian_id"]]
            gap = age_on(g["date_of_birth"], pupil["date_of_birth"])
            # plausible ages at the child's birth: parents 18-60, grandparents 36-80, other guardians 16-75
            low, high = (36, 80) if "grand" in link["relationship"] else (18, 60) if link["relationship"] in ("mother", "father", "stepfather", "stepmother") else (16, 75)
            ages.actual += 1
            ages.require(low <= gap <= high, f"{g['full_name']} ({link['relationship']}) was {gap} at {pupil['admission_no']}'s birth")
    for family, field in (("reports", "issue_date"), ("board_statements", "issued_on"), ("report_corrections", "corrected_on"),
                          ("fact_resolutions", "resolved_on"), ("payments", "date"), ("allocations", "allocated_on")):
        for record in pkg.stream(family):
            ages.actual += 1
            ages.require("2021-04-01" <= record[field] <= CUTOFF, f"{family} {record['id']}: {field} {record[field]} outside the record period")
    ages.expected = ages.actual
    # excluded scenarios
    words = ("withdraw", "transfer_", "quota", "reserved_seat", "entitlement", "repeat_class", "repeat_year")
    for family, info in pkg.schema["families"].items():
        for field in info["fields"]:
            excluded.actual += 1
            if any(w in field.lower() for w in words):
                excluded.fail(f"{family}.{field}: a field for an excluded scenario")
    routes = Counter(a["route"] for a in admissions.values())
    excluded.actual += 1
    excluded.require(set(routes) <= {"entry_level", "higher_class_before_2021"}, f"admission routes {dict(routes)}")
    for a in admissions.values():
        if a["admitted_on"] >= "2021-04-01":
            excluded.actual += 1
            excluded.require(a["class_on_entry"] == "Balvatika-I", f"{a['admission_no']} admitted to {a['class_on_entry']} in the record period")
    school = pkg.all("school")[0]
    excluded.actual += 1
    excluded.require(school["medium_of_instruction"] == "English", f"medium of instruction {school['medium_of_instruction']!r}")
    policy_text = " ".join(p["summary"] for p in pkg.all("policies")).lower()
    excluded.actual += 1
    excluded.require("hindi-medium" not in policy_text and "hindi medium" not in policy_text, "a policy mentions a Hindi-medium option")
    excluded.expected = excluded.actual
    return [flow, ages, excluded, family_records(pkg, pupils, links, guardians, history)]


def family_records(pkg, pupils, links, guardians, history):
    """Surnames, staff parents' occupations and the dates of contact changes agree with the family."""
    check = Check("family_records", "A child shares the father's surname and a mother with another surname marks the family as having "
                  "different surnames; a staff parent's occupation is their NextGen post; contact changes fall while a child is enrolled",
                  CMD + "schema_refs")
    families = pkg.by_id("families")
    for pupil_id, pupil in pupils.items():
        family = families[pupil["family_id"]]
        for link in links[pupil_id]:
            g = guardians[link["guardian_id"]]
            if link["relationship"] in ("father", "mother"):
                check.actual += 1
                same = g["family_name"] == pupil["family_name"]
                check.require(same or family["different_surnames"],
                              f"{pupil['admission_no']} {pupil['family_name']}: {link['relationship']} {g['full_name']}, family not marked as different surnames")
    for g in guardians.values():
        if g["is_nextgen_staff"]:
            check.actual += 1
            check.require(g["occupation"].endswith(", NextGen Public School"), f"staff parent {g['full_name']}: occupation {g['occupation']!r}")
    for change in pkg.all("contact_changes"):
        family = families[change["family_id"]]
        check.actual += 1
        check.require(any(e["starts_on"] <= change["effective_date"] <= e["ends_on"] for p in family["child_pupil_ids"] for e in history[p]),
                      f"contact change {change['id'][:8]} on {change['effective_date']}: no child of the family enrolled then")
    check.expected = check.actual
    return check
