"""Check 2: independent enumeration of the records that must exist, and an expected count for every family.

Expected keys are built from the plan, the independent calendar and the
canonical inputs only, then compared with the records actually written, so a
missing record and a duplicated one both fail:

- pupil attendance: every enrolment x its stage's open days, less X/XII Board study leave;
- staff attendance: every post's holder on 1 April x the I-XII days (early-years assistants: Balvatika days);
- assessment outcomes: every member of an event's group (a re-test only for pupils absent with approval from
  the test, an April paper only for its re-examination pupil);
- reports, PTM invitations, monthly feedback, competency observations and term grades per enrolment;
- tuition and transport charges per enrolment month and assignment month (never June);
- trips per route version and open day, boarding per trip and assigned rider;
- club participation per club session and eligible member, event participation per event and eligible pupil.

expected_counts() then gives every canonical family, document family and
fixture set an expected count with its basis (contract or plan constant,
enumeration, one-to-one or sum over another family, or reconciliation).
"""

import datetime as dt
from collections import Counter, defaultdict

from .base import BALVATIKA, CLASSES, PLAN, SESSIONS, Check, class_days, open_days, start_year

CMD = ".venv/bin/python validate_package.py --only coverage"
CATALOGUE = {**{c: "foundational" for c in ("Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II")},
             **{c: "preparatory" for c in ("III", "IV", "V")}, **{c: "middle" for c in ("VI", "VII", "VIII")},
             "IX": "secondary_legacy", "X": "secondary_legacy", "XI": "senior", "XII": "senior"}
SPECIAL = {"periodic_test_retest", "retest", "compartment"}


def catalogue_of(class_name, session):
    """Stage catalogue (assessment specification): the new IX scheme applies to the 2026-27 IX cohort only (its real year)."""
    return "secondary_new_ix" if class_name == "IX" and session == "2026-27" else CATALOGUE[class_name]


def months_of(days):
    return sorted({d[:7] for d in days})


class Coverage:
    def __init__(self, pkg):
        self.pkg = pkg
        self.enrolments = pkg.all("enrolments")
        self.by_session = defaultdict(list)
        for e in self.enrolments:
            self.by_session[e["session"]].append(e)
        self.leave = defaultdict(list)
        for w in pkg.all("calendar_eligibility"):
            if w["kind"] == "board_study_leave":
                self.leave[(w["session"], w["class"])].append((w["starts_on"], w["ends_on"]))
        self.counts = {}

    def days(self, session, class_name):
        return class_days(session, class_name, self.leave.get((session, class_name)))

    def compare(self, check, expected, actual_iter, describe):
        """expected: set of keys; actual_iter yields keys. Fails on missing, extra and duplicate keys."""
        seen = set()
        check.expected += len(expected)
        for key in actual_iter:
            check.actual += 1
            if key in seen:
                check.fail(f"duplicate {describe(key)}")
            elif key not in expected:
                check.fail(f"unexpected {describe(key)}")
            seen.add(key)
        for key in sorted(expected - seen)[:10]:
            check.fail(f"missing {describe(key)}")
        missing = len(expected - seen)
        if missing > 10:
            check.failures += missing - 10

    # -- calendar ------------------------------------------------------------------------------------------
    def calendar(self):
        check = Check("calendar_open_days", "Every date's Balvatika and I-XII open flags equal the plan's calendar (validate_brief.py rule)", CMD)
        for d in self.pkg.stream("calendar_days"):
            year = start_year(d["session"])
            check.actual += 1
            ok_b = (d["date"] in set(open_days(year, True))) == d["balvatika_open"]
            ok_m = (d["date"] in set(open_days(year, False))) == d["classes_i_xii_open"]
            check.require(ok_b and ok_m, f"{d['date']}: flags {d['balvatika_open']}/{d['classes_i_xii_open']} differ from the plan")
        start, end = dt.date(start_year(SESSIONS[0]), 4, 1), dt.date(start_year(SESSIONS[-1]) + 1, 3, 31)
        check.expected = (end - start).days + 1
        return check

    # -- attendance --------------------------------------------------------------------------------------
    def attendance(self):
        check = Check("pupil_attendance_keys", "One attendance record per enrolled pupil and eligible date (stage open days less Board study "
                      "leave); none on closed or ineligible dates", CMD)
        for session in SESSIONS:
            expected = {(e["pupil_id"], d) for e in self.by_session[session] for d in self.days(session, e["class"])}
            self.compare(check, expected, ((r["pupil_id"], r["date"]) for r in self.pkg.stream("pupil_attendance", session)),
                         lambda k: f"attendance {k[0][:8]} {k[1]}")
        self.counts["pupil_attendance"] = check.expected
        return check

    def staff_attendance(self):
        check = Check("staff_attendance_keys", "One record per post holder (on 1 April) and contracted date: I-XII open days, Balvatika "
                      "days for early-years assistants", CMD)
        posts = self.pkg.by_id("posts")
        appointments = self.pkg.all("appointments")
        for session in SESSIONS:
            year = start_year(session)
            day = f"{year}-04-01"
            expected = set()
            for a in appointments:
                if a["starts_on"] <= day and (a["ends_on"] is None or a["ends_on"] >= day):
                    pool = posts[a["post_id"]]["pool"]
                    for d in open_days(year, pool == "early_years_assistant"):
                        expected.add((a["person_id"], d))
            self.compare(check, expected, ((r["person_id"], r["date"]) for r in self.pkg.stream("staff_attendance", session)),
                         lambda k: f"staff day {k[0][:8]} {k[1]}")
        self.counts["staff_attendance"] = check.expected
        return check

    # -- assessment ----------------------------------------------------------------------------------------
    def outcomes(self):
        check = Check("assessment_outcome_keys", "Every eligible pupil has an outcome for every event of their group: all members for a "
                      "regular event, the approved absentees for a re-test, the named pupil for an April paper", CMD)
        versions = Check("outcome_versions", "Each pupil-event chain starts at version 1 and every later version names the one it supersedes", CMD)
        groups = self.pkg.by_id("teaching_groups")
        events = self.pkg.all("assessment_events")
        reexam = defaultdict(set)
        for r in self.pkg.all("reexaminations"):
            reexam[r["event_id"]].add(r["pupil_id"])
        for session in SESSIONS:
            session_events = [e for e in events if e["session"] == session]
            chains = defaultdict(list)
            for o in self.pkg.stream("assessment_outcomes", session):
                chains[(o["event_id"], o["pupil_id"])].append(o)
            first = {k: min(v, key=lambda o: o["version"]) for k, v in chains.items()}
            pt_state = {}
            for e in session_events:
                if e["purpose"] == "periodic_test":
                    for p in groups[e["group_id"]]["member_pupil_ids"]:
                        record = first.get((e["id"], p))
                        if record:
                            pt_state[(e["group_id"], e["number"], p)] = record["state"]
            expected = set()
            for e in session_events:
                members = groups[e["group_id"]]["member_pupil_ids"]
                if e["purpose"] == "periodic_test_retest":
                    expected.update((e["id"], p) for p in members if pt_state.get((e["group_id"], e["number"], p)) == "absent_approved")
                elif e["purpose"] in ("retest", "compartment"):
                    expected.update((e["id"], p) for p in reexam[e["id"]])
                else:
                    expected.update((e["id"], p) for p in members)
            self.compare(check, expected, iter(chains), lambda k: f"outcome event {k[0][:8]} pupil {k[1][:8]}")
            for key, chain in chains.items():
                chain.sort(key=lambda o: o["version"])
                versions.actual += 1
                ok = chain[0]["version"] == 1 and chain[0]["supersedes_id"] is None
                for a, b in zip(chain, chain[1:]):
                    ok = ok and b["version"] == a["version"] + 1 and b["supersedes_id"] == a["id"]
                versions.require(ok, f"outcome chain {key[0][:8]}/{key[1][:8]} versions {[o['version'] for o in chain]}")
        versions.expected = versions.actual
        self.counts["assessment_outcome_keys"] = check.expected
        return [check, versions]

    # -- reports, meetings, feedback -------------------------------------------------------------------------
    def reports(self):
        check = Check("report_keys", "Two formal reports (mid-year, annual) per enrolment, and a version 2 for each of the 30 corrections", CMD)
        expected = {(e["id"], period, 1) for e in self.enrolments for period in ("mid_year", "annual")}
        corrections = self.pkg.all("report_corrections")
        reports = self.pkg.by_id("reports")
        for c in corrections:
            v1 = reports[c["report_v1_id"]]
            expected.add((v1["enrolment_id"], v1["period"], 2))
        self.compare(check, expected, ((r["enrolment_id"], r["period"], r["version"]) for r in self.pkg.stream("reports")),
                     lambda k: f"report {k}")
        self.counts["reports"] = check.expected
        return check

    def invitations(self):
        check = Check("ptm_invitation_keys", "Every enrolled pupil's family is invited to each of the session's four PTMs", CMD)
        ptms = defaultdict(list)
        for p in self.pkg.all("ptms"):
            ptms[p["session"]].append(p["id"])
        expected = {(p, e["pupil_id"]) for s in SESSIONS for e in self.by_session[s] for p in ptms[s]}
        self.compare(check, expected, ((i["ptm_id"], i["pupil_id"]) for i in self.pkg.stream("ptm_invitations")), lambda k: f"invitation {k}")
        self.counts["ptm_invitations"] = check.expected
        return check

    def feedback(self):
        check = Check("feedback_keys", "One monthly feedback note per enrolled pupil for each month with eligible days for the Class", CMD)
        expected = {(e["pupil_id"], m) for e in self.enrolments for m in months_of(self.days(e["session"], e["class"]))}
        self.compare(check, expected, ((f["pupil_id"], f["month"]) for f in self.pkg.stream("feedback")), lambda k: f"feedback {k}")
        self.counts["feedback"] = check.expected
        return check

    def competency(self):
        check = Check("competency_observation_keys", "At least one observation (or a dated not-observed reason) per pupil, stage learning "
                      "area and month with eligible days", CMD)
        grades = Check("term_grade_keys", "One term grade per pupil, stage learning area and term", CMD)
        areas = defaultdict(set)
        for i in self.pkg.all("competency_indicators"):
            areas[i["catalogue"]].add(i["area"])
        expected = set()
        expected_grades = set()
        for e in self.enrolments:
            cat = catalogue_of(e["class"], e["session"])
            for m in months_of(self.days(e["session"], e["class"])):
                expected.update((e["pupil_id"], e["session"], a, m) for a in areas[cat])
            expected_grades.update((e["pupil_id"], e["session"], a, t) for a in areas[cat] for t in (1, 2))
        seen = Counter()
        for o in self.pkg.stream("competency_observations"):
            seen[(o["pupil_id"], o["session"], o["area"], o["month"])] += 1
        check.expected = len(expected)
        check.actual = len(seen)
        for key in sorted(set(seen) - expected)[:10]:
            check.fail(f"observation outside the catalogue or calendar {key}")
        check.failures += max(0, len(set(seen) - expected) - 10)
        missing = sorted(expected - set(seen))
        for key in missing[:10]:
            check.fail(f"no observation for {key}")
        check.failures += max(0, len(missing) - 10)
        check.note(f"{sum(seen.values()):,} observations cover {len(seen):,} pupil-area-month keys")
        self.compare(grades, expected_grades, ((g["pupil_id"], g["session"], g["area"], g["term"]) for g in self.pkg.stream("term_grades")),
                     lambda k: f"term grade {k}")
        self.counts["competency_keys"] = check.expected
        self.counts["term_grades"] = grades.expected
        self.counts["competency_observations"] = sum(seen.values())
        return [check, grades]

    # -- fees ------------------------------------------------------------------------------------------------
    def billing(self):
        check = Check("fee_charge_keys", "Twelve tuition lines per enrolment; a transport line for every month an assignment covers, "
                      "never June; supplementary lines only for late stop changes", CMD)
        expected = set()
        for e in self.enrolments:
            y = start_year(e["session"])
            for m in range(12):
                month = f"{y + (m + 3) // 12}-{(m + 3) % 12 + 1:02d}"
                expected.add((e["pupil_id"], "tuition", month))
        for a in self.pkg.all("transport_assignments"):
            day = dt.date.fromisoformat(a["effective_from"])
            end = dt.date.fromisoformat(a["effective_to"])
            while day <= end:
                if day.month != 6:
                    expected.add((a["pupil_id"], "transport", f"{day.year}-{day.month:02d}"))
                day += dt.timedelta(days=1)
        supplements = 0
        actual = []
        for c in self.pkg.stream("fee_charges"):
            if c["head"] == "transport_supplement":
                supplements += 1
                continue
            actual.append((c["pupil_id"], c["head"], c["period"]))
        # A pupil with two assignments in one month (a stop change) gets one pro-rated line per assignment, and only then.
        counts = Counter(actual)
        changed = {(s["pupil_id"], s["effective_date"][:7]) for s in self.pkg.all("stop_changes")}
        doubles = 0
        for (pupil, head, month), n in counts.items():
            if n > 1:
                doubles += n - 1
                check.require(head == "transport" and n == 2 and (pupil, month) in changed,
                              f"{n} {head} lines for pupil {pupil[:8]} in {month} without a stop change that month")
        self.compare(check, expected, iter(sorted(set(actual))), lambda k: f"charge {k}")
        check.note(f"{doubles} months carry two pro-rated transport lines (stop changes billed before the 1st); "
                   f"{supplements} supplementary lines for changes known after the 1st")
        self.counts["fee_charges"] = len(expected) + doubles + supplements
        return check

    # -- transport --------------------------------------------------------------------------------------------
    def trips(self):
        trip_check = Check("trip_keys", "An AM and a PM trip for every route version and open day of the stage it serves", CMD)
        board_check = Check("boarding_keys", "One boarding/handover record per trip and every rider assigned to that route and direction "
                            "on that date", CMD)
        versions = defaultdict(list)
        for v in self.pkg.all("route_versions"):
            versions[v["session"]].append(v)
        assignments = defaultdict(list)
        for a in self.pkg.all("transport_assignments"):
            assignments[(a["session"], a["route_code"])].append(a)
        for session in SESSIONS:
            year = start_year(session)
            expected = set()
            for v in versions[session]:
                days = open_days(year, v["route_code"].startswith("B"))
                for d in days:
                    if v["valid_from"] <= d <= v["valid_to"]:
                        expected.update({(v["route_code"], d, "am"), (v["route_code"], d, "pm")})
            trips = {}
            for t in self.pkg.stream("trips", session):
                trips[t["id"]] = t
            self.compare(trip_check, expected, ((t["route_code"], t["date"], t["direction"]) for t in trips.values()),
                         lambda k: f"trip {k}")
            expected_board = set()
            for t in trips.values():
                for a in assignments[(session, t["route_code"])]:
                    if a["effective_from"] <= t["date"] <= a["effective_to"] and a[t["direction"]]:
                        expected_board.add((t["id"], a["pupil_id"]))
            self.compare(board_check, expected_board, ((b["trip_id"], b["pupil_id"]) for b in self.pkg.stream("boarding", session)),
                         lambda k: f"boarding trip {k[0][:8]} pupil {k[1][:8]}")
        self.counts["trips"] = trip_check.expected
        self.counts["boarding"] = board_check.expected
        return [trip_check, board_check]

    # -- activities ------------------------------------------------------------------------------------------
    def participation(self):
        clubs = Check("club_participation_keys", "Every member of a club group has a state for each of its Saturday club sessions on which "
                      "their Class is in school", CMD)
        events = Check("event_participation_keys", "Every enrolled pupil of an event's Classes has a state for the event when it falls on "
                       "their Class's school day", CMD)
        groups = self.pkg.by_id("teaching_groups")
        enrolment_class = {(e["pupil_id"], e["session"]): e["class"] for e in self.enrolments}
        expected = set()
        sessions_of_club = self.pkg.all("club_sessions")
        day_sets = {}

        def eligible(session, class_name):
            if (session, class_name) not in day_sets:
                day_sets[(session, class_name)] = set(self.days(session, class_name))
            return day_sets[(session, class_name)]
        for s in sessions_of_club:
            group = groups[s["group_id"]]
            for p in group["member_pupil_ids"]:
                if s["date"] in eligible(s["session"], enrolment_class[(p, s["session"])]):
                    expected.add((s["id"], p))
        self.compare(clubs, expected, ((r["club_session_id"], r["pupil_id"]) for r in self.pkg.stream("club_participation")),
                     lambda k: f"club participation {k}")
        expected = set()
        for ev in self.pkg.all("school_events"):
            for e in self.by_session[ev["session"]]:
                if e["class"] in ev["classes"] and ev["date"] in eligible(ev["session"], e["class"]):
                    expected.add((ev["id"], e["pupil_id"]))
        self.compare(events, expected, ((r["event_id"], r["pupil_id"]) for r in self.pkg.stream("event_participation")),
                     lambda k: f"event participation {k}")
        self.counts["club_participation"] = clubs.expected
        self.counts["event_participation"] = events.expected
        return [clubs, events]

    def run(self):
        checks = [self.calendar(), self.attendance(), self.staff_attendance()]
        checks += self.outcomes()
        checks += [self.reports(), self.invitations(), self.feedback()]
        checks += self.competency()
        checks += [self.billing()]
        checks += self.trips()
        checks += self.participation()
        return checks


def run(pkg, facts):
    coverage = Coverage(pkg)
    checks = coverage.run()
    facts["coverage_counts"] = coverage.counts
    return checks
