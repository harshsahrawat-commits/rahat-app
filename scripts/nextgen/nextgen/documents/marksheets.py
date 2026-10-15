"""Assessment registers: one marksheet workbook per teaching group, one result register per Section-session.

Contract, "Assessment registers": every Section/course/event marksheet and all
component and result registers needed to cover the whole assessment
catalogue, the count derived from the actual events and groups. A marksheet
has a sheet per assessment event of its group (every eligible pupil's raw
mark or absence/exemption state, and the corrected value beside the original
where a mark was corrected), and a results sheet where the group's course
produced subject results. School pre-board sheets carry the label "School
pre-board practice, not a Board result". The Section result register adds the
subject totals, the term grades in the other areas of learning and the
practical/project record of every pupil in the Section.
"""

from collections import defaultdict

from ..plan import SESSION_YEARS, session_label
from .artifacts import ids, selector
from .registers import name_on
from .report_cards import PURPOSE, RESULT_STATUS, STATE, make_up, words

SESSIONS = tuple(session_label(year) for year in SESSION_YEARS)
CLASS_ORDER = ("Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII")
PRE_BOARD_LABEL = "School pre-board practice, not a Board result"


def event_title(event):
    template = PURPOSE.get(event["purpose"])
    title = template.format(n=event.get("number") or "") if template else words(event["purpose"])
    if event["purpose"] == "pre_board":
        title = f"Pre-board {event['number']}"
    return title


def sheet_name(event, used):
    base = {"periodic_test": f"PT{event['number']}", "periodic_test_retest": f"PT{event['number']} re-test", "mid_year": "Mid-year",
            "annual": "Annual", "pre_board": f"Pre-board {event['number']}"}.get(event["purpose"])
    base = base or words(event["purpose"]).replace(":", "")[:24]
    name = f"{base} {event['date'][5:7]}-{event['date'][8:10]}" if event["purpose"] in ("periodic_test_retest", "retest", "compartment") else base
    name = name[:31]
    candidate, n = name, 2
    while candidate in used:
        candidate = f"{name[:27]} ({n})"
        n += 1
    used.add(candidate)
    return candidate


class Marksheets:
    def __init__(self, canon):
        self.canon = canon
        self.pupils = canon.by_id("pupils")
        self.groups = canon.by_id("teaching_groups")
        self.courses = {c["key"]: c for c in canon.all("courses")}
        self.enrolment_of = {(e["pupil_id"], e["session"]): e for e in canon.all("enrolments")}

    def pupil_cells(self, pupil_id, session, day):
        pupil, e = self.pupils[pupil_id], self.enrolment_of[(pupil_id, session)]
        return [pupil["admission_no"], name_on(pupil, day)["full_name"], f"{e['class']}-{e['section']}", e["roll_no"]]

    def queue(self, artifacts, log=None):
        canon = self.canon
        events_by_group = defaultdict(list)
        for event in canon.all("assessment_events"):
            events_by_group[event["group_id"]].append(event)
        results = defaultdict(list)
        for r in canon.all("subject_results"):
            results[(r["session"], r["course"], r["pupil_id"])].append(r)
        for session in SESSIONS:
            outcomes = defaultdict(list)
            for o in canon.stream("assessment_outcomes", session):
                outcomes[o["event_id"]].append(o)
            groups = sorted((g for g in events_by_group if self.groups[g]["session"] == session),
                            key=lambda g: (CLASS_ORDER.index(self.groups[g]["class"]), self.groups[g]["key"]))
            for group_id in groups:
                group = self.groups[group_id]
                course = self.courses[group["course"]]
                events = sorted(events_by_group[group_id], key=lambda e: (e["date"], e["purpose"], e["number"] or 0, e["id"]))
                sheets, used, per_event = [], set(), defaultdict(int)
                for event in events:
                    rows = []
                    chain = defaultdict(list)
                    for o in outcomes[event["id"]]:
                        chain[o["pupil_id"]].append(o)
                    for pupil_id in sorted(chain, key=lambda p: (self.enrolment_of[(p, session)]["class"], self.enrolment_of[(p, session)]["section"],
                                                                self.enrolment_of[(p, session)]["roll_no"])):
                        versions = sorted(chain[pupil_id], key=lambda o: o["version"])
                        final, first = versions[-1], versions[0]
                        mark = final["raw"] if final["state"] == "present" else ""
                        note = ""
                        if len(versions) > 1:
                            was = first["raw"] if first["state"] == "present" else STATE.get(first["state"], first["state"])
                            note = f"corrected on {final['effective_date']} (was {was if was is not None else 'blank'})"
                        if final.get("note"):
                            note = (note + "; " if note else "") + final["note"]
                        rows.append(self.pupil_cells(pupil_id, session, event["date"]) + [mark, event["raw_max"], STATE.get(final["state"], "Present"),
                                                                           final["effective_date"], canon.staff_name(final["recorded_by_person_id"]), note])
                        per_event[event["id"]] += len(versions)
                    title = f"{course['title']} ({group['class']}): {event_title(event)}, {event['date']}"
                    note = f"Out of {event['raw_max']}; scope: {event.get('syllabus_scope') or ''}; assessor: {canon.staff_name(event['assessor_person_id'])}"
                    if event["purpose"] == "pre_board":
                        title += f" - {PRE_BOARD_LABEL}"
                        note = PRE_BOARD_LABEL + ". " + note
                    sheets.append({"name": sheet_name(event, used), "title": title, "note": note,
                                   "header": ["Admission no", "Pupil name", "Class-Section", "Roll no", "Marks", "Out of", "State", "Recorded on",
                                              "Recorded by", "Correction or note"], "rows": rows, "freeze_cols": 2,
                                   "widths": [12, 24, 12, 7, 8, 7, 16, 12, 22, 40]})
                members = group["member_pupil_ids"]
                result_rows, result_records = [], []
                for pupil_id in members:
                    for r in sorted(results.get((session, group["course"], pupil_id), []), key=lambda r: (r["result_date"], r["kind"])):
                        result_rows.append(self.pupil_cells(pupil_id, session, r["result_date"]) + [words(r["kind"]), make_up(r), r["total"], r["total_max"],
                                           r.get("grade") or "", RESULT_STATUS.get(r["status"], words(r["status"])), r["result_date"],
                                           r["calculation_version"]])
                        result_records.append(r)
                if result_rows:
                    sheets.append({"name": "Results", "title": f"{course['title']} ({group['class']}): results", "note": "Rounded half-up at each part",
                                   "header": ["Admission no", "Pupil name", "Class-Section", "Roll no", "Kind", "Make-up", "Total", "Out of", "Grade",
                                              "Result", "Result date", "Calculation version"], "rows": result_rows, "freeze_cols": 2,
                                   "widths": [12, 24, 12, 7, 10, 60, 7, 7, 7, 14, 12, 18]})
                label = group["key"].split(":", 1)[1].replace(":", " ")
                title = f"Marksheet {label}, session {session}"
                issue = max(e["date"] for e in events)
                path = f"sources/complete/assessment/marksheets/{session}/{group['class']}/{group['key'].split(':', 1)[1].replace(':', '_')}.xlsx"
                artifacts.add("nextgen.documents.sheets:render_book", path, {"issue_date": issue, "title": title, "sheets": sheets},
                              {"family": "marksheets", "title": title, "issue_date": issue, "session": session, "class": group["class"],
                               "domain": "assessment_reporting"},
                              ids("teaching_groups", [group]) + ids("assessment_events", events)
                              + [selector("assessment_outcomes", n, event_id=event_id) for event_id, n in sorted(per_event.items())]
                              + ids("subject_results", result_records))
            if log:
                log(f"  marksheets queued for {session}")

    def result_registers(self, artifacts):
        canon = self.canon
        results = defaultdict(list)
        for r in canon.all("subject_results"):
            results[(r["session"], r["pupil_id"])].append(r)
        grades = defaultdict(list)
        for g in canon.all("term_grades"):
            grades[(g["session"], g["pupil_id"])].append(g)
        evidence = defaultdict(list)
        for e in canon.all("practical_evidence"):
            evidence[(e["session"], e["pupil_id"])].append(e)
        enrolments = canon.group("enrolments", "session")
        for session in SESSIONS:
            by_section = defaultdict(list)
            for e in enrolments[session]:
                by_section[(e["class"], e["section"])].append(e)
            for (class_name, section) in sorted(by_section, key=lambda k: (CLASS_ORDER.index(k[0]), k[1])):
                rows = sorted(by_section[(class_name, section)], key=lambda e: e["roll_no"])
                result_rows, grade_rows, evidence_rows = [], [], []
                linked_results, linked_grades, linked_evidence = [], [], []
                for e in rows:
                    pupil = self.pupils[e["pupil_id"]]
                    base = [e["roll_no"], pupil["admission_no"], name_on(pupil, f"{int(session[:4]) + 1}-03-31")["full_name"]]
                    for r in sorted(results.get((session, pupil["id"]), []), key=lambda r: (r["course"], r["result_date"])):
                        result_rows.append(base + [self.courses[r["course"]]["title"], words(r["kind"]), r["total"], r["total_max"], r.get("grade") or "",
                                                   RESULT_STATUS.get(r["status"], words(r["status"])), r["grace"] or "", r["result_date"]])
                        linked_results.append(r)
                    for g in sorted(grades.get((session, pupil["id"]), []), key=lambda g: (g["term"], g["area"])):
                        grade_rows.append(base + [f"Term {g['term']}", words(g["area"]), words(str(g["grade"])), g["scale"], g["observations_used"]])
                        linked_grades.append(g)
                    for x in sorted(evidence.get((session, pupil["id"]), []), key=lambda x: (x["course"], x["date"], x["work_reference"])):
                        evidence_rows.append(base + [self.courses[x["course"]]["title"], words(x["kind"]), x["title"], x["date"], words(x["completion"]),
                                                     x.get("quality") or "", x["work_reference"], canon.staff_name(x["assessor_person_id"])])
                        linked_evidence.append(x)
                title = f"Result register {class_name}-{section}, session {session}"
                sheets = []
                if result_rows:
                    sheets.append({"name": "Subject results", "title": title + ": subject results", "freeze_cols": 3,
                                   "header": ["Roll no", "Admission no", "Pupil name", "Subject", "Kind", "Total", "Out of", "Grade", "Result", "Grace",
                                              "Result date"], "rows": result_rows, "widths": [7, 12, 24, 34, 10, 7, 7, 7, 14, 7, 12]})
                sheets.append({"name": "Other areas", "title": title + ": term grades in the other areas of learning", "freeze_cols": 3,
                               "header": ["Roll no", "Admission no", "Pupil name", "Term", "Area", "Grade or level", "Scale", "Observations used"],
                               "rows": grade_rows, "widths": [7, 12, 24, 8, 30, 14, 40, 10]})
                if evidence_rows:
                    sheets.append({"name": "Practical and project work", "title": title + ": practical, project and file record", "freeze_cols": 3,
                                   "header": ["Roll no", "Admission no", "Pupil name", "Subject", "Kind", "Title", "Date", "Completion", "Quality",
                                              "Work reference", "Assessor"], "rows": evidence_rows,
                                   "widths": [7, 12, 24, 30, 12, 50, 12, 12, 12, 32, 22]})
                issue = f"{int(session[:4]) + 1}-03-31"
                artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/assessment/result-registers/{session}/{class_name}-{section}.xlsx",
                              {"issue_date": issue, "title": title, "sheets": sheets},
                              {"family": "result_registers", "title": title, "issue_date": issue, "session": session, "class": class_name,
                               "section": section, "domain": "assessment_reporting"},
                              ids("subject_results", linked_results) + ids("term_grades", linked_grades) + ids("practical_evidence", linked_evidence))
