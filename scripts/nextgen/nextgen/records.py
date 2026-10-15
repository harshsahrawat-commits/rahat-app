"""Canonical records for the school, calendar, people, staff, governance and timetable families.

Internal generator structures carry working keys; the canonical records carry
stable IDs and references only (plus `generator_key` where it helps a reader
trace a record back to its stream). Every dated record has an effective date
and a separate recorded_at timestamp in Asia/Kolkata.
"""

import datetime as dt
from fractions import Fraction as F

from .calendar import EVENT_TEMPLATES, closure_reasons, session_calendar, stage_range
from .choices import COMBINATIONS
from .curriculum import COURSE_TABLE, INTEGRATED_CTAI, SCHEMES, SENIOR_SUBJECTS, TIME_REQUIREMENTS, XI_WEIGHTS
from .ids import uid
from .names import SURNAMES
from .plan import CLASSES, SESSION_YEARS, STAGE_OF, after_cutoff, session_label
from .rng import stream

ADMISSION_ENTRY_POINTS = [("I", 3), ("VI", 8), ("IX", 11), ("XI", 13)]


# -- calendar -------------------------------------------------------------------------
def calendar_days(year):
    c = session_calendar(year)
    reasons = closure_reasons(year)
    exam = {d: "mid_year" for d in c.mid_year_days}
    exam.update({d: "annual" for d in c.annual_days})
    for n, days in c.preboard_days.items():
        exam.update({d: f"pre_board_{n}" for d in days})
    events = {}
    for e in c.events:
        events.setdefault(e["date"], []).append(uid("school_event", f"{year}:{e['key']}"))
    rows = []
    for d in c.dates:
        occurrence = (d.day - 1) // 7 + 1 if d.weekday() == 5 else None
        rows.append({"id": uid("calendar_day", d.isoformat()), "session": c.label, "date": d.isoformat(),
                     "weekday": d.strftime("%a"), "saturday_occurrence": occurrence,
                     "balvatika_open": d in c.bal_set, "classes_i_xii_open": d in c.main_set,
                     "closure_reasons": reasons.get(d, (["Sunday"] if d.weekday() == 6 else
                                                        (["Second or fourth Saturday"] if d.weekday() == 5 and d not in c.main_set else []))),
                     "exam_window": exam.get(d), "event_ids": events.get(d, []),
                     "term": 1 if d.month >= 4 and d.month <= 9 and d.year == year else 2})
    return rows


def calendar_eligibility(year):
    c = session_calendar(year)
    start, end = c.study_leave
    return [{"id": uid("calendar_eligibility", f"{year}:{name}"), "session": c.label, "class": name,
             "starts_on": start.isoformat(), "ends_on": end.isoformat(), "kind": "board_study_leave",
             "effect": "dates in this window are not eligible school dates for the Class: no attendance record is written",
             "recorded_at": f"{year}-03-25T10:00:00+05:30"} for name in ("X", "XII")]


def calendar_versions(year):
    c = session_calendar(year)
    rows = [{"id": uid("calendar_version", f"{year}:1"), "session": c.label, "version": 1,
             "published_on": f"{year}-03-20", "recorded_at": f"{year}-03-20T11:00:00+05:30",
             "summary": "Session calendar: closures, exam windows, report dates, PTM dates and major events",
             "supersedes_id": None, "change": None}]
    version = 1
    for ptm in c.ptms:
        if ptm["ordinary_date"] != ptm["date"]:
            version += 1
            published = ptm["ordinary_date"] - dt.timedelta(days=28)
            rows.append({"id": uid("calendar_version", f"{year}:{version}"), "session": c.label, "version": version,
                         "published_on": published.isoformat(), "recorded_at": f"{published.isoformat()}T11:00:00+05:30",
                         "summary": f"PTM {ptm['number']} moved from {ptm['ordinary_date'].isoformat()} to {ptm['date'].isoformat()}",
                         "supersedes_id": uid("calendar_version", f"{year}:{version - 1}"),
                         "change": {"kind": "ptm_moved", "ptm_number": ptm["number"],
                                    "from": ptm["ordinary_date"].isoformat(), "to": ptm["date"].isoformat(),
                                    "reason": f"the ordinary Saturday falls on {ptm['moved_because']}",
                                    "rule": "nearest preceding available non-holiday 2nd/4th Saturday (brief s4)"}})
    return rows


def school_events(year):
    c = session_calendar(year)
    rows = []
    for e in c.events:
        rows.append({"id": uid("school_event", f"{year}:{e['key']}"), "session": c.label, "key": e["key"],
                     "title": e["title"], "kind": e["kind"], "house_competition": e["house_competition"],
                     "whole_day": e["whole_day"], "date": e["date"].isoformat(),
                     "classes": stage_range(e["stages"]), "status": "cancelled" if e["cancelled"] else "held",
                     "cancellation_reason": e["cancel_reason"],
                     "recorded_at": f"{e['date'].isoformat()}T16:00:00+05:30"})
    return rows


def assessment_windows(year):
    c = session_calendar(year)
    rows = []

    def add(kind, classes, days, periods="full_day", **extra):
        days = [d for d in days if not after_cutoff(d)]  # a window after the cutoff is not generated
        if not days:
            return
        rows.append({"id": uid("assessment_window", f"{year}:{kind}"), "session": c.label, "kind": kind,
                     "classes": classes, "dates": [d.isoformat() for d in days], "periods": periods, **extra})
    for (band, number), days in sorted(c.pt_days.items()):
        classes = {"III-VIII": CLASSES[5:11], "IX-X": ["IX", "X"], "XI-XII-maths": ["XI", "XII"]}[band]
        add(f"periodic_test:{band}:{number}", classes, days, periods=[1, 2])
    add("mid_year", CLASSES[5:], c.mid_year_days)
    add("annual", [x for x in CLASSES[5:] if x not in ("X", "XII")], c.annual_days)
    add("pre_board:1", ["X", "XII"], c.preboard_days[1])
    add("pre_board:2", ["X", "XII"], c.preboard_days[2])
    add("board_practical", ["XII"], c.board_practical_days)
    add("retest_and_compartment", ["V", "VIII", "IX", "XI"], c.retest_days)
    b = c.board
    add("board_theory:X", ["X"], b["x_theory_days"], board="simulated", note="fictional dates within the brief's February-March window")
    add("board_theory:XII", ["XII"], b["xii_theory_days"], board="simulated", note="fictional dates within the brief's February-March window")
    add("board_second:X", ["X"], b["x_second_days"], board="simulated")
    add("board_supplementary:XII", ["XII"], [b["xii_supplementary_day"]], board="simulated")
    add("report_issue", CLASSES, [c.report_dates["mid_year"], c.report_dates["annual"]])
    return rows


# -- people -----------------------------------------------------------------------------
def admissions(world):
    return world.population.admission_rows


def assign_admissions(pop):
    """One admission per pupil: opening pupils keep their pre-2021 entry (dated), later ones enter Balvatika-I.

    Run while the population is built (world.py), because every later family
    quotes a pupil's admission number.
    """
    entries = []
    for key in sorted(pop.pupils):
        pupil = pop.pupils[key]
        rng = stream(f"admission:{key}")
        if pupil["entry_year"] == 2021:
            k = pupil["entry_class_index"]
            entry_index = 0
            if rng.chance(0.15):
                options = [i for _, i in ADMISSION_ENTRY_POINTS if i <= k]
                if options:
                    entry_index = rng.choice(options)
            year = 2021 - (k - entry_index)
        else:
            entry_index, year = 0, pupil["entry_year"]
        # Admissions close before the session opens on 1 April, so an opening pupil's admission is never inside the record period.
        if entry_index == 0:
            date = dt.date(year, 1, 15) + dt.timedelta(days=rng.below(75))
        else:
            date = dt.date(year, 3, 20) + dt.timedelta(days=rng.below(11))
        entries.append((date, key, entry_index, year))
    rows, counters = [], {}
    for date, key, entry_index, year in sorted(entries):
        counters[year] = counters.get(year, 0) + 1
        number = f"A{str(year)[2:]}-{counters[year]:04d}"
        pop.pupils[key]["admission_no"] = number
        rows.append({"id": uid("admission", key), "pupil_id": pop.pupils[key]["id"], "admission_no": number,
                     "admitted_on": date.isoformat(), "class_on_entry": CLASSES[entry_index],
                     "session_of_entry": session_label(year if date.month >= 4 else year),
                     "route": "entry_level" if entry_index == 0 else "higher_class_before_2021",
                     "recorded_at": f"{date.isoformat()}T12:00:00+05:30", "recorded_by_role": "admissions_officer",
                     "opening_pupil": pop.pupils[key]["entry_year"] == 2021})
    return sorted(rows, key=lambda r: r["admission_no"])


def pupils(world):
    pop = world.population
    rows = []
    for key in sorted(pop.pupils, key=lambda k: pop.pupils[k]["admission_no"]):
        p = pop.pupils[key]
        full = " ".join(x for x in (p["given_name"], p["middle_name"], p["family_name"]) if x)
        rows.append({"id": p["id"], "generator_key": key, "admission_no": p["admission_no"],
                     "given_name": p["given_name"], "middle_name": p["middle_name"], "family_name": p["family_name"],
                     "full_name": full, "gender": p["gender"], "date_of_birth": p["date_of_birth"],
                     "home_language": p["home_language"], "nationality": p["nationality"],
                     "family_id": pop.families[p["family_key"]]["id"],
                     "twin_of_pupil_id": pop.pupils[p["twin_of"]]["id"] if p["twin_of"] else None,
                     "aliases": p["aliases"], "identity_history": p.get("identity_history", []),
                     "first_session": session_label(max(p["entry_year"], 2021)),
                     "first_class": CLASSES[p["entry_class_index"]] if p["entry_year"] > 2021 else CLASSES[p["entry_class_index"]]})
    return rows


def families(world):
    pop = world.population
    rows = []
    for key in sorted(pop.families):
        f = pop.families[key]
        rows.append({"id": f["id"], "generator_key": key, "structure": f["structure"],
                     "home_language": f["home_language"], "different_surnames": f["different_surnames"],
                     "address": {k: v for k, v in f["address"].items()}, "address_history": f["address_history"],
                     "child_pupil_ids": [pop.pupils[c]["id"] for c in f["children"]],
                     "guardian_ids": [pop.guardians[g]["id"] for g in f["guardian_keys"]],
                     "formed_in_session": session_label(f["formed_in"])})
    return rows


def guardians(world):
    pop = world.population
    rows = []
    for key in sorted(pop.guardians):
        g = pop.guardians[key]
        rows.append({"id": g["id"], "generator_key": key, "family_id": pop.families[g["family_key"]]["id"],
                     "given_name": g["given_name"], "family_name": g["family_name"], "full_name": g["full_name"],
                     "gender": g["gender"], "date_of_birth": g["date_of_birth"], "phone": g["phone"], "email": g["email"],
                     "occupation": g["occupation"], "is_nextgen_staff": g["is_nextgen_staff"],
                     "contact_history": g.get("contact_history", [])})
    return rows


def guardian_links(world):
    pop = world.population
    return [{"id": link["id"], "pupil_id": pop.pupils[link["pupil_key"]]["id"],
             "guardian_id": pop.guardians[link["guardian_key"]]["id"], "relationship": link["relationship"],
             "primary_contact": link["primary_contact"], "lives_with_pupil": link["lives_with_pupil"],
             "authorised_pickup": link["authorised_pickup"], "fee_payer": link["fee_payer"],
             "effective_from": link["effective_from"], "effective_to": link["effective_to"]}
            for link in sorted(pop.links, key=lambda l: l["id"])]


def contact_changes(world):
    pop = world.population
    return [{**{k: v for k, v in c.items() if k not in ("guardian_key", "family_key")},
             "guardian_id": pop.guardians[c["guardian_key"]]["id"], "family_id": pop.families[c["family_key"]]["id"]}
            for c in sorted(pop.contact_changes, key=lambda c: (c["effective_date"], c["id"]))]


def identity_corrections(world):
    pop = world.population
    return [{**{k: v for k, v in c.items() if k != "pupil_key"}, "pupil_id": pop.pupils[c["pupil_key"]]["id"]}
            for c in sorted(pop.identity_corrections, key=lambda c: (c["effective_date"], c["id"]))]


def enrolments(world):
    g = world.groups
    pop = world.population
    rows = []
    for (key, year), e in sorted(g.enrolments.items(), key=lambda kv: (kv[0][1], CLASSES.index(kv[1]["class"]), kv[1]["section"], kv[1]["roll_no"])):
        rows.append({k: v for k, v in e.items() if k != "pupil_key"} | {"pupil_id": pop.pupils[key]["id"]})
    return rows


def subject_choices(world):
    c = world.choices
    pop = world.population
    rows = []
    for key in sorted(pop.pupils):
        pid = pop.pupils[key]["id"]
        if key in c.language:
            first_ix = next(y for y in SESSION_YEARS if pop.class_index(key, y) == CLASSES.index("IX")) if any(
                pop.class_index(key, y) == CLASSES.index("IX") for y in SESSION_YEARS) else None
            rows.append({"id": uid("subject_choice", f"{key}:language"), "pupil_id": pid, "choice": "ix_x_language",
                         "value": {"HIN": "Hindi", "SAN": "Sanskrit"}[c.language[key]],
                         "chosen_in_session": session_label(first_ix) if first_ix else "before 2021-22"})
            rows.append({"id": uid("subject_choice", f"{key}:it402"), "pupil_id": pid, "choice": "it402",
                         "value": "opted" if c.it402[key] else "not_opted",
                         "chosen_in_session": session_label(first_ix) if first_ix else "before 2021-22"})
        if key in c.maths_level:
            year = next((y for y in SESSION_YEARS if pop.class_index(key, y) == CLASSES.index("X")), None)
            rows.append({"id": uid("subject_choice", f"{key}:maths-level"), "pupil_id": pid, "choice": "x_mathematics_board_paper",
                         "value": c.maths_level[key], "chosen_in_session": session_label(year) if year else None,
                         "basis_source_id": "cbse-acad-03-2019"})
        if key in c.combination:
            year = next((y for y in SESSION_YEARS if pop.class_index(key, y) == CLASSES.index("XI")), None)
            rows.append({"id": uid("subject_choice", f"{key}:combination"), "pupil_id": pid, "choice": "xi_xii_combination",
                         "value": c.combination[key], "subjects": COMBINATIONS[c.combination[key]]["subjects"],
                         "stream": COMBINATIONS[c.combination[key]]["stream"], "sixth_subject": c.sixth.get(key),
                         "chosen_in_session": session_label(year) if year else "before 2021-22"})
    return rows


def aptitude_records(world):
    pop = world.population
    return [{**{k: v for k, v in r.items() if k != "pupil_key"}, "pupil_id": pop.pupils[r["pupil_key"]]["id"],
             "session": session_label(r["session_year"])} for r in world.choices.aptitude_records]


# -- staff and governance ------------------------------------------------------------------
def posts(world):
    return [{k: v for k, v in p.items()} for p in world.staff["posts"]]


def staff_members(world):
    rows = []
    for person in sorted(world.staff["persons"], key=lambda p: p["employee_no"]):
        rows.append({k: v for k, v in person.items() if k not in ("kind",)} | {"left_on": person.get("left_on")})
    return rows


def appointments(world):
    return sorted(world.staff["appointments"], key=lambda a: a["letter_no"])


GOVERNANCE = {
    "society": {"name": "NextGen Education Society (fictional)", "registration_no": "FICTIONAL-SOC-2003-0000",
                "registered_on": "2003-06-12", "kind": "registered society, non-proprietary, non-minority"},
    "office_bearers": [("president", "male"), ("secretary", "female"), ("treasurer", "male")],
    "smc_seats": [("chair (Manager)", "society_nominee"), ("member-secretary (Principal)", "principal"),
                  ("parent member", "parent"), ("parent member", "parent"), ("teacher member", "teacher"),
                  ("teacher member", "teacher"), ("educationist", "external"), ("educationist", "external"),
                  ("society nominee", "society_nominee"), ("society nominee", "society_nominee"),
                  ("community member", "external"), ("community member", "external"), ("medical professional", "external"),
                  ("chartered accountant", "external")],
}


def governance(world):
    """The fictional society, its office-bearers, the Manager and the 15-member SMC with dated terms."""
    rng = stream("governance")
    rows_bodies = [{"id": uid("governance_body", "society"), "kind": "society", **GOVERNANCE["society"]},
                   {"id": uid("governance_body", "smc"), "kind": "school_management_committee",
                    "name": "School Management Committee, NextGen Public School", "members": 15}]
    members = []
    terms = [("2021-04-01", "2024-03-31"), ("2024-04-01", "2027-03-31")]

    def outsider(role_key):
        gender = rng.choice(["male", "female"])
        language = rng.choice(["Hindi", "Punjabi", "Bengali", "Marathi"])
        from .names import adult_pool
        first = rng.choice(adult_pool(gender, language))
        return {"id": uid("person", f"governance:{role_key}"), "full_name": f"{first} {rng.choice(SURNAMES[language])}",
                "gender": gender}
    for role, gender in GOVERNANCE["office_bearers"]:
        person = outsider(f"society:{role}")
        members.append({"id": uid("governance_member", f"society:{role}"), "body_id": rows_bodies[0]["id"],
                        "role": role, "person_id": person["id"], "full_name": person["full_name"],
                        "starts_on": "2021-04-01", "ends_on": None, "source": "society register (fictional)"})
    manager = outsider("manager")
    members.append({"id": uid("governance_member", "manager"), "body_id": rows_bodies[0]["id"], "role": "manager",
                    "person_id": manager["id"], "full_name": manager["full_name"], "starts_on": "2021-04-01",
                    "ends_on": None, "source": "society resolution (fictional)"})
    principal = next(p for p in world.staff["posts"] if p["pool"] == "principal")
    principal_person = world.staff["holders"][principal["post_key"]][0]
    teachers = [p for p in world.staff["posts"] if p["category"] == "teacher"]
    parents = sorted(world.population.guardians)
    for term_index, (start, end) in enumerate(terms):
        trng = stream(f"governance:smc:{term_index}")
        picked_teachers = trng.sample(teachers, 2)
        picked_parents = trng.sample(parents, 2)
        for seat, (title, kind) in enumerate(GOVERNANCE["smc_seats"] + [("alumnus", "external")]):
            if kind == "principal":
                pid, name = principal_person["id"], principal_person["full_name"]
            elif title.startswith("chair"):
                pid, name = manager["id"], manager["full_name"]
            elif kind == "teacher":
                holder = world.staff["holders"][picked_teachers[seat - 4]["post_key"]][0]
                pid, name = holder["id"], holder["full_name"]
            elif kind == "parent":
                guardian = world.population.guardians[picked_parents[seat - 2]]
                pid, name = guardian["id"], guardian["full_name"]
            else:
                person = outsider(f"smc:{term_index}:{seat}")
                pid, name = person["id"], person["full_name"]
            members.append({"id": uid("governance_member", f"smc:{term_index}:{seat}"), "body_id": rows_bodies[1]["id"],
                            "role": title, "member_kind": kind, "person_id": pid, "full_name": name,
                            "starts_on": start, "ends_on": end, "source": "SMC constitution order (fictional)"})
    return rows_bodies, members


def external_services(world):
    rows = []
    for year in SESSION_YEARS:
        c = session_calendar(year)
        visits = [d for d in c.main_weekdays if d.weekday() == 2][::2]
        rows.append({"id": uid("external_service", f"{year}:medical"), "session": c.label,
                     "service": "Visiting medical practitioner (fictional clinic)", "kind": "medical",
                     "visit_dates": [d.isoformat() for d in visits],
                     "scope": "annual health check-ups by Class and on-call advice to the school nurses",
                     "not_a_staff_post": True})
    return rows


# -- curriculum and timetable -------------------------------------------------------------
def courses():
    rows = []
    for key, (title, code, reason, kind, quals, room) in COURSE_TABLE.items():
        rows.append({"id": uid("course", key), "key": key, "title": title, "external_code": code,
                     "external_code_reason": reason, "kind": kind, "qualifications": quals, "room": room})
    return rows


def assessment_schemes():
    rows = []
    for key, scheme in SCHEMES.items():
        record = {"id": uid("assessment_scheme", key), "key": key}
        for field, value in scheme.items():
            if field == "sources":
                record["sources"] = [{"source_id": s, "locator": loc} for s, loc in value]
            else:
                record[field] = value
        rows.append(record)
    for course, spec in SENIOR_SUBJECTS.items():
        for class_name in ("XI", "XII"):
            key = f"senior-{course}-{class_name}"
            components = spec[class_name]
            assert sum(m for _, m in components) == spec["internal"], (key, components)
            rows.append({"id": uid("assessment_scheme", key), "key": key, "course": course, "class": class_name,
                         "theory_max": spec["theory"], "internal_max": spec["internal"], "internal_kind": spec["kind"],
                         "components": components, "external_examiner_appointed_by_cbse": spec["external_examiner"] and class_name == "XII",
                         "xi_weights": XI_WEIGHTS[spec["theory"]] if class_name == "XI" else None,
                         "calculation_version": f"cbse-senior-2026-{course.lower()}-{class_name.lower()}-v1",
                         "sources": [{"source_id": spec["source"][0], "locator": spec["source"][1]},
                                     {"source_id": "delhi-assessment-2022", "locator": "pp.5, 8-11 (XI weights)"}],
                         "notes": spec.get("xi_basis") or spec.get("xii_option")})
    return rows


def time_requirements():
    """The time requirements; one counted partly inside other subjects states which periods a week are tagged to it."""
    rows = []
    for r in TIME_REQUIREMENTS:
        row = {"id": uid("time_requirement", r["key"]), **r}
        if "integrated:CTAI" in r.get("courses", []):
            row["integrated_periods_a_week"] = {host: str(F(share).limit_denominator(10)) for host, share in sorted(INTEGRATED_CTAI.items())}
        rows.append(row)
    return rows
