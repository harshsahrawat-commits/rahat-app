"""Delivered teaching time: what each Section actually received, and the time requirements it meets.

Plan step (h): the recurring timetable is expanded over each Class's eligible
school dates, dropping periods lost to exams and events (staffing.NonTeaching:
full days for exams and whole-day events, periods 1-2 on periodic-test days,
periods 7-8 for other events). Lessons covered by a substitute still count.
Assembly, meals and dispersal are not periods, so they never count. Each
Section-course gets its timetabled periods a week and delivered periods and
hours; each Section gets its school days and instructional hours; and every
requirement in curriculum.TIME_REQUIREMENTS is checked per Section, gated
ones as must-meet, the two syllabus-design ones reported only (README).
"""

from fractions import Fraction as F

from .assessment import fstr
from .calendar import club_period_event, session_calendar
from .curriculum import INTEGRATED_CTAI, TIME_REQUIREMENTS
from .groups import CLUB_BANDS
from .ids import uid
from .plan import CLASSES, SESSION_YEARS, plan, session_label
from .staffing import NonTeaching

PERIOD_MINUTES = plan()["teaching_capacity"]["period_minutes"]


def build_hours(world):
    delivered, checks = [], []
    for year in SESSION_YEARS:
        calendar = session_calendar(year)
        lost = NonTeaching(calendar)
        label = session_label(year)
        tt = world.timetables[year]
        per_course = {}      # (class, section, course) -> [weekly periods, delivered, lost]
        per_day = {}         # (class, section, date) -> set of periods that ran
        for unit in tt.units:
            day, start = unit.slot
            for section_key in unit.sections:
                class_name, section = section_key.split(":")
                dates = [d for d in calendar.eligible_days(class_name) if (5 if d.weekday() == 5 else d.weekday()) == day]
                courses = sorted({part.course for part in unit.parts})
                for course in courses:
                    entry = per_course.setdefault((class_name, section, course), [0, 0, 0])
                    entry[0] += unit.duration
                band = next((c for c in CLUB_BANDS.values() if class_name in c), ()) if unit.form == "club" else ()
                for date in dates:
                    # the club period follows its band's club sessions (calendar.club_period_event), other lessons NonTeaching
                    gone = (club_period_event(calendar, date, band) is not None) if unit.form == "club" else lost.lost(date, class_name, start, unit.duration)
                    if gone:
                        for course in courses:
                            per_course[(class_name, section, course)][2] += unit.duration
                        continue
                    for course in courses:
                        per_course[(class_name, section, course)][1] += unit.duration
                    per_day.setdefault((class_name, section, date), set()).update(range(start, start + unit.duration))
        for (class_name, section, course), (weekly, done, missed) in sorted(per_course.items(), key=lambda kv: (CLASSES.index(kv[0][0]), kv[0][1], kv[0][2])):
            delivered.append({"id": uid("delivered_time", f"{year}:{class_name}:{section}:{course}"), "session": label,
                              "class": class_name, "section": section, "course": course, "periods_a_week": weekly,
                              "delivered_periods": done, "lost_periods": missed,
                              "delivered_hours": fstr(F(done * PERIOD_MINUTES, 60)), "period_minutes": PERIOD_MINUTES,
                              "basis": "timetable expanded over the Class's eligible dates, minus periods lost to exams and events"})
        index = {(r["class"], r["section"], r["course"]): r for r in delivered if r["session"] == label}
        for class_name in CLASSES:
            days = calendar.eligible_days(class_name)
            for section in ("A", "B", "C", "D", "E"):
                minutes = sum(len(per_day.get((class_name, section, d), ())) for d in days) * PERIOD_MINUTES
                for requirement in TIME_REQUIREMENTS:
                    if class_name not in requirement["classes"]:
                        continue
                    measure = requirement["measure"]
                    if measure == "school_days":
                        actual = F(len(days))
                    elif measure == "instructional_hours":
                        actual = F(minutes, 60)
                    else:
                        periods = F(0)
                        for course in requirement["courses"]:
                            if course == "integrated:CTAI":
                                for host, share in INTEGRATED_CTAI.items():
                                    row = index.get((class_name, section, host))
                                    if row and row["periods_a_week"]:
                                        periods += F(row["delivered_periods"]) * F(share).limit_denominator(10) / row["periods_a_week"]
                            else:
                                row = index.get((class_name, section, course))
                                periods += row["delivered_periods"] if row else 0
                        actual = periods if measure == "course_periods" else periods * PERIOD_MINUTES / 60
                    met = actual >= requirement["minimum"]
                    if requirement["gate"]:
                        assert met, (year, class_name, section, requirement["key"], float(actual))
                    checks.append({"id": uid("time_check", f"{year}:{class_name}:{section}:{requirement['key']}"), "session": label,
                                   "class": class_name, "section": section, "requirement_key": requirement["key"],
                                   "measure": measure, "actual": fstr(actual), "minimum": requirement["minimum"],
                                   "gate": requirement["gate"], "met": met, "source_id": requirement["source"],
                                   "note": requirement["note"]})
    return delivered, checks
