"""School transport: routes, stops, buses, crews, pupil assignments, trips and boarding.

Brief s8 and the plan's transport row. Opening uptake is 840 I-XII pupils on
18 routes (R01-R18) and 105 Balvatika pupils on three routes (B1-B3); 18
operating buses and one spare, each with 48 pupil seats and two adult seats.
The buses of R16-R18 also run B1-B3: older pupils arrive by 7:20 and leave at
1:50, Balvatika arrives by 8:20 and leaves at 12:35, and every shared bus's
turnaround (deadhead plus at least 10 minutes) is checked trip by trip.
Balvatika transport serves the near and middle distance bands only, so its
routes fit the shorter day (a NextGen choice, recorded in the README).
Later uptake follows families' choices: riders continue unless they opt
out, XII leavers go, Balvatika riders move to an I-XII route in Class I and
some new families opt in, always within each bus's seats. Each session has
10 stop changes, 20 temporary authorised pickups, 6 spare-bus substitutions
and 2 trip cancellations; crew leave is covered by the two spare drivers and
two spare attendants. Every scheduled rider has an AM and PM outcome on every
service date. Classroom and transport attendance stay separate records.
"""

import datetime as dt

from .calendar import session_calendar
from .ids import uid
from .lookup import guardian_links, holder, posts_in
from .names import ADULT_MEN, ADULT_WOMEN, SURNAMES
from .plan import CLASSES, SESSION_YEARS, TRANSPORT_BAND_PAISE, plan, session_label
from .rng import stream

SEATS = plan()["transport"]["pupil_seats_per_bus"]
ADULT_SEATS = plan()["transport"]["adult_passenger_seats_per_bus"]
MAIN_ROUTES = [f"R{n:02d}" for n in range(1, 19)]
BAL_ROUTES = ["B1", "B2", "B3"]
SHARED = {"B1": "R16", "B2": "R17", "B3": "R18"}  # Balvatika route -> the I-XII route whose bus also runs it
OPENING_MAIN, OPENING_BAL = plan()["transport"]["opening_other_riders"], plan()["transport"]["opening_balvatika_riders"]
STOP_GAP_MAIN, STOP_GAP_BAL = 4, 3          # minutes between consecutive stops
TO_SCHOOL = {1: 8, 2: 15, 3: 22}            # minutes from a stop in each band to the campus
MAIN_ARRIVE, MAIN_LEAVE = 7 * 60 + 20, 13 * 60 + 50
BAL_ARRIVE, BAL_LEAVE = 8 * 60 + 20, 12 * 60 + 35
TURNAROUND = 10
HANDOVER_CLASSES = set(CLASSES[:CLASSES.index("V") + 1])   # an authorised adult receives these pupils
STOP_CHANGES, TEMP_PICKUPS, BUS_SWAPS, CANCELLATIONS = 10, 20, 6, 2
OPT_OUT, OPT_IN_INTAKE, OPT_IN_OTHER = 0.04, 0.20, 0.03


def hhmm(minutes):
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def address_on(family, date):
    """A family's address on a date: the earliest superseded address still in force, else the current one."""
    for old in sorted(family["address_history"], key=lambda a: a["until"]):
        if date.isoformat() < old["until"]:
            return old
    return family["address"]


def stop_key(address, split):
    pocket = int(address["line"].split("Pocket ")[1].split(",")[0])
    half = "1-6" if pocket <= 6 or not split else "7-12"
    return (address["sector"], half if split else "all")


class Transport:
    def __init__(self, world, attendance):
        self.world = world
        self.attendance = attendance
        self.routes, self.route_versions, self.stops = [], [], []
        self.vehicles, self.validity, self.crew_assignments = [], [], []
        self.assignments = []           # dated pupil assignments (all sessions)
        self.stop_changes, self.temp_pickups, self.swaps, self.cancellations = [], [], [], []
        self.crew_substitutions = []
        self.waitlist = []
        self.riders = {}                # year -> {pupil: route}
        self.stop_of = {}               # (year, route) -> {stop key: stop record}
        self.timing = {}                # (year, route) -> {"am": [(stop key, minute)], "pm": [...], ...}

    def build(self):
        self._vehicles()
        for year in SESSION_YEARS:
            self._riders(year)
            self._routes(year)
            self._crews(year)
            self._changes(year)
        return self

    # -- fleet -----------------------------------------------------------------------------------
    def _vehicles(self):
        for number in range(1, 20):
            vid = uid("vehicle", f"bus:{number:02d}")
            self.vehicles.append({"id": vid, "fleet_no": f"NG-BUS-{number:02d}", "registration": f"FICTIONAL-DL-NG-{number:04d}",
                                  "fuel": "CNG", "pupil_seats": SEATS, "adult_passenger_seats": ADULT_SEATS,
                                  "driver_seat_separate": True, "role": "spare" if number == 19 else "operating",
                                  "operator": "Contracted operator (fictional)", "gps_fitted": True, "cctv_fitted": True})
            for year in SESSION_YEARS:
                for kind, months in (("fitness_certificate", 12), ("insurance", 12), ("permit", 12), ("pollution_check", 6)):
                    starts = dt.date(year, 3, 15)
                    for half in range(12 // months):
                        valid_from = starts if half == 0 else dt.date(year, 9, 15)
                        valid_to = (dt.date(year + 1, 3, 31) if months == 12 else
                                    dt.date(year, 9, 30) if half == 0 else dt.date(year + 1, 3, 31))
                        self.validity.append({"id": uid("validity", f"{vid}:{kind}:{year}:{half}"), "subject": "vehicle",
                                              "subject_id": vid, "kind": kind, "valid_from": valid_from.isoformat(),
                                              "valid_to": valid_to.isoformat(), "document_no": f"FICTIONAL-{kind[:3].upper()}-{number:02d}-{year}{half}",
                                              "note": "fictional record; not a real certificate"})

    def _crew_validity(self, person, role, year):
        # Police verification for every adult on a school bus, driver and attendant alike.
        kinds = (("driving_licence_transport", 1), ("medical_fitness", 1), ("police_verification", 1)) if role == "driver" else (("police_verification", 1), ("first_aid_training", 1))
        for kind, _ in kinds:
            self.validity.append({"id": uid("validity", f"{person['id']}:{kind}:{year}"), "subject": role, "subject_id": person["id"],
                                  "kind": kind, "valid_from": f"{year}-03-15", "valid_to": f"{year + 1}-03-31",
                                  "document_no": f"FICTIONAL-{kind[:3].upper()}-{person['employee_no']}-{year}",
                                  "note": "fictional record; not a real licence or verification"})

    # -- riders --------------------------------------------------------------------------------
    def _riders(self, year):
        pop, groups = self.world.population, self.world.groups
        start = dt.date(year, 4, 1)
        enrolled = pop.enrolled(year)
        band = lambda k: address_on(pop.families[pop.pupils[k]["family_key"]], start)["transport_band"]
        bal = lambda k: groups.enrolments[(k, year)]["class"].startswith("Balvatika")
        score = lambda k: (stream(f"transport:family:{pop.pupils[k]['family_key']}").random(), k)
        if year == SESSION_YEARS[0]:
            main = sorted([k for k in enrolled if not bal(k)], key=score)[:OPENING_MAIN]
            little = sorted([k for k in enrolled if bal(k) and band(k) <= 2], key=score)[:OPENING_BAL]
            chosen = set(main) | set(little)
        else:
            previous = self.riders[year - 1]
            chosen = set()
            for key in enrolled:
                rng = stream(f"transport:continue:{key}:{year}")
                if key in previous:
                    if not rng.chance(OPT_OUT) and (not bal(key) or band(key) <= 2):
                        chosen.add(key)
                elif bal(key) and groups.enrolments[(key, year)]["class"] == "Balvatika-I":
                    family_rides = any(c in previous for c in pop.families[pop.pupils[key]["family_key"]]["children"])
                    if band(key) <= 2 and (family_rides or rng.chance(OPT_IN_INTAKE)):
                        chosen.add(key)
                elif not bal(key) and rng.chance(OPT_IN_OTHER):
                    chosen.add(key)
        self.riders[year] = {k: None for k in sorted(chosen)}

    # -- routes, stops and timings -------------------------------------------------------------
    def _routes(self, year):
        pop = self.world.population
        start = dt.date(year, 4, 1)
        groups = self.world.groups
        label = session_label(year)
        riders = self.riders[year]
        addr = {k: address_on(pop.families[pop.pupils[k]["family_key"]], start) for k in riders}
        bal = {k for k in riders if groups.enrolments[(k, year)]["class"].startswith("Balvatika")}
        if year == SESSION_YEARS[0]:
            self.sector_routes = {}
            ordered = sorted((k for k in riders if k not in bal), key=lambda k: (addr[k]["transport_band"], addr[k]["sector"], k))
            sizes = [OPENING_MAIN // 18 + (1 if i < OPENING_MAIN % 18 else 0) for i in range(18)]
            index = 0
            for route, size in zip(MAIN_ROUTES, sizes):
                for key in ordered[index:index + size]:
                    riders[key] = route
                    self.sector_routes.setdefault(addr[key]["sector"], [])
                    if route not in self.sector_routes[addr[key]["sector"]]:
                        self.sector_routes[addr[key]["sector"]].append(route)
                index += size
            near = sorted({a["sector"] for k, a in addr.items() if k in bal})
            thirds = [near[i::3] for i in range(3)]
            self.bal_sector_route = {s: BAL_ROUTES[i] for i, part in enumerate(thirds) for s in part}
            for key in bal:
                riders[key] = self.bal_sector_route[addr[key]["sector"]]
        else:
            load = {}
            # Continuing riders keep their seats before anyone new is placed.
            for key in sorted(riders, key=lambda k: (k not in self.riders[year - 1], k)):
                sector = addr[key]["sector"]
                if key in bal:
                    route = self.bal_sector_route.get(sector) or BAL_ROUTES[sector % 3]
                    options = [route] + [r for r in BAL_ROUTES if r != route]
                else:
                    previous = self.riders[year - 1].get(key)
                    near = self.sector_routes.get(sector) or self.sector_routes[min(self.sector_routes, key=lambda s: (abs(s - sector), s))]
                    options = ([previous] if previous in MAIN_ROUTES else []) + [r for r in near if r != previous]
                placed = next((r for r in options if load.get(r, 0) < SEATS), None)
                if placed is None:
                    self.waitlist.append({"id": uid("transport_waitlist", f"{key}:{year}"), "session": label,
                                          "pupil_id": pop.pupils[key]["id"], "requested_on": f"{year}-03-10",
                                          "reason": "no seat on the routes serving the family's sector",
                                          "outcome": "not offered this session"})
                    continue
                riders[key] = placed
                load[placed] = load.get(placed, 0) + 1
            for key in [k for k, r in riders.items() if r is None]:
                del riders[key]
        for route in MAIN_ROUTES + BAL_ROUTES:
            members = sorted(k for k, r in riders.items() if r == route)
            assert len(members) <= SEATS, (year, route, len(members))
            by_sector = {}
            for key in members:
                by_sector.setdefault(addr[key]["sector"], []).append(key)
            stops = {}
            for sector, keys in sorted(by_sector.items()):
                split = route in MAIN_ROUTES and len(keys) > 12
                for key in keys:
                    stops.setdefault(stop_key(addr[key], split), []).append(key)
            self._time_route(year, route, stops, addr)
            for key in members:
                sector_split = route in MAIN_ROUTES and len(by_sector[addr[key]["sector"]]) > 12
                skey = stop_key(addr[key], sector_split)
                self.assignments.append(self._assignment(year, key, route, skey, start, addr[key]["transport_band"]))
        self._check_turnaround(year)

    def _time_route(self, year, route, stops, addr):
        """Order stops farthest first; AM arrives at the campus on time, PM leaves the campus at dispersal."""
        label = session_label(year)
        band_of = {s: TO_SCHOOL[addr[stops[s][0]]["transport_band"]] for s in stops}
        order = sorted(stops, key=lambda s: (-band_of[s], -s[0], s[1]))
        gap = STOP_GAP_MAIN if route in MAIN_ROUTES else STOP_GAP_BAL
        arrive = MAIN_ARRIVE if route in MAIN_ROUTES else BAL_ARRIVE
        leave = MAIN_LEAVE if route in MAIN_ROUTES else BAL_LEAVE
        if not order:
            self.timing[(year, route)] = {"am": [], "pm": [], "am_start": None, "am_end": arrive, "pm_start": leave, "pm_end": leave,
                                          "first_deadhead": 0, "last_deadhead": 0}
            return
        duration = gap * (len(order) - 1) + band_of[order[-1]]
        am = [(s, arrive - duration + gap * i) for i, s in enumerate(order)]
        pm_order = list(reversed(order))
        pm = [(s, leave + band_of[pm_order[0]] + gap * i) for i, s in enumerate(pm_order)]
        window = (6 * 60 + 25, 14 * 60 + 50) if route in MAIN_ROUTES else (7 * 60 + 35, 13 * 60 + 25)
        assert am[0][1] >= window[0] and pm[-1][1] <= window[1], (year, route, hhmm(am[0][1]), hhmm(pm[-1][1]))
        self.timing[(year, route)] = {"am": am, "pm": pm, "am_start": am[0][1], "am_end": arrive, "pm_start": leave, "pm_end": pm[-1][1],
                                      "first_deadhead": band_of[order[0]], "last_deadhead": band_of[pm_order[-1]]}
        records = {}
        for position, (skey, minute) in enumerate(am, start=1):
            sector, half = skey
            stop_id = uid("stop", f"{year}:{route}:{sector}:{half}")
            pm_minute = dict(pm)[skey]
            record = {"id": stop_id, "session": label, "route_id": uid("route", route), "route_code": route, "sequence_am": position,
                      "name": f"Sector {sector}{'' if half == 'all' else f', Pocket {half}'} gate (fictional)", "sector": sector,
                      "pockets": half, "transport_band": addr[stops[skey][0]]["transport_band"],
                      "am_time": hhmm(minute), "pm_time": hhmm(pm_minute), "riders_at_start": len(stops[skey])}
            records[skey] = record
            self.stops.append(record)
        self.stop_of[(year, route)] = records
        self.route_versions.append({"id": uid("route_version", f"{year}:{route}"), "session": label, "route_id": uid("route", route),
                                    "route_code": route, "version": 1, "valid_from": f"{year}-04-01", "valid_to": f"{year + 1}-03-31",
                                    "stop_ids": [records[s]["id"] for s, _ in am], "am_first_stop": hhmm(am[0][1]),
                                    "am_campus_arrival": hhmm(arrive), "pm_campus_departure": hhmm(leave),
                                    "pm_last_stop": hhmm(pm[-1][1]), "service_days": "Balvatika school days" if route in BAL_ROUTES else "I-XII school days",
                                    "riders_at_start": sum(len(v) for v in stops.values()), "pupil_seats": SEATS})
        if year == SESSION_YEARS[0]:
            self.routes.append({"id": uid("route", route), "code": route, "serves": "Balvatika" if route in BAL_ROUTES else "Classes I-XII",
                                "shares_bus_with": SHARED.get(route) or next((b for b, r in SHARED.items() if r == route), None)})

    def _check_turnaround(self, year):
        """A shared bus must reach the campus, drive out to the next route's first stop and still have ten minutes."""
        self.turnarounds = getattr(self, "turnarounds", [])
        for bal_route, main_route in SHARED.items():
            main, little = self.timing[(year, main_route)], self.timing[(year, bal_route)]
            if little["am_start"] is not None:
                am_gap = little["am_start"] - little["first_deadhead"] - main["am_end"]
                pm_gap = main["pm_start"] - (little["pm_end"] + little["last_deadhead"])
                assert am_gap >= TURNAROUND and pm_gap >= TURNAROUND, (year, bal_route, am_gap, pm_gap)
                self.turnarounds.append({"session": session_label(year), "bus_route_pair": [main_route, bal_route],
                                         "am_slack_minutes": am_gap, "pm_slack_minutes": pm_gap, "minimum": TURNAROUND})

    def _assignment(self, year, key, route, skey, start, band, end=None, reason="session assignment", replaces=None, number=1):
        pop, groups = self.world.population, self.world.groups
        calendar = session_calendar(year)
        class_name = groups.enrolments[(key, year)]["class"]
        last = calendar.eligible_days(class_name)[-1]
        ends = end or (last if class_name in ("X", "XII") else dt.date(year + 1, 3, 31))
        sector, half = skey
        return {"id": uid("transport_assignment", f"{key}:{year}:{number}"), "session": session_label(year),
                "pupil_id": pop.pupils[key]["id"], "pupil_key": key, "route_code": route, "route_id": uid("route", route),
                "stop_id": uid("stop", f"{year}:{route}:{sector}:{half}"), "transport_band": band,
                "monthly_fee_paise": TRANSPORT_BAND_PAISE[band], "effective_from": start.isoformat(), "effective_to": ends.isoformat(),
                "ends_because": "Board study leave begins" if class_name in ("X", "XII") and not end else None,
                "reason": reason, "replaces_assignment_id": replaces, "am": True, "pm": True,
                "recorded_at": f"{(start - dt.timedelta(days=10)).isoformat()}T11:00:00+05:30"}

    # -- crews -------------------------------------------------------------------------------------
    def _crews(self, year):
        drivers, attendants = posts_in(self.world, "driver"), posts_in(self.world, "bus_attendant")
        start = dt.date(year, 4, 1)
        for index in range(20):
            for role, posts in (("driver", drivers), ("attendant", attendants)):
                person = holder(self.world, posts[index], start)
                self._crew_validity(person, role, year)
                bus = index + 1 if index < 18 else None
                routes = ([MAIN_ROUTES[index]] + [b for b, r in SHARED.items() if r == MAIN_ROUTES[index]]) if bus else []
                self.crew_assignments.append({"id": uid("crew_assignment", f"{year}:{role}:{index + 1}"), "session": session_label(year),
                                              "role": role, "person_id": person["id"], "post_key": posts[index],
                                              "vehicle_id": uid("vehicle", f"bus:{bus:02d}") if bus else None,
                                              "route_codes": routes, "spare": bus is None,
                                              "valid_from": f"{year}-04-01", "valid_to": f"{year + 1}-03-31"})

    # -- dated changes ------------------------------------------------------------------------------
    def _changes(self, year):
        pop, groups = self.world.population, self.world.groups
        calendar = session_calendar(year)
        label = session_label(year)
        rng = stream(f"transport:changes:{year}")
        current = [a for a in self.assignments if a["session"] == label]
        # Stop changes: to another stop on the same route (no seat change), mid-session.
        movable = [a for a in current if len(self.stop_of[(year, a["route_code"])]) > 1]
        for assignment in rng.sample(sorted(movable, key=lambda a: a["id"]), STOP_CHANGES):
            key = assignment["pupil_key"]
            stops = self.stop_of[(year, assignment["route_code"])]
            old = next(s for s in stops.values() if s["id"] == assignment["stop_id"])
            options = sorted((s for s in stops.values() if s["id"] != old["id"]), key=lambda s: s["id"])
            new = rng.choice(options)
            first_class = groups.enrolments[(key, year)]["class"]
            days = [d for d in calendar.eligible_days(first_class) if dt.date(year, 7, 1) <= d <= dt.date(year, 12, 15)]
            effective = rng.choice(days)
            if effective.isoformat() > assignment["effective_to"]:
                continue
            assignment["effective_to"] = (effective - dt.timedelta(days=1)).isoformat()
            assignment["ends_because"] = "stop changed"
            replacement = self._assignment(year, key, assignment["route_code"], (new["sector"], new["pockets"]), effective,
                                           new["transport_band"], reason="stop change requested by the family",
                                           replaces=assignment["id"], number=2)
            self.assignments.append(replacement)
            self.stop_changes.append({"id": uid("stop_change", f"{key}:{year}"), "session": label, "pupil_id": pop.pupils[key]["id"],
                                      "route_code": assignment["route_code"], "from_stop_id": old["id"], "to_stop_id": new["id"],
                                      "from_band": old["transport_band"], "to_band": new["transport_band"],
                                      "effective_date": effective.isoformat(),
                                      "requested_on": (effective - dt.timedelta(days=7)).isoformat(),
                                      "reason": rng.choice(["family moved within the catchment", "a stop nearer the grandparents' home",
                                                            "a safer crossing at the new stop"]),
                                      "old_assignment_id": assignment["id"], "new_assignment_id": replacement["id"],
                                      "recorded_at": f"{(effective - dt.timedelta(days=5)).isoformat()}T11:00:00+05:30"})
        # Temporary authorised pickups for pupils who must be handed to an adult.
        handover = sorted(a["pupil_key"] for a in current if groups.enrolments[(a["pupil_key"], year)]["class"] in HANDOVER_CLASSES)
        for key in rng.sample(handover, TEMP_PICKUPS):
            prng = stream(f"transport:pickup:{key}:{year}")
            class_name = groups.enrolments[(key, year)]["class"]
            days = calendar.eligible_days(class_name)
            first = prng.randint(20, len(days) - 15)
            span = days[first:first + prng.randint(1, 5)]
            gender = prng.choice(["male", "female"])
            adult = f"{prng.choice(ADULT_MEN if gender == 'male' else ADULT_WOMEN)} {prng.choice(SURNAMES['Hindi'])}"
            links = guardian_links(self.world, key)
            self.temp_pickups.append({"id": uid("temporary_pickup", f"{key}:{year}"), "session": label, "pupil_id": pop.pupils[key]["id"],
                                      "pupil_key": key, "adult_name": adult,
                                      "relationship": prng.choice(["grandparent", "uncle", "aunt", "family friend", "neighbour"]),
                                      "valid_from": span[0].isoformat(), "valid_to": span[-1].isoformat(),
                                      "authorised_by_guardian_id": pop.guardians[links[0]["guardian_key"]]["id"],
                                      "evidence": "signed note from the guardian and the adult's photo identity seen at the stop",
                                      "verified_by_person_id": holder(self.world, posts_in(self.world, "transport_manager")[0], span[0])["id"],
                                      "recorded_at": f"{span[0].isoformat()}T07:00:00+05:30"})
        # Spare-bus substitutions on routes whose bus runs only one service, on distinct dates.
        dates = rng.sample(calendar.main_weekdays, BUS_SWAPS)
        for date in sorted(dates):
            route = rng.choice(MAIN_ROUTES[:15])
            number = MAIN_ROUTES.index(route) + 1
            self.swaps.append({"id": uid("bus_substitution", f"{year}:{date.isoformat()}"), "session": label, "date": date.isoformat(),
                               "route_code": route, "regular_vehicle_id": uid("vehicle", f"bus:{number:02d}"),
                               "spare_vehicle_id": uid("vehicle", "bus:19"),
                               "reason": rng.choice(["scheduled servicing overran", "tyre replacement", "air-conditioning fault",
                                                     "brake inspection after a warning light"]),
                               "arranged_by_person_id": holder(self.world, posts_in(self.world, "transport_dispatcher")[0], date)["id"]})
        # Trip cancellations, announced to families before the trip.
        for _ in range(CANCELLATIONS):
            date = rng.choice(calendar.main_weekdays)
            route = rng.choice(MAIN_ROUTES)
            direction = rng.choice(["am", "pm"])
            self.cancellations.append({"id": uid("trip_cancellation", f"{year}:{date.isoformat()}:{route}:{direction}"), "session": label,
                                       "date": date.isoformat(), "route_code": route, "direction": direction,
                                       "reason": rng.choice(["waterlogging on the route after heavy rain", "road closed for a procession"]),
                                       "families_informed_at": f"{date.isoformat()}T{'05:45' if direction == 'am' else '11:30'}:00+05:30",
                                       "fee_effect": "none: single-trip cancellations do not change the monthly transport fee"})

    # -- trips and boarding -----------------------------------------------------------------------------
    def trips(self, year, emit_trip, emit_boarding):
        """Every scheduled trip of the session and every scheduled rider's outcome on it."""
        pop, groups = self.world.population, self.world.groups
        calendar = session_calendar(year)
        label = session_label(year)
        on_leave = self.world.staffing.on_leave
        crew = {(c["role"], c["route_codes"][0]): c for c in self.crew_assignments if c["session"] == label and c["route_codes"]}
        spares = {role: [c for c in self.crew_assignments if c["session"] == label and c["role"] == role and c["spare"]]
                  for role in ("driver", "attendant")}
        swaps = {(s["date"], s["route_code"]): s for s in self.swaps if s["session"] == label}
        cancelled = {(c["date"], c["route_code"], c["direction"]) for c in self.cancellations if c["session"] == label}
        pickups = {}
        for p in self.temp_pickups:
            if p["session"] == label:
                pickups.setdefault(p["pupil_key"], []).append(p)
        assignments = [a for a in self.assignments if a["session"] == label]
        by_route = {}
        for a in assignments:
            by_route.setdefault(a["route_code"], []).append(a)
        stops = {s["id"]: s for s in self.stops if s["session"] == label}
        crew_cover = {}
        for route in MAIN_ROUTES + BAL_ROUTES:
            if not by_route.get(route):
                continue  # a route with no riders this session runs no trips
            days = calendar.bal_days if route in BAL_ROUTES else calendar.main_days
            bus_route = SHARED.get(route, route)
            for date in days:
                iso = date.isoformat()
                swap = swaps.get((iso, bus_route))
                vehicle = swap["spare_vehicle_id"] if swap else uid("vehicle", f"bus:{MAIN_ROUTES.index(bus_route) + 1:02d}")
                people = {}
                for role in ("driver", "attendant"):
                    regular = crew[(role, bus_route)]
                    person = regular["person_id"]
                    if (person, date) in on_leave:
                        if (role, bus_route, iso) not in crew_cover:
                            used = {v for (r, _, d), v in crew_cover.items() if r == role and d == iso}
                            spare = next(s for s in spares[role] if (s["person_id"], date) not in on_leave and s["person_id"] not in used)
                            crew_cover[(role, bus_route, iso)] = spare["person_id"]
                            self.crew_substitutions.append({"id": uid("crew_substitution", f"{year}:{iso}:{role}:{bus_route}"),
                                                            "session": label, "date": iso, "role": role, "route_code": bus_route,
                                                            "absent_person_id": person, "substitute_person_id": spare["person_id"],
                                                            "leave_id": on_leave[(person, date)]})
                        person = crew_cover[(role, bus_route, iso)]
                    people[role] = person
                riders = [a for a in by_route.get(route, []) if a["effective_from"] <= iso <= a["effective_to"]
                          and date in calendar.eligible_days(groups.enrolments[(a["pupil_key"], year)]["class"])]
                assert len(riders) <= SEATS
                timing = self.timing[(year, route)]
                for direction in ("am", "pm"):
                    trip_id = uid("trip", f"{year}:{route}:{iso}:{direction}")
                    is_cancelled = (iso, route, direction) in cancelled
                    boarded = 0
                    for a in sorted(riders, key=lambda a: a["pupil_key"]):
                        state, adult, temp = self._outcome(a, date, direction, is_cancelled, pickups, year)
                        boarded += state in ("boarded", "handed_over", "handed_over_temporary_adult", "alighted", "handed_over_at_school")
                        stop = stops[a["stop_id"]]
                        emit_boarding({"id": uid("boarding", f"{trip_id}:{a['pupil_key']}"), "trip_id": trip_id, "date": iso,
                                       "direction": direction, "pupil_id": a["pupil_id"], "assignment_id": a["id"], "stop_id": a["stop_id"],
                                       "scheduled_time": stop["am_time" if direction == "am" else "pm_time"], "state": state,
                                       "handed_to_guardian_id": adult, "temporary_pickup_id": temp,
                                       "recorded_by_person_id": people["attendant"]})
                    emit_trip({"id": trip_id, "session": label, "date": iso, "direction": direction, "route_code": route,
                               "vehicle_id": vehicle, "driver_person_id": people["driver"], "attendant_person_id": people["attendant"],
                               "scheduled_start": hhmm(timing["am_start"] if direction == "am" else timing["pm_start"]) if timing["am_start"] is not None else None,
                               "scheduled_end": hhmm(timing["am_end"] if direction == "am" else timing["pm_end"]),
                               "status": "cancelled" if is_cancelled else "completed", "riders_scheduled": len(riders),
                               "riders_carried": boarded, "pupil_seats": SEATS, "bus_substitution_id": swap["id"] if swap else None})

    def _outcome(self, assignment, date, direction, cancelled, pickups, year):
        key = assignment["pupil_key"]
        if cancelled:
            return "trip_cancelled", None, None
        if (key, date) in self.attendance.not_present:
            return "not_travelling_absent", None, None
        rng = stream(f"ride:{key}:{date.isoformat()}:{direction}")
        if rng.chance(0.02):
            return ("not_travelling_family_drop" if direction == "am" else "not_travelling_family_pickup"), None, None
        if direction == "am":
            return "boarded", None, None
        class_name = self.world.groups.enrolments[(key, year)]["class"]
        if class_name not in HANDOVER_CLASSES:
            return "alighted", None, None
        for pickup in pickups.get(key, []):
            if pickup["valid_from"] <= date.isoformat() <= pickup["valid_to"]:
                return "handed_over_temporary_adult", None, pickup["id"]
        links = [l for l in guardian_links(self.world, key) if l["authorised_pickup"]]
        guardian = self.world.population.guardians[rng.choice(links)["guardian_key"]]["id"]
        if rng.chance(0.0008):
            return "handed_over_at_school", guardian, None  # no adult at the stop: brought back and handed over at school
        return "handed_over", guardian, None
