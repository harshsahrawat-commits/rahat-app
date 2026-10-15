"""The 31,500 formal school reports and their 34 corrected versions, one PDF each.

Four Holistic Progress Card shapes (assessment specification, "Reporting"):
Foundational (Balvatika to II: learning areas, narrative, child and parent
voice, no marks), Preparatory (III-V), Middle (VI-VIII) and Secondary (IX-XII:
theory, internal, practical, project and R3 parts, pre-boards labelled as
school practice, the Board result shown as awaited). Each card prints exactly
the canonical report record, an as-of snapshot: nothing recorded after the
issue date appears. A Class II, V, VIII, X or XII annual card carries its
stage-end summary as an appendix page. A corrected card says which version it
replaces and why; the original stays as issued, in its own file.
"""

from .artifacts import ids
from .layout import DocPDF, long_date, short_date

CARD_TITLE = {
    "foundational": "Holistic Progress Card: Foundational stage",
    "preparatory": "Holistic Progress Card: Preparatory stage",
    "middle": "Holistic Progress Card: Middle stage",
    "secondary": "Holistic Progress Card: Secondary stage",
}
PERIOD = {"mid_year": "Mid-year report", "annual": "Annual report"}
PURPOSE = {
    "periodic_test": "Periodic test {n}",
    "periodic_test_retest": "Periodic test {n} re-test",
    "mid_year": "Mid-year examination",
    "annual": "Annual examination",
    "pre_board": "Pre-board {n} (school practice, not a Board result)",
    "mid_year_theory": "Mid-year examination: theory",
    "mid_year_practical": "Mid-year examination: practical",
    "annual_theory": "Annual examination: theory",
    "annual_practical": "Annual examination: practical",
    "internal_checkpoint": "Internal assessment: mid-year checkpoint",
    "internal_full_year": "Internal assessment: full year",
    "written_check": "Written check",
    "project": "Project",
}
STATE = {"absent_approved": "Absent (approved)", "absent_unexcused": "Absent", "exempt": "Exempt"}
RESULT_STATUS = {
    "recorded": "Recorded", "pass": "Pass", "pass_with_grace": "Pass with grace", "qualified": "Qualified",
    "not_yet_qualified": "Not yet qualified", "fail": "April paper due", "pending": "Pending",
}
OUTCOME = {
    "promoted": "Promoted to Class {next}",
    "board_result_pending": "Board result awaited",
    "re_examination_due": "Re-examination due in April",
    "compartment_due": "Compartment examination due in April",
    "result_pending": "Result pending",
}
STAGE_NAME = {"foundational": "Foundational", "preparatory": "Preparatory", "middle": "Middle", "secondary": "Secondary",
              "senior_secondary": "Senior secondary"}


def words(key):
    text = key.replace(":", ": ").replace("_", " ")
    return text[:1].upper() + text[1:]


def purpose_label(item):
    template = PURPOSE.get(item["purpose"])
    if template:
        return template.format(n=item.get("number") or "")
    return words(item["purpose"])


def marks(item):
    if item["state"] != "present":
        return STATE.get(item["state"], words(item["state"]))
    return f"{item['raw']} / {item['raw_max']}"


# Contributions print in the order the year runs: mid-year, annual, then internal and practical parts.
CONTRIBUTION_ORDER = ("theory_mid_year", "mid_year", "theory_annual", "annual", "theory", "written", "theory_viva", "internal",
                      "internal_or_practical", "practical", "practical_skills", "project_sports_file", "project")
CONTRIBUTION_NAME = {"mid_year": "Mid-year", "theory_mid_year": "Mid-year theory", "theory_annual": "Annual theory",
                     "internal_or_practical": "Internal or practical", "project_sports_file": "Project and sports file"}


def make_up(result):
    parts = []
    contributions = result.get("contributions", {})
    order = sorted(contributions, key=lambda k: (CONTRIBUTION_ORDER.index(k) if k in CONTRIBUTION_ORDER else len(CONTRIBUTION_ORDER), k))
    for key in order:
        value = contributions[key]
        name = CONTRIBUTION_NAME.get(key, words(key))
        if isinstance(value, dict):
            text = f"{name} {value.get('rounded')}/{value.get('max')}" if value.get("max") is not None else f"{name} {value.get('rounded')}"
            components = value.get("components")
            if components:
                text += " (" + ", ".join(f"{words(k).lower()} {v['rounded']}" for k, v in components.items()) + ")"
        else:
            text = f"{name} {value}"
        parts.append(text)
    if result.get("grace"):
        parts.append(f"grace {result['grace']}")
    return "; ".join(parts)


def correction_text(correction, report):
    """What changed, in a line a parent can read (a narrative correction names no other pupil)."""
    kind, old, new = correction["kind"], correction["original_value"], correction["corrected_value"]
    if kind == "name":
        return f"the pupil's name printed as '{old}' is corrected to '{new}'"
    if kind == "attendance":
        return f"days present corrected from {old} to {new}"
    if kind == "mark":
        _, course, purpose = correction["field"].split(".")
        title = next((s["title"] for s in report["subjects"] if s["course"] == course), course)
        return f"{title}, {words(purpose).lower()} examination mark corrected from {old} to {new}"
    if kind == "narrative":
        return "the Class teacher's summary is corrected"
    return f"{words(correction['field']).lower()} corrected from '{old}' to '{new}'"


def percent_text(value):
    """'92.0213' -> '92.0%' (half-up to one place, for display; the record keeps the exact value)."""
    from decimal import ROUND_HALF_UP, Decimal
    return f"{Decimal(value).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)}%"


def number_text(value):
    """'70.1667' -> '70.2' (half-up to one place, for display; the record keeps the exact value)."""
    from decimal import ROUND_HALF_UP, Decimal
    return str(Decimal(value).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def outcome_text(outcome, class_name):
    if not outcome:
        return None
    status = outcome.get("status")
    text = OUTCOME.get(status, words(status or "")).format(next=outcome.get("next_class") or "")
    if status == "board_result_pending" and class_name == "X":
        text += "; joins Class XI provisionally until the result"
    if outcome.get("rule"):
        text += f" ({outcome['rule']})"
    if outcome.get("note"):
        text += f". {outcome['note'][:1].upper()}{outcome['note'][1:]}"
    return text


def render(data):
    report = data["report"]
    pdf = DocPDF(report["issue_date"], title=f"{PERIOD[report['period']]} {report['report_no']}")
    subtitle = f"{PERIOD[report['period']]}, session {report['session']}"
    if report["version"] > 1:
        subtitle += f" (corrected version {report['version']})"
    pdf.letterhead(CARD_TITLE[report["card"]], subtitle=subtitle, ref=report["report_no"], date=report["issue_date"],
                   extra=f"Card structure: {report['card_adaptation']}.")
    correction = data.get("correction")
    if correction:
        pdf.note_box(f"Corrected version {report['version']}. It replaces the version issued on {long_date(data['original_issue_date'])}, "
                     f"which is kept on file. Correction {correction['number']} ({long_date(correction['corrected_on'])}): "
                     f"{correction_text(correction, report)}; {correction['reason']}.")
    period = report["reporting_period"]
    pdf.fields([
        ("Name", report["pupil_name"]), ("Admission no.", report["admission_no"]),
        ("Class and Section", f"{report['class']}-{report['section']}"), ("Roll no.", report["roll_no"]),
        ("Date of birth", short_date(report["date_of_birth"])), ("Session", report["session"]),
        ("Reporting period", f"{short_date(period['from'])} to {short_date(period['to'])}"), ("Class teacher", data["class_teacher"]),
    ])
    att = report["attendance"]
    pdf.heading("Attendance")
    pdf.table(["School days", "Present", "Absent (approved)", "Absent", "Exempt", "Attendance"],
              [[att["eligible_days"], att["present"], att["absent_approved"], att["absent_unexcused"], att["exempt"], f"{att['percent_rounded']}%"]],
              [1, 1, 1.2, 1, 1, 1], aligns=["C"] * 6)
    pdf.para(f"Counted as {att['rule']}; the exact figure is {att['percent']}%.", size=7.8, color=(90, 90, 90))

    if report["subjects"]:
        results = [s for s in report["subjects"] if s.get("result")]
        if results:
            pdf.heading("Subject results")
            graded = any(s["result"].get("grade") for s in results)
            rows = []
            for s in results:
                result = s["result"]
                if result.get("status") == "pending":
                    row = [s["title"], result.get("note", ""), "", "", RESULT_STATUS["pending"]]
                else:
                    status = RESULT_STATUS.get(result["status"], words(result["status"]))
                    row = [s["title"], make_up(result), f"{result['total']} / {result['total_max']}", result.get("grade") or "", status]
                rows.append(row if graded else row[:3] + row[4:])
            if graded:
                pdf.table(["Subject", "Make-up of the result", "Total", "Grade", "Result"], rows, [0.24, 0.46, 0.1, 0.07, 0.13],
                          aligns=["L", "L", "C", "C", "L"], size=7.8)
            else:
                pdf.table(["Subject", "Make-up of the result", "Total", "Result"], rows, [0.24, 0.53, 0.1, 0.13],
                          aligns=["L", "L", "C", "L"], size=7.8)
        pdf.heading("Assessment record")
        rows = []
        for s in report["subjects"]:
            first = True
            for item in s["items"]:
                rows.append([s["title"] if first else "", purpose_label(item), short_date(item["date"]), marks(item)])
                first = False
            if not s["items"]:
                rows.append([s["title"], "No assessment recorded in this period", "", ""])
        pdf.table(["Subject", "Assessment", "Date", "Marks"], rows, [0.3, 0.42, 0.13, 0.15], aligns=["L", "L", "C", "C"], size=7.8)

    if report["competencies"]:
        heading = "Learning areas" if report["card"] == "foundational" else "Other areas of learning"
        pdf.heading(heading)
        pdf.table(["Area", "Level or grade", "Scale"], [[c["title"], words(str(c["grade"])), c["scale"]] for c in report["competencies"]],
                  [0.46, 0.18, 0.36], size=8)

    summary = report["hpc_summary"]
    pdf.heading("Class teacher's summary")
    pdf.para(summary["text"])
    reflection = report.get("child_reflection")
    if reflection:
        pdf.heading("In the pupil's words" if report["card"] != "foundational" else "In the child's words")
        pdf.para(f"\"{reflection['text']}\"")
        pdf.para(f"Recorded as {reflection['form']}.", size=7.8, color=(90, 90, 90))
    parent = report.get("parent_input")
    pdf.heading("Parent's input")
    if parent and parent.get("status") == "received_at_ptm":
        pdf.para(f"\"{parent['comment']}\" (shared at parent-teacher meeting {parent['source_ptm_number']} on {long_date(parent['date'])})")
    else:
        pdf.para("No parent input was received for this period.")

    if report["period"] == "annual":
        pdf.heading("Result of the year")
        text = outcome_text(report.get("outcome"), report["class"])
        if text:
            pdf.para(text, bold=True)
        if report.get("board_result"):
            pdf.note_box(report["board_result"]["note"] + " It will be recorded when the Board issues it; this report is not changed.")
    pdf.signatures([(data["class_teacher"], "Class teacher"), (data["released_by"], "Principal (released this report)")])

    stage = data.get("stage_summary")
    if stage:
        pdf.add_page()
        pdf.heading(f"Stage-end summary: {STAGE_NAME.get(stage['stage'], words(stage['stage']))} stage, Class {stage['class']}", size=11.5)
        pdf.fields([("Name", report["pupil_name"]), ("Admission no.", report["admission_no"]),
                    ("Issued with", report["report_no"]), ("Issue date", long_date(stage["issue_date"]))])
        def mean(s):
            if s.get("mean_subject_total") is not None:
                return number_text(s["mean_subject_total"])
            return "Board subjects (no school total)" if s["class"] in ("X", "XII") else "No marks at this stage"
        rows = [[s["session"], s["class"], percent_text(s["attendance_percent"]) if s.get("attendance_percent") else "", mean(s)]
                for s in stage["sessions"]]
        pdf.table(["Session", "Class", "Attendance", "Mean subject total"], rows, [1, 1, 1, 1.4], aligns=["C"] * 4)
        if stage.get("earlier_years_outside_record"):
            pdf.para("Years of this stage before 2021-22 are outside this record.", size=7.8, color=(90, 90, 90))
        pdf.para(stage["summary"])
        if stage.get("board_result"):
            pdf.para("Board result: awaited on the issue date; it is recorded separately when the Board issues it.")
        pdf.signatures([(data["class_teacher"], "Class teacher"), (data["released_by"], "Principal")])
    return pdf.to_bytes(), {"pages": len(pdf.pages)}


def queue(canon, artifacts):
    corrections = canon.by_id("report_corrections")
    summaries = canon.by_id("stage_summaries")
    reports = canon.all("reports")
    issue_of = {r["id"]: r["issue_date"] for r in reports}
    path_of = {r["id"]: r["artifact_path"] for r in reports}
    for report in reports:
        data = {"report": report, "class_teacher": canon.staff_name(report["class_teacher_person_id"]),
                "released_by": canon.staff_name(report["released_by_person_id"])}
        links = ids("reports", [report["id"]]) + ids("enrolments", [report["enrolment_id"]], role="about")
        if report["correction_id"]:
            data["correction"] = corrections[report["correction_id"]]
            data["original_issue_date"] = issue_of[report["supersedes_id"]]
            links += ids("report_corrections", [report["correction_id"]])
        if report["stage_end_summary_id"]:
            data["stage_summary"] = summaries[report["stage_end_summary_id"]]
            links += ids("stage_summaries", [report["stage_end_summary_id"]])
        artifacts.add("nextgen.documents.report_cards:render", report["artifact_path"], data, {
            "family": "report_cards", "title": f"{PERIOD[report['period']]} {report['report_no']}" + (f" (version {report['version']})" if report["version"] > 1 else ""),
            "issue_date": report["issue_date"], "recorded_at": report["recorded_at"], "version": report["version"],
            "supersedes_path": path_of[report["supersedes_id"]] if report["supersedes_id"] else None,
            "session": report["session"], "class": report["class"], "section": report["section"], "domain": "assessment_reporting",
        }, links)
