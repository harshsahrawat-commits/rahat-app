"""Competency observations, term rubric grades and practical/project evidence.

Contract, "Foundational/other competency evidence": for every active pupil at
least one observation per learning area in each month with eligible teaching
days, from a finite catalogue of areas and indicators, with assessor, evidence
reference and status. Observation dates are days the pupil was in class.
Term grades follow each stage's scale: HPC levels (Beginner, Proficient,
Advanced) in Balvatika-II, Delhi's three-point A-C co-scholastic grades in
III-VIII (delhi-elementary-2022 s6-7), A-E in IX-X (cbse-secondary-2025 s4.5)
and the nine-point scale in XI-XII (HPE_SecP2_2026-27). Practical and project
evidence lists each pupil's required experiments, files, programs, projects
and vivas, with rubric components; only selected work is reproduced in full
in the representative fixtures.
"""

import datetime as dt
import json
from pathlib import Path

from .ability import area_of, proportion
from .calendar import session_calendar
from .curriculum import SENIOR_SUBJECTS
from .ids import uid
from .plan import CLASSES, STAGE_OF, new_ix_scheme, session_label
from .rng import stream

AREAS = {
    "foundational": [
        ("physical", "Physical development", ["Gross motor control in play", "Fine motor control with tools", "Healthy habits and self-care"]),
        ("socio_emotional", "Socio-emotional and ethical development", ["Plays and shares with peers", "Expresses feelings in words", "Follows class agreements"]),
        ("cognitive", "Cognitive development", ["Sorts and classifies objects", "Counts and compares quantities", "Asks questions and predicts"]),
        ("language_literacy", "Language and literacy development", ["Listens and responds to stories", "Recognises letters and sounds", "Speaks in complete sentences"]),
        ("aesthetic_cultural", "Aesthetic and cultural development", ["Explores colours and materials", "Joins songs and rhythm", "Takes part in role play"]),
        ("learning_habits", "Positive learning habits", ["Stays with a task", "Takes care of materials", "Tries again after a mistake"]),
    ],
    "preparatory": [
        ("computing", "Computing: computational thinking and AI", ["Breaks a task into steps", "Finds patterns", "Uses devices safely"], "COMP-PREP"),
        ("art", "Art", ["Uses lines, colours and shapes", "Creates from observation", "Talks about own work"], "ART-PREP"),
        ("music", "Music", ["Keeps rhythm", "Sings in tune with the group", "Responds to music through movement"], "MUS-PREP"),
        ("physical_education", "Physical Education", ["Shows agility and balance", "Plays fairly in team games", "Joins warm-up and yoga"], "PE-PREP"),
        ("work_education", "Work education", ["Completes simple practical tasks", "Keeps the workspace tidy", "Cooperates in group work"], None),
        ("social_emotional", "Social and emotional skills", ["Shows empathy", "Manages frustration", "Works with others"], None),
    ],
    "middle": [
        ("computing", "Computing: computational thinking and AI", ["Writes and tests an algorithm", "Explains how an AI tool decides", "Uses data responsibly"], "COMP-MID"),
        ("art", "Art", ["Plans and completes an art work", "Uses a range of media", "Reflects on artists' work"], "ART-MID"),
        ("music", "Music", ["Performs a song or rhythm piece", "Recognises musical forms", "Composes a short phrase"], "MUS-MID"),
        ("physical_education", "Physical Education", ["Applies skills in a game", "Shows fitness and endurance", "Practises yoga safely"], "PE-MID"),
        ("skill_education", "Skill education (Kaushal Bodh)", ["Uses tools safely", "Follows project steps", "Reflects on the work done"], "KB-MID"),
        ("social_emotional", "Social and emotional skills", ["Self-awareness", "Responsible decisions", "Collaboration"], None),
    ],
    "secondary_legacy": [
        ("art_education", "Art Education", ["Expression and creativity", "Participation and process", "Appreciation and reflection"], "ARTED-IXX"),
        ("hpe", "Health and Physical Education", ["Games and sports", "Health and fitness", "Health and activity card"], "HPE-IXX"),
        ("work_experience", "Work Experience (SEWA)", ["Plans the SEWA project", "Serves the community", "Documents the experience"], "WE-IXX"),
    ],
    "secondary_new_ix": [
        ("art_education", "Art Education", ["Visual arts", "Music", "Theatre and dance"], "ARTED-IX25"),
        ("pewb", "Physical Education and Well-being", ["Practical skills", "Project and sports file", "Well-being practices"], "PEWB-IX25"),
        ("individuals_in_society", "Individuals in Society", ["Inquiry into a social issue", "Reflection", "Participation"], "IIS-IX25"),
        ("ctai", "Computational Thinking and AI module", ["Algorithmic thinking", "AI concepts", "Project work"], "CTAI-IX25"),
        ("vocational", "Vocational Education (Kaushal Vikas)", ["Demonstration of skill", "Site-visit learning", "Portfolio"], "VOC-IX25"),
    ],
    "senior": [
        ("hpe", "Health and Physical Education", ["Games and sports", "Health and fitness", "Health and activity card"], "HPE-XIXII"),
        ("work_experience", "Work Experience (SEWA)", ["Plans the SEWA project", "Serves the community", "Documents the experience"], "WE-XIXII"),
        ("general_studies", "General Studies", ["Engages with current issues", "Uses evidence in discussion", "Presents findings"], "GS-XIXII"),
    ],
}
NINE_POINT = ["A1", "A2", "B1", "B2", "C1", "C2", "D1", "D2", "E"]
TITLES = json.loads((Path(__file__).parent / "data/practical_titles.json").read_text(encoding="utf-8"))
KB_PROJECTS = [("work with life forms", "Kitchen garden: growing and caring for vegetables"),
               ("work with materials and machines", "Simple repair and making: a working toy from waste"),
               ("work in human services", "Community service: a school-neighbourhood cleanliness survey")]


def catalogue_key(class_name, year):
    stage = STAGE_OF[class_name]
    if stage in ("balvatika", "early"):
        return "foundational"
    if stage == "secondary":
        return "secondary_new_ix" if class_name == "IX" and new_ix_scheme(year) else "secondary_legacy"
    return stage


def level(share):
    return "Beginner" if share < 0.55 else ("Proficient" if share < 0.8 else "Advanced")


class Competency:
    def __init__(self, world, attendance, assessment):
        self.world = world
        self.attendance = attendance
        self.assessment = assessment
        self.term_grades = []
        self.evidence = []
        self.term_index = {}   # (pupil, year, area, term) -> grade record
        self.not_observed = set()  # (pupil, year, area, "YYYY-MM") months with no observation

    def catalogue(self):
        rows = []
        for key, areas in AREAS.items():
            for area in areas:
                code, title, indicators = area[0], area[1], area[2]
                for number, indicator in enumerate(indicators, start=1):
                    rows.append({"id": uid("competency_indicator", f"{key}:{code}:{number}"), "catalogue": key, "area": code,
                                 "area_title": title, "number": number, "indicator": indicator,
                                 "course": area[3] if len(area) > 3 else None})
        return rows

    def _assessor(self, year, class_name, section, area):
        course = area[3] if len(area) > 3 else None
        if course:
            gid = uid("group", f"{year}:{class_name}:{section}:{course}")
            teacher = self.assessment.group_teacher[year].get(gid)
            if teacher:
                return teacher
        return self.world.timetables[year].class_teacher_person(class_name, section)

    def observations(self, year, emit):
        calendar = session_calendar(year)
        label = session_label(year)
        groups = self.world.groups
        for class_name in CLASSES:
            catalogue = catalogue_key(class_name, year)
            days = calendar.eligible_days(class_name)
            by_month = {}
            for day in days:
                by_month.setdefault((day.year, day.month), []).append(day)
            for section in ("A", "B", "C", "D", "E"):
                for key in groups.sections[(year, class_name, section)]:
                    pupil = self.world.population.pupils[key]
                    for area in AREAS[catalogue]:
                        assessor = self._assessor(year, class_name, section, area)
                        shares = []
                        for month_index, (month, month_days) in enumerate(sorted(by_month.items())):
                            rng = stream(f"observe:{key}:{year}:{area[0]}:{month[0]}-{month[1]:02d}")
                            present = [d for d in month_days if (key, d) not in self.attendance.not_present]
                            indicator = (month_index % len(area[2])) + 1
                            record = {"id": uid("competency_observation", f"{key}:{year}:{area[0]}:{month[0]}-{month[1]:02d}"),
                                      "pupil_id": pupil["id"], "session": label, "class": class_name, "section": section,
                                      "catalogue": catalogue, "area": area[0],
                                      "indicator_id": uid("competency_indicator", f"{catalogue}:{area[0]}:{indicator}"),
                                      "month": f"{month[0]}-{month[1]:02d}", "assessor_person_id": assessor}
                            if not present:
                                self.not_observed.add((key, year, area[0], f"{month[0]}-{month[1]:02d}"))
                                # Away for every school day of the month (an approved medical spell): the
                                # month keeps its record, saying why nothing could be observed.
                                emit(record | {"date": None, "level": None, "evidence_reference": None, "status": "not_observed",
                                               "reason": "absent on every school day of the month",
                                               "recorded_at": f"{month_days[-1].isoformat()}T14:30:00+05:30"})
                                continue
                            date = rng.choice(present)
                            share = proportion(key, area_key_for_ability(area[0]), year, f"observe:{area[0]}:{month}",
                                               difficulty=0.6 - 0.07 * month_index)
                            shares.append((month, share))
                            emit(record | {"date": date.isoformat(), "level": level(share),
                                           "evidence_reference": f"portfolio/{label}/{class_name}-{section}/{pupil['admission_no']}/{area[0]}/{month[0]}-{month[1]:02d}",
                                           "status": "observed", "reason": None,
                                           "recorded_at": f"{date.isoformat()}T14:30:00+05:30"})
                        self._term_grades(year, class_name, key, catalogue, area, shares)

    def _term_grades(self, year, class_name, key, catalogue, area, shares):
        label = session_label(year)
        terms = {1: [s for m, s in shares if 4 <= m[1] <= 9 and m[0] == year],
                 2: [s for m, s in shares if not (4 <= m[1] <= 9 and m[0] == year)]}
        for term, values in terms.items():
            if not values:
                continue
            mean = sum(values) / len(values)
            if catalogue == "foundational":
                grade, scale = level(mean), "HPC levels"
            elif catalogue in ("preparatory", "middle"):
                grade, scale = ("A" if mean >= 0.8 else "B" if mean >= 0.6 else "C"), "Delhi three-point A-C"
            elif catalogue == "secondary_legacy":
                grade, scale = ("A" if mean >= 0.8 else "B" if mean >= 0.65 else "C" if mean >= 0.5 else "D" if mean >= 0.35 else "E"), "CBSE five-point A-E"
            elif catalogue == "senior":
                # E on the nine-point scale asks the pupil to improve before the Board result; every
                # canonical XI-XII pupil clears the internal subjects, so grades stop at D2.
                index = min(7, max(0, int((1 - mean) * 10)))
                grade, scale = NINE_POINT[index], "CBSE nine-point A1-E"
            else:
                grade, scale = level(mean), "school descriptors (no official numeric scheme retrieved)"
                if area[0] == "ctai":
                    grade, scale = ("completed" if term == 2 else "in_progress"), "module completion status"
            record = {"id": uid("term_grade", f"{key}:{year}:{area[0]}:{term}"), "pupil_id": self.world.population.pupils[key]["id"],
                      "session": label, "class": class_name, "term": term, "catalogue": catalogue, "area": area[0],
                      "grade": grade, "scale": scale, "observations_used": len(values)}
            self.term_grades.append(record)
            self.term_index[(key, year, area[0], term)] = record

    # -- practical and project evidence ---------------------------------------------------------
    def build_evidence(self, year):
        calendar = session_calendar(year)
        label = session_label(year)
        groups = self.world.groups
        pop = self.world.population
        for (key, y), gids in sorted(groups.membership.items()):
            if y != year:
                continue
            class_name = groups.enrolments[(key, year)]["class"]
            courses = {groups.groups[g]["course"] for g in gids}
            pupil = pop.pupils[key]
            rng = stream(f"evidence:{key}:{year}")
            entries = []
            if class_name in ("XI", "XII"):
                for course in sorted(courses & set(SENIOR_SUBJECTS)):
                    entries += self._senior_evidence(key, year, class_name, course, rng)
            elif class_name in ("IX", "X"):
                science = "SCI-IX25" if "SCI-IX25" in courses else "SCI086"
                for n in range(1, 11):
                    entries.append((science, "activity", f"Science practical activity {n} (prescribed list)", None))
                maths = "MATH-IX25" if "MATH-IX25" in courses else "MATH-IXX"
                for n in range(1, 9):
                    entries.append((maths, "activity", f"Mathematics lab activity {n}", None))
                if "IT402" in courses:
                    for tool in ("Writer", "Calc", "Base"):
                        for n in range(1, 6):
                            entries.append(("IT402", "practical_file_problem", f"LibreOffice {tool} problem {n}", None))
                    entries.append(("IT402", "project", "Interdisciplinary case study with forms and reports in Base", None))
            elif STAGE_OF[class_name] == "middle":
                for strand, title in KB_PROJECTS:
                    entries.append(("KB-MID", "project", f"{title} ({strand})", {"written_test": "10%", "viva": "30%", "activity_book": "30%",
                                                                                  "portfolio": "10%", "teacher_observation": "20%"}))
            # Work is spread over the pupil's own school weekdays (X and XII stop at Board study leave),
            # on days the pupil was in class.
            days = [d for d in calendar.eligible_days(class_name) if d.weekday() < 5 and (key, d) not in self.attendance.not_present]
            step = max(1, (len(days) - 10) // (len(entries) + 1))
            for index, (course, kind, title, rubric) in enumerate(entries):
                day = days[min(len(days) - 1, 10 + index * step)]
                share = proportion(key, area_of(course), year, f"evidence:{course}:{index}", difficulty=-0.7)
                self.evidence.append({"id": uid("practical_evidence", f"{key}:{year}:{course}:{index}"), "pupil_id": pupil["id"],
                                      "session": label, "class": class_name, "course": course, "kind": kind, "title": title,
                                      "date": day.isoformat(), "rubric": rubric, "completion": "completed",
                                      "quality": level(share), "assessor_person_id": self.assessment.group_teacher[year].get(
                                          next((g for g in groups.membership[(key, year)] if groups.groups[g]["course"] == course
                                                and groups.groups[g]["kind"] in ("section", "band")), None)),
                                      "work_reference": f"work/{label}/{pupil['admission_no']}/{course}/{index + 1:02d}"})

    def _senior_evidence(self, key, year, class_name, course, rng):
        entries = []
        title_key = {"PHY042": "Physics", "CHE043": "Chemistry", "BIO044": "Biology"}.get(course)
        if title_key:
            titles = TITLES[f"{title_key}-{class_name}"]
            needed = SENIOR_SUBJECTS[course].get("minima", {}).get("experiments", 10)
            for n in range(needed):
                entries.append((course, "experiment", titles[n % len(titles)] + (f" (repeat {n // len(titles) + 1})" if n >= len(titles) else ""), None))
            entries.append((course, "practical_record", "Practical record book", None))
            entries.append((course, "investigatory_project", "Investigatory project", None))
        elif course == "CS083":
            programs = 20 if class_name == "XI" else 15
            for n in range(1, programs + 1):
                entries.append((course, "program", f"Python program {n} (report file)", None))
            if class_name == "XII":
                for n in range(1, 6):
                    entries.append((course, "sql_query_set", f"SQL query set {n}", None))
            entries.append((course, "project", "Programming project", None))
        elif course == "PSY037":
            entries.append((course, "experiment" if class_name == "XI" else "psychological_test", "Practical experiment/test with report", None))
            entries.append((course, "practical_file", "Practical file", None))
            entries.append((course, "project_file" if class_name == "XI" else "case_profile", "Project file or case profile", None))
        elif course == "PE048":
            for item in ("Fitness test (Khelo India / BPFT)", "Skill test in chosen sport", "Yogic practices", "Record file"):
                entries.append((course, "practical", item, None))
        components = dict(SENIOR_SUBJECTS[course][class_name])
        if SENIOR_SUBJECTS[course]["kind"] == "project":
            for name in components:
                entries.append((course, "project_stage", name.replace("_", " "), {name: components[name]}))
        entries.append((course, "viva", "Viva voce", None))
        return entries


def area_key_for_ability(area):
    return {"computing": "computing", "ctai": "computing", "art": "arts", "art_education": "arts", "music": "arts",
            "aesthetic_cultural": "arts", "physical_education": "sport", "physical": "sport", "hpe": "sport", "pewb": "sport",
            "skill_education": "science", "vocational": "computing", "cognitive": "maths", "language_literacy": "language",
            "general_studies": "social", "individuals_in_society": "social"}.get(area, "language")
