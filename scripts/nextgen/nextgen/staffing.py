"""Staff leave, lesson cover, daily staff attendance and CPD for each session.

Every staff member takes 8-14 days of leave a session in short spans, with at
most two people of a department away on any day (plan's table). Each lesson a
teacher on leave would have taught is covered by a substitute who is qualified
for the course, free at that time, not on leave and still within the weekly
load cap; lessons that would not have run (exam days, whole-day events) need no
cover. Teachers complete at least 50 CPD hours a session, 25 external and 25
in-house, meeting the NPST split 12/24/14 (cbse-cpd-2025); external training
falls on closed Saturdays or vacation days and in-house sessions after school.
"""

import datetime as dt

from .calendar import closure_reasons, club_period_event, session_calendar, stage_range
from .groups import CLUB_BANDS
from .ids import uid
from .plan import CLASSES, SESSION_YEARS, STAGE_OF, session_label
from .rng import stream
from .staff import holder_on
from .timetable import BAL_PERIODS, MAIN_PERIODS, period_mask

LEAVE_TYPES = [("casual", 55, 1, 2), ("medical", 30, 2, 4), ("earned", 15, 2, 3)]
DEPARTMENT_DAILY_CAP = 2
EXTERNAL_TOPICS = [
    ("Competency-based assessment", "knowledge_and_practice"), ("Experiential learning in STEM", "knowledge_and_practice"),
    ("Inclusive education and learning support", "core_values_and_ethics"), ("Child safety and protection", "core_values_and_ethics"),
    ("Art-integrated learning", "knowledge_and_practice"), ("Leadership for learning", "professional_growth"),
    ("Mental health and well-being of learners", "core_values_and_ethics"), ("Classroom research and reflective practice", "professional_growth"),
]
INHOUSE_TOPICS = [
    ("Lesson study with peers", "professional_growth"), ("Designing rubrics", "knowledge_and_practice"),
    ("Holistic Progress Card practice", "knowledge_and_practice"), ("Ethics and professional conduct", "core_values_and_ethics"),
    ("Using data to plan support", "knowledge_and_practice"), ("Parent communication", "core_values_and_ethics"),
    ("Subject department moderation", "knowledge_and_practice"), ("Digital tools for teaching", "professional_growth"),
]
NPST_MINIMUM = {"core_values_and_ethics": 12, "knowledge_and_practice": 24, "professional_growth": 14}
CPD_CATEGORIES = ("teacher", "leadership", "specialist")


def contracted_days(calendar, post):
    if post["pool"] == "early_years_assistant":
        return calendar.bal_days
    return calendar.main_days


def department_key(post):
    """The team whose members may not all be away at once: the subject department, except that the
    64-strong early-years and primary group works in year-level teams of up to twelve."""
    if post["department"] == "early_primary":
        number = int(post["post_key"].rsplit(":", 1)[1])
        return f"{post['pool']}-team-{(number - 1) // 12 + 1}"
    return post["department"] or post["category"]


class NonTeaching:
    """Which periods of which Classes did not run as lessons on a date (exams and events)."""

    def __init__(self, calendar):
        self.calendar = calendar
        self.full = {}
        self.partial = {}
        c = calendar
        for d in c.mid_year_days:
            self._full(d, CLASSES[CLASSES.index("III"):])
        for d in c.annual_days:
            self._full(d, [x for x in CLASSES[CLASSES.index("III"):] if x not in ("X", "XII")])
        for days in c.preboard_days.values():
            for d in days:
                self._full(d, ["X", "XII"])
        for d in c.board_practical_days:
            self._full(d, ["XII"])
        for event in c.events:
            if event["cancelled"]:
                continue
            classes = stage_range(event["stages"])
            if event["whole_day"]:
                self._full(event["date"], classes)
            else:
                for name in classes:
                    self.partial.setdefault((event["date"], name), set()).update({7, 8})
        for (band, _), days in c.pt_days.items():
            classes = {"III-VIII": CLASSES[5:11], "IX-X": ["IX", "X"], "XI-XII-maths": ["XI", "XII"]}[band]
            for d in days:
                for name in classes:
                    self.partial.setdefault((d, name), set()).update({1, 2})

    def _full(self, date, classes):
        self.full.setdefault(date, set()).update(classes)

    def lost(self, date, class_name, start, periods):
        if class_name in self.full.get(date, ()):
            return True
        cut = self.partial.get((date, class_name), set())
        return any(p in cut for p in range(start, start + periods)) if class_name not in ("Balvatika-I", "Balvatika-II", "Balvatika-III") else False


class Staffing:
    def __init__(self, staff, timetables):
        self.staff = staff
        self.timetables = timetables
        self.leaves = {}          # year -> list of leave records
        self.on_leave = {}        # (person_id, date) -> leave id
        self.substitutions = {}   # year -> list
        self.cpd = {}             # year -> list
        self._eligible_cache = {} # (session start, Class) -> set of eligible dates

    def active_posts(self, year):
        start = dt.date(year, 4, 1)
        for post in self.staff["posts"]:
            person = holder_on(self.staff, post["post_key"], start)
            yield post, person

    # -- leave -------------------------------------------------------------------
    def build_leave(self, year):
        """Leave spans for every staff member; a teacher's span is kept only if all its lessons can be covered."""
        calendar = session_calendar(year)
        tt = self.timetables[year]
        self._cover_state = {"lessons": tt.lessons_by_teacher(), "busy": {}, "week": {},
                             "nonteaching": NonTeaching(calendar), "records": []}
        daily = {}
        records = []
        for post, person in self.active_posts(year):
            rng = stream(f"leave:{person['person_key']}:{year}")
            days = contracted_days(calendar, post)
            target = rng.randint(8, 14)
            taken = 0
            attempts = 0
            while taken < target and attempts < 900:
                attempts += 1
                kind, _, low, high = rng.weighted(LEAVE_TYPES, [w for _, w, _, _ in LEAVE_TYPES])
                length = min(rng.randint(low, high), target - taken)
                if attempts > 60:
                    kind, length = "casual", 1  # hard-to-cover teachers take single days
                start_index = rng.below(len(days) - length)
                span = days[start_index:start_index + length]
                dept = department_key(post)
                if any((person["id"], d) in self.on_leave for d in span):
                    continue
                # Nobody takes leave on a day they are already booked to cover someone else's lesson.
                if any(self._cover_state["busy"].get((post["post_key"], d)) for d in span):
                    continue
                if any(daily.get((dept, d), 0) >= DEPARTMENT_DAILY_CAP for d in span):
                    continue
                leave_id = uid("staff_leave", f"{person['person_key']}:{year}:{span[0].isoformat()}")
                if post["category"] == "teacher" and not self._cover_span(year, post["post_key"], person["id"], span, leave_id):
                    continue
                for d in span:
                    daily[(dept, d)] = daily.get((dept, d), 0) + 1
                    self.on_leave[(person["id"], d)] = leave_id
                applied = span[0] - dt.timedelta(days=rng.randint(1, 10) if kind != "medical" else 0)
                records.append({"id": leave_id, "person_id": person["id"], "post_key": post["post_key"],
                                "session": session_label(year), "leave_type": kind, "starts_on": span[0].isoformat(),
                                "ends_on": span[-1].isoformat(), "working_days": [d.isoformat() for d in span],
                                "department": dept, "applied_on": applied.isoformat(),
                                "approved_by_role": "principal" if post["category"] == "teacher" else "school_administrator",
                                "recorded_at": f"{applied.isoformat()}T15:00:00+05:30"})
                taken += length
        self.leaves[year] = sorted(records, key=lambda r: (r["starts_on"], r["id"]))
        return self.leaves[year]

    # -- cover -------------------------------------------------------------------
    def _eligible(self, calendar, class_name):
        key = (calendar.start, class_name)
        if key not in self._eligible_cache:
            self._eligible_cache[key] = set(calendar.eligible_days(class_name))
        return self._eligible_cache[key]

    def _cover_span(self, year, post_key, person_id, span, leave_id):
        """Find a qualified, free substitute under cap for every lesson in the span; commit all or nothing."""
        tt = self.timetables[year]
        state = self._cover_state
        calendar = session_calendar(year)
        planned = []
        busy = {}
        week_extra = {}
        for date in span:
            if date not in calendar.main_set and date not in calendar.bal_set:
                continue
            day_index = 5 if date.weekday() == 5 else date.weekday()
            for start, periods, unit, part in sorted(state["lessons"].get(post_key, {}).get(day_index, []), key=lambda x: (x[0], x[2].key)):
                if unit.grid == "bal" and date not in calendar.bal_set:
                    continue
                # Lessons that do not run need no cover: exams and events, X/XII Board study leave, and a club period
                # taken by a school event.
                if unit.form != "club" and state["nonteaching"].lost(date, unit.class_name, start, periods):
                    continue
                if unit.form != "club" and date not in self._eligible(calendar, unit.class_name):
                    continue
                if unit.form == "club" and club_period_event(calendar, date, CLUB_BANDS[tt.groups.groups[part.group_id]["class"]]):
                    continue
                mask = period_mask(unit.grid, start, periods)
                week = date.isocalendar()[:2]
                best = None
                for key, teacher in tt.teachers.items():
                    if key == post_key or (teacher.person["id"], date) in self.on_leave or not tt.qualifies(teacher, part.course):
                        continue
                    if any(period_mask(u.grid, s, p) & mask for s, p, u, _ in state["lessons"].get(key, {}).get(day_index, [])):
                        continue
                    if any(m & mask for m in state["busy"].get((key, date), []) + busy.get((key, date), [])):
                        continue
                    extra = state["week"].get((key, week), 0) + week_extra.get((key, week), 0)
                    load = teacher.weekday + teacher.saturday + extra
                    if load + periods > teacher.cap:
                        continue
                    same_dept = teacher.post["department"] == tt.teachers[post_key].post["department"]
                    option = (0 if same_dept else 1, extra, load, key)
                    if best is None or option < best:
                        best = option
                if best is None:
                    return False
                chosen = best[3]
                busy.setdefault((chosen, date), []).append(mask)
                week_extra[(chosen, week)] = week_extra.get((chosen, week), 0) + periods
                planned.append({"id": uid("substitution", f"{year}:{date.isoformat()}:{unit.key}:{post_key}"),
                                "session": session_label(year), "date": date.isoformat(), "absent_person_id": person_id,
                                "substitute_person_id": tt.teachers[chosen].person["id"], "leave_id": leave_id,
                                "class": unit.class_name if unit.form != "club" else "III-XII",
                                "sections": [s.split(":")[1] for s in unit.sections] if unit.form != "club" else [],
                                "course": part.course, "group_id": part.group_id, "start_period": start, "periods": periods,
                                "grid": "balvatika_blocks" if unit.grid == "bal" else "periods", "unit_key": unit.key,
                                "recorded_at": f"{date.isoformat()}T07:20:00+05:30", "arranged_by_role": "stage_coordinator"})
        for (key, date), masks in busy.items():
            state["busy"].setdefault((key, date), []).extend(masks)
        for key, value in week_extra.items():
            state["week"][key] = state["week"].get(key, 0) + value
        state["records"].extend(planned)
        return True

    def build_substitutions(self, year):
        """The cover arranged while leave was planned (build_leave must run first)."""
        records = sorted(self._cover_state["records"], key=lambda r: (r["date"], r["unit_key"], r["absent_person_id"]))
        self.substitutions[year] = records
        return records, []

    def _unused_build_substitutions(self, year):
        tt = self.timetables[year]
        calendar = session_calendar(year)
        nonteaching = NonTeaching(calendar)
        lessons = tt.lessons_by_teacher()
        person_of = {k: t.person["id"] for k, t in tt.teachers.items()}
        post_of = {v: k for k, v in person_of.items()}
        busy_cover = {}     # (post, date) -> [masks]
        week_cover = {}     # (post, iso week) -> periods
        records, unfilled = [], []
        teacher_leave_days = sorted({(d, pid) for (pid, d) in self.on_leave if pid in post_of and calendar.start <= d <= calendar.end})
        for date, person_id in teacher_leave_days:
            post_key = post_of[person_id]
            day_index = 5 if date.weekday() == 5 else date.weekday()
            if date not in calendar.main_set:
                continue
            for start, periods, unit, part in sorted(lessons.get(post_key, {}).get(day_index, []), key=lambda x: (x[0], x[2].key)):
                class_name = unit.class_name
                if unit.grid == "bal" and date not in calendar.bal_set:
                    continue
                if unit.form != "club" and nonteaching.lost(date, class_name, start, periods):
                    continue
                mask = period_mask(unit.grid, start, periods)
                week = date.isocalendar()[:2]
                options = []
                for key, teacher in tt.teachers.items():
                    if key == post_key or (teacher.person["id"], date) in self.on_leave:
                        continue
                    if not tt.qualifies(teacher, part.course):
                        continue
                    if any(m & mask for s, p, u, _ in lessons.get(key, {}).get(day_index, [])
                           for m in [period_mask(u.grid, s, p)]):
                        continue
                    if any(m & mask for m in busy_cover.get((key, date), [])):
                        continue
                    load = teacher.weekday + teacher.saturday + week_cover.get((key, week), 0)
                    if load + periods > teacher.cap:
                        continue
                    same_dept = teacher.post["department"] == tt.teachers[post_key].post["department"]
                    options.append((0 if same_dept else 1, week_cover.get((key, week), 0), load, key))
                record = {"id": uid("substitution", f"{year}:{date.isoformat()}:{unit.key}:{post_key}"),
                          "session": session_label(year), "date": date.isoformat(), "absent_person_id": person_id,
                          "leave_id": self.on_leave[(person_id, date)], "class": class_name if unit.form != "club" else "III-XII",
                          "sections": [s.split(":")[1] for s in unit.sections] if unit.form != "club" else [],
                          "course": part.course, "group_id": part.group_id, "start_period": start, "periods": periods,
                          "grid": "balvatika_blocks" if unit.grid == "bal" else "periods", "unit_key": unit.key,
                          "recorded_at": f"{date.isoformat()}T07:20:00+05:30", "arranged_by_role": "stage_coordinator"}
                if not options:
                    unfilled.append(record)
                    continue
                chosen = min(options)[3]
                busy_cover.setdefault((chosen, date), []).append(mask)
                week_cover[(chosen, week)] = week_cover.get((chosen, week), 0) + periods
                record["substitute_person_id"] = person_of[chosen]
                records.append(record)
        self.substitutions[year] = records
        return records, unfilled

    # -- staff attendance ------------------------------------------------------------
    def staff_attendance(self, year, emit):
        calendar = session_calendar(year)
        for post, person in sorted(self.active_posts(year), key=lambda pp: pp[1]["employee_no"]):
            for date in contracted_days(calendar, post):
                leave = self.on_leave.get((person["id"], date))
                emit({"id": uid("staff_attendance", f"{person['person_key']}:{date.isoformat()}"),
                      "person_id": person["id"], "post_key": post["post_key"], "session": session_label(year),
                      "date": date.isoformat(), "status": "on_leave" if leave else "present", "leave_id": leave,
                      "recorded_at": f"{date.isoformat()}T07:35:00+05:30"})

    # -- CPD ---------------------------------------------------------------------------
    def build_cpd(self, year):
        calendar = session_calendar(year)
        closed_saturdays = [d for d in calendar.dates if d.weekday() == 5 and d not in calendar.main_set
                            and d not in closure_reasons(year)]
        vacation = [d for d in calendar.dates if d.month == 6 and d.weekday() < 5]
        after_school = [d for d in calendar.main_weekdays]
        records = []
        for post, person in self.active_posts(year):
            if post["category"] not in CPD_CATEGORIES:
                continue
            rng = stream(f"cpd:{person['person_key']}:{year}")
            plan = []
            # External: four 6-hour workshops and one 2-hour webinar (26 hours).
            external_days = rng.sample(closed_saturdays + vacation, 5)
            for index, day in enumerate(sorted(external_days)):
                topic, standard = EXTERNAL_TOPICS[(index + rng.below(len(EXTERNAL_TOPICS))) % len(EXTERNAL_TOPICS)]
                plan.append((day, 6 if index < 4 else 2, "external", topic, standard,
                             "CBSE Centre of Excellence (fictional session)" if index < 4 else "CBSE online training (fictional session)"))
            # In-house: ten 2.5-hour sessions after school (25 hours).
            for index, day in enumerate(sorted(rng.sample(after_school, 10))):
                topic, standard = INHOUSE_TOPICS[(index + rng.below(len(INHOUSE_TOPICS))) % len(INHOUSE_TOPICS)]
                plan.append((day, 2.5, "in_house", topic, standard, "NextGen Public School"))
            # Re-label standards so each NPST minimum is met (hours are fixed; topics follow standards).
            totals = {k: 0 for k in NPST_MINIMUM}
            for item in plan:
                totals[item[4]] += item[1]
            plan = self._balance_standards(plan, totals)
            # Keep each topic consistent with its (possibly re-labelled) standard.
            fixed = []
            for day, hours, mode, topic, standard, provider in plan:
                topics = EXTERNAL_TOPICS if mode == "external" else INHOUSE_TOPICS
                if dict(topics).get(topic) != standard:
                    topic = next(t for t, s in topics if s == standard)
                fixed.append((day, hours, mode, topic, standard, provider))
            plan = fixed
            for day, hours, mode, topic, standard, provider in sorted(plan, key=lambda x: (x[0], x[2])):
                records.append({"id": uid("cpd", f"{person['person_key']}:{year}:{day.isoformat()}:{mode}"),
                                "person_id": person["id"], "post_key": post["post_key"], "session": session_label(year),
                                "date": day.isoformat(), "hours": str(hours), "mode": mode, "topic": topic,
                                "npst_standard": standard, "provider": provider,
                                "time": "14:00-16:30" if mode == "in_house" else "09:30-16:00",
                                "recorded_at": f"{day.isoformat()}T17:00:00+05:30"})
        self.cpd[year] = records
        return records

    @staticmethod
    def _balance_standards(plan, totals):
        """Label the sessions so every NPST minimum is met, changing as few of the drawn labels as possible.

        Sessions of the same length are interchangeable, so the search is over how many sessions of each length
        each standard receives; the closest feasible split to the drawn one wins (ties in a fixed order)."""
        from itertools import product
        standards = list(NPST_MINIMUM)
        sizes = sorted({item[1] for item in plan})
        have = {size: sum(1 for item in plan if item[1] == size) for size in sizes}
        drawn = {(s, size): sum(1 for item in plan if item[1] == size and item[4] == s) for s in standards for size in sizes}
        best = None
        ranges = [range(have[size] + 1) for size in sizes]
        for first in product(*ranges):
            for second in product(*ranges):
                if any(a + b > have[size] for a, b, size in zip(first, second, sizes)):
                    continue
                third = tuple(have[size] - a - b for a, b, size in zip(first, second, sizes))
                split = dict(zip(standards, (first, second, third)))
                if any(sum(n * size for n, size in zip(split[s], sizes)) < NPST_MINIMUM[s] for s in standards):
                    continue
                distance = sum(abs(split[s][i] - drawn[(s, size)]) for s in standards for i, size in enumerate(sizes))
                key = (distance, first, second)
                if best is None or key < best[0]:
                    best = (key, split)
        if best is None:
            return list(plan)
        target = {(s, size): best[1][s][i] for s in standards for i, size in enumerate(sizes)}
        result, pending = list(plan), []
        for i, item in enumerate(plan):
            key = (item[4], item[1])
            if target.get(key, 0) > 0:
                target[key] -= 1
            else:
                pending.append(i)
        for i in pending:
            item = plan[i]
            standard = next(s for s in standards if target[(s, item[1])] > 0)
            target[(standard, item[1])] -= 1
            result[i] = item[:4] + (standard,) + item[5:]
        return result
