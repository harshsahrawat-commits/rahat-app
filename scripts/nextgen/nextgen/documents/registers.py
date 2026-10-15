"""Opening registers and attendance registers for every Section and session.

Contract, "Opening registers": 450 Section rosters with full pupil, guardian,
house and subject cross-references, and separate full staff and family
registers each session. "Attendance registers": 450 complete Section-year
pupil registers with monthly views and totals, and full staff attendance
exports for all six years, as XLSX/CSV with a data dictionary. Every value
is shown as it stood on the register's date (names, phone numbers and
addresses that were later corrected or changed keep their earlier form).
"""

import datetime as dt
from collections import defaultdict

from ..plan import SESSION_YEARS, session_label
from .artifacts import ids, selector
from .sheets import csv_export

SESSIONS = tuple(session_label(year) for year in SESSION_YEARS)
CLASS_ORDER = ("Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII")
CODE = {"present": "P", "absent_approved": "L", "absent_unexcused": "A", "exempt": "E"}
MONTH_NAMES = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

DICTIONARY = {
    "section_roster": {
        "file": "sources/complete/registers/rosters/<session>/<Class>-<Section>.xlsx (450)",
        "date": "the register's date is 1 April of the session; every value is as it stood that day",
        "sheets": {
            "Roster": ["Roll no", "Admission no", "Pupil name", "Gender", "Date of birth", "Home language", "House",
                       "Twin of (admission no)", "Siblings at school (admission nos)", "Primary contact", "Relationship", "Phone",
                       "Other guardian", "Relationship", "Phone", "Transport (route, stop)"],
            "Subjects": ["Roll no", "Admission no", "Pupil name", "Course code", "Course", "Role", "Teaching groups", "Practical batch",
                         "Board paper level"],
            "Guardians": ["Roll no", "Admission no", "Pupil name", "Guardian", "Relationship", "Phone", "Email", "Lives with pupil",
                          "Fee payer", "Authorised pickup", "Primary contact"],
        },
    },
    "staff_register": {
        "file": "sources/complete/registers/staff/<session>.xlsx and nextgen-demo-staff-register-<session>.csv (one row per person with a post in the session)",
        "columns": ["Employee no", "Name", "Gender", "Date of birth", "Post", "Category", "Department", "Qualifications", "Appointed on",
                    "Appointment letter", "Left on", "Responsibilities this session"],
    },
    "family_register": {
        "file": "sources/complete/registers/families/<session>.xlsx and nextgen-demo-family-register-<session>.csv (families with a child enrolled in the session)",
        "columns": ["Family ID", "Children enrolled (admission no, name, Class-Section)", "Guardians (name, relationship, phone, email)",
                    "Address on 1 April", "Home language", "Family structure", "Different surnames"],
    },
    "attendance_register": {
        "file": "sources/complete/registers/attendance/<session>/<Class>-<Section>.xlsx (450)",
        "codes": {"P": "present", "L": "absent with approval (leave)", "A": "absent", "E": "exempt",
                  "blank": "no attendance record: school closed for the Class, before enrolment, or X/XII Board study leave"},
        "sheets": {"<Mon YYYY>": "one row per pupil, one column per day of the month, then monthly totals; grey header = no school day",
                   "Year": "totals to 31 March and the attendance percentage, (present + exempt) / eligible days, exact to four places",
                   "Calendar": "every date of the session with the Class's school-day status and closure reason"},
    },
    "staff_attendance_export": {
        "file": "sources/complete/registers/staff-attendance/nextgen-demo-staff-attendance-<session>.csv",
        "columns": ["Date", "Employee no", "Name", "Post", "Status", "Leave record"],
    },
}


def on_value(current, history, field, day):
    """A field's value on `day` given its later changes ([{field, value, until}], 'until' = first day of the new value)."""
    value = current
    for change in sorted((c for c in history if c["field"] == field), key=lambda c: c["until"], reverse=True):
        if day < change["until"]:
            value = change["value"]
    return value


def name_on(pupil, day):
    fields = {k: pupil[k] for k in ("given_name", "middle_name", "family_name", "date_of_birth")}
    for change in sorted(pupil.get("identity_history", []), key=lambda c: c["until"], reverse=True):
        if day < change["until"]:
            fields[change["field"]] = change["value"]
    fields["full_name"] = " ".join(x for x in (fields["given_name"], fields["middle_name"], fields["family_name"]) if x)
    return fields


def address_on(family, day):
    address = family["address"]
    for old in sorted(family.get("address_history", []), key=lambda a: a["until"], reverse=True):
        if day < old["until"]:
            address = old
    return f"{address['line']}, {address['locality']}, {address['city']} {address['pin']}"


def yes(value):
    return "Yes" if value else ""


class Registers:
    def __init__(self, canon):
        self.canon = canon
        self.pupils = canon.by_id("pupils")
        self.guardians = canon.by_id("guardians")
        self.families = canon.by_id("families")
        self.courses = {c["key"]: c for c in canon.all("courses")}
        self.groups = canon.by_id("teaching_groups")
        self.enrolments = canon.group("enrolments", "session")
        self.links = canon.group("guardian_links", "pupil_id")
        self.houses = canon.group("house_memberships", "pupil_id")
        self.transport = canon.group("transport_assignments", "pupil_id")
        self.subjects = canon.group("subject_enrolments", "session", "pupil_id")
        self.stops = canon.by_id("stops")
        self.admission_no = {p["id"]: p["admission_no"] for p in canon.all("pupils")}

    # -- helpers -------------------------------------------------------------------------------------------
    def links_on(self, pupil_id, day):
        links = [l for l in self.links[pupil_id] if l["effective_from"] <= day and (l["effective_to"] is None or l["effective_to"] >= day)]
        return sorted(links, key=lambda l: (not l["primary_contact"], l["guardian_id"]))

    def guardian_on(self, guardian_id, day):
        g = self.guardians[guardian_id]
        history = g.get("contact_history", [])
        return g["full_name"], on_value(g["phone"], history, "phone", day), on_value(g["email"], history, "email", day)

    def house_on(self, pupil_id, day):
        for m in self.houses.get(pupil_id, []):
            if m["starts_on"] <= day and (m["ends_on"] is None or m["ends_on"] >= day):
                return m["house_name"]
        return ""

    def transport_on(self, pupil_id, day):
        for a in self.transport.get(pupil_id, []):
            if a["effective_from"] <= day <= a["effective_to"]:
                return f"{a['route_code']}, {self.stops[a['stop_id']]['name']}"
        return "Own arrangement"

    # -- section rosters ------------------------------------------------------------------------------------
    def rosters(self, artifacts):
        for session in SESSIONS:
            day = f"{session[:4]}-04-01"
            enrolled = {e["pupil_id"]: e for e in self.enrolments[session]}
            by_section = defaultdict(list)
            for e in self.enrolments[session]:
                by_section[(e["class"], e["section"])].append(e)
            for (class_name, section) in sorted(by_section, key=lambda k: (CLASS_ORDER.index(k[0]), k[1])):
                rows = sorted(by_section[(class_name, section)], key=lambda e: e["roll_no"])
                roster, subjects, guardians, subject_ids = [], [], [], []
                for e in rows:
                    pupil = self.pupils[e["pupil_id"]]
                    who = name_on(pupil, day)
                    links = self.links_on(pupil["id"], day)
                    contacts = []
                    for link in links[:2]:
                        name, phone, _ = self.guardian_on(link["guardian_id"], day)
                        contacts.append((name, link["relationship"].replace("_", " "), phone))
                    while len(contacts) < 2:
                        contacts.append(("", "", ""))
                    family = self.families[pupil["family_id"]]
                    siblings = [self.admission_no[c] for c in family["child_pupil_ids"] if c != pupil["id"] and c in enrolled]
                    twin = self.admission_no.get(pupil["twin_of_pupil_id"], "") if pupil["twin_of_pupil_id"] else ""
                    roster.append([e["roll_no"], pupil["admission_no"], who["full_name"], pupil["gender"].capitalize(), who["date_of_birth"],
                                   pupil["home_language"], self.house_on(pupil["id"], day), twin, ", ".join(sorted(siblings)),
                                   *contacts[0], *contacts[1], self.transport_on(pupil["id"], day)])
                    for s in sorted(self.subjects.get((session, pupil["id"]), []), key=lambda s: s["course"]):
                        course = self.courses[s["course"]]
                        subject_ids.append(s["id"])
                        groups = [self.groups[g]["key"].split(":", 1)[1] for g in s["group_ids"] if g in self.groups]
                        batches = [self.groups[g]["key"].split(":", 1)[1] for g in s["batch_group_ids"] if g in self.groups]
                        subjects.append([e["roll_no"], pupil["admission_no"], who["full_name"], course["external_code"] or s["course"],
                                         course["title"], s["role"].replace("_", " "), "; ".join(groups), "; ".join(batches),
                                         s["board_paper_level"] or ""])
                    for link in links:
                        name, phone, email = self.guardian_on(link["guardian_id"], day)
                        guardians.append([e["roll_no"], pupil["admission_no"], who["full_name"], name, link["relationship"].replace("_", " "),
                                          phone, email, yes(link["lives_with_pupil"]), yes(link["fee_payer"]), yes(link["authorised_pickup"]),
                                          yes(link["primary_contact"])])
                spec = DICTIONARY["section_roster"]["sheets"]
                title = f"Section roster {class_name}-{section}, session {session}"
                data = {"issue_date": day, "title": title, "sheets": [
                    {"name": "Roster", "title": title + " (as on 1 April)", "header": spec["Roster"], "rows": roster, "freeze_cols": 3,
                     "widths": [7, 12, 24, 8, 12, 12, 10, 12, 18, 22, 10, 16, 22, 10, 16, 30]},
                    {"name": "Subjects", "title": f"Subjects and teaching groups {class_name}-{section}, {session}", "header": spec["Subjects"],
                     "rows": subjects, "freeze_cols": 3, "widths": [7, 12, 24, 10, 34, 12, 40, 30, 10]},
                    {"name": "Guardians", "title": f"Guardians {class_name}-{section}, {session} (as on 1 April)", "header": spec["Guardians"],
                     "rows": guardians, "freeze_cols": 3, "widths": [7, 12, 24, 24, 12, 16, 36, 9, 9, 9, 9]},
                ]}
                section_session = next(s for s in self.canon.all("section_sessions")
                                       if s["session"] == session and s["class"] == class_name and s["section"] == section)
                artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/registers/rosters/{session}/{class_name}-{section}.xlsx",
                              data, {"family": "section_rosters", "title": title, "issue_date": day, "session": session, "class": class_name,
                                     "section": section, "domain": "identity_admission"},
                              ids("section_sessions", [section_session]) + ids("enrolments", rows)
                              + ids("subject_enrolments", subject_ids))

    # -- staff and family registers ----------------------------------------------------------------------
    def staff_registers(self, artifacts):
        canon = self.canon
        posts = canon.by_id("posts")
        staff = canon.by_id("staff_members")
        appointments = canon.all("appointments")
        responsibilities = canon.group("responsibilities", "session", "person_id")
        authority = canon.group("authority_assignments", "session", "person_id")
        header = DICTIONARY["staff_register"]["columns"]
        for session in SESSIONS:
            start, end = f"{session[:4]}-04-01", f"{int(session[:4]) + 1}-03-31"
            active = [a for a in appointments if a["starts_on"] <= end and (a["ends_on"] is None or a["ends_on"] >= start)]
            active.sort(key=lambda a: staff[a["person_id"]]["employee_no"])
            rows = []
            for a in active:
                person, post = staff[a["person_id"]], posts[a["post_id"]]
                duties = [f"{r['role'].replace('_', ' ')} ({r['scope']})" for r in responsibilities.get((session, person["id"]), [])]
                duties += [f"{r['role'].replace('_', ' ')} ({r['scope']})" for r in authority.get((session, person["id"]), [])
                           if r["role"] not in ("subject_teacher", "class_teacher", "head_of_department", "stage_coordinator",
                                                "house_master", "council_adviser")]
                rows.append([person["employee_no"], person["full_name"], person["gender"].capitalize(), person["date_of_birth"], post["title"],
                             post["category"].replace("_", " "), (post.get("department") or "").replace("_", " "), post.get("degree") or "",
                             a["starts_on"], a["letter_no"], a["ends_on"] if a["ends_on"] and a["ends_on"] <= end else "",
                             "; ".join(sorted(set(duties)))])
            title = f"Staff register, session {session}"
            meta = {"family": "staff_registers", "issue_date": start, "session": session, "domain": "staff_timetable"}
            links = ids("appointments", active)
            artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/registers/staff/{session}.xlsx",
                          {"issue_date": start, "title": title, "sheets": [{"name": "Staff", "title": title, "header": header, "rows": rows,
                           "freeze_cols": 2, "widths": [10, 24, 8, 12, 30, 14, 16, 40, 12, 22, 12, 60]}]},
                          dict(meta, title=title), links)
            artifacts.write(f"sources/complete/registers/staff/nextgen-demo-staff-register-{session}.csv", csv_export(header, rows),
                            dict(meta, title=title + " (CSV)"), links, info={"rows": len(rows)})

    def family_registers(self, artifacts):
        header = DICTIONARY["family_register"]["columns"]
        for session in SESSIONS:
            day = f"{session[:4]}-04-01"
            enrolled = {e["pupil_id"]: e for e in self.enrolments[session]}
            families = sorted({self.pupils[p]["family_id"] for p in enrolled})
            rows = []
            for family_id in families:
                family = self.families[family_id]
                children = sorted((self.pupils[c] for c in family["child_pupil_ids"] if c in enrolled), key=lambda p: p["admission_no"])
                child_text = "; ".join(f"{c['admission_no']} {name_on(c, day)['full_name']} ({enrolled[c['id']]['class']}-{enrolled[c['id']]['section']})"
                                       for c in children)
                guardian_text = []
                for gid in family["guardian_ids"]:
                    link = next((l for c in children for l in self.links_on(c["id"], day) if l["guardian_id"] == gid), None)
                    if not link:
                        continue
                    name, phone, email = self.guardian_on(gid, day)
                    guardian_text.append(f"{name} ({link['relationship'].replace('_', ' ')}), {phone}, {email}")
                rows.append([family_id, child_text, "; ".join(guardian_text), address_on(family, day), family["home_language"],
                             family["structure"].replace("_", " "), yes(family["different_surnames"])])
            title = f"Family register, session {session}"
            meta = {"family": "family_registers", "issue_date": day, "session": session, "domain": "family_links"}
            links = ids("families", families)
            artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/registers/families/{session}.xlsx",
                          {"issue_date": day, "title": title, "sheets": [{"name": "Families", "title": title + " (as on 1 April)",
                           "header": header, "rows": rows, "freeze_cols": 1, "widths": [38, 60, 80, 44, 12, 16, 10]}]},
                          dict(meta, title=title), links)
            artifacts.write(f"sources/complete/registers/families/nextgen-demo-family-register-{session}.csv", csv_export(header, rows),
                            dict(meta, title=title + " (CSV)"), links, info={"rows": len(rows)})

    # -- attendance --------------------------------------------------------------------------------------------
    def attendance(self, artifacts, log=None):
        canon = self.canon
        days_by_session = canon.group("calendar_days", "session")
        condonations = {(c["pupil_id"], c["session"]): c for c in canon.all("attendance_condonations")}
        for session in SESSIONS:
            marks = defaultdict(dict)
            counts = defaultdict(int)
            for row in canon.stream("pupil_attendance", session):
                marks[row["pupil_id"]][row["date"]] = CODE[row["status"]]
                counts[(row["class"], row["section"])] += 1
            by_section = defaultdict(list)
            for e in self.enrolments[session]:
                by_section[(e["class"], e["section"])].append(e)
            calendar = days_by_session[session]
            for (class_name, section) in sorted(by_section, key=lambda k: (CLASS_ORDER.index(k[0]), k[1])):
                rows = sorted(by_section[(class_name, section)], key=lambda e: e["roll_no"])
                balvatika = class_name.startswith("Balvatika")
                days = [(d["date"], d["balvatika_open"] if balvatika else d["classes_i_xii_open"], "; ".join(d["closure_reasons"]))
                        for d in calendar]
                pupils = []
                for e in rows:
                    pupil = self.pupils[e["pupil_id"]]
                    condoned = condonations.get((pupil["id"], session))
                    pupils.append({"roll": e["roll_no"], "adm": pupil["admission_no"], "name": name_on(pupil, f"{session[:4]}-04-01")["full_name"],
                                   "marks": marks[pupil["id"]], "condoned": f"condoned on application of {condoned['applied_on']}" if condoned
                                   else ("condoned" if condoned else "")})
                title = f"Attendance register {class_name}-{section}, session {session}"
                issue = f"{int(session[:4]) + 1}-03-31"
                artifacts.add("nextgen.documents.registers:render_attendance",
                              f"sources/complete/registers/attendance/{session}/{class_name}-{section}.xlsx",
                              {"title": title, "issue_date": issue, "session": session, "days": days, "pupils": pupils},
                              {"family": "attendance_registers", "title": title, "issue_date": issue, "session": session, "class": class_name,
                               "section": section, "domain": "attendance"},
                              ids("enrolments", rows) + [selector("pupil_attendance", counts[(class_name, section)], session=session,
                                                                  **{"class": class_name, "section": section})])
            if log:
                log(f"  attendance registers queued for {session}")

    def staff_attendance(self, artifacts):
        canon = self.canon
        staff = canon.by_id("staff_members")
        header = DICTIONARY["staff_attendance_export"]["columns"]
        for session in SESSIONS:
            rows = []
            for r in canon.stream("staff_attendance", session):
                person = staff[r["person_id"]]
                rows.append([r["date"], person["employee_no"], person["full_name"], r["post_key"], r["status"], r["leave_id"] or ""])
            rows.sort(key=lambda r: (r[0], r[1]))
            artifacts.write(f"sources/complete/registers/staff-attendance/nextgen-demo-staff-attendance-{session}.csv", csv_export(header, rows),
                            {"family": "staff_attendance_exports", "title": f"Staff attendance export, session {session}",
                             "issue_date": f"{int(session[:4]) + 1}-03-31", "session": session, "domain": "attendance"},
                            [selector("staff_attendance", len(rows), session=session)], info={"rows": len(rows)})


def render_attendance(data):
    """One Section-year attendance workbook: a sheet per month, a Year summary and the Class's calendar."""
    from .sheets import CLOSED_FILL, add_sheet, book_bytes, new_book
    book = new_book()
    days = data["days"]
    months = []
    for date, is_open, reason in days:
        key = date[:7]
        if not months or months[-1][0] != key:
            months.append((key, []))
        months[-1][1].append((date, is_open, reason))
    legend = "P present, L absent with approval, A absent, E exempt; blank = no record (closed, not yet enrolled, or Board study leave)"
    totals = {p["adm"]: {"P": 0, "L": 0, "A": 0, "E": 0} for p in data["pupils"]}
    for key, month_days in months:
        year, month = int(key[:4]), int(key[5:])
        header = ["Roll no", "Admission no", "Pupil name"] + [str(int(d[0][8:])) for d in month_days] + ["P", "L", "A", "E", "Days"]
        rows = []
        for p in data["pupils"]:
            codes = [p["marks"].get(d[0], "") for d in month_days]
            tally = {c: codes.count(c) for c in "PLAE"}
            for c in "PLAE":
                totals[p["adm"]][c] += tally[c]
            rows.append([p["roll"], p["adm"], p["name"]] + codes + [tally["P"], tally["L"], tally["A"], tally["E"], sum(tally.values())])
        name = f"{MONTH_NAMES[month - 1]} {year}"
        sheet = add_sheet(book, name, f"{data['title']}: {name}", header, rows, [7, 12, 24] + [3.4] * len(month_days) + [4, 4, 4, 4, 5],
                          note=legend, freeze_cols=3)
        for index, (_, is_open, _) in enumerate(month_days):
            if not is_open:
                sheet.cell(row=4, column=4 + index).fill = CLOSED_FILL
    year_rows = []
    for p in data["pupils"]:
        t = totals[p["adm"]]
        eligible = sum(t.values())
        percent = f"{(t['P'] + t['E']) * 100 / eligible:.4f}" if eligible else ""
        year_rows.append([p["roll"], p["adm"], p["name"], eligible, t["P"], t["L"], t["A"], t["E"], percent, p["condoned"]])
    add_sheet(book, "Year", f"{data['title']}: year totals", ["Roll no", "Admission no", "Pupil name", "Days marked", "Present",
              "Absent (approved)", "Absent", "Exempt", "Attendance %", "Shortage condoned"], year_rows, [7, 12, 24, 10, 9, 14, 9, 9, 12, 22],
              note="Attendance % = (present + exempt) / days marked, to four places", freeze_cols=3)
    add_sheet(book, "Calendar", f"{data['title']}: school days", ["Date", "Weekday", "School day for this Class", "Closure reason"],
              [[d, dt.date.fromisoformat(d).strftime("%a"), "Yes" if is_open else "No", reason] for d, is_open, reason in days], [12, 9, 12, 40])
    return book_bytes(book, data["issue_date"], data["title"]), {"sheets": len(months) + 2, "rows": len(data["pupils"]) * (len(months) + 1)}
