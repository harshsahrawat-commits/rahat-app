"""Check 6: transport capacity, timing, crews, validity, eligibility and handover.

Every trip carries at most its bus's 48 pupil seats; stop times run in order and AM runs reach school by 7:20
(Balvatika 8:20), PM runs leave at 1:50 (Balvatika 12:35). No bus, driver or attendant is on two trips at once,
and a bus doing two runs has at least 10 minutes between them. Every trip has a driver and an attendant, and on
the trip's date the bus holds a valid fitness certificate, permit, insurance and pollution check, the driver a
transport licence, medical fitness and police verification, the attendant first-aid training and police
verification (all fictional records). A rider is enrolled and has a school day on the date; a Balvatika-V
pupil's afternoon drop ends with a handover to an authorised adult, a dated temporary pickup, or a return to
school; older pupils alight. Cancelled trips carry only "trip cancelled" outcomes.
"""

from collections import Counter, defaultdict

from .base import BALVATIKA, CLASSES, SESSIONS, Check, class_days

CMD = ".venv/bin/python validate_package.py --only transport"
HANDOVER_CLASSES = set(CLASSES[:CLASSES.index("V") + 1])
VEHICLE_PAPERS = {"fitness_certificate", "permit", "insurance", "pollution_check"}
DRIVER_PAPERS = {"driving_licence_transport", "medical_fitness", "police_verification"}
ATTENDANT_PAPERS = {"first_aid_training", "police_verification"}
TRAVELLING = {"boarded", "alighted", "handed_over", "handed_over_at_school", "handed_over_temporary_adult"}


def minutes(hhmm):
    return int(hhmm[:2]) * 60 + int(hhmm[3:5])


class Transport:
    def __init__(self, pkg, facts):
        self.pkg, self.facts = pkg, facts
        self.versions = pkg.all("route_versions")
        self.stops = pkg.by_id("stops")
        self.enrol = {(e["pupil_id"], e["session"]): e for e in pkg.all("enrolments")}
        self.papers = defaultdict(list)
        for v in pkg.all("validity_records"):
            self.papers[v["subject_id"]].append(v)
        self.leave = defaultdict(list)
        for w in pkg.all("calendar_eligibility"):
            self.leave[(w["session"], w["class"])].append((w["starts_on"], w["ends_on"]))

    def valid(self, subject_id, kinds, date):
        held = {p["kind"] for p in self.papers[subject_id] if p["valid_from"] <= date <= p["valid_to"]}
        return kinds - held

    def routes_check(self):
        check = Check("route_timings", "Stop times run in order; AM runs reach school by 7:20 (Balvatika 8:20) and PM runs leave at "
                      "1:50 (Balvatika 12:35); riders at the start fit the bus", CMD)
        for v in self.versions:
            check.actual += 1
            balvatika = v["route_code"].startswith("B")
            stops = [self.stops[s] for s in v["stop_ids"]]
            am = [minutes(s["am_time"]) for s in stops]
            pm = [minutes(s["pm_time"]) for s in stops]
            arrive, leave = minutes(v["am_campus_arrival"]), minutes(v["pm_campus_departure"])
            check.require(am == sorted(am) and am[-1] <= arrive and pm == sorted(pm, reverse=True) and pm[-1] >= leave
                          or am == sorted(am) and am[-1] <= arrive and pm == sorted(pm) and pm[0] >= leave,
                          f"{v['route_code']} {v['session']}: stop times AM {am} PM {pm}")
            check.require(arrive <= (500 if balvatika else 440) and leave >= (755 if balvatika else 830),
                          f"{v['route_code']} {v['session']}: arrives {v['am_campus_arrival']}, leaves {v['pm_campus_departure']}")
            check.require(v["riders_at_start"] <= v["pupil_seats"] <= 48, f"{v['route_code']} {v['session']}: {v['riders_at_start']} riders")
        check.expected = check.actual
        return check

    def trips_check(self):
        cap = Check("trip_capacity", "Every trip carries at most its 48 pupil seats; its rider counts equal its boarding records", CMD)
        crew = Check("trip_crews_and_buses", "Every trip has a bus, driver and attendant with valid fictional papers on the date; none is on "
                     "two trips at once, and a bus has 10 minutes between runs", CMD)
        riders = Check("rider_eligibility_handover", "Every rider is enrolled with a school day on the date; Balvatika-V afternoon drops end "
                       "with a handover to an authorised adult, a dated temporary pickup or a return to school; cancelled trips carry only "
                       "'trip cancelled'", CMD)
        authorised = defaultdict(set)
        for link in self.pkg.all("guardian_links"):
            if link["authorised_pickup"]:
                authorised[link["pupil_id"]].add((link["guardian_id"], link["effective_from"], link["effective_to"] or "9999"))
        pickups = self.pkg.by_id("temporary_pickups")
        day_sets = {}
        for session in SESSIONS:
            trips = {t["id"]: t for t in self.pkg.stream("trips", session)}
            boarding = defaultdict(list)
            for b in self.pkg.stream("boarding", session):
                boarding[b["trip_id"]].append(b)
            by_vehicle, by_person = defaultdict(list), defaultdict(list)
            for t in trips.values():
                cap.actual += 1
                rows = boarding[t["id"]]
                travelling = sum(1 for b in rows if b["state"] in TRAVELLING)
                cap.require(t["riders_scheduled"] == len(rows) <= t["pupil_seats"] <= 48 and t["riders_carried"] == travelling,
                            f"trip {t['route_code']} {t['date']} {t['direction']}: {t['riders_scheduled']} scheduled, {len(rows)} records, "
                            f"{t['riders_carried']} carried vs {travelling} travelling")
                if t["status"] == "cancelled":
                    riders.require(all(b["state"] == "trip_cancelled" for b in rows), f"cancelled trip {t['route_code']} {t['date']} has riders")
                    continue
                start, end = minutes(t["scheduled_start"]), minutes(t["scheduled_end"])
                crew.actual += 1
                crew.require(t["driver_person_id"] and t["attendant_person_id"] and t["vehicle_id"] and start < end,
                             f"trip {t['route_code']} {t['date']} {t['direction']}: crew or times missing")
                missing = (self.valid(t["vehicle_id"], VEHICLE_PAPERS, t["date"]) | self.valid(t["driver_person_id"], DRIVER_PAPERS, t["date"])
                           | self.valid(t["attendant_person_id"], ATTENDANT_PAPERS, t["date"]))
                crew.require(not missing, f"trip {t['route_code']} {t['date']}: no valid {sorted(missing)}")
                by_vehicle[(t["vehicle_id"], t["date"])].append((start, end, t["route_code"]))
                by_person[(t["driver_person_id"], t["date"])].append((start, end, t["route_code"]))
                by_person[(t["attendant_person_id"], t["date"])].append((start, end, t["route_code"]))
                for b in rows:
                    riders.actual += 1
                    e = self.enrol.get((b["pupil_id"], session))
                    if not riders.require(e is not None, f"rider {b['pupil_id'][:8]} not enrolled in {session}"):
                        continue
                    key = (session, e["class"])
                    if key not in day_sets:
                        day_sets[key] = set(class_days(session, e["class"], self.leave.get(key)))
                    riders.require(t["date"] in day_sets[key], f"rider {b['pupil_id'][:8]} ({e['class']}) on {t['date']}, not a school day")
                    if t["direction"] == "pm" and e["class"] in HANDOVER_CLASSES:
                        ok = b["state"] in ("handed_over_at_school",) or b["state"].startswith("not_travelling")
                        if b["state"] == "handed_over":
                            ok = any(g == b["handed_to_guardian_id"] and a <= t["date"] <= z for g, a, z in authorised[b["pupil_id"]])
                        elif b["state"] == "handed_over_temporary_adult":
                            p = pickups.get(b["temporary_pickup_id"])
                            ok = p is not None and p["pupil_id"] == b["pupil_id"] and p["valid_from"] <= t["date"] <= p["valid_to"]
                        riders.require(ok, f"{e['class']} rider {b['pupil_id'][:8]} {t['date']} PM: {b['state']} to {b.get('handed_to_guardian_id')}")
                    elif t["direction"] == "pm":
                        riders.require(b["state"] in ("alighted",) or b["state"].startswith("not_travelling"),
                                       f"{e['class']} rider {b['pupil_id'][:8]} {t['date']} PM: {b['state']}")
                    else:
                        riders.require(b["state"] in ("boarded",) or b["state"].startswith("not_travelling"),
                                       f"rider {b['pupil_id'][:8]} {t['date']} AM: {b['state']}")
            for key, items in list(by_vehicle.items()) + list(by_person.items()):
                items.sort()
                for (a0, a1, r1), (b0, b1, r2) in zip(items, items[1:]):
                    gap = 10 if key in by_vehicle else 0
                    crew.require(b0 >= a1 + gap, f"{key[1]}: {key[0][:8]} on {r1} until {a1} and {r2} from {b0}")
        cap.expected, crew.expected, riders.expected = cap.actual, crew.actual, riders.actual
        return [cap, crew, riders]


def run(pkg, facts):
    t = Transport(pkg, facts)
    return [t.routes_check()] + t.trips_check()
