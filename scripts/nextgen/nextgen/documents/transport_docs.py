"""Transport registers: route, stop and pupil lists per service version, trip rosters, and validity registers.

Contract, "Fees and transport registers": complete route/stops/pupil lists,
trip rosters and vehicle/staff validity registers for every service version.
One workbook per route version (stops, every pupil assigned during the
version with dates, crew), one CSV trip roster per route and session (every
trip and every scheduled rider's boarding or handover outcome), and one
validity register per session (vehicles, fictional validity records, crew,
substitutions, stop changes, temporary pickups, cancellations, waitlist).
Validity records are fictional and certify nothing.
"""

from collections import defaultdict

from ..plan import SESSION_YEARS, session_label
from .artifacts import ids, selector
from .registers import name_on
from .sheets import csv_export

SESSIONS = tuple(session_label(year) for year in SESSION_YEARS)


def words(key):
    text = str(key or "").replace("_", " ")
    return text[:1].upper() + text[1:]


class TransportDocs:
    def __init__(self, canon):
        self.canon = canon
        self.pupils = canon.by_id("pupils")
        self.stops = canon.by_id("stops")
        self.vehicles = canon.by_id("vehicles")
        self.enrolment = {(e["pupil_id"], e["session"]): e for e in canon.all("enrolments")}

    def pupil(self, pupil_id, session, day):
        p = self.pupils[pupil_id]
        e = self.enrolment.get((pupil_id, session))
        return [p["admission_no"], name_on(p, day)["full_name"], f"{e['class']}-{e['section']}" if e else ""]

    def queue(self, artifacts, log=None):
        canon = self.canon
        assignments = canon.group("transport_assignments", "session", "route_code")
        crew = canon.group("crew_assignments", "session")
        for v in sorted(canon.all("route_versions"), key=lambda v: (v["session"], v["route_code"], v["version"])):
            session = v["session"]
            stop_rows = [[n, self.stops[s]["name"], self.stops[s]["sector"], self.stops[s]["transport_band"], self.stops[s]["am_time"],
                          self.stops[s]["pm_time"], self.stops[s]["riders_at_start"]] for n, s in enumerate(v["stop_ids"], start=1)]
            riders = [a for a in assignments.get((session, v["route_code"]), [])
                      if a["effective_from"] <= v["valid_to"] and a["effective_to"] >= v["valid_from"]]
            riders.sort(key=lambda a: (self.pupils[a["pupil_id"]]["admission_no"], a["effective_from"]))
            pupil_rows = [self.pupil(a["pupil_id"], session, a["effective_from"]) + [self.stops[a["stop_id"]]["name"], a["transport_band"],
                          "Yes" if a["am"] else "", "Yes" if a["pm"] else "", a["effective_from"], a["effective_to"], a["reason"],
                          a["ends_because"] or ""] for a in riders]
            crew_rows = [[words(c["role"]), canon.staff_name(c["person_id"]), self.vehicles[c["vehicle_id"]]["fleet_no"] if c.get("vehicle_id") else "",
                          ", ".join(c["route_codes"]), c["valid_from"], c["valid_to"]]
                         for c in crew.get(session, []) if v["route_code"] in c["route_codes"]]
            title = f"Route {v['route_code']}, session {session}, version {v['version']}"
            artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/transport/routes/{session}/{v['route_code']}-v{v['version']}.xlsx",
                          {"issue_date": v["valid_from"], "title": title, "sheets": [
                              {"name": "Stops", "title": f"{title}: stops ({v['service_days']}; morning {v['am_first_stop']}-{v['am_campus_arrival']}, "
                               f"afternoon {v['pm_campus_departure']}-{v['pm_last_stop']}; {v['pupil_seats']} pupil seats)",
                               "header": ["Order", "Stop", "Sector", "Band", "Morning", "Afternoon", "Riders at start"], "rows": stop_rows,
                               "widths": [7, 30, 8, 7, 9, 10, 12]},
                              {"name": "Pupils", "title": f"{title}: every pupil assigned while this version ran", "freeze_cols": 2,
                               "header": ["Admission no", "Pupil name", "Class-Section", "Stop", "Band", "Morning", "Afternoon", "From", "To", "Reason",
                                          "Ended because"], "rows": pupil_rows, "widths": [12, 24, 12, 30, 7, 9, 10, 12, 12, 24, 24]},
                              {"name": "Crew", "title": f"{title}: driver and attendant", "header": ["Role", "Name", "Bus", "Routes", "From", "To"],
                               "rows": crew_rows, "widths": [12, 24, 12, 12, 12, 12]}]},
                          {"family": "transport_route_lists", "title": title, "issue_date": v["valid_from"], "session": session, "domain": "transport"},
                          ids("route_versions", [v]) + ids("stops", v["stop_ids"]) + ids("transport_assignments", riders))
        # trip rosters, one CSV per session and route
        header = ["Date", "Direction", "Route", "Trip status", "Bus", "Driver", "Attendant", "Admission no", "Pupil name", "Stop",
                  "Scheduled time", "Outcome", "Handed to", "Temporary pickup"]
        guardians = canon.by_id("guardians")
        temp = canon.by_id("temporary_pickups")
        for session in SESSIONS:
            trips = {}
            for t in canon.stream("trips", session):
                trips[t["id"]] = t
            rows = defaultdict(list)
            trip_counts = defaultdict(int)
            for t in trips.values():
                trip_counts[t["route_code"]] += 1
            for b in canon.stream("boarding", session):
                t = trips[b["trip_id"]]
                p = self.pupils[b["pupil_id"]]
                rows[t["route_code"]].append([t["date"], t["direction"].upper(), t["route_code"], t["status"], self.vehicles[t["vehicle_id"]]["fleet_no"],
                                              canon.staff_name(t["driver_person_id"]), canon.staff_name(t["attendant_person_id"]), p["admission_no"],
                                              p["full_name"], self.stops[b["stop_id"]]["name"], b["scheduled_time"], words(b["state"]),
                                              guardians[b["handed_to_guardian_id"]]["full_name"] if b.get("handed_to_guardian_id") else "",
                                              temp[b["temporary_pickup_id"]]["adult_name"] if b.get("temporary_pickup_id") else ""])
            for route in sorted(rows):
                data = sorted(rows[route], key=lambda r: (r[0], r[1], r[10], r[7]))
                artifacts.write(f"sources/complete/transport/trip-rosters/{session}/nextgen-demo-trip-roster-{route}-{session}.csv", csv_export(header, data),
                                {"family": "transport_trip_rosters", "title": f"Trip roster, route {route}, session {session}",
                                 "issue_date": f"{int(session[:4]) + 1}-03-31", "session": session, "domain": "transport"},
                                [selector("trips", trip_counts[route], session=session, route_code=route),
                                 selector("boarding", len(data), part=session,
                                          **{"via:trip_id": {"family": "trips", "route_code": route, "session": session}})],
                                info={"rows": len(data)})
            if log:
                log(f"  trip rosters written for {session}")
        self.validity(artifacts)

    def validity(self, artifacts):
        canon = self.canon
        vehicles = sorted(canon.all("vehicles"), key=lambda v: v["fleet_no"])
        staff = canon.by_id("staff_members")
        for session in SESSIONS:
            start, end = f"{session[:4]}-04-01", f"{int(session[:4]) + 1}-03-31"
            records = [r for r in canon.all("validity_records") if r["valid_from"] <= end and r["valid_to"] >= start]

            def subject(r):
                if r["subject"] == "vehicle":
                    return self.vehicles[r["subject_id"]]["fleet_no"]
                return staff[r["subject_id"]]["full_name"] if r["subject_id"] in staff else r["subject_id"]
            crew = [c for c in canon.all("crew_assignments") if c["session"] == session]
            swaps = [s for s in canon.all("bus_substitutions") if s["session"] == session]
            crew_subs = [s for s in canon.all("crew_substitutions") if s["session"] == session]
            changes = [s for s in canon.all("stop_changes") if s["session"] == session]
            pickups = [s for s in canon.all("temporary_pickups") if s["session"] == session]
            cancels = [s for s in canon.all("trip_cancellations") if s["session"] == session]
            waitlist = [s for s in canon.all("transport_waitlist") if s["session"] == session]
            turnarounds = [s for s in canon.all("turnaround_checks") if s["session"] == session]
            sheets = [
                {"name": "Vehicles", "title": f"Vehicles, session {session}", "header": ["Fleet no", "Registration (fictional)", "Role", "Pupil seats",
                 "Adult seats", "Fuel", "CCTV", "GPS", "Operator"], "rows": [[v["fleet_no"], v["registration"], v["role"], v["pupil_seats"],
                 v["adult_passenger_seats"], v["fuel"], "Yes" if v["cctv_fitted"] else "", "Yes" if v["gps_fitted"] else "", v["operator"]]
                                                                             for v in vehicles], "widths": [12, 22, 10, 10, 10, 7, 6, 6, 30]},
                {"name": "Validity", "title": f"Validity records in force during {session} (fictional, not certificates)", "header": ["Kind", "For",
                 "Document no", "Valid from", "Valid to", "Note"], "rows": [[words(r["kind"]), subject(r), r["document_no"], r["valid_from"],
                 r["valid_to"], r["note"]] for r in sorted(records, key=lambda r: (r["kind"], subject(r), r["valid_from"]))],
                 "widths": [24, 24, 26, 12, 12, 34]},
                {"name": "Crew", "title": f"Drivers and attendants, session {session}", "header": ["Role", "Name", "Bus", "Routes", "Spare", "From", "To"],
                 "rows": [[words(c["role"]), canon.staff_name(c["person_id"]), self.vehicles[c["vehicle_id"]]["fleet_no"] if c.get("vehicle_id") else "",
                           ", ".join(c["route_codes"]), "Yes" if c["spare"] else "", c["valid_from"], c["valid_to"]]
                          for c in sorted(crew, key=lambda c: (c["role"], c["post_key"]))], "widths": [10, 24, 12, 14, 7, 12, 12]},
                {"name": "Bus substitutions", "title": f"Spare bus used, session {session}", "header": ["Date", "Route", "Regular bus", "Spare bus",
                 "Reason", "Arranged by"], "rows": [[s["date"], s["route_code"], self.vehicles[s["regular_vehicle_id"]]["fleet_no"],
                 self.vehicles[s["spare_vehicle_id"]]["fleet_no"], s["reason"], canon.staff_name(s["arranged_by_person_id"])]
                                                     for s in sorted(swaps, key=lambda s: s["date"])], "widths": [12, 8, 12, 12, 34, 22]},
                {"name": "Crew cover", "title": f"Drivers and attendants covering leave, session {session}", "header": ["Date", "Route", "Role", "Absent",
                 "Covered by"], "rows": [[s["date"], s["route_code"], words(s["role"]), canon.staff_name(s["absent_person_id"]),
                 canon.staff_name(s["substitute_person_id"])] for s in sorted(crew_subs, key=lambda s: (s["date"], s["route_code"], s["role"]))],
                 "widths": [12, 8, 10, 24, 24]},
                {"name": "Stop changes", "title": f"Stop changes, session {session}", "header": ["Admission no", "Pupil name", "Class-Section",
                 "Requested on", "Effective", "Route", "From band", "To band", "Reason"],
                 "rows": [self.pupil(s["pupil_id"], session, s["effective_date"]) + [s["requested_on"], s["effective_date"], s["route_code"],
                          s["from_band"], s["to_band"], s["reason"]] for s in sorted(changes, key=lambda s: s["effective_date"])],
                 "widths": [12, 24, 12, 12, 12, 8, 9, 9, 34]},
                {"name": "Temporary pickups", "title": f"Temporary pickup authorisations, session {session}", "header": ["Admission no", "Pupil name",
                 "Class-Section", "Adult", "Relationship", "From", "To", "Evidence", "Verified by"],
                 "rows": [self.pupil(s["pupil_id"], session, s["valid_from"]) + [s["adult_name"], s["relationship"], s["valid_from"], s["valid_to"],
                          s["evidence"], canon.staff_name(s["verified_by_person_id"])] for s in sorted(pickups, key=lambda s: s["valid_from"])],
                 "widths": [12, 24, 12, 22, 14, 12, 12, 40, 22]},
                {"name": "Cancellations", "title": f"Trips cancelled, session {session}", "header": ["Date", "Direction", "Route", "Reason",
                 "Families informed", "Fee effect"], "rows": [[s["date"], s["direction"].upper(), s["route_code"], s["reason"], s["families_informed_at"],
                 s["fee_effect"]] for s in sorted(cancels, key=lambda s: s["date"])], "widths": [12, 8, 8, 34, 22, 40]},
                {"name": "Waitlist", "title": f"Transport requests not given a seat, session {session}", "header": ["Admission no", "Pupil name",
                 "Class-Section", "Requested on", "Reason", "Outcome"], "rows": [self.pupil(s["pupil_id"], session, s["requested_on"])
                 + [s["requested_on"], s["reason"], s["outcome"]] for s in sorted(waitlist, key=lambda s: s["requested_on"])],
                 "widths": [12, 24, 12, 12, 40, 24]},
                {"name": "Turnaround", "title": f"Shared-bus turnaround slack, session {session}", "header": ["Routes", "Morning slack (min)",
                 "Afternoon slack (min)", "Minimum"], "rows": [[" and ".join(s["bus_route_pair"]), s["am_slack_minutes"], s["pm_slack_minutes"],
                 s["minimum"]] for s in turnarounds], "widths": [14, 18, 20, 10]},
            ]
            title = f"Transport validity and changes register, session {session}"
            artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/transport/registers/{session}.xlsx",
                          {"issue_date": end, "title": title, "sheets": sheets},
                          {"family": "transport_validity_registers", "title": title, "issue_date": end, "session": session, "domain": "transport"},
                          ids("vehicles", vehicles) + ids("validity_records", records) + ids("crew_assignments", crew) + ids("bus_substitutions", swaps)
                          + ids("crew_substitutions", crew_subs) + ids("stop_changes", changes) + ids("temporary_pickups", pickups)
                          + ids("trip_cancellations", cancels) + ids("transport_waitlist", waitlist) + ids("turnaround_checks", turnarounds))
