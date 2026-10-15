"""Simulated CBSE Board history for Classes X and XII: candidates, submissions, attempts and results.

Assessment specification, "Board records": each X/XII pupil is a candidate
with eligibility (75% attendance), subject entries, one internal-assessment or
practical/project submission per subject (school internal examiner; for the
specified XII practical/project subjects a Board-appointed external examiner
too), dated attempts and fictional issued results. X uses the two-opportunity
pattern (May second exam: 15 improvement + 5 single-subject compartment
candidates a session); XII has a July supplementary (5 a session). Grades are
positional, from a synthetic external reference distribution per subject and
cohort that is validation evidence, never importer input. Every canonical X
pupil passes under both readings of the pass sentence (#157): Board theory at
least 33% of its maximum and total at least 33. Every statement says
"SIMULATED RESULT" and carries no seal.
"""

import datetime as dt
import math
from fractions import Fraction as F
from statistics import NormalDist

from .ability import area_of, proportion
from .assessment import fstr, half_up
from .calendar import session_calendar
from .curriculum import SENIOR_EXTERNAL_DAY, SENIOR_PAPER_DAY, SENIOR_SUBJECTS, X_BOARD_DAY
from .ids import uid
from .plan import CLASSES, SESSION_YEARS, after_cutoff, session_label
from .rng import stream

X_SUBJECTS = {"ENG184": ("184", "English Language and Literature"), "HINB085": ("085", "Hindi Course-B"),
              "SAN122": ("122", "Sanskrit"), "SCI086": ("086", "Science"), "SST087": ("087", "Social Science"),
              "IT402": ("402", "Information Technology")}
GRADES = ["A1", "A2", "B1", "B2", "C1", "C2", "D1", "D2"]
X_SECOND_IMPROVEMENT, X_SECOND_COMPARTMENT, XII_SUPPLEMENTARY, AMENDMENTS = 15, 5, 5, 3
EXTERNAL_EXAMINER_SCHOOLS = ["Sunrise Valley School (fictional)", "Riverbank Academy (fictional)",
                             "Lotus Grove School (fictional)", "Meadowbrook Public School (fictional)"]


def logistic(x):
    return 1 / (1 + math.exp(-x))


def logit(p):
    return math.log(p / (1 - p))


class Board:
    def __init__(self, world, assessment, attendance, inclusion):
        self.world = world
        self.assessment = assessment
        self.attendance = attendance
        self.inclusion = inclusion
        self.candidates, self.entries, self.submissions, self.examiners = [], [], [], []
        self.attempts, self.statements, self.reference, self.completions = [], [], [], []
        self.final = {}  # (pupil, year) -> {"status", "result_date", "statement_id"}
        self.pending = []  # (pupil, year): papers sat, result due after the record cutoff (not generated)

    def build(self):
        for year in SESSION_YEARS:
            self.year = year
            self.calendar = session_calendar(year)
            self.rng = stream(f"board:{year}")
            self.cut_points = {}  # class -> subject code -> this session's grade cut points
            self._cohort("X")
            self._cohort("XII")
            self._examiner_assignments()
            if not after_cutoff(self.calendar.board["x_result"]):
                self._amendments()  # amendments follow issued results
            self._completions()
        return self

    # -- reference distribution and grades --------------------------------------------
    def _cuts(self, class_name, code):
        """Positional grade cut points from the synthetic external reference distribution."""
        rng = stream(f"board:reference:{self.year}:{class_name}:{code}")
        mu, sigma = 0.95 + rng.gauss(0, 0.12), 0.95 + rng.gauss(0, 0.06)
        pass_rate = 1 - NormalDist().cdf((logit(0.33) - mu) / sigma)
        cuts = []
        for k in range(1, 8):
            z = NormalDist().inv_cdf(1 - pass_rate * k / 8)
            cuts.append(round(100 * logistic(mu + sigma * z), 2))
        self.reference.append({"id": uid("board_reference", f"{self.year}:{class_name}:{code}"), "session": session_label(self.year),
                               "class": class_name, "subject_code": code, "model": "total = 100 x logistic(mu + sigma x Z), Z ~ N(0,1)",
                               "mu": round(mu, 4), "sigma": round(sigma, 4), "pass_rate": round(pass_rate, 4),
                               "cut_points": dict(zip(GRADES[:7], cuts)),
                               "note": "synthetic external reference distribution; not a national register or another school's data"})
        return cuts

    @staticmethod
    def grade(total, cuts, passed):
        if not passed:
            return "E"
        for grade, cut in zip(GRADES, cuts):
            if total >= cut:
                return grade
        return "D2"

    # -- a cohort ---------------------------------------------------------------------------
    def _cohort(self, class_name):
        groups, pop = self.world.groups, self.world.population
        members = sorted(k for k in pop.enrolled(self.year) if groups.enrolments[(k, self.year)]["class"] == class_name)
        planned_count = X_SECOND_COMPARTMENT if class_name == "X" else XII_SUPPLEMENTARY
        # Results issued after the record cutoff are not generated: the candidates sit their papers, results stay pending.
        pending = after_cutoff(self.calendar.board["x_result" if class_name == "X" else "xii_result"])
        planned = set() if pending else set(self.rng.sample(members[30:-30] if len(members) > 80 else members, planned_count))
        theory_days = self.calendar.board["x_theory_days" if class_name == "X" else "xii_theory_days"]
        cuts = self.cut_points.setdefault(class_name, {})  # kept for amendments, which re-grade an amended subject
        results = {}
        for number, key in enumerate(members, start=1):
            pupil = pop.pupils[key]
            enrolment = groups.enrolments[(key, self.year)]
            attendance = self.attendance.summaries[(key, self.year)]["session"]
            total_days = sum(attendance.values())
            percent = F(attendance["present"] + attendance["exempt"] * 1, total_days) * 100
            candidate_id = uid("board_candidate", f"{key}:{self.year}")
            roll = f"SIM-{class_name}-{self.year + 1}-{number:04d}"
            accommodations = [a["id"] for a in self.inclusion.accommodations_for(key, self.year) if a["board_concession"]] \
                if key in self.inclusion.needs else []
            self.candidates.append({"id": candidate_id, "pupil_id": pupil["id"], "enrolment_id": enrolment["id"],
                                    "session": session_label(self.year), "class": class_name, "board_roll_no": roll,
                                    "attendance_percent": fstr(percent), "attendance_eligible": percent >= 75,
                                    "eligibility_checked_on": f"{self.year + 1}-01-31", "board_accommodation_ids": accommodations,
                                    "label": "SIMULATED CANDIDATE RECORD"})
            subjects = self._subjects(key, class_name)
            fail_subject = self.rng.choice([s for s in subjects if s != "IT402"]) if key in planned else None
            subject_results = []
            for course in subjects:
                code, title, theory_max, internal_max = self._subject_meta(key, class_name, course)
                if code not in cuts and not pending:
                    cuts[code] = self._cuts(class_name, code)
                entry_id = uid("board_entry", f"{key}:{self.year}:{course}")
                self.entries.append({"id": entry_id, "candidate_id": candidate_id, "subject_code": code, "title": title,
                                     "course": course, "paper_level": self.world.choices.maths_level.get(key) if course == "MATH-IXX" else None})
                internal, components, examiners = self._submission(key, class_name, course, internal_max)
                submission_id = uid("board_submission", f"{key}:{self.year}:{course}")
                self.submissions.append({"id": submission_id, "candidate_id": candidate_id, "entry_id": entry_id,
                                         "course": course, "kind": "practical" if internal_max == 30 or course == "IT402" else "internal_assessment",
                                         "components": components, "total": internal, "max": internal_max,
                                         "submitted_on": (self.calendar.board_practical_days[-1] if class_name == "XII" else dt.date(self.year + 1, 1, 31)).isoformat(),
                                         "internal_examiner_person_id": examiners["internal"],
                                         "external_examiner": examiners.get("external"), "confidential_until_result": True})
                # one date per Board paper, whoever sits it (curriculum.X_BOARD_DAY / SENIOR_PAPER_DAY)
                date = theory_days[(X_BOARD_DAY if class_name == "X" else SENIOR_PAPER_DAY)[course]]
                if pending:
                    self.attempts.append({"id": uid("board_attempt", f"{key}:{self.year}:{course}:main"), "candidate_id": candidate_id,
                                          "entry_id": entry_id, "attempt": "main", "date": date.isoformat(), "status": "appeared",
                                          "theory_raw": None, "theory_max": theory_max,
                                          "note": "result due after the record cutoff"})
                    continue
                theory = half_up(F(proportion(key, area_of(course), self.year, f"board:{class_name}:{course}", difficulty=0.1)).limit_denominator(10 ** 6) * theory_max)
                if course == fail_subject:
                    # Fails under both readings in the theory paper alone (15% of the theory maximum keeps the total
                    # below 33 whatever the internal mark); the internal mark is the one the school submitted.
                    theory = math.floor(theory_max * F(15, 100))
                theory = self._ensure(theory, internal, theory_max, internal_max, course != fail_subject)
                attempt_id = uid("board_attempt", f"{key}:{self.year}:{course}:main")
                self.attempts.append({"id": attempt_id, "candidate_id": candidate_id, "entry_id": entry_id, "attempt": "main",
                                      "date": date.isoformat(), "status": "appeared", "theory_raw": theory, "theory_max": theory_max})
                passed = self._passed(theory, internal, theory_max, internal_max)
                total = theory + internal if theory_max + internal_max == 100 else half_up(F(theory + internal) * 100 / (theory_max + internal_max))
                subject_results.append({"course": course, "code": code, "title": title, "theory": theory, "theory_max": theory_max,
                                        "internal": internal, "internal_max": internal_max, "total": total,
                                        "grade": self.grade(total, cuts[code], passed), "result": "PASS" if passed else "FAIL",
                                        "attempt_id": attempt_id, "submission_id": submission_id})
            if pending:
                self.pending.append((key, self.year))
                continue
            status = "PASS" if all(s["result"] == "PASS" for s in subject_results) else ("COMPARTMENT" if class_name == "X" else "SUPPLEMENTARY")
            result_date = self.calendar.board["x_result" if class_name == "X" else "xii_result"]
            statement = self._statement(key, candidate_id, class_name, "main", 1, result_date, subject_results, status)
            results[key] = (candidate_id, subject_results, statement)
            self.final[(key, self.year)] = {"status": status, "result_date": result_date.isoformat(), "statement_id": statement["id"]}
        if pending:
            return
        if class_name == "X":
            self._second_opportunity(results, cuts)
        else:
            self._supplementary(results, cuts)

    def _subjects(self, key, class_name):
        courses = sorted({self.world.groups.groups[g]["course"] for g in self.world.groups.membership[(key, self.year)]
                          if self.world.groups.groups[g]["kind"] in ("section", "band")})
        if class_name == "X":
            order = ["ENG184", "HINB085", "SAN122", "MATH-IXX", "SCI086", "SST087", "IT402"]
        else:
            order = ["ENG301", "PHY042", "CHE043", "MAT041", "BIO044", "CS083", "PE048", "ACC055", "BST054", "ECO030",
                     "HIS027", "POL028", "PSY037"]
        return [c for c in order if c in courses]

    def _subject_meta(self, key, class_name, course):
        if class_name == "X":
            if course == "MATH-IXX":
                level = self.world.choices.maths_level.get(key, "standard")
                return ("041" if level == "standard" else "241", f"Mathematics {level.title()}", 80, 20)
            code, title = X_SUBJECTS[course]
            return (code, title, 50, 50) if course == "IT402" else (code, title, 80, 20)
        spec = SENIOR_SUBJECTS[course]
        from .curriculum import COURSE_TABLE
        return COURSE_TABLE[course][1], COURSE_TABLE[course][0], spec["theory"], spec["internal"]

    def _submission(self, key, class_name, course, internal_max):
        teacher_of = self.assessment.group_teacher[self.year]
        group = next(g for g in self.world.groups.membership[(key, self.year)]
                     if self.world.groups.groups[g]["course"] == course and self.world.groups.groups[g]["kind"] in ("section", "band"))
        examiners = {"internal": teacher_of.get(group)}
        floor = math.ceil(F(internal_max * 33, 100))
        if class_name == "X" and course != "IT402":
            school = self.assessment.school_x[key][course]
            ia, detail = self.assessment._ia20(school["pts"], school["components"])
            # A canonical pupil's school assessment reaches 33%: lift the weakest component records themselves.
            while ia < floor:
                weakest = min(school["components"], key=lambda n: (int(school["components"][n]["raw"] or 0), n))
                record = school["components"][weakest]
                record["raw"] = str(min(5, int(record["raw"] or 0) + 1))
                ia, detail = self.assessment._ia20(school["pts"], school["components"])
            return ia, detail, examiners
        if class_name == "X":
            components = {}
            for name, maximum in (("practical_writer", 5), ("practical_calc", 5), ("practical_base", 10), ("viva_voce", 10),
                                  ("project", 10), ("portfolio", 10)):
                components[name] = half_up(F(proportion(key, "computing", self.year, f"board:x-it:{name}", difficulty=-0.6)).limit_denominator(10 ** 6) * maximum)
            return sum(components.values()), components, examiners
        spec = SENIOR_SUBJECTS[course]
        components = {}
        if course == "MAT041":
            pts = self.assessment.school_xii[key][course]["pts"]
            best = sorted([F(r["raw"]) / 25 if r["state"] == "present" else F(0) for r in pts], reverse=True)[:2]
            components["periodic_tests_best_two"] = half_up(sum(best) / 2 * 10)
            components["mathematics_activities"] = half_up(F(proportion(key, "maths", self.year, "board:xii-maths-activities", difficulty=-0.8)).limit_denominator(10 ** 6) * 10)
        else:
            for name, maximum in spec["XII"]:
                components[name] = half_up(F(proportion(key, area_of(course), self.year, f"board:xii:{course}:{name}", difficulty=-0.8)).limit_denominator(10 ** 6) * maximum)
        while sum(components.values()) < floor:
            maxima = dict(spec["XII"]) if course != "MAT041" else {"periodic_tests_best_two": 10, "mathematics_activities": 10}
            name = min((n for n in components if components[n] < maxima[n]), key=lambda n: (components[n] / maxima[n], n))
            components[name] += 1
        if spec["external_examiner"]:
            rng = stream(f"board:examiner:{self.year}:{course}")
            examiners["external"] = {"name": f"External examiner, {rng.choice(EXTERNAL_EXAMINER_SCHOOLS)}",
                                     "appointed_by": "CBSE (simulated appointment)", "fictional": True}
        return sum(components.values()), components, examiners

    def _examiner_assignments(self):
        """XII practical/project subjects: the school's internal examiner and a CBSE-appointed external examiner per group."""
        teacher_of = self.assessment.group_teacher[self.year]
        days = self.calendar.board_practical_days
        groups = sorted((g for g in self.world.groups.groups.values() if g["session_year"] == self.year and g["class"] == "XII"
                         and g["kind"] in ("section", "band") and g["course"] in SENIOR_SUBJECTS
                         and SENIOR_SUBJECTS[g["course"]]["external_examiner"]), key=lambda g: g["key"])
        for group in groups:
            rng = stream(f"board:examiner:{self.year}:{group['course']}")
            date = days[SENIOR_EXTERNAL_DAY[group["course"]]].isoformat()  # one day per subject, none shared by a pupil
            base = {"session": session_label(self.year), "class": "XII", "course": group["course"], "group_id": group["id"],
                    "practical_date": date, "candidates": len(group["members"])}
            self.examiners.append({**base, "id": uid("board_examiner", f"{group['id']}:internal"), "role": "internal",
                                   "person_id": teacher_of.get(group["id"]), "external_name": None,
                                   "appointed_by": "the school (Principal)"})
            self.examiners.append({**base, "id": uid("board_examiner", f"{group['id']}:external"), "role": "external", "person_id": None,
                                   "external_name": f"External examiner, {rng.choice(EXTERNAL_EXAMINER_SCHOOLS)}",
                                   "appointed_by": "CBSE (simulated appointment; fictional person)"})

    @staticmethod
    def _passed(theory, internal, theory_max, internal_max):
        return (F(theory) >= F(theory_max * 33, 100) and F(internal) >= F(internal_max * 33, 100)
                and F(theory + internal) >= F((theory_max + internal_max) * 33, 100))

    def _ensure(self, theory, internal, theory_max, internal_max, canonical):
        """Canonical candidates pass under both readings; a planned failure falls below both."""
        if not canonical:
            return theory
        while not self._passed(theory, internal, theory_max, internal_max) and theory < theory_max:
            theory += 1
        return theory

    def _statement(self, key, candidate_id, class_name, attempt, version, issued, subjects, status, supersedes=None, note=None):
        pupil = self.world.population.pupils[key]
        record = {"id": uid("board_statement", f"{key}:{self.year}:{attempt}:v{version}"), "candidate_id": candidate_id,
                  "pupil_id": pupil["id"], "session": session_label(self.year), "class": class_name, "attempt": attempt,
                  "version": version, "issued_on": issued.isoformat(), "subjects": subjects, "result": status,
                  "supersedes_id": supersedes, "note": note, "label": "SIMULATED RESULT - fictional, no Board seal",
                  "recorded_at": f"{issued.isoformat()}T12:00:00+05:30"}
        self.statements.append(record)
        return record

    # -- later attempts -----------------------------------------------------------------------
    def _second_opportunity(self, results, cuts):
        days = self.calendar.board["x_second_days"]
        issued = self.calendar.board["x_second_result"]
        compartment = [k for k, (_, subjects, st) in results.items() if st["result"] == "COMPARTMENT"]
        candidates = [k for k, (_, subjects, st) in results.items() if st["result"] == "PASS"
                      and any(45 <= s["total"] <= 70 for s in subjects if s["course"] != "IT402")]
        improvement = self.rng.sample(sorted(candidates), X_SECOND_IMPROVEMENT)
        for key in sorted(improvement + compartment):
            candidate_id, subjects, first = results[key]
            if key in compartment:
                chosen = [s for s in subjects if s["result"] == "FAIL"]
                kind = "compartment"
            else:
                pool = [s for s in subjects if 45 <= s["total"] <= 70 and s["course"] != "IT402"]
                chosen = self.rng.sample(pool, min(len(pool), 1 + self.rng.below(2)))
                kind = "improvement"
            updated = []
            for subject in subjects:
                if subject not in chosen:
                    updated.append(dict(subject, attempt_used="main"))
                    continue
                theory_max, internal = subject["theory_max"], subject["internal"]
                theory = half_up(F(proportion(key, area_of(subject["course"]), self.year, f"board:x-second:{subject['course']}", difficulty=-0.2)).limit_denominator(10 ** 6) * theory_max)
                theory = self._ensure(theory, internal, theory_max, subject["internal_max"], True)
                attempt_id = uid("board_attempt", f"{key}:{self.year}:{subject['course']}:second")
                self.attempts.append({"id": attempt_id, "candidate_id": candidate_id,
                                      "entry_id": uid("board_entry", f"{key}:{self.year}:{subject['course']}"), "attempt": "second",
                                      "date": days[X_BOARD_DAY[subject["course"]]].isoformat(), "status": "appeared",
                                      "theory_raw": theory, "theory_max": theory_max, "purpose": kind})
                passed = self._passed(theory, internal, theory_max, subject["internal_max"])
                total = theory + internal
                better = total > subject["total"] or kind == "compartment"
                chosen_total, chosen_theory = (total, theory) if better else (subject["total"], subject["theory"])
                updated.append(dict(subject, theory=chosen_theory, total=chosen_total,
                                    grade=self.grade(chosen_total, cuts[subject["code"]], passed or not better),
                                    result="PASS" if (passed or not better) else "FAIL",
                                    attempt_used="second" if better else "main", second_attempt_id=attempt_id,
                                    second_attempt_total=total))
            status = "PASS" if all(s["result"] == "PASS" for s in updated) else "FAIL"
            assert status == "PASS", key
            statement = self._statement(key, candidate_id, "X", "second", 1, issued, updated, status,
                                        note="better of the two attempts counted per subject; internal assessment once")
            self.final[(key, self.year)] = {"status": "PASS", "result_date": issued.isoformat(), "statement_id": statement["id"],
                                            "second_opportunity": kind}

    def _supplementary(self, results, cuts):
        issued = self.calendar.board["xii_supplementary_result"]
        for key in sorted(k for k, (_, s, st) in results.items() if st["result"] == "SUPPLEMENTARY"):
            candidate_id, subjects, first = results[key]
            updated = []
            for subject in subjects:
                if subject["result"] == "PASS":
                    updated.append(subject)
                    continue
                theory = half_up(F(subject["theory_max"]) * F(48, 100))
                theory = self._ensure(theory, subject["internal"], subject["theory_max"], subject["internal_max"], True)
                attempt_id = uid("board_attempt", f"{key}:{self.year}:{subject['course']}:supplementary")
                self.attempts.append({"id": attempt_id, "candidate_id": candidate_id,
                                      "entry_id": uid("board_entry", f"{key}:{self.year}:{subject['course']}"),
                                      "attempt": "supplementary", "date": self.calendar.board["xii_supplementary_day"].isoformat(),
                                      "status": "appeared", "theory_raw": theory, "theory_max": subject["theory_max"]})
                total = theory + subject["internal"]
                updated.append(dict(subject, theory=theory, total=total, grade=self.grade(total, cuts[subject["code"]], True),
                                    result="PASS", attempt_used="supplementary", supplementary_attempt_id=attempt_id))
            statement = self._statement(key, candidate_id, "XII", "supplementary", 1, issued, updated, "PASS")
            self.final[(key, self.year)] = {"status": "PASS", "result_date": issued.isoformat(), "statement_id": statement["id"]}

    def _amendments(self):
        """Verification/re-evaluation: a few statements re-issued as new versions, the original kept."""
        window = self.calendar.board["amendment_window"]
        main = [s for s in self.statements if s["session"] == session_label(self.year) and s["attempt"] == "main" and s["result"] == "PASS"]
        for statement in self.rng.sample(sorted(main, key=lambda s: s["id"]), AMENDMENTS):
            subjects = [dict(s) for s in statement["subjects"]]
            target = self.rng.choice([s for s in subjects if s["theory"] + 6 <= s["theory_max"]])
            change = 2 + self.rng.below(5)
            target["theory"] += change
            target["total"] += change
            # the grade is positional, so the new total is graded again against the same cut points
            target["grade"] = self.grade(target["total"], self.cut_points[statement["class"]][target["code"]], True)
            target["amended"] = {"field": "theory", "change": change, "reason": "re-evaluation found an unmarked answer"}
            issued = window[0] + dt.timedelta(days=self.rng.below((window[1] - window[0]).days))
            key = next(k for k in self.world.population.pupils if self.world.population.pupils[k]["id"] == statement["pupil_id"])
            new = self._statement(key, statement["candidate_id"], statement["class"], "main", 2, issued, subjects, "PASS",
                                  supersedes=statement["id"], note="re-issued after verification/re-evaluation; version 1 retained")
            if self.final[(key, self.year)]["statement_id"] == statement["id"]:
                self.final[(key, self.year)]["statement_id"] = new["id"]

    def _completions(self):
        groups, pop = self.world.groups, self.world.population
        for key in sorted(k for k in pop.enrolled(self.year) if groups.enrolments[(k, self.year)]["class"] == "XII"):
            # The school course ends on 31 March; a Board result due after the record cutoff is recorded as pending.
            final = self.final.get((key, self.year)) or {"status": "PENDING", "result_date": None, "statement_id": None}
            self.completions.append({"id": uid("xii_completion", f"{key}:{self.year}"), "pupil_id": pop.pupils[key]["id"],
                                     "enrolment_id": groups.enrolments[(key, self.year)]["id"], "session": session_label(self.year),
                                     "school_course_completed_on": f"{self.year + 1}-03-31",
                                     "board_outcome": final["status"], "board_outcome_date": final["result_date"],
                                     "board_statement_id": final["statement_id"],
                                     "recorded_at": f"{final['result_date'] or f'{self.year + 1}-03-31'}T16:00:00+05:30"})
