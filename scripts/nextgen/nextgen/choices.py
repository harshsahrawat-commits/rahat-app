"""Pupils' subject choices and the XI stream placement, made once and continued.

Brief section 3: IX pupils choose Hindi or Sanskrit (the other becomes R3 for
the new 2026-27 IX scheme) and may opt for IT 402; X pupils choose the
Standard or Basic Mathematics Board paper at registration; XI pupils are placed
in Science (Sections A/B, 70), Commerce (C/D, 70) or Humanities (E, 35) with a
combination and an optional sixth subject. Opening cohorts start from the
agreed distributions (140/35 languages, 70 IT, 140/35 Mathematics levels, the
six combinations, 15 PE + 15 CS sixth subjects); later cohorts' totals are
derived from each pupil's own preferences, never forced by switching pupils.

A Class X Basic Mathematics pupil is placed in an XI combination with
Mathematics 041 only with a dated Principal's record that the pupil has the
aptitude and ability (CBSE circular of 27 May 2025, cbse-basic-maths-xi-2025).
"""

import datetime as dt

from .ability import strength
from .ids import uid
from .plan import CLASSES, SESSION_YEARS
from .rng import stream

COMBINATIONS = {
    "PCM_CS": {"stream": "science", "subjects": ["ENG301", "PHY042", "CHE043", "MAT041", "CS083"]},
    "PCB": {"stream": "science", "subjects": ["ENG301", "PHY042", "CHE043", "BIO044", "PE048"]},
    "PCMB": {"stream": "science", "subjects": ["ENG301", "PHY042", "CHE043", "MAT041", "BIO044"]},
    "COM_MATHS": {"stream": "commerce", "subjects": ["ENG301", "ACC055", "BST054", "ECO030", "MAT041"]},
    "COM_PE": {"stream": "commerce", "subjects": ["ENG301", "ACC055", "BST054", "ECO030", "PE048"]},
    "HUMANITIES": {"stream": "humanities", "subjects": ["ENG301", "HIS027", "POL028", "ECO030", "PSY037"]},
}
OPENING_COMBINATIONS = {"PCM_CS": 30, "PCB": 30, "PCMB": 10, "COM_MATHS": 35, "COM_PE": 35, "HUMANITIES": 35}
STREAM_CAPACITY = {"science": 70, "commerce": 70, "humanities": 35}
STREAM_SECTIONS = {"science": ("A", "B"), "commerce": ("C", "D"), "humanities": ("E",)}
OPENING_SIXTH = {"PE048": 15, "CS083": 15}


def has_maths(combination):
    return "MAT041" in COMBINATIONS[combination]["subjects"]


class Choices:
    def __init__(self, population):
        self.population = population
        self.language = {}        # pupil -> "HIN" or "SAN" (chosen at IX entry)
        self.it402 = {}           # pupil -> True/False (from IX)
        self.maths_level = {}     # pupil -> "standard"/"basic" (X Board paper)
        self.combination = {}     # pupil -> combination key (from XI)
        self.sixth = {}           # pupil -> course key or None
        self.stream_section = {}  # pupil -> Section from XI
        self.aptitude_records = []

    def cohort(self, class_name, year):
        index = CLASSES.index(class_name)
        return [k for k in self.population.enrolled(year) if self.population.class_index(k, year) == index]

    def build(self):
        # Opening IX and X cohorts get the agreed distributions; X's Mathematics level too.
        for class_name in ("IX", "X"):
            members = self.cohort(class_name, 2021)
            self._assign_ranked(members, "sanskrit", 35, self.language, "SAN", "HIN", 2021)
            self._assign_ranked(members, "computing", 70, self.it402, True, False, 2021)
        self._assign_ranked(self.cohort("X", 2021), "maths", 35, self.maths_level, "basic", "standard", 2021, lowest=True)
        # Later IX entrants choose for themselves.
        for year in SESSION_YEARS[1:]:
            for key in self.cohort("IX", year):
                rng = stream(f"choices:ix:{key}")
                lean = strength(key, "sanskrit", year) - strength(key, "hindi", year)
                self.language[key] = "SAN" if rng.chance(min(0.45, max(0.08, 0.2 + 0.12 * lean))) else "HIN"
                self.it402[key] = rng.chance(min(0.7, max(0.15, 0.4 + 0.1 * strength(key, "computing", year))))
        # X registration (from 2022 the X cohort registered in this simulation).
        for year in SESSION_YEARS[1:]:
            for key in self.cohort("X", year):
                rng = stream(f"choices:x-maths:{key}")
                z = strength(key, "maths", year)
                self.maths_level[key] = "basic" if rng.chance(min(0.6, max(0.03, 0.18 - 0.22 * z))) else "standard"
        # XI: opening XI and XII get the agreed combinations; later XI cohorts are placed from X.
        for class_name in ("XI", "XII"):
            self._place_opening_xi(self.cohort(class_name, 2021), class_name)
        for year in SESSION_YEARS[1:]:
            self._place_xi(self.cohort("XI", year), year)
        return self

    def _assign_ranked(self, members, area, count, target, chosen, other, year, lowest=False):
        """Give `chosen` to exactly `count` pupils: those leaning most that way, ties by key."""
        def lean(key):
            noise = stream(f"choices:rank:{area}:{key}").gauss(0, 0.6)
            value = strength(key, area, year) + noise
            return value if not lowest else -value
        ranked = sorted(members, key=lambda k: (-lean(k), k))
        for index, key in enumerate(ranked):
            target[key] = chosen if index < count else other

    def _place_opening_xi(self, members, class_name):
        remaining = list(members)
        placed = {}
        for combination, count in OPENING_COMBINATIONS.items():
            area = {"science": "science", "commerce": "commerce", "humanities": "social"}[COMBINATIONS[combination]["stream"]]
            ranked = sorted(remaining, key=lambda k: (-(strength(k, area, 2021) + stream(f"choices:open-xi:{k}:{combination}").gauss(0, 0.8)), k))
            for key in ranked[:count]:
                placed[key] = combination
            remaining = [k for k in remaining if k not in placed]
        assert not remaining
        self._set_streams(placed, f"open:{class_name}")
        for course, count in OPENING_SIXTH.items():
            eligible = [k for k in sorted(placed) if course not in COMBINATIONS[placed[k]]["subjects"] and k not in self.sixth]
            for key in stream(f"choices:open-sixth:{class_name}:{course}").sample(eligible, count):
                self.sixth[key] = course
        for key in placed:
            self.sixth.setdefault(key, None)

    def _place_xi(self, members, year):
        """Place an X cohort into the 70/70/35 stream Sections by preference, then combinations."""
        prefs = {}
        for key in members:
            rng = stream(f"choices:xi:{key}")
            prefs[key] = {
                "science": strength(key, "science", year) + 0.5 * strength(key, "maths", year) + rng.gauss(0, 0.7),
                "commerce": strength(key, "commerce", year) + 0.3 * strength(key, "maths", year) + rng.gauss(0, 0.7),
                "humanities": strength(key, "social", year) + 0.3 * strength(key, "language", year) + rng.gauss(0, 0.7),
            }
        capacity = dict(STREAM_CAPACITY)
        stream_of = {}
        # Pupils with the clearest preference choose first; a full stream sends them to their next choice.
        order = sorted(members, key=lambda k: (-(max(prefs[k].values()) - sorted(prefs[k].values())[1]), k))
        for key in order:
            for choice in sorted(prefs[key], key=lambda s: (-prefs[key][s], s)):
                if capacity[choice] > 0:
                    stream_of[key] = choice
                    capacity[choice] -= 1
                    break
        placed = {}
        for key in sorted(members):
            rng = stream(f"choices:combination:{key}")
            basic = self.maths_level.get(key) == "basic"
            maths_ok = not basic or self._aptitude(key, year)
            maths_lean = strength(key, "maths", year) - strength(key, "science", year) + rng.gauss(0, 0.6)
            if stream_of[key] == "science":
                if not maths_ok:
                    combination = "PCB"
                elif maths_lean > 0.2:
                    combination = "PCM_CS"
                elif maths_lean < -0.45:
                    combination = "PCB"
                else:
                    combination = "PCMB" if rng.chance(0.45) else ("PCM_CS" if maths_lean > -0.1 else "PCB")
            elif stream_of[key] == "commerce":
                combination = "COM_MATHS" if maths_ok and maths_lean + rng.gauss(0, 0.5) > -0.1 else "COM_PE"
            else:
                combination = "HUMANITIES"
            placed[key] = combination
        self._set_streams(placed, f"xi:{year}")
        for key in sorted(placed):
            rng = stream(f"choices:sixth:{key}")
            subjects = COMBINATIONS[placed[key]]["subjects"]
            wants = rng.random()
            if wants < 0.085 and "CS083" not in subjects:
                self.sixth[key] = "CS083"
            elif wants < 0.17 and "PE048" not in subjects:
                self.sixth[key] = "PE048"
            else:
                self.sixth[key] = None

    def _aptitude(self, key, year):
        """Whether the Principal records aptitude for Mathematics 041 for a Basic pupil (dated record)."""
        z = strength(key, "maths", year)
        if z < 0.2:
            return False
        date = dt.date(year, 4, 3)
        self.aptitude_records.append({
            "id": uid("aptitude_record", key), "pupil_key": key, "session_year": year,
            "effective_date": date.isoformat(), "recorded_at": f"{date.isoformat()}T10:00:00+05:30",
            "decided_by_role": "principal", "subject": "MAT041", "x_maths_level": "basic",
            "basis": "Head of School satisfied of aptitude and ability (CBSE circular of 27 May 2025)",
            "source_id": "cbse-basic-maths-xi-2025",
        })
        return True

    def _set_streams(self, placed, label):
        for key, combination in placed.items():
            self.combination[key] = combination
        for stream_name, sections in STREAM_SECTIONS.items():
            members = sorted(k for k, c in placed.items() if COMBINATIONS[c]["stream"] == stream_name)
            if len(sections) == 1:
                for key in members:
                    self.stream_section[key] = sections[0]
                continue
            # Spread each combination evenly over the stream's two Sections.
            by_combination = {}
            for key in members:
                by_combination.setdefault(placed[key], []).append(key)
            counts = {s: 0 for s in sections}
            turn = 0
            for combination in sorted(by_combination):
                group = stream(f"choices:sections:{label}:{combination}").shuffle(list(by_combination[combination]))
                for key in group:
                    section = sections[turn % 2] if counts[sections[turn % 2]] < 35 else sections[(turn + 1) % 2]
                    self.stream_section[key] = section
                    counts[section] += 1
                    turn += 1
            assert all(v == 35 for v in counts.values()), (label, stream_name, counts)


def build_choices(population):
    return Choices(population).build()
