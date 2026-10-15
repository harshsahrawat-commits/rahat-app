"""Activities and meetings: house, club, council and event results, PTM exports, PTM circulars and the IX orientation notice.

Contract, "Activities and meetings": full house/club/council/event results and
PTM appointment/outcome exports, the 20 regular PTM circulars and the new-IX
curriculum-orientation notice. A PTM moved off a holiday Saturday gets its
circular from the calendar version that moved it, and says why and by which
rule; the others go out ten days before the meeting.
"""

import datetime as dt
from collections import Counter, defaultdict

from ..plan import SESSION_YEARS, session_label
from .artifacts import ids, selector
from .layout import DocPDF, long_date
from .registers import name_on
from .sheets import csv_export

SESSIONS = tuple(session_label(year) for year in SESSION_YEARS)
CLASS_ORDER = ("Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII")


def words(key):
    text = str(key or "").replace("_", " ").replace("-", " ")
    return text[:1].upper() + text[1:]


def twelve(hhmm):
    hour, minute = int(hhmm[:2]), hhmm[3:]
    suffix = "am" if hour < 12 else "pm"
    return f"{hour if hour <= 12 else hour - 12}:{minute} {suffix}"


def render_ptm_circular(data):
    p = data["ptm"]
    issue = data["issue_date"]
    pdf = DocPDF(issue, title=f"Circular {p['circular_no']}")
    pdf.letterhead(f"Circular: Parent-teacher meeting {p['number']}", subtitle=f"Session {p['session']}", ref=p["circular_no"], date=issue,
                   extra="To: parents and guardians of all Classes")
    if p["moved"]:
        pdf.note_box(f"Change of date. The session calendar showed this meeting on {long_date(p['ordinary_date'])}, which falls on "
                     f"{p['moved_because']}. Under the school's rule (the nearest earlier 2nd or 4th Saturday that is not a holiday) it moves to "
                     f"{long_date(p['date'])}. Calendar version {data['version']} published on {long_date(issue)}.")
    pdf.para(f"Dear parents and guardians, parent-teacher meeting {p['number']} of the session will be held on {long_date(p['date'])}, "
             f"from {twelve(p['start_time'])} to {twelve(p['end_time'])}, in your child's classroom. The Class teacher and subject teachers will "
             "be available. Pupils do not attend lessons that day.")
    pdf.heading("What we will discuss")
    for topic in p["topics"]:
        pdf.para(f"- {topic[:1].upper()}{topic[1:]}", gap=0.6)
    pdf.para("Each family receives a time slot from the Class teacher. If you cannot come at your slot, please tell the Class teacher in "
             "advance; a later appointment can be arranged.")
    pdf.signatures([(data["principal"], "Principal")])
    return pdf.to_bytes(), {"pages": len(pdf.pages)}


def render_orientation(data):
    o = data["orientation"]
    issue = data["issue_date"]
    pdf = DocPDF(issue, title=f"Notice {o['notice_no']}")
    pdf.letterhead(f"Notice: {o['title']}", subtitle=f"Session {o['session']}", ref=o["notice_no"], date=issue,
                   extra="To: parents and guardians of Class IX")
    pdf.para(f"Dear parents and guardians, Class IX follows the new scheme from this session. To explain it, the school is holding an "
             f"orientation on {long_date(o['date'])} from {twelve(o['start_time'])} to {twelve(o['end_time'])} in the school hall.")
    pdf.heading("Agenda")
    for item in o["agenda"]:
        pdf.para(f"- {item[:1].upper()}{item[1:]}", gap=0.6)
    pdf.para("The new scheme applies to this school's 2026-27 Class IX cohort from 1 April 2026 for every component, the third "
             "language included (officially compulsory from 1 July 2026).", size=8.5, color=(90, 90, 90))
    pdf.signatures([(name, "Speaker") for name in data["speakers"]] + [(data["principal"], "Principal")])
    return pdf.to_bytes(), {"pages": len(pdf.pages)}


class ActivitiesDocs:
    def __init__(self, canon):
        self.canon = canon
        self.pupils = canon.by_id("pupils")
        self.guardians = canon.by_id("guardians")
        self.enrolment = {(e["pupil_id"], e["session"]): e for e in canon.all("enrolments")}

    def pupil(self, pupil_id, session, day):
        p = self.pupils[pupil_id]
        e = self.enrolment.get((pupil_id, session))
        return [p["admission_no"], name_on(p, day)["full_name"], f"{e['class']}-{e['section']}" if e else ""]

    def principal(self, day):
        for a in self.canon.all("authority_assignments"):
            if a["role"] == "principal" and a["valid_from"] <= day <= a["valid_to"]:
                return self.canon.staff_name(a["person_id"])
        return ""

    def queue(self, artifacts):
        self.results(artifacts)
        self.meetings(artifacts)

    # -- results workbook per session ---------------------------------------------------------------------
    def results(self, artifacts):
        canon = self.canon
        houses = {h["key"]: h["name"] for h in canon.all("houses")}
        clubs = {c["key"]: c["name"] for c in canon.all("clubs")}
        events = canon.by_id("school_events")
        contests = canon.group("contests", "session")
        results = canon.group("contest_results", "contest_id")
        teams = canon.by_id("teams")
        for session in SESSIONS:
            start, end = f"{session[:4]}-04-01", f"{int(session[:4]) + 1}-03-31"
            members = [m for m in canon.all("house_memberships") if m["starts_on"] <= end and (m["ends_on"] is None or m["ends_on"] >= start)]
            counts = Counter(m["house"] for m in members if m["starts_on"] <= start)
            totals = [t for t in canon.all("house_totals") if t["session"] == session]
            points = [p for p in canon.all("house_points") if p["session"] == session]
            session_contests = sorted(contests.get(session, []), key=lambda c: (c["date"], c["key"]))
            contest_by_id = {c["id"]: c for c in session_contests}
            result_rows, linked_results = [], []
            for c in session_contests:
                for r in sorted(results.get(c["id"], []), key=lambda r: (r["place"] or 99, r["house"])):
                    result_rows.append([c["date"], c["title"], words(c["form"]), houses.get(r["house"], r["house"]), r["place"] or "",
                                        "Yes" if r["tied"] else "", r["points"],
                                        name_on(self.pupils[r["pupil_id"]], c["date"])["full_name"] if r.get("pupil_id") else "",
                                        teams[r["team_id"]]["title"] if r.get("team_id") else ""])
                    linked_results.append(r)
            awards = [a for a in canon.all("awards") if a["session"] == session]
            appointments = sorted((a for a in canon.all("council_appointments") if a["session"] == session),
                                  key=lambda a: (a["council"], a["starts_on"], a["post_key"]))
            vacancies = [v for v in canon.all("council_vacancies") if v["session"] == session]
            club_groups = [g for g in canon.all("teaching_groups") if g["kind"] == "club" and g["session"] == session]
            club_rows = []
            for g in sorted(club_groups, key=lambda g: g["key"]):
                club_key = g["key"].split(":")[3]
                for pupil_id in g["member_pupil_ids"]:
                    club_rows.append([clubs.get(club_key, words(club_key)), g["class"], *self.pupil(pupil_id, session, start)])
            session_teams = [t for t in canon.all("teams") if t["session"] == session]
            team_members = [m for m in canon.all("team_members") if m["team_id"] in {t["id"] for t in session_teams}]
            session_events = sorted((e for e in canon.all("school_events") if e["session"] == session), key=lambda e: e["date"])
            sheets = [
                {"name": "Houses", "title": f"House standings, session {session}", "header": ["House", "Members on 1 April", "Points", "Rank", "Rule"],
                 "rows": [[houses[t["house"]], counts.get(t["house"], 0), t["points"], t["rank"], t["rule"]] for t in sorted(totals, key=lambda t: t["rank"])],
                 "widths": [14, 16, 9, 7, 80]},
                {"name": "Contest results", "title": f"Inter-house contest results, session {session}", "header": ["Date", "Contest", "Form", "House",
                 "Place", "Tied", "Points", "Pupil", "Team"], "rows": result_rows, "widths": [12, 34, 10, 12, 7, 6, 8, 24, 30]},
                {"name": "Awards", "title": f"Certificates awarded, session {session}", "header": ["Certificate no", "Date", "Contest", "Place",
                 "House", "Admission no", "Pupil", "Class-Section"],
                 "rows": [[a["certificate_no"], a["date"], contest_by_id[a["contest_id"]]["title"] if a["contest_id"] in contest_by_id else "",
                           a["place"], houses.get(a["house"], a["house"]), *self.pupil(a["pupil_id"], session, a["date"])]
                          for a in sorted(awards, key=lambda a: a["certificate_no"])], "widths": [24, 12, 34, 7, 12, 12, 24, 12]},
                {"name": "Councils", "title": f"Student council appointments, session {session}", "header": ["Council", "Post", "Admission no", "Pupil",
                 "Class-Section", "House", "From", "To", "Ended because", "Replaces", "Adviser"],
                 "rows": [[words(a["council"]), a["post_title"], *self.pupil(a["pupil_id"], session, a["starts_on"]), houses.get(a["house"], ""),
                           a["starts_on"], a["ends_on"], a["end_reason"] or "", "Yes" if a["replaces_appointment_id"] else "",
                           canon.staff_name(a["adviser_person_id"])] for a in appointments], "widths": [10, 24, 12, 24, 12, 12, 12, 12, 30, 9, 22]},
                {"name": "Council vacancies", "title": f"Council vacancies, session {session}", "header": ["Council", "Post", "Vacated on", "Reason",
                 "Filled on"], "rows": [[words(v["council"]), v["post_title"], v.get("vacated_on", ""), v["reason"], v["filled_on"]] for v in vacancies],
                 "widths": [10, 24, 12, 60, 12]},
                {"name": "Clubs", "title": f"Club membership, session {session}", "header": ["Club", "Group", "Admission no", "Pupil", "Class-Section"],
                 "rows": club_rows, "widths": [24, 14, 12, 24, 12]},
                {"name": "Teams", "title": f"Teams, session {session}", "header": ["Team", "Kind", "Classes", "Coach", "Admission no", "Pupil", "Role",
                 "From", "To"], "rows": [[teams[m["team_id"]]["title"], words(teams[m["team_id"]]["kind"]), ", ".join(teams[m["team_id"]]["classes"]),
                                          canon.staff_name(teams[m["team_id"]]["coach_person_id"]), *self.pupil(m["pupil_id"], session, m["starts_on"])[:2],
                                          m["role"], m["starts_on"], m["ends_on"]]
                                         for m in sorted(team_members, key=lambda m: (teams[m["team_id"]]["title"], m["starts_on"], m["pupil_id"]))],
                 "widths": [26, 14, 20, 22, 12, 24, 10, 12, 12]},
                {"name": "Events", "title": f"School events, session {session}", "header": ["Date", "Event", "Kind", "Classes", "Status",
                 "Cancelled because", "Whole day"], "rows": [[e["date"], e["title"], words(e["kind"]), ", ".join(e["classes"]), e["status"],
                 e.get("cancellation_reason") or "", "Yes" if e["whole_day"] else ""] for e in session_events],
                 "widths": [12, 34, 16, 40, 10, 24, 9]},
            ]
            title = f"House, council, club and event results, session {session}"
            artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/activities/results/{session}.xlsx",
                          {"issue_date": end, "title": title, "sheets": sheets},
                          {"family": "activity_results", "title": title, "issue_date": end, "session": session, "domain": "policies_interviews"},
                          ids("house_memberships", members) + ids("house_totals", totals) + ids("house_points", points) + ids("contests", session_contests)
                          + ids("contest_results", linked_results) + ids("awards", awards) + ids("council_appointments", appointments)
                          + ids("council_vacancies", vacancies) + ids("teaching_groups", club_groups) + ids("teams", session_teams)
                          + ids("team_members", team_members) + ids("school_events", session_events))

    # -- meetings: PTM exports, circulars, need-based meetings, orientation ----------------------------------
    def meetings(self, artifacts):
        canon = self.canon
        invitations = canon.group("ptm_invitations", "ptm_id")
        versions = {}
        for v in canon.all("calendar_versions"):
            if v["change"] and v["change"].get("kind") == "ptm_moved":
                versions[(v["session"], v["change"]["ptm_number"])] = v
        header = ["Admission no", "Pupil name", "Class-Section", "Invited guardian", "Slot date", "Slot time", "Outcome", "Who came", "Teacher",
                  "Teacher's notes", "Parent's comment", "Rescheduled to"]
        for p in sorted(canon.all("ptms"), key=lambda p: (p["session"], p["number"])):
            rows = []
            invites = sorted(invitations[p["id"]], key=lambda i: (CLASS_ORDER.index(self.enrolment[(i["pupil_id"], p["session"])]["class"]),
                                                                  self.enrolment[(i["pupil_id"], p["session"])]["section"],
                                                                  self.enrolment[(i["pupil_id"], p["session"])]["roll_no"]))
            for i in invites:
                came = "; ".join(self.guardians[g]["full_name"] for g in i["participant_guardian_ids"])
                rows.append(self.pupil(i["pupil_id"], p["session"], p["date"]) + [self.guardians[i["invited_guardian_id"]]["full_name"],
                            i["slot_date"], i["slot_time"], words(i["outcome"]), came, canon.staff_name(i["teacher_person_id"]),
                            i["teacher_notes"] or "", i["parent_comment"] or "", i["rescheduled_to"] or ""])
            artifacts.write(f"sources/complete/activities/ptm/nextgen-demo-ptm-{p['session']}-{p['number']}.csv", csv_export(header, rows),
                            {"family": "ptm_exports", "title": f"PTM {p['number']} appointments and outcomes, session {p['session']}",
                             "issue_date": p["date"], "session": p["session"], "domain": "family_links"},
                            ids("ptms", [p]) + [selector("ptm_invitations", len(rows), ptm_id=p["id"])], info={"rows": len(rows)})
            version = versions.get((p["session"], p["number"]))
            issue = version["published_on"] if p["moved"] and version else (dt.date.fromisoformat(p["date"]) - dt.timedelta(days=10)).isoformat()
            safe = p["circular_no"].replace("/", "-")
            artifacts.add("nextgen.documents.activities_docs:render_ptm_circular", f"sources/complete/activities/circulars/{safe}.pdf",
                          {"ptm": p, "issue_date": issue, "principal": self.principal(issue), "version": version["version"] if version else None},
                          {"family": "ptm_circulars", "title": f"Circular {p['circular_no']}", "issue_date": issue, "session": p["session"],
                           "domain": "policies_interviews"},
                          ids("ptms", [p]) + (ids("calendar_versions", [version]) if version else []))
        for o in canon.all("orientations"):
            issue = (dt.date.fromisoformat(o["date"]) - dt.timedelta(days=7)).isoformat()
            safe = o["notice_no"].replace("/", "-")
            artifacts.add("nextgen.documents.activities_docs:render_orientation", f"sources/complete/activities/circulars/{safe}.pdf",
                          {"orientation": o, "issue_date": issue, "principal": self.principal(issue),
                           "speakers": [canon.staff_name(x) for x in o["led_by_person_ids"]]},
                          {"family": "orientation_notices", "title": f"Notice {o['notice_no']}", "issue_date": issue, "session": o["session"],
                           "domain": "policies_interviews"}, ids("orientations", [o]))
        # meetings register per session: PTM summary, need-based meetings, orientation attendance
        need = canon.group("need_meetings", "session")
        orientation_invites = canon.all("orientation_invitations")
        for session in SESSIONS:
            ptms = sorted((p for p in canon.all("ptms") if p["session"] == session), key=lambda p: p["number"])
            ptm_rows = []
            for p in ptms:
                outcomes = Counter(i["outcome"] for i in invitations[p["id"]])
                ptm_rows.append([p["number"], p["date"], "Yes" if p["moved"] else "", p["ordinary_date"], p["circular_no"], len(invitations[p["id"]]),
                                 ", ".join(f"{words(k).lower()} {v}" for k, v in sorted(outcomes.items())), "; ".join(p["topics"])])
            meetings = sorted(need.get(session, []), key=lambda m: (m["date"], m["time"]))
            need_rows = [self.pupil(m["pupil_id"], session, m["date"]) + [m["date"], m["time"], m["reason"], words(m["requested_by_role"]),
                         "; ".join(self.guardians[g]["full_name"] for g in m["participant_guardian_ids"]),
                         "; ".join(canon.staff_name(s) for s in m["participant_staff_ids"]), m["notes"], m["follow_up_on"] or ""] for m in meetings]
            sheets = [{"name": "PTMs", "title": f"Parent-teacher meetings, session {session}", "header": ["PTM", "Date", "Moved", "Calendar date",
                       "Circular", "Invitations", "Outcomes", "Topics"], "rows": ptm_rows, "widths": [6, 12, 7, 12, 26, 11, 50, 70]},
                      {"name": "Need-based meetings", "title": f"Meetings called for a particular need, session {session}", "freeze_cols": 2,
                       "header": ["Admission no", "Pupil name", "Class-Section", "Date", "Time", "Reason", "Requested by", "Guardians", "Staff", "Notes",
                                  "Follow-up on"], "rows": need_rows, "widths": [12, 24, 12, 12, 7, 24, 16, 30, 30, 60, 12]}]
            links = ids("ptms", ptms) + ids("need_meetings", meetings)
            invites = [i for i in orientation_invites if any(o["id"] == i["orientation_id"] and o["session"] == session for o in canon.all("orientations"))]
            if invites:
                sheets.append({"name": "IX orientation", "title": f"New Class IX scheme orientation, session {session}", "freeze_cols": 2,
                               "header": ["Admission no", "Pupil name", "Class-Section", "Invited guardian", "Outcome", "Who came"],
                               "rows": [self.pupil(i["pupil_id"], session, start_of(session)) + [self.guardians[i["invited_guardian_id"]]["full_name"],
                                        words(i["outcome"]), "; ".join(self.guardians[g]["full_name"] for g in i["participant_guardian_ids"])]
                                        for i in sorted(invites, key=lambda i: self.pupils[i["pupil_id"]]["admission_no"])],
                               "widths": [12, 24, 12, 24, 14, 40]})
                links += ids("orientation_invitations", invites)
            title = f"Meetings register, session {session}"
            end = f"{int(session[:4]) + 1}-03-31"
            artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/activities/meetings/{session}.xlsx",
                          {"issue_date": end, "title": title, "sheets": sheets},
                          {"family": "meeting_registers", "title": title, "issue_date": end, "session": session, "domain": "family_links"}, links)


def start_of(session):
    return f"{session[:4]}-04-01"
