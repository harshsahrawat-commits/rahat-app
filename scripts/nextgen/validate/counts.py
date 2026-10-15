"""Expected counts for every family, each with its basis, written to validation/expected_counts.json for the manifest.

Contract: "The delivered manifest must contain the actual exact count and independently computed expected count for
every family." The basis is named for each family:

- constant: a number the contract, brief or plan fixes (75 Sections a session, 2,625 x 2 reports a session, 175 XII
  completions a session, 2 returned cheques a session ...);
- enumeration: the keys check 2 enumerates independently (attendance, outcomes, charges, trips, boarding ...);
- relation: a count implied by other families (one receipt per payment, one consent per support plan, one balance
  per pupil enrolled by each point, one stage-end summary per annual report of II, V, VIII, X and XII ...);
- catalogue: entries of a defined catalogue that other records use (courses, schemes, indicators, rooms ...);
- simulated: transactions whose number is a simulated outcome (payments, leave spans, observations beyond the
  monthly minimum ...); their expected count is the number of records that pass that family's checks: the fees
  reconciliation for allocations, otherwise a natural key that is not a repeat and sound dates (NATURAL_KEYS). A
  duplicated or broken record makes the counts differ; a record the generator never made cannot, by nature, so
  those families rely on their own checks (coverage, timetable, marks, fees, transport) for completeness.
"""

import datetime as dt
import json
from collections import Counter

from .base import CLASSES, CUTOFF, PLAN, SESSIONS, Check, open_days, start_year

CMD = ".venv/bin/python validate_package.py --only counts"
# Board results, second examinations and supplementaries come after a session's 31 March; a session that ends on the
# record cutoff has none of them in the package (version 2's 2026-27, the founder's decision of 15 October 2026).
RESULT_SESSIONS = [s for s in SESSIONS if f"{start_year(s) + 1}-03-31" < CUTOFF]
FIRST_DAY = dt.date(start_year(SESSIONS[0]), 4, 1)

# What makes a record of a simulated or catalogue family one distinct real-world fact. Defined here, not read from the
# generator: two records with the same key are a duplicate, whatever their ids.
NATURAL_KEYS = {
    "policies": ("policy_key", "effective_date"), "rule_sources": ("rule_key", "source_id", "locator"),
    "fee_schedules": ("band", "head", "valid_from"), "time_requirements": ("key",), "assessment_windows": ("session", "kind"),
    "governance_members": ("body_id", "full_name", "role", "starts_on"),  # outside members have no package person id
    "subject_enrolments": ("pupil_id", "course", "session", "starts_on"), "subject_choices": ("pupil_id", "choice", "chosen_in_session"),
    "aptitude_records": ("pupil_id", "session", "subject"),
    "timetable_slots": ("unit_key", "group_id", "day", "start_period", "effective_from"),
    "staff_leave": ("person_id", "starts_on"), "substitutions": ("date", "unit_key", "group_id", "start_period"),
    "cpd_records": ("person_id", "date", "time"), "subject_results": ("pupil_id", "session", "course", "kind", "version"),
    "reexaminations": ("pupil_id", "session", "course"),
    "practical_evidence": ("pupil_id", "session", "course", "kind", "date", "title"), "support_reviews": ("plan_id", "date", "kind"),
    "concession_awards": ("pupil_id", "session", "kind", "applies_to"), "transport_assignments": ("pupil_id", "session", "effective_from"),
    "transport_waitlist": ("pupil_id", "session"), "stops": ("route_id", "session", "sequence_am"),
    "validity_records": ("subject_id", "kind", "valid_from"), "crew_substitutions": ("date", "route_code", "role"),
    "contests": ("session", "key"), "awards": ("contest_id", "pupil_id"), "teams": ("session", "key", "house"),
    "team_members": ("team_id", "pupil_id", "starts_on"),
    "authority_assignments": ("session", "role", "scope", "post_key", "group_id", "valid_from"),
    "canonical_links": ("artifact_id", "family", "record_id", "role", "selector"),
}
# Dates a record happens on (no later than the record cutoff), and dates a span ends on (a term may end after it).
EVENT_DATES = ("date", "effective_date", "starts_on", "valid_from", "effective_from", "approved_on", "applied_on", "requested_on")
END_DATES = ("ends_on", "valid_to", "effective_to")
SPANS = (("starts_on", "ends_on"), ("valid_from", "valid_to"), ("effective_from", "effective_to"))


def valid_records(pkg, family, key):
    """Records of a family whose natural key is not a repeat and whose dates are real dates (those it happens on no
    later than the record cutoff), with every span ending on or after it starts."""
    seen, valid = set(), 0
    for record in pkg.stream(family):
        value = tuple(json.dumps(record.get(k), sort_keys=True) for k in key)
        try:
            sound = all("2000-01-01" <= dt.date.fromisoformat(record[f]).isoformat() <= CUTOFF
                        for f in EVENT_DATES if isinstance(record.get(f), str))
            sound = sound and all(dt.date.fromisoformat(record[f]) for f in END_DATES if isinstance(record.get(f), str))
        except ValueError:
            sound = False
        sound = sound and all(record.get(b) is None or record.get(a) is None or record[a] <= record[b] for a, b in SPANS)
        if value not in seen and sound:
            valid += 1
        seen.add(value)
    return valid


def expected_counts(pkg, facts):
    c = facts.get("coverage_counts", {})
    a = pkg.all
    n = len(SESSIONS)
    enrol = a("enrolments")
    per_class = Counter(e["class"] for e in enrol)
    # phone and email changes supersede a guardian's contact; address changes supersede the family's address
    contact_hist = sum(len(g["contact_history"]) for g in a("guardians")) + sum(len(f["address_history"]) for f in a("families"))
    identity_hist = sum(len(p["identity_history"]) for p in a("pupils"))
    out = {}

    def put(family, value, basis, kind):
        out[f"canonical:{family}"] = {"expected": value, "basis": basis, "kind": kind}

    # constants
    put("school", 1, "one school", "constant")
    put("sessions", n, f"{n} sessions {SESSIONS[0]} to {SESSIONS[-1]}", "constant")
    put("terms", 2 * n, "two terms a session", "constant")
    put("class_levels", len(CLASSES), "15 Class levels Balvatika-I to XII", "constant")
    put("section_sessions", len(CLASSES) * len(PLAN["sections"]) * n, f"75 Sections x {n} sessions", "constant")
    put("houses", 4, "four houses (brief s6)", "constant")
    put("clubs", 10, "the agreed ten clubs (brief s6)", "constant")
    put("pupils", 2625 + (n - 1) * 175, f"2,625 opening pupils + {n - 1} intakes of 175", "constant")
    put("admissions", 2625 + (n - 1) * 175, "one admission per pupil", "constant")
    put("enrolments", 2625 * n, f"2,625 places x {n} sessions", "constant")
    posts = sum(PLAN["staff_posts"].values())
    put("posts", posts, f"{posts} staffed posts (plan)", "constant")
    replacements = 10 * (n - 1)
    put("staff_members", posts + replacements, f"{posts} opening holders + {replacements} replacements (10 a later session)", "constant")
    put("appointments", posts + replacements, "one appointment per holder", "constant")
    final_annual = sum(1 for x in a("report_corrections") if x["session"] == SESSIONS[-1] and x["period"] == "annual")
    put("report_corrections", 6 * (n - 1) + 3 + final_annual,
        "6 corrections a session; the final session's 3 annual ones only where they fall by the cutoff", "relation")
    put("board_candidates", 2 * 175 * n, "every X and XII pupil", "constant")
    r = len(RESULT_SESSIONS)
    put("board_statements", (350 + 20 + 5 + 3) * r,
        f"350 main + 20 X second + 5 XII supplementary + 3 amendments a session, for the {r} sessions whose results fall by the cutoff",
        "constant")
    put("xii_completions", 175 * n, "175 XII completions a session", "constant")
    put("council_appointments", 32 * n + 2 * n, "32 posts a session + one replacement per council a year", "constant")
    put("council_vacancies", 2 * n, "one vacancy per council a year", "constant")
    put("ptms", 4 * n, "four PTMs a session", "constant")
    put("need_meetings", 20 * n, "20 need-based meetings a session", "constant")
    put("orientations", 1, "the 2026-27 new-IX orientation", "constant")
    put("orientation_invitations", per_class["IX"] // n, "every IX family of 2026-27", "constant")
    put("school_events", 24 * n, "24 major events a session", "constant")
    put("identity_corrections", 35, "35 dated identity corrections (plan table)", "constant")
    put("routes", PLAN["transport"]["balvatika_routes"] + PLAN["transport"]["other_routes"], "3 Balvatika + 18 I-XII routes", "constant")
    put("vehicles", PLAN["transport"]["operating_buses"] + PLAN["transport"]["spare_buses"], "18 operating buses + 1 spare", "constant")
    put("crew_assignments", (PLAN["staff_posts"]["driver"] + PLAN["staff_posts"]["bus_attendant"]) * n, "20 drivers + 20 attendants a session", "constant")
    put("route_versions", 21 * n, "each route once a session", "constant")
    put("turnaround_checks", 3 * n, "three shared buses a session", "constant")
    for family, per, text in (("stop_changes", 10, "10 stop changes"), ("temporary_pickups", 20, "20 temporary pickups"),
                              ("bus_substitutions", 6, "6 spare-bus substitutions"), ("trip_cancellations", 2, "2 trip cancellations"),
                              ("allocation_corrections", 3, "3 corrected allocations"), ("returned_cheques", 2, "2 returned cheques"),
                              ("duplicate_notifications", 3, "3 duplicate notifications"), ("refunds", 1, "1 double payment refunded"),
                              ("exam_absences", 18, "15 medical + 3 sports exam absences"), ("attendance_condonations", 1, "1 condonation case"),
                              ("missing_sources", 3, "3 missing mark sheets"), ("calendar_eligibility", 2, "X and XII study leave"),
                              ("external_services", 1, "the visiting medical service"), ("house_totals", 4, "four house totals")):
        put(family, per * n, f"{text} a session", "constant")
    last_day = dt.date(start_year(SESSIONS[-1]) + 1, 3, 31)
    put("calendar_days", (last_day - FIRST_DAY).days + 1, f"every date {FIRST_DAY:%-d %B %Y} to {last_day:%-d %B %Y}", "constant")
    put("responsibilities", (75 + 10 + 5 + 4 + 2) * n, "75 Class teachers, 10 HoDs, 5 coordinators, 4 house masters, 2 council advisers a session", "constant")
    put("governance_bodies", 2, "the Society and the SMC", "constant")
    # enumerations from check 2
    for family, key in (("pupil_attendance", "pupil_attendance"), ("staff_attendance", "staff_attendance"), ("reports", "reports"),
                        ("ptm_invitations", "ptm_invitations"), ("feedback", "feedback"), ("term_grades", "term_grades"),
                        ("fee_charges", "fee_charges"), ("trips", "trips"), ("boarding", "boarding"), ("club_participation", "club_participation"),
                        ("event_participation", "event_participation")):
        if key in c:
            put(family, c[key], "independent enumeration (check 2)", "enumeration")
    if "assessment_outcome_keys" in c:
        versions = sum(1 for x in a("corrections") if x["family"] == "assessment_outcomes")
        put("assessment_outcomes", c["assessment_outcome_keys"] + versions, "enumerated pupil-event keys + one version per outcome correction", "enumeration")
    if "competency_keys" in c:
        put("competency_observations", c["competency_keys"], "one observation (or dated not-observed record) per pupil, area and month", "enumeration")
    # relations
    put("house_memberships", len(a("pupils")), "one persistent membership per pupil", "relation")
    put("stage_summaries", sum(per_class[x] for x in ("II", "V", "VIII", "X", "XII")), "one per annual report of II, V, VIII, X and XII", "relation")
    put("promotions", len(enrol) - per_class["XII"], "one per enrolment below XII", "relation")
    put("contact_changes", contact_hist, "one per superseded guardian phone or email and per superseded family address", "relation")
    put("calendar_versions", n + sum(1 for p in a("ptms") if p["moved"]), "one calendar a session + one version per moved PTM", "relation")
    payments = a("payments")
    put("payments", len(a("receipts")), "one payment per receipt", "relation")
    put("receipts", len(payments), "one receipt per payment", "relation")
    put("bank_notifications", sum(1 for p in payments if p["method"] in ("upi", "bank_transfer")) + len(a("duplicate_notifications")),
        "one per UPI or bank payment + the duplicates", "relation")
    put("fee_concessions", sum(1 for x in a("fee_charges") if x["concession_paise"]), "one per tuition line with a concession", "relation")
    put("credit_notes", sum(1 for x in a("fee_charges") if x["head"] == "transport_supplement"), "one per late stop change (with its supplement)", "relation")
    points = Counter()
    first = {}
    for e in enrol:
        first[e["pupil_id"]] = min(first.get(e["pupil_id"], e["session"]), e["session"])
    for s in SESSIONS:
        points[s] = sum(1 for v in first.values() if v <= s)
    after_end = CUTOFF > f"{start_year(SESSIONS[-1]) + 1}-03-31"  # version 1 ran on past the last session's end
    put("fee_balances", sum(points.values()) + (len(first) if after_end else 0),
        "one per pupil enrolled by each session end" + (", and every pupil at the cutoff" if after_end else ""), "relation")
    put("credit_carried", 0, "no family keeps credit at the cutoff", "relation")
    plans = a("support_plans")
    sessions_of = {}
    for e in enrol:
        sessions_of.setdefault(e["pupil_id"], []).append(e["session"])
    put("support_plans", sum(1 for x in a("support_needs") for s in sessions_of.get(x["pupil_id"], [])
                             if x["identified_on"] <= f"{start_year(s) + 1}-03-31"),
        "one plan per support need for each session the pupil is enrolled in from the session the need is identified", "relation")
    put("support_consents", len(plans), "one consent per support plan", "relation")
    put("specialist_assignments", len(plans), "one Special Educator assignment per support plan", "relation")
    put("support_needs", len({p["need_id"] for p in plans}), "the needs the plans serve", "relation")
    put("accommodations", sum(len(p["provisions"]) for p in plans), "one accommodation per plan provision", "relation")
    pending = sum(1 for x in a("reexaminations") if x["outcome"] == "pending")
    put("unresolved_facts", len(a("missing_sources")) + len(a("reexaminations")) + 2 * 175 * n, "missing mark sheets + April results + Board results", "relation")
    put("fact_resolutions", len(a("unresolved_facts")) - pending - 2 * 175 * (n - r),
        "one resolution per open fact, except the April papers and Board results that fall after the cutoff", "relation")
    put("report_supplements", len(a("reexaminations")) - pending + 2 * 175 * r, "one per April result and per Board result issued by the cutoff", "relation")
    put("board_entries", len(a("board_submissions")), "one entry per submitted subject", "relation")
    put("board_submissions", len(a("board_entries")), "one internal/practical submission per entry", "relation")
    statements = a("board_statements")
    main_papers = sum(len(s["subjects"]) for s in statements if s["attempt"] == "main" and s["version"] == 1)
    later_papers = sum(1 for s in statements if s["attempt"] != "main" and s["version"] == 1 for x in s["subjects"]
                       if x.get("second_attempt_id") or x.get("supplementary_attempt_id"))
    candidates = pkg.by_id("board_candidates")
    awaiting = sum(1 for x in a("board_entries") if candidates[x["candidate_id"]]["session"] not in RESULT_SESSIONS)
    put("board_attempts", main_papers + later_papers + awaiting,
        "one main paper per entry + each second or supplementary paper sat (the final session's papers sat, results to come)", "relation")
    put("contest_results", 4 * sum(1 for x in a("contests") if x["status"] == "held"), "four house results per contest held", "relation")
    put("house_points", len(a("contest_results")), "one ledger line per contest result, a result of no points included (dictionary)", "relation")
    clubs = Counter(g["session"] for g in a("teaching_groups") if g["kind"] == "club")
    saturdays = {s: sum(1 for d in open_days(start_year(s), False) if dt.date.fromisoformat(d).weekday() == 5) for s in SESSIONS}
    put("club_sessions", sum(clubs[s] * saturdays[s] for s in SESSIONS), "every club group x every working Saturday of its session", "relation")
    put("delivered_time", len({(x["session"], x["class"], sec, x["course"]) for x in a("timetable_slots") if x["form"] != "club" for sec in x["sections"]} |
                              {(x["session"], cl, se, "CLUB") for x in a("timetable_slots") if x["form"] == "club" for cl, se in (s.split(":") for s in x["sections"])}),
        "one per Section and course in the timetable", "relation")
    put("time_checks", sum(len(PLAN["sections"]) * n for r in a("time_requirements") for _ in r["classes"]), "every requirement x its Classes' Sections x sessions", "relation")
    responsibility = {"class_teacher", "head_of_department", "stage_coordinator", "house_master", "council_adviser"}
    holders = {}
    for x in a("authority_assignments"):
        if x["role"] == "subject_teacher":
            continue
        key = (x["role"], x["scope"]) if x["role"] in responsibility else (x["role"], x["scope"], x["post_key"])
        holders[(x["session"],) + key] = x["person_id"]
    changes = sum(1 for k, person in holders.items() if k[0] != SESSIONS[0]
                  and holders.get((SESSIONS[SESSIONS.index(k[0]) - 1],) + k[1:]) not in (None, person))
    put("authority_changes", changes, "each role whose holder changed from one session to the next (subject groups aside)", "relation")
    put("source_artifacts", sum(1 for p in (pkg.out / "sources/complete").rglob("*") if p.is_file()), "every file under sources/complete", "relation")
    # catalogues and simulated families: the records that pass their checks
    used_courses = {x["course"] for x in a("subject_enrolments")} | {x["course"] for x in a("teaching_groups")}
    put("courses", len({x["key"] for x in a("courses")} & used_courses), "catalogue courses taught or enrolled", "catalogue")
    used_schemes = {x["scheme_key"] for x in a("subject_results")} | {x["scheme_key"] for x in a("assessment_events") if x.get("scheme_key")}
    put("assessment_schemes", len({x["key"] for x in a("assessment_schemes")} & used_schemes | {x["key"] for x in a("assessment_schemes") if x["key"].startswith("senior-") or x["key"].endswith("ix26") or x["key"] in ("legacy-areas-ix-x", "senior-areas", "it402-x")}),
        "catalogue schemes (used by results and events, or defining the X/XII and new-IX areas)", "catalogue")
    used_indicators = {x["indicator_id"] for x in pkg.stream("competency_observations")}
    put("competency_indicators", len({x["id"] for x in a("competency_indicators")} & used_indicators), "indicators observed", "catalogue")
    used_rooms = {x["room_id"] for x in a("timetable_slots") if x["room_id"]} | {x["home_room_id"] for x in a("section_sessions")}
    # The brief's agreed facilities include counselling and support rooms and an infirmary, which no timetable uses.
    service = {"counselling", "resource", "infirmary"}
    put("rooms", sum(1 for x in a("rooms") if x["id"] in used_rooms or x["type"] in service),
        "rooms timetabled or homes of a Section, plus the brief's counselling, learning support and infirmary rooms", "catalogue")
    # relations: families and records implied by others
    pupils = a("pupils")
    families = pkg.by_id("families")
    put("families", len({p["family_id"] for p in pupils}), "every family has a child at NextGen", "relation")
    put("guardian_links", sum(len(families[p["family_id"]]["guardian_ids"]) for p in pupils),
        "one link from each pupil to each guardian of the pupil's family", "relation")
    put("guardians", len({x["guardian_id"] for x in a("guardian_links")}), "every guardian is linked to a child", "relation")
    studied = {g for x in a("subject_enrolments") for g in x["group_ids"] + x["batch_group_ids"]} | {x["group_id"] for x in a("timetable_slots")}
    put("teaching_groups", len(studied), "every group is studied by an enrolment or appears in the timetable", "relation")
    put("assessment_events", len({x["event_id"] for x in pkg.stream("assessment_outcomes")}), "every assessment event has an outcome", "relation")
    external = {"PHY042", "CHE043", "BIO044", "CS083", "PSY037", "PE048", "ACC055", "BST054", "ECO030", "HIS027", "POL028"}
    put("board_examiners", 2 * sum(1 for g in a("teaching_groups") if g["class"] == "XII" and g["course"] in external and g["kind"] in ("section", "band")),
        "an internal and an external examiner for each XII group of a subject with a Board-appointed external examiner", "relation")
    put("corrections", len(a("identity_corrections")) + len(a("report_corrections")) + len(a("allocation_corrections"))
        + len(a("returned_cheques")) + sum(1 for x in a("board_statements") if x["version"] > 1)
        + sum(1 for x in a("subject_results") if x.get("supersedes_id"))
        + sum(1 for x in pkg.stream("assessment_outcomes") if x["supersedes_id"])
        + sum(1 for x in a("calendar_versions") if x["version"] > 1),
        "one entry per identity and report correction, allocation correction, returned cheque, amended Board statement, "
        "superseding result or outcome version, and later calendar version", "relation")
    if "valid:allocations" in facts:
        put("allocations", facts["valid:allocations"], "allocations that pass the fees reconciliation (check fee_reconciliation)", "simulated")
    # simulated and catalogue families: the records that pass this family's own checks, so a duplicated or broken
    # record makes the counts differ (a record the generator never made cannot show here; its family's checks cover it)
    for family, key in NATURAL_KEYS.items():
        if f"canonical:{family}" not in out:
            put(family, valid_records(pkg, family, key), "records with a unique natural key and sound dates "
                f"({', '.join(key)})", "simulated")
    # documents and fixtures (contract and plan)
    sections = len(CLASSES) * len(PLAN["sections"]) * n
    docs = {"institutional_packet": 13 * n, "section_rosters": sections, "attendance_registers": sections, "staff_registers": 2 * n,
            "family_registers": 2 * n, "staff_attendance_exports": n, "report_cards": 2625 * 2 * n + len(a("report_corrections")),
            "xii_completion_registers": n, "appointment_letters": posts + replacements,
            "authority_orders": len(a("authority_changes")), "board_statements": (350 + 20 + 5 + 3) * r, "result_registers": sections,
            "marksheets": len({e["group_id"] for e in a("assessment_events")}), "board_submission_registers": 2 * n,
            "fee_ledgers": len(CLASSES) * n, "fee_receipt_registers": n, "fee_allocation_registers": n, "fee_adjustment_registers": n,
            "fee_statements": n, "transport_route_lists": 21 * n, "transport_trip_rosters": 21 * n, "transport_validity_registers": n,
            "activity_results": n, "meeting_registers": n, "ptm_exports": 4 * n, "ptm_circulars": 4 * n, "orientation_notices": 1,
            "register_dictionary": 1}
    for family, value in docs.items():
        out[f"documents:{family}"] = {"expected": value, "basis": "contract table or the records the family renders", "kind": "constant"}
    out["fixtures:representative"] = {"expected": 8 * 30, "basis": "8 formats x 30 English files (owner, 12 October 2026)", "kind": "constant"}
    out["fixtures:negative"] = {"expected": 15 * 4, "basis": "15 case families x 4", "kind": "constant"}
    return out


def run(pkg, facts):
    check = Check("family_counts", "Every canonical family, document family and fixture set has the count its basis predicts", CMD)
    expected = expected_counts(pkg, facts)
    actual = {f"canonical:{f}": info["records"] for f, info in pkg.schema["families"].items()}
    docs = Counter(x["family"] for x in pkg.all("source_artifacts"))
    actual.update({f"documents:{f}": v for f, v in docs.items()})
    actual["fixtures:representative"] = len(json.loads((pkg.out / "sources/representative/inventory.json").read_text(encoding="utf-8"))["files"])
    actual["fixtures:negative"] = len(json.loads((pkg.out / "fixtures/negative/inventory.json").read_text(encoding="utf-8"))["files"])
    for key in sorted(set(expected) | set(actual)):
        check.actual += 1
        e = expected.get(key, {}).get("expected")
        check.require(e is not None and e == actual.get(key), f"{key}: expected {e}, actual {actual.get(key)}")
    check.expected = len(set(expected) | set(actual))
    kinds = Counter(v["kind"] for v in expected.values())
    check.note("bases: " + ", ".join(f"{k} {v}" for k, v in sorted(kinds.items())))
    facts["expected_counts"] = expected
    facts["actual_counts"] = actual
    return [check]
