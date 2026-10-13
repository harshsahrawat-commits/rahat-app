"""Learning support: needs, plans, consents, specialist assignments, reviews and accommodations.

Brief section 5: 54 opening needs (10 Balvatika, 20 primary I-V, 12 middle VI-VIII,
12 secondary/senior IX-XII), later caseloads derived from the pupils' own
histories (needs move up with the child; a few new identifications each year;
XII completions leave). Six Special Educators: one foundational, two primary,
two older-stage and one cross-stage lead; caseloads are checked against 1:10
at primary and 1:15 above (pib-special-educators-2026). Support follows need:
nothing here sets marks, and an accommodation is never an exemption.
"""

import datetime as dt

from .ids import uid
from .plan import CLASSES, SESSION_YEARS, session_label
from .rng import stream

OPENING = [(("Balvatika-I", "Balvatika-II", "Balvatika-III"), 10), (("I", "II", "III", "IV", "V"), 20),
           (("VI", "VII", "VIII"), 12), (("IX", "X", "XI", "XII"), 12)]
NEW_PER_YEAR = [(("Balvatika-I", "Balvatika-II"), 3), (("I", "II", "III"), 1)]
NEED_TYPES = [
    ("specific learning disability (dyslexia)", 22, ["extra_time", "reader"]),
    ("specific learning disability (dysgraphia)", 8, ["extra_time", "scribe"]),
    ("specific learning disability (dyscalculia)", 6, ["extra_time", "calculator_permitted"]),
    ("attention deficit hyperactivity disorder", 14, ["extra_time", "separate_room", "rest_breaks"]),
    ("autism spectrum condition", 10, ["separate_room", "rest_breaks", "visual_schedule"]),
    ("speech and language difficulty", 10, ["oral_responses_supported"]),
    ("hearing impairment (moderate)", 6, ["front_seating", "written_instructions"]),
    ("low vision", 5, ["enlarged_print", "extra_time"]),
    ("physical disability (mobility)", 5, ["accessible_room", "extra_time"]),
    ("intellectual disability (mild)", 4, ["simplified_language_paper", "extra_time", "reader"]),
]
EARLY_NEEDS = [("speech and language difficulty", 30, ["oral_responses_supported"]),
               ("autism spectrum condition", 25, ["visual_schedule", "rest_breaks"]),
               ("developmental delay (global)", 25, ["small_group_support"]),
               ("hearing impairment (moderate)", 10, ["front_seating"]),
               ("physical disability (mobility)", 10, ["accessible_room"])]
ACCOMMODATION_TEXT = {
    "extra_time": "20 minutes per hour of examination time", "reader": "a reader for question papers",
    "scribe": "a scribe for written answers", "calculator_permitted": "basic calculator permitted where the paper allows",
    "separate_room": "examination in a separate quiet room", "rest_breaks": "short supervised rest breaks",
    "visual_schedule": "visual schedule for the school day", "oral_responses_supported": "oral responses accepted alongside written ones",
    "front_seating": "front seating and amplified instructions", "written_instructions": "written copies of oral instructions",
    "enlarged_print": "question papers in enlarged print", "accessible_room": "ground-floor accessible room",
    "simplified_language_paper": "question paper in simplified language", "small_group_support": "daily small-group support session",
}
SPECIALIST_SCOPE = {1: "foundational", 2: "primary", 3: "primary", 4: "older", 5: "older", 6: "lead"}


def band_of(class_name):
    index = CLASSES.index(class_name)
    if index <= 2:
        return "foundational"
    if index <= 7:
        return "primary"
    return "older"


class Inclusion:
    def __init__(self, world):
        self.world = world
        self.needs = {}       # pupil key -> need record
        self.records = {"needs": [], "plans": [], "consents": [], "assignments": [], "reviews": [], "accommodations": []}

    def build(self):
        pop, groups = self.world.population, self.world.groups
        rng = stream("inclusion:opening")
        for classes, count in OPENING:
            pool = [k for k in pop.enrolled(2021) if groups.enrolments[(k, 2021)]["class"] in classes]
            for key in rng.sample(pool, count):
                self._identify(key, dt.date(2021, 4, 1), "opening record", before_2021=True)
        for year in SESSION_YEARS[1:]:
            yrng = stream(f"inclusion:new:{year}")
            for classes, count in NEW_PER_YEAR:
                pool = [k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] in classes and k not in self.needs]
                for key in yrng.sample(pool, count):
                    date = dt.date(year, yrng.choice([7, 8, 9, 10]), yrng.randint(1, 28))
                    self._identify(key, date, "identified after observation and screening")
        for year in SESSION_YEARS:
            self._session(year)
        return self

    def _identify(self, key, date, how, before_2021=False):
        rng = stream(f"inclusion:need:{key}")
        class_name = self.world.groups.enrolments[(key, max(date.year if date.month >= 4 else date.year - 1, 2021))]["class"]
        table = EARLY_NEEDS if band_of(class_name) == "foundational" else NEED_TYPES
        kind, _, accommodations = rng.weighted(table, [w for _, w, _ in table])
        identified = date if not before_2021 else dt.date(2021 - rng.randint(1, 3), rng.randint(6, 11), rng.randint(1, 28))
        record = {"id": uid("support_need", key), "pupil_key": key, "need": kind, "identified_on": identified.isoformat(),
                  "how_identified": how, "accommodation_keys": accommodations,
                  "evidence": "assessment report from a registered professional (fictional)",
                  "recorded_at": f"{date.isoformat()}T12:00:00+05:30"}
        self.needs[key] = record
        self.records["needs"].append(record)

    def _session(self, year):
        pop, groups = self.world.population, self.world.groups
        label = session_label(year)
        specialists = [p for p in self.world.staff["posts"] if p["pool"] == "special_educator"]
        from .staff import holder_on
        start = dt.date(year, 4, 1)
        holders = {int(p["post_key"].split(":")[1]): holder_on(self.world.staff, p["post_key"], start) for p in specialists}
        active = [k for k in sorted(self.needs) if (k, year) in groups.enrolments
                  and self.needs[k]["identified_on"] <= f"{year + 1}-03-31"]
        caseload = {n: 0 for n in holders}
        # A full caseload is 10 pupils at primary (Balvatika-V) or 15 above: each pupil uses 1/10 or 1/15 of it.
        share = {"foundational": 6, "primary": 6, "older": 4}  # in sixtieths: 60/10 and 60/15
        for key in active:
            enrolment = groups.enrolments[(key, year)]
            band = band_of(enrolment["class"])
            preferred = [n for n, scope in SPECIALIST_SCOPE.items() if scope == band] + [6]
            if band == "foundational":
                preferred = [1, 2, 3, 6]
            number = next((n for n in preferred if caseload[n] + share[band] <= 60), None)
            if number is None:
                raise RuntimeError(f"Special Educator caseloads exceeded in {label}")
            caseload[number] += share[band]
            need = self.needs[key]
            starts = max(need["identified_on"], f"{year}-04-01")
            rng = stream(f"inclusion:plan:{key}:{year}")
            plan_id = uid("support_plan", f"{key}:{year}")
            consent_date = (dt.date.fromisoformat(starts) + dt.timedelta(days=rng.randint(3, 12)))
            self.records["assignments"].append({
                "id": uid("specialist_assignment", f"{key}:{year}"), "pupil_key": key, "session": label,
                "specialist_person_id": holders[number]["id"], "specialist_scope": SPECIALIST_SCOPE[number],
                "starts_on": starts, "ends_on": f"{year + 1}-03-31", "class": enrolment["class"]})
            self.records["plans"].append({
                "id": plan_id, "pupil_key": key, "session": label, "need_id": need["id"], "starts_on": starts,
                "ends_on": f"{year + 1}-03-31", "goals": PLAN_GOALS[band][:2 + rng.below(2)],
                "provisions": [ACCOMMODATION_TEXT[a] for a in need["accommodation_keys"]],
                "written_by_person_id": holders[number]["id"], "recorded_at": f"{starts}T13:00:00+05:30"})
            self.records["consents"].append({
                "id": uid("support_consent", f"{key}:{year}"), "pupil_key": key, "plan_id": plan_id,
                "given_on": consent_date.isoformat(), "given_by_role": "primary guardian",
                "scope": "learning-support plan and sharing with the Class teacher and subject teachers",
                "recorded_at": f"{consent_date.isoformat()}T14:00:00+05:30"})
            for when, label_review in ((dt.date(year, 9, 18), "mid-year review"), (dt.date(year + 1, 1, 22), "annual review")):
                if when.isoformat() < starts:
                    continue
                self.records["reviews"].append({
                    "id": uid("support_review", f"{key}:{year}:{label_review}"), "pupil_key": key, "plan_id": plan_id,
                    "date": when.isoformat(), "kind": label_review,
                    "outcome": rng.choice(REVIEW_OUTCOMES), "reviewed_by_person_id": holders[number]["id"],
                    "family_attended": rng.chance(0.85), "recorded_at": f"{when.isoformat()}T15:30:00+05:30"})
            for accommodation in need["accommodation_keys"]:
                exam = accommodation in EXAM_ACCOMMODATIONS
                self.records["accommodations"].append({
                    "id": uid("accommodation", f"{key}:{year}:{accommodation}"), "pupil_key": key, "plan_id": plan_id,
                    "kind": accommodation, "description": ACCOMMODATION_TEXT[accommodation],
                    "scope": "school examinations and periodic tests" if exam else "classroom and school day",
                    "valid_from": starts, "valid_to": f"{year + 1}-03-31",
                    "board_concession": exam and enrolment["class"] in ("X", "XII"),
                    "authorised_by_role": "principal", "is_exemption": False})
        self.caseloads = getattr(self, "caseloads", {})
        self.caseloads[year] = caseload

    def accommodations_for(self, key, year):
        label = session_label(year)
        return [a for a in self.records["accommodations"] if a["pupil_key"] == key and a["valid_from"] <= f"{year + 1}-03-31"
                and a["valid_to"] >= f"{year}-04-01" and a["scope"].startswith("school examinations")]


EXAM_ACCOMMODATIONS = {"extra_time", "reader", "scribe", "calculator_permitted", "separate_room", "rest_breaks",
                       "enlarged_print", "simplified_language_paper"}
PLAN_GOALS = {
    "foundational": ["Join group activities with prompts for 15 minutes", "Use two-word phrases to make requests",
                     "Follow a three-step routine with a visual schedule"],
    "primary": ["Read grade-level text aloud with support for decoding", "Write a five-sentence paragraph with a planner",
                "Complete mathematics tasks with concrete materials", "Use a checklist to finish class work"],
    "older": ["Plan answers within the time allowed using extra time well", "Use assistive reading tools independently",
              "Break projects into dated steps and meet them", "Self-advocate for agreed accommodations"],
}
REVIEW_OUTCOMES = ["goals partly met; continue the plan", "goals met; set the next goals", "progress steady; adjust provisions",
                   "good progress; reduce prompting"]
