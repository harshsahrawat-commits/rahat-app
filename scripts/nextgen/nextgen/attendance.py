"""Daily pupil attendance: one record per enrolled pupil per eligible school date.

States (assessment specification, "Common record"): present, absent_unexcused,
absent_approved and exempt (school duty such as representing NextGen at a
sports meet). Closed dates and X/XII Board study leave produce no record.
Each pupil has their own absence propensity, sickness spells and seasonal
dips; nothing is derived from gender, language or support needs. Planned cases
from the plan's table: about 15 medical and 3 sports absences on school exam
days per session, and one authorised attendance-shortage (condonation) case in
Class V or VIII each session, all with dated evidence.
"""

import datetime as dt

from .calendar import session_calendar
from .ids import uid
from .plan import CLASSES, SESSION_YEARS, session_label
from .rng import stream

SEASON = {4: 0.8, 5: 0.9, 7: 1.4, 8: 1.4, 9: 1.0, 10: 0.9, 11: 1.0, 12: 1.3, 1: 1.3, 2: 1.0, 3: 0.8}
MEDICAL_EXAM_ABSENCES = 15
SPORTS_EXAM_ABSENCES = 3
APPROVED_REASONS = [("medical", 55), ("family function", 20), ("travel", 10), ("religious observance", 8), ("bereavement", 2)]


def exam_dates(calendar, class_name):
    """School exam dates (mid-year and annual papers) a Class sits, for planned exam absences."""
    index = CLASSES.index(class_name)
    if index < CLASSES.index("III"):
        return []
    dates = list(calendar.mid_year_days)
    if class_name not in ("X", "XII"):
        dates += list(calendar.annual_days)
    return dates


class Attendance:
    def __init__(self, population, groups, timetables=None):
        self.population = population
        self.groups = groups
        self.timetables = timetables or {}
        self.planned = {}        # (pupil, date) -> (status, reason, evidence)
        self.condonations = []
        self.exam_absences = []
        self.summaries = {}      # (pupil, year) -> counts (whole session, and up to the annual exams)
        # (pupil, date) -> status on every date the pupil was not present, so any sitting on that date (a test, a
        # paper, a re-test a week later) follows the register
        self.assessment_day_status = {}
        self.not_present = set()         # (pupil, date) for every date a pupil was not in class

    def plan_cases(self):
        for year in SESSION_YEARS:
            calendar = session_calendar(year)
            rng = stream(f"attendance:cases:{year}")
            candidates = [k for k in self.population.enrolled(year)
                          if CLASSES.index(self.groups.enrolments[(k, year)]["class"]) >= CLASSES.index("III")]
            chosen = rng.sample(candidates, MEDICAL_EXAM_ABSENCES + SPORTS_EXAM_ABSENCES)
            for number, key in enumerate(chosen):
                class_name = self.groups.enrolments[(key, year)]["class"]
                dates = exam_dates(calendar, class_name)
                kind = "sports" if number >= MEDICAL_EXAM_ABSENCES else "medical"
                # Sports absences fall in the mid-year window (inter-school meets), medical ones anywhere.
                pool = [d for d in dates if kind == "medical" or d in calendar.mid_year_days]
                date = rng.choice(pool)
                window = "mid_year" if date in calendar.mid_year_days else "annual"
                if kind == "medical":
                    self.planned[(key, date)] = ("absent_approved", "medical",
                                                 "medical certificate from a registered practitioner, submitted within three working days")
                else:
                    self.planned[(key, date)] = ("exempt", "representing the school at a zonal sports meet",
                                                 "sports participation approved by the Principal")
                self.exam_absences.append({"pupil_key": key, "session_year": year, "date": date, "kind": kind,
                                           "window": window, "class": class_name})
            # One condonation case a session, alternating Class V and VIII.
            target = "V" if year % 2 else "VIII"
            pool = [k for k in candidates if self.groups.enrolments[(k, year)]["class"] == target
                    and k not in chosen]
            key = rng.choice(pool)
            days = calendar.eligible_days(target)
            start_index = rng.randint(len(days) // 3, len(days) // 2)
            spell = days[start_index:start_index + 52]  # a long illness, all approved
            for date in spell:
                self.planned[(key, date)] = ("absent_approved", "medical", "hospital discharge summary and doctor's certificate")
            applied = dt.date(year + 1, 1, rng.randint(10, 28))
            self.condonations.append({"pupil_key": key, "session_year": year, "class": target,
                                      "applied_on": applied.isoformat(), "spell_start": spell[0].isoformat(),
                                      "spell_end": spell[-1].isoformat()})
        return self

    def generate(self, year, emit):
        """Emit every pupil-date record of a session in (Class, Section, roll, date) order."""
        calendar = session_calendar(year)
        label = session_label(year)
        condoned = {c["pupil_key"] for c in self.condonations if c["session_year"] == year}
        annual_start = calendar.annual_days[0]
        # April re-examinations of the session before fall in this one: no random absence on them, as on exam days
        april_papers = set(session_calendar(year - 1).retest_days) if year - 1 in SESSION_YEARS else set()
        mid_report, annual_report = calendar.report_dates["mid_year"], calendar.report_dates["annual"]
        for class_name in CLASSES:
            days = calendar.eligible_days(class_name)
            no_random = (set(calendar.mid_year_days) | set(calendar.annual_days) | set(calendar.preboard_days[1])
                         | set(calendar.preboard_days[2]) | set(calendar.xi_practical_days["mid_year"])
                         | set(calendar.xi_practical_days["annual"]) | set(calendar.board_practical_days) | {calendar.mid_year_check_day}
                         | april_papers)
            for section in ("A", "B", "C", "D", "E"):
                members = self.groups.sections[(year, class_name, section)]
                recorder = self.timetables[year].class_teacher_person(class_name, section) if year in self.timetables else None
                for key in members:
                    pupil = self.population.pupils[key]
                    enrolment = self.groups.enrolments[(key, year)]
                    rng = stream(f"attendance:{key}:{year}")
                    base = 0.015 + 0.055 * rng.random() + (0.02 if class_name.startswith("Balvatika") else 0.0)
                    if key in condoned:
                        base = 0.02
                    sick_left = 0
                    empty = lambda: {"present": 0, "absent_unexcused": 0, "absent_approved": 0, "exempt": 0}
                    counts, before_annual, to_mid_report, to_annual_report, by_month = empty(), empty(), empty(), empty(), {}
                    for date in days:
                        planned = self.planned.get((key, date))
                        reason = None
                        if planned:
                            status, reason, _ = planned
                        elif date in no_random:
                            status = "present"
                        elif sick_left > 0:
                            sick_left -= 1
                            status, reason = "absent_approved", "medical"
                        elif rng.random() < base * SEASON.get(date.month, 1.0):
                            if rng.random() < 0.25:
                                status, reason = "absent_unexcused", None
                            else:
                                reason = rng.weighted([r for r, _ in APPROVED_REASONS], [w for _, w in APPROVED_REASONS])
                                status = "absent_approved"
                                if reason == "medical" and rng.random() < 0.35:
                                    sick_left = rng.randint(1, 3)
                        else:
                            status = "present"
                        counts[status] += 1
                        if date < annual_start:
                            before_annual[status] += 1
                        if date <= mid_report:
                            to_mid_report[status] += 1
                        if date <= annual_report:
                            to_annual_report[status] += 1
                        month = by_month.setdefault((date.year, date.month), empty())
                        month[status] += 1
                        if status != "present":
                            self.not_present.add((key, date))
                            self.assessment_day_status[(key, date)] = status
                        emit({"id": uid("attendance", f"{key}:{date.isoformat()}"), "pupil_id": pupil["id"],
                              "enrolment_id": enrolment["id"], "session": label, "class": class_name, "section": section,
                              "date": date.isoformat(), "status": status, "reason": reason,
                              "recorded_by_person_id": recorder, "recorded_at": f"{date.isoformat()}T08:05:00+05:30"})
                    # Counts the reports quote: the whole session, up to the annual papers, up to each
                    # report's issue date, and per month for the monthly feedback.
                    self.summaries[(key, year)] = {"session": counts, "to_annual": before_annual, "to_mid_report": to_mid_report,
                                                   "to_annual_report": to_annual_report, "by_month": by_month}
