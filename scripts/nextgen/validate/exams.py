"""Exam timetables, sittings against the register, and Board grades.

Three checks that read only the package and the plan:

- exam_timetable: no pupil sits two school papers, tests or practical exams on one date; a Board paper (session,
  Class, subject, attempt) has one date for every candidate, and no candidate has two Board papers on a date; a XII
  pupil's Board practical and project assessments fall on different dates; every school assessment event, whether a
  sitting or recorded evidence, is dated on an open school day of Classes I-XII (April papers after the record period
  against the last session's closures).
- sittings_follow_register: a sitting's state agrees with the pupil's attendance record for that date: a pupil absent
  that day did not sit (the same absence state), a pupil present did (present, or a mark sheet missing at entry).
  Recorded evidence (internal components, projects, R3 school assessment) is recorded whatever the day's attendance.
- board_grades: every subject on every simulated Board statement carries the positional grade its total earns against
  the cut points in expected/board_reference_distribution.jsonl (E when the subject is failed), amended versions
  included.
"""

import datetime as dt
import json
from collections import defaultdict

from .base import PLAN, SESSIONS, Check, closures, open_days, start_year

CMD = ".venv/bin/python validate_package.py --only exams"
SITTINGS = {"periodic_test", "periodic_test_retest", "mid_year", "annual", "mid_year_theory", "annual_theory",
            "mid_year_practical", "annual_practical", "pre_board", "retest", "compartment", "written_check"}
GRADES = ["A1", "A2", "B1", "B2", "C1", "C2", "D1", "D2"]
LAST = start_year(SESSIONS[-1])


def school_open(date):
    """Whether an ISO date is an open I-XII school day; after the last session, its closures stand in."""
    d = dt.date.fromisoformat(date)
    year = d.year if d.month >= 4 else d.year - 1
    if year <= LAST:
        return date in open_days(year, False)
    calendar = PLAN["calendar"]
    if d.weekday() not in calendar["other_weekdays"] or d in closures(LAST):
        return False
    return not (d.weekday() == 5 and (d.day - 1) // 7 + 1 in calendar["closed_saturday_occurrences"])


def run(pkg, facts):
    return [timetable(pkg), register(pkg), board_grades(pkg)]


def timetable(pkg):
    check = Check("exam_timetable", "No pupil has two sittings on a date; one date per Board paper; school assessment dated on open days", CMD)
    events = pkg.by_id("assessment_events")
    for e in events.values():
        check.actual += 1
        check.require(e["date"] is not None and school_open(e["date"]), f"{e['class']} {e['course']} {e['purpose']} dated {e['date']}, not an open school day")
    sittings = defaultdict(set)
    for o in pkg.stream("assessment_outcomes"):
        e = events[o["event_id"]]
        if e["purpose"] in SITTINGS:
            sittings[(o["pupil_id"], e["date"])].add((e["course"], e["purpose"]))
    for (pupil, date), papers in sittings.items():
        check.actual += 1
        check.require(len(papers) == 1, f"pupil {pupil[:8]} sits {sorted(papers)} on {date}")
    # Board papers: one date each, and none shared by a candidate
    candidates = pkg.by_id("board_candidates")
    entries = pkg.by_id("board_entries")
    paper_dates, candidate_days = defaultdict(set), defaultdict(set)
    for a in pkg.all("board_attempts"):
        entry = entries[a["entry_id"]]
        candidate = candidates[a["candidate_id"]]
        paper_dates[(candidate["session"], candidate["class"], entry["subject_code"], a["attempt"])].add(a["date"])
        candidate_days[(a["candidate_id"], a["date"])].add(entry["subject_code"])
    for paper, dates in paper_dates.items():
        check.actual += 1
        check.require(len(dates) == 1, f"Board paper {paper} on {sorted(dates)}")
    for (candidate, date), codes in candidate_days.items():
        check.actual += 1
        check.require(len(codes) == 1, f"candidate {candidate[:8]} has Board papers {sorted(codes)} on {date}")
    # XII Board practical and project days: one a day for each pupil
    groups = pkg.by_id("teaching_groups")
    pupil_days = defaultdict(list)
    for x in pkg.all("board_examiners"):
        if x["role"] == "internal":
            for pupil in groups[x["group_id"]]["member_pupil_ids"]:
                pupil_days[(pupil, x["practical_date"])].append(x["course"])
    for (pupil, date), courses in pupil_days.items():
        check.actual += 1
        check.require(len(courses) == 1, f"pupil {pupil[:8]} has Board practicals {courses} on {date}")
    check.expected = check.actual
    check.note("sittings: tests, papers, practical exams, re-tests and April papers; Board papers are the Board's, so only their dates are checked")
    return check


def register(pkg):
    check = Check("sittings_follow_register", "Every sitting agrees with the pupil's attendance record for its date", CMD)
    events = pkg.by_id("assessment_events")
    wanted = defaultdict(list)
    for o in pkg.stream("assessment_outcomes"):
        e = events[o["event_id"]]
        if e["purpose"] in SITTINGS:
            wanted[(o["pupil_id"], e["date"])].append(o)
    checked = 0
    for r in pkg.stream("pupil_attendance"):
        for o in wanted.get((r["pupil_id"], r["date"]), ()):
            checked += 1
            if r["status"] == "present":
                ok = o["state"] in ("present", "missing_source")
            else:
                ok = o["state"] == r["status"]
            check.require(ok, f"{o['purpose']} {o['course']} on {r['date']}: register {r['status']}, outcome {o['state']}")
    check.actual = check.expected = checked
    check.note(f"{sum(len(v) for v in wanted.values()) - checked} sittings fall on dates with no register record "
               "(April papers after the record period, or Board study leave)")
    return check


def board_grades(pkg):
    check = Check("board_grades", "Every Board statement grade is the positional grade its total earns (E when failed)", CMD)
    cuts = {}
    with (pkg.out / "expected" / "board_reference_distribution.jsonl").open(encoding="utf-8") as handle:
        for line in handle:
            ref = json.loads(line)
            cuts[(ref["session"], ref["class"], ref["subject_code"])] = [ref["cut_points"][g] for g in GRADES[:7]]
    for s in pkg.all("board_statements"):
        for subject in s["subjects"]:
            check.actual += 1
            points = cuts.get((s["session"], s["class"], subject["code"]))
            if subject["result"] == "FAIL":
                expected = "E"
            elif points is None:
                expected = None
            else:
                expected = next((g for g, cut in zip(GRADES, points) if subject["total"] >= cut), "D2")
            check.require(subject["grade"] == expected,
                          f"{s['session']} {s['class']} {subject['code']} v{s['version']} {s['attempt']}: total {subject['total']} "
                          f"graded {subject['grade']}, cut points give {expected}")
    check.expected = check.actual
    return check
