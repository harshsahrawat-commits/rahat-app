"""Simulated Board result statements, the XII completion registers and the Board submission registers.

Contract, "Board-result sources": one clearly simulated statement per issued
candidate/attempt result (1,750 main, 100 X second-opportunity, 25 XII
supplementary) plus the amended versions, labelled "SIMULATED RESULT" with no
seal or emblem of any real Board. "Normal XII completion registers": five
annual registers covering the 875 completions with the actual Board-outcome
date and status. The school's own Board-facing records (internal assessment
submissions and practical examiner assignments) are registers per session and
Class.
"""

from collections import defaultdict

from .artifacts import ids
from .layout import DocPDF, long_date, short_date
from .registers import name_on

ATTEMPT = {"main": "Main examination", "second": "Second examination", "supplementary": "Supplementary examination"}
SIMULATED = "SIMULATED RESULT - fictional demo data. Not issued by any Board; no seal, emblem or signature of a real Board."


def sentence(text):
    """A record's lower-case note as a printed sentence: capital first letter, closing full stop."""
    text = (text or "").strip()
    return f"{text[:1].upper()}{text[1:]}" + ("" if not text or text.endswith(".") else ".")


def examiner_text(value):
    """An external examiner is a fictional name with who appointed them, or nothing."""
    if isinstance(value, dict):
        return f"{value['name']} ({value['appointed_by']})"
    return value or ""


def render_statement(data):
    s, pupil, candidate = data["statement"], data["pupil"], data["candidate"]
    pdf = DocPDF(s["issued_on"], title=f"Simulated result statement {candidate['board_roll_no']}",
                 label="SIMULATED RESULT - Fictional demo data: NextGen Public School")
    pdf.add_page()
    pdf.font(15, True)
    pdf.set_text_color(150, 30, 30)
    pdf.cell(0, 9, "SIMULATED RESULT", align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(20, 20, 20)
    pdf.font(10.5, True)
    pdf.cell(0, 6, f"Statement of marks, Class {s['class']}, {ATTEMPT.get(s['attempt'], s['attempt'])}, session {s['session']}",
             align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    pdf.note_box(SIMULATED)
    if s["version"] > 1:
        pdf.note_box(f"Amended statement, version {s['version']}: it replaces the statement issued on {long_date(data['original_issued_on'])}. "
                     f"{sentence(s['note'])}".strip())
    pdf.fields([("Candidate", data["name"]), ("Simulated roll no.", candidate["board_roll_no"]),
                ("Date of birth", short_date(data["date_of_birth"])), ("School", "NextGen Public School (fictional)"),
                ("Admission no.", pupil["admission_no"]), ("Issued on", long_date(s["issued_on"]))])
    rows = []
    for subj in s["subjects"]:
        rows.append([subj["code"], subj["title"], f"{subj['theory']}/{subj['theory_max']}" if subj.get("theory") is not None else "",
                     f"{subj['internal']}/{subj['internal_max']}" if subj.get("internal") is not None else "", subj.get("total", ""),
                     subj.get("grade") or "", subj.get("result", "")])
    pdf.table(["Code", "Subject", "Theory", "Internal or practical", "Total", "Grade", "Result"], rows,
              [0.08, 0.36, 0.11, 0.17, 0.09, 0.08, 0.11], aligns=["C", "L", "C", "C", "C", "C", "C"], size=8.2)
    pdf.para(f"Result: {s['result']}", bold=True, size=10.5)
    if s["attempt"] != "main":
        # name the papers sat at this sitting, so a reader sees what changed from the main examination
        sat = [f"{x['code']} {x['title']}" for x in s["subjects"] if x.get("second_attempt_id") or x.get("supplementary_attempt_id")]
        pdf.para(f"Papers sat in this examination: {', '.join(sat) or 'none'}. Other subjects are carried from the main examination."
                 + (f" {sentence(s['note'])}" if s["version"] == 1 and s.get("note") else ""), size=9)
    pdf.para("Grades and results in this statement come from a synthetic reference distribution kept for testing; they are not real Board "
             "outcomes and must not be presented as such.", size=8, color=(90, 90, 90))
    return pdf.to_bytes(), {"pages": len(pdf.pages)}


def render_completions(data):
    session = data["session"]
    issue = data["issue_date"]
    pdf = DocPDF(issue, title=f"Class XII completion register {session}", orientation="L")
    pdf.letterhead("Class XII completion register", subtitle=f"Session {session}", ref=f"NGPS/XII-COMPLETION/{session}", date=issue,
                   extra="Normal completion of the school course with the simulated Board outcome as recorded on the date shown. "
                         "No transfer or withdrawal certificates are part of this register.")
    pdf.table(["S. no.", "Admission no.", "Name", "Section", "Course completed on", "Simulated Board outcome", "Outcome date", "Statement"],
              data["rows"], [0.05, 0.1, 0.22, 0.07, 0.13, 0.15, 0.11, 0.17], aligns=["C", "C", "L", "C", "C", "C", "C", "L"], size=8)
    pdf.para(f"{len(data['rows'])} pupils completed Class XII in session {session}.", bold=True)
    if any(row[5] == "PENDING" for row in data["rows"]):
        pdf.para("This session's Board results are issued after the record cutoff, so each outcome is shown as PENDING.", size=9)
    pdf.signatures([(data["records_officer"], "Records officer"), (data["principal"], "Principal")])
    return pdf.to_bytes(), {"pages": len(pdf.pages)}


def queue(canon, artifacts):
    pupils = canon.by_id("pupils")
    candidates = canon.by_id("board_candidates")
    statements = canon.all("board_statements")
    by_id = {s["id"]: s for s in statements}
    paths = {}
    for s in sorted(statements, key=lambda s: (s["session"], s["class"], s["attempt"], candidates[s["candidate_id"]]["board_roll_no"], s["version"])):
        candidate = candidates[s["candidate_id"]]
        pupil = pupils[s["pupil_id"]]
        path = f"sources/complete/board/{s['session']}/{s['class']}/{s['attempt']}/{candidate['board_roll_no']}-v{s['version']}.pdf"
        paths[s["id"]] = path
        who = name_on(pupil, s["issued_on"])
        data = {"statement": s, "candidate": candidate, "pupil": pupil, "name": who["full_name"], "date_of_birth": who["date_of_birth"],
                "original_issued_on": by_id[s["supersedes_id"]]["issued_on"] if s["supersedes_id"] else None}
        artifacts.add("nextgen.documents.board_docs:render_statement", path, data,
                      {"family": "board_statements", "title": f"Simulated result statement {candidate['board_roll_no']} ({s['attempt']}, v{s['version']})",
                       "issue_date": s["issued_on"], "recorded_at": s["recorded_at"], "version": s["version"],
                       "supersedes_path": paths.get(s["supersedes_id"]), "session": s["session"], "class": s["class"], "domain": "assessment_reporting",
                       "label": "SIMULATED RESULT - Fictional demo data: NextGen Public School"},
                      ids("board_statements", [s]) + ids("board_candidates", [candidate]))
    # XII completion registers
    enrolments = canon.by_id("enrolments")
    authority = canon.all("authority_assignments")

    def holder(role, session):
        for a in authority:
            if a["role"] == role and a["session"] == session:
                return canon.staff_name(a["person_id"])
        return ""
    by_session = defaultdict(list)
    for c in canon.all("xii_completions"):
        by_session[c["session"]].append(c)
    for session in sorted(by_session):
        completions = sorted(by_session[session], key=lambda c: (enrolments[c["enrolment_id"]]["section"], enrolments[c["enrolment_id"]]["roll_no"]))
        rows = []
        for n, c in enumerate(completions, start=1):
            pupil, e = pupils[c["pupil_id"]], enrolments[c["enrolment_id"]]
            statement = by_id.get(c["board_statement_id"])
            rows.append([n, pupil["admission_no"], name_on(pupil, c["recorded_at"][:10])["full_name"], f"XII-{e['section']}", short_date(c["school_course_completed_on"]),
                         c["board_outcome"], short_date(c["board_outcome_date"]),
                         candidates[statement["candidate_id"]]["board_roll_no"] + f" v{statement['version']}" if statement else ""])
        issue = max(c["recorded_at"][:10] for c in completions)
        artifacts.add("nextgen.documents.board_docs:render_completions", f"sources/complete/board/xii-completion-registers/{session}.pdf",
                      {"session": session, "issue_date": issue, "rows": rows, "records_officer": holder("records", session),
                       "principal": holder("principal", session)},
                      {"family": "xii_completion_registers", "title": f"Class XII completion register {session}", "issue_date": issue,
                       "session": session, "class": "XII", "domain": "identity_admission"},
                      ids("xii_completions", completions))
    # Board submissions and examiner assignments, per session and Class
    entries = canon.by_id("board_entries")
    submissions = defaultdict(list)
    for s in canon.all("board_submissions"):
        candidate = candidates[s["candidate_id"]]
        submissions[(candidate["session"], candidate["class"])].append(s)
    examiners = defaultdict(list)
    for x in canon.all("board_examiners"):
        examiners[(x["session"], x["class"])].append(x)
    courses = {c["key"]: c for c in canon.all("courses")}
    for key in sorted(set(submissions) | set(examiners)):
        session, class_name = key
        sub_rows = []
        subs = sorted(submissions.get(key, []), key=lambda s: (candidates[s["candidate_id"]]["board_roll_no"], s["course"]))
        for s in subs:
            candidate = candidates[s["candidate_id"]]
            pupil = pupils[candidate["pupil_id"]]
            parts = "; ".join(f"{k.replace('_', ' ')} {v['rounded'] if isinstance(v, dict) else v}" for k, v in (s.get("components") or {}).items())
            sub_rows.append([candidate["board_roll_no"], pupil["admission_no"], name_on(pupil, s["submitted_on"])["full_name"], entries[s["entry_id"]]["subject_code"],
                             entries[s["entry_id"]]["title"], s["kind"].replace("_", " "), s["total"], s["max"], parts, s["submitted_on"],
                             canon.staff_name(s.get("internal_examiner_person_id")), examiner_text(s.get("external_examiner"))])
        exam_rows = []
        exams = sorted(examiners.get(key, []), key=lambda x: (x["course"], x["practical_date"] or "", x["role"]))
        for x in exams:
            exam_rows.append([courses[x["course"]]["title"], x["role"], canon.staff_name(x["person_id"]) if x.get("person_id") else (x.get("external_name") or ""),
                              x["appointed_by"], x.get("practical_date") or "", x["candidates"]])
        title = f"Board submissions register, Class {class_name}, session {session}"
        sheets = [{"name": "Submissions", "title": title + " (confidential until the result)", "header": ["Simulated roll no", "Admission no",
                   "Pupil name", "Code", "Subject", "Kind", "Total", "Out of", "Parts", "Submitted on", "Internal examiner", "External examiner"],
                   "rows": sub_rows, "freeze_cols": 3, "note": "Simulated Board process: fictional candidates, no real submission",
                   "widths": [16, 12, 24, 7, 30, 18, 7, 7, 50, 12, 22, 22]},
                  {"name": "Examiners", "title": f"Practical examiners, Class {class_name}, session {session}", "header": ["Subject", "Role",
                   "Examiner", "Appointed by", "Practical date", "Candidates"], "rows": exam_rows, "widths": [34, 10, 28, 30, 12, 10]}]
        issue = max([s["submitted_on"] for s in subs] + [x["practical_date"] for x in exams if x.get("practical_date")])
        artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/board/submissions/{session}-{class_name}.xlsx",
                      {"issue_date": issue, "title": title, "sheets": sheets},
                      {"family": "board_submission_registers", "title": title, "issue_date": issue, "session": session, "class": class_name,
                       "domain": "assessment_reporting"}, ids("board_submissions", subs) + ids("board_examiners", exams))
