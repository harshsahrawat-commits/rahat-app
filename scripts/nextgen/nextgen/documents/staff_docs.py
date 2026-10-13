"""Staff appointment letters and school-authority change orders.

Contract, "Staff appointment/change records": every one of the 286 opening post
appointments and the 40 later replacements has a linked letter, and every
material authority-assignment change in scope has a numbered order of the
Principal. The visiting medical service is an external service and gets no
appointment letter. Letters dated before the recorded history (opening staff
joined in earlier years) are signed for the Society without naming a Manager,
because the Manager's recorded term starts on 1 April 2021.
"""

import datetime as dt

from .artifacts import ids
from .layout import DocPDF, long_date

DEPARTMENT = {"early_primary": "Early years and primary", "languages": "Languages", "science": "Science", "mathematics": "Mathematics"}


def words(key):
    text = str(key or "").replace("_", " ")
    return text[:1].upper() + text[1:]


def render_letter(data):
    a, person, post = data["appointment"], data["person"], data["post"]
    issue = data["issue_date"]
    pdf = DocPDF(issue, title=f"Appointment letter {a['letter_no']}")
    pdf.letterhead("Letter of appointment", ref=a["letter_no"], date=issue)
    pdf.para(f"To\n{person['full_name']}\nEmployee no. {person['employee_no']}")
    pdf.ln(1)
    pdf.para(f"Subject: Appointment as {post['title']}", bold=True)
    opening = (f"The NextGen Education Society is pleased to appoint you as {post['title']} at NextGen Public School with effect from "
               f"{long_date(a['starts_on'])}.")
    if data.get("replaces"):
        opening += f" You take up the post held until then by {data['replaces']}."
    pdf.para(opening)
    details = [("Post", post["title"]), ("Category", words(post["category"]))]
    if post.get("department"):
        details.append(("Department", DEPARTMENT.get(post["department"], words(post["department"]))))
    details += [("Qualifications on record", post.get("degree") or ""), ("Joining date", long_date(a["starts_on"])),
                ("Employee no.", person["employee_no"])]
    pdf.fields(details, columns=1, label_share=0.3)
    duties = data.get("duties")
    if duties:
        pdf.para("Your teaching and other duties are allotted each session by the Principal and recorded in the school's staff register.")
    pdf.para("Your service is governed by the Society's service rules and the school's code of conduct. Please sign and return the office "
             "copy of this letter to confirm that you accept the appointment.")
    pdf.para("This letter is part of a fictional demo dataset. It is not a real offer of employment.", size=8, color=(90, 90, 90))
    pdf.signatures([(data["signatory"], data["signatory_role"]), (person["full_name"], "Accepted by the appointee")])
    return pdf.to_bytes(), {"pages": len(pdf.pages)}


ROLE = {"class_teacher": "Class teacher", "head_of_department": "Head of department", "stage_coordinator": "Stage coordinator",
        "house_master": "House master", "council_adviser": "Council adviser", "subject_teacher": "Subject teacher"}


def render_order(data):
    c = data["change"]
    issue = c["recorded_at"][:10]
    pdf = DocPDF(issue, title=f"Office order {c['order_no']}")
    pdf.letterhead("Office order", subtitle=f"Session {c['session']}", ref=c["order_no"], date=issue)
    role = ROLE.get(c["role"], words(c["role"]))
    pdf.para(f"With effect from {long_date(c['effective_date'])}, {data['to_name']} is assigned as {role} for {c['scope']}, "
             f"in place of {data['from_name']}.")
    # "Class teacher" keeps its capital (the package's Indian school terms); other roles read in lower case mid-sentence
    pdf.para(f"{data['from_name']} hands over the {role if role.startswith('Class') else role.lower()}'s registers and records for {c['scope']} on the working day before that date. "
             "The school's staff register is updated from the same date. Responsibilities not named in this order are unchanged.")
    pdf.fields([("Responsibility", role), ("Scope", c["scope"]), ("From", data["from_name"]), ("To", data["to_name"]),
                ("Effective date", long_date(c["effective_date"])), ("Ordered by", words(c["ordered_by_role"]))], columns=1, label_share=0.3)
    pdf.para("Copy to: the persons named, the stage coordinator, the office (staff register).", size=8.5)
    pdf.signatures([(data["principal"], "Principal")])
    return pdf.to_bytes(), {"pages": len(pdf.pages)}


def queue(canon, artifacts):
    staff = canon.by_id("staff_members")
    posts = canon.by_id("posts")
    manager = next((m for m in canon.all("governance_members") if m["role"] == "manager"), None)
    authority = canon.all("authority_assignments")

    def principal_on(day):
        for a in authority:
            if a["role"] == "principal" and a["valid_from"] <= day <= a["valid_to"]:
                return canon.staff_name(a["person_id"])
        return ""
    appointments = sorted(canon.all("appointments"), key=lambda a: a["letter_no"])
    for a in appointments:
        start = dt.date.fromisoformat(a["starts_on"])
        issue = (start - dt.timedelta(days=14)).isoformat()
        if manager and issue >= manager["starts_on"]:
            signatory, role = manager["full_name"], "Manager, NextGen Education Society"
        else:
            signatory, role = "For NextGen Education Society", "Manager"
        data = {"appointment": a, "person": staff[a["person_id"]], "post": posts[a["post_id"]], "issue_date": issue,
                "signatory": signatory, "signatory_role": role, "duties": posts[a["post_id"]]["category"] == "teacher",
                "replaces": staff[a["replaces_person_id"]]["full_name"] if a["replaces_person_id"] else None}
        safe = a["letter_no"].replace("/", "-")
        artifacts.add("nextgen.documents.staff_docs:render_letter", f"sources/complete/staff/appointment-letters/{safe}.pdf", data,
                      {"family": "appointment_letters", "title": f"Appointment letter {a['letter_no']}", "issue_date": issue,
                       "session": None, "domain": "staff_timetable"},
                      ids("appointments", [a]) + ids("staff_members", [a["person_id"]], role="about"))
    for c in sorted(canon.all("authority_changes"), key=lambda c: c["order_no"]):
        data = {"change": c, "from_name": canon.staff_name(c["from_person_id"]), "to_name": canon.staff_name(c["to_person_id"]),
                "principal": principal_on(c["recorded_at"][:10])}
        safe = c["order_no"].replace("/", "-")
        artifacts.add("nextgen.documents.staff_docs:render_order", f"sources/complete/staff/authority-orders/{safe}.pdf", data,
                      {"family": "authority_orders", "title": f"Office order {c['order_no']}", "issue_date": c["recorded_at"][:10],
                       "recorded_at": c["recorded_at"], "session": c["session"], "domain": "staff_timetable"},
                      ids("authority_changes", [c]) + ids("authority_assignments", [c["previous_assignment_id"], c["new_assignment_id"]]))
