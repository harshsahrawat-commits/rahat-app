"""Responsibilities, teacher assignment and the clash-free weekly timetable for each session.

Plan, Stage 2 step 5: demand comes from the curriculum allocations; teachers
are assigned to groups by qualification and stage, least-loaded first, within
28 periods a week (18 for the five coordinators, 22 for the ten heads of
department), counting a working Saturday's periods in the same week. Lessons
are placed tightest first (labs and multi-teacher blocks before single
lessons), each placement checked against Section, teacher and room occupancy
in real clock time (Balvatika's blocks and the I-XII periods share teachers and
rooms). A bounded repair step moves one blocking lesson; if a lesson still
cannot be placed the run fails rather than overload anyone.
"""

from .curriculum import BAND_SECTIONS, COURSE_TABLE, QUALIFICATION_ALSO, TRACKS, section_lines, track
from .groups import LAB_COURSES
from .ids import uid
from .plan import CLASSES, SECTIONS, STAGE_OF, session_label
from .rng import stream
from .staff import DEPARTMENTS, holder_on

import datetime as dt

DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri")
MAIN_PERIODS = {1: (465, 505), 2: (505, 545), 3: (545, 585), 4: (585, 625),
                5: (655, 695), 6: (695, 735), 7: (735, 775), 8: (775, 815)}
BAL_PERIODS = {1: (530, 570), 2: (570, 610), 3: (630, 670), 4: (670, 710)}
DOUBLE_STARTS = {"main": (1, 2, 3, 5, 6, 7), "bal": (1, 3)}
CAPS = {"normal": 28, "coordinator": 18, "head_of_department": 22}
SATURDAY_CAP = 5  # of a working Saturday's 8 periods, leaving room to fit everyone's lessons together
COORDINATOR_SCOPES = [("Balvatika-I to II", ("Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II")),
                      ("III-V", ("III", "IV", "V")), ("VI-VIII", ("VI", "VII", "VIII")),
                      ("IX-X", ("IX", "X")), ("XI-XII", ("XI", "XII"))]
ALWAYS_ROOM = {"computer_lab", "sports", "art", "music", "library", "skill"}
DOUBLE_ONLY_ROOM = {"physics_lab", "chemistry_lab", "biology_lab", "psychology_lab"}
DOUBLES_IN_LAB = {"IT402": "computer_lab", "CS083": "computer_lab"}


def mask(start, end):
    first, last = (start - 450) // 5, (end - 450) // 5
    return ((1 << (last - first)) - 1) << first


def period_mask(grid, start, duration):
    periods = BAL_PERIODS if grid == "bal" else MAIN_PERIODS
    begin = periods[start][0]
    end = periods[start + duration - 1][1]
    return mask(begin, end) if grid == "bal" or start + duration - 1 <= 4 or start >= 5 else None


def grid_of(class_name):
    return "bal" if STAGE_OF[class_name] == "balvatika" else "main"


def expanded(quals):
    result = set(quals)
    for q in quals:
        result.update(QUALIFICATION_ALSO.get(q, []))
    return result


class Teacher:
    __slots__ = ("post", "person", "quals", "pool", "cap", "weekday", "saturday", "items", "roles", "bal_ct", "extra_weekday")

    def __init__(self, post, person):
        self.post, self.person = post, person
        self.quals = expanded(post["qualification_keys"])
        self.pool = post["pool"]
        self.cap = CAPS["normal"]
        self.weekday = 0
        self.saturday = 0
        self.items = []
        self.roles = []
        self.bal_ct = False          # a Balvatika Class teacher's mornings are taken by her own Section
        self.extra_weekday = 0

    def load(self):
        return self.weekday + self.saturday


class Part:
    __slots__ = ("group_id", "course", "teacher", "room_req", "room", "band_rooms", "note", "item")

    def __init__(self, group_id, course, room_req, band_rooms=(), note=None, item=None):
        self.group_id, self.course, self.room_req = group_id, course, room_req
        self.band_rooms = band_rooms
        self.teacher = None
        self.room = None
        self.note = note
        self.item = item


class Unit:
    __slots__ = ("key", "class_name", "grid", "day_kind", "duration", "sections", "parts", "spread", "fixed",
                 "slot", "form")

    def __init__(self, key, class_name, grid, day_kind, duration, sections, parts, spread, form, fixed=None):
        self.key, self.class_name, self.grid, self.day_kind = key, class_name, grid, day_kind
        self.duration, self.sections, self.parts, self.spread = duration, sections, parts, spread
        self.form, self.fixed, self.slot = form, fixed, None


class SessionTimetable:
    def __init__(self, year, staff, groups):
        self.year = year
        self.staff = staff
        self.groups = groups
        self.rng = stream(f"timetable:{year}")
        day = dt.date(year, 4, 1)
        self.teachers = {}
        for post in staff["posts"]:
            if post["category"] == "teacher":
                self.teachers[post["post_key"]] = Teacher(post, holder_on(staff, post["post_key"], day))
        self.rooms = {}
        self.responsibilities = []
        self.units = []
        self.items = {}  # (group id, course, slot role) -> teacher post key

    # -- responsibilities ------------------------------------------------------
    def assign_responsibilities(self):
        t = self.teachers
        by_pool = lambda pool, qual=None: sorted(k for k, v in t.items() if v.pool == pool and (qual is None or qual in v.post["qualification_keys"]))
        class_teacher = {}
        ey = by_pool("early_years")
        early_sections = [(c, s) for c in CLASSES[:5] for s in SECTIONS]
        cross_ey = by_pool("cross_stage", "early_years")[0]
        for (c, s) in early_sections:
            class_teacher[(c, s)] = cross_ey if (c, s) == ("Balvatika-II", "E") else ey.pop(0)
        primary = [k for k in by_pool("primary") if t[k].post["qualification_keys"] == ["primary"]]
        for c in ("III", "IV", "V"):
            for s in SECTIONS:
                class_teacher[(c, s)] = primary.pop(0)
        middle = by_pool("middle_secondary")
        by_dept = {}
        for k in middle:
            by_dept.setdefault(t[k].post["qualification_keys"][0], []).append(k)
        rotation = ["tgt_english", "tgt_maths", "tgt_science", "tgt_social", "tgt_hindi", "tgt_science", "tgt_maths", "tgt_english", "tgt_social"]
        index = 0
        for c in ("VI", "VII", "VIII", "IX", "X"):
            for s in SECTIONS:
                while not by_dept.get(rotation[index % len(rotation)]):
                    index += 1
                class_teacher[(c, s)] = by_dept[rotation[index % len(rotation)]].pop(0)
                index += 1
        senior_choice = {"A": ["pgt_physics", "pgt_maths"], "B": ["pgt_chemistry", "pgt_biology"],
                         "C": ["pgt_accountancy", "pgt_business"], "D": ["pgt_economics", "pgt_business"],
                         "E": ["pgt_history", "pgt_polsci"]}
        senior = by_pool("senior")
        used = set()
        for c_index, c in enumerate(("XI", "XII")):
            for s in SECTIONS:
                wanted = senior_choice[s][c_index]
                pick = next(k for k in senior if k not in used and t[k].post["qualification_keys"][0] == wanted)
                used.add(pick)
                class_teacher[(c, s)] = pick
        cts = set(class_teacher.values())
        assert len(cts) == 75
        for (c, s), post_key in sorted(class_teacher.items(), key=lambda kv: (CLASSES.index(kv[0][0]), kv[0][1])):
            t[post_key].roles.append(("class_teacher", f"{c}-{s}"))
            self._responsibility(post_key, "class_teacher", f"{c}-{s}")
        self.class_teacher = class_teacher
        # Coordinators: experienced teachers of the stage who are not Class teachers.
        pools = {"Balvatika-I to II": ("primary", "early_years"), "III-V": ("primary", "primary"),
                 "VI-VIII": ("middle_secondary", None), "IX-X": ("middle_secondary", None), "XI-XII": ("senior", None)}
        taken = set(cts)
        for scope, _ in COORDINATOR_SCOPES:
            pool, qual = pools[scope]
            options = [k for k in by_pool(pool, qual) if k not in taken]
            pick = min(options, key=lambda k: (t[k].person["joined_on"], k))
            taken.add(pick)
            t[pick].cap = CAPS["coordinator"]
            t[pick].roles.append(("stage_coordinator", scope))
            self._responsibility(pick, "stage_coordinator", scope)
        for dept, title, quals in DEPARTMENTS:
            options = [k for k, v in t.items() if k not in taken and v.post["qualification_keys"][0] in quals]
            pick = min(options, key=lambda k: (t[k].person["joined_on"], k))
            taken.add(pick)
            t[pick].cap = CAPS["head_of_department"]
            t[pick].roles.append(("head_of_department", title))
            self._responsibility(pick, "head_of_department", title)

    def _responsibility(self, post_key, role, scope):
        person = self.teachers[post_key].person
        self.responsibilities.append({
            "id": uid("responsibility", f"{self.year}:{role}:{scope}"), "session": session_label(self.year),
            "role": role, "scope": scope, "person_id": person["id"], "post_key": post_key,
            "starts_on": f"{self.year}-04-01", "ends_on": f"{self.year + 1}-03-31",
            "recorded_at": f"{self.year}-03-28T10:00:00+05:30", "assigned_by_role": "principal",
        })

    # -- units -----------------------------------------------------------------
    def build_units(self):
        g = self.groups
        for class_name in CLASSES:
            grid = grid_of(class_name)
            for section in SECTIONS:
                home = f"home:{class_name}:{section}"
                for day_kind in ("weekday", "saturday"):
                    for form, what, singles, doubles, role in section_lines(class_name, section, self.year, day_kind):
                        if form == "section":
                            gid = uid("group", f"{self.year}:{class_name}:{section}:{what}")
                            for n in range(singles + doubles):
                                duration = 1 if n < singles else 2
                                req = self._room_req(what, duration, False)
                                if req in ("art", "music") or (day_kind == "saturday" and req == "library"):
                                    req = f"{req}_or_home"  # the special room when free, otherwise the classroom
                                if day_kind == "saturday" and what == "COMP-PREP":
                                    req = "computer_lab_or_home"  # unplugged CT activities when the labs are full
                                part = Part(gid, what, req, band_rooms=(home,), item=(gid, what, "main", role, section))
                                self.units.append(Unit(f"{class_name}-{section}:{what}:{day_kind}:{n}", class_name, grid, day_kind,
                                                       duration, (f"{class_name}:{section}",), [part],
                                                       (f"{class_name}:{section}", what), form))
                        elif form == "pair":
                            a, b = what
                            for n in range(doubles):
                                first, second = (a, b) if n % 2 == 0 else (b, a)
                                parts = []
                                for number, course in ((1, first), (2, second)):
                                    batch = uid("group", f"{self.year}:{class_name}:{section}:{course}:batch{number}")
                                    parent = uid("group", f"{self.year}:{class_name}:{section}:{course}")
                                    parts.append(Part(batch, course, self._pair_room(course), band_rooms=(home,),
                                                      item=(parent, course, "main", "specialist", section)))
                                self.units.append(Unit(f"{class_name}-{section}:pair:{a}+{b}:{day_kind}:{n}", class_name, grid,
                                                       day_kind, 2, (f"{class_name}:{section}",), parts,
                                                       (f"{class_name}:{section}", f"pair:{a}+{b}"), form))
            for day_kind in ("weekday", "saturday"):
                for form, what, singles, doubles, role in TRACKS[track(class_name, self.year)][day_kind]:
                    if form != "band":
                        continue
                    sections = tuple(f"{class_name}:{s}" for s in BAND_SECTIONS[what])
                    homes = tuple(f"home:{class_name}:{s}" for s in BAND_SECTIONS[what])
                    group_ids = g.bands[(self.year, class_name, what)]
                    for n in range(singles + doubles):
                        duration = 1 if n < singles else 2
                        parts = []
                        labs_used = {}
                        for gid in group_ids:
                            group = g.groups[gid]
                            course = group["course"]
                            batches = [b for b in g.groups.values() if b["parent_group_id"] == gid] if duration == 2 else []
                            if duration == 2 and batches and course in LAB_COURSES:
                                for number, batch in enumerate(sorted(batches, key=lambda b: b["key"]), start=1):
                                    req = self._band_batch_room(course, number)
                                    capacity = 4 if req == "computer_lab" else 1
                                    if req != "home" and labs_used.get(req, 0) >= capacity:
                                        req = "home"  # the lab is taken by another batch of this block this week
                                    if req != "home":
                                        labs_used[req] = labs_used.get(req, 0) + 1
                                    note = "alternates weekly with the batch in the laboratory" if req == "home" else None
                                    parts.append(Part(batch["id"], course, req, band_rooms=homes, note=note,
                                                      item=(gid, course, "main" if number == 1 else f"batch{number}", "specialist", None)))
                            else:
                                req = self._room_req(course, duration, True)
                                note = None
                                if req.endswith("_lab"):
                                    # Small groups need no batches, but two of them in one block cannot share one lab:
                                    # as for batches, a group whose lab is taken alternates weekly with it.
                                    capacity = 4 if req == "computer_lab" else 1
                                    if labs_used.get(req, 0) >= capacity:
                                        req, note = "home", "alternates weekly with the group in the laboratory"
                                    else:
                                        labs_used[req] = labs_used.get(req, 0) + 1
                                parts.append(Part(gid, course, req, band_rooms=homes, note=note,
                                                  item=(gid, course, "main", "specialist", None)))
                        self.units.append(Unit(f"{class_name}:{what}:{day_kind}:{n}", class_name, "main", day_kind, duration,
                                               sections, parts, (class_name, what), "band"))
        # One school-wide club period: working Saturdays, period 8, every III-XII Section.
        club_groups = sorted((grp for grp in g.groups.values() if grp["kind"] == "club" and grp["session_year"] == self.year),
                             key=lambda grp: grp["key"])
        club_sections = tuple(f"{c}:{s}" for c in CLASSES[CLASSES.index("III"):] for s in SECTIONS)
        parts = [Part(grp["id"], "CLUB", "club", item=(grp["id"], "CLUB", "main", "adviser", None)) for grp in club_groups]
        self.units.append(Unit("CLUB:saturday", "III", "main", "saturday", 1, club_sections, parts, ("school", "CLUB"),
                               "club", fixed=(5, 8)))

    def _room_req(self, course, duration, band):
        room = COURSE_TABLE[course][5]
        if course in DOUBLES_IN_LAB:
            return DOUBLES_IN_LAB[course] if duration == 2 else "home"
        if room in DOUBLE_ONLY_ROOM:
            return room if duration == 2 else "home"
        if room in ALWAYS_ROOM:
            return room if room != "skill" else "skill_or_home"
        return "home"

    @staticmethod
    def _pair_room(course):
        room = COURSE_TABLE[course][5]
        if course in ("SCI086", "SCI-IX26"):
            return "science_lab"
        return room if room else "home"

    @staticmethod
    def _band_batch_room(course, number):
        room = COURSE_TABLE[course][5]
        if room == "computer_lab":
            return "computer_lab"
        return room if number == 1 else "home"

    # -- teacher assignment -------------------------------------------------------
    def qualifies(self, teacher, course):
        quals = COURSE_TABLE[course][4]
        if "any_teacher" in quals:
            return teacher.pool != "physical_education" or course == "CLUB"
        if "enrichment" in quals:
            return teacher.pool in ("middle_secondary", "senior", "cross_stage") or "gs" in teacher.quals
        return bool(teacher.quals & set(quals))

    def rank(self, teacher, course):
        quals = COURSE_TABLE[course][4]
        if "enrichment" in quals:
            return 0 if "enrichment_lead" in teacher.quals else {"middle_secondary": 1, "cross_stage": 2, "senior": 3}.get(teacher.pool, 4)
        if "any_teacher" in quals:
            return {"primary": 0, "middle_secondary": 1, "cross_stage": 2, "early_years": 3, "senior": 4}.get(teacher.pool, 5)
        for index, q in enumerate(quals):
            if q in teacher.post["qualification_keys"]:
                return index
        return len(quals)

    def _item_class(self, key):
        return self._item_classes.get(key)

    def assign_teachers(self, previous=None):
        demand = {}
        self._item_classes = {}
        # Items taught at the same moment (parts of one lesson) need different teachers.
        mates = {}
        for unit in self.units:
            keys = [part.item[:3] for part in unit.parts]
            for key in keys:
                mates.setdefault(key, set()).update(k for k in keys if k != key)
        for unit in self.units:
            for part in unit.parts:
                key = part.item[:3]
                entry = demand.setdefault(key, {"weekday": 0, "saturday": 0, "role": part.item[3],
                                               "section": part.item[4], "class": unit.class_name, "parts": []})
                entry[unit.day_kind] += unit.duration
                entry["parts"].append(part)
                self._item_classes[key] = unit.class_name
        # Scarce items first: fewest qualified teachers, then largest load.
        def scarcity(item):
            key, entry = item
            course = key[1]
            options = sum(1 for t in self.teachers.values() if self.qualifies(t, course))
            return (0 if key[2] == "main" else 1, options, -(entry["weekday"] + entry["saturday"]), str(key))
        companion = {}
        # Class teachers take their own Section's class-teacher lessons first.
        for key, entry in sorted(demand.items(), key=lambda kv: str(kv[0])):
            if entry["role"] != "class_teacher":
                continue
            post_key = self.class_teacher[(entry["class"], entry["section"])]
            teacher = self.teachers[post_key]
            if self.qualifies(teacher, key[1]):
                teacher.weekday += entry["weekday"]
                teacher.saturday += entry["saturday"]
                teacher.items.append(key)
                self.items[key] = post_key
                companion[(key[0], key[1])] = post_key
                for part in entry["parts"]:
                    part.teacher = post_key
                if STAGE_OF[entry["class"]] == "balvatika":
                    teacher.bal_ct = True
        for key, entry in sorted(demand.items(), key=scarcity):
            if key in self.items:
                continue
            gid, course, slot = key
            need = entry["weekday"] + entry["saturday"]
            balvatika = STAGE_OF.get(entry["class"]) == "balvatika"

            def available(t):
                if not self.qualifies(t, course) or t.load() + need > t.cap:
                    return False
                if any(self.items.get(m) == t.post["post_key"] for m in mates.get(key, ())):
                    return False
                # A Class's Saturday blocks leave few free periods: spread its Sections over teachers.
                if entry["saturday"] and entry["section"]:
                    same = sum(1 for k in t.items if k[1] == course and self._item_class(k) == entry["class"]
                               and demand[k]["saturday"])
                    if same >= 3:
                        return False
                if t.saturday + entry["saturday"] > SATURDAY_CAP:
                    return False
                # I-II have no clubs, so their Saturday teachers must be free in the club period.
                if course == "CLUB" and any(self._item_class(k) in ("I", "II") and demand[k]["saturday"] for k in t.items):
                    return False
                if entry["saturday"] and entry["class"] in ("I", "II") and "CLUB" in {k[1] for k in t.items}:
                    return False
                if t.bal_ct and entry["weekday"]:
                    # Only the cross-stage Balvatika Class teacher takes a few lessons outside her block hours.
                    return t.pool == "cross_stage" and not balvatika and t.extra_weekday + entry["weekday"] <= 8
                return True
            candidates = [t for t in self.teachers.values() if available(t)]
            if slot != "main":
                avoid = companion.get((gid, course))
                candidates = [t for t in candidates if t.post["post_key"] != avoid] or candidates
            if not candidates:
                raise RuntimeError(f"No qualified teacher with capacity for {course} {gid} in {self.year}")
            ct = self.class_teacher.get((entry["class"], entry["section"])) if entry["section"] else None

            def score(t):
                preferred = 0
                if entry["role"] == "class_teacher" and t.post["post_key"] == ct:
                    preferred = -100
                elif entry["section"] and t.post["post_key"] == ct:
                    preferred = -5
                if previous and previous.get((entry["class"], entry["section"], course)) == t.post["post_key"]:
                    preferred -= 3
                return (preferred, self.rank(t, course), t.load() / t.cap, t.post["post_key"])
            chosen = min(candidates, key=score)
            chosen.weekday += entry["weekday"]
            chosen.saturday += entry["saturday"]
            if chosen.bal_ct:
                chosen.extra_weekday += entry["weekday"]
            chosen.items.append(key)
            if slot == "main":
                companion[(gid, course)] = chosen.post["post_key"]
            self.items[key] = chosen.post["post_key"]
            for part in entry["parts"]:
                part.teacher = chosen.post["post_key"]

    # -- scheduling -------------------------------------------------------------
    ATTEMPTS = 12

    def schedule(self):
        room_types = {}
        for room in self.staff_rooms:
            room_types.setdefault(room["type"], []).append(room["key"])
        self.room_types = room_types
        self.attempts = {}
        for day_kind in ("weekday", "saturday"):
            units = [u for u in self.units if u.day_kind == day_kind]
            days = list(range(5)) if day_kind == "weekday" else [5]
            for attempt in range(self.ATTEMPTS):
                self.attempt = attempt
                for unit in units:
                    unit.slot = None
                    for part in unit.parts:
                        part.room = None
                if self._place_all(units, days):
                    self.attempts[day_kind] = attempt + 1
                    break
            else:
                raise RuntimeError(f"Timetable {self.year}: {day_kind} grid not placed after {self.ATTEMPTS} attempts")

    def _place_all(self, units, days):
        self.sec_busy, self.teacher_busy, self.room_busy, self.spread = {}, {}, {}, {}
        self.grid_units = units
        jitter = stream(f"timetable:{self.year}:order:{self.attempt}")
        noise = {u.key: jitter.random() for u in sorted(units, key=lambda u: u.key)}

        def difficulty(u):
            teachers = {p.teacher for p in u.parts}
            special = sum(1 for p in u.parts if p.room_req not in ("home",))
            heavy = max(self.teachers[t].load() for t in teachers)
            shake = noise[u.key] * 3 if self.attempt else 0
            return (0 if u.fixed else 1, 0 if u.grid == "bal" else 1, -u.duration, -len(teachers), -special,
                    -heavy + shake, u.key)
        unplaced = [unit for unit in sorted(units, key=difficulty) if not self._place(unit, days, depth=2)]
        return not unplaced or self._local_search(units, days)

    # -- min-conflicts local search (fallback when the greedy pass leaves lessons unplaced) --
    def _slot_cost(self, unit, day, start, occupancy):
        m = period_mask(unit.grid, start, unit.duration)
        if m is None:
            return None
        cost = 0
        for section in unit.sections:
            for p in range(start, start + unit.duration):
                cost += sum(1 for other in occupancy.get((section, day, p), ()) if other is not unit)
        for part in unit.parts:
            cost += sum(1 for other, omask in self.teacher_busy.get((part.teacher, day), []) if other is not unit and omask & m)
        if unit.day_kind == "weekday" and unit.form != "club":
            used = self.spread.get((unit.spread, day), 0) - (unit.duration if unit.slot and unit.slot[0] == day else 0)
            cost += max(0, used + unit.duration - 2)
        return cost

    def _ls_remove(self, unit, occupancy):
        day, start = unit.slot
        for section in unit.sections:
            for p in range(start, start + unit.duration):
                occupancy[(section, day, p)].remove(unit)
        for part in unit.parts:
            self.teacher_busy[(part.teacher, day)] = [e for e in self.teacher_busy[(part.teacher, day)] if e[0] is not unit]
            if part.room:
                self.room_busy[(part.room, day)] = [e for e in self.room_busy[(part.room, day)] if e[0] is not unit]
            part.room = None
        self.spread[(unit.spread, day)] -= unit.duration
        unit.slot = None

    def _ls_add(self, unit, day, start, occupancy):
        m = period_mask(unit.grid, start, unit.duration)
        unit.slot = (day, start)
        for section in unit.sections:
            for p in range(start, start + unit.duration):
                occupancy.setdefault((section, day, p), []).append(unit)
        rooms = self._rooms_for(unit, day, m)
        for part in unit.parts:
            self.teacher_busy.setdefault((part.teacher, day), []).append((unit, m))
            if rooms:
                part.room = rooms[id(part)]
                self.room_busy.setdefault((part.room, day), []).append((unit, m))
        self.spread[(unit.spread, day)] = self.spread.get((unit.spread, day), 0) + unit.duration
        return rooms is not None

    def _local_search(self, units, days, max_steps=60000):
        rng = stream(f"timetable:{self.year}:local-search:{self.attempt}")
        occupancy = {}
        for (section, day, p), unit in self.sec_busy.items():
            occupancy.setdefault((section, day, p), []).append(unit)
        domain = {u.key: [(d, s) for d, s in self._candidates(u, days) if period_mask(u.grid, s, u.duration) is not None]
                  for u in units}
        room_ok = {}
        for unit in sorted(units, key=lambda u: u.key):
            if unit.slot is None:
                costs = [(self._slot_cost(unit, d, s, occupancy), d, s) for d, s in domain[unit.key]]
                _, d, s = min(costs, key=lambda c: (c[0], c[1], c[2]))
                room_ok[unit.key] = self._ls_add(unit, d, s, occupancy)
            else:
                room_ok[unit.key] = all(p.room for p in unit.parts)

        def cost_now(unit):
            return self._slot_cost(unit, *unit.slot, occupancy) + (0 if room_ok[unit.key] else 1)
        by_key = {u.key: u for u in units}
        conflicted = {u.key for u in units if cost_now(u) > 0}
        tabu = {}
        for step in range(max_steps):
            if not conflicted:
                break
            keys = sorted(conflicted)
            unit = by_key[keys[rng.below(len(keys))]]
            if unit.fixed:
                conflicted.discard(unit.key)
                continue
            old = unit.slot
            neighbours = self._neighbours(unit, occupancy)
            self._ls_remove(unit, occupancy)
            best, best_slots = None, []
            for d, s in domain[unit.key]:
                if tabu.get((unit.key, d, s), -1) > step and (d, s) != old:
                    continue
                c = self._slot_cost(unit, d, s, occupancy)
                rooms = self._rooms_for(unit, d, period_mask(unit.grid, s, unit.duration))
                c += 0 if rooms is not None else 1
                if best is None or c < best:
                    best, best_slots = c, [(d, s)]
                elif c == best:
                    best_slots.append((d, s))
            d, s = best_slots[rng.below(len(best_slots))] if best_slots else old
            tabu[(unit.key, old[0], old[1])] = step + 10
            room_ok[unit.key] = self._ls_add(unit, d, s, occupancy)
            for other in neighbours | self._neighbours(unit, occupancy) | {unit}:
                if other.slot is None:
                    continue
                if not room_ok.get(other.key, True) or other is unit:
                    room_ok[other.key] = all(p.room for p in other.parts)
                if cost_now(other) > 0:
                    conflicted.add(other.key)
                else:
                    conflicted.discard(other.key)
        if conflicted:
            return False
        # Rebuild the single-occupant Section map the rest of the module expects.
        self.sec_busy = {key: units_[0] for key, units_ in occupancy.items() if units_}
        return all(all(p.room for p in u.parts) for u in units)

    def _neighbours(self, unit, occupancy):
        day, start = unit.slot
        found = set()
        for section in unit.sections:
            for p in range(start, start + unit.duration):
                found.update(occupancy.get((section, day, p), ()))
        for part in unit.parts:
            found.update(other for other, _ in self.teacher_busy.get((part.teacher, day), []))
            if part.room:
                found.update(other for other, _ in self.room_busy.get((part.room, day), []))
        found.discard(unit)
        return found

    def _candidates(self, unit, days):
        starts = [unit.fixed[1]] if unit.fixed else (
            list(DOUBLE_STARTS[unit.grid]) if unit.duration == 2 else list((BAL_PERIODS if unit.grid == "bal" else MAIN_PERIODS)))
        day_list = [unit.fixed[0]] if unit.fixed else days
        rng = stream(f"timetable:{self.year}:slots:{self.attempt}:{unit.key}")
        options = []
        for day in day_list:
            used = self.spread.get((unit.spread, day), 0)
            for start in starts:
                options.append(((used, rng.random()), day, start))
        options.sort()
        return [(d, s) for _, d, s in options]

    def _conflicts(self, unit, day, start):
        """Units blocking this placement, or None when the slot is impossible regardless."""
        m = period_mask(unit.grid, start, unit.duration)
        if m is None:
            return None
        periods = range(start, start + unit.duration)
        blockers = set()
        limit = 2 if unit.form != "club" else 99
        if self.spread.get((unit.spread, day), 0) + unit.duration > limit and unit.day_kind == "weekday":
            return None
        for section in unit.sections:
            for p in periods:
                other = self.sec_busy.get((section, day, p))
                if other:
                    blockers.add(other)
        for part in unit.parts:
            for other, omask in self.teacher_busy.get((part.teacher, day), []):
                if omask & m and other is not unit:
                    blockers.add(other)
        return blockers

    def _rooms_for(self, unit, day, m):
        """Choose a room for every part, or return None."""
        chosen = {}
        taken = set()

        def free(room_key):
            if room_key in taken:
                return False
            return all(not (omask & m) for _, omask in self.room_busy.get((room_key, day), []))
        for part in sorted(unit.parts, key=lambda p: (p.room_req in ("home", "skill_or_home"), p.group_id)):
            req = part.room_req
            if req == "club":
                # Only III-XII classrooms: their own pupils are at clubs in this period.
                pool = [f"home:{c}:{s}" for c in CLASSES[CLASSES.index("III"):] for s in SECTIONS] + [
                    r for kind in ("library", "art", "music", "skill", "computer_lab", "physics_lab", "chemistry_lab",
                                   "biology_lab", "psychology_lab", "sports") for r in self.room_types[kind]]
            elif req == "home":
                pool = list(part.band_rooms) + self.room_types["library"] + self.room_types["skill"]
            elif req.endswith("_or_home"):
                pool = self.room_types[req[:-len("_or_home")]] + list(part.band_rooms)
            elif req == "science_lab":
                pool = self.room_types["physics_lab"] + self.room_types["chemistry_lab"] + self.room_types["biology_lab"]
            else:
                pool = self.room_types[req]
            pick = next((r for r in pool if free(r)), None)
            if pick is None:
                return None
            chosen[id(part)] = pick
            taken.add(pick)
        return chosen

    def _commit(self, unit, day, start, rooms):
        m = period_mask(unit.grid, start, unit.duration)
        unit.slot = (day, start)
        for section in unit.sections:
            for p in range(start, start + unit.duration):
                self.sec_busy[(section, day, p)] = unit
        for part in unit.parts:
            self.teacher_busy.setdefault((part.teacher, day), []).append((unit, m))
            part.room = rooms[id(part)]
            self.room_busy.setdefault((part.room, day), []).append((unit, m))
        self.spread[(unit.spread, day)] = self.spread.get((unit.spread, day), 0) + unit.duration

    def _release(self, unit):
        day, start = unit.slot
        for section in unit.sections:
            for p in range(start, start + unit.duration):
                if self.sec_busy.get((section, day, p)) is unit:
                    del self.sec_busy[(section, day, p)]
        for part in unit.parts:
            self.teacher_busy[(part.teacher, day)] = [e for e in self.teacher_busy[(part.teacher, day)] if e[0] is not unit]
            self.room_busy[(part.room, day)] = [e for e in self.room_busy[(part.room, day)] if e[0] is not unit]
            part.room = None
        self.spread[(unit.spread, day)] -= unit.duration
        unit.slot = None

    def _try(self, unit, day, start):
        blockers = self._conflicts(unit, day, start)
        if blockers is None or blockers:
            return False
        rooms = self._rooms_for(unit, day, period_mask(unit.grid, start, unit.duration))
        if rooms is None:
            return False
        self._commit(unit, day, start, rooms)
        return True

    def _place(self, unit, days, depth):
        candidates = self._candidates(unit, days)
        for day, start in candidates:
            if self._try(unit, day, start):
                return True
        if depth <= 0:
            return False
        # Repair: free a slot held by up to three movable lessons, place this one, then re-place
        # the moved lessons (each may in turn move one more). Undo everything if that fails.
        options = []
        for day, start in candidates:
            blockers = self._conflicts(unit, day, start)
            if blockers and len(blockers) <= 3 and not any(b.fixed for b in blockers):
                options.append((len(blockers), day, start, sorted(blockers, key=lambda b: b.key)))
        options.sort(key=lambda o: (o[0], o[1], o[2]))
        for _, day, start, blockers in options[:12]:
            snapshot = self._snapshot()
            for b in blockers:
                self._release(b)
            if self._try(unit, day, start) and all(self._place(b, days, depth - 1) for b in blockers):
                return True
            self._restore(snapshot)
        return False

    def _snapshot(self):
        return (dict(self.sec_busy), {k: list(v) for k, v in self.teacher_busy.items()},
                {k: list(v) for k, v in self.room_busy.items()}, dict(self.spread),
                [(u, u.slot, [p.room for p in u.parts]) for u in self.grid_units])

    def _restore(self, snapshot):
        sec, teacher, room, spread, units = snapshot
        self.sec_busy, self.teacher_busy, self.room_busy, self.spread = sec, teacher, room, spread
        for unit, slot, rooms in units:
            unit.slot = slot
            for part, value in zip(unit.parts, rooms):
                part.room = value

    # -- output --------------------------------------------------------------------
    def records(self):
        rows = []
        label = session_label(self.year)
        for unit in sorted(self.units, key=lambda u: u.key):
            day, start = unit.slot
            for index, part in enumerate(unit.parts):
                teacher = self.teachers[part.teacher]
                rows.append({
                    "id": uid("timetable_slot", f"{self.year}:{unit.key}:{index}"), "session": label,
                    "grid": "balvatika_blocks" if unit.grid == "bal" else "periods",
                    "day_kind": unit.day_kind, "day": "Sat" if day == 5 else DAYS[day], "start_period": start,
                    "periods": unit.duration, "class": unit.class_name if unit.form != "club" else "III-XII",
                    "sections": [s.split(":")[1] if unit.form != "club" else s for s in unit.sections],
                    "form": unit.form, "group_id": part.group_id, "course": part.course,
                    "teacher_person_id": teacher.person["id"], "teacher_post_key": part.teacher,
                    "room_id": uid("room", part.room), "note": part.note, "unit_key": unit.key,
                    "effective_from": f"{self.year}-04-01", "effective_to": f"{self.year + 1}-03-31",
                })
        return rows

    def loads(self):
        return {key: {"weekday": t.weekday, "saturday": t.saturday, "cap": t.cap} for key, t in self.teachers.items()}

    def class_teacher_person(self, class_name, section):
        return self.teachers[self.class_teacher[(class_name, section)]].person["id"]

    def lessons_by_teacher(self):
        """{post key: {day index: [(start, periods, unit, part)]}} from the placed timetable."""
        result = {}
        for unit in self.units:
            day, start = unit.slot
            for part in unit.parts:
                result.setdefault(part.teacher, {}).setdefault(day, []).append((start, unit.duration, unit, part))
        return result


def build_timetable(year, staff, groups, rooms, previous=None):
    session = SessionTimetable(year, staff, groups)
    session.staff_rooms = rooms
    session.assign_responsibilities()
    session.build_units()
    session.assign_teachers(previous)
    session.schedule()
    return session
