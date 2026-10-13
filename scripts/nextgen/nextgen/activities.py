"""Houses, councils, clubs, teams and the 24 major events of each session.

Brief s6. Houses (Udaigiri green, Nilgiri blue, Himgiri yellow, Vikrant red):
membership persists, siblings share a house, and new families go to the
house with the fewest current pupils without moving anyone. Councils: 16
junior posts (leaders from V, deputies from IV) and 16 senior posts (leaders
XII, deputies XI) a session, appointed for May-March by pupil nomination and a
teacher panel under the Principal, each council with one dated resignation and
replacement. Clubs meet in the Saturday club period (timetable.py); every
member has a participation state for every session held. Events take their
dates and cancellations from calendar.py; every pupil scheduled for an event
has a participation state; house competitions have contests whose places
earn 10/6/4 points, ties share the average of the places they occupy and the
next place is skipped, cancelled events award nothing, and the house totals
reconcile with the individual and team awards.
"""

import datetime as dt
from fractions import Fraction as F

from .ability import strength
from .assessment import fstr
from .calendar import club_period_event, session_calendar, stage_range
from .groups import CLUB_BANDS
from .ids import uid
from .lookup import name_on, principal_on
from .plan import CLASSES, SESSION_YEARS, session_label
from .rng import stream

HOUSES = [("udaigiri", "Udaigiri", "green"), ("nilgiri", "Nilgiri", "blue"), ("himgiri", "Himgiri", "yellow"),
          ("vikrant", "Vikrant", "red")]
HOUSE_KEYS = [h[0] for h in HOUSES]
PLACE_POINTS = [10, 6, 4, 0]
COUNCIL_POSTS = [("head_boy", "Head Boy", "leader", "male", None), ("head_girl", "Head Girl", "leader", "female", None),
                 ("deputy_head_boy", "Deputy Head Boy", "deputy", "male", None),
                 ("deputy_head_girl", "Deputy Head Girl", "deputy", "female", None),
                 ("sports_captain", "Sports Captain", "leader", None, None), ("sports_vice_captain", "Sports Vice-Captain", "deputy", None, None),
                 ("cultural_captain", "Cultural Captain", "leader", None, None),
                 ("cultural_vice_captain", "Cultural Vice-Captain", "deputy", None, None)] + \
                [(f"house_captain_{h}", f"House Captain, {name}", "leader", None, h) for h, name, _ in HOUSES] + \
                [(f"house_vice_captain_{h}", f"House Vice-Captain, {name}", "deputy", None, h) for h, name, _ in HOUSES]
COUNCILS = {"junior": {"leader": "V", "deputy": "IV"}, "senior": {"leader": "XII", "deputy": "XI"}}
RESIGNATION_REASONS = {"junior": ["family moving to a distant part of the city for some months, travelling daily was too long",
                                  "asked to step down to focus on health after an illness"],
                       "senior": ["stepped down to concentrate on Board examination preparation",
                                  "stepped down after joining the state-level sports camp"]}
CLUB_ACTIVITIES = {
    "reading": ["book talk", "reading circle", "author study", "library treasure hunt", "book review writing"],
    "expression": ["extempore speaking", "story writing", "debate practice", "poetry reading", "skit rehearsal"],
    "heritage": ["shloka recitation", "heritage walk planning", "Sanskrit word games", "festival traditions"],
    "science": ["simple circuits", "model making", "microscope work", "science quiz", "kitchen chemistry"],
    "mathematics": ["puzzles and patterns", "math games", "olympiad practice", "origami geometry"],
    "computing": ["block coding", "unplugged algorithms", "data and charts", "AI ethics discussion"],
    "environment": ["composting", "water audit", "tree survey", "waste segregation drive"],
    "visual-art": ["still life drawing", "clay work", "poster design", "Madhubani patterns"],
    "performing-arts": ["choir practice", "folk dance", "rhythm and percussion", "drama games"],
    "community-service": ["neighbourhood clean-up planning", "donation drive", "letters to senior citizens", "road safety awareness"],
}
TEAMS = [("football-u14-boys", "Football U-14 (boys)", ("VI", "VIII"), "male", 16),
         ("football-u17-boys", "Football U-17 (boys)", ("IX", "XI"), "male", 16),
         ("basketball-u14-girls", "Basketball U-14 (girls)", ("VI", "VIII"), "female", 12),
         ("basketball-u17-girls", "Basketball U-17 (girls)", ("IX", "XI"), "female", 12),
         ("kabaddi-u17-boys", "Kabaddi U-17 (boys)", ("IX", "XII"), "male", 12),
         ("athletics-squad", "Athletics squad", ("VI", "XII"), None, 24),
         ("chess-team", "Chess team", ("V", "XII"), None, 8),
         ("yoga-team", "Yoga team", ("VI", "XII"), None, 10)]
# Contests inside each house competition: (key, title, form, team size per house, Classes).
CONTESTS = {
    "house-debate": [("debate", "Inter-house debate final", "team", 2, ("IX", "XII"))],
    "house-quiz": [("quiz-junior", "Junior quiz", "team", 3, ("III", "V")), ("quiz-middle", "Middle quiz", "team", 3, ("VI", "VIII")),
                   ("quiz-senior", "Senior quiz", "team", 3, ("IX", "XII"))],
    "poetry": [("poetry-junior", "Poetry recitation, III-V", "team", 2, ("III", "V")),
               ("poetry-middle", "Poetry recitation, VI-VIII", "team", 2, ("VI", "VIII"))],
    "athletics": [(f"heat-{age}-{g}", f"100 m heat, {label} {g}s", "individual", 1, classes)
                  for age, label, classes in (("u10", "Under-10", ("III", "IV")), ("u12", "Under-12", ("V", "VI")),
                                              ("u14", "Under-14", ("VII", "VIII")), ("u17", "Under-17", ("IX", "XI")))
                  for g in ("boy", "girl")],
    "house-music": [("music-group", "Group song", "team", 6, ("III", "XII"))],
    "sports-day": [(f"race-{age}-{g}", f"Final, 100 m {label} {g}s", "individual", 1, classes)
                   for age, label, classes in (("u10", "Under-10", ("III", "IV")), ("u12", "Under-12", ("V", "VI")),
                                               ("u14", "Under-14", ("VII", "VIII")), ("u17", "Under-17", ("IX", "XI")))
                   for g in ("boy", "girl")] + [("relay-senior", "4 x 100 m relay, senior", "team", 4, ("IX", "XI"))],
    "house-dance": [("dance-group", "Group dance", "team", 8, ("III", "XII"))],
    "maths-olympiad": [("olympiad-junior", "Olympiad, III-V", "team", 2, ("III", "V")),
                       ("olympiad-middle", "Olympiad, VI-VIII", "team", 2, ("VI", "VIII")),
                       ("olympiad-senior", "Olympiad, IX-XI", "team", 2, ("IX", "XI"))],
    "house-kabaddi": [("kabaddi", "Kabaddi", "team", 7, ("VI", "XI")), ("basketball", "Basketball", "team", 5, ("VI", "XI"))],
}
ROLE_OF_KIND = {"house_competition": "participant", "sport": "participant", "arts": "participant",
                "exhibition": "exhibitor_or_visitor", "service": "volunteer"}


def class_span(first, last):
    return CLASSES[CLASSES.index(first):CLASSES.index(last) + 1]


def placings(rng, houses):
    """Places for the four houses with an occasional two-way tie; returns [(house, place, points as Fraction)]."""
    order = list(houses)
    rng.shuffle(order)
    groups = [[h] for h in order]
    if rng.chance(0.12):
        at = rng.below(3)
        groups[at] = groups[at] + groups[at + 1]
        del groups[at + 1]
    result, position = [], 0
    for group in groups:
        occupied = PLACE_POINTS[position:position + len(group)]
        points = F(sum(occupied), len(group))
        for house in sorted(group):
            result.append((house, position + 1, points))
        position += len(group)
    return result


class Activities:
    def __init__(self, world, attendance):
        self.world = world
        self.attendance = attendance
        self.memberships = []
        self.house_of = {}
        self.responsibilities = []
        self.council_appointments, self.council_vacancies = [], []
        self.club_sessions, self.teams, self.team_members = [], [], []
        self.contests, self.contest_results, self.awards, self.house_points = [], [], [], []
        self.house_totals = []

    def build(self):
        self._houses()
        for year in SESSION_YEARS:
            self._staff_roles(year)
            self._councils(year)
            self._teams(year)
            self._contests(year)
        return self

    # -- houses ------------------------------------------------------------------------------
    def _houses(self):
        pop, groups = self.world.population, self.world.groups
        counts = {h: 0 for h in HOUSE_KEYS}
        family_house = {}
        for year in SESSION_YEARS:
            active = pop.enrolled(year)
            # Pupils who left after XII no longer count towards the balance.
            counts = {h: 0 for h in HOUSE_KEYS}
            for key in active:
                if key in self.house_of:
                    counts[self.house_of[key]] += 1
            new = [k for k in active if k not in self.house_of]
            for key in sorted(new, key=lambda k: (pop.pupils[k]["family_key"], k)):
                family = pop.pupils[key]["family_key"]
                if family in family_house:
                    house, basis = family_house[family], "sibling_shares_house"
                else:
                    low = min(counts.values())
                    options = [h for h in HOUSE_KEYS if counts[h] == low]
                    house = stream(f"house:{family}").choice(options)
                    basis = "balanced_new_allocation" if year > 2021 else "opening_allocation"
                    family_house[family] = house
                self.house_of[key] = house
                counts[house] += 1
                last = max(y for y in SESSION_YEARS if (key, y) in groups.enrolments)
                completes = groups.enrolments[(key, last)]["class"] == "XII"
                pupil = pop.pupils[key]
                start = f"{year}-04-01" if pupil["entry_year"] > 2021 else None
                self.memberships.append({
                    "id": uid("house_membership", key), "pupil_id": pupil["id"], "house": house,
                    "house_name": dict((h, n) for h, n, _ in HOUSES)[house], "starts_on": start or "2021-04-01",
                    "membership_before_record": pupil["entry_year"] <= 2021 and year == 2021,
                    "ends_on": f"{last + 1}-03-31" if completes else None,
                    "end_reason": "completed Class XII" if completes else None, "basis": basis,
                    "recorded_at": f"{year}-04-01T10:00:00+05:30"})
        self.memberships.sort(key=lambda m: m["id"])

    # -- staff roles: house masters and council advisers ---------------------------------------
    def _staff_roles(self, year):
        tt = self.world.timetables[year]
        # Teachers without a timetabled responsibility this session; a role stays with last session's
        # post where that post is still free, so house masters do not change every year.
        taken = {r["post_key"] for r in tt.responsibilities}
        senior = sorted(k for k, t in tt.teachers.items() if t.pool in ("middle_secondary", "senior") and k not in taken)
        primary = sorted(k for k, t in tt.teachers.items() if t.pool == "primary" and k not in taken)
        roles = [("house_master", name, senior) for _, name, _ in HOUSES] + [("council_adviser", "senior council", senior),
                                                                              ("council_adviser", "junior council", primary)]
        rng = stream(f"activities:roles:{year}")
        previous = {(r["role"], r["scope"]): r["post_key"] for r in self.responsibilities if r["session"] == session_label(year - 1)}
        used = set()
        for role, scope, pool in roles:
            keep = previous.get((role, scope))
            post_key = keep if keep in pool and keep not in used else rng.choice([k for k in pool if k not in used])
            used.add(post_key)
            person = tt.teachers[post_key].person
            self.responsibilities.append({"id": uid("responsibility", f"{year}:{role}:{scope}"), "session": session_label(year),
                                          "role": role, "scope": scope, "person_id": person["id"], "post_key": post_key,
                                          "starts_on": f"{year}-04-01", "ends_on": f"{year + 1}-03-31",
                                          "recorded_at": f"{year}-03-28T10:00:00+05:30", "assigned_by_role": "principal",
                                          "periods_a_week": 0})

    def adviser(self, year, council):
        return next(r["person_id"] for r in self.responsibilities
                    if r["session"] == session_label(year) and r["role"] == "council_adviser" and r["scope"] == f"{council} council")

    # -- councils ------------------------------------------------------------------------------
    def _councils(self, year):
        pop, groups = self.world.population, self.world.groups
        calendar = session_calendar(year)
        start = next(d for d in calendar.main_weekdays if d.month == 5)  # first school weekday of May
        end = dt.date(year + 1, 3, 31)
        principal = principal_on(self.world, start)["id"]
        for council, levels in COUNCILS.items():
            rng = stream(f"council:{council}:{year}")
            used = set()
            holders = []
            for post_key, title, level, gender, house in COUNCIL_POSTS:
                class_name = levels[level]
                pool = [k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] == class_name and k not in used
                        and (gender is None or pop.pupils[k]["gender"] == gender) and (house is None or self.house_of[k] == house)]
                key = rng.choice(pool)
                used.add(key)
                holders.append((post_key, title, level, gender, house, class_name, key))
                self.council_appointments.append(self._appointment(year, council, post_key, title, key, class_name, start, end,
                                                                   principal, "pupil nomination and teacher panel under the Principal"))
            # One resignation and replacement in each council each year.
            post_key, title, level, gender, house, class_name, key = rng.choice(holders)
            vacated = rng.choice([d for d in calendar.main_weekdays if dt.date(year, 9, 15) <= d <= dt.date(year + 1, 1, 15)])
            appointment = next(a for a in self.council_appointments if a["post_key"] == post_key and a["council"] == council
                               and a["session"] == session_label(year) and a["pupil_key"] == key)
            appointment["ends_on"] = vacated.isoformat()
            appointment["end_reason"] = "resigned"
            pool = [k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] == class_name and k not in used
                    and (gender is None or pop.pupils[k]["gender"] == gender) and (house is None or self.house_of[k] == house)]
            replacement = rng.choice(pool)
            filled = [d for d in calendar.main_weekdays if d > vacated][9]
            vacancy_id = uid("council_vacancy", f"{year}:{council}:{post_key}")
            self.council_vacancies.append({"id": vacancy_id, "session": session_label(year), "council": council,
                                           "post_key": post_key, "post_title": title, "vacated_on": vacated.isoformat(),
                                           "vacated_by_appointment_id": appointment["id"],
                                           "reason": rng.choice(RESIGNATION_REASONS[council]),
                                           "filled_on": filled.isoformat(), "recorded_at": f"{vacated.isoformat()}T12:00:00+05:30"})
            replacement_record = self._appointment(year, council, post_key, title, replacement, class_name, filled, end,
                                                   principal_on(self.world, filled)["id"], "teacher panel under the Principal (vacancy)",
                                                   replaces=appointment["id"], vacancy=vacancy_id)
            self.council_appointments.append(replacement_record)

    def _appointment(self, year, council, post_key, title, key, class_name, start, end, principal, how, replaces=None, vacancy=None):
        pop = self.world.population
        return {"id": uid("council_appointment", f"{year}:{council}:{post_key}:{key}"), "session": session_label(year),
                "council": council, "post_key": post_key, "post_title": title, "pupil_id": pop.pupils[key]["id"], "pupil_key": key,
                "class": class_name, "section": self.world.groups.enrolments[(key, year)]["section"], "house": self.house_of[key],
                "starts_on": start.isoformat(), "ends_on": end.isoformat(), "end_reason": None,
                "selection": how, "approved_by_person_id": principal, "adviser_person_id": self.adviser(year, council),
                "replaces_appointment_id": replaces, "vacancy_id": vacancy,
                "eligibility": f"Class {class_name} in {session_label(year)}", "recorded_at": f"{start.isoformat()}T12:00:00+05:30"}

    # -- clubs -------------------------------------------------------------------------------------
    def club_records(self, year, emit_participation):
        """Club sessions on working Saturdays (period 8) and every member's state; returns the session records."""
        calendar = session_calendar(year)
        tt = self.world.timetables[year]
        unit = next(u for u in tt.units if u.key == "CLUB:saturday")
        groups = self.world.groups
        subs = {(s["date"], s["group_id"]): s["substitute_person_id"] for s in self.world.staffing.substitutions[year]
                if s["course"] == "CLUB"}
        sessions = []
        for part in sorted(unit.parts, key=lambda p: p.group_id):
            group = groups.groups[part.group_id]
            adviser = tt.teachers[part.teacher].person["id"]
            club = group["role"]
            band = CLUB_BANDS[group["class"]]
            for number, date in enumerate(calendar.working_saturdays, start=1):
                iso = date.isoformat()
                rng = stream(f"club:{part.group_id}:{iso}")
                event = club_period_event(calendar, date, band)
                held = event is None
                session_id = uid("club_session", f"{part.group_id}:{iso}")
                sessions.append({"id": session_id, "session": session_label(year), "group_id": part.group_id, "club": club,
                                 "date": iso, "period": 8, "status": "held" if held else "not_held",
                                 "reason": None if held else f"school event: {event['title']}",
                                 "activity": rng.choice(CLUB_ACTIVITIES[club]) if held else None,
                                 "led_by_person_id": subs.get((iso, part.group_id), adviser) if held else None,
                                 "adviser_person_id": adviser, "room_id": uid("room", part.room),
                                 "recorded_at": f"{iso}T13:45:00+05:30"})
                for key in group["members"]:
                    class_name = groups.enrolments[(key, year)]["class"]
                    if date not in calendar.eligible_days(class_name):
                        continue  # X and XII on Board study leave: not scheduled
                    state = ("not_held" if not held else "absent" if (key, date) in self.attendance.not_present else "participated")
                    emit_participation({"id": uid("club_participation", f"{session_id}:{key}"), "club_session_id": session_id,
                                        "pupil_id": self.world.population.pupils[key]["id"], "date": iso, "state": state})
        return sessions

    # -- teams ---------------------------------------------------------------------------------------
    def _teams(self, year):
        pop, groups = self.world.population, self.world.groups
        tt = self.world.timetables[year]
        pe = sorted(k for k, t in tt.teachers.items() if t.pool == "physical_education")
        for index, (key, title, (first, last), gender, size) in enumerate(TEAMS):
            classes = class_span(first, last)
            pool = [k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] in classes
                    and (gender is None or pop.pupils[k]["gender"] == gender)]
            area = "maths" if key == "chess-team" else "sport"
            ranked = sorted(pool, key=lambda k: (-strength(k, area, year), k))[:size * 3]
            members = sorted(stream(f"team:{key}:{year}").sample(ranked, size))
            team_id = uid("team", f"{year}:{key}")
            coach = tt.teachers[pe[index % len(pe)]].person["id"]
            self.teams.append({"id": team_id, "session": session_label(year), "key": key, "title": title, "kind": "school_team",
                               "classes": classes, "coach_person_id": coach, "house": None})
            for member in members:
                self.team_members.append({"id": uid("team_member", f"{team_id}:{member}"), "team_id": team_id,
                                          "pupil_id": pop.pupils[member]["id"], "starts_on": f"{year}-07-01",
                                          "ends_on": f"{year + 1}-03-31", "role": "member"})

    # -- house competitions -----------------------------------------------------------------------------
    def _contests(self, year):
        pop, groups = self.world.population, self.world.groups
        calendar = session_calendar(year)
        totals = {h: F(0) for h in HOUSE_KEYS}
        for event in calendar.events:
            if not event["house_competition"]:
                continue
            event_id = uid("school_event", f"{year}:{event['key']}")
            date = event["date"]
            for contest_key, title, form, size, (first, last) in CONTESTS[event["key"]]:
                classes = class_span(first, last)
                contest_id = uid("contest", f"{year}:{event['key']}:{contest_key}")
                rng = stream(f"contest:{year}:{event['key']}:{contest_key}")
                entrants = {}
                for house in HOUSE_KEYS:
                    pool = [k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] in classes
                            and self.house_of[k] == house and date in calendar.eligible_days(groups.enrolments[(k, year)]["class"])
                            and (k, date) not in self.attendance.not_present]
                    if form == "individual":
                        gender = "male" if contest_key.endswith("-boy") else "female"
                        pool = [k for k in pool if pop.pupils[k]["gender"] == gender]
                    entrants[house] = sorted(rng.sample(pool, size))
                    if form == "team":
                        team_id = uid("team", f"{year}:{event['key']}:{contest_key}:{house}")
                        self.teams.append({"id": team_id, "session": session_label(year), "key": f"{event['key']}:{contest_key}:{house}",
                                           "title": f"{dict((h, n) for h, n, _ in HOUSES)[house]}: {title}", "kind": "house_team",
                                           "classes": classes, "coach_person_id": None, "house": house})
                        for member in entrants[house]:
                            self.team_members.append({"id": uid("team_member", f"{team_id}:{member}"), "team_id": team_id,
                                                      "pupil_id": pop.pupils[member]["id"], "starts_on": date.isoformat(),
                                                      "ends_on": date.isoformat(), "role": "member"})
                self.contests.append({"id": contest_id, "event_id": event_id, "session": session_label(year), "key": contest_key,
                                      "title": title, "form": form, "classes": classes, "date": date.isoformat(),
                                      "status": "cancelled" if event["cancelled"] else "held",
                                      "entrants": {h: [pop.pupils[k]["id"] for k in v] for h, v in entrants.items()}})
                if event["cancelled"]:
                    continue
                for house, place, points in placings(rng, HOUSE_KEYS):
                    team_id = uid("team", f"{year}:{event['key']}:{contest_key}:{house}") if form == "team" else None
                    pupil_ids = [pop.pupils[k]["id"] for k in entrants[house]]
                    result_id = uid("contest_result", f"{contest_id}:{house}")
                    self.contest_results.append({"id": result_id, "contest_id": contest_id, "house": house, "place": place,
                                                 "points": fstr(points), "team_id": team_id,
                                                 "pupil_id": pupil_ids[0] if form == "individual" else None,
                                                 "tied": False})
                    totals[house] += points
                    if place <= 3:
                        for pid in pupil_ids:
                            self.awards.append({"id": uid("award", f"{result_id}:{pid}"), "session": session_label(year),
                                                "event_id": event_id, "contest_id": contest_id, "pupil_id": pid, "house": house,
                                                "place": place, "certificate_no": None, "date": date.isoformat()})
                    self.house_points.append({"id": uid("house_points", result_id), "session": session_label(year),
                                              "house": house, "points": fstr(points), "contest_result_id": result_id,
                                              "event_id": event_id, "date": date.isoformat()})
        # Tie flags: a result is tied when another house shares its place.
        for contest in [c for c in self.contests if c["session"] == session_label(year)]:
            rows = [r for r in self.contest_results if r["contest_id"] == contest["id"]]
            for r in rows:
                r["tied"] = sum(1 for o in rows if o["place"] == r["place"]) > 1
        ranking = sorted(HOUSE_KEYS, key=lambda h: (-totals[h], h))
        for house in HOUSE_KEYS:
            self.house_totals.append({"id": uid("house_total", f"{year}:{house}"), "session": session_label(year), "house": house,
                                      "points": fstr(totals[house]), "rank": ranking.index(house) + 1,
                                      "rule": "sum of contest points; 10/6/4 for first to third, ties share the average of the occupied places"})

    def number_awards(self):
        for number, award in enumerate(sorted(self.awards, key=lambda a: (a["date"], a["contest_id"], a["place"], a["pupil_id"])), start=1):
            award["certificate_no"] = f"NGPS/CERT/{award['session']}/{number:05d}"

    # -- event participation -------------------------------------------------------------------------------
    def event_participation(self, year, emit):
        """Every pupil scheduled for an event: role and state (participated, absent, cancelled)."""
        calendar = session_calendar(year)
        pop, groups = self.world.population, self.world.groups
        entrant_ids = {}
        for contest in self.contests:
            if contest["session"] == session_label(year):
                for house, ids in contest["entrants"].items():
                    for pid in ids:
                        entrant_ids.setdefault(contest["event_id"], set()).add(pid)
        for event in calendar.events:
            event_id = uid("school_event", f"{year}:{event['key']}")
            date = event["date"]
            for class_name in stage_range(event["stages"]):
                if date not in calendar.eligible_days(class_name):
                    continue
                for section in ("A", "B", "C", "D", "E"):
                    for key in groups.sections[(year, class_name, section)]:
                        pid = pop.pupils[key]["id"]
                        if event["cancelled"]:
                            state = "cancelled"
                        else:
                            state = "absent" if (key, date) in self.attendance.not_present else "participated"
                        role = "competitor" if pid in entrant_ids.get(event_id, ()) else (
                            "audience" if event["house_competition"] else ROLE_OF_KIND[event["kind"]])
                        emit({"id": uid("event_participation", f"{event_id}:{key}"), "event_id": event_id,
                              "session": session_label(year), "pupil_id": pid, "class": class_name, "section": section,
                              "role": role, "state": state, "house": self.house_of[key], "date": date.isoformat()})
