"""School assessment for Classes III-XI and the school-side records of X and XII.

Every assessment event (periodic test, mid-year and annual paper, practical,
internal component) is defined once per teaching group, and every eligible
pupil gets an outcome with an explicit state: present (with a raw mark),
absent_approved, absent_unexcused, exempt or missing_source (resolved by a
later version). Results are recomputed from raw marks with exact fractions and
half-up rounding at each contribution and at the final total (Delhi order
717-727 s1.12), keeping the unrounded values.

Rules, by stage (assessment specification and the pinned orders):
- III-V and VI-VIII: mid-year 20 + annual 50 + internal 30 (six components of
  5); V needs 33/100 and 18/70 (mid + annual), VIII 33/100 and 13/50 (annual; 18/70 when it carries 70);
  grace at most 10 in all and 5 a subject once the paper minimum is met;
  re-examination in April scaled to 70, no grace (s8); a medically missed
  mid-year paper is ignored and the annual paper carries 70 (s10.2).
- IX: majors 30 + 50 from 80-mark papers plus internal 20 (best two of three
  periodic tests, 25 each); legacy promotion (33 a subject, 25% of the annual
  paper, compartment in at most two subjects) for 2021-22 to 2024-25; the new
  scheme (33% separately in weighted external and internal, 25% in each annual
  paper, compartment in at most three core subjects) for 2025-26.
- XI: Delhi school-year weights (70+30: 20/10 and 50/20; 80+20: 30 and 50 with
  the full-year internal 20), compartment in at most one subject.
Canonical pupils clear every hurdle; the planned retest and compartment cases
fail once and clear in April.
"""

import datetime as dt
import math
from fractions import Fraction as F

from .ability import area_of, proportion, strength
from .calendar import open_school_day, session_calendar
from .curriculum import GRADES_IX, SCHEMES, SENIOR_PAPER_DAY, SENIOR_PRACTICAL_DAY, SENIOR_SUBJECTS, XI_WEIGHTS
from .ids import uid
from .plan import CLASSES, SESSION_YEARS, STAGE_OF, after_cutoff, new_ix_scheme, session_label
from .rng import stream

PREP_SUBJECTS = ["ENG-PREP", "HIN-PREP", "MAT-PREP", "TWAU-PREP"]
MID_SUBJECTS = ["ENG-MID", "HIN-MID", "SAN-MID", "MAT-MID", "SCI-MID", "SST-MID"]
SECONDARY_ORDER = ["ENG184", "ENG-R1-IX26", "HINB085", "SAN122", "HIN-IX26", "SAN-IX26", "MATH-IXX", "MATH-IX26",
                   "SCI086", "SCI-IX26", "SST087", "SST-IX26", "VOC-IX26", "IT402"]
SENIOR_ORDER = ["ENG301", "PHY042", "CHE043", "MAT041", "BIO044", "CS083", "PE048", "ACC055", "BST054", "ECO030",
                "HIS027", "POL028", "PSY037"]
# Events a pupil sits on their date, so the day's register decides whether they were there. Evidence a teacher records
# (internal components, projects, R3 school assessment, checkpoints) is recorded whatever that day's attendance.
SITTINGS = {"periodic_test", "periodic_test_retest", "mid_year", "annual", "mid_year_theory", "annual_theory",
            "mid_year_practical", "annual_practical", "pre_board", "retest", "compartment", "written_check"}
RETESTS = {"V": 3, "VIII": 3}
COMPARTMENTS = {"IX": 2, "XI": 2}
MISSING_SOURCE_PER_SESSION = 3


def half_up(value):
    return math.floor(F(value) + F(1, 2))


def fstr(value):
    """A Fraction as a decimal string: exact when it terminates within four places, else half-up to four."""
    value = F(value)
    if value.denominator == 1:
        return str(value.numerator)
    scaled = half_up(value * 10000)
    text = f"{scaled // 10000}.{scaled % 10000:04d}".rstrip("0").rstrip(".")
    return text


def grade_ix(total):
    for floor, grade in GRADES_IX:
        if total >= floor:
            return grade
    return "E"


def pt_proportions(records):
    """Each periodic test's share: its proportion if taken, 0 for an unexcused absence; a test missed with approval
    (at the test and at its re-test) is left out, so the others carry the component (the redistribution provision)."""
    return [F(r["raw"]) / r["raw_max"] if r["state"] == "present" else F(0) for r in records if r["state"] in ("present", "absent_unexcused")]


class Assessment:
    def __init__(self, world, attendance, inclusion):
        self.world = world
        self.attendance = attendance
        self.inclusion = inclusion
        self.events = []
        self.event_index = {}
        self._grace = {}            # (pupil, year) -> {(course, kind): grace}: at most 5 a subject and 10 a pupil in a session
        self.outcomes = {year: [] for year in SESSION_YEARS}
        self.results = []
        self.promotions = []
        self.reexams = []
        self.missing_by_year = {}
        self.pending = {}  # (pupil key, year, course) -> kind: an April paper after the record cutoff, not generated
        self.missing = []
        self.group_teacher = {}
        self._inputs = {}         # (pupil, year, course) -> the records an annual result was computed from
        self.outcome_index = {}   # (pupil, event key) -> outcome record (latest version)
        self.result_index = {}    # (pupil, year, course) -> result record
        self.planned_by_year = {}  # year -> {pupil: course} planned re-examination and compartment cases

    # -- shared plumbing ---------------------------------------------------------------
    def _teachers(self, year):
        result = {}
        for unit in self.world.timetables[year].units:
            for part in unit.parts:
                if part.item[2] == "main":
                    result[part.item[0]] = self.world.timetables[year].teachers[part.teacher].person["id"]
        self.group_teacher[year] = result

    def _event(self, year, class_name, group_id, course, purpose, date, raw_max, number=None, minutes=None,
               scheme=None, scope=None, contributes=None, sections=None):
        key = f"{year}:{class_name}:{group_id}:{course}:{purpose}:{number or 0}"
        if key in self.event_index:
            # One sitting per group: several pupils re-taking the same test share one event.
            return self.event_index[key]
        event = {"id": uid("assessment_event", key), "key": key, "session": session_label(year), "class": class_name,
                 "course": course, "purpose": purpose, "number": number, "date": date.isoformat() if date else None,
                 "raw_max": raw_max, "duration_minutes": minutes, "scheme_key": scheme, "syllabus_scope": scope,
                 "contributes": contributes, "group_id": group_id, "sections": sections,
                 "assessor_person_id": self.group_teacher[year].get(group_id),
                 "calculation_version": SCHEMES.get(scheme, {}).get("calculation_version") if scheme in SCHEMES else scheme}
        self.events.append(event)
        self.event_index[key] = event
        return event

    def _outcome(self, year, event, pupil_key, raw=None, state=None, area=None, difficulty=0.0, components=None,
                 note=None, version=1, supersedes=None, recorded=None):
        pupil = self.world.population.pupils[pupil_key]
        enrolment = self.world.groups.enrolments[(pupil_key, year)]
        date = dt.date.fromisoformat(event["date"]) if event["date"] else None
        if state is None:
            sitting = date and event["purpose"] in SITTINGS
            status = self.attendance.assessment_day_status.get((pupil_key, date)) if sitting else None
            state = status or "present"
        if state == "present" and raw is None:
            supported = pupil_key in self.inclusion.needs
            share = proportion(pupil_key, area or area_of(event["course"]), year, event["key"], supported, difficulty)
            raw = max(0, min(event["raw_max"], half_up(F(share).limit_denominator(10 ** 6) * event["raw_max"])))
        accommodations = [a["id"] for a in self.inclusion.accommodations_for(pupil_key, year)] if pupil_key in self.inclusion.needs else []
        record = {"id": uid("assessment_outcome", f"{event['key']}:{pupil_key}:v{version}"), "event_id": event["id"],
                  "pupil_id": pupil["id"], "enrolment_id": enrolment["id"], "session": session_label(year),
                  "class": event["class"], "course": event["course"], "purpose": event["purpose"],
                  "state": state, "raw": str(raw) if state == "present" else None, "raw_max": event["raw_max"],
                  "components": components, "version": version, "supersedes_id": supersedes,
                  "recorded_by_person_id": event["assessor_person_id"],
                  "effective_date": event["date"], "recorded_at": recorded or (f"{event['date']}T15:00:00+05:30" if event["date"] else None),
                  "accommodation_ids": accommodations if event["purpose"] in ("mid_year", "annual", "pre_board", "retest", "compartment") else [],
                  "note": note}
        self.outcomes[year].append(record)
        self.outcome_index[(pupil_key, event["key"])] = record
        return record

    @staticmethod
    def _retest_day(calendar, stage, event):
        """A missed periodic test's re-test: the open weekday after the series in the test's own place in it
        (calendar.pt_retest_days), so re-tests never meet another test or each other."""
        series = (stage, event["number"])
        return calendar.pt_retest_days[series][calendar.pt_days[series].index(dt.date.fromisoformat(event["date"]))]

    @staticmethod
    def raw(record):
        return F(record["raw"]) if record and record["state"] == "present" else None

    def _attendance_percent(self, key, year, scope="to_annual"):
        counts = self.attendance.summaries[(key, year)][scope]
        total = sum(counts.values())
        attended = counts["present"] + counts["exempt"]
        return F(attended * 100, total) if total else F(0)

    def build(self):
        for year in SESSION_YEARS:
            self._teachers(year)
            calendar = session_calendar(year)
            self._planned = self._plan_cases(year)
            self.planned_by_year[year] = self._planned
            for class_name in CLASSES[CLASSES.index("III"):]:
                stage = STAGE_OF[class_name]
                if stage in ("preparatory", "middle"):
                    self._elementary(year, calendar, class_name)
                elif class_name == "IX":
                    self._secondary_ix(year, calendar)
                elif class_name == "X":
                    self._school_x(year, calendar)
                elif class_name == "XI":
                    self._senior_xi(year, calendar)
                else:
                    self._school_xii(year, calendar)
        return self

    def _plan_cases(self, year):
        """Pick this session's retest and compartment pupils (one failing subject each) and missing mark sheets."""
        pop, groups = self.world.population, self.world.groups
        planned = {}
        rng = stream(f"assessment:planned:{year}")
        absent = {(a["pupil_key"], a["session_year"]) for a in self.attendance.exam_absences}
        condoned = {c["pupil_key"] for c in self.attendance.condonations}
        for class_name, count in list(RETESTS.items()) + list(COMPARTMENTS.items()):
            members = [k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] == class_name
                       and (k, year) not in absent and k not in condoned]
            ranked = sorted(members, key=lambda k: (strength(k, "maths", year), k))[15:60]
            for key in rng.sample(ranked, count):
                subjects = self._assessed_subjects(key, year, class_name)
                planned[key] = rng.choice(subjects)
        self.missing_cases = []
        pool = [k for k in pop.enrolled(year) if CLASSES.index(groups.enrolments[(k, year)]["class"]) in range(5, 12)
                and k not in planned and (k, year) not in absent]
        for key in rng.sample(pool, MISSING_SOURCE_PER_SESSION):
            self.missing_cases.append(key)
        self.missing_by_year[year] = self.missing_cases  # each session's own cases (reports exclude them per session)
        return planned

    def _assessed_subjects(self, key, year, class_name):
        stage = STAGE_OF[class_name]
        if stage == "preparatory":
            return PREP_SUBJECTS
        if stage == "middle":
            return MID_SUBJECTS
        courses = sorted({self.world.groups.groups[g]["course"] for g in self.world.groups.membership[(key, year)]
                          if self.world.groups.groups[g]["kind"] != "practical_batch"})
        if class_name == "IX":
            core = [c for c in courses if c in SECONDARY_ORDER and c not in ("IT402", "VOC-IX26")]
            return [c for c in core if not (c in ("HIN-IX26", "SAN-IX26") and self._role(key, year, c) == "R3")]
        return [c for c in courses if c in SENIOR_SUBJECTS]

    def _role(self, key, year, course):
        for gid in self.world.groups.membership[(key, year)]:
            group = self.world.groups.groups[gid]
            if group["course"] == course and group["kind"] != "practical_batch":
                return group["role"]
        return None

    def _group_of(self, key, year, course):
        for gid in self.world.groups.membership[(key, year)]:
            group = self.world.groups.groups[gid]
            if group["course"] == course and group["kind"] in ("section", "band"):
                return gid
        raise KeyError((key, year, course))

    def _course_groups(self, year, class_name, course):
        """Teaching groups of a Class carrying a course, with their members."""
        groups = [g for g in self.world.groups.groups.values() if g["session_year"] == year and g["class"] == class_name
                  and g["course"] == course and g["kind"] in ("section", "band")]
        return sorted(groups, key=lambda g: g["key"])

    # -- III-VIII ---------------------------------------------------------------------------
    def _elementary(self, year, calendar, class_name):
        stage = STAGE_OF[class_name]
        subjects = PREP_SUBJECTS if stage == "preparatory" else MID_SUBJECTS
        scheme_key = "elem-iii-v" if stage == "preparatory" else "elem-vi-viii"
        scheme = SCHEMES[scheme_key]
        paper = scheme["paper_max"]
        absences = {(a["pupil_key"], a["date"]): a for a in self.attendance.exam_absences if a["session_year"] == year}
        for index, course in enumerate(subjects):
            for group in self._course_groups(year, class_name, course):
                gid = group["id"]
                pts = [self._event(year, class_name, gid, course, "periodic_test", calendar.pt_days[("III-VIII", n)][index],
                                   scheme["pt_max"], number=n, minutes=80, scheme=scheme_key, scope="units taught to date")
                       for n in (1, 2)]
                mid = self._event(year, class_name, gid, course, "mid_year", calendar.mid_year_days[index], paper,
                                  minutes=scheme["paper_minutes"], scheme=scheme_key, scope="Term I syllabus", contributes=20)
                annual = self._event(year, class_name, gid, course, "annual", calendar.annual_days[index], paper,
                                     minutes=scheme["paper_minutes"], scheme=scheme_key, scope=scheme["annual_scope"], contributes=50)
                components = {name: self._event(year, class_name, gid, course, f"internal:{name}",
                                                open_school_day(dt.date(year + 1, 2, 14)), maximum, scheme=scheme_key,
                                                scope="evidence over the session", contributes=maximum)
                              for name, maximum in scheme["internal"] if name not in ("attendance", "periodic_tests")}
                for key in group["members"]:
                    self._elementary_pupil(year, calendar, class_name, course, scheme_key, key, pts, mid, annual, components, absences)

    def _elementary_pupil(self, year, calendar, class_name, course, scheme_key, key, pts, mid, annual, components, absences):
        scheme = SCHEMES[scheme_key]
        paper = scheme["paper_max"]
        planned = self._planned.get(key) == course
        pt_records = []
        for event in pts:
            record = self._outcome(year, event, key)
            if record["state"] == "absent_approved":
                # School-level re-test in the days after the series (Delhi rules for periodic tests).
                retest = self._event(year, class_name, event["group_id"], course, "periodic_test_retest",
                                     self._retest_day(calendar, "III-VIII", event), event["raw_max"],
                                     number=event["number"], minutes=80, scheme=scheme_key, scope="same test pattern")
                record = self._outcome(year, retest, key)
            pt_records.append(record)
        mid_state = None
        absence = absences.get((key, dt.date.fromisoformat(mid["date"])))
        if absence:
            mid_state = "absent_approved" if absence["kind"] == "medical" else "exempt"
        # A planned re-examination pupil struggles in that subject all year: a weak mid-year paper too.
        mid_raw = math.floor(F(3, 10) * paper) if planned and class_name == "V" else None
        mid_record = self._outcome(year, mid, key, state=mid_state, raw=mid_raw)
        if key in self.missing_cases and course == scheme_course_first(scheme_key) and mid_record["state"] == "present":
            mid_record = self._missing_then_found(year, mid, key, mid_record)
        annual_absence = absences.get((key, dt.date.fromisoformat(annual["date"])))
        annual_state = "absent_approved" if annual_absence else None
        annual_raw = None
        if planned:
            # The planned re-examination case: an annual paper below the paper minimum, so grace cannot apply.
            if class_name == "V":
                mid_c = half_up((self.raw(mid_record) or F(0)) / paper * 20)
                allowed = max(0, 16 - mid_c)
                annual_raw = math.floor(F(allowed, 50) * paper)
            else:
                annual_raw = math.floor(F(10, 50) * paper)
        annual_record = self._outcome(year, annual, key, state=annual_state, raw=annual_raw)
        comp_records = {name: self._outcome(year, event, key, area=area_of(course), difficulty=-0.6)
                        for name, event in components.items()}
        self._inputs[(key, year, course)] = (pt_records, mid_record, annual_record, comp_records)
        if annual_record["state"] != "present":
            # Annual paper missed with a medical certificate: sat with the re-examination candidates (s10.3-10.4).
            self._annual_missed_elementary(year, calendar, class_name, course, scheme_key, key, pt_records, mid_record,
                                           annual_record, comp_records)
            return
        result = self._elementary_result(year, class_name, course, scheme_key, key, pt_records, mid_record, annual_record, comp_records)
        if class_name in ("V", "VIII") and not planned:
            result = self._ensure_elementary_pass(year, class_name, course, scheme_key, key, pt_records, mid_record,
                                                  annual_record, comp_records, result)
        self.result_index[(key, year, course)] = result

    def _annual_missed_elementary(self, year, calendar, class_name, course, scheme_key, key, pts, mid, annual, comps):
        if after_cutoff(calendar.retest_days[2]):
            self._pending_april(year, class_name, course, key, "annual_paper_missed_medical")
            return
        scheme = SCHEMES[scheme_key]
        event = self._event(year, class_name, self._group_of(key, year, course),
                            course, "retest", calendar.retest_days[2], scheme["paper_max"], minutes=scheme["paper_minutes"],
                            scheme=scheme_key, scope="annual paper pattern, sat with the re-examination candidates", contributes=70)
        record = self._outcome(year, event, key)
        for _ in range(80):
            result = self._elementary_result(year, class_name, course, scheme_key, key, pts, mid, annual, comps, retest=record)
            if result["status"] != "fail":
                break
            self.results.remove(result)
            record["raw"] = str(min(scheme["paper_max"], int(record["raw"]) + 1))
        result["notes"].append("annual paper missed with a medical certificate; sat in April with the re-examination candidates")
        self.result_index[(key, year, course)] = result
        self.reexams.append({"id": uid("reexamination", f"{key}:{year}:{course}"), "pupil_key": key, "session_year": year,
                             "class": class_name, "course": course, "kind": "annual_paper_missed_medical",
                             "first_result_id": None, "event_id": event["id"], "date": calendar.retest_days[2].isoformat(),
                             "second_result_id": result["id"], "outcome": "cleared", "grace_allowed": False})

    def _pending_april(self, year, class_name, course, key, kind, first_result=None):
        """An April paper that falls after the record cutoff: the case is recorded as due, with no sitting or result."""
        self.pending[(key, year, course)] = kind
        self.reexams.append({"id": uid("reexamination", f"{key}:{year}:{course}"), "pupil_key": key, "session_year": year,
                             "class": class_name, "course": course, "kind": kind,
                             "first_result_id": first_result["id"] if first_result else None, "event_id": None, "date": None,
                             "second_result_id": None, "outcome": "pending", "grace_allowed": False,
                             "note": "the April paper falls after the record cutoff"})

    def _grace_allowance(self, key, year, course):
        used = sum(g for (c, _), g in self._grace.get((key, year), {}).items() if c != course)
        return max(0, min(5, 10 - used))

    def _record_grace(self, key, year, result):
        self._grace.setdefault((key, year), {})[(result["course"], result["kind"])] = result["grace"]

    def _medical_april(self, year, class_name, course, key, event, result):
        """An IX or XI annual paper missed with a medical certificate and sat in April: the same record as in III-VIII,
        so the report's pending result gets its supplement and the open fact its resolution."""
        self.reexams.append({"id": uid("reexamination", f"{key}:{year}:{course}"), "pupil_key": key, "session_year": year,
                             "class": class_name, "course": course, "kind": "annual_paper_missed_medical",
                             "first_result_id": None, "event_id": event["id"], "date": event["date"],
                             "second_result_id": result["id"], "outcome": "cleared", "grace_allowed": False})

    def _missing_then_found(self, year, event, key, record):
        """A mark sheet page missing at entry, found and entered before the report (two versions kept)."""
        self.outcomes[year].remove(record)
        missing = self._outcome(year, event, key, state="missing_source", note="mark-sheet page missing at entry")
        found_on = open_school_day(dt.date.fromisoformat(event["date"]) + dt.timedelta(days=5))
        resolved = self._outcome(year, event, key, raw=int(record["raw"]), state="present", version=2, supersedes=missing["id"],
                                 note="answer book located in the examination store; mark entered",
                                 recorded=f"{found_on.isoformat()}T12:00:00+05:30")
        self.missing.append({"id": uid("missing_source", f"{event['key']}:{key}"), "pupil_key": key, "session_year": year,
                             "event_id": event["id"], "outcome_v1_id": missing["id"], "outcome_v2_id": resolved["id"],
                             "noticed_on": event["date"], "resolved_on": found_on.isoformat(),
                             "resolution": "answer book found; mark entered by the subject teacher and checked by the Class teacher"})
        return resolved

    def _elementary_result(self, year, class_name, course, scheme_key, key, pts, mid, annual, comps, retest=None):
        scheme = SCHEMES[scheme_key]
        paper = scheme["paper_max"]
        attendance_percent = self._attendance_percent(key, year)
        band_marks = next(m for floor, m in [(96, 5), (91, 4), (86, 3), (81, 2), (76, 1), (0, 0)] if half_up(attendance_percent) >= floor)
        pt_shares = pt_proportions(pts)
        pt_component = sum(pt_shares) / len(pt_shares) * 5 if pt_shares else F(0)
        internal_unrounded = {"attendance": F(band_marks), "periodic_tests": pt_component}
        for name, record in comps.items():
            internal_unrounded[name] = self.raw(record) or F(0)
        internal = sum(half_up(v) for v in internal_unrounded.values())
        notes = []
        mid_raw = self.raw(mid)
        annual_record = retest or annual
        annual_raw = self.raw(annual_record)
        if mid["state"] in ("absent_approved", "exempt"):
            # Mid-year ignored: the annual paper carries 70 (Delhi s10.2).
            mid_c_unrounded = F(0)
            annual_c_unrounded = annual_raw / paper * 70 if annual_raw is not None else F(0)
            notes.append("mid-year paper missed with approval: annual paper carries 70")
        else:
            mid_c_unrounded = (mid_raw or F(0)) / paper * 20
            annual_c_unrounded = (annual_raw / paper * (70 if retest else 50)) if annual_raw is not None else F(0)
        mid_c, annual_c = half_up(mid_c_unrounded), half_up(annual_c_unrounded)
        if retest:
            mid_c, mid_c_unrounded = 0, F(0)
            notes.append("re-examination: paper scaled to 70, internal 30 carried forward, no grace")
        total = mid_c + annual_c + internal
        status, grace = "recorded", 0
        carries_70 = bool(retest) or mid["state"] in ("absent_approved", "exempt")
        if class_name == "V":
            minimum_ok = mid_c + annual_c >= 18
            status = "pass" if total >= 33 and minimum_ok else "fail"
        elif class_name == "VIII":
            # 13 of the annual paper's 50; 18 when it carries 70 (a re-examination, or a mid-year paper missed with approval)
            minimum_ok = annual_c >= (18 if carries_70 else 13)
            status = "pass" if total >= 33 and minimum_ok else "fail"
        if status == "fail" and not retest and class_name in ("V", "VIII") and minimum_ok and 33 - total <= self._grace_allowance(key, year, course):
            grace, status = 33 - total, "pass_with_grace"
        contributions = {"mid_year": {"unrounded": fstr(mid_c_unrounded), "rounded": mid_c, "max": 0 if carries_70 else 20},
                         "annual": {"unrounded": fstr(annual_c_unrounded), "rounded": annual_c, "max": 70 if carries_70 else 50},
                         "internal": {"rounded": internal, "max": 30,
                                      "components": {k: {"unrounded": fstr(v), "rounded": half_up(v)} for k, v in internal_unrounded.items()}}}
        result = {"id": uid("subject_result", f"{key}:{year}:{course}" + (":retest" if retest else "")), "pupil_key": key,
                  "session": session_label(year), "class": class_name, "course": course, "scheme_key": scheme_key,
                  "calculation_version": scheme["calculation_version"], "contributions": contributions,
                  "total": total + grace, "total_before_grace": total, "grace": grace, "total_max": 100,
                  "attendance_percent": fstr(attendance_percent), "status": status, "grade": None,
                  "outcome_ids": [r["id"] for r in pts + [mid, annual_record] + list(comps.values())],
                  "notes": notes, "kind": "re_examination" if retest else "annual",
                  "result_date": (open_school_day(session_calendar(year).retest_days[0] + dt.timedelta(days=4)) if retest
                                  else session_calendar(year).report_dates["annual"]).isoformat()}
        self.results.append(result)
        self._record_grace(key, year, result)
        return result

    def _ensure_elementary_pass(self, year, class_name, course, scheme_key, key, pts, mid, annual, comps, result):
        """Canonical V/VIII pupils pass: raise a weak annual paper to the minimum (grace may still apply)."""
        attempts = 0
        while result["status"] == "fail" and attempts < 60 and annual["state"] == "present":
            attempts += 1
            self.results.remove(result)
            annual["raw"] = str(min(annual["raw_max"], int(annual["raw"]) + 1))
            result = self._elementary_result(year, class_name, course, scheme_key, key, pts, mid, annual, comps)
        if result["status"] == "fail":
            raise RuntimeError(f"Could not make {key} pass {course} in {year}")
        return result

    # -- IX ------------------------------------------------------------------------------------
    def _secondary_ix(self, year, calendar):
        new = new_ix_scheme(year)
        absences = {(a["pupil_key"], a["date"]): a for a in self.attendance.exam_absences if a["session_year"] == year}
        majors = (["ENG-R1-IX26", "LANG-R2", "MATH-IX26", "SCI-IX26", "SST-IX26"] if new
                  else ["ENG184", "LANG", "MATH-IXX", "SCI086", "SST087"])
        for index, course_or_band in enumerate(majors):
            courses = ["HIN-IX26", "SAN-IX26"] if course_or_band == "LANG-R2" else (["HINB085", "SAN122"] if course_or_band == "LANG" else [course_or_band])
            for course in courses:
                for group in self._course_groups(year, "IX", course):
                    if group["role"] == "R3":
                        continue
                    self._major(year, calendar, "IX", course, group, index, absences)
        for group in self._course_groups(year, "IX", "IT402"):
            self._it_ix(year, calendar, group)
        if new:
            for group in self._course_groups(year, "IX", "VOC-IX26"):
                self._vocational(year, calendar, group)
            for course in ("HIN-IX26", "SAN-IX26"):
                for group in self._course_groups(year, "IX", course):
                    if group["role"] == "R3":
                        self._r3(year, calendar, group)
            for group in self._course_groups(year, "IX", "ARTED-IX26"):
                self._component_course(year, calendar, group, "art-ix26")
            for group in self._course_groups(year, "IX", "PEWB-IX26"):
                self._component_course(year, calendar, group, "pewb-ix26")
        self._promote_ix(year, new)

    def _major(self, year, calendar, class_name, course, group, index, absences, board=False):
        scheme = SCHEMES["sec-major"]
        gid = group["id"]
        pts = [self._event(year, class_name, gid, course, "periodic_test", calendar.pt_days[("IX-X", n)][index], 25,
                           number=n, minutes=60, scheme="sec-major", scope="units taught to date") for n in (1, 2, 3)]
        mid = self._event(year, class_name, gid, course, "mid_year", calendar.mid_year_days[index], 80, minutes=180,
                          scheme="sec-major", scope="Term I syllabus", contributes=None if board else 30)
        annual = None if board else self._event(year, class_name, gid, course, "annual", calendar.annual_days[index], 80,
                                                 minutes=180, scheme="sec-major", scope="whole year's syllabus", contributes=50)
        comps = {name: self._event(year, class_name, gid, course, f"internal:{name}", open_school_day(dt.date(year + 1, 1, 24)), 5,
                                   scheme="sec-major", scope="evidence over the session", contributes=5)
                 for name, _ in scheme["internal"] if name != "periodic_tests"}
        pre = [self._event(year, class_name, gid, course, "pre_board", calendar.preboard_days[n][index], 80, number=n,
                           minutes=180, scheme="sec-major", scope="whole syllabus (school practice, not a Board result)")
               for n in (1, 2)] if board else []
        for key in group["members"]:
            pt_records = []
            for event in pts:
                record = self._outcome(year, event, key)
                if record["state"] == "absent_approved":
                    retest = self._event(year, class_name, gid, course, "periodic_test_retest",
                                         self._retest_day(calendar, "IX-X", event), 25, number=event["number"],
                                         minutes=60, scheme="sec-major", scope="same test pattern")
                    record = self._outcome(year, retest, key)
                pt_records.append(record)
            absence = absences.get((key, dt.date.fromisoformat(mid["date"])))
            mid_state = ("absent_approved" if absence["kind"] == "medical" else "exempt") if absence else None
            mid_record = self._outcome(year, mid, key, state=mid_state)
            if key in self.missing_cases and index == 0 and mid_record["state"] == "present" and not board:
                mid_record = self._missing_then_found(year, mid, key, mid_record)
            comp_records = {name: self._outcome(year, event, key, area=area_of(course), difficulty=-0.6) for name, event in comps.items()}
            for event in pre:
                self._outcome(year, event, key)
            if board:
                self.school_x.setdefault(key, {})[course] = {"pts": pt_records, "mid": mid_record, "components": comp_records}
                continue
            annual_raw = None
            if self._planned.get(key) == course:
                annual_raw = 14  # below 25% of 80: the planned compartment case
            annual_absence = absences.get((key, dt.date.fromisoformat(annual["date"])))
            annual_record = self._outcome(year, annual, key, raw=annual_raw,
                                          state="absent_approved" if annual_absence else None)
            self._inputs[(key, year, course)] = (pt_records, mid_record, annual_record, comp_records)
            if annual_record["state"] != "present" and after_cutoff(calendar.retest_days[5]):
                self._pending_april(year, class_name, course, key, "annual_paper_missed_medical")
                continue
            if annual_record["state"] != "present":
                # Sat with the compartment candidates in April under the compartment rules (Delhi rule 17(d)-(e)).
                event = self._event(year, class_name, gid, course, "compartment", calendar.retest_days[5], 80, minutes=180,
                                    scheme="sec-major", scope="annual paper missed with a medical certificate", contributes=50)
                record = self._outcome(year, event, key, difficulty=-0.3)
                result = self._sec_result(year, class_name, course, key, pt_records, mid_record, annual_record, comp_records,
                                          compartment=record, ensure=True)
                result["notes"].append("annual paper missed with a medical certificate; sat in April with the compartment candidates")
                self._medical_april(year, class_name, course, key, event, result)
                continue
            self._sec_result(year, class_name, course, key, pt_records, mid_record, annual_record, comp_records)

    def _ia20(self, pt_records, comp_records):
        shares = sorted(pt_proportions(pt_records), reverse=True)[:2]
        pt = sum(shares) / len(shares) * 5 if shares else F(0)
        unrounded = {"periodic_tests_best_two": pt}
        for name, record in comp_records.items():
            unrounded[name] = self.raw(record) or F(0)
        return sum(half_up(v) for v in unrounded.values()), {k: {"unrounded": fstr(v), "rounded": half_up(v)} for k, v in unrounded.items()}

    def _sec_result(self, year, class_name, course, key, pts, mid, annual, comps, compartment=None, ensure=False):
        """Compute an IX subject result; canonical pupils (not planned cases) are lifted to a pass."""
        must_pass = ensure or (not compartment and self._planned.get(key) != course)
        for _ in range(120):
            result = self._sec_result_once(year, class_name, course, key, pts, mid, annual, comps, compartment)
            target = compartment or annual
            new = new_ix_scheme(year) and class_name == "IX"
            internal_short = new and result["contributions"]["internal"]["rounded"] < 7
            if result["status"] != "fail" or not (must_pass or (internal_short and not compartment)):
                break
            if internal_short:
                name = sorted(comps)[0] if comps else None
                weakest = min(comps, key=lambda n: (int(comps[n]["raw"] or 0), n))
                comps[weakest]["raw"] = str(min(5, int(comps[weakest]["raw"] or 0) + 1))
            else:
                target["raw"] = str(min(80, int(target["raw"]) + 1))
        self.results.append(result)
        self._record_grace(key, year, result)
        self.result_index[(key, year, course)] = result
        return result

    def _sec_result_once(self, year, class_name, course, key, pts, mid, annual, comps, compartment=None):
        internal, internal_detail = self._ia20(pts, comps)
        notes = []
        annual_record = compartment or annual
        annual_raw = self.raw(annual_record)
        mid_missed = mid["state"] in ("absent_approved", "exempt")
        if mid_missed:
            mid_u, annual_u = F(0), (annual_raw or F(0)) / 80 * 80
            notes.append("mid-year paper missed with approval: promotion on the annual paper (Delhi rule 17(c))")
        else:
            mid_u, annual_u = (self.raw(mid) or F(0)) / 80 * 30, (annual_raw or F(0)) / 80 * 50
        mid_c, annual_c = half_up(mid_u), half_up(annual_u)
        external = mid_c + annual_c
        total = external + internal
        annual_minimum = annual_raw is not None and annual_raw >= 20
        new = new_ix_scheme(year) and class_name == "IX"
        if new:
            passed = F(external) >= F(80 * 33, 100) and F(internal) >= F(20 * 33, 100) and annual_minimum
        else:
            passed = total >= 33 and annual_minimum
        status, grace = ("pass" if passed else "fail"), 0
        if not passed and annual_minimum and not compartment:
            needed = (max(0, math.ceil(F(80 * 33, 100)) - external) if new else 33 - total)
            internal_ok = (not new) or F(internal) >= F(20 * 33, 100)
            if 0 < needed <= self._grace_allowance(key, year, course) and internal_ok:
                grace, status = needed, "pass_with_grace"
        result = {"id": uid("subject_result", f"{key}:{year}:{course}" + (":compartment" if compartment else "")),
                  "pupil_key": key, "session": session_label(year), "class": class_name, "course": course,
                  "scheme_key": "sec-major", "calculation_version": SCHEMES["sec-major"]["calculation_version"] + (":new-ix" if new else ""),
                  "contributions": {"mid_year": {"unrounded": fstr(mid_u), "rounded": mid_c, "max": 0 if mid_missed else 30},
                                    "annual": {"unrounded": fstr(annual_u), "rounded": annual_c, "max": 80 if mid_missed else 50},
                                    "internal": {"rounded": internal, "max": 20, "components": internal_detail}},
                  "external_weighted": external, "total": total + grace, "total_before_grace": total, "grace": grace,
                  "total_max": 100, "status": status, "grade": grade_ix(total + grace) if class_name == "IX" else None,
                  "annual_paper_raw": str(annual_raw) if annual_raw is not None else None, "notes": notes,
                  "outcome_ids": [r["id"] for r in pts + [mid, annual_record] + list(comps.values())],
                  "kind": "compartment" if compartment else "annual",
                  "result_date": (session_calendar(year).retest_days[5] if compartment else session_calendar(year).report_dates["annual"]).isoformat()}
        return result

    def _it_ix(self, year, calendar, group):
        scheme = SCHEMES["it402-ix"]
        gid = group["id"]
        events = {
            "mid_theory": self._event(year, "IX", gid, "IT402", "mid_year_theory", calendar.mid_year_days[5], 50, minutes=120, scheme="it402-ix", contributes=20),
            "mid_practical": self._event(year, "IX", gid, "IT402", "mid_year_practical", calendar.mid_year_days[6], 50, minutes=180, scheme="it402-ix", contributes=20),
            "annual_theory": self._event(year, "IX", gid, "IT402", "annual_theory", calendar.annual_days[5], 50, minutes=120, scheme="it402-ix", contributes=30),
            "annual_practical": self._event(year, "IX", gid, "IT402", "annual_practical", calendar.annual_days[6], 50, minutes=180, scheme="it402-ix", contributes=30),
        }
        for key in group["members"]:
            records = {}
            for name, event in events.items():
                if "practical" in name:
                    parts = {c: half_up(F(proportion(key, "computing", year, f"{event['key']}:{c}", difficulty=-0.4)).limit_denominator(10 ** 6) * m)
                             for c, m in scheme["practical_components"]}
                    records[name] = self._outcome(year, event, key, raw=sum(parts.values()), components=parts)
                else:
                    records[name] = self._outcome(year, event, key)
            theory = half_up(self.raw(records["mid_theory"]) / 50 * 20) + half_up(self.raw(records["annual_theory"]) / 50 * 30)
            practical = half_up(self.raw(records["mid_practical"]) / 50 * 20) + half_up(self.raw(records["annual_practical"]) / 50 * 30)
            for _ in range(60):
                if theory >= 17 and practical >= 17:
                    break
                records["annual_theory"]["raw"] = str(min(50, int(records["annual_theory"]["raw"]) + 1))
                theory = half_up(self.raw(records["mid_theory"]) / 50 * 20) + half_up(self.raw(records["annual_theory"]) / 50 * 30)
            result = {"id": uid("subject_result", f"{key}:{year}:IT402"), "pupil_key": key, "session": session_label(year),
                      "class": "IX", "course": "IT402", "scheme_key": "it402-ix", "calculation_version": scheme["calculation_version"],
                      "contributions": {"theory": {"rounded": theory, "max": 50}, "practical": {"rounded": practical, "max": 50}},
                      "total": theory + practical, "total_before_grace": theory + practical, "grace": 0, "total_max": 100,
                      "status": "pass", "grade": grade_ix(theory + practical), "notes": ["33% in theory and practical separately"],
                      "outcome_ids": [r["id"] for r in records.values()], "kind": "annual",
                      "result_date": calendar.report_dates["annual"].isoformat()}
            self.results.append(result)
            self.result_index[(key, year, "IT402")] = result

    def _vocational(self, year, calendar, group):
        scheme = SCHEMES["voc-ix26"]
        gid = group["id"]
        mid = self._event(year, "IX", gid, "VOC-IX26", "written_check", calendar.mid_year_check_day, 25, number=1, minutes=60, scheme="voc-ix26", contributes=10)
        annual = self._event(year, "IX", gid, "VOC-IX26", "written_check", calendar.annual_days[7], 25, number=2, minutes=60, scheme="voc-ix26", contributes=15)
        projects = [self._event(year, "IX", gid, "VOC-IX26", "project", d, 75, number=n, scheme="voc-ix26",
                                scope=["work with life forms", "work with materials and machines", "human services"][n - 1])
                    for n, d in ((1, open_school_day(dt.date(year, 8, 22))), (2, open_school_day(dt.date(year, 11, 28))), (3, open_school_day(dt.date(year + 1, 2, 13))))]
        for key in group["members"]:
            m = self._outcome(year, mid, key)
            a = self._outcome(year, annual, key)
            project_records = []
            for event in projects:
                parts = {c: half_up(F(proportion(key, "computing", year, f"{event['key']}:{c}", difficulty=-0.5)).limit_denominator(10 ** 6) * mx)
                         for c, mx in scheme["components"] if c != "written"}
                project_records.append(self._outcome(year, event, key, raw=sum(parts.values()), components=parts))
            for _ in range(40):
                if self.raw(a) >= 7:
                    break
                a["raw"] = str(int(a["raw"]) + 1)
            written_u = self.raw(m) / 25 * 10 + self.raw(a) / 25 * 15
            practical_u = sum(self.raw(r) / 75 for r in project_records) / 3 * 75
            written, practical = half_up(written_u), half_up(practical_u)
            for _ in range(40):
                if written >= 9:
                    break
                a["raw"] = str(min(25, int(a["raw"]) + 1))
                written_u = self.raw(m) / 25 * 10 + self.raw(a) / 25 * 15
                written = half_up(written_u)
            result = {"id": uid("subject_result", f"{key}:{year}:VOC-IX26"), "pupil_key": key, "session": session_label(year),
                      "class": "IX", "course": "VOC-IX26", "scheme_key": "voc-ix26", "calculation_version": scheme["calculation_version"],
                      "contributions": {"written": {"unrounded": fstr(written_u), "rounded": written, "max": 25},
                                        "practical": {"unrounded": fstr(practical_u), "rounded": practical, "max": 75}},
                      "external_weighted": written, "total": written + practical, "total_before_grace": written + practical,
                      "grace": 0, "total_max": 100, "status": "pass", "grade": grade_ix(written + practical),
                      "annual_paper_raw": a["raw"], "notes": ["school adoption of the NCERT suggested rubric; term split 40/60 is a NextGen choice"],
                      "outcome_ids": [r["id"] for r in [m, a] + project_records], "kind": "annual",
                      "result_date": calendar.report_dates["annual"].isoformat()}
            self.results.append(result)
            self.result_index[(key, year, "VOC-IX26")] = result

    def _r3(self, year, calendar, group):
        scheme = SCHEMES["r3-ix26"]
        events = {name: self._event(year, "IX", group["id"], group["course"], f"r3:{name}", open_school_day(dt.date(year + 1, 2, 20)), maximum,
                                    scheme="r3-ix26", scope="R3 school assessment", contributes=maximum)
                  for name, maximum in scheme["components"]}
        area = "hindi" if group["course"] == "HIN-IX26" else "sanskrit"
        for key in group["members"]:
            records = {name: self._outcome(year, event, key, area=area, difficulty=0.2) for name, event in events.items()}
            total = sum(int(r["raw"]) for r in records.values())
            result = {"id": uid("subject_result", f"{key}:{year}:{group['course']}:R3"), "pupil_key": key,
                      "session": session_label(year), "class": "IX", "course": group["course"], "role": "R3",
                      "scheme_key": "r3-ix26", "calculation_version": scheme["calculation_version"],
                      "contributions": {name: {"rounded": int(r["raw"]), "max": e["raw_max"]} for (name, r), e in zip(records.items(), events.values())},
                      "total": total, "total_before_grace": total, "grace": 0, "total_max": 100,
                      "status": "qualified" if total >= 33 else "not_yet_qualified", "grade": grade_ix(total),
                      "notes": ["R3 non-qualification does not prevent promotion; support continues into X"] if total < 33 else [],
                      "outcome_ids": [r["id"] for r in records.values()], "kind": "annual",
                      "result_date": calendar.report_dates["annual"].isoformat()}
            self.results.append(result)
            self.result_index[(key, year, f"{group['course']}:R3")] = result

    def _component_course(self, year, calendar, group, scheme_key):
        scheme = SCHEMES[scheme_key]
        course = group["course"]
        if scheme_key == "art-ix26":
            parts = [("theory", 40)] + [(f"{form.lower().replace(' ', '_')}", 60) for form in scheme["forms"]]
        else:
            parts = scheme["components"]
        events = {name: self._event(year, "IX", group["id"], course, f"component:{name}", open_school_day(dt.date(year + 1, 2, 18)), maximum,
                                    scheme=scheme_key, scope="year-long evidence", contributes=maximum)
                  for name, maximum in parts}
        for key in group["members"]:
            records = {name: self._outcome(year, event, key, area=area_of(course), difficulty=-0.5) for name, event in events.items()}
            if scheme_key == "art-ix26":
                theory = int(records["theory"]["raw"])
                forms = [F(records[f.lower().replace(" ", "_")]["raw"]) for f in scheme["forms"]]
                practical_u = sum(forms) / len(forms)
                total = theory + half_up(practical_u)
                contributions = {"theory": {"rounded": theory, "max": 40},
                                 "practical": {"unrounded": fstr(practical_u), "rounded": half_up(practical_u), "max": 60}}
            else:
                total = sum(int(r["raw"]) for r in records.values())
                contributions = {name: {"rounded": int(r["raw"]), "max": events[name]["raw_max"]} for name, r in records.items()}
            result = {"id": uid("subject_result", f"{key}:{year}:{course}"), "pupil_key": key, "session": session_label(year),
                      "class": "IX", "course": course, "scheme_key": scheme_key, "calculation_version": scheme["calculation_version"],
                      "contributions": contributions, "total": total, "total_before_grace": total, "grace": 0, "total_max": 100,
                      "status": "recorded", "grade": grade_ix(total), "notes": [],
                      "outcome_ids": [r["id"] for r in records.values()], "kind": "annual",
                      "result_date": calendar.report_dates["annual"].isoformat()}
            self.results.append(result)
            self.result_index[(key, year, course)] = result

    # -- X and XII: the school's own records (Board records are in board.py) ---------------
    def _school_x(self, year, calendar):
        self.school_x = getattr(self, "school_x", {})
        absences = {(a["pupil_key"], a["date"]): a for a in self.attendance.exam_absences if a["session_year"] == year}
        for index, course_or_band in enumerate(["ENG184", "LANG", "MATH-IXX", "SCI086", "SST087"]):
            courses = ["HINB085", "SAN122"] if course_or_band == "LANG" else [course_or_band]
            for course in courses:
                for group in self._course_groups(year, "X", course):
                    self._major(year, calendar, "X", course, group, index, absences, board=True)
        for group in self._course_groups(year, "X", "IT402"):
            for key in group["members"]:
                for n in (1, 2):
                    event = self._event(year, "X", group["id"], "IT402", "pre_board", calendar.preboard_days[n][5], 50,
                                        number=n, minutes=120, scheme="it402-x", scope="school practice, not a Board result")
                    self._outcome(year, event, key)

    def _school_xii(self, year, calendar):
        for course in SENIOR_ORDER:
            for group in self._course_groups(year, "XII", course):
                spec = SENIOR_SUBJECTS[course]
                day = SENIOR_PAPER_DAY[course]
                pre = [self._event(year, "XII", group["id"], course, "pre_board", calendar.preboard_days[n][day], spec["theory"],
                                   number=n, minutes=180, scheme=f"senior-{course}-XII",
                                   scope="whole syllabus (school practice, not a Board result)") for n in (1, 2)]
                mid = self._event(year, "XII", group["id"], course, "mid_year", calendar.mid_year_days[day], spec["theory"],
                                  minutes=180, scheme=f"senior-{course}-XII", scope="Term I syllabus (school practice)")
                pts = [self._event(year, "XII", group["id"], course, "periodic_test", calendar.pt_days[("XI-XII-maths", n)][0], 25,
                                   number=n, minutes=60, scheme=f"senior-{course}-XII", scope="units taught to date")
                       for n in (1, 2, 3)] if course == "MAT041" else []
                for key in group["members"]:
                    for event in pre + [mid]:
                        self._outcome(year, event, key)
                    records = [self._outcome(year, event, key) for event in pts]
                    self.school_xii = getattr(self, "school_xii", {})
                    self.school_xii.setdefault(key, {})[course] = {"pts": records}

    # -- XI ----------------------------------------------------------------------------------
    def _senior_xi(self, year, calendar):
        absences = {(a["pupil_key"], a["date"]): a for a in self.attendance.exam_absences if a["session_year"] == year}
        for course in SENIOR_ORDER:
            for group in self._course_groups(year, "XI", course):
                self._senior_course(year, calendar, course, group, SENIOR_PAPER_DAY[course], absences)
        self._promote_simple(year, "XI", compartment_limit=1)

    def _senior_course(self, year, calendar, course, group, day, absences):
        spec = SENIOR_SUBJECTS[course]
        scheme_key = f"senior-{course}-XI"
        theory_max = spec["theory"]
        components = spec["XI"]
        gid = group["id"]
        mid = self._event(year, "XI", gid, course, "mid_year_theory", calendar.mid_year_days[day], theory_max, minutes=180,
                          scheme=scheme_key, scope="Term I syllabus", contributes=XI_WEIGHTS[theory_max]["mid_year_theory"])
        annual = self._event(year, "XI", gid, course, "annual_theory", calendar.annual_days[day], theory_max, minutes=180,
                             scheme=scheme_key, scope="whole year's syllabus", contributes=XI_WEIGHTS[theory_max]["annual_theory"])
        practical_events = []
        if spec["kind"] == "practical":
            practical_day = SENIOR_PRACTICAL_DAY[course]
            practical_events = [
                self._event(year, "XI", gid, course, "mid_year_practical", calendar.xi_practical_days["mid_year"][practical_day], 30,
                            minutes=180, scheme=scheme_key, scope="practicals to date", contributes=10),
                self._event(year, "XI", gid, course, "annual_practical", calendar.xi_practical_days["annual"][practical_day], 30,
                            minutes=180, scheme=scheme_key, scope="whole year's practicals", contributes=20)]
        internal_event = None if spec["kind"] == "practical" else self._event(
            year, "XI", gid, course, "internal_full_year", open_school_day(dt.date(year + 1, 2, 6)), 20, scheme=scheme_key,
            scope="full-year internal assessment (official rubric)", contributes=20)
        checkpoint = None if spec["kind"] == "practical" or course == "ENG301" else self._event(
            year, "XI", gid, course, "internal_checkpoint", open_school_day(calendar.report_dates["mid_year"] - dt.timedelta(days=7)), 20,
            scheme=scheme_key, scope="staged evidence to date (shown on the mid-year report, not added)")
        pts = [self._event(year, "XI", gid, course, "periodic_test", calendar.pt_days[("XI-XII-maths", n)][0], 25, number=n,
                           minutes=60, scheme=scheme_key, scope="units taught to date") for n in (1, 2, 3)] if course == "MAT041" else []
        area = area_of(course)
        for key in group["members"]:
            absence = absences.get((key, dt.date.fromisoformat(mid["date"])))
            mid_record = self._outcome(year, mid, key, state=("absent_approved" if absence["kind"] == "medical" else "exempt") if absence else None)
            annual_raw = half_up(F(theory_max) * F(18, 100)) if self._planned.get(key) == course else None
            annual_record = self._outcome(year, annual, key, raw=annual_raw)
            practical_records = []
            for event in practical_events:
                parts = {c: half_up(F(proportion(key, area, year, f"{event['key']}:{c}", difficulty=-0.8)).limit_denominator(10 ** 6) * m)
                         for c, m in components}
                practical_records.append(self._outcome(year, event, key, raw=sum(parts.values()), components=parts))
            internal_record = None
            if internal_event:
                pt_records = [self._outcome(year, e, key) for e in pts]
                if course == "MAT041":
                    best = sorted(pt_proportions(pt_records), reverse=True)[:2]
                    activities = half_up(F(proportion(key, area, year, f"{internal_event['key']}:activities", difficulty=-0.8)).limit_denominator(10 ** 6) * 10)
                    parts = {"periodic_tests_best_two": half_up(sum(best) / len(best) * 10) if best else 0, "mathematics_activities": activities}
                else:
                    parts = {c: half_up(F(proportion(key, area, year, f"{internal_event['key']}:{c}", difficulty=-0.8)).limit_denominator(10 ** 6) * m)
                             for c, m in components}
                internal_record = self._outcome(year, internal_event, key, raw=sum(parts.values()), components=parts)
                if checkpoint:
                    self._outcome(year, checkpoint, key, difficulty=-0.4)
            if annual_record["state"] != "present" and after_cutoff(calendar.retest_days[5]):
                self._pending_april(year, "XI", course, key, "annual_paper_missed_medical")
                continue
            if annual_record["state"] != "present":
                event = self._event(year, "XI", gid, course, "compartment", calendar.retest_days[5], theory_max, minutes=180,
                                    scheme=scheme_key, scope="annual paper missed with a medical certificate")
                record = self._outcome(year, event, key, difficulty=-0.3)
                result = self._senior_result(year, course, key, spec, mid_record, annual_record, practical_records,
                                             internal_record, compartment=record, ensure=True)
                result["notes"].append("annual paper missed with a medical certificate; sat in April with the compartment candidates")
                self._medical_april(year, "XI", course, key, event, result)
                continue
            self._senior_result(year, course, key, spec, mid_record, annual_record, practical_records, internal_record)

    def _senior_result(self, year, course, key, spec, mid, annual, practicals, internal, compartment=None, ensure=False):
        """Compute an XI subject result; canonical pupils (not planned cases) are lifted to a pass."""
        must_pass = ensure or (not compartment and self._planned.get(key) != course)
        theory_max = spec["theory"]
        for _ in range(150):
            result = self._senior_result_once(year, course, key, spec, mid, annual, practicals, internal, compartment)
            internal_part = result["contributions"]["internal_or_practical"]
            internal_short = F(internal_part["rounded"]) < F(internal_part["max"] * 33, 100)
            if result["status"] != "fail" or not (must_pass or (internal_short and not compartment)):
                break
            if internal_short:
                for record in (practicals or [internal]):
                    record["raw"] = str(min(record["raw_max"], int(record["raw"]) + 1))
            else:
                target = compartment or annual
                target["raw"] = str(min(theory_max, int(target["raw"]) + 1))
        self.results.append(result)
        self._record_grace(key, year, result)
        self.result_index[(key, year, course)] = result
        self._senior_parts = getattr(self, "_senior_parts", {})
        self._senior_parts[(key, year, course)] = (spec, mid, annual, practicals, internal)
        return result

    def _senior_result_once(self, year, course, key, spec, mid, annual, practicals, internal, compartment=None):
        theory_max = spec["theory"]
        weights = XI_WEIGHTS[theory_max]
        annual_record = compartment or annual
        annual_raw = self.raw(annual_record)
        mid_missed = mid["state"] in ("absent_approved", "exempt")
        if mid_missed:
            mid_u, annual_u = F(0), (annual_raw or F(0)) / theory_max * (weights["mid_year_theory"] + weights["annual_theory"])
        else:
            mid_u = (self.raw(mid) or F(0)) / theory_max * weights["mid_year_theory"]
            annual_u = (annual_raw or F(0)) / theory_max * weights["annual_theory"]
        theory = half_up(mid_u) + half_up(annual_u)
        if spec["kind"] == "practical":
            practical_u = self.raw(practicals[0]) / 30 * 10 + self.raw(practicals[1]) / 30 * 20
            internal_total = half_up(self.raw(practicals[0]) / 30 * 10) + half_up(self.raw(practicals[1]) / 30 * 20)
            internal_max = 30
        else:
            practical_u = self.raw(internal)
            internal_total = int(internal["raw"])
            internal_max = 20
        total = theory + internal_total
        annual_minimum = annual_raw is not None and annual_raw >= F(theory_max, 4)
        passed = total >= 33 and F(theory) >= F(theory_max * 33, 100) and F(internal_total) >= F(internal_max * 33, 100) and annual_minimum
        status, grace = ("pass" if passed else "fail"), 0
        if not passed and annual_minimum and not compartment:
            needed = max(33 - total, math.ceil(F(theory_max * 33, 100)) - theory)
            if 0 < needed <= self._grace_allowance(key, year, course) and F(internal_total) >= F(internal_max * 33, 100):
                grace, status = needed, "pass_with_grace"
        result = {"id": uid("subject_result", f"{key}:{year}:{course}" + (":compartment" if compartment else "")),
                  "pupil_key": key, "session": session_label(year), "class": "XI", "course": course,
                  "scheme_key": f"senior-{course}-XI", "calculation_version": f"delhi-xi-2022-{course.lower()}-v1",
                  "contributions": {"theory_mid_year": {"unrounded": fstr(mid_u), "rounded": half_up(mid_u),
                                                        "max": 0 if mid_missed else weights["mid_year_theory"]},
                                    "theory_annual": {"unrounded": fstr(annual_u), "rounded": half_up(annual_u),
                                                     "max": weights["mid_year_theory"] + weights["annual_theory"] if mid_missed else weights["annual_theory"]},
                                    "internal_or_practical": {"unrounded": fstr(practical_u), "rounded": internal_total, "max": internal_max}},
                  "external_weighted": theory, "total": total + grace, "total_before_grace": total, "grace": grace,
                  "total_max": 100, "status": status, "grade": grade_ix(total + grace),
                  "grade_scale": "NextGen school absolute scale (labelled; not a Board grade)",
                  "annual_paper_raw": str(annual_raw) if annual_raw is not None else None, "notes": [],
                  "outcome_ids": [r["id"] for r in [mid, annual_record] + practicals + ([internal] if internal else [])],
                  "kind": "compartment" if compartment else "annual",
                  "result_date": (session_calendar(year).retest_days[5] if compartment else session_calendar(year).report_dates["annual"]).isoformat()}
        return result

    # -- promotion -------------------------------------------------------------------------------
    def _promote_ix(self, year, new):
        self._promote_simple(year, "IX", compartment_limit=3 if new else 2)

    def _promote_simple(self, year, class_name, compartment_limit):
        calendar = session_calendar(year)
        groups = self.world.groups
        for key in [k for k in self.world.population.enrolled(year) if groups.enrolments[(k, year)]["class"] == class_name]:
            failed = [r for (k, y, c), r in self.result_index.items() if k == key and y == year and r["status"] == "fail" and r["kind"] == "annual"]
            if not failed:
                continue
            if len(failed) > compartment_limit:
                raise RuntimeError(f"{key} fails {len(failed)} subjects in {class_name} {year}")
            for result in failed:
                self._compartment(year, calendar, class_name, key, result)

    def _compartment(self, year, calendar, class_name, key, result):
        course = result["course"]
        group_id = self._group_of(key, year, course)
        day = calendar.retest_days[5]
        if after_cutoff(day):
            self._pending_april(year, class_name, course, key, "compartment", result)
            return
        if class_name == "IX":
            event = self._event(year, class_name, group_id, course, "compartment", day, 80, minutes=180, scheme="sec-major",
                                scope="annual examination pattern; internal assessment carried forward", contributes=50)
            record = self._outcome(year, event, key, raw=46)
            pts, mid, annual, comps = self._inputs[(key, year, course)]
            new = self._sec_result(year, class_name, course, key, pts, mid, annual, comps, compartment=record)
        else:
            spec, mid, annual, practicals, internal = self._senior_parts[(key, year, course)]
            event = self._event(year, class_name, group_id, course, "compartment", day, spec["theory"], minutes=180,
                                scheme=f"senior-{course}-XI", scope="annual examination pattern; practical/internal carried forward")
            record = self._outcome(year, event, key, raw=half_up(F(spec["theory"]) * F(55, 100)))
            new = self._senior_result(year, course, key, spec, mid, annual, practicals, internal, compartment=record)
        assert new["status"] == "pass", (key, course, new["total"])
        self.reexams.append({"id": uid("reexamination", f"{key}:{year}:{course}"), "pupil_key": key, "session_year": year,
                             "class": class_name, "course": course, "kind": "compartment", "first_result_id": result["id"],
                             "event_id": event["id"], "date": day.isoformat(), "second_result_id": new["id"],
                             "outcome": "cleared", "grace_allowed": False})

    def _event_keys(self, year, class_name, group_id, course):
        prefix = f"{year}:{class_name}:{group_id}:{course}:"
        return [e["key"] for e in self.events if e["key"].startswith(prefix)]

    def retest_elementary(self):
        """V/VIII re-examinations for the planned cases (within two months of the annual result), no grace."""
        for (key, year, course), result in sorted(self.result_index.items()):
            if result["status"] != "fail" or result["kind"] != "annual" or result["class"] not in ("V", "VIII"):
                continue
            calendar = session_calendar(year)
            if after_cutoff(calendar.retest_days[2]):
                self._pending_april(year, result["class"], course, key, "re_examination", result)
                continue
            scheme = SCHEMES[result["scheme_key"]]
            group_id = self._group_of(key, year, course)
            event = self._event(year, result["class"], group_id, course, "retest", calendar.retest_days[2], scheme["paper_max"],
                                minutes=scheme["paper_minutes"], scheme=result["scheme_key"],
                                scope="annual paper pattern; scaled to 70; internal 30 carried forward", contributes=70)
            record = self._outcome(year, event, key, raw=half_up(F(scheme["paper_max"]) * F(62, 100)))
            pts, mid, annual, comps = self._inputs[(key, year, course)]
            new = self._elementary_result(year, result["class"], course, result["scheme_key"], key, pts, mid, annual, comps, retest=record)
            assert new["status"] == "pass", (key, course, new)
            self.result_index[(key, year, course)] = new
            self.reexams.append({"id": uid("reexamination", f"{key}:{year}:{course}"), "pupil_key": key, "session_year": year,
                                 "class": result["class"], "course": course, "kind": "re_examination",
                                 "first_result_id": result["id"], "event_id": event["id"], "date": calendar.retest_days[2].isoformat(),
                                 "second_result_id": new["id"], "outcome": "cleared", "grace_allowed": False})
        return self


def scheme_course_first(scheme_key):
    return PREP_SUBJECTS[0] if scheme_key == "elem-iii-v" else MID_SUBJECTS[0]
