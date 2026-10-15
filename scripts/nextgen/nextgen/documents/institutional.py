"""The annual institutional packet: 13 PDFs a session, 65 in all.

Contract, "Annual institutional packet": profile/handbook, dated calendar,
curriculum and assessment policy, fees and concessions, staff and authority,
language policy, transport handbook, council appointments, activities
calendar, safety and inclusion summary, and three dated operational circulars.
Each is printed from the canonical records in force for that session (the
policy version effective then, that session's calendar, posts, routes and
appointments). The safety summary states that NextGen's fictional records are
not real certificates (contract source limit 4).
"""

import datetime as dt
from collections import Counter, defaultdict

from ..plan import SESSION_YEARS, session_label
from .artifacts import ids, selector
from .layout import DocPDF, long_date, rupees, short_date

SESSIONS = tuple(session_label(year) for year in SESSION_YEARS)
CLASS_ORDER = ("Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII")
ROLE = {
    "principal": "Principal", "vice_principal": "Vice Principal", "school_administrator": "School Administrator",
    "stage_coordinator": "Stage coordinator", "head_of_department": "Head of department", "class_teacher": "Class teacher",
    "subject_teacher": "Subject teacher", "house_master": "House master", "council_adviser": "Council adviser",
    "records": "Records officer", "accounts": "Accounts officer", "admissions": "Admissions officer", "nurse": "School nurse",
    "librarian": "Librarian", "transport_manager": "Transport manager",
}
CATEGORY = {"teacher": "Teachers", "transport": "Transport staff", "academic_support": "Academic support", "premises": "Premises staff",
            "specialist": "Specialists (counsellors, Special Educators)", "office": "Office", "leadership": "Leadership", "health": "Health"}
VALIDITY = {"driving_licence_transport": "transport driving licence"}


def scope_rank(scope):
    """Stage order for a scope that starts with a Class ("Balvatika-I to II", "III-V", "IX-X"); other scopes sort after.

    The Class must be a whole word, so a house called "Vikrant" is not read as Class V.
    """
    for name in sorted(CLASS_ORDER, key=len, reverse=True):
        if scope.startswith(name) and scope[len(name):len(name) + 1] in ("", "-", " "):
            return CLASS_ORDER.index(name)
    return len(CLASS_ORDER)


def words(key):
    text = str(key).replace("_", " ")
    return text[:1].upper() + text[1:]


def window_label(kind):
    """An assessment window key such as "periodic_test:IX-X:2" as a heading a parent can read."""
    parts = kind.split(":")
    names = {"periodic_test": "Periodic test", "mid_year": "Mid-year examinations", "annual": "Annual examinations",
             "pre_board": "Pre-board (school practice, not a Board result)", "board_practical": "Board practical examinations (simulated)",
             "retest_and_compartment": "Re-tests and compartment papers", "board_theory": "Board theory examinations (simulated)",
             "board_second": "Board second examination (simulated)", "board_supplementary": "Board supplementary examination (simulated)",
             "report_issue": "Reports issued"}
    name = names.get(parts[0], words(parts[0]))
    if parts[0] in ("periodic_test", "pre_board") and parts[-1].isdigit():
        name = name.replace("Periodic test", f"Periodic test {parts[-1]}").replace("Pre-board", f"Pre-board {parts[-1]}")
    return name


def start_year(session):
    return int(session[:4])


def in_force(policies, key, on):
    """The policy version effective on `on` (ISO date)."""
    versions = [p for p in policies if p["policy_key"] == key and p["effective_date"] <= on]
    return max(versions, key=lambda p: p["effective_date"]) if versions else None


class Packet:
    def __init__(self, canon):
        self.canon = canon
        self.policies = canon.all("policies")
        self.calendar_versions = canon.group("calendar_versions", "session")
        self.terms = canon.group("terms", "session")
        self.days = canon.group("calendar_days", "session")
        self.windows = canon.group("assessment_windows", "session")
        self.events = canon.group("school_events", "session")
        self.ptms = canon.group("ptms", "session")
        self.authority = canon.group("authority_assignments", "session")
        self.council_rows = canon.group("council_appointments", "session")
        self.route_versions = canon.group("route_versions", "session")
        self.stops = canon.group("stops", "session")
        self.external = canon.group("external_services", "session")
        self.report_dates = defaultdict(dict)
        for report in canon.all("reports"):
            if report["version"] == 1:
                self.report_dates[report["session"]].setdefault(report["period"], set()).add(report["issue_date"])

    def published_on(self, session):
        return min(v["published_on"] for v in self.calendar_versions[session])

    # -- 1. profile and handbook -----------------------------------------------------------------------------
    def profile(self, session):
        canon = self.canon
        school = canon.all("school")[0]
        issue = self.published_on(session)
        pdf = DocPDF(issue, title=f"School profile and handbook {session}")
        pdf.letterhead("School profile and handbook", subtitle=f"Session {session}", ref=f"NGPS/HB/{session}", date=issue)
        pdf.heading("About the school")
        pdf.fields([("Name", school["name"]), ("Type", school["type"]), ("Management", school["management"]), ("Board", school["board"]),
                    ("Medium of instruction", school["medium_of_instruction"]), ("Affiliation no.", school["affiliation_no"]),
                    ("Address", f"{school['address']['line']}, {school['address']['locality']}, {school['address']['city']} {school['address']['pin']}"),
                    ("Contact", f"{school['phone']}, {school['email']}")], columns=1, label_share=0.25)
        pdf.para(school["address"]["note"][:1].upper() + school["address"]["note"][1:] + ".", size=8, color=(90, 90, 90))
        pdf.heading("Session, terms and school day")
        terms = self.terms[session]
        rows = [[t["name"], long_date(t["starts_on"]), long_date(t["ends_on"])] for t in terms]
        pdf.table(["Term", "From", "To"], rows, [1, 1, 1])
        pdf.table(["Classes", "School day", "Working days"],
                  [["Balvatika-I to Balvatika-III", "8:30 am to 12:30 pm", "Monday to Friday"],
                   ["I to XII", "7:30 am to 1:45 pm", "Monday to Saturday; the 2nd and 4th Saturdays are holidays"]],
                  [1.2, 1, 1.6])
        pdf.heading("Classes and Sections")
        sections = [s for s in canon.all("section_sessions") if s["session"] == session]
        by_class = defaultdict(list)
        for s in sections:
            by_class[s["class"]].append(s["section"])
        pdf.table(["Class", "Sections", "Places"], [[c, ", ".join(sorted(by_class[c])), 35 * len(by_class[c])] for c in CLASS_ORDER],
                  [1, 1, 1], aligns=["L", "C", "C"])
        pdf.para(f"{len(sections)} Sections of 35 places each, {35 * len(sections):,} places in all at the opening of the session.")
        pdf.heading("Houses")
        pdf.table(["House", "Colour"], [[h["name"], words(h["colour"])] for h in canon.all("houses")], [1, 1])
        pdf.heading("Governance")
        bodies = canon.all("governance_bodies")
        members = [m for m in canon.all("governance_members") if m["starts_on"] <= f"{start_year(session) + 1}-03-31"
                   and (m["ends_on"] is None or m["ends_on"] >= f"{start_year(session)}-04-01")]
        pdf.para(f"{bodies[0]['name']}: {bodies[0]['kind']}, registration {bodies[0]['registration_no']}.")
        pdf.table(["Member", "Role", "Since"], [[m["full_name"], words(m["role"]), long_date(m["starts_on"])] for m in members],
                  [1.3, 1.3, 1])
        pdf.heading("Policies in force on 1 April")
        on = f"{start_year(session)}-04-01"
        keys = sorted({p["policy_key"] for p in self.policies})
        current = [in_force(self.policies, k, on) for k in keys]
        current = [p for p in current if p]
        pdf.table(["Policy", "Version", "Effective from"], [[p["title"], p["version"], long_date(p["effective_date"])] for p in current],
                  [2.2, 0.6, 1])
        links = ids("school", canon.all("school")) + ids("terms", terms) + ids("policies", current) + ids("governance_members", members) \
            + ids("section_sessions", sections) + ids("houses", canon.all("houses"))
        return pdf, links

    # -- 2. calendar -------------------------------------------------------------------------------------------
    def calendar(self, session):
        version = min(self.calendar_versions[session], key=lambda v: v["version"])
        issue = version["published_on"]
        pdf = DocPDF(issue, title=f"School calendar {session}")
        pdf.letterhead("School calendar", subtitle=f"Session {session}, version {version['version']}", ref=f"NGPS/CAL/{session}/v{version['version']}",
                       date=issue, extra="Later changes are published as numbered calendar versions; each PTM move has its own circular.")
        days = self.days[session]
        windows = self.windows[session]
        events = self.events[session]
        ptms = self.ptms[session]
        open_i = sum(1 for d in days if d["classes_i_xii_open"])
        open_b = sum(1 for d in days if d["balvatika_open"])
        pdf.fields([("School days, I to XII", open_i), ("School days, Balvatika", open_b),
                    ("Summer vacation", "21 May to 30 June"), ("Winter break", "1 to 7 January")])
        by_month = defaultdict(list)
        closures = []
        run = None
        for d in days:
            reasons = [r for r in d["closure_reasons"] if r not in ("Sunday", "Second or fourth Saturday")]
            if reasons and not d["classes_i_xii_open"]:
                label = "; ".join(reasons)
                if run and run[2] == label and (dt.date.fromisoformat(d["date"]) - dt.date.fromisoformat(run[1])).days <= 3:
                    run[1] = d["date"]
                else:
                    run = [d["date"], d["date"], label]
                    closures.append(run)
        for start, end, label in closures:
            by_month[start[:7]].append((start, (f"{short_date(start)} to {short_date(end)}" if end != start else short_date(start)), f"Closed: {label}"))
        for w in windows:
            if w["kind"] == "report_issue":
                continue
            label = window_label(w["kind"])
            classes = f"Class {w['classes'][0]}" if len(w["classes"]) == 1 else f"Classes {w['classes'][0]} to {w['classes'][-1]}"
            when = short_date(w["dates"][0]) if len(w["dates"]) == 1 else f"{short_date(w['dates'][0])} to {short_date(w['dates'][-1])}"
            by_month[w["dates"][0][:7]].append((w["dates"][0], when, f"{label}, {classes}"))
        for p in ptms:
            original = [p["ordinary_date"]] if p["moved"] else [p["date"]]
            by_month[original[0][:7]].append((original[0], short_date(original[0]), f"Parent-teacher meeting {p['number']}"))
        for e in events:
            by_month[e["date"][:7]].append((e["date"], short_date(e["date"]), e["title"]))
        for period, dates in sorted(self.report_dates[session].items()):
            for d in sorted(dates):
                by_month[d[:7]].append((d, short_date(d), f"{'Mid-year' if period == 'mid_year' else 'Annual'} reports issued"))
        rows = []
        shade = set()
        for month in sorted(by_month):
            year, mon = int(month[:4]), int(month[5:])
            shade.add(len(rows))
            rows.append([dt.date(year, mon, 1).strftime("%B %Y"), ""])
            for _, when, what in sorted(by_month[month]):
                rows.append([when, what])
        pdf.heading("Dates of the session")
        pdf.table(["Date", "What happens"], rows, [0.3, 0.7], size=7.8, shade_rows=shade, bold_rows=shade)
        links = ids("calendar_versions", [version]) + ids("school_events", events) + ids("assessment_windows", windows) \
            + [selector("calendar_days", len(days), session=session)]
        return pdf, links, issue

    # -- 3. curriculum and assessment ----------------------------------------------------------------------
    def curriculum(self, session):
        issue = self.published_on(session)
        on = f"{start_year(session)}-04-01"
        pdf = DocPDF(issue, title=f"Curriculum and assessment policy {session}")
        pdf.letterhead("Curriculum and assessment policy", subtitle=f"Session {session}", ref=f"NGPS/POL/ASSESS/{session}", date=issue)
        policy = in_force(self.policies, "assessment", on)
        pdf.heading(policy["title"])
        pdf.para(policy["summary"])
        pdf.para(f"Version {policy['version']}, effective {long_date(policy['effective_date'])}. Sources: {', '.join(policy['source_ids'])}.",
                 size=8, color=(90, 90, 90))
        schemes = self.canon.all("assessment_schemes")
        courses = {c["key"]: c["title"] for c in self.canon.all("courses")}
        pdf.heading("Assessment schemes")
        rows = []
        for s in schemes:
            if s.get("title"):
                title = s["title"]
                weights = s.get("weights") or {}
                weight_text = ", ".join(f"{words(k).lower()} {v}" for k, v in weights.items()) if isinstance(weights, dict) else ""
                internal = s.get("internal")
                if internal and isinstance(internal, list):
                    weight_text += ("; " if weight_text else "") + "internal " + ", ".join(f"{words(k).lower()} {v}" for k, v in internal)
            else:
                # A senior subject scheme: Board theory plus the subject's internal or practical part.
                title = f"Class {s['class']}: {courses.get(s['course'], s['course'])}"
                weight_text = f"theory {s['theory_max']} + {s['internal_kind'].replace('_', ' ')} {s['internal_max']}"
                if s.get("components"):
                    weight_text += " (" + ", ".join(f"{words(k).lower()} {v}" for k, v in s["components"]) + ")"
                if s.get("xi_weights"):
                    weight_text += "; school year: " + ", ".join(f"{words(k).lower()} {v}" for k, v in s["xi_weights"].items())
            rows.append([title, weight_text or s.get("annual_scope") or "", s.get("calculation_version", "")])
        pdf.table(["Scheme", "Weights and parts", "Calculation version"], rows, [0.42, 0.4, 0.18], size=7.4)
        pdf.heading("Rules applied to every result")
        for rule in ("Rounding is half-up at each contribution and at the final total; unrounded values are kept beside the rounded ones.",
                     "A pupil absent with approval from a periodic test re-takes it within a week; other absences are recorded as absent, not as zero.",
                     "Grace of at most 5 marks a subject is given only after the paper minimum is met (Classes V and VIII).",
                     "Reports show only what was recorded by their issue date; later results are issued as supplements.",
                     "School pre-board examinations in X and XII are practice and are never shown as Board results."):
            pdf.para(f"- {rule}", gap=0.8)
        if session == "2026-27":
            pdf.note_box("New Class IX scheme: applied to the 2026-27 IX cohort from 1 April 2026 for every component, the third "
                         "language included (officially compulsory from 1 July 2026). Individuals in Society and the IX Computational Thinking and AI module have no "
                         "retrieved official numeric scheme, so their evidence is labelled school assessment.")
        links = ids("policies", [policy]) + ids("assessment_schemes", schemes)
        return pdf, links

    # -- 4. fees ------------------------------------------------------------------------------------------------
    def fees(self, session):
        issue = self.published_on(session)
        on = f"{start_year(session)}-04-01"
        pdf = DocPDF(issue, title=f"Fees and concessions {session}")
        pdf.letterhead("Fees and concessions", subtitle=f"Session {session}", ref=f"NGPS/FEE/{session}", date=issue)
        policy = in_force(self.policies, "fees", on)
        pdf.para(policy["summary"])
        schedules = [s for s in self.canon.all("fee_schedules") if s["valid_from"] <= on and (s["valid_to"] is None or s["valid_to"] >= on)]
        tuition = [s for s in schedules if s["head"] == "tuition"]
        transport = [s for s in schedules if s["head"] != "tuition"]
        pdf.heading("Monthly tuition")
        pdf.table(["Classes", "Per month", "Instalments", "Due"], [[s["band"], rupees(s["monthly_paise"]), s["instalments_a_session"],
                                                                     f"by the {s['due_day']}th of each month"] for s in tuition], [1, 1, 1, 1.4])
        pdf.heading("Transport (optional)")
        pdf.table(["Distance band", "Per month", "Months billed", "Due"],
                  [[words(s["band"]), rupees(s["monthly_paise"]), s["instalments_a_session"], f"by the {s['due_day']}th"] for s in transport],
                  [1, 1, 1, 1.4])
        pdf.heading("Concessions")
        for line in ("Younger sibling of a pupil at the school: 10% of tuition.", "Child of a NextGen staff member: 50% of tuition.",
                     "Dated hardship concession approved by the Accounts officer: 50% of tuition for the approved months.",
                     "Only the largest applicable concession is given; concessions are never added together and are never a payment.",
                     "Statutory-entitlement fee cases are outside this demo package."):
            pdf.para(f"- {line}", gap=0.8)
        pdf.heading("Paying")
        pdf.para("Fees may be paid by UPI, bank transfer, cash at the school office or cheque. Every payment receives a receipt; a payment is "
                 "applied to the oldest month still due. A returned cheque cancels its receipt. A bank notification received twice is "
                 "recorded once. Money paid twice for the same month is refunded.")
        pdf.para("Fee arrears never affect a pupil's attendance, examinations or reports.", bold=True)
        return pdf, ids("policies", [policy]) + ids("fee_schedules", schedules)

    # -- 5. staff and authority --------------------------------------------------------------------------------
    def staff(self, session):
        canon = self.canon
        issue = self.published_on(session)
        pdf = DocPDF(issue, title=f"Staff and school authority {session}")
        pdf.letterhead("Staff and school authority", subtitle=f"Session {session}", ref=f"NGPS/STAFF/{session}", date=issue)
        posts = canon.all("posts")
        pdf.heading("Posts")
        counts = Counter(p["category"] for p in posts)
        pdf.table(["Category", "Posts"], [[CATEGORY.get(k, words(k)), v] for k, v in sorted(counts.items())] + [["All posts", len(posts)]],
                  [2, 0.6], aligns=["L", "C"], bold_rows={len(counts)})
        assignments = self.authority[session]
        start = f"{start_year(session)}-04-01"
        opening = [a for a in assignments if a["valid_from"] == start]
        leaders = [a for a in opening if a["role"] not in ("subject_teacher", "class_teacher")]
        pdf.heading("Who decides what")
        order = list(ROLE)
        leaders.sort(key=lambda a: (order.index(a["role"]) if a["role"] in order else 99, scope_rank(a["scope"]), a["scope"]))
        pdf.table(["Role", "Name", "Scope", "Authority"], [[ROLE.get(a["role"], words(a["role"])), canon.staff_name(a["person_id"]), a["scope"],
                                                            a["authority"]] for a in leaders], [0.18, 0.2, 0.17, 0.45], size=7.6)
        pdf.para("These assignments are school records of who acts for the school; they are not Rahat account permissions.", size=8,
                 color=(90, 90, 90))
        pdf.heading("Class teachers")
        teachers = sorted((a for a in opening if a["role"] == "class_teacher"),
                          key=lambda a: (CLASS_ORDER.index(a["scope"].rsplit("-", 1)[0]), a["scope"]))
        half = (len(teachers) + 1) // 2
        rows = []
        for i in range(half):
            left = teachers[i]
            right = teachers[i + half] if i + half < len(teachers) else None
            rows.append([left["scope"], canon.staff_name(left["person_id"]), right["scope"] if right else "",
                         canon.staff_name(right["person_id"]) if right else ""])
        pdf.table(["Section", "Class teacher", "Section", "Class teacher"], rows, [0.17, 0.33, 0.17, 0.33], size=7.6)
        changes = [c for c in canon.all("authority_changes") if c["session"] == session]
        if changes:
            pdf.para(f"{len(changes)} assignment change(s) during the session are made by numbered orders of the Principal.", size=8.5)
        return pdf, ids("posts", posts) + ids("authority_assignments", leaders + teachers)

    # -- 6. language policy -------------------------------------------------------------------------------
    def language(self, session):
        issue = self.published_on(session)
        on = f"{start_year(session)}-04-01"
        pdf = DocPDF(issue, title=f"Language policy {session}")
        pdf.letterhead("Language and medium of instruction policy", subtitle=f"Session {session}", ref=f"NGPS/POL/LANG/{session}", date=issue)
        policy = in_force(self.policies, "language", on)
        pdf.heading(policy["title"])
        pdf.para(policy["summary"])
        pdf.para(f"Version {policy['version']}, effective {long_date(policy['effective_date'])}.", size=8, color=(90, 90, 90))
        pdf.heading("Languages by stage")
        pdf.table(["Classes", "Languages taught"], [
            ["Balvatika-I to II", "English and Hindi through play, stories and songs"],
            ["III to V", "English and Hindi"],
            ["VI to VIII", "English, Hindi and Sanskrit"],
            ["IX and X", "English and one of Hindi Course-B or Sanskrit" + (" (R1 and R2), with the other as R3 for the new IX cohort" if session == "2026-27" else "")],
            ["XI and XII", "English Core, with Hindi Core as an elective"],
        ], [0.3, 0.7])
        choices = [c for c in self.canon.all("subject_choices") if c["choice"] == "ix_x_language" and c["chosen_in_session"] == session]
        if choices:
            counts = Counter(c["value"] for c in choices)
            pdf.para("Class IX choices made this session: " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())) + ".")
        return pdf, ids("policies", [policy]) + ids("subject_choices", choices)

    # -- 7. transport handbook ----------------------------------------------------------------------------
    def transport(self, session):
        issue = self.published_on(session)
        on = f"{start_year(session)}-04-01"
        pdf = DocPDF(issue, title=f"Transport handbook {session}")
        pdf.letterhead("Transport handbook", subtitle=f"Session {session}", ref=f"NGPS/TRN/{session}", date=issue)
        policy = in_force(self.policies, "transport", on)
        pdf.para(policy["summary"])
        for line in ("Every bus carries at most 48 pupils, a driver and an attendant; CCTV and GPS are fitted.",
                     "Balvatika to Class V pupils are handed only to an authorised adult at the stop; if none is there, the pupil returns to school.",
                     "A temporary pickup by another adult needs a dated written authorisation from the guardian.",
                     "Stop changes take effect from a date agreed with the Transport manager; the fee follows the new band from that date.",
                     "Bus attendance is recorded separately from classroom attendance."):
            pdf.para(f"- {line}", gap=0.8)
        versions = [v for v in self.route_versions[session] if v["valid_from"] == on]
        pdf.heading("Routes at the start of the session")
        rows = [[v["route_code"], v["service_days"], f"{v['am_first_stop']} to {v['am_campus_arrival']}", f"{v['pm_campus_departure']} to {v['pm_last_stop']}",
                 len(v["stop_ids"]), v["riders_at_start"]] for v in sorted(versions, key=lambda v: v["route_code"])]
        pdf.table(["Route", "Serves", "Morning", "Afternoon", "Stops", "Riders"], rows, [0.1, 0.3, 0.17, 0.17, 0.1, 0.1],
                  aligns=["C", "L", "C", "C", "C", "C"], size=7.8)
        pdf.para("This handbook describes fictional services. It certifies no vehicle permit, fitness or insurance.", size=8, color=(90, 90, 90))
        return pdf, ids("policies", [policy]) + ids("route_versions", versions)

    # -- 8. council appointments ------------------------------------------------------------------------------
    def councils(self, session):
        appointments = sorted(self.council_rows[session], key=lambda a: (a["council"], a["starts_on"], a["post_key"]))
        opening = [a for a in appointments if not a["replaces_appointment_id"]]
        issue = min(a["starts_on"] for a in opening)
        pdf = DocPDF(issue, title=f"Student council appointments {session}")
        pdf.letterhead("Student council appointments", subtitle=f"Session {session}", ref=f"NGPS/COUNCIL/{session}", date=issue,
                       extra="Selection: pupil nomination and a teacher panel under the Principal. Replacements later in the year are listed separately.")
        pupils = self.canon.by_id("pupils")
        for council in sorted({a["council"] for a in opening}):
            pdf.heading(f"{words(council)} council")
            rows = [[a["post_title"], pupils[a["pupil_id"]]["full_name"], f"{a['class']}-{a['section']}", words(a["house"]) if a.get("house") else "",
                     self.canon.staff_name(a["adviser_person_id"])] for a in opening if a["council"] == council]
            pdf.table(["Post", "Pupil", "Class", "House", "Adviser"], rows, [0.26, 0.24, 0.1, 0.14, 0.26], size=7.8)
        return pdf, ids("council_appointments", opening), issue

    # -- 9. activities calendar --------------------------------------------------------------------------------
    def activities(self, session):
        issue = self.published_on(session)
        events = sorted(self.events[session], key=lambda e: e["date"])
        pdf = DocPDF(issue, title=f"Activities calendar {session}")
        pdf.letterhead("Activities calendar", subtitle=f"Session {session}", ref=f"NGPS/ACT/{session}", date=issue,
                       extra="Dates as planned at the start of the session; cancellations are announced as they happen.")
        pdf.table(["Date", "Event", "Kind", "Classes", "House points"],
                  [[short_date(e["date"]), e["title"], words(e["kind"]), f"{e['classes'][0]} to {e['classes'][-1]}" if len(e["classes"]) > 1 else e["classes"][0],
                    "Yes" if e["house_competition"] else ""] for e in events], [0.13, 0.4, 0.17, 0.18, 0.12], size=7.8)
        pdf.heading("Clubs")
        pdf.para("Every pupil from Class III to XII belongs to one club, which meets in the last period on working Saturdays "
                 "(not on whole-day event Saturdays): " + ", ".join(c["name"] for c in self.canon.all("clubs")) + ".")
        return pdf, ids("school_events", events) + ids("clubs", self.canon.all("clubs"))

    # -- 10. safety and inclusion summary ---------------------------------------------------------------------
    def safety(self, session):
        canon = self.canon
        issue = self.published_on(session)
        on = f"{start_year(session)}-04-01"
        end = f"{start_year(session) + 1}-03-31"
        pdf = DocPDF(issue, title=f"Safety and inclusion summary {session}")
        pdf.letterhead("Safety and inclusion summary", subtitle=f"Session {session}", ref=f"NGPS/SAFE/{session}", date=issue)
        pdf.note_box("NextGen Public School is fictional. Its safety, staff-validity and authority records are demo data and are not real "
                     "certificates. This package certifies no building, vehicle permit, fee increase or CBSE affiliation.")
        policy = in_force(self.policies, "inclusion", on)
        pdf.heading("Inclusion and learning support")
        pdf.para(policy["summary"])
        plans = [p for p in canon.all("support_plans") if p["session"] == session]
        needs = canon.by_id("support_needs")
        counts = Counter(needs[p["need_id"]]["need"] for p in plans)
        pdf.table(["Area of need", "Pupils with a plan"], [[words(k), v] for k, v in sorted(counts.items())] + [["All plans", len(plans)]],
                  [2, 0.8], aligns=["L", "C"], bold_rows={len(counts)})
        pdf.para("Accommodations are recorded with their scope and dates and are not exemptions. Names are kept in the support register, not here.",
                 size=8.5)
        pdf.heading("Health")
        services = self.external[session]
        for s in services:
            pdf.para(f"{s['service']}: {s['scope']}; {len(s['visit_dates'])} visits this session. An external service, not a staff post.")
        pdf.heading("Transport safety")
        validity = [v for v in canon.all("validity_records") if v["valid_from"] <= end and v["valid_to"] >= on]
        kinds = Counter(v["kind"] for v in validity)
        pdf.para("Validity records kept for buses and crew this session: " + ", ".join(f"{VALIDITY.get(k, words(k).lower())} {n}" for k, n in sorted(kinds.items()))
                 + ". Each is a fictional record, not a real certificate.")
        return pdf, ids("policies", [policy]) + ids("support_plans", plans) + ids("external_services", services) + ids("validity_records", validity)

    # -- 11-13. operational circulars ---------------------------------------------------------------------
    def circular_exams(self, session, which):
        windows = [w for w in self.windows[session] if w["kind"].startswith(which)]
        first = min(w["dates"][0] for w in windows)
        issue = (dt.date.fromisoformat(first) - dt.timedelta(days=21)).isoformat()
        name = {"mid_year": "Mid-year examinations", "annual": "Annual examinations"}[which]
        number = {"mid_year": "EXAM-MY", "annual": "EXAM-AN"}[which]
        pdf = DocPDF(issue, title=f"Circular: {name} {session}")
        pdf.letterhead(f"Circular: {name}", subtitle=f"Session {session}", ref=f"NGPS/CIR/{session}/{number}", date=issue,
                       extra="To: parents and guardians of Classes III to XII")
        pdf.para(f"Dear parents and guardians, the {name.lower()} will be held on the dates below. Pupils come to school at the usual time; "
                 "after their paper they attend their remaining lessons. A pupil who is absent through illness should bring a medical "
                 "certificate; the Class teacher will advise on the re-test or April paper that applies.")
        rows = [[f"{w['classes'][0]} to {w['classes'][-1]}", words(w["kind"].split(":")[0]), f"{short_date(w['dates'][0])} to {short_date(w['dates'][-1])}",
                 len(w["dates"])] for w in sorted(windows, key=lambda w: (w["dates"][0], w["kind"]))]
        pdf.table(["Classes", "Examination", "Dates", "Days"], rows, [0.22, 0.38, 0.28, 0.12], aligns=["L", "L", "C", "C"])
        report_dates = sorted(self.report_dates[session].get(which, []))
        if report_dates:
            pdf.para(f"{'Mid-year' if which == 'mid_year' else 'Annual'} reports will be issued on {long_date(report_dates[0])}.")
        pdf.signatures([(self._principal(session), "Principal")])
        return pdf, ids("assessment_windows", windows), issue

    def circular_vacation(self, session):
        year = start_year(session)
        issue = f"{year}-05-14"
        pdf = DocPDF(issue, title=f"Circular: summer vacation {session}")
        pdf.letterhead("Circular: summer vacation and reopening", subtitle=f"Session {session}", ref=f"NGPS/CIR/{session}/SUMMER", date=issue,
                       extra="To: parents and guardians of all Classes")
        pdf.para(f"Dear parents and guardians, the school will be closed for the summer vacation from {long_date(f'{year}-05-21')} to "
                 f"{long_date(f'{year}-06-30')}. Classes resume on {long_date(self._reopening(session))} at the usual times. "
                 "Holiday reading lists are given by Class teachers; there is no written holiday homework for Balvatika to Class II.")
        pdf.para("The school office stays open on working days from 9:00 am to 1:00 pm for fee and transport matters. Transport is not "
                 "charged for June.")
        pdf.signatures([(self._principal(session), "Principal")])
        days = [d for d in self.days[session] if "Summer vacation" in " ".join(d["closure_reasons"])]
        return pdf, ids("calendar_days", days), issue

    def _reopening(self, session):
        year = start_year(session)
        for d in self.days[session]:
            if d["date"] > f"{year}-06-30" and d["classes_i_xii_open"]:
                return d["date"]
        return f"{year}-07-01"

    def _principal(self, session):
        for a in self.authority[session]:
            if a["role"] == "principal":
                return self.canon.staff_name(a["person_id"])
        return ""


def render_all(canon, artifacts):
    """Render the 65 packet PDFs in the main process (few and quick) and record them."""
    packet = Packet(canon)
    for session in SESSIONS:
        folder = f"sources/complete/institutional/{session}"
        docs = []
        pdf, links = packet.profile(session)
        docs.append(("01-profile-handbook", "School profile and handbook", pdf, links, packet.published_on(session), "policies"))
        pdf, links, issue = packet.calendar(session)
        docs.append(("02-calendar", "School calendar", pdf, links, issue, "policies"))
        pdf, links = packet.curriculum(session)
        docs.append(("03-curriculum-assessment-policy", "Curriculum and assessment policy", pdf, links, packet.published_on(session), "assessment_reporting"))
        pdf, links = packet.fees(session)
        docs.append(("04-fees-concessions", "Fees and concessions", pdf, links, packet.published_on(session), "fees"))
        pdf, links = packet.staff(session)
        docs.append(("05-staff-authority", "Staff and school authority", pdf, links, packet.published_on(session), "staff_timetable"))
        pdf, links = packet.language(session)
        docs.append(("06-language-policy", "Language policy", pdf, links, packet.published_on(session), "policies"))
        pdf, links = packet.transport(session)
        docs.append(("07-transport-handbook", "Transport handbook", pdf, links, packet.published_on(session), "transport"))
        pdf, links, issue = packet.councils(session)
        docs.append(("08-council-appointments", "Student council appointments", pdf, links, issue, "policies"))
        pdf, links = packet.activities(session)
        docs.append(("09-activities-calendar", "Activities calendar", pdf, links, packet.published_on(session), "policies"))
        pdf, links = packet.safety(session)
        docs.append(("10-safety-inclusion-summary", "Safety and inclusion summary", pdf, links, packet.published_on(session), "policies"))
        pdf, links, issue = packet.circular_vacation(session)
        docs.append(("11-circular-summer-vacation", "Circular: summer vacation and reopening", pdf, links, issue, "attendance"))
        pdf, links, issue = packet.circular_exams(session, "mid_year")
        docs.append(("12-circular-mid-year-examinations", "Circular: mid-year examinations", pdf, links, issue, "assessment_reporting"))
        pdf, links, issue = packet.circular_exams(session, "annual")
        docs.append(("13-circular-annual-examinations", "Circular: annual examinations", pdf, links, issue, "assessment_reporting"))
        for name, title, pdf, links, issue, domain in docs:
            artifacts.write(f"{folder}/{name}.pdf", pdf.to_bytes(), {"family": "institutional_packet", "title": f"{title} {session}",
                            "issue_date": issue, "session": session, "domain": domain}, links, info={"pages": len(pdf.pages)})
