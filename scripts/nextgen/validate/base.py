"""Shared ground for the validators: the package on disk, the plan, an independent calendar and the Check record.

A Check carries a name, what it verifies, the expected and actual counts, the
number of failures and up to ten examples of them, so the report never says
"passed" without the numbers behind it. The calendar is computed from the plan
exactly as the approved planning check (validate_brief.py) counts it; the bell
schedule is the school's published one (8 periods of 40 minutes from 7:45, a
30-minute break after period 4; Balvatika blocks of 40 minutes from 8:50 with
a 20-minute break), which fits inside the plan's school days.
"""

import datetime as dt
import json
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PLAN = json.loads((ROOT / "docs/nextgen-plan.json").read_text(encoding="utf-8"))
SESSIONS = [f"{y}-{str(y + 1)[2:]}" for y in PLAN["session_start_years"]]
CLASSES = PLAN["classes"]
BALVATIKA = {c for c in CLASSES if c.startswith("Balvatika")}
CUTOFF = PLAN["record_dates"]["related_record_cutoff"]
LABEL = "Fictional demo data: NextGen Public School"
UUID_LENGTH = 36

# Published bell (minutes after midnight). Main: assembly 7:30-7:45, periods 1-4, break 10:25-10:55, periods 5-8, dispersal.
MAIN_BELL = {1: (465, 505), 2: (505, 545), 3: (545, 585), 4: (585, 625), 5: (655, 695), 6: (695, 735), 7: (735, 775), 8: (775, 815)}
BAL_BELL = {1: (530, 570), 2: (570, 610), 3: (630, 670), 4: (670, 710)}


def start_year(session):
    return int(session[:4])


def half_up(value, places=0):
    """Round a Fraction/Decimal/str half-up to `places` decimals; returns Decimal."""
    if isinstance(value, Fraction):
        value = Decimal(value.numerator) / Decimal(value.denominator)
    quantum = Decimal(1).scaleb(-places)
    return Decimal(value).quantize(quantum, rounding=ROUND_HALF_UP)


def frac(value):
    return Fraction(str(value))


class Check:
    def __init__(self, name, title, reproduce):
        self.name, self.title, self.reproduce = name, title, reproduce
        self.expected = 0
        self.actual = 0
        self.failures = 0
        self.examples = []
        self.notes = []

    def fail(self, message):
        self.failures += 1
        if len(self.examples) < 10:
            self.examples.append(str(message)[:400])

    def require(self, condition, message):
        if not condition:
            self.fail(message)
        return condition

    def note(self, text):
        self.notes.append(text)

    def as_dict(self):
        return {"name": self.name, "title": self.title, "expected": self.expected, "actual": self.actual, "failures": self.failures,
                "examples": self.examples, "notes": self.notes, "reproduce": self.reproduce}


class Package:
    """The package folder: canonical families streamed from disk, small ones cached."""

    def __init__(self, out):
        self.out = Path(out)
        self.canonical = self.out / "canonical"
        self.schema = json.loads((self.canonical / "schema.json").read_text(encoding="utf-8"))
        self._cache = {}

    def paths(self, family, part=None):
        files = sorted(self.schema["families"][family]["files"])
        if part:
            files = [f for f in files if f.endswith(f"/{part}.jsonl")]
        return [self.out / f for f in files]

    def stream(self, family, part=None):
        for path in self.paths(family, part):
            with path.open(encoding="utf-8") as handle:
                for line in handle:
                    yield json.loads(line)

    def all(self, family):
        if family not in self._cache:
            self._cache[family] = list(self.stream(family))
        return self._cache[family]

    def by_id(self, family):
        key = ("by_id", family)
        if key not in self._cache:
            self._cache[key] = {r["id"]: r for r in self.all(family)}
        return self._cache[key]

    def count(self, family):
        return self.schema["families"][family]["records"]

    def drop(self, family):
        self._cache.pop(family, None)
        self._cache.pop(("by_id", family), None)


@lru_cache(maxsize=None)
def closures(year):
    """Every closed date of a session as validate_brief.py counts them (holidays, Diwali window, vacations)."""
    calendar = PLAN["calendar"]
    closed = {dt.date.fromisoformat(v) for values in PLAN["holidays"].values() for v in values}
    diwali = dt.date.fromisoformat(PLAN["diwali_dates"][str(year)])
    closed.update(diwali + dt.timedelta(days=o) for o in range(-calendar["diwali_extra_days_before"], calendar["diwali_extra_days_after"] + 1))
    for name, y in (("summer", year), ("winter", year + 1), ("year_end", year + 1)):
        a, b = (dt.date.fromisoformat(f"{y}-{v}") for v in calendar[name])
        closed.update(a + dt.timedelta(days=o) for o in range((b - a).days + 1))
    return frozenset(closed)


@lru_cache(maxsize=None)
def open_days(year, balvatika):
    """Sorted ISO dates a stage is open in a session (Balvatika Mon-Fri; I-XII Mon-Sat except 2nd/4th Saturdays)."""
    calendar = PLAN["calendar"]
    current = dt.date.fromisoformat(f"{year}-{calendar['session_start']}")
    end = dt.date.fromisoformat(f"{year + 1}-{calendar['session_end']}")
    days = []
    while current <= end:
        weekday = current.weekday()
        ok = weekday in calendar["balvatika_weekdays" if balvatika else "other_weekdays"]
        if ok and not balvatika and weekday == 5:
            ok = (current.day - 1) // 7 + 1 not in calendar["closed_saturday_occurrences"]
        if ok and current not in closures(year):
            days.append(current.isoformat())
        current += dt.timedelta(days=1)
    return tuple(days)


def class_days(session, class_name, study_leave=None):
    """A Class's eligible dates: its stage's open days, minus any Board study-leave window [(from, to)]."""
    days = open_days(start_year(session), class_name in BALVATIKA)
    if study_leave:
        days = tuple(d for d in days if not any(a <= d <= b for a, b in study_leave))
    return days


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, sort_keys=True, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
