"""Session enrolments, roll numbers, teaching groups, practical batches and clubs.

A pupil's enrolment gives their Class and Section for a session. Teaching
groups follow the curriculum allocation (curriculum.TRACKS): whole-Section
groups, two practical batches of a Section (17 + 18), and cross-Section band
groups built from subject choices, each at most 35 pupils (brief s3). Practical
groups over 18 split into batches for their doubles. Every III-XII pupil has
one main club; club groups meet on working Saturdays.
"""

import math

from .choices import COMBINATIONS
from .curriculum import BAND_SECTIONS, TRACKS, section_lines, track
from .ids import uid
from .plan import CLASSES, SECTIONS, SESSION_YEARS, session_label
from .rng import stream

THEORY_CAP = 35
PRACTICAL_CAP = 18
CLUB_CAP = 35  # a club group is no larger than a Section, like every other teaching group
CLUBS = [
    ("reading", "Readers' Circle"), ("expression", "Expression Club (English and Hindi)"),
    ("heritage", "Sanskrit and Heritage Club"), ("science", "Science Club"), ("mathematics", "Mathematics Club"),
    ("computing", "Computing Club"), ("environment", "Eco Club"), ("visual-art", "Visual Arts Club"),
    ("performing-arts", "Performing Arts Club"), ("community-service", "Community Service Club"),
]
CLUB_BANDS = {"III-V": ("III", "IV", "V"), "VI-VIII": ("VI", "VII", "VIII"), "IX-XII": ("IX", "X", "XI", "XII")}
LAB_COURSES = {"PHY042", "CHE043", "BIO044", "CS083", "PSY037", "IT402", "SCI086", "SCI-IX25"}


def split_even(members, cap):
    """Split a sorted list into the fewest groups of at most cap, sizes as equal as possible."""
    if not members:
        return []
    count = math.ceil(len(members) / cap)
    size, extra = divmod(len(members), count)
    groups, start = [], 0
    for index in range(count):
        end = start + size + (1 if index < extra else 0)
        groups.append(members[start:end])
        start = end
    return groups


class Groups:
    def __init__(self, population, choices):
        self.population = population
        self.choices = choices
        self.enrolments = {}    # (pupil, year) -> enrolment record
        self.sections = {}      # (year, class, section) -> [pupil keys by roll]
        self.groups = {}        # group id -> group record
        self.membership = {}    # (pupil, year) -> [group ids]
        self.bands = {}         # (year, class, band) -> [group ids]
        self.batches = {}       # (year, class, section) -> (batch1 keys, batch2 keys)
        self.clubs = {}         # (pupil, year) -> club key

    def section_of(self, key, year):
        index = self.population.class_index(key, year)
        if index >= CLASSES.index("XI"):
            return self.choices.stream_section[key]
        return self.population.pupils[key]["section_at_entry"]

    def build(self):
        for year in SESSION_YEARS:
            self._enrol(year)
            self._section_groups(year)
            self._band_groups(year)
            self._club_groups(year)
        return self

    # -- enrolments ------------------------------------------------------------
    def _enrol(self, year):
        buckets = {}
        for key in self.population.enrolled(year):
            class_name = CLASSES[self.population.class_index(key, year)]
            buckets.setdefault((class_name, self.section_of(key, year)), []).append(key)
        for (class_name, section), members in sorted(buckets.items()):
            assert len(members) == 35, (year, class_name, section, len(members))
            pupils = self.population.pupils
            ordered = sorted(members, key=lambda k: (pupils[k]["given_name"], pupils[k]["family_name"], k))
            self.sections[(year, class_name, section)] = ordered
            for roll, key in enumerate(ordered, start=1):
                self.enrolments[(key, year)] = {
                    "id": uid("enrolment", f"{key}:{year}"), "pupil_key": key, "session": session_label(year),
                    "session_year": year, "class": class_name, "section": section, "roll_no": f"{roll:02d}",
                    "starts_on": f"{year}-04-01", "ends_on": f"{year + 1}-03-31",
                    "section_session_id": uid("section_session", f"{year}:{class_name}:{section}"),
                }
            # Practical batches of the Section: alternate down the roll so batches stay mixed.
            self.batches[(year, class_name, section)] = (ordered[0::2], ordered[1::2])  # 18 + 17

    def _add_group(self, year, class_name, key, course, members, kind, sections, role=None, parent=None):
        gid = uid("group", f"{year}:{class_name}:{key}")
        self.groups[gid] = {"id": gid, "key": f"{session_label(year)}:{class_name}:{key}", "session_year": year,
                            "class": class_name, "course": course, "kind": kind, "sections": list(sections),
                            "members": list(members), "role": role, "parent_group_id": parent}
        for pupil in members:
            self.membership.setdefault((pupil, year), []).append(gid)
        return gid

    # -- whole-Section groups and Section batches ------------------------------------
    def _section_groups(self, year):
        for (y, class_name, section), members in sorted(self.sections.items()):
            if y != year:
                continue
            seen = set()
            for grid in ("weekday", "saturday"):
                for form, what, _, _, _ in section_lines(class_name, section, year, grid):
                    if form == "section" and what not in seen:
                        seen.add(what)
                        self._add_group(year, class_name, f"{section}:{what}", what, members, "section", [section])
                    elif form == "pair" and ("pair",) + tuple(what) not in seen:
                        seen.add(("pair",) + tuple(what))
                        batch1, batch2 = self.batches[(year, class_name, section)]
                        for course in what:
                            if course not in seen:
                                seen.add(course)
                                parent = self._add_group(year, class_name, f"{section}:{course}", course, members, "section", [section])
                            else:
                                parent = uid("group", f"{year}:{class_name}:{section}:{course}")
                            for number, batch in ((1, batch1), (2, batch2)):
                                self._add_group(year, class_name, f"{section}:{course}:batch{number}", course, batch,
                                                "practical_batch", [section], parent=parent)

    # -- cross-Section bands ---------------------------------------------------
    def _band_groups(self, year):
        for class_name in CLASSES:
            lines = TRACKS[track(class_name, year)]["weekday"] + TRACKS[track(class_name, year)]["saturday"]
            bands = sorted({what for form, what, *_ in lines if form == "band"})
            for band in bands:
                sections = BAND_SECTIONS[band]
                pupils = [k for s in sections for k in self.sections[(year, class_name, s)]]
                parts = self._band_parts(band, class_name, year, pupils)
                ids = []
                covered = []
                for part_key, course, members, role in parts:
                    for index, chunk in enumerate(split_even(sorted(members), THEORY_CAP), start=1):
                        gid = self._add_group(year, class_name, f"{band}:{part_key}:{index}", course, chunk, "band", sections, role=role)
                        ids.append(gid)
                        covered.extend(chunk)
                        if course in LAB_COURSES and len(chunk) > PRACTICAL_CAP:
                            for number, batch in enumerate(split_even(chunk, PRACTICAL_CAP), start=1):
                                self._add_group(year, class_name, f"{band}:{part_key}:{index}:batch{number}", course, batch,
                                                "practical_batch", sections, parent=gid)
                assert sorted(covered) == sorted(pupils), (year, class_name, band)  # every pupil in exactly one group
                self.bands[(year, class_name, band)] = ids

    def _band_parts(self, band, class_name, year, pupils):
        c = self.choices
        if band == "LANG":
            return [("hindi", "HINB085", [k for k in pupils if c.language[k] == "HIN"], "language_2"),
                    ("sanskrit", "SAN122", [k for k in pupils if c.language[k] == "SAN"], "language_2")]
        if band == "LANG-R2":
            return [("hindi-r2", "HIN-IX25", [k for k in pupils if c.language[k] == "HIN"], "R2"),
                    ("sanskrit-r2", "SAN-IX25", [k for k in pupils if c.language[k] == "SAN"], "R2")]
        if band == "LANG-R3":
            return [("sanskrit-r3", "SAN-IX25", [k for k in pupils if c.language[k] == "HIN"], "R3"),
                    ("hindi-r3", "HIN-IX25", [k for k in pupils if c.language[k] == "SAN"], "R3")]
        if band == "IT":
            enrich = "ENRICH-IX25" if track(class_name, year) == "secondary_new_ix" else "ENRICH-IXX"
            return [("it402", "IT402", [k for k in pupils if c.it402[k]], "optional"),
                    ("enrichment", enrich, [k for k in pupils if not c.it402[k]], "enrichment")]
        combo = {k: c.combination[k] for k in pupils}
        if band == "SCI-X":
            return [("maths", "MAT041", [k for k in pupils if combo[k] in ("PCM_CS", "PCMB")], "main"),
                    ("biology-pcb", "BIO044", [k for k in pupils if combo[k] == "PCB"], "main")]
        if band == "SCI-Y":
            return [("biology-pcmb", "BIO044", [k for k in pupils if combo[k] == "PCMB"], "main"),
                    ("cs", "CS083", [k for k in pupils if combo[k] == "PCM_CS"], "main"),
                    ("pe", "PE048", [k for k in pupils if combo[k] == "PCB"], "main")]
        if band == "COM-Z":
            return [("maths", "MAT041", [k for k in pupils if combo[k] == "COM_MATHS"], "main"),
                    ("pe", "PE048", [k for k in pupils if combo[k] == "COM_PE"], "main")]
        if band == "SIXTH":
            return [("cs6", "CS083", [k for k in pupils if c.sixth.get(k) == "CS083"], "sixth"),
                    ("pe6", "PE048", [k for k in pupils if c.sixth.get(k) == "PE048"], "sixth"),
                    ("enrichment", "ENRICH-XIXII", [k for k in pupils if not c.sixth.get(k)], "enrichment")]
        raise KeyError(band)

    # -- clubs -----------------------------------------------------------------
    def _club_groups(self, year):
        for band, classes in CLUB_BANDS.items():
            members = {}
            for class_name in classes:
                for section in SECTIONS:
                    for key in self.sections[(year, class_name, section)]:
                        previous = self.clubs.get((key, year - 1))
                        rng = stream(f"clubs:{key}:{year}")
                        if previous and not rng.chance(0.12):
                            club = previous
                        else:
                            club = rng.choice(CLUBS)[0]
                        self.clubs[(key, year)] = club
                        members.setdefault(club, []).append(key)
            for club, _ in CLUBS:
                for index, chunk in enumerate(split_even(sorted(members.get(club, [])), CLUB_CAP), start=1):
                    self._add_group(year, band, f"CLUB:{club}:{index}", "CLUB", chunk, "club", [], role=club)

    # -- queries ---------------------------------------------------------------
    def subject_enrolments(self):
        """One record per pupil, session and course, with the groups that carry it."""
        records = []
        for (pupil, year), gids in sorted(self.membership.items()):
            by_course = {}
            for gid in gids:
                group = self.groups[gid]
                by_course.setdefault(group["course"], []).append(group)
            for course, groups in sorted(by_course.items()):
                main = [g for g in groups if g["kind"] != "practical_batch"]
                batch = [g for g in groups if g["kind"] == "practical_batch"]
                role = next((g["role"] for g in main if g["role"]), "compulsory")
                level = None
                if course == "MATH-IXX" and CLASSES.index(self.enrolments[(pupil, year)]["class"]) == CLASSES.index("X"):
                    level = self.choices.maths_level.get(pupil)
                records.append({
                    "id": uid("subject_enrolment", f"{pupil}:{year}:{course}"), "pupil_key": pupil,
                    "session": session_label(year), "course": course, "role": role,
                    "board_paper_level": level, "group_ids": sorted(g["id"] for g in main),
                    "batch_group_ids": sorted(g["id"] for g in batch),
                    "starts_on": f"{year}-04-01", "ends_on": f"{year + 1}-03-31",
                })
        return records


def build_groups(population, choices):
    return Groups(population, choices).build()
