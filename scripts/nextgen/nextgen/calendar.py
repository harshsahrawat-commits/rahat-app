"""The school calendar: which dates are open for which stage, and the dated school year.

Closures follow docs/nextgen-plan.json exactly as scripts/nextgen/validate_brief.py
counts them (holidays from every year's list, summer, winter, year-end and the
five Diwali days, applied as sets). On top of that this module dates the
session's exams, reports, PTMs (with the collision rule), Board examinations
and results, study leave for X and XII, and the 24 major events.
"""

import datetime as dt
from functools import lru_cache

from .plan import IST, SESSION_YEARS, plan, session_label
from .rng import stream

ONE_DAY = dt.timedelta(days=1)

# Names of the borrowed government-office holidays, checked against the pinned
# lists (holiday-dates-2021 ... holiday-dates-2027 in the source registry).
HOLIDAY_NAMES = {
    "2021-01-26": "Republic Day", "2021-03-29": "Holi", "2021-04-02": "Good Friday",
    "2021-04-21": "Ram Navami", "2021-04-25": "Mahavir Jayanti", "2021-05-14": "Id-ul-Fitr",
    "2021-05-26": "Buddha Purnima", "2021-07-21": "Id-ul-Zuha (Bakrid)", "2021-08-15": "Independence Day",
    "2021-08-19": "Muharram", "2021-08-30": "Janmashtami", "2021-10-02": "Mahatma Gandhi's Birthday",
    "2021-10-15": "Dussehra", "2021-10-19": "Milad-un-Nabi", "2021-11-04": "Diwali",
    "2021-11-19": "Guru Nanak's Birthday", "2021-12-25": "Christmas Day",
    "2022-01-26": "Republic Day", "2022-03-01": "Maha Shivaratri", "2022-03-18": "Holi",
    "2022-04-14": "Mahavir Jayanti", "2022-04-15": "Good Friday", "2022-05-03": "Id-ul-Fitr",
    "2022-05-16": "Buddha Purnima", "2022-07-10": "Id-ul-Zuha (Bakrid)", "2022-08-09": "Muharram",
    "2022-08-15": "Independence Day", "2022-08-19": "Janmashtami", "2022-10-02": "Mahatma Gandhi's Birthday",
    "2022-10-05": "Dussehra", "2022-10-09": "Milad-un-Nabi", "2022-10-24": "Diwali",
    "2022-11-08": "Guru Nanak's Birthday", "2022-12-25": "Christmas Day",
    "2023-01-26": "Republic Day", "2023-03-08": "Holi", "2023-03-30": "Ram Navami",
    "2023-04-04": "Mahavir Jayanti", "2023-04-07": "Good Friday", "2023-04-22": "Id-ul-Fitr",
    "2023-05-05": "Buddha Purnima", "2023-06-29": "Id-ul-Zuha (Bakrid)", "2023-07-29": "Muharram",
    "2023-08-15": "Independence Day", "2023-09-07": "Janmashtami", "2023-09-28": "Milad-un-Nabi",
    "2023-10-02": "Mahatma Gandhi's Birthday", "2023-10-24": "Dussehra", "2023-11-12": "Diwali",
    "2023-11-27": "Guru Nanak's Birthday", "2023-12-25": "Christmas Day",
    "2024-01-26": "Republic Day", "2024-03-25": "Holi", "2024-03-29": "Good Friday",
    "2024-04-11": "Id-ul-Fitr", "2024-04-17": "Ram Navami", "2024-04-21": "Mahavir Jayanti",
    "2024-05-23": "Buddha Purnima", "2024-06-17": "Id-ul-Zuha (Bakrid)", "2024-07-17": "Muharram",
    "2024-08-15": "Independence Day", "2024-08-26": "Janmashtami", "2024-09-16": "Milad-un-Nabi",
    "2024-10-02": "Mahatma Gandhi's Birthday", "2024-10-12": "Dussehra", "2024-10-31": "Diwali",
    "2024-11-15": "Guru Nanak's Birthday", "2024-12-25": "Christmas Day",
    "2025-01-26": "Republic Day", "2025-02-26": "Maha Shivaratri", "2025-03-14": "Holi",
    "2025-03-31": "Id-ul-Fitr", "2025-04-10": "Mahavir Jayanti", "2025-04-18": "Good Friday",
    "2025-05-12": "Buddha Purnima", "2025-06-07": "Id-ul-Zuha (Bakrid)", "2025-07-06": "Muharram",
    "2025-08-15": "Independence Day", "2025-08-16": "Janmashtami", "2025-09-05": "Milad-un-Nabi",
    "2025-10-02": "Mahatma Gandhi's Birthday and Dussehra", "2025-10-07": "Maharishi Valmiki's Birthday",
    "2025-10-20": "Diwali", "2025-11-05": "Guru Nanak's Birthday", "2025-12-25": "Christmas Day",
    "2026-01-26": "Republic Day", "2026-03-04": "Holi", "2026-03-21": "Id-ul-Fitr",
    "2026-03-26": "Ram Navami", "2026-03-31": "Mahavir Jayanti", "2026-04-03": "Good Friday",
    "2026-05-01": "Buddha Purnima", "2026-05-27": "Id-ul-Zuha (Bakrid)", "2026-06-26": "Muharram",
    "2026-08-15": "Independence Day", "2026-08-26": "Milad-un-Nabi", "2026-09-04": "Janmashtami",
    "2026-10-02": "Mahatma Gandhi's Birthday", "2026-10-20": "Dussehra", "2026-10-26": "Maharishi Valmiki's Birthday",
    "2026-11-08": "Diwali", "2026-11-24": "Guru Nanak's Birthday", "2026-12-25": "Christmas Day",
    "2027-01-26": "Republic Day", "2027-03-10": "Id-ul-Fitr", "2027-03-23": "Holi", "2027-03-26": "Good Friday",
}

# The 24 major events of every session: (key, title, kind, house competition?,
# whole school day?, (month, day) aim, stages taking part). School choices
# (brief section 6), not CBSE quotas.
EVENT_TEMPLATES = [
    ("earth-day", "Earth Day awareness drive", "service", False, False, (4, 22), "III-XII"),
    ("house-debate", "Inter-house debate", "house_competition", True, False, (5, 8), "VI-XII"),
    ("van-mahotsav", "Van Mahotsav tree planting", "service", False, False, (7, 5), "III-XII"),
    ("house-quiz", "Inter-house quiz", "house_competition", True, False, (7, 24), "III-XII"),
    ("independence", "Independence Day celebration", "arts", False, False, (8, 14), "I-XII"),
    ("science-expo", "Science exhibition", "exhibition", False, False, (8, 22), "VI-XII"),
    ("poetry", "Inter-house poetry recitation", "house_competition", True, False, (8, 29), "III-VIII"),
    ("teachers-day", "Teachers' Day programme", "arts", False, False, (9, 5), "I-XII"),
    ("cleanliness", "Gandhi Jayanti cleanliness drive", "service", False, False, (10, 1), "III-XII"),
    ("athletics", "Inter-house athletics heats", "sport", True, False, (10, 14), "III-XII"),
    ("art-expo", "Art exhibition", "exhibition", False, False, (10, 21), "Balvatika-XII"),
    ("eco-diwali", "Eco-friendly Diwali celebration", "arts", False, False, (10, 28), "Balvatika-XII"),
    ("childrens-day", "Children's Day fair", "arts", False, False, (11, 14), "Balvatika-XII"),
    ("house-music", "Inter-house music competition", "house_competition", True, False, (11, 20), "III-XII"),
    ("book-fair", "Book fair and reading week", "exhibition", False, False, (11, 25), "Balvatika-XII"),
    ("sports-day", "Annual Sports Day", "sport", True, True, (12, 2), "I-XII"),
    ("house-dance", "Inter-house dance competition", "house_competition", True, False, (12, 10), "III-XII"),
    ("annual-day", "Annual Day", "arts", False, True, (12, 18), "Balvatika-XII"),
    ("winter-carnival", "Winter carnival", "arts", False, False, (12, 23), "Balvatika-XII"),
    ("republic-day", "Republic Day assembly", "arts", False, False, (1, 24), "I-XII"),
    ("maths-olympiad", "Inter-house mathematics olympiad", "house_competition", True, False, (1, 20), "III-XI"),
    ("joy-of-giving", "Joy of Giving food drive", "service", False, False, (1, 29), "III-XII"),
    ("house-kabaddi", "Inter-house kabaddi and basketball", "sport", True, False, (2, 10), "VI-XI"),
    ("kaushal-mela", "Kaushal Mela skill fair", "exhibition", False, False, (2, 20), "VI-VIII"),
]
CANCEL_REASONS = ["heat advisory", "heavy rain", "air-quality alert", "venue unavailable"]


def iso(date):
    return date.isoformat()


def stamp(date, hour=9, minute=0):
    """An IST timestamp string for a recorded_at field."""
    return dt.datetime(date.year, date.month, date.day, hour, minute, tzinfo=IST).isoformat()


def date_range(start, end):
    current = start
    while current <= end:
        yield current
        current += ONE_DAY


def saturday_occurrence(date):
    return (date.day - 1) // 7 + 1


@lru_cache(maxsize=None)
def closure_reasons(year):
    """date -> sorted list of closure reasons for session `year` (holidays, vacations, breaks)."""
    calendar = plan()["calendar"]
    reasons = {}

    def add(date, reason):
        reasons.setdefault(date, set()).add(reason)

    for values in plan()["holidays"].values():
        for value in values:
            add(dt.date.fromisoformat(value), HOLIDAY_NAMES.get(value, "Gazetted holiday"))
    diwali = dt.date.fromisoformat(plan()["diwali_dates"][str(year)])
    for offset in range(-calendar["diwali_extra_days_before"], calendar["diwali_extra_days_after"] + 1):
        add(diwali + dt.timedelta(days=offset), "Diwali break")
    for name, start_year, label in (("summer", year, "Summer vacation"), ("winter", year + 1, "Winter break"),
                                    ("year_end", year + 1, "Year-end break")):
        start, end = (dt.date.fromisoformat(f"{start_year}-{value}") for value in calendar[name])
        for day in date_range(start, end):
            add(day, label)
    return {date: sorted(values) for date, values in reasons.items()}


def open_school_day(date):
    """The first Monday-Friday on or after `date` that is not a closure: where a derived school date (a re-test a week
    later, an internal-assessment entry, a record kept a few days on) actually falls.

    A date after the last session (April 2027) belongs to a session the plan does not date; the last session's
    closures stand in for it. Such dates are worked out but not generated (plan.after_cutoff).
    """
    day = date
    while day.weekday() > 4 or day in closure_reasons(min(day.year if day.month >= 4 else day.year - 1, SESSION_YEARS[-1])):
        day += ONE_DAY
    return day


def is_open(date, year, balvatika):
    calendar = plan()["calendar"]
    weekday = date.weekday()
    if weekday not in calendar["balvatika_weekdays" if balvatika else "other_weekdays"]:
        return False
    if not balvatika and weekday == 5 and saturday_occurrence(date) in calendar["closed_saturday_occurrences"]:
        return False
    return date not in closure_reasons(year)


class SessionCalendar:
    """Everything dated in one session, built once and shared by every family."""

    def __init__(self, year):
        self.year = year
        self.label = session_label(year)
        self.start = dt.date(year, 4, 1)
        self.end = dt.date(year + 1, 3, 31)
        self.dates = list(date_range(self.start, self.end))
        self.bal_days = [d for d in self.dates if is_open(d, year, True)]
        self.main_days = [d for d in self.dates if is_open(d, year, False)]
        self.main_set = set(self.main_days)
        self.bal_set = set(self.bal_days)
        self.working_saturdays = [d for d in self.main_days if d.weekday() == 5]
        self.main_weekdays = [d for d in self.main_days if d.weekday() < 5]
        # X and XII leave school for Board study leave on 1 February (a NextGen choice).
        self.study_leave = (dt.date(year + 1, 2, 1), self.end)
        self.rng = stream(f"calendar:{year}")
        self._build_assessment_dates()
        self._build_reports_and_ptms()
        self._build_board_dates()
        self._build_events()

    # -- helpers -------------------------------------------------------
    def eligible_days(self, class_name):
        days = self.bal_days if class_name.startswith("Balvatika") else self.main_days
        if class_name in ("X", "XII"):
            return [d for d in days if d < self.study_leave[0]]
        return days

    def weekdays_from(self, start, count, before=None):
        """The first `count` open I-XII weekdays on or after start (and before `before`)."""
        found = [d for d in self.main_weekdays if d >= start and (before is None or d < before)]
        if len(found) < count:
            raise ValueError(f"Not enough school weekdays from {start} in {self.label}")
        return found[:count]

    def nearest_open(self, aim, balvatika=False):
        """The open day closest to aim (earlier wins a tie), for event placement."""
        days = self.bal_days if balvatika else self.main_days
        return min(days, key=lambda d: (abs((d - aim).days), d > aim))

    def teaching_months(self, class_name):
        return sorted({(d.year, d.month) for d in self.eligible_days(class_name)})

    # -- exams ---------------------------------------------------------
    def _build_assessment_dates(self):
        y = self.year
        self.sittings = []

        def second_monday(year, month):
            day = dt.date(year, month, 1)
            while day.weekday() != 0:
                day += ONE_DAY
            return day + dt.timedelta(days=7)

        # Periodic tests in the first two periods: one subject a day.
        self.pt_days = {
            ("III-VIII", 1): self.weekdays_from(second_monday(y, 7), 6),
            ("III-VIII", 2): self.weekdays_from(second_monday(y + 1, 1), 6),
            ("IX-X", 1): self.weekdays_from(second_monday(y, 7) + dt.timedelta(days=7), 5),
            ("IX-X", 2): self.weekdays_from(dt.date(y, 11, 3), 5),
            ("IX-X", 3): self.weekdays_from(dt.date(y + 1, 1, 8), 5),
            ("XI-XII-maths", 1): self.weekdays_from(dt.date(y, 7, 28), 1),
            ("XI-XII-maths", 2): self.weekdays_from(dt.date(y, 11, 17), 1),
            ("XI-XII-maths", 3): self.weekdays_from(dt.date(y + 1, 1, 19), 1),
        }
        # Mid-year papers in September, annual papers within 1-21 March.
        self.mid_year_days = self.weekdays_from(dt.date(y, 9, 8), 7)
        annual = [d for d in self.main_weekdays if dt.date(y + 1, 3, 2) <= d <= dt.date(y + 1, 3, 21)]
        self.annual_days = annual[:8]
        if len(self.annual_days) < 8:
            raise ValueError(f"Annual papers do not fit 2-21 March in {self.label}")
        # IX's seven mid-year days are full (five papers, IT 402 theory and practical): the new-IX vocational written
        # check is on the next school day; its annual one is on the eighth annual day.
        self.mid_year_check_day = self.weekdays_from(self.mid_year_days[-1] + ONE_DAY, 1)[0]
        # X and XII practice: two pre-board series of seven papers (XII needs seven days, curriculum.SENIOR_PAPER_DAY),
        # then Board practicals and projects in January, one day per curriculum.SENIOR_EXTERNAL_DAY.
        self.preboard_days = {
            1: self.weekdays_from(dt.date(y, 12, 1), 7),
            2: self.weekdays_from(dt.date(y + 1, 1, 15), 7, before=self.study_leave[0]),
        }
        self.board_practical_days = self.weekdays_from(dt.date(y + 1, 1, 8), 6)
        # XI practical examinations in the week before each theory series, one day per curriculum.SENIOR_PRACTICAL_DAY.
        self.xi_practical_days = {
            "mid_year": self.weekdays_from(dt.date(y, 8, 25), 5, before=self.mid_year_days[0]),
            "annual": self.weekdays_from(dt.date(y + 1, 2, 16), 5, before=self.annual_days[0]),
        }
        # XI and XII sit the third Mathematics periodic test on the first free weekday from 19 January: not during XII's
        # second pre-board series or Board practicals, and before study leave.
        busy = set(self.preboard_days[2]) | set(self.board_practical_days)
        self.pt_days[("XI-XII-maths", 3)] = [next(d for d in self.main_weekdays if d >= dt.date(y + 1, 1, 19) and d not in busy
                                                  and d < self.study_leave[0])]
        # Periodic-test re-tests (a test missed with approval): on the open days after the series (working Saturdays
        # included), one subject a day in the series' own order, never on another exam day of the Classes that sit it,
        # so no pupil has two sittings on a day; a series X or XII sits has its re-tests before their Board study leave.
        papers = set(self.mid_year_days) | set(self.annual_days) | {self.mid_year_check_day}
        boards = set(self.preboard_days[1]) | set(self.preboard_days[2])
        senior = boards | set(self.xi_practical_days["mid_year"]) | set(self.xi_practical_days["annual"]) | set(self.board_practical_days)
        stage_exams = {"III-VIII": papers, "IX-X": papers | boards, "XI-XII-maths": papers | senior}
        self.pt_retest_days = {}
        for series, days in self.pt_days.items():
            own_tests = {d for (stage, _), dates in self.pt_days.items() if stage == series[0] for d in dates}
            found = [d for d in self.main_days if d > days[-1] and d not in stage_exams[series[0]] | own_tests
                     and (series[0] == "III-VIII" or d < self.study_leave[0])]
            if len(found) < len(days):
                raise ValueError(f"Re-tests of {series} do not fit before study leave in {self.label}")
            self.pt_retest_days[series] = found[:len(days)]
        # V/VIII retests and compartment papers: second and third week of April after the annual result, open days only.
        self.retest_days = [d for d in date_range(dt.date(y + 1, 4, 8), dt.date(y + 1, 4, 21)) if open_school_day(d) == d][:8]
        if len(self.retest_days) < 8:
            raise ValueError(f"April re-examinations do not fit 8-21 April after {self.label}")

    # -- reports and PTMs ----------------------------------------------
    def last_open_friday(self, start, end):
        fridays = [d for d in self.main_days if start <= d <= end and d.weekday() == 4]
        return fridays[-1]

    def _build_reports_and_ptms(self):
        y = self.year
        self.report_dates = {
            "mid_year": self.last_open_friday(dt.date(y, 9, 1), dt.date(y, 9, 30)),
            "annual": self.last_open_friday(dt.date(y + 1, 3, 1), dt.date(y + 1, 3, 27)),
        }
        self.ptms = []
        for number, (cal_year, month, occurrence) in enumerate(
                ((y, 7, 2), (y, 10, 2), (y, 12, 2), (y + 1, 3, 4)), start=1):
            ordinary = self._nth_saturday(cal_year, month, occurrence)
            held = ordinary
            reason = None
            if not self._ptm_saturday_free(ordinary):
                reason = ", ".join(closure_reasons(y).get(ordinary, ["school closure"]))
                held = self._preceding_ptm_saturday(ordinary)
            self.ptms.append({"number": number, "ordinary_date": ordinary, "date": held, "moved_because": reason})

    @staticmethod
    def _nth_saturday(year, month, occurrence):
        day = dt.date(year, month, 1)
        while day.weekday() != 5:
            day += ONE_DAY
        return day + dt.timedelta(days=7 * (occurrence - 1))

    def _ptm_saturday_free(self, date):
        return self.start <= date <= self.end and date not in closure_reasons(self.year)

    def _preceding_ptm_saturday(self, date):
        """Brief s4: the nearest preceding available non-holiday 2nd/4th Saturday."""
        day = date - dt.timedelta(days=7)
        while day >= self.start:
            if saturday_occurrence(day) in (2, 4) and self._ptm_saturday_free(day):
                return day
            day -= dt.timedelta(days=7)
        raise ValueError(f"No earlier PTM Saturday before {date}")

    # -- Board examinations (fictional dates; brief s4 windows) ---------
    def _build_board_dates(self):
        y1 = self.year + 1
        weekdays = lambda start, end: [d for d in date_range(start, end) if d.weekday() < 6]
        x_window = weekdays(dt.date(y1, 2, 17), dt.date(y1, 3, 20))
        xii_window = weekdays(dt.date(y1, 2, 17), dt.date(y1, 3, 30))
        self.board = {
            "x_theory_days": x_window[::4][:7],
            "xii_theory_days": xii_window[::3][:8],
            "x_result": dt.date(y1, 5, 13),
            "xii_result": dt.date(y1, 5, 13),
            # one day for each of the five X papers a candidate can re-sit (curriculum.X_BOARD_DAY 0-4)
            "x_second_days": weekdays(dt.date(y1, 5, 18), dt.date(y1, 5, 30))[::2][:5],
            "x_second_result": dt.date(y1, 6, 30),
            "xii_supplementary_day": dt.date(y1, 7, 15),
            "xii_supplementary_result": dt.date(y1, 8, 7),
            "amendment_window": (dt.date(y1, 5, 20), dt.date(y1, 7, 31)),
        }

    # -- events ----------------------------------------------------------
    def _build_events(self):
        self.events = []
        used = set()
        for key, title, kind, house, whole_day, (month, day), stages in EVENT_TEMPLATES:
            aim_year = self.year if month >= 4 else self.year + 1
            aim = dt.date(aim_year, month, day)
            # no event on an exam day of any Class: school papers, pre-boards, XI practicals and Board practicals
            blocked = (set(self.mid_year_days) | set(self.annual_days) | set(self.preboard_days[1]) | set(self.preboard_days[2])
                       | set(self.xi_practical_days["mid_year"]) | set(self.xi_practical_days["annual"])
                       | set(self.board_practical_days) | {self.mid_year_check_day} | used)
            candidates = [d for d in self.main_days if d not in blocked and (d < self.study_leave[0] or "XII" not in stages)]
            date = min(candidates, key=lambda d: (abs((d - aim).days), d > aim))
            used.add(date)
            self.events.append({"key": key, "title": title, "kind": kind, "house_competition": house,
                                "whole_day": whole_day, "date": date, "stages": stages,
                                "cancelled": False, "cancel_reason": None})
        cancellable = [e for e in self.events if e["kind"] in ("sport", "service", "exhibition") and not e["whole_day"]]
        for event in self.rng.sample(cancellable, 2):
            event["cancelled"] = True
            event["cancel_reason"] = self.rng.choice(CANCEL_REASONS)
        self.events.sort(key=lambda e: (e["date"], e["key"]))


@lru_cache(maxsize=None)
def session_calendar(year):
    return SessionCalendar(year)


def stage_range(spec):
    """Classes covered by an event's stage text such as 'III-XII' or 'Balvatika-XII'."""
    from .plan import CLASSES
    if spec == "Balvatika-XII":
        return list(CLASSES)
    first, last = spec.split("-")
    return list(CLASSES[CLASSES.index(first):CLASSES.index(last) + 1])


def club_period_event(calendar, date, classes):
    """The held event that takes a club band's Saturday club period (period 8) on `date`, or None.

    A whole-day event takes the whole day of its Classes and any other event periods 7-8. A club mixes its band's
    Classes, so it does not meet if any of them is at an event; its other members then have no club that Saturday
    (club records, cover and delivered hours all follow this one rule)."""
    for event in calendar.events:
        if event["date"] == date and not event["cancelled"]:
            if set(classes) & set(stage_range(event["stages"])):
                return event
    return None
