"""Formal school reports, their corrections and supplements, promotions and monthly feedback.

Brief s4 and the assessment specification, "Reporting, corrections and
validity": every pupil active on an issue date gets the mid-year report (last
open Friday of September) and the annual report (last open Friday on or before
27 March), 31,500 in all, on the PARAKH HPC card for their stage. A report is a
dated snapshot: it shows only marks and results recorded by its issue date, the
pupil's name as it stood that day, attendance counted to that day, the term's
competency grades, the Class teacher's narrative (the HPC summary), the child's
own reflection and the parent's comment from a PTM already held. X and XII
annual reports say the Board result is pending. Results that arrive later
(re-examinations, compartments, papers missed with a medical certificate,
Board results) are separate supplements. Six corrections a session reissue a
report as version 2 and keep version 1: mark (with a new outcome and result
version), name spelling, attendance total and narrative.
Promotions are recorded provisionally on the annual report and confirmed later;
X pupils join XI provisionally until the Board result. Monthly teacher feedback
links only the evidence that existed on its date.
"""

import datetime as dt
from collections import Counter
from fractions import Fraction as F

from .ability import area_of
from .assessment import half_up, fstr
from .calendar import open_school_day, session_calendar
from .competency import AREAS, catalogue_key
from .curriculum import COURSE_TABLE, XI_WEIGHTS, SENIOR_SUBJECTS
from .ids import uid
from .lookup import name_on, principal_on
from .plan import CLASSES, HPC_CARD, SESSION_YEARS, STAGE_OF, after_cutoff, new_ix_scheme, session_label
from .rng import stream

PERIODS = ("mid_year", "annual")
NO_DETENTION = {"Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II", "III", "IV", "VI", "VII"}
STAGE_END = {"II": "foundational", "V": "preparatory", "VIII": "middle", "X": "secondary", "XII": "senior_secondary"}
CARD_SOURCE = {"foundational": "hpc-foundational", "preparatory": "hpc-preparatory", "middle": "hpc-middle",
               "secondary": "hpc-secondary"}
# Printed under the card title. The HPC edition each layout follows is kept in the source registry (card_source_id),
# not printed: a 2021-22 card naming a 2025 edition would read as an anachronism.
CARD_ADAPTATION = {
    "foundational": "HPC foundational-stage layout with learning areas, a teacher narrative and child and parent input; no written-exam marks",
    "preparatory": "HPC preparatory-stage layout with a numerical annexure for the four core subjects (Delhi 20 + 50 + 30)",
    "middle": "HPC middle-stage layout with a numerical annexure for the six core subjects (Delhi 20 + 50 + 30)",
    "secondary": "HPC secondary-stage layout with separate theory, internal, practical and project summaries",
}
R3_ADAPTATION = "HPC secondary-stage layout with separate theory, internal, practical, project and R3 summaries"
GRADE_ORDER = {"Advanced": 3, "Proficient": 2, "Beginner": 1, "A": 5, "B": 4, "C": 3, "D": 2, "E": 1,
               "A1": 9, "A2": 8, "B1": 7, "B2": 6, "C1": 5, "C2": 4, "D1": 3, "D2": 2, "completed": 2, "in_progress": 1}
STRENGTH = {
    "physical": "moves with growing control and confidence in outdoor play",
    "socio_emotional": "shares, takes turns and is kind to classmates",
    "cognitive": "enjoys sorting, counting and asking how things work",
    "language_literacy": "listens closely to stories and retells them in their own words",
    "aesthetic_cultural": "joins songs, rhythm and role play with enthusiasm",
    "learning_habits": "stays with a task until it is finished",
    "computing": "breaks a task into clear steps", "ctai": "explains the steps of a simple algorithm",
    "art": "plans art work carefully and uses colour well", "art_education": "brings real care to art work",
    "music": "keeps rhythm well and sings with the group", "physical_education": "plays fairly and keeps fit",
    "hpe": "takes part fully in games and fitness work", "pewb": "takes part fully in sport and well-being sessions",
    "work_education": "completes practical tasks neatly", "social_emotional": "works well with others",
    "skill_education": "uses tools safely and follows project steps", "work_experience": "serves the community project with commitment",
    "general_studies": "follows current issues and discusses them with evidence", "individuals_in_society": "reflects thoughtfully on social questions",
    "vocational": "demonstrates the vocational skill with confidence",
    "language": "reads with expression and writes clear sentences", "hindi": "reads and writes Hindi with growing ease",
    "sanskrit": "recites and translates Sanskrit passages with care", "maths": "works through problems step by step",
    "science": "asks good questions and records observations carefully", "social": "connects lessons with everyday life",
    "commerce": "presents accounts and business ideas clearly",
}
GROWTH = {
    "physical": "practise holding a pencil and using scissors", "socio_emotional": "use words to say how they feel",
    "cognitive": "count and compare objects during daily routines", "language_literacy": "recognise letters and their sounds",
    "aesthetic_cultural": "try new colours and materials", "learning_habits": "put materials away after use",
    "computing": "test each step before moving on", "ctai": "finish the module project on time",
    "art": "try a wider range of media", "art_education": "talk about the choices made in an art work",
    "music": "practise the new rhythm patterns", "physical_education": "build stamina through regular activity",
    "hpe": "keep the health and activity card up to date", "pewb": "keep a regular fitness routine",
    "work_education": "keep the workspace tidy", "social_emotional": "stay calm when things go wrong",
    "skill_education": "write up each project step in the activity book", "work_experience": "record the SEWA hours as they happen",
    "general_studies": "support opinions with sources", "individuals_in_society": "take part more often in discussions",
    "vocational": "build the portfolio steadily", "language": "read a little every day and check spellings",
    "hindi": "read Hindi stories aloud at home", "sanskrit": "revise word forms regularly",
    "maths": "practise mental arithmetic and show working", "science": "revise key terms after each chapter",
    "social": "use maps and timelines while revising", "commerce": "practise numerical questions regularly",
}
# The stage-end page names the stage's steadiest strength as a noun phrase, so it does not repeat the year's sentence.
STAGE_STRENGTH = {
    "physical": "growing physical control and confidence", "socio_emotional": "kindness and cooperation with classmates",
    "cognitive": "curiosity about how things work", "language_literacy": "listening to stories and retelling them",
    "aesthetic_cultural": "enthusiasm for songs, rhythm and role play", "learning_habits": "persistence with tasks",
    "computing": "breaking tasks into clear steps", "ctai": "explaining algorithms step by step",
    "art": "careful planning of art work", "art_education": "care in art work", "music": "a steady sense of rhythm",
    "physical_education": "fair play and fitness", "hpe": "full participation in games and fitness work",
    "pewb": "full participation in sport and well-being sessions", "work_education": "neat practical work",
    "social_emotional": "working well with others", "skill_education": "safe, methodical project work",
    "work_experience": "commitment to community service", "general_studies": "evidence-based discussion of current issues",
    "individuals_in_society": "thoughtful reflection on social questions", "vocational": "confidence in the vocational skill",
    "language": "expressive reading and clear writing", "hindi": "growing ease in reading and writing Hindi",
    "sanskrit": "careful recitation and translation of Sanskrit", "maths": "methodical problem solving",
    "science": "good questions and careful observation", "social": "linking lessons with everyday life",
    "commerce": "clear presentation of accounts and business ideas",
}
STAGE_LABEL = {"foundational": "Foundational", "preparatory": "Preparatory", "middle": "Middle", "secondary": "Secondary",
               "senior_secondary": "Senior Secondary"}
NEXT_STAGE = {"II": "the Preparatory stage", "V": "the Middle stage", "VIII": "Classes IX and X", "X": "Classes XI and XII"}
CHILD_REFLECTION = {
    "foundational": ["I like playing with blocks.", "I can write my name now.", "My favourite story is about the crow.",
                     "I like singing in the morning.", "I helped my friend today."],
    "older": ["My goal is to read one book every month.", "I want to improve my handwriting.",
              "I enjoyed the group project most this term.", "I will practise mathematics for twenty minutes a day.",
              "I want to speak more in class discussions.", "I am proud of my science model."],
}
WRONG_SENTENCE = "{other} also led the class assembly confidently this term."


def one_place(value):
    """An exact value as a display string, half-up to one decimal place."""
    tenths = half_up(F(value) * 10)
    return f"{tenths // 10}.{tenths % 10}"


def stage_text(given, stage, class_name, sessions, annuals):
    """The stage-end paragraph: what the record covers, the trend across it, the steadiest strength and the next focus.

    It summarises the stage instead of repeating the year's narrative, which the card prints on its first page.
    `annuals` are the stage's annual reports in the record, the current one first (it wins a tie).
    """
    classes = [s["class"] for s in sessions]
    span = f"Classes {classes[0]} to {classes[-1]}" if len(classes) > 1 else f"Class {classes[0]}"
    text = [f"{given}'s record covers {span} of the {STAGE_LABEL[stage]} stage."]
    attendance = [F(s["attendance_percent"]) for s in sessions if s.get("attendance_percent")]
    if len(attendance) > 1:
        text.append(f"Attendance averaged {one_place(sum(attendance) / len(attendance))}% over these years.")
    means = [(s["class"], F(s["mean_subject_total"])) for s in sessions if s.get("mean_subject_total") is not None]
    if len(means) > 1:
        text.append(f"The mean subject total moved from {one_place(means[0][1])} in Class {means[0][0]} "
                    f"to {one_place(means[-1][1])} in Class {means[-1][0]}.")
    strength = Counter(r["hpc_summary"]["strength_area"] for r in annuals).most_common(1)[0][0]
    text.append(f"Across the stage, the clearest strength is {STAGE_STRENGTH.get(strength, 'steady effort')}.")
    if class_name in NEXT_STAGE:
        growth = Counter(r["hpc_summary"]["growth_area"] for r in annuals).most_common(1)[0][0]
        text.append(f"The focus for {NEXT_STAGE[class_name]} is to {GROWTH.get(growth, GROWTH['language'])}.")
    else:
        text.append(f"{given} completes the school course with this report.")
    return " ".join(text)


def school_day_after(date, offset):
    """The first Monday-Friday on or after date + offset days that is not a closure (calendar.open_school_day)."""
    return open_school_day(date + dt.timedelta(days=offset))


class Reports:
    def __init__(self, world, attendance, assessment, competency, board, meetings):
        self.world = world
        self.attendance = attendance
        self.assessment = assessment
        self.competency = competency
        self.board = board
        self.meetings = meetings
        self.reports = []          # every issued version
        self.by_key = {}           # (pupil, year, period) -> latest version
        self.corrections = []
        self.supplements = []
        self.stage_summaries = []
        self.promotions = []
        self.correction_outcomes = []  # outcome versions created by mark corrections
        self.correction_results = []
        self.pupil_of_id = {p["id"]: k for k, p in world.population.pupils.items()}

    # -- indexes ------------------------------------------------------------------------
    def _index(self):
        a = self.assessment
        self.events = {e["id"]: e for e in a.events}
        self.outcomes_by = {}
        for year in SESSION_YEARS:
            for record in a.outcomes[year]:
                self.outcomes_by.setdefault((self.pupil_of_id[record["pupil_id"]], year), []).append(record)
        self.results_by = {}
        for result in a.results:
            year = int(result["session"][:4])
            self.results_by.setdefault((result["pupil_key"], year), []).append(result)
        self.final_result = {k: r for k, r in a.result_index.items()}
        self.final_by = {}
        for (key, year, course), result in a.result_index.items():
            self.final_by.setdefault((key, year), {})[course] = result

    def build(self):
        self._index()
        for year in SESSION_YEARS:
            calendar = session_calendar(year)
            for period in PERIODS:
                issue = calendar.report_dates[period]
                number = 0
                for class_name in CLASSES:
                    for section in ("A", "B", "C", "D", "E"):
                        for key in self.world.groups.sections[(year, class_name, section)]:
                            number += 1
                            self._issue(year, period, issue, class_name, section, key, number)
        self._corrections()
        self._supplements()
        self._promotions()
        return self

    # -- one report ---------------------------------------------------------------------
    def _issue(self, year, period, issue, class_name, section, key, number):
        pop = self.world.population
        pupil = pop.pupils[key]
        enrolment = self.world.groups.enrolments[(key, year)]
        label = session_label(year)
        card = HPC_CARD[STAGE_OF[class_name]]
        as_of = issue.isoformat()
        names = name_on(pupil, as_of)
        attendance = self._attendance(key, year, period)
        term = 1 if period == "mid_year" else 2
        competencies = self._competencies(key, year, class_name, term)
        subjects = [] if card == "foundational" or class_name in ("I", "II") else self._subjects(key, year, class_name, as_of, period)
        narrative = self._narrative(key, year, class_name, period, names["given_name"], competencies, subjects)
        report = {
            "id": uid("report", f"{key}:{year}:{period}:v1"), "report_no": f"NGPS/HPC/{label}/{'MY' if period == 'mid_year' else 'AN'}/{number:04d}",
            "version": 1, "supersedes_id": None, "pupil_id": pupil["id"], "enrolment_id": enrolment["id"],
            "session": label, "class": class_name, "section": section, "roll_no": enrolment["roll_no"],
            "admission_no": pupil["admission_no"], "pupil_name": names["full_name"], "date_of_birth": names["date_of_birth"],
            "period": period, "reporting_period": ({"from": f"{year}-04-01", "to": as_of}),
            "issue_date": as_of, "as_of": as_of, "card": card, "card_source_id": CARD_SOURCE[card],
            "card_adaptation": R3_ADAPTATION if class_name == "IX" and new_ix_scheme(year) else CARD_ADAPTATION[card],
            "class_teacher_person_id": self.world.timetables[year].class_teacher_person(class_name, section),
            "released_by_person_id": principal_on(self.world, issue)["id"],
            "attendance": attendance, "competencies": competencies, "subjects": subjects,
            "hpc_summary": narrative, "child_reflection": self._reflection(key, year, period, card),
            "parent_input": self._parent_input(key, year, as_of),
            "outcome": None, "board_result": None, "stage_end_summary_id": None,
            "artifact_path": f"sources/complete/reports/{label}/{period}/{class_name}-{section}/{pupil['admission_no']}-v1.pdf",
            "recorded_at": f"{as_of}T13:30:00+05:30", "correction_id": None,
        }
        if period == "annual":
            report["outcome"] = self._annual_outcome(key, year, class_name, as_of)
            if class_name in ("X", "XII"):
                report["board_result"] = {"status": "pending", "note": "The Board result had not arrived on the issue date."}
            if class_name in STAGE_END:
                report["stage_end_summary_id"] = self._stage_summary(key, year, class_name, as_of, report)
        self.reports.append(report)
        self.by_key[(key, year, period)] = report

    def _attendance(self, key, year, period):
        counts = self.attendance.summaries[(key, year)]["to_mid_report" if period == "mid_year" else "to_annual_report"]
        total = sum(counts.values())
        attended = counts["present"] + counts["exempt"]
        return {"eligible_days": total, "present": counts["present"], "exempt": counts["exempt"],
                "absent_approved": counts["absent_approved"], "absent_unexcused": counts["absent_unexcused"],
                "percent": fstr(F(attended * 100, total)) if total else None,
                "percent_rounded": half_up(F(attended * 100, total)) if total else None,
                "rule": "(present + exempt) / eligible enrolled days to the issue date"}

    def _competencies(self, key, year, class_name, term):
        rows = []
        catalogue = catalogue_key(class_name, year)
        for area in AREAS[catalogue]:
            grade = self.competency.term_index.get((key, year, area[0], term))
            if grade:
                rows.append({"area": area[0], "title": area[1], "grade": grade["grade"], "scale": grade["scale"],
                             "term_grade_id": grade["id"]})
        return rows

    def _subjects(self, key, year, class_name, as_of, period):
        latest = {}
        for record in self.outcomes_by.get((key, year), []):
            if not record["effective_date"] or record["effective_date"] > as_of or (record["recorded_at"] or "")[:10] > as_of:
                continue
            if class_name in ("X", "XII") and record["purpose"].startswith("internal:"):
                continue  # X internal assessment goes to the Board as a confidential submission, not on the school report
            current = latest.get(record["event_id"])
            if current is None or record["version"] > current["version"]:
                latest[record["event_id"]] = record
        by_course = {}
        for record in latest.values():
            event = self.events[record["event_id"]]
            by_course.setdefault(record["course"], []).append((event, record))
        results = {}
        for result in self.results_by.get((key, year), []):
            if result["result_date"] <= as_of:
                current = results.get(result["course"])
                if current is None or (result.get("version", 1), result["result_date"]) > (current.get("version", 1), current["result_date"]):
                    results[result["course"]] = result
        lines = []
        for course in sorted(set(by_course) | set(results)):
            items = []
            for event, record in sorted(by_course.get(course, []), key=lambda er: (er[0]["date"], er[0]["purpose"], er[0]["number"] or 0)):
                item = {"event_id": event["id"], "outcome_id": record["id"], "purpose": event["purpose"], "number": event["number"],
                        "date": event["date"], "state": record["state"], "raw": record["raw"], "raw_max": record["raw_max"]}
                if event["purpose"] == "pre_board":
                    item["label"] = "School pre-board practice, not a Board result"
                if event["purpose"] == "mid_year" and record["state"] == "present" and period == "mid_year":
                    weight = self._mid_weight(class_name, course)
                    if weight:
                        item["contribution"] = {"value": half_up(F(record["raw"]) / record["raw_max"] * weight), "max": weight,
                                                "note": "the mid-year paper's share of the final result"}
                items.append(item)
            line = {"course": course, "title": COURSE_TABLE.get(course, (course,))[0], "items": items, "result": None}
            result = results.get(course)
            if result:
                line["result"] = {"result_id": result["id"], "total": result["total"], "total_max": result["total_max"],
                                  "grace": result["grace"], "status": result["status"], "grade": result.get("grade"),
                                  "contributions": result["contributions"], "kind": result["kind"]}
            elif period == "annual" and (key, year, course) in self.final_result and self.final_result[(key, year, course)]["result_date"] > as_of:
                line["result"] = {"status": "pending", "note": "annual paper missed with a medical certificate; taken in April"}
            elif period == "annual" and self.assessment.pending.get((key, year, course)) == "annual_paper_missed_medical":
                line["result"] = {"status": "pending", "note": "annual paper missed with a medical certificate; to be taken in April"}
            if items or line["result"]:
                lines.append(line)
        return lines

    @staticmethod
    def _mid_weight(class_name, course):
        stage = STAGE_OF[class_name]
        if stage in ("preparatory", "middle"):
            return 20
        if class_name == "IX":
            return 30
        if class_name == "XI" and course in SENIOR_SUBJECTS:
            return XI_WEIGHTS[SENIOR_SUBJECTS[course]["theory"]]["mid_year_theory"]
        return None

    def _annual_outcome(self, key, year, class_name, as_of):
        index = CLASSES.index(class_name)
        if class_name in ("X", "XII"):
            return {"status": "board_result_pending", "next_class": "XI" if class_name == "X" else None}
        next_class = CLASSES[index + 1]
        if class_name in NO_DETENTION:
            return {"status": "promoted", "next_class": next_class, "rule": "no detention in this Class"}
        failed, pending = [], []
        for course, result in sorted(self.final_by.get((key, year), {}).items()):
            known = [r for r in self.results_by[(key, year)] if r["course"] == course and r["result_date"] <= as_of]
            if known and known[-1]["status"] == "fail":
                failed.append(course)
            elif not known and result["result_date"] > as_of:
                pending.append(course)
        pending += [c for (k, y, c), kind in self.assessment.pending.items()
                    if k == key and y == year and kind == "annual_paper_missed_medical"]
        if failed:
            kind = "re_examination_due" if class_name in ("V", "VIII") else "compartment_due"
            return {"status": kind, "next_class": next_class, "subjects": sorted(failed),
                    "note": "promotion follows the April paper; the pupil is not declared failed on this report"}
        if pending:
            return {"status": "result_pending", "next_class": next_class, "subjects": sorted(pending),
                    "note": "annual paper missed with a medical certificate; taken in April"}
        return {"status": "promoted", "next_class": next_class}

    def _narrative(self, key, year, class_name, period, given, competencies, subjects):
        rng = stream(f"narrative:{key}:{year}:{period}")
        scored = [(GRADE_ORDER.get(c["grade"], 0), c["area"]) for c in competencies]
        for line in subjects:
            if line["result"] and line["result"].get("total") is not None:
                scored.append((line["result"]["total"] / 12, area_of(line["course"])))
            else:
                marks = [F(i["raw"]) / i["raw_max"] for i in line["items"] if i["state"] == "present" and i["raw"] is not None]
                if marks:
                    scored.append((float(sum(marks) / len(marks)) * 8, area_of(line["course"])))
        scored.sort(key=lambda t: (-t[0], t[1]))
        best = scored[0][1] if scored else "learning_habits"
        weakest = scored[-1][1] if len(scored) > 1 else "language"
        if weakest == best and len(scored) > 2:
            weakest = scored[-2][1]
        opening = rng.choice(["{n} has had a good {p}.", "{n} has settled well this {p}.", "This {p} {n} has shown steady effort.",
                              "{n} has made clear progress this {p}."])
        period_word = "term" if period == "mid_year" else "year"
        text = (opening.format(n=given, p=period_word) + f" {given} {STRENGTH.get(best, STRENGTH['learning_habits'])}. "
                + f"Next, {given} can {GROWTH.get(weakest, GROWTH['language'])}.")
        return {"text": text, "strength_area": best, "growth_area": weakest,
                "written_by": "class_teacher", "hpc_section": "teacher's narrative summary"}

    def _reflection(self, key, year, period, card):
        rng = stream(f"reflection:{key}:{year}:{period}")
        pool = CHILD_REFLECTION["foundational" if card == "foundational" else "older"]
        return {"text": rng.choice(pool),
                "form": "the child's own words, written down by the Class teacher" if card == "foundational" else "the pupil's written self-assessment",
                "source": "child"}

    def _parent_input(self, key, year, as_of):
        held = [(v["date"], n, v) for (k, y, n), v in self._parent_index().get((key, year), {}).items() if v["date"] <= as_of]
        if not held:
            return {"status": "not_received", "comment": None, "source_ptm_number": None}
        date, number, value = max(held)
        return {"status": "received_at_ptm", "comment": value["comment"], "source_ptm_number": number, "date": date}

    def _parent_index(self):
        if not hasattr(self, "_parents"):
            self._parents = {}
            for (k, y, n), value in self.meetings.parent_input.items():
                self._parents.setdefault((k, y), {})[(k, y, n)] = value
        return self._parents

    # -- stage-end summaries -----------------------------------------------------------------
    def _stage_summary(self, key, year, class_name, as_of, report):
        pop = self.world.population
        stage = STAGE_END[class_name]
        span = {"II": ("Balvatika-I", "II"), "V": ("III", "V"), "VIII": ("VI", "VIII"), "X": ("IX", "X"), "XII": ("XI", "XII")}[class_name]
        first, last = CLASSES.index(span[0]), CLASSES.index(span[1])
        sessions = []
        for y in SESSION_YEARS:
            if y > year or (key, y) not in self.world.groups.enrolments:
                continue
            c = self.world.groups.enrolments[(key, y)]["class"]
            if first <= CLASSES.index(c) <= last:
                counts = self.attendance.summaries[(key, y)]["session" if y < year else "to_annual_report"]
                total = sum(counts.values())
                totals = [r["total"] for r in self.results_by.get((key, y), []) if r["kind"] == "annual" and r["result_date"] <= as_of
                          and r.get("total") is not None]
                sessions.append({"session": session_label(y), "class": c,
                                 "attendance_percent": fstr(F((counts["present"] + counts["exempt"]) * 100, total)) if total else None,
                                 "mean_subject_total": fstr(F(sum(totals), len(totals))) if totals else None})
        earliest_class = sessions[0]["class"] if sessions else class_name
        annuals = [report] + [self.by_key[(key, y, "annual")] for y in reversed(SESSION_YEARS) if y < year and (key, y, "annual") in self.by_key
                              and first <= CLASSES.index(self.by_key[(key, y, "annual")]["class"]) <= last]
        record = {"id": uid("stage_summary", f"{key}:{year}:{stage}"), "pupil_id": pop.pupils[key]["id"],
                  "session": session_label(year), "class": class_name, "stage": stage, "issued_with_report_id": report["id"],
                  "issue_date": as_of, "sessions": sessions,
                  "earlier_years_outside_record": CLASSES.index(earliest_class) > first,
                  "summary": stage_text(name_on(pop.pupils[key], as_of)["given_name"], stage, class_name, sessions, annuals),
                  "board_result": "pending" if class_name in ("X", "XII") else None,
                  "recorded_at": f"{as_of}T13:30:00+05:30"}
        self.stage_summaries.append(record)
        return record["id"]

    # -- corrections -----------------------------------------------------------------------------
    def _corrections(self):
        a = self.assessment
        for year in SESSION_YEARS:
            calendar = session_calendar(year)
            rng = stream(f"report-corrections:{year}")
            used = set()
            plans = [("mid_year", "name"), ("mid_year", "attendance"), ("mid_year", "narrative"),
                     ("annual", "mark"), ("annual", "mark"), ("annual", "narrative")]
            for number, (period, kind) in enumerate(plans, start=1):
                candidates = self._correction_candidates(year, period, kind, used)
                key = rng.choice(candidates)
                used.add(key)
                issue = calendar.report_dates[period]
                date = school_day_after(issue, rng.randint(6, 16))
                if after_cutoff(date):
                    continue  # the correction would fall after the record cutoff: not generated
                self._correct(year, period, kind, key, date, number, rng)

    def _correction_candidates(self, year, period, kind, used):
        pop, groups = self.world.population, self.world.groups
        keys = [k for k in pop.enrolled(year) if k not in used]
        if kind == "name":
            return [k for k in keys if pop.pupils[k]["aliases"] and not pop.pupils[k].get("identity_history")]
        if kind == "mark":
            a = self.assessment
            planned = a.planned_by_year[year]
            out = []
            for k in keys:
                class_name = groups.enrolments[(k, year)]["class"]
                if class_name not in ("III", "IV", "V", "VI", "VII", "VIII", "IX") or k in planned or k in a.missing_by_year.get(year, ()):
                    continue
                course = self._mark_course(k, year, class_name)
                if course:
                    out.append(k)
            return out
        return keys

    def _mark_course(self, key, year, class_name):
        a = self.assessment
        for course in (("ENG-PREP", "MAT-PREP") if STAGE_OF[class_name] == "preparatory" else
                       ("ENG-MID", "MAT-MID") if STAGE_OF[class_name] == "middle" else ("SST087", "SST-IX26", "SCI086", "SCI-IX26")):
            inputs = a._inputs.get((key, year, course))
            result = a.result_index.get((key, year, course))
            if not inputs or not result or result["kind"] != "annual" or result["status"] not in ("pass", "recorded") or result["grace"]:
                continue
            pts, mid, annual, comps = inputs
            if annual["state"] == "present" and mid["state"] == "present" and int(annual["raw"]) <= annual["raw_max"] - 2:
                return course
        return None

    def _correct(self, year, period, kind, key, date, number, rng):
        pop = self.world.population
        pupil = pop.pupils[key]
        original = self.by_key[(key, year, period)]
        corrected = {k: (v.copy() if isinstance(v, dict) else list(v) if isinstance(v, list) else v) for k, v in original.items()}
        correction_id = uid("report_correction", f"{key}:{year}:{period}:{kind}")
        detail = {}
        if kind == "name":
            alias = pupil["aliases"][0]["name"]
            detail = {"field": "pupil_name", "original_value": alias, "corrected_value": original["pupil_name"],
                      "reason": "the report printed a spelling variant; the admission register's spelling is restored",
                      "noticed_by": "parent"}
            original["pupil_name"] = alias
        elif kind == "attendance":
            true = original["attendance"]
            wrong = dict(true)
            wrong["present"] = true["present"] - 1
            wrong["absent_unexcused"] = true["absent_unexcused"] + 1
            attended = wrong["present"] + wrong["exempt"]
            wrong["percent"] = fstr(F(attended * 100, wrong["eligible_days"]))
            wrong["percent_rounded"] = half_up(F(attended * 100, wrong["eligible_days"]))
            detail = {"field": "attendance.present", "original_value": wrong["present"], "corrected_value": true["present"],
                      "reason": "days present were copied from the wrong register column; the attendance register is unchanged",
                      "noticed_by": "class_teacher"}
            original["attendance"] = wrong
        elif kind == "narrative":
            classmates = [k for k in self.world.groups.sections[(year, original["class"], original["section"])] if k != key]
            other = name_on(pop.pupils[rng.choice(classmates)], original["issue_date"])["given_name"]
            wrong = dict(original["hpc_summary"])
            wrong["text"] = original["hpc_summary"]["text"] + " " + WRONG_SENTENCE.format(other=other)
            detail = {"field": "hpc_summary.text", "original_value": wrong["text"], "corrected_value": original["hpc_summary"]["text"],
                      "reason": "a sentence written about another pupil was copied into this narrative",
                      "noticed_by": "parent"}
            original["hpc_summary"] = wrong
        elif kind == "mark":
            detail = self._mark_correction(key, year, original, corrected, date)
        corrected.update({"id": uid("report", f"{key}:{year}:{period}:v2"), "version": 2, "supersedes_id": original["id"],
                          "issue_date": date.isoformat(), "correction_id": correction_id,
                          "released_by_person_id": principal_on(self.world, date)["id"],
                          "artifact_path": original["artifact_path"].replace("-v1.pdf", "-v2.pdf"),
                          "recorded_at": f"{date.isoformat()}T12:00:00+05:30"})
        # A corrected report is the original snapshot with one field put right: it keeps the original's as-of date.
        corrected["as_of"] = original["as_of"]
        self.reports.append(corrected)
        self.by_key[(key, year, period)] = corrected
        self.corrections.append({"id": correction_id, "number": f"NGPS/RC-CORR/{session_label(year)}/{number:02d}",
                                 "session": session_label(year), "pupil_id": pupil["id"], "kind": kind, "period": period,
                                 "report_v1_id": original["id"], "report_v2_id": corrected["id"],
                                 "requested_on": school_day_after(dt.date.fromisoformat(original["issue_date"]), 3).isoformat(),
                                 "corrected_on": date.isoformat(), "authorised_by_person_id": principal_on(self.world, date)["id"],
                                 "recorded_by_role": "records_officer", **detail,
                                 "recorded_at": f"{date.isoformat()}T12:00:00+05:30"})

    def _mark_correction(self, key, year, original, corrected, date):
        a = self.assessment
        class_name = original["class"]
        course = self._mark_course(key, year, class_name)
        pts, mid, annual, comps = a._inputs[(key, year, course)]
        event = self.events[annual["event_id"]]
        new = dict(annual)
        new.update({"id": uid("assessment_outcome", f"{event['key']}:{key}:v2"), "version": 2, "supersedes_id": annual["id"],
                    "raw": str(int(annual["raw"]) + 2), "recorded_at": f"{date.isoformat()}T11:00:00+05:30",
                    "note": "re-totalling found an unmarked page worth 2 marks"})
        a.outcomes[year].append(new)
        self.correction_outcomes.append(new)
        old_result = a.result_index[(key, year, course)]
        if STAGE_OF[class_name] in ("preparatory", "middle"):
            scheme_key = "elem-iii-v" if STAGE_OF[class_name] == "preparatory" else "elem-vi-viii"
            result = a._elementary_result(year, class_name, course, scheme_key, key, pts, mid, new, comps)
        else:
            result = a._sec_result_once(year, class_name, course, key, pts, mid, new, comps)
            a.results.append(result)
        assert result["status"] in ("pass", "recorded"), result
        result.update({"id": uid("subject_result", f"{key}:{year}:{course}:v2"), "version": 2, "supersedes_id": old_result["id"],
                       "result_date": date.isoformat(), "notes": result["notes"] + ["corrected after re-totalling the annual paper"]})
        a.result_index[(key, year, course)] = result
        self.final_result[(key, year, course)] = result
        self.results_by[(key, year)].append(result)
        self.correction_results.append(result)
        line = next(l for l in corrected["subjects"] if l["course"] == course)
        new_line = dict(line)
        new_line["items"] = [dict(i, raw=new["raw"], outcome_id=new["id"]) if i["outcome_id"] == annual["id"] else i for i in line["items"]]
        new_line["result"] = {"result_id": result["id"], "total": result["total"], "total_max": result["total_max"],
                              "grace": result["grace"], "status": result["status"], "grade": result.get("grade"),
                              "contributions": result["contributions"], "kind": result["kind"]}
        corrected["subjects"] = [new_line if l["course"] == course else l for l in corrected["subjects"]]
        return {"field": f"subjects.{course}.annual", "original_value": annual["raw"], "corrected_value": new["raw"],
                "reason": "re-totalling of the annual answer book found an unmarked page", "noticed_by": "subject_teacher",
                "course": course, "outcome_v1_id": annual["id"], "outcome_v2_id": new["id"],
                "result_v1_id": old_result["id"], "result_v2_id": result["id"],
                "result_total_before": old_result["total"], "result_total_after": result["total"]}

    # -- supplements -------------------------------------------------------------------------------
    def _supplements(self):
        pop = self.world.population
        for case in sorted(self.assessment.reexams, key=lambda c: (c["session_year"], c["pupil_key"], c["course"])):
            if case["outcome"] == "pending":
                continue  # the April paper falls after the cutoff: no supplement yet
            year, key = case["session_year"], case["pupil_key"]
            result = next(r for r in self.assessment.results if r["id"] == case["second_result_id"])
            report = self.by_key[(key, year, "annual")]
            self.supplements.append({"id": uid("report_supplement", case["id"]), "session": session_label(year),
                                     "pupil_id": pop.pupils[key]["id"], "report_id": report["id"], "kind": case["kind"],
                                     "course": case["course"], "result_id": result["id"], "issued_on": result["result_date"],
                                     "status": result["status"], "total": result["total"],
                                     "recorded_at": f"{result['result_date']}T15:00:00+05:30"})
        for (key, year), final in sorted(self.board.final.items()):
            report = self.by_key[(key, year, "annual")]
            self.supplements.append({"id": uid("report_supplement", f"board:{key}:{year}"), "session": session_label(year),
                                     "pupil_id": pop.pupils[key]["id"], "report_id": report["id"], "kind": "board_result",
                                     "course": None, "statement_id": final["statement_id"], "issued_on": final["result_date"],
                                     "status": final["status"], "total": None,
                                     "recorded_at": f"{final['result_date']}T16:00:00+05:30"})

    # -- promotions ------------------------------------------------------------------------------------
    def _promotions(self):
        pop, groups = self.world.population, self.world.groups
        for year in SESSION_YEARS:
            calendar = session_calendar(year)
            issue = calendar.report_dates["annual"].isoformat()
            for key in pop.enrolled(year):
                enrolment = groups.enrolments[(key, year)]
                class_name = enrolment["class"]
                if class_name == "XII":
                    continue  # XII completion is recorded by the Board family (board.completions)
                outcome = self.by_key[(key, year, "annual")]["outcome"]
                next_class = CLASSES[CLASSES.index(class_name) + 1]
                next_enrolment = groups.enrolments.get((key, year + 1))
                status = "promoted"
                waiting = [c for c in outcome.get("subjects", []) if (key, year, c) in self.assessment.pending]
                if class_name == "X" and (key, year) not in self.board.final:
                    # The Board result comes after the cutoff: the pupil has not yet joined XI.
                    status, provisional_on, final_on = "pending", None, None
                    basis = "awaiting the Board result; joins XI provisionally on 1 April, after the record cutoff"
                elif class_name == "X":
                    final = self.board.final[(key, year)]
                    provisional_on, final_on, basis = f"{year + 1}-04-01", final["result_date"], "joined XI provisionally pending the Board result"
                elif waiting:
                    status, provisional_on, final_on = "pending", issue, None
                    basis = "promotion follows the April paper, which falls after the record cutoff"
                elif outcome["status"] in ("re_examination_due", "compartment_due", "result_pending"):
                    dates = [self.final_result[(key, year, c)]["result_date"] for c in outcome["subjects"]]
                    provisional_on, final_on, basis = issue, max(dates), "confirmed after the April paper"
                else:
                    provisional_on, final_on, basis = issue, f"{year + 1}-03-31", "confirmed in the result register at session close"
                self.promotions.append({
                    "id": uid("promotion", f"{key}:{year}"), "pupil_id": pop.pupils[key]["id"], "session": session_label(year),
                    "from_enrolment_id": enrolment["id"], "from_class": class_name, "from_section": enrolment["section"],
                    "to_class": next_class, "to_section": next_enrolment["section"] if next_enrolment else None,
                    "to_enrolment_id": next_enrolment["id"] if next_enrolment else None,
                    "next_session_in_package": next_enrolment is not None,
                    "provisional_on": provisional_on, "final_on": final_on, "status": status, "basis": basis,
                    "report_outcome": outcome["status"],
                    "section_changed_for_stream": bool(next_enrolment and next_enrolment["section"] != enrolment["section"]),
                    "recorded_at": f"{final_on or issue}T16:00:00+05:30"})

    # -- monthly feedback ----------------------------------------------------------------------------------
    def feedback(self, year, emit):
        """One feedback note per active pupil per teaching month, linking evidence that existed by its date."""
        calendar = session_calendar(year)
        label = session_label(year)
        pop, groups = self.world.population, self.world.groups
        outcomes_by_month = {}
        for record in self.assessment.outcomes[year]:
            if record["effective_date"]:
                key = self.pupil_of_id[record["pupil_id"]]
                outcomes_by_month.setdefault((key, record["effective_date"][:7]), []).append(record)
        for class_name in CLASSES:
            catalogue = catalogue_key(class_name, year)
            months = {}
            for day in calendar.eligible_days(class_name):
                months.setdefault(f"{day.year}-{day.month:02d}", []).append(day)
            for section in ("A", "B", "C", "D", "E"):
                teacher = self.world.timetables[year].class_teacher_person(class_name, section)
                for key in groups.sections[(year, class_name, section)]:
                    pupil = pop.pupils[key]
                    for month, days in sorted(months.items()):
                        date = days[-1].isoformat()
                        observed = [a[0] for a in AREAS[catalogue] if (key, year, a[0], month) not in self.competency.not_observed]
                        evidence = [uid("competency_observation", f"{key}:{year}:{area}:{month}") for area in observed]
                        marks = sorted(r["id"] for r in outcomes_by_month.get((key, month), [])
                                       if (r["recorded_at"] or "")[:10] <= date)
                        counts = self.attendance.summaries[(key, year)]["by_month"].get(tuple(int(x) for x in month.split("-")), {})
                        rng = stream(f"feedback:{key}:{month}")
                        area = rng.choice(observed) if observed else None
                        given = name_on(pupil, date)["given_name"]
                        text = (f"{given} {STRENGTH.get(area, 'kept up steady work')} this month."
                                if area else f"{given} was away on approved leave this month; work will be caught up on return.")
                        if counts.get("absent_unexcused"):
                            text += " Please inform the school on the first day of any absence."
                        emit({"id": uid("feedback", f"{key}:{month}"), "pupil_id": pupil["id"],
                              "enrolment_id": groups.enrolments[(key, year)]["id"], "session": label, "class": class_name,
                              "section": section, "month": month, "date": date, "author_person_id": teacher,
                              "text": text, "observation_ids": evidence, "assessment_outcome_ids": marks,
                              "attendance_this_month": counts,
                              "recorded_at": f"{date}T16:00:00+05:30"})
