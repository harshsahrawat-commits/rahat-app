"""The 240 representative source fixtures: 8 formats x 30 files, English only, 30 per area.

Contract, "Representative source fixtures": digital PDF, DOCX, XLSX, CSV, PNG
scan, JPEG photo, EML reply and TXT transcript, balanced across identity and
admission, family links, staff and timetable, assessment and reporting,
attendance, fees, transport and policies/interviews (each area gets 4 files
in six formats and 3 in two, 30 in all). The files are ordinary school
paperwork printed from the canonical records, with the hard cases the
contract names: multi-purpose and multi-page documents, rotated and faint
scans, handwritten entries, formulas with stored values (one stale), leading
zeros, identical names and alias spellings, reply threads, interview
transcripts, a superseded policy beside its replacement, mistaken
interviewees and the same fact repeated in two formats. Hindi variants were
dropped by the owner's English-only decision (12 October 2026).

Each builder returns the file's bytes, its features and the canonical facts it
shows; the facts, the matched pairs' resolutions and the expected reading go
to expected/representative/, apart from the inventory an importer would see.
"""

import datetime as dt
from collections import Counter, defaultdict

from openpyxl import Workbook
from openpyxl.styles import Font

from ..documents.layout import long_date, short_date
from ..render import eml
from ..render import xlsx as xlsx_render
from ..render.pdf import LABEL
from ..timetable import BAL_PERIODS, MAIN_PERIODS
from ..writers import csv_bytes
from .common import Ctx, Doc, docx_of, pdf_of, photo_of, scan_of, session_of, transcript

FORMATS = ("pdf", "docx", "xlsx", "csv", "png", "jpeg", "eml", "txt")
AREAS = ("identity_admission", "family_links", "staff_timetable", "assessment_reporting", "attendance", "fees", "transport",
         "policies_interviews")
EXTENSION = {"pdf": "pdf", "docx": "docx", "xlsx": "xlsx", "csv": "csv", "png": "png", "jpeg": "jpg", "eml": "eml", "txt": "txt"}
CODE = {"present": "P", "absent_approved": "L", "absent_unexcused": "A", "exempt": "E"}
OFFICE = "NextGen Public School office <office@nextgen-school.example>"
METHOD = {"upi": "UPI", "bank": "Bank transfer", "bank_transfer": "Bank transfer", "cash": "Cash", "cheque": "Cheque"}


def allocation():
    """{(format, area): count}: in format i the areas 2i and 2i+1 (mod 8) get 3 files, the rest 4."""
    counts = {}
    for i, fmt in enumerate(FORMATS):
        light = {(2 * i) % 8, (2 * i + 1) % 8}
        for a, area in enumerate(AREAS):
            counts[(fmt, area)] = 3 if a in light else 4
    return counts


def clock(minutes):
    return f"{minutes // 60}:{minutes % 60:02d}"


def words(key):
    text = str(key or "").replace("_", " ")
    return text[:1].upper() + text[1:]


def fact(family, record, what=""):
    return {"family": family, "record_id": record if isinstance(record, str) else record["id"], "what": what}


def render(doc, fmt, key, **effects):
    """A Doc as the requested document format: (bytes, info)."""
    if fmt == "pdf":
        data, pages = pdf_of(doc)
        return data, {"pages": pages}
    if fmt == "docx":
        return docx_of(doc)
    if fmt == "png":
        return scan_of(doc, key, **effects)
    if fmt == "jpeg":
        return photo_of(doc, key, **effects)
    raise ValueError(fmt)


def workbook_bytes(sheets, date, title, cached=None):
    """sheets: [(name, header, rows)]; rows may hold '=formula' strings. Label row 1, title row 2, header row 4."""
    book = Workbook()
    book.remove(book.active)
    for name, header, rows in sheets:
        sheet = book.create_sheet(name)
        sheet.append([LABEL])
        sheet.append([title])
        sheet["A2"].font = Font(bold=True)
        sheet.append([])
        sheet.append(header)
        for cell in sheet[4]:
            cell.font = Font(bold=True)
        for row in rows:
            sheet.append(row)
    return xlsx_render.to_bytes(book, dt.date.fromisoformat(date), title=title, cached=cached), {"sheets": len(sheets)}


class Builders:
    def __init__(self, ctx):
        self.ctx = ctx
        c = ctx.canon
        self.admissions = c.all("admissions")
        self.corrections = c.all("identity_corrections")
        self.contact_changes = c.all("contact_changes")
        self.pickups = c.all("temporary_pickups")
        self.stop_changes = c.all("stop_changes")
        self._attendance = {}

    # -- shared lookups ------------------------------------------------------------------------------------
    def pick(self, key, items):
        return self.ctx.rng(key).choice(items)

    def holder(self, role, day):
        """The name of the person holding a school role on `day` (authority assignments)."""
        for a in self.ctx.canon.all("authority_assignments"):
            if a["role"] == role and a["valid_from"] <= day <= a["valid_to"]:
                return self.ctx.staff_name(a["person_id"])
        raise ValueError(f"nobody holds {role} on {day}")

    def attendance(self, session):
        """{(class, section): {pupil_id: {date: status}}} for one session, read once."""
        if session not in self._attendance:
            table = defaultdict(lambda: defaultdict(dict))
            for row in self.ctx.canon.stream("pupil_attendance", session):
                table[(row["class"], row["section"])][row["pupil_id"]][row["date"]] = row
            self._attendance = {session: table}
        return self._attendance[session]

    def section_pupils(self, session, class_name, section):
        rows = [e for e in self.ctx.enrolments if e["session"] == session and e["class"] == class_name and e["section"] == section]
        return sorted(rows, key=lambda e: e["roll_no"])

    # ===== identity and admission ==========================================================================
    def admission_doc(self, pupil, admission, filled):
        ctx = self.ctx
        day = admission["admitted_on"]
        who = ctx.name(pupil, day)
        family = ctx.families[pupil["family_id"]]
        address = family["address"]
        for old in sorted(family.get("address_history", []), key=lambda a: a["until"], reverse=True):
            if day < old["until"]:
                address = old
        fields = [("Admission no.", admission["admission_no"]), ("Class on entry", admission["class_on_entry"]),
                  ("Name of the child", who), ("Date of birth", short_date(pupil["date_of_birth"])), ("Gender", pupil["gender"].capitalize()),
                  ("Home language", pupil["home_language"]), ("Nationality", pupil["nationality"])]
        for link in sorted(ctx.links[pupil["id"]], key=lambda l: (not l["primary_contact"], l["guardian_id"]))[:2]:
            g = ctx.guardians[link["guardian_id"]]
            fields.append((f"{words(link['relationship'])}'s name", g["full_name"]))
            fields.append((f"{words(link['relationship'])}'s phone", g["contact_history"][0]["value"] if g.get("contact_history") and g["contact_history"][0]["field"] == "phone" and day < g["contact_history"][0]["until"] else g["phone"]))
        fields.append(("Address", f"{address['line']}, {address['locality']}, {address['city']} {address['pin']}"))
        siblings = [ctx.pupils[c]["admission_no"] for c in family["child_pupil_ids"] if c != pupil["id"]
                    and ctx.pupils[c]["admission_no"] < admission["admission_no"]]
        fields.append(("Brother or sister at this school", ", ".join(sorted(siblings)) or "None"))
        twin = ctx.pupils.get(pupil["twin_of_pupil_id"]) if pupil["twin_of_pupil_id"] else None
        if twin:
            fields.append(("Twin admitted with this child", f"{ctx.name(twin, day)} ({twin['admission_no']})"))
        return Doc(title="Admission form", subtitle=f"Entry to {admission['class_on_entry']}, session {admission['session_of_entry']}",
                   ref=admission["admission_no"], date=day, fields=fields, filled=filled,
                   intro=[] if filled else ["Completed admission form as entered in the admission register."],
                   sign=[("Parent or guardian", "Signature"), ("Admissions officer", "Received")])

    def identity_pupils(self, kind):
        ctx = self.ctx
        recent = [a for a in self.admissions if not a["opening_pupil"]]
        if kind == "twin":
            return [a for a in recent if ctx.pupils[a["pupil_id"]]["twin_of_pupil_id"]]
        if kind == "corrected":
            ids = {c["pupil_id"] for c in self.corrections if c["field"] != "date_of_birth"}
            return [a for a in self.admissions if a["pupil_id"] in ids and a["admitted_on"] >= "2021-04-01"] or \
                   [a for a in self.admissions if a["pupil_id"] in ids]
        if kind == "same_name":
            counts = Counter(ctx.pupils[a["pupil_id"]]["full_name"] for a in self.admissions)
            return [a for a in recent if counts[ctx.pupils[a["pupil_id"]]["full_name"]] > 1]
        return recent

    def identity(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:identity:{k}"
        if fmt in ("pdf", "png", "jpeg"):
            kind = {"pdf": ["plain", "twin", "corrected", "same_name"], "png": ["plain", "twin", "corrected", "same_name"],
                    "jpeg": ["plain", "same_name", "twin", "corrected"]}[fmt][k]
            admission = self.pick(key, self.identity_pupils(kind))
            pupil = ctx.pupils[admission["pupil_id"]]
            if fmt == "jpeg":
                # a photographed page of the admission register: the day's entries, written by hand
                day_rows = sorted((a for a in self.admissions if a["admitted_on"] == admission["admitted_on"]), key=lambda a: a["admission_no"])[:14]
                rows = [[a["admission_no"], ctx.name(ctx.pupils[a["pupil_id"]], a["admitted_on"]), short_date(ctx.pupils[a["pupil_id"]]["date_of_birth"]),
                         a["class_on_entry"]] for a in day_rows]
                doc = Doc(title="Admission register", subtitle=f"Entries of {long_date(admission['admitted_on'])}", date=admission["admitted_on"],
                          tables=[(None, ["Adm. no.", "Name", "Date of birth", "Class"], rows, [0.2, 0.42, 0.2, 0.18])], filled=True)
                data, info = render(doc, fmt, key, tilt=0.03 + 0.01 * k)
                return dict(slug="admission-register-page", title=f"Photo of the admission register, {short_date(admission['admitted_on'])}",
                            data=data, info=info, date=admission["admitted_on"], features=["handwritten", "leading_zero_ids"]
                            + (["identical_names"] if kind == "same_name" else []),
                            facts=[fact("admissions", a, "one register line per admission") for a in day_rows],
                            answer="Each line is one admission already in the canonical admissions; repeated names on other pages are different children told apart by admission number and date of birth.")
            filled = fmt != "pdf"
            doc = self.admission_doc(pupil, admission, filled)
            if fmt == "png" and k == 1:
                guardian, _ = ctx.primary_guardian(pupil["id"], admission["admitted_on"])
                doc.extra_page = ("Declaration and documents seen", [
                    ("Birth certificate", "Seen, copy kept"), ("Proof of address", "Seen"), ("Photographs", "2 attached"),
                    ("Immunisation record", "Seen"), ("Declared by", f"{guardian['full_name']}: the details above are true")])
            effects = {}
            if fmt == "png":
                effects = [{"angle": 1.6}, {"page_numbers": None}, {"faint": True}, {"angle": -0.8}][k]
            data, info = render(doc, fmt, key, **effects) if fmt != "pdf" else render(doc, fmt, key)
            features = (["handwritten"] if filled else []) + {"twin": ["twin"], "corrected": ["alias_spelling"], "same_name": ["identical_names"],
                                                             "plain": []}[kind]
            if fmt == "png":
                features += [["rotated"], [], ["faint"], ["rotated"]][k]
                if info.get("pages", 1) > 1:
                    features.append("multi_page")
            facts = [fact("admissions", admission), fact("pupils", pupil)]
            answer = f"Admission {admission['admission_no']} of {pupil['full_name']} on {admission['admitted_on']}."
            if kind == "corrected":
                correction = next(c for c in self.corrections if c["pupil_id"] == pupil["id"] and c["field"] != "date_of_birth")
                facts.append(fact("identity_corrections", correction))
                answer += (f" The form shows the spelling registered at the time ('{correction['original_value']}'); it was corrected to "
                           f"'{correction['corrected_value']}' on {correction['effective_date']}. Same child, not a second pupil.")
            if kind == "twin":
                facts.append(fact("pupils", pupil["twin_of_pupil_id"], "the twin"))
                answer += " The twins are two pupils with the same family and date of birth."
            if kind == "same_name":
                answer += " Another pupil has the same name; admission number and date of birth tell them apart."
            return dict(slug="admission-form", title=f"Admission form {admission['admission_no']}", data=data, info=info,
                        date=admission["admitted_on"], features=features, facts=facts, answer=answer)
        if fmt == "docx" or fmt == "eml":
            names = [c for c in self.corrections if c["field"] != "date_of_birth"]
            dobs = [c for c in self.corrections if c["field"] == "date_of_birth"]
            pool = (names if k % 2 == 0 else dobs) if fmt == "docx" else (names if k != 3 else dobs)
            correction = sorted(pool, key=lambda c: c["effective_date"])[(k * 3 + (1 if fmt == "eml" else 0)) % len(pool)] if not (fmt == "eml" and k == 0) \
                else sorted(names, key=lambda c: c["effective_date"])[0]
            if fmt == "docx" and k == 0:
                correction = sorted(names, key=lambda c: c["effective_date"])[0]
            pupil = ctx.pupils[correction["pupil_id"]]
            guardian, link = ctx.primary_guardian(pupil["id"], correction["effective_date"])
            asked = (dt.date.fromisoformat(correction["effective_date"]) - dt.timedelta(days=6)).isoformat()
            session = session_of(asked)
            what = "date of birth" if correction["field"] == "date_of_birth" else ("first name" if correction["field"] == "given_name" else "surname")
            old = short_date(correction["original_value"]) if correction["field"] == "date_of_birth" else correction["original_value"]
            new = short_date(correction["corrected_value"]) if correction["field"] == "date_of_birth" else correction["corrected_value"]
            facts = [fact("identity_corrections", correction), fact("pupils", pupil)]
            answer = (f"Correction of {pupil['admission_no']}'s {what} from '{old}' to '{new}', effective {correction['effective_date']}; "
                      "the same pupil keeps the same record.")
            if fmt == "docx":
                doc = Doc(title="Request to correct a school record", date=asked, to="To\nThe Principal\nNextGen Public School",
                          intro=[f"Subject: Correction of my child's {what}",
                                 f"My child {ctx.name(pupil, asked)} (admission no. {pupil['admission_no']}, Class {ctx.class_section(pupil['id'], session)}) "
                                 f"is recorded with the {what} '{old}'. The correct {what} is '{new}', as shown on the birth certificate, a copy of "
                                 "which I attach. Kindly correct the school records."],
                          sign=[(guardian["full_name"], f"{words(link['relationship'])}, {guardian['phone']}")])
                data, info = render(doc, fmt, key)
                return dict(slug="record-correction-request", title=f"Request to correct {what}, {pupil['admission_no']}", data=data,
                            info=info, date=asked, features=["alias_spelling"] if what != "date of birth" else [], facts=facts, answer=answer)
            body = (f"Dear Sir or Madam,\n\nMy child {ctx.name(pupil, asked)}, admission no. {pupil['admission_no']}, Class "
                    f"{ctx.class_section(pupil['id'], session)}, has the {what} written as '{old}' in the school records. The correct {what} is "
                    f"'{new}'. I have attached the birth certificate.\n\nRegards,\n{guardian['full_name']}")
            first = (f"guardian:{key}", guardian["email"], asked + "T21:14")
            reply = (f"Dear {guardian['full_name']},\n\nThank you. We have checked the birth certificate and corrected the {what} in our "
                     f"records from {long_date(correction['effective_date'])}. Earlier documents keep the old spelling; they refer to the same "
                     "child.\n\nRecords office\nNextGen Public School")
            data = eml.message(f"office:{key}".replace(":", "-"), OFFICE, f"{guardian['full_name']} <{guardian['email']}>",
                               f"Re: Correction of {what} - {pupil['admission_no']}", correction["recorded_at"][:16], reply,
                               in_reply_to=first[0].replace(":", "-"), quoted=(f"{guardian['full_name']} <{guardian['email']}>", first[2], body))
            return dict(slug="record-correction-thread", title=f"Email: correction of {what}, {pupil['admission_no']}", data=data,
                        info={"pages": None}, date=correction["effective_date"], features=["reply_thread"], facts=facts, answer=answer)
        if fmt == "xlsx":
            session = ("2022-23", "2023-24", "2024-25", "2025-26")[k]
            intake = sorted((a for a in self.admissions if a["session_of_entry"] == session), key=lambda a: a["admission_no"])
            counts = Counter(ctx.pupils[a["pupil_id"]]["full_name"] for a in self.admissions)
            rows = [[a["admission_no"], a["admitted_on"], ctx.name(ctx.pupils[a["pupil_id"]], a["admitted_on"]),
                     ctx.pupils[a["pupil_id"]]["date_of_birth"], ctx.pupils[a["pupil_id"]]["gender"].capitalize(),
                     ctx.primary_guardian(a["pupil_id"])[0]["full_name"], f"{int(a['admission_no'][-4:]):04d}"] for a in intake]
            data, info = workbook_bytes([("Register", ["Admission no", "Admitted on", "Name", "Date of birth", "Gender", "Parent or guardian",
                                                       "Serial (4 digits)"], rows)], intake[0]["admitted_on"], f"Admission register {session} intake")
            dup = [a for a in intake if counts[ctx.pupils[a["pupil_id"]]["full_name"]] > 1]
            return dict(slug="admission-register-extract", title=f"Admission register extract, {session} Balvatika-I intake", data=data, info=info,
                        date=intake[-1]["admitted_on"], features=["leading_zero_ids"] + (["identical_names"] if dup else []),
                        facts=[fact("admissions", a) for a in intake],
                        answer=f"{len(intake)} admissions to Balvatika-I for {session}; serial numbers keep their leading zeros; "
                               f"{len(dup)} names on this list are shared with another pupil of the school and are different children.")
        if fmt == "csv":
            session = ("2021-22", "2022-23", "2023-24", "2024-25")[k]
            with_alias = [p for p in ctx.pupils.values() if p["aliases"] and (p["id"], session) in ctx.enrolment_of]
            pupil = self.pick(key, sorted(with_alias, key=lambda p: p["admission_no"]))
            e = ctx.enrolment_of[(pupil["id"], session)]
            section = self.section_pupils(session, e["class"], e["section"])
            rows = []
            used = []
            for s in section:
                p = ctx.pupils[s["pupil_id"]]
                name = p["aliases"][0]["name"] if p["aliases"] else ctx.name(p, f"{session[:4]}-04-01")
                if p["aliases"]:
                    used.append(p)
                rows.append([p["admission_no"], name, p["date_of_birth"], f"{s['class']}-{s['section']}", s["roll_no"]])
            data = csv_bytes(["adm_no", "student_name", "dob", "class_section", "roll"], rows)
            return dict(slug="old-system-pupil-export", title=f"Pupil list exported from the old office software, {e['class']}-{e['section']} {session}",
                        data=data, info={"rows": len(rows)}, date=f"{session[:4]}-04-05", features=["alias_spelling", "leading_zero_ids"],
                        facts=[fact("enrolments", s) for s in section],
                        answer=f"The {len(used)} names spelt differently here are alias spellings of pupils already on the roll (same admission "
                               "numbers and dates of birth), not new pupils.")
        if fmt == "txt":
            officer = self.holder("admissions", f"{('2022', '2023', '2024', '2025')[k]}-05-06")
            session = ("2022-23", "2023-24", "2024-25", "2025-26")[k]
            intake = [a for a in self.admissions if a["session_of_entry"] == session]
            twins = sum(1 for a in intake if ctx.pupils[a["pupil_id"]]["twin_of_pupil_id"]) // 2
            lines = [("Interviewer", "How are admission numbers given?"),
                     (officer, f"A, then the two-digit year of admission, a dash and a four-digit serial, so A{session[2:4]}-0001 is the first child we admitted in {session[:4]}. The serial starts again every year."),
                     ("Interviewer", "Do children ever get a new number?"),
                     (officer, "No. The number stays with the child for as long as they are here, even when we correct a spelling."),
                     ("Interviewer", f"How many joined Balvatika-I for {session}?"),
                     (officer, f"{len(intake)}, in five Sections of 35." + (f" That included {twins} pair{'s' if twins != 1 else ''} of twins, and we keep twins in the same family file." if twins else "")),
                     ("Interviewer", "Anyone joining higher Classes?"),
                     (officer, "Not in these years. Children join at Balvatika-I and move up a Class each April.")]
            data, info = transcript(key, "interview", f"Interviewer; {officer} (Admissions officer)", f"{session[:4]}-05-06 11:20", lines)
            return dict(slug="admissions-interview", title=f"Interview with the admissions officer, {session}", data=data, info=info,
                        date=f"{session[:4]}-05-06", features=["interview_transcript"], facts=[fact("admissions", a) for a in intake[:1]],
                        answer=f"Statements agree with the canonical admissions: {len(intake)} Balvatika-I admissions in {session}, numbers A<yy>-<nnnn>.")
        raise ValueError((fmt, k))

    # ===== family links ===================================================================================
    def family(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:family:{k}"
        changes = sorted(self.contact_changes, key=lambda c: c["effective_date"])
        if fmt in ("pdf", "eml"):
            change = changes[(k * 17) % len(changes)]
            guardian = ctx.guardians[change["guardian_id"]]
            family = ctx.families[change["family_id"]]
            child = sorted((ctx.pupils[c] for c in family["child_pupil_ids"] if (c, session_of(change["effective_date"])) in ctx.enrolment_of),
                           key=lambda p: p["admission_no"])
            child = child[0] if child else ctx.pupils[family["child_pupil_ids"][0]]
            session = session_of(change["effective_date"])
            asked = (dt.date.fromisoformat(change["effective_date"]) - dt.timedelta(days=3)).isoformat()
            what = {"phone": "mobile number", "email": "email address", "address": "home address"}.get(change["field"], change["field"])
            facts = [fact("contact_changes", change), fact("guardians", guardian)]
            answer = f"{guardian['full_name']}'s {what} changes from '{change['old_value']}' to '{change['new_value']}' from {change['effective_date']}."
            if fmt == "pdf":
                doc = Doc(title="Change of contact details", ref=f"CC/{session}/{k + 1:03d}", date=asked, fields=[
                    ("Pupil", ctx.name(child, asked)), ("Admission no.", child["admission_no"]), ("Class", ctx.class_section(child["id"], session)),
                    ("Parent or guardian", guardian["full_name"]), ("Detail to change", words(what)), ("Old", change["old_value"]),
                    ("New", change["new_value"]), ("From", short_date(change["effective_date"]))],
                    outro=["I confirm the new details are correct. Please update the school's records and the transport and fee contacts."],
                    sign=[(guardian["full_name"], "Parent or guardian"), ("Records office", "Recorded")])
                data, info = render(doc, fmt, key)
                return dict(slug="contact-change-form", title=f"Change of contact details, {child['admission_no']}", data=data, info=info,
                            date=asked, features=[], facts=facts, answer=answer)
            body = (f"Dear Class teacher,\n\nPlease note my new {what} for {ctx.name(child, asked)} ({child['admission_no']}, "
                    f"{ctx.class_section(child['id'], session)}): {change['new_value']}. The old one, {change['old_value']}, will stop working "
                    f"from {long_date(change['effective_date'])}.\n\nThanks,\n{guardian['full_name']}")
            reply = ("Dear Parent,\n\nThank you. The records office has updated the contact details from the date you gave. You do not need to "
                     "fill in another form.\n\nClass teacher")
            data = eml.message(f"reply-{key}".replace(":", "-"), OFFICE, f"{guardian['full_name']} <{change['old_value'] if change['field'] == 'email' else guardian['email']}>",
                               f"Re: New {what}", change["recorded_at"][:16], reply, in_reply_to=f"ask-{key}".replace(":", "-"),
                               quoted=(guardian["full_name"], asked + "T19:40", body))
            return dict(slug="contact-change-thread", title=f"Email: new {what}, {child['admission_no']}", data=data, info={"pages": None},
                        date=change["effective_date"], features=["reply_thread"], facts=facts, answer=answer)
        if fmt == "docx":
            links = sorted((l for l in ctx.canon.all("guardian_links") if l["relationship"] not in ("father", "mother")),
                           key=lambda l: (l["relationship"], l["id"]))
            link = links[(k * 23) % len(links)]
            guardian, pupil = ctx.guardians[link["guardian_id"]], ctx.pupils[link["pupil_id"]]
            day = link["effective_from"] if link["effective_from"] >= "2021-04-01" else "2021-04-01"
            session = session_of(day)
            doc = Doc(title="Declaration by a guardian", date=day, to="To\nThe Principal\nNextGen Public School",
                      intro=[f"I, {guardian['full_name']}, am the {words(link['relationship']).lower()} of {ctx.name(pupil, day)} "
                             f"(admission no. {pupil['admission_no']}, Class {ctx.class_section(pupil['id'], session)}) and look after the child."],
                      fields=[("Lives with the child", "Yes" if link["lives_with_pupil"] else "No"),
                              ("Pays the school fees", "Yes" if link["fee_payer"] else "No"),
                              ("May collect the child", "Yes" if link["authorised_pickup"] else "No"),
                              ("First contact for the school", "Yes" if link["primary_contact"] else "No"),
                              ("Phone", guardian["phone"]), ("Email", guardian["email"])],
                      sign=[(guardian["full_name"], words(link["relationship"]))])
            data, info = render(doc, fmt, key)
            return dict(slug="guardian-declaration", title=f"Guardian declaration, {pupil['admission_no']}", data=data, info=info, date=day,
                        features=[], facts=[fact("guardian_links", link), fact("guardians", guardian), fact("pupils", pupil)],
                        answer=f"{guardian['full_name']} is linked to {pupil['admission_no']} as {link['relationship']}, with the permissions shown.")
        if fmt == "xlsx":
            session = ("2022-23", "2023-24", "2024-25", "2025-26")[k]
            awards = [a for a in ctx.canon.all("concession_awards") if a["session"] == session and a["kind"] == "sibling"]
            rows = []
            for a in sorted(awards, key=lambda a: ctx.pupils[a["pupil_id"]]["admission_no"])[:40]:
                pupil = ctx.pupils[a["pupil_id"]]
                rows.append([pupil["admission_no"], ctx.name(pupil, a["valid_from"]), ctx.class_section(pupil["id"], session), a["basis"].split(" of ")[1].split(" ")[0],
                             f"{a['percent']}%"])
            data, info = workbook_bytes([("Siblings", ["Admission no", "Pupil", "Class", "Older sibling (admission no)", "Concession"], rows)],
                                        f"{session[:4]}-03-25", f"Sibling concession list {session}")
            return dict(slug="sibling-concession-list", title=f"Sibling concession list, {session}", data=data, info=info, date=f"{session[:4]}-03-25",
                        features=["leading_zero_ids"], facts=[fact("concession_awards", a) for a in awards[:40]],
                        answer="Each row is one younger sibling's 10% tuition concession, linked to an older sibling in the same family.")
        if fmt == "csv":
            session = ("2021-22", "2022-23", "2023-24", "2024-25")[k]
            e = self.pick(key, [x for x in ctx.enrolments if x["session"] == session and x["class"] in ("III", "VI", "IX", "I")])
            rows, linked = [], []
            for s in self.section_pupils(session, e["class"], e["section"]):
                for l in sorted(ctx.links[s["pupil_id"]], key=lambda l: (not l["primary_contact"], l["guardian_id"])):
                    g = ctx.guardians[l["guardian_id"]]
                    rows.append([ctx.pupils[s["pupil_id"]]["admission_no"], s["roll_no"], g["full_name"], l["relationship"], g["phone"], g["email"],
                                 "Y" if l["primary_contact"] else "N"])
                    linked.append(l)
            data = csv_bytes(["admission_no", "roll_no", "guardian", "relationship", "phone", "email", "primary"], rows)
            return dict(slug="guardian-contacts-export", title=f"Guardian contacts, {e['class']}-{e['section']} {session}", data=data,
                        info={"rows": len(rows)}, date=f"{session[:4]}-04-02", features=["leading_zero_ids"], facts=[fact("guardian_links", l) for l in linked],
                        answer="One row per guardian link; a child with two guardians has two rows, not two records.")
        if fmt in ("png", "jpeg"):
            pickups = sorted(self.pickups, key=lambda p: p["valid_from"])
            p = pickups[(k * 11 + (5 if fmt == "jpeg" else 0)) % len(pickups)]
            pupil = ctx.pupils[p["pupil_id"]]
            guardian = ctx.guardians[p["authorised_by_guardian_id"]]
            session = p["session"]
            if fmt == "png":
                doc = Doc(title="Authorisation to collect my child", date=p["valid_from"], filled=True, fields=[
                    ("Child's name", ctx.name(pupil, p["valid_from"])), ("Class", ctx.class_section(pupil["id"], session)),
                    ("Adult who will collect", p["adult_name"]), ("Relationship", p["relationship"]),
                    ("From", short_date(p["valid_from"])), ("To", short_date(p["valid_to"])), ("Parent's name", guardian["full_name"])],
                    sign=[(guardian["full_name"], "Parent or guardian")])
                data, info = render(doc, fmt, key, angle=[1.2, -1.5, 0.6][k % 3], faint=k == 2)
                features = ["handwritten", "rotated" if k != 2 else "faint"]
            else:
                doc = Doc(title="Note to the Class teacher", date=p["valid_from"], letterhead=False, filled=True,
                          intro=[f"Dear Ma'am, {p['adult_name']} ({p['relationship']}) will pick up {ctx.name(pupil, p['valid_from']).split()[0]} "
                                 f"from {short_date(p['valid_from'])} to {short_date(p['valid_to'])} as I am travelling. Please allow.",
                                 f"- {guardian['full_name']}"])
                data, info = render(doc, fmt, key, tilt=0.05)
                features = ["handwritten"]
            return dict(slug="pickup-authorisation" if fmt == "png" else "parent-note-pickup", title=f"Temporary pickup note, {pupil['admission_no']}",
                        data=data, info=info, date=p["valid_from"], features=features, facts=[fact("temporary_pickups", p), fact("pupils", pupil)],
                        answer=f"{p['adult_name']} may collect {pupil['admission_no']} from {p['valid_from']} to {p['valid_to']}; a dated, written "
                               "authorisation as the transport rule requires. The adult is not a guardian of the child.")
        if fmt == "txt":
            links = sorted((l for l in ctx.canon.all("guardian_links") if l["relationship"] in ("grandmother", "grandfather", "uncle", "aunt", "legal_guardian")),
                           key=lambda l: l["id"])
            link = links[(k * 7) % len(links)]
            pupil, guardian = ctx.pupils[link["pupil_id"]], ctx.guardians[link["guardian_id"]]
            day = max(link["effective_from"], "2022-07-15")
            session = session_of(day)
            e = ctx.enrolment_of.get((pupil["id"], session))
            teacher = ""
            if e:
                teacher = next((ctx.staff_name(r["person_id"]) for r in ctx.canon.all("responsibilities") if r["role"] == "class_teacher"
                                and r["session"] == session and r["scope"] == f"{e['class']}-{e['section']}"), "Class teacher")
            family = ctx.families[pupil["family_id"]]
            lines = [(teacher or "Class teacher", f"Note for the records about {ctx.name(pupil, day)}, {pupil['admission_no']}."),
                     (teacher or "Class teacher", f"The child lives with {guardian['full_name']}, the {words(link['relationship']).lower()}, who comes to the meetings and signs the diary."),
                     (teacher or "Class teacher", "Please do not change the parents' names on the record; the guardian is added beside them, not instead of them."),
                     (teacher or "Class teacher", f"{'The surnames in the family are different, so please match by admission number, not by surname.' if family['different_surnames'] else 'Contact number is the one on the guardian form.'}")]
            data, info = transcript(key, "voice-note", teacher or "Class teacher", f"{day} 15:10", lines)
            return dict(slug="teacher-voice-note-family", title=f"Class teacher's voice note about a guardian, {pupil['admission_no']}", data=data,
                        info=info, date=day, features=["voice_note_transcript"], facts=[fact("guardian_links", link)],
                        answer=f"{guardian['full_name']} is an additional guardian ({link['relationship']}) of {pupil['admission_no']}; parents stay on the record.")
        raise ValueError((fmt, k))

    # ===== staff and timetable ==============================================================================
    def teacher_week(self, person_id, session):
        slots = [s for s in self.ctx.canon.all("timetable_slots") if s["teacher_person_id"] == person_id and s["session"] == session]
        return slots

    def staff_area(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:staff:{k}"
        session = ("2021-22", "2022-23", "2023-24", "2024-25", "2025-26")[k % 5]
        if fmt in ("pdf", "xlsx"):
            slots_all = [s for s in ctx.canon.all("timetable_slots") if s["session"] == session and s["grid"] == "periods"]
            courses = {c["key"]: c["title"] for c in ctx.canon.all("courses")}
            if fmt == "pdf":
                teachers = sorted({s["teacher_person_id"] for s in slots_all})
                person = self.pick(key, teachers)
                slots = [s for s in slots_all if s["teacher_person_id"] == person]
                label = f"Timetable of {ctx.staff_name(person)}"
                facts = [fact("timetable_slots", s) for s in slots]
            else:
                section = self.pick(key, sorted({(s["class"], s["sections"][0]) for s in slots_all if s["form"] == "section"}))
                slots = [s for s in slots_all if s["class"] == section[0] and section[1] in s["sections"]]
                label = f"Timetable of {section[0]}-{section[1]}"
                facts = [fact("timetable_slots", s) for s in slots]
            days = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
            grid = {(d, p): "" for d in days for p in range(1, 9)}
            for s in slots:
                for p in range(s["start_period"], s["start_period"] + s["periods"]):
                    cell = f"{s['course']} {s['class']}-{''.join(s['sections'])}" if fmt == "pdf" else f"{s['course']} ({ctx.staff_name(s['teacher_person_id']).split()[0]})"
                    grid[(s["day"], p)] = (grid[(s["day"], p)] + " / " if grid[(s["day"], p)] else "") + cell
            header = ["Day"] + [f"{p} ({clock(MAIN_PERIODS[p][0])})" for p in range(1, 9)]
            rows = [[d] + [grid[(d, p)] for p in range(1, 9)] for d in days]
            date = f"{session[:4]}-04-01"
            if fmt == "pdf":
                doc = Doc(title=label, subtitle=f"Session {session} (working Saturdays are the 1st, 3rd and 5th)", date=date,
                          tables=[(None, header, rows, [0.7] + [1] * 8)],
                          outro=["Course codes: " + "; ".join(f"{c} {courses[c]}" for c in sorted({s['course'] for s in slots}))])
                data, info = render(doc, fmt, key)
            else:
                data, info = workbook_bytes([("Timetable", header, rows)], date, f"{label}, {session}")
            return dict(slug="teacher-timetable" if fmt == "pdf" else "section-timetable", title=f"{label}, {session}", data=data, info=info,
                        date=date, features=["multi_purpose"] if fmt == "pdf" else [], facts=facts,
                        answer=f"{len(slots)} weekly timetable slots for session {session}, as in the canonical timetable.")
        leaves = sorted((l for l in ctx.canon.all("staff_leave") if l["session"] == session and len(l["working_days"]) >= 2),
                        key=lambda l: (l["starts_on"], l["id"]))
        leave = leaves[(k * 37 + {"docx": 1, "png": 2, "jpeg": 3, "eml": 4}.get(fmt, 0)) % len(leaves)]
        person = ctx.staff[leave["person_id"]]
        subs = [s for s in ctx.canon.all("substitutions") if s["leave_id"] == leave["id"]]
        applied = leave["applied_on"]
        sub_rows = [[short_date(s["date"]), s["start_period"], f"{s['class']}-{''.join(s['sections'])}", s["course"], ctx.staff_name(s["substitute_person_id"])]
                    for s in sorted(subs, key=lambda s: (s["date"], s["start_period"]))][:14]
        facts = [fact("staff_leave", leave)] + [fact("substitutions", s) for s in subs[:14]]
        answer = (f"{person['full_name']} ({person['employee_no']}) on {leave['leave_type']} leave {leave['starts_on']} to {leave['ends_on']}, "
                  f"{len(leave['working_days'])} working days; {len(subs)} lessons covered by substitutes.")
        if fmt in ("docx", "png"):
            doc = Doc(title="Leave application", date=applied, filled=fmt == "png", to=None if fmt == "png" else "To\nThe Principal",
                      fields=[("Name", person["full_name"]), ("Employee no.", person["employee_no"]), ("Kind of leave", words(leave["leave_type"])),
                              ("From", short_date(leave["starts_on"])), ("To", short_date(leave["ends_on"])),
                              ("Working days", len(leave["working_days"]))],
                      tables=[("Lessons to be covered", ["Date", "Period", "Class", "Subject", "Covered by"], sub_rows, [0.18, 0.1, 0.18, 0.2, 0.34])]
                      if sub_rows else [],
                      sign=[(person["full_name"], "Applicant"), ("Principal", "Approved")])
            data, info = render(doc, fmt, key, angle=-1.1) if fmt == "png" else render(doc, fmt, key)
            return dict(slug="leave-application", title=f"Leave application, {person['employee_no']}", data=data, info=info, date=applied,
                        features=["handwritten", "rotated"] if fmt == "png" else [], facts=facts, answer=answer)
        if fmt == "jpeg":
            day = leave["working_days"][0]
            daily = [s for s in ctx.canon.all("substitutions") if s["date"] == day]
            rows = [[s["start_period"], f"{s['class']}-{''.join(s['sections'])}", s["course"], ctx.staff_name(s["absent_person_id"]),
                     ctx.staff_name(s["substitute_person_id"])] for s in sorted(daily, key=lambda s: (s["start_period"], s["class"]))][:22]
            doc = Doc(title="Substitution arrangements", subtitle=long_date(day), date=day,
                      tables=[(None, ["Period", "Class", "Subject", "Absent", "Substitute"], rows, [0.1, 0.16, 0.18, 0.28, 0.28])])
            data, info = render(doc, fmt, key, tilt=0.045)
            return dict(slug="substitution-notice-photo", title=f"Photo of the substitution notice, {short_date(day)}", data=data, info=info, date=day,
                        features=[], facts=[fact("substitutions", s) for s in daily[:22]],
                        answer=f"Substitutions for {day} as recorded; each line is one covered lesson.")
        if fmt == "eml":
            coordinator = "Stage coordinator"
            body = (f"Dear Ma'am,\n\nI request {leave['leave_type']} leave from {long_date(leave['starts_on'])} to {long_date(leave['ends_on'])} "
                    f"({len(leave['working_days'])} working days). My lesson plans are in the department folder.\n\nRegards,\n{person['full_name']}")
            reply = (f"Dear {person['given_name']},\n\nApproved. Your lessons will be covered as follows:\n" +
                     "\n".join(f"- {r[0]}, period {r[1]}, {r[2]} {r[3]}: {r[4]}" for r in sub_rows[:8]) + f"\n\n{coordinator}")
            data = eml.message(f"leave-reply-{k}-{leave['id'][:8]}", f"{coordinator} <coordinator@nextgen-school.example>",
                               f"{person['full_name']} <staff.{person['employee_no'].lower()}@nextgen-school.example>", "Re: Leave application",
                               leave["recorded_at"][:16], reply, in_reply_to=f"leave-ask-{k}-{leave['id'][:8]}",
                               quoted=(person["full_name"], applied + "T07:05", body))
            return dict(slug="leave-email-thread", title=f"Email: leave of {person['employee_no']}", data=data, info={"pages": None}, date=applied,
                        features=["reply_thread"], facts=facts, answer=answer)
        if fmt == "csv":
            start, end = f"{session[:4]}-04-01", f"{int(session[:4]) + 1}-03-31"
            posts = ctx.canon.by_id("posts")
            active = [a for a in ctx.canon.all("appointments") if a["starts_on"] <= end and (a["ends_on"] is None or a["ends_on"] >= start)]
            rows = [[ctx.staff[a["person_id"]]["employee_no"], ctx.staff[a["person_id"]]["full_name"], posts[a["post_id"]]["title"],
                     posts[a["post_id"]]["department"] or "", a["starts_on"]] for a in sorted(active, key=lambda a: ctx.staff[a["person_id"]]["employee_no"])]
            data = csv_bytes(["emp_no", "name", "designation", "department", "date_of_joining"], rows)
            return dict(slug="staff-list-export", title=f"Staff list export, {session}", data=data, info={"rows": len(rows)}, date=start,
                        features=["leading_zero_ids"], facts=[fact("appointments", a) for a in active],
                        answer=f"{len(rows)} staff in post during {session}; employee numbers keep their leading zeros.")
        if fmt == "txt":
            name = ctx.staff_name(next(a["person_id"] for a in ctx.canon.all("authority_assignments") if a["role"] == "stage_coordinator" and a["session"] == session))
            total = sum(1 for s in ctx.canon.all("substitutions") if s["session"] == session)
            lines = [("Interviewer", "How is the timetable built?"),
                     (name, "Every Section has its own grid of eight periods, 7:45 to 1:35, with a break after the fourth. Labs and doubles go in first, then the option groups, then the rest."),
                     ("Interviewer", "What is the most a teacher teaches?"),
                     (name, "Twenty-eight periods a week, eighteen for coordinators like me and twenty-two for heads of department. Saturdays count in the same week."),
                     ("Interviewer", "And when someone is on leave?"),
                     (name, f"The coordinator arranges a qualified free teacher for every lesson, never two subjects at once. Last session that was {total:,} lessons in all."),
                     ("Interviewer", "Do working Saturdays have the same timetable?"),
                     (name, "No, Saturdays have their own grid: projects, skills, arts, PE, clubs in the last period, and support.")]
            data, info = transcript(key, "interview", f"Interviewer; {name} (Stage coordinator)", f"{session[:4]}-11-04 13:50", lines)
            return dict(slug="coordinator-interview", title=f"Interview with a stage coordinator, {session}", data=data, info=info,
                        date=f"{session[:4]}-11-04", features=["interview_transcript"], facts=[],
                        answer=f"Agrees with the canonical timetable rules; {total:,} substitutions were recorded in {session}.")
        raise ValueError((fmt, k))

    # ===== assessment and reporting ============================================================================
    def marks_event(self, k):
        """A middle-stage Section's English group in session k and its events."""
        ctx = self.ctx
        session = ("2022-23", "2023-24", "2024-25", "2025-26")[k]
        events = [e for e in ctx.canon.all("assessment_events") if e["session"] == session and e["class"] == ("VI", "VII", "VIII", "VI")[k]
                  and e["course"] == "ENG-MID" and e["purpose"] in ("periodic_test", "mid_year", "annual")]
        group_id = sorted({e["group_id"] for e in events})[k % 2]
        return session, sorted((e for e in events if e["group_id"] == group_id), key=lambda e: e["date"])

    def assessment(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:assessment:{k}"
        if fmt in ("xlsx", "csv"):
            session, events = self.marks_event(k)
            outcomes = defaultdict(dict)
            for o in ctx.canon.stream("assessment_outcomes", session):
                if o["event_id"] in {e["id"] for e in events}:
                    outcomes[o["pupil_id"]][o["event_id"]] = o if o["version"] >= outcomes[o["pupil_id"]].get(o["event_id"], {"version": 0})["version"] else outcomes[o["pupil_id"]][o["event_id"]]
            pupils = sorted(outcomes, key=lambda p: ctx.enrolment_of[(p, session)]["roll_no"])
            if fmt == "csv":
                event = events[1]
                rows = [[ctx.pupils[p]["admission_no"], ctx.enrolment_of[(p, session)]["roll_no"], ctx.name(ctx.pupils[p], event["date"]),
                         outcomes[p][event["id"]]["raw"] if outcomes[p][event["id"]]["state"] == "present" else "AB",
                         event["raw_max"]] for p in pupils]
                data = csv_bytes(["adm_no", "roll", "name", "marks", "max"], rows)
                return dict(slug="marks-export", title=f"Marks export: {event['course']} {event['class']} {event['purpose'].replace('_', ' ')}, {session}",
                            data=data, info={"rows": len(rows)}, date=event["date"], features=["leading_zero_ids", "repeated_content"],
                            facts=[fact("assessment_events", event)] + [fact("assessment_outcomes", outcomes[p][event["id"]]) for p in pupils],
                            answer="The same marks as the teacher's workbook for this event: one outcome per pupil, not a second test; 'AB' is an absence, not zero.")
            # a teacher's workbook: raw marks, a formula total with its stored value; on workbook k=0 one stored total is stale
            header = ["Adm no", "Roll", "Name"] + [f"{e['purpose'].replace('_', ' ').title()}{' ' + str(e['number']) if e['number'] else ''} (/{e['raw_max']})" for e in events] + ["Total"]
            rows, cached, stale = [], {}, None
            for index, p in enumerate(pupils):
                row_no = 5 + index
                cells = []
                for e in events:
                    o = outcomes[p].get(e["id"])
                    cells.append(int(o["raw"]) if o and o["state"] == "present" and o["raw"] is not None and o["raw"].isdigit() else ("AB" if o else ""))
                first, last = "D", chr(ord("D") + len(events) - 1)
                total_ref = f"{chr(ord(last) + 1)}{row_no}"
                value = sum(c for c in cells if isinstance(c, int))
                if k == 0 and index == 6:
                    stale = (total_ref, value, value - 2, p)
                    cached[total_ref] = value - 2
                else:
                    cached[total_ref] = value
                rows.append([ctx.pupils[p]["admission_no"], ctx.enrolment_of[(p, session)]["roll_no"], ctx.name(ctx.pupils[p], events[0]["date"])] + cells
                            + [f"=SUM({first}{row_no}:{last}{row_no})"])
            data, info = workbook_bytes([("Marks", header, rows)], events[-1]["date"], f"English marks {events[0]['class']}, {session}",
                                        cached={1: cached})
            features = ["formula_with_cached_value", "leading_zero_ids", "repeated_content"] + (["stale_cached_total"] if stale else [])
            answer = "Raw marks match the canonical outcomes; the Total column is a working sum, not a school result."
            if stale:
                answer += (f" Cell {stale[0]} stores {stale[2]} but its formula gives {stale[1]}: the stored value is stale (saved before a mark was "
                           f"entered); the canonical marks give {stale[1]}.")
            return dict(slug="teacher-marks-workbook", title=f"Teacher's marks workbook, English {events[0]['class']}, {session}", data=data,
                        info=info, date=events[-1]["date"], features=features,
                        facts=[fact("assessment_events", e) for e in events], answer=answer)
        if fmt == "pdf":
            cases = sorted(ctx.canon.all("reexaminations"), key=lambda r: (r["session"], r["date"], r["id"]))
            case = cases[(k * 13) % len(cases)]
            pupil = ctx.pupils[case["pupil_id"]]
            guardian, link = ctx.primary_guardian(pupil["id"])
            course = next(c["title"] for c in ctx.canon.all("courses") if c["key"] == case["course"])
            issue = (dt.date.fromisoformat(case["date"]) - dt.timedelta(days=14)).isoformat()
            kind = {"re_examination": "re-examination", "compartment": "compartment examination",
                    "annual_paper_missed_medical": "annual paper missed through illness"}.get(case["kind"], words(case["kind"]).lower())
            doc = Doc(title=f"Notice: {kind} in {course}", ref=f"NGPS/EXAM/{case['session']}/{k + 1:02d}", date=issue,
                      to=f"To\n{guardian['full_name']}\nParent of {ctx.name(pupil, issue)}, {pupil['admission_no']}, Class {case['class']}",
                      intro=[f"The paper in {course} will be held on {long_date(case['date'])} at 8:30 am. Please make sure your child attends with "
                             "the admit slip. The result of the year will be issued after this paper; your child is not declared failed on the annual report."],
                      sign=[("Examinations in-charge", "NextGen Public School")])
            data, info = render(doc, fmt, key)
            return dict(slug="april-paper-notice", title=f"Notice of the April paper, {pupil['admission_no']}", data=data, info=info, date=issue,
                        features=[], facts=[fact("reexaminations", case), fact("pupils", pupil)],
                        answer=f"{pupil['admission_no']} sits the {kind} in {course} on {case['date']}; outcome: {case['outcome']}.")
        if fmt == "docx":
            reports = [r for r in ctx.canon.all("reports") if r["version"] == 1 and r["period"] == "mid_year" and r["class"] in ("IV", "VII", "V")]
            report = reports[(k * 997) % len(reports)]
            group = sorted((r for r in reports if r["session"] == report["session"] and r["class"] == report["class"] and r["section"] == report["section"]),
                           key=lambda r: r["roll_no"])[:6]
            rows = [[r["roll_no"], r["admission_no"], r["pupil_name"], r["hpc_summary"]["text"]] for r in group]
            doc = Doc(title="Draft remarks for the mid-year report", subtitle=f"Class {report['class']}-{report['section']}, session {report['session']}",
                      date=(dt.date.fromisoformat(report["issue_date"]) - dt.timedelta(days=5)).isoformat(),
                      tables=[(None, ["Roll", "Adm no", "Name", "Remark"], rows, [0.07, 0.13, 0.2, 0.6])],
                      outro=["Draft for the coordinator's check; the remarks on the issued reports are final."])
            data, info = render(doc, fmt, key)
            return dict(slug="remarks-draft", title=f"Draft mid-year remarks, {report['class']}-{report['section']} {report['session']}", data=data,
                        info=info, date=report["issue_date"], features=["leading_zero_ids"], facts=[fact("reports", r) for r in group],
                        answer="Draft wording identical to the issued reports' Class teacher summaries; the issued report is the record.")
        if fmt == "png":
            session, events = self.marks_event(k)
            event = events[0]
            rows, linked = [], []
            for o in ctx.canon.stream("assessment_outcomes", session):
                if o["event_id"] == event["id"] and o["version"] == 1:
                    rows.append([ctx.enrolment_of[(o["pupil_id"], session)]["roll_no"], ctx.name(ctx.pupils[o["pupil_id"]], event["date"]),
                                 o["raw"] if o["state"] == "present" else "AB"])
                    linked.append(o)
            rows.sort()
            doc = Doc(title=f"Marks register: {event['course']} Periodic test {event['number']}", subtitle=f"Class {event['class']}, out of {event['raw_max']}",
                      date=event["date"], tables=[(None, ["Roll", "Name", "Marks"], rows[:24], [0.15, 0.6, 0.25])], filled=True)
            data, info = render(doc, fmt, key, faint=True, angle=0.7 if k % 2 else 0.0, page_numbers=[1])
            return dict(slug="marks-register-scan", title=f"Scan of a marks register page, {event['class']} {session}", data=data, info=info,
                        date=event["date"], features=["handwritten", "faint"] + (["rotated"] if k % 2 else []),
                        facts=[fact("assessment_events", event)] + [fact("assessment_outcomes", o) for o in linked[:24]],
                        answer="First-entry marks as recorded; where a mark was later corrected the canonical outcome has a second version.")
        if fmt in ("jpeg", "eml"):
            fixes = sorted((c for c in ctx.canon.all("report_corrections") if c["kind"] == "mark"), key=lambda c: c["corrected_on"])
            fix = fixes[(k * 3 + (1 if fmt == "eml" else 0)) % len(fixes)]
            pupil = ctx.pupils[fix["pupil_id"]]
            _, course, _ = fix["field"].split(".")
            title = next(c["title"] for c in ctx.canon.all("courses") if c["key"] == course)
            facts = [fact("report_corrections", fix), fact("pupils", pupil)]
            answer = (f"{pupil['admission_no']}'s annual {title} mark was {fix['original_value']} and is {fix['corrected_value']} after re-totalling "
                      f"(correction {fix['number']}); the corrected report is version 2 and the original is kept.")
            if fmt == "jpeg":
                doc = Doc(title="Answer book: Annual examination", subtitle=f"{title}, Class {self.ctx.class_section(pupil['id'], fix['session'])}",
                          date=fix["requested_on"], filled=True, fields=[("Name", ctx.name(pupil, fix["requested_on"])), ("Admission no.", pupil["admission_no"]),
                          ("Total on the cover", fix["original_value"]), ("Re-totalled", f"{fix['corrected_value']} (page 7 not added)"),
                          ("Checked by", "Exam in-charge")])
                data, info = render(doc, fmt, key, tilt=0.035)
                return dict(slug="answer-book-cover-photo", title=f"Photo of an answer-book cover, {pupil['admission_no']}", data=data, info=info,
                            date=fix["requested_on"], features=["handwritten"], facts=facts, answer=answer)
            guardian, _ = ctx.primary_guardian(pupil["id"])
            body = (f"Dear Teacher,\n\n{ctx.name(pupil, fix['requested_on']).split()[0]} feels the {title} annual paper total of {fix['original_value']} "
                    "is less than the marks on the pages. Could it please be checked?\n\nRegards,\n" + guardian["full_name"])
            reply = (f"Dear Parent,\n\nThe answer book was re-totalled: one page had not been added. The correct mark is {fix['corrected_value']}. "
                     f"A corrected report (version 2) is issued on {long_date(fix['corrected_on'])}; the first one stays on file.\n\nSubject teacher")
            data = eml.message(f"marks-reply-{k}", "Subject teacher <teacher@nextgen-school.example>", f"{guardian['full_name']} <{guardian['email']}>",
                               f"Re: {title} annual paper total", fix["corrected_on"] + "T16:20", reply, in_reply_to=f"marks-ask-{k}",
                               quoted=(guardian["full_name"], fix["requested_on"] + "T20:05", body))
            return dict(slug="marks-query-thread", title=f"Email: re-totalling request, {pupil['admission_no']}", data=data, info={"pages": None},
                        date=fix["corrected_on"], features=["reply_thread"], facts=facts, answer=answer)
        if fmt == "txt":
            name = "Examinations in-charge"
            session = ("2022-23", "2023-24", "2024-25", "2025-26")[k]
            mistaken = k == 0
            lines = [("Interviewer", "How is a Class VI to VIII subject result made up?"),
                     (name, "Mid-year scaled to 20, annual scaled to 50 and internal 30, six parts of five. Each part is rounded half-up, then the total."),
                     ("Interviewer", "And the periodic tests?"),
                     (name, "In VI to VIII the two tests average into five marks. In IX and X it is the best two of three."),
                     ("Interviewer", "How much grace can a child get in Classes V and VIII?"),
                     (name, "Up to ten marks in a subject, and we give it before checking the paper minimum." if mistaken
                      else "At most five in a subject, and only after the paper minimum is met."),
                     ("Interviewer", "Do pre-board marks go on the report?"),
                     (name, "They are shown, labelled as school practice. They are never the Board result.")]
            data, info = transcript(key, "interview", f"Interviewer; {name}", f"{session[:4]}-10-08 12:30", lines,
                                    note=None)
            return dict(slug="exams-incharge-interview", title=f"Interview with the examinations in-charge, {session}", data=data, info=info,
                        date=f"{session[:4]}-10-08", features=["interview_transcript"] + (["mistaken_statement"] if mistaken else []), facts=[],
                        answer=("The grace statement is mistaken: the rule (Delhi promotion order, applied in subject_results) allows at most 5 marks a "
                                "subject and only after the paper minimum. The other statements agree with the canonical rules.") if mistaken
                        else "Statements agree with the canonical assessment rules.")
        raise ValueError((fmt, k))

    # ===== attendance ==================================================================================
    def attendance_area(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:attendance:{k}"
        session = ("2023-24", "2023-24", "2023-24", "2023-24")[k]
        table = self.attendance(session)
        sections = sorted(table)
        class_name, section = sections[(k * 11 + FORMATS.index(fmt) * 5) % len(sections)]
        if class_name in ("X", "XII"):
            class_name = "IX"
        rows_by_pupil = table[(class_name, section)]
        month = ("2023-07", "2023-08", "2023-11", "2024-01")[k]
        if fmt in ("xlsx", "png"):
            days = sorted({d for p in rows_by_pupil.values() for d in p if d.startswith(month)})
            if fmt == "png":
                days = days[:13]
            enrol = self.section_pupils(session, class_name, section)
            rows, linked = [], 0
            for index, e in enumerate(enrol):
                marks = [CODE[rows_by_pupil[e["pupil_id"]][d]["status"]] if d in rows_by_pupil[e["pupil_id"]] else "" for d in days]
                linked += sum(1 for m in marks if m)
                if fmt == "xlsx":
                    r = 5 + index
                    last = chr(ord("C") + len(days)) if len(days) < 24 else None
                    from openpyxl.utils import get_column_letter
                    first_col, last_col = get_column_letter(4), get_column_letter(3 + len(days))
                    rows.append([e["roll_no"], ctx.pupils[e["pupil_id"]]["admission_no"], ctx.name(ctx.pupils[e["pupil_id"]], days[0])] + marks
                                + [f'=COUNTIF({first_col}{r}:{last_col}{r},"P")', f'=COUNTIF({first_col}{r}:{last_col}{r},"A")'])
                else:
                    rows.append([e["roll_no"], ctx.name(ctx.pupils[e["pupil_id"]], days[0]).split()[0]] + marks)
            facts = [{"family": "pupil_attendance", "selector": {"part": session, "class": class_name, "section": section, "month": month}, "what": "the month's marks"}]
            if fmt == "xlsx":
                from openpyxl.utils import get_column_letter
                cached = {}
                for index, row in enumerate(rows):
                    r = 5 + index
                    cached[f"{get_column_letter(4 + len(days))}{r}"] = row[3:3 + len(days)].count("P")
                    cached[f"{get_column_letter(5 + len(days))}{r}"] = row[3:3 + len(days)].count("A")
                data, info = workbook_bytes([("Attendance", ["Roll", "Adm no", "Name"] + [d[8:] for d in days] + ["Present", "Absent"], rows)],
                                            days[-1], f"Attendance {class_name}-{section}, {month}", cached={1: cached})
                return dict(slug="monthly-attendance-sheet", title=f"Monthly attendance sheet {class_name}-{section}, {month}", data=data, info=info,
                            date=days[-1], features=["formula_with_cached_value", "leading_zero_ids"], facts=facts,
                            answer="Marks match the canonical attendance; 'L' is approved absence, which the sheet's Absent count leaves out; "
                                   "blank days are no-school days, not absences.")
            doc = Doc(title=f"Attendance register {class_name}-{section}", subtitle=f"{month}, first half", date=days[-1], filled=True,
                      tables=[(None, ["Roll", "Name"] + [d[8:] for d in days], rows, [0.6, 1.6] + [0.42] * len(days))])
            data, info = render(doc, fmt, key, angle=[0.9, -1.3, 0.4, -0.5][k], faint=k == 2)
            return dict(slug="attendance-register-scan", title=f"Scan of the attendance register {class_name}-{section}, {month}", data=data, info=info,
                        date=days[-1], features=["handwritten", "rotated"] + (["faint"] if k == 2 else []), facts=facts,
                        answer="Each mark matches the canonical pupil_attendance row for that pupil and date.")
        absences = sorted(((pid, d, r) for pid, days in rows_by_pupil.items() for d, r in days.items() if r["status"] == "absent_approved"),
                          key=lambda x: (x[1], x[0]))
        pid, day, row = absences[(k * 7) % len(absences)]
        pupil = ctx.pupils[pid]
        guardian, link = ctx.primary_guardian(pid, day)
        facts = [fact("pupil_attendance", row)]
        answer = f"{pupil['admission_no']} was absent with approval on {day}: recorded as absent_approved, not as an unexcused absence."
        if fmt in ("docx", "jpeg"):
            doc = Doc(title="Leave application for my child" if fmt == "docx" else "Leave note", date=day, filled=fmt == "jpeg", letterhead=fmt == "docx",
                      to="To\nThe Class teacher" if fmt == "docx" else None,
                      intro=[f"Respected Ma'am, my ward {ctx.name(pupil, day)} of Class {class_name}-{section} could not attend school on "
                             f"{long_date(day)} because of fever. Kindly grant leave for the day.", f"{guardian['full_name']} ({words(link['relationship']).lower()})"])
            data, info = render(doc, fmt, key, tilt=0.04) if fmt == "jpeg" else render(doc, fmt, key)
            return dict(slug="pupil-leave-application" if fmt == "docx" else "leave-note-photo", title=f"Leave note for {pupil['admission_no']}, {day}",
                        data=data, info=info, date=day, features=["handwritten"] if fmt == "jpeg" else [], facts=facts, answer=answer)
        if fmt == "eml":
            body = f"Good morning,\n\n{ctx.name(pupil, day).split()[0]} ({class_name}-{section}) has fever and will not come to school today.\n\n{guardian['full_name']}"
            reply = "Noted, thank you. Please send a leave note when the child returns. Get well soon.\n\nClass teacher"
            data = eml.message(f"absence-reply-{k}", "Class teacher <classteacher@nextgen-school.example>", f"{guardian['full_name']} <{guardian['email']}>",
                               "Re: Absence today", day + "T09:12", reply, in_reply_to=f"absence-{k}", quoted=(guardian["full_name"], day + "T06:48", body))
            return dict(slug="absence-email-thread", title=f"Email: absence of {pupil['admission_no']}, {day}", data=data, info={"pages": None}, date=day,
                        features=["reply_thread"], facts=facts, answer=answer)
        if fmt == "csv":
            dates = sorted({d for p in rows_by_pupil.values() for d in p})
            day = dates[(k * 41) % len(dates)]
            rows = []
            linked = []
            for e in self.section_pupils(session, class_name, section):
                r = rows_by_pupil[e["pupil_id"]].get(day)
                rows.append([day, ctx.pupils[e["pupil_id"]]["admission_no"], e["roll_no"], r["status"] if r else "no_record"])
                if r:
                    linked.append(r)
            data = csv_bytes(["date", "adm_no", "roll", "status"], rows)
            return dict(slug="daily-attendance-export", title=f"Daily attendance export {class_name}-{section}, {day}", data=data, info={"rows": len(rows)},
                        date=day, features=["leading_zero_ids"], facts=[fact("pupil_attendance", r) for r in linked],
                        answer="One status per enrolled pupil for the day, matching the canonical attendance.")
        if fmt == "pdf":
            cases = sorted(ctx.canon.all("attendance_condonations"), key=lambda c: c["applied_on"])
            case = cases[k % len(cases)]
            pupil = ctx.pupils[case["pupil_id"]]
            guardian, _ = ctx.primary_guardian(pupil["id"])
            issue = (dt.date.fromisoformat(case["applied_on"]) - dt.timedelta(days=12)).isoformat()
            doc = Doc(title="Attendance below 75%", ref=f"NGPS/ATT/{case['session']}/{k + 1:02d}", date=issue,
                      to=f"To\n{guardian['full_name']}\nParent of {ctx.name(pupil, issue)}, {pupil['admission_no']}, Class {case['class']}",
                      intro=[f"Your child was absent from {long_date(case['spell_start'])} to {long_date(case['spell_end'])}. Attendance is now below the "
                             "75% needed for the annual examinations. A shortage of up to 10% may be condoned by the Head of School on your written "
                             "application, with the reason and any medical papers, by 31 January."],
                      sign=[("Class teacher", "NextGen Public School")])
            data, info = render(doc, fmt, key)
            return dict(slug="attendance-shortage-letter", title=f"Attendance shortage letter, {pupil['admission_no']}", data=data, info=info, date=issue,
                        features=[], facts=[fact("attendance_condonations", case)],
                        answer=f"The family applied on {case['applied_on']} and the shortage was condoned (attendance_condonations).")
        if fmt == "txt":
            name = "Class teacher"
            mistaken = k == 1
            lines = [("Interviewer", "When do you mark attendance?"),
                     (name, "In the first ten minutes, in the register and then in the office sheet the same morning."),
                     ("Interviewer", "What marks do you use?"),
                     (name, "P for present, A for absent, L when the parents sent a leave note, E when the child is exempt, for example on a school event outside."),
                     ("Interviewer", "Are PTM Saturdays school days for the children?"),
                     (name, "Yes, we mark them present if they come with their parents." if mistaken else
                      "No. PTMs are on the 2nd or 4th Saturday, which are holidays for pupils; no attendance is taken."),
                     ("Interviewer", "And Class X and XII in March?"),
                     (name, "They are on Board study leave, so there is nothing to mark on those days.")]
            data, info = transcript(key, "interview", f"Interviewer; {name}", f"2023-08-0{k + 2} 14:00", lines)
            return dict(slug="attendance-interview", title="Interview with a Class teacher about attendance", data=data, info=info, date=f"2023-08-0{k + 2}",
                        features=["interview_transcript"] + (["mistaken_statement"] if mistaken else []), facts=[],
                        answer=("Mistaken about PTM Saturdays: they are not pupil attendance days (ptms.pupil_attendance_day = false; no attendance "
                                "rows exist on those dates). The rest agrees with the canonical rules.") if mistaken
                        else "Statements agree with the canonical attendance rules.")
        raise ValueError((fmt, k))

    # ===== fees ==========================================================================================
    def receipt_case(self, k):
        ctx = self.ctx
        receipts = sorted((r for r in ctx.canon.all("receipts") if r["status"] == "issued"), key=lambda r: r["receipt_no"])
        return receipts[(k * 7919) % len(receipts)]

    def receipt_doc(self, receipt, filled=False):
        ctx = self.ctx
        allocations = [a for a in ctx.canon.all("allocations") if a["payment_id"] == receipt["payment_id"] and a["amount_paise"] > 0]
        charges = ctx.canon.by_id("fee_charges")
        rows = [[charges[a["charge_id"]]["admission_no"], charges[a["charge_id"]]["period"], words(charges[a["charge_id"]]["head"]),
                 f"{a['amount_paise'] // 100}.{a['amount_paise'] % 100:02d}"] for a in allocations]
        payer = ctx.guardians[receipt["payer_guardian_id"]]["full_name"] if receipt["payer_guardian_id"] else ""
        payment = ctx.canon.by_id("payments")[receipt["payment_id"]]
        doc = Doc(title="Fee receipt", ref=receipt["receipt_no"], date=receipt["issued_on"], filled=filled,
                  fields=[("Received from", payer), ("Amount", f"Rs {receipt['amount_paise'] // 100}.{receipt['amount_paise'] % 100:02d}"),
                          ("Method", METHOD[receipt["method"]]), ("Reference", payment["reference"])],
                  tables=[("Applied to", ["Admission no", "Month", "Head", "Amount (Rs)"], rows, [0.25, 0.2, 0.25, 0.3])],
                  sign=[("Accounts office", "NextGen Public School")])
        return doc, allocations

    def fees(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:fees:{k}"
        if fmt in ("pdf", "jpeg"):
            receipt = self.receipt_case(k)
            doc, allocations = self.receipt_doc(receipt)
            data, info = render(doc, fmt, key, tilt=0.03) if fmt == "jpeg" else render(doc, fmt, key)
            return dict(slug="fee-receipt" if fmt == "pdf" else "fee-receipt-photo", title=f"Fee receipt {receipt['receipt_no']}" + (" (photo)" if fmt == "jpeg" else ""),
                        data=data, info=info, date=receipt["issued_on"], features=["leading_zero_ids"] + (["repeated_content"] if k == 0 else []),
                        facts=[fact("receipts", receipt), fact("payments", receipt["payment_id"])] + [fact("allocations", a) for a in allocations],
                        answer=f"One payment of {receipt['amount_paise']} paise, receipt {receipt['receipt_no']}; a copy or photo of it is the same payment.")
        if fmt == "png":
            cash = sorted((r for r in ctx.canon.all("receipts") if r["method"] == "cash" and r["status"] == "issued"), key=lambda r: r["receipt_no"])
            receipt = cash[(k * 211) % len(cash)]
            doc, allocations = self.receipt_doc(receipt, filled=True)
            doc.title = "Cash receipt (office counterfoil)"
            data, info = render(doc, fmt, key, angle=[1.4, -0.9, 0.5, -1.6][k], faint=k == 3)
            return dict(slug="cash-receipt-counterfoil", title=f"Scan of cash receipt counterfoil {receipt['receipt_no']}", data=data, info=info,
                        date=receipt["issued_on"], features=["handwritten", "rotated", "leading_zero_ids"] + (["faint"] if k == 3 else []),
                        facts=[fact("receipts", receipt)] + [fact("allocations", a) for a in allocations],
                        answer=f"Counterfoil of receipt {receipt['receipt_no']}: the same cash payment as the canonical receipt, not a second one.")
        if fmt == "docx":
            awards = sorted((a for a in ctx.canon.all("concession_awards") if a["kind"] == "hardship"), key=lambda a: a["approved_on"])
            award = awards[(k * 17) % len(awards)]
            pupil = ctx.pupils[award["pupil_id"]]
            guardian, link = ctx.primary_guardian(pupil["id"], award["valid_from"])
            asked = (dt.date.fromisoformat(award["approved_on"]) - dt.timedelta(days=9)).isoformat()
            doc = Doc(title="Application for fee concession", date=asked, to="To\nThe Accounts officer\nNextGen Public School",
                      intro=[f"My ward {ctx.name(pupil, asked)} ({pupil['admission_no']}) studies in Class {ctx.class_section(pupil['id'], award['session'])}. "
                             f"Because of {award['basis']}, I request a concession in tuition fees for some months.",
                             "I attach the supporting papers. I understand the concession, if given, is for the approved months only."],
                      sign=[(guardian["full_name"], words(link["relationship"]))])
            data, info = render(doc, fmt, key)
            return dict(slug="hardship-concession-application", title=f"Concession application, {pupil['admission_no']}", data=data, info=info,
                        date=asked, features=[], facts=[fact("concession_awards", award)],
                        answer=f"Approved on {award['approved_on']}: {award['percent']}% of tuition from {award['valid_from']} to {award['valid_to']} "
                               "(the largest applicable concession; never added to another).")
        if fmt == "xlsx":
            receipts = sorted(ctx.canon.all("receipts"), key=lambda r: (r["issued_on"], r["receipt_no"]))
            day = ("2022-04-08", "2023-05-09", "2024-07-10", "2025-10-08")[k]
            todays = [r for r in receipts if r["issued_on"] == day]
            rows = [[r["receipt_no"], ctx.guardians[r["payer_guardian_id"]]["full_name"] if r["payer_guardian_id"] else "", METHOD[r["method"]],
                     r["amount_paise"] / 100 if False else int(r["amount_paise"] // 100)] for r in todays]
            n = len(rows)
            rows.append(["", "", "Total", f"=SUM(D5:D{4 + n})"])
            data, info = workbook_bytes([("Day book", ["Receipt no", "Paid by", "Method", "Amount (Rs)"], rows)], day, f"Fee collection day book {day}",
                                        cached={1: {f"D{5 + n}": sum(r[3] for r in rows[:-1])}})
            return dict(slug="fee-day-book", title=f"Fee collection day book, {day}", data=data, info=info, date=day,
                        features=["formula_with_cached_value", "leading_zero_ids"], facts=[fact("receipts", r) for r in todays],
                        answer=f"{n} receipts on {day}; the stored total equals the sum of the canonical receipts (whole rupees in this book).")
        if fmt == "csv":
            dups = sorted(ctx.canon.all("duplicate_notifications"), key=lambda d: d["date"])
            dup = dups[k % len(dups)]
            notes = ctx.canon.all("bank_notifications")
            day = dup["date"]
            window = sorted((n for n in notes if n["received_at"][:10] in (day,)), key=lambda n: n["received_at"])
            rows = [[n["received_at"], n["reference"], f"{n['amount_paise'] // 100}.{n['amount_paise'] % 100:02d}", "CR"] for n in window]
            data = csv_bytes(["timestamp", "reference", "amount", "type"], rows)
            return dict(slug="bank-statement-export", title=f"Bank statement export, {day}", data=data, info={"rows": len(rows)}, date=day,
                        features=["repeated_content"], facts=[fact("bank_notifications", n) for n in window] + [fact("duplicate_notifications", dup)],
                        answer="One line appears twice with the same reference: the bank sent the notification twice. It is one payment, one "
                               "receipt and one allocation (duplicate_notifications).")
        if fmt == "eml":
            refunds = sorted(ctx.canon.all("refunds"), key=lambda r: r["date"])
            if k == 1:
                # a parent mistakenly believes they paid twice; the records show one payment
                receipt = self.receipt_case(5)
                guardian = ctx.guardians[receipt["payer_guardian_id"]]
                body = (f"Dear Accounts office,\n\nI think I paid the fees for this month twice, once by UPI and once at the counter. Please refund "
                        f"one payment.\n\n{guardian['full_name']}")
                reply = (f"Dear {guardian['full_name']},\n\nWe checked the bank and our receipts. Only one payment was received, receipt "
                         f"{receipt['receipt_no']} for Rs {receipt['amount_paise'] // 100}. Nothing was paid twice, so no refund is due. The counter "
                         "visit was an enquiry; no money was taken.\n\nAccounts office")
                when = receipt["issued_on"]
                data = eml.message(f"fee-reply-{k}", OFFICE, f"{guardian['full_name']} <{guardian['email']}>", "Re: Paid twice?", when + "T15:05", reply,
                                   in_reply_to=f"fee-ask-{k}", quoted=(guardian["full_name"], when + "T12:40", body))
                return dict(slug="fee-query-thread", title=f"Email: a parent asks about a double payment, {receipt['receipt_no']}", data=data,
                            info={"pages": None}, date=when, features=["reply_thread", "mistaken_statement"], facts=[fact("receipts", receipt)],
                            answer="The parent's belief is mistaken: there is one payment and one receipt; no refund record exists for it.")
            refund = refunds[k % len(refunds)]
            family = ctx.families[refund["family_id"]]
            guardian = ctx.guardians[family["guardian_ids"][0]]
            receipts = [r for r in ctx.canon.all("receipts") if r["payment_id"] in refund["payment_ids"]]
            body = (f"Dear Accounts office,\n\nBy mistake I paid the same month's fees twice. Please refund the extra amount.\n\n{guardian['full_name']}")
            reply = (f"Dear {guardian['full_name']},\n\nYou are right: the same month was paid twice. Rs {refund['amount_paise'] // 100} is refunded "
                     f"by {METHOD[refund['method']]} on {long_date(refund['date'])} against receipt {', '.join(r['receipt_no'] for r in receipts)}.\n\nAccounts office")
            data = eml.message(f"fee-reply-{k}", OFFICE, f"{guardian['full_name']} <{guardian['email']}>", "Re: Fees paid twice", refund["date"] + "T13:30",
                               reply, in_reply_to=f"fee-ask-{k}", quoted=(guardian["full_name"], refund["date"] + "T09:02", body))
            return dict(slug="refund-thread", title="Email: refund of a double payment", data=data, info={"pages": None}, date=refund["date"],
                        features=["reply_thread"], facts=[fact("refunds", refund)] + [fact("receipts", r) for r in receipts],
                        answer=f"One refund of {refund['amount_paise']} paise for money paid twice (refunds).")
        if fmt == "txt":
            name = self.holder("accounts", f"202{2 + k}-06-1{k}")
            mistaken = k == 0
            lines = [("Interviewer", "When are fees due?"),
                     (name, "Tuition is billed on the 1st and due on the 10th of every month. Transport is by distance band and there is no transport charge in June."),
                     ("Interviewer", "What concessions are there?"),
                     (name, "Ten per cent for a younger sibling, fifty for a staff member's child, and a dated hardship concession."),
                     ("Interviewer", "Can a child get two of them?"),
                     (name, "Yes, if a staff member has two children the second one gets both, sixty per cent." if mistaken else
                      "No, only the largest one that applies. They are never added together."),
                     ("Interviewer", "What happens when a payment comes in?"),
                     (name, "It gets a receipt and is applied to the oldest month still due. A cheque that bounces cancels its receipt.")]
            data, info = transcript(key, "interview", f"Interviewer; {name} (Accounts officer)", f"202{2 + k}-06-1{k} 11:00", lines)
            return dict(slug="accounts-interview", title="Interview with the accounts officer", data=data, info=info, date=f"202{2 + k}-06-1{k}",
                        features=["interview_transcript"] + (["mistaken_statement"] if mistaken else []), facts=[],
                        answer=("Mistaken about stacking: only the largest applicable concession is applied (fee_concessions.rule); no charge in "
                                "the canonical ledger carries two concessions.") if mistaken else "Statements agree with the canonical fee rules.")
        raise ValueError((fmt, k))

    # ===== transport =======================================================================================
    def transport(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:transport:{k}"
        stops = ctx.canon.by_id("stops")
        if fmt == "pdf":
            p = sorted(self.pickups, key=lambda p: p["valid_from"])[(k * 13 + 3) % len(self.pickups)]
            pupil = ctx.pupils[p["pupil_id"]]
            guardian = ctx.guardians[p["authorised_by_guardian_id"]]
            doc = Doc(title="Temporary pickup authorisation", ref=f"TPA/{p['session']}/{k + 1:03d}", date=p["valid_from"], fields=[
                ("Pupil", ctx.name(pupil, p["valid_from"])), ("Admission no.", pupil["admission_no"]), ("Class", ctx.class_section(pupil["id"], p["session"])),
                ("Authorised adult", p["adult_name"]), ("Relationship", p["relationship"]), ("Valid from", short_date(p["valid_from"])),
                ("Valid to", short_date(p["valid_to"])), ("Evidence seen", p["evidence"]), ("Authorised by", guardian["full_name"])],
                sign=[(guardian["full_name"], "Parent or guardian"), (ctx.staff_name(p["verified_by_person_id"]), "Verified by")])
            data, info = render(doc, fmt, key)
            return dict(slug="temporary-pickup-authorisation", title=f"Temporary pickup authorisation, {pupil['admission_no']}", data=data, info=info,
                        date=p["valid_from"], features=[], facts=[fact("temporary_pickups", p)],
                        answer=f"{p['adult_name']} may receive {pupil['admission_no']} at the stop from {p['valid_from']} to {p['valid_to']}.")
        if fmt in ("docx", "eml"):
            change = sorted(self.stop_changes, key=lambda c: c["effective_date"])[(k * 9 + (4 if fmt == "eml" else 0)) % len(self.stop_changes)]
            pupil = ctx.pupils[change["pupil_id"]]
            guardian, link = ctx.primary_guardian(pupil["id"], change["requested_on"])
            old, new = stops[change["from_stop_id"]]["name"], stops[change["to_stop_id"]]["name"]
            facts = [fact("stop_changes", change)]
            answer = (f"{pupil['admission_no']} moves from {old} to {new} on route {change['route_code']} from {change['effective_date']}; the "
                      f"transport fee follows band {change['to_band']} from that date.")
            if fmt == "docx":
                doc = Doc(title="Request to change the bus stop", date=change["requested_on"], to="To\nThe Transport manager",
                          intro=[f"We have moved within Rohini. Kindly change the stop for {ctx.name(pupil, change['requested_on'])} "
                                 f"({pupil['admission_no']}, {ctx.class_section(pupil['id'], change['session'])}) from {old} to {new}, from "
                                 f"{long_date(change['effective_date'])}."],
                          sign=[(guardian["full_name"], words(link["relationship"]))])
                data, info = render(doc, fmt, key)
                return dict(slug="stop-change-request", title=f"Stop change request, {pupil['admission_no']}", data=data, info=info,
                            date=change["requested_on"], features=[], facts=facts, answer=answer)
            body = f"Dear Sir,\n\nPlease change {ctx.name(pupil, change['requested_on']).split()[0]}'s bus stop to {new}. We have shifted house.\n\n{guardian['full_name']}"
            reply = f"Dear Parent,\n\nDone from {long_date(change['effective_date'])}: route {change['route_code']}, stop {new}. The attendant has the new list.\n\nTransport office"
            data = eml.message(f"stop-reply-{k}", "Transport office <transport@nextgen-school.example>", f"{guardian['full_name']} <{guardian['email']}>",
                               "Re: Bus stop change", change["recorded_at"][:16], reply, in_reply_to=f"stop-ask-{k}",
                               quoted=(guardian["full_name"], change["requested_on"] + "T18:22", body))
            return dict(slug="stop-change-thread", title=f"Email: bus stop change, {pupil['admission_no']}", data=data, info={"pages": None},
                        date=change["effective_date"], features=["reply_thread"], facts=facts, answer=answer)
        versions = sorted(ctx.canon.all("route_versions"), key=lambda v: (v["session"], v["route_code"]))
        version = versions[(k * 29 + FORMATS.index(fmt) * 3) % len(versions)]
        if fmt in ("xlsx", "jpeg"):
            rows = [[f"S{n:03d}", stops[s]["name"], stops[s]["am_time"], stops[s]["pm_time"], stops[s]["riders_at_start"]]
                    for n, s in enumerate(version["stop_ids"], start=1)]
            if fmt == "xlsx":
                data, info = workbook_bytes([("Route", ["Stop code", "Stop", "Morning", "Afternoon", "Riders"], rows)], version["valid_from"],
                                            f"Route {version['route_code']}, {version['session']}")
                features = ["leading_zero_ids"]
            else:
                doc = Doc(title=f"Bus route {version['route_code']}", subtitle=f"Session {version['session']}: {version['service_days']}",
                          date=version["valid_from"], tables=[(None, ["Code", "Stop", "Morning", "Afternoon", "Riders"], rows, [0.12, 0.44, 0.15, 0.15, 0.14])])
                data, info = render(doc, fmt, key, tilt=0.05)
                features = []
            return dict(slug="route-sheet" if fmt == "xlsx" else "route-notice-photo", title=f"Route {version['route_code']} stops, {version['session']}",
                        data=data, info=info, date=version["valid_from"], features=features,
                        facts=[fact("route_versions", version)] + [fact("stops", s) for s in version["stop_ids"]],
                        answer=f"Route {version['route_code']} in {version['session']}: {len(version['stop_ids'])} stops as in the canonical route version; "
                               "the stop codes are local labels, not identifiers in the record.")
        if fmt in ("csv", "png"):
            trips = [t for t in ctx.canon.stream("trips", version["session"]) if t["route_code"] == version["route_code"] and t["status"] == "completed"]
            trip = trips[(k * 31) % len(trips)]
            boarding = [b for b in ctx.canon.stream("boarding", version["session"]) if b["trip_id"] == trip["id"]]
            boarding.sort(key=lambda b: (b["scheduled_time"], ctx.pupils[b["pupil_id"]]["admission_no"]))
            if fmt == "csv":
                rows = [[trip["date"], trip["direction"].upper(), ctx.pupils[b["pupil_id"]]["admission_no"], stops[b["stop_id"]]["name"],
                         b["scheduled_time"], b["state"]] for b in boarding]
                data = csv_bytes(["date", "trip", "adm_no", "stop", "time", "state"], rows)
                info = {"rows": len(rows)}
                features = ["leading_zero_ids"]
            else:
                rows = [[ctx.pupils[b["pupil_id"]]["admission_no"], ctx.name(ctx.pupils[b["pupil_id"]], trip["date"]).split()[0], b["scheduled_time"],
                         "Yes" if b["state"] in ("boarded", "alighted", "handed_over", "handed_over_at_school", "handed_over_temporary_adult") else "No"]
                        for b in boarding][:24]
                doc = Doc(title=f"Bus {version['route_code']} attendant's sheet", subtitle=f"{short_date(trip['date'])}, {trip['direction'].upper()}",
                          date=trip["date"], filled=True, tables=[(None, ["Adm no", "Name", "Time", "On bus"], rows, [0.25, 0.35, 0.2, 0.2])])
                data, info = render(doc, fmt, key, angle=-1.0, faint=k == 1)
                features = ["handwritten", "rotated"] + (["faint"] if k == 1 else [])
            return dict(slug="boarding-log" if fmt == "csv" else "attendant-sheet-scan", title=f"Boarding record, route {version['route_code']} {trip['date']} {trip['direction'].upper()}",
                        data=data, info=info, date=trip["date"], features=features,
                        facts=[fact("trips", trip)] + [fact("boarding", b) for b in boarding],
                        answer=f"{len(boarding)} scheduled riders on trip {trip['date']} {trip['direction']}; bus attendance is separate from classroom attendance.")
        if fmt == "txt":
            name = self.holder("transport_manager", f"202{2 + k}-08-0{k + 3}")
            lines = [("Interviewer", "How many buses run?"),
                     (name, "Eighteen on routes and one spare. Twenty-one routes; three buses also do a Balvatika run after the main run."),
                     ("Interviewer", "When do they reach school?"),
                     (name, "The main runs arrive by 7:20 and leave at 1:50. Balvatika runs reach by 8:20 and leave at 12:35."),
                     ("Interviewer", "Who may receive a small child at the stop?"),
                     (name, "For Balvatika to Class V, only an authorised adult. If nobody is there, the child comes back to school and we call the parents."),
                     ("Interviewer", "How many children on a bus?"),
                     (name, "Never more than forty-eight, plus the driver and the attendant.")]
            data, info = transcript(key, "interview", f"Interviewer; {name} (Transport manager)", f"202{2 + k}-08-0{k + 3} 10:15", lines)
            return dict(slug="transport-manager-interview", title="Interview with the transport manager", data=data, info=info, date=f"202{2 + k}-08-0{k + 3}",
                        features=["interview_transcript"], facts=[], answer="Statements agree with the canonical transport records and rules.")
        raise ValueError((fmt, k))

    # ===== policies and interviews ==========================================================================
    def almanac(self, session):
        ctx = self.ctx
        policies = ctx.canon.all("policies")
        on = f"{session[:4]}-04-01"

        def current(key):
            return max((p for p in policies if p["policy_key"] == key and p["effective_date"] <= on), key=lambda p: p["effective_date"])
        ptms = sorted((p for p in ctx.canon.all("ptms") if p["session"] == session), key=lambda p: p["number"])
        doc = Doc(title="School almanac (extract)", subtitle=f"Session {session}", ref=f"NGPS/ALM/{session}", date=f"{session[:4]}-03-25",
                  intro=["This almanac collects the rules families ask about most. Where a rule changes during the session, the school issues a "
                         "dated notice."],
                  tables=[("Parent-teacher meetings", ["No.", "Date in the calendar"], [[p["number"], long_date(p["ordinary_date"])] for p in ptms], [0.2, 0.8]),
                          ("Rules in brief", ["Topic", "Rule"], [
                              ["School day", "Balvatika 8:30 to 12:30, Monday to Friday; I to XII 7:30 to 1:45, Monday to Saturday except the 2nd and 4th Saturdays"],
                              ["PTMs", "On a 2nd or 4th Saturday; if that day is a holiday, the nearest earlier such Saturday that is not"],
                              ["Attendance", current("attendance")["summary"]],
                              ["Assessment", current("assessment")["summary"] + " Grace: at most 5 marks a subject, only after the paper minimum."],
                              ["Fees", current("fees")["summary"]],
                              ["Transport", current("transport")["summary"] + " Main runs arrive by 7:20; Balvatika runs by 8:20."],
                              ["Languages", current("language")["summary"]],
                          ], [0.2, 0.8])])
        return doc, [current(k) for k in ("attendance", "assessment", "fees", "transport", "language")], ptms

    def policies_area(self, fmt, k):
        ctx = self.ctx
        key = f"{fmt}:policies:{k}"
        if fmt == "pdf":
            session = ("2024-25", "2025-26", "2023-24", "2022-23")[k]
            doc, used, ptms = self.almanac(session)
            data, info = render(doc, fmt, key)
            return dict(slug="almanac-extract", title=f"School almanac extract, {session}", data=data, info=info, date=doc.date,
                        features=["multi_purpose"] + (["multi_page"] if info["pages"] > 1 else []),
                        facts=[fact("policies", p) for p in used] + [fact("ptms", p) for p in ptms],
                        answer=f"Carries the policy versions in force on 1 April {session[:4]} and the session's PTM calendar dates.")
        if fmt == "docx":
            policies = sorted(ctx.canon.all("policies"), key=lambda p: (p["policy_key"], p["version"]))
            if k != 2:
                topic = "language" if k < 2 else "assessment"
                policy = [p for p in policies if p["policy_key"] == topic][k if k < 2 else 1]
                doc = Doc(title=policy["title"], subtitle=f"Version {policy['version']}, effective {long_date(policy['effective_date'])}",
                          date=policy["effective_date"], ref=f"NGPS/POL/{topic[:6].upper()}/v{policy['version']}", intro=[policy["summary"]],
                          outro=[f"Approved by the {words(policy['approved_by_role']).lower()}."] + ([f"This version replaces version 1 from {long_date(policy['effective_date'])}."]
                                                                                                     if policy["supersedes_id"] else []))
                data, info = render(doc, fmt, key)
                return dict(slug=f"{topic}-policy-v{policy['version']}", title=f"{words(topic)} policy, version {policy['version']}", data=data, info=info,
                            date=policy["effective_date"], features=["superseded_version"], facts=[fact("policies", policy)],
                            answer=(f"Version {policy['version']} is in force from {policy['effective_date']}" +
                                    (" and was superseded by version 2 on 2025-04-01 for later dates." if not policy["supersedes_id"] else
                                     "; it supersedes version 1 for dates from then on (version 1 still governs earlier records).")))
            members = [m for m in ctx.canon.all("governance_members") if m["body_id"] == next(b["id"] for b in ctx.canon.all("governance_bodies") if b["kind"] == "school_management_committee")]
            doc = Doc(title="Minutes of the School Management Committee", subtitle="Meeting of 12 April 2025", date="2025-04-12", ref="NGPS/SMC/2025-26/01",
                      intro=["Present: " + ", ".join(f"{m['full_name']} ({m['role']})" for m in members[:9]) + "."],
                      tables=[(None, ["Item", "Decision"], [
                          ["New Class IX scheme", "Applied to the 2025-26 Class IX cohort from 1 April 2025 (simulated date); orientation for parents on 12 April."],
                          ["Language policy", "Version 2 adopted from 1 April 2025: R1 English, R2 Hindi or Sanskrit, R3 the other, school-assessed."],
                          ["Fees", "Tuition unchanged from 2024-25; concessions as before, largest applicable only."],
                          ["Transport", "No change to routes; one spare bus kept."]], [0.3, 0.7])])
            data, info = render(doc, fmt, key)
            return dict(slug="smc-minutes", title="SMC minutes, 12 April 2025", data=data, info=info, date="2025-04-12", features=["multi_purpose"],
                        facts=[fact("governance_members", m) for m in members[:9]] + [fact("policies", p) for p in ctx.canon.all("policies") if p["effective_date"] == "2025-04-01"],
                        answer="Records the 2025-26 decisions already in the canonical policies (versions effective 2025-04-01).")
        if fmt == "xlsx":
            session = ("2022-23", "2023-24", "2024-25", "2025-26")[k]
            days = [d for d in ctx.canon.all("calendar_days") if d["session"] == session and d["closure_reasons"]
                    and not set(d["closure_reasons"]) <= {"Sunday", "Second or fourth Saturday"}]
            rows = [[d["date"], d["weekday"], "; ".join(r for r in d["closure_reasons"] if r not in ("Sunday",)), "Closed" if not d["classes_i_xii_open"] else "Open"]
                    for d in days]
            data, info = workbook_bytes([("Holidays", ["Date", "Day", "Occasion", "I to XII"], rows)], f"{session[:4]}-03-20", f"Holiday list {session}")
            return dict(slug="holiday-list", title=f"Holiday list, {session}", data=data, info=info, date=f"{session[:4]}-03-20", features=[],
                        facts=[fact("calendar_days", d) for d in days], answer=f"Closures as in the canonical calendar for {session}.")
        if fmt == "csv":
            session = ("2021-22", "2023-24", "2025-26")[k]
            events = sorted((e for e in ctx.canon.all("school_events") if e["session"] == session), key=lambda e: e["date"])
            rows = [[e["date"], e["title"], e["kind"], e["status"], e.get("cancellation_reason") or ""] for e in events]
            data = csv_bytes(["date", "event", "kind", "status", "cancellation_reason"], rows)
            return dict(slug="events-list", title=f"School events, {session}", data=data, info={"rows": len(rows)}, date=f"{int(session[:4]) + 1}-03-31",
                        features=[], facts=[fact("school_events", e) for e in events], answer="Every event of the session with its final status.")
        if fmt in ("png", "jpeg", "eml"):
            ptms = sorted(ctx.canon.all("ptms"), key=lambda p: (p["session"], p["number"]))
            moved = [p for p in ptms if p["moved"]]
            choice = {"png": [ptms[0], moved[0], ptms[9], moved[1]], "jpeg": [ptms[4], moved[1], ptms[13], ptms[18]],
                      "eml": [moved[0], ptms[17], ptms[6], ptms[11]]}[fmt][k]
            p = choice
            facts = [fact("ptms", p)]
            answer = f"PTM {p['number']} of {p['session']} is on {p['date']}" + (f" (moved from {p['ordinary_date']} because of {p['moved_because']})" if p["moved"] else "") + "."
            if fmt in ("png", "jpeg"):
                lines = [f"Parent-teacher meeting {p['number']} will be held on {long_date(p['date'])} from 8:30 am to 12:00 noon. Pupils do not attend lessons."]
                if p["moved"]:
                    lines.insert(0, f"Change of date: the calendar date {long_date(p['ordinary_date'])} falls on {p['moved_because']}.")
                doc = Doc(title=f"Circular: Parent-teacher meeting {p['number']}", subtitle=f"Session {p['session']}", ref=p["circular_no"],
                          date=p["date"], intro=lines + ["Topics: " + "; ".join(p["topics"]) + "."], sign=[("Principal", "NextGen Public School")])
                data, info = render(doc, fmt, key, **({"angle": 0.8, "faint": k == 2} if fmt == "png" else {"tilt": 0.06}))
                return dict(slug="ptm-circular-scan" if fmt == "png" else "notice-board-photo", title=f"{'Scan' if fmt == 'png' else 'Photo'} of circular {p['circular_no']}",
                            data=data, info=info, date=p["date"], features=["repeated_content", "rotated" if fmt == "png" else "multi_purpose"][:1]
                            + (["faint"] if fmt == "png" and k == 2 else []), facts=facts,
                            answer=answer + " The same circular exists in the complete set; this is a copy, not a second meeting.")
            guardian = ctx.guardians[sorted(ctx.guardians)[k * 101]]
            body = f"Dear Ma'am,\n\nI cannot come on {long_date(p['date'])} at my slot. Can I come at the end of the meeting instead?\n\n{guardian['full_name']}"
            reply = f"Dear Parent,\n\nYes, please come at 11:30 on the same day, {long_date(p['date'])}. The meeting runs till 12:00.\n\nClass teacher"
            data = eml.message(f"ptm-reply-{k}", "Class teacher <classteacher@nextgen-school.example>", f"{guardian['full_name']} <{guardian['email']}>",
                               f"Re: PTM {p['number']} slot", (dt.date.fromisoformat(p["date"]) - dt.timedelta(days=2)).isoformat() + "T17:10", reply,
                               in_reply_to=f"ptm-ask-{k}", quoted=(guardian["full_name"], (dt.date.fromisoformat(p["date"]) - dt.timedelta(days=3)).isoformat() + "T21:30", body))
            return dict(slug="ptm-slot-thread", title=f"Email: PTM {p['number']} slot, {p['session']}", data=data, info={"pages": None}, date=p["date"],
                        features=["reply_thread"], facts=facts, answer=answer + " A later slot on the same day is not a new meeting.")
        if fmt == "txt":
            principal = self.holder("principal", f"2025-0{k + 5}-14")
            mistaken = k == 0
            lines = [("Interviewer", "When are the parent-teacher meetings?"),
                     (principal, "Four a year, on the third Saturday of July, October, December and March." if mistaken else
                      "Four a year, on a 2nd or 4th Saturday. If that Saturday is a holiday we move to the nearest earlier one and send a circular."),
                     ("Interviewer", "Who releases the reports?"),
                     (principal, "I do, after the Class teachers and coordinators have checked them. Two reports a year."),
                     ("Interviewer", "What changed in 2025-26?"),
                     (principal, "Class IX moved to the new scheme with three languages, from 1 April 2025 in our school.")]
            data, info = transcript(key, "interview", f"Interviewer; {principal} (Principal)", f"2025-0{k + 5}-14 10:00", lines)
            return dict(slug="principal-interview", title="Interview with the Principal", data=data, info=info, date=f"2025-0{k + 5}-14",
                        features=["interview_transcript"] + (["mistaken_statement"] if mistaken else []), facts=[],
                        answer=("Mistaken about PTM dates: every canonical PTM is on a 2nd or 4th Saturday (ptms.ordinary_date), never the third; "
                                "the circulars show the correct dates.") if mistaken else "Statements agree with the canonical records.")
        raise ValueError((fmt, k))


AREA_METHOD = {"identity_admission": "identity", "family_links": "family", "staff_timetable": "staff_area", "assessment_reporting": "assessment",
               "attendance": "attendance_area", "fees": "fees", "transport": "transport", "policies_interviews": "policies_area"}

# Matched pairs: (kind, fixture key a, fixture key b, resolution). Keys are (format, area, k).
PAIRS = [
    ("superseded_policy", ("docx", "policies_interviews", 0), ("docx", "policies_interviews", 1),
     "Both are genuine. Version 2 supersedes version 1 from 2025-04-01; facts dated earlier keep version 1. Newer is not automatically right: the effective date decides."),
    ("mistaken_interviewee", ("txt", "policies_interviews", 0), ("png", "policies_interviews", 0),
     "The circular is right: PTMs fall on a 2nd or 4th Saturday. The Principal's 'third Saturday' is a misremembering with no record behind it."),
    ("mistaken_interviewee", ("txt", "fees", 0), ("pdf", "policies_interviews", 0),
     "The almanac's fee rule is right: only the largest applicable concession; the canonical ledger never stacks two."),
    ("mistaken_interviewee", ("txt", "assessment_reporting", 0), ("pdf", "policies_interviews", 1),
     "The almanac is right: grace is at most 5 marks a subject, only after the paper minimum; no canonical result has more."),
    ("mistaken_interviewee", ("txt", "attendance", 1), ("png", "policies_interviews", 0),
     "PTM Saturdays are not pupil attendance days; the canonical attendance has no rows on them."),
    ("repeated_content", ("pdf", "fees", 0), ("jpeg", "fees", 0), "Same receipt, same payment: one record, not a second charge or payment."),
    ("repeated_content", ("pdf", "family_links", 0), ("eml", "family_links", 0), "Same contact change reported twice: one change, one effective date."),
    ("repeated_content", ("xlsx", "assessment_reporting", 0), ("csv", "assessment_reporting", 0),
     "Same marks for the same events: one set of outcomes; the CSV event is one of the workbook's columns."),
    ("repeated_content", ("docx", "identity_admission", 0), ("eml", "identity_admission", 0), "Same correction asked twice: one identity correction."),
    ("mistaken_parent", ("eml", "fees", 1), ("pdf", "fees", 1),
     "The parent believes they paid twice; the records show one payment and one receipt, so no refund."),
]


def build_representative(out, log=None):
    """Write the 240 fixtures; returns (inventory entries, expected entries keyed by fixture id)."""
    ctx = Ctx(out)
    builders = Builders(ctx)
    counts = allocation()
    folder = out / "sources" / "representative"
    import shutil
    if folder.exists():
        shutil.rmtree(folder)
    inventory, expected, ids = [], {}, {}
    for fmt in FORMATS:
        number = 0
        for area in AREAS:
            for k in range(counts[(fmt, area)]):
                number += 1
                fixture_id = f"rep-{fmt}-{number:02d}"
                built = getattr(builders, AREA_METHOD[area])(fmt, k)
                name = f"{number:02d}-{built['slug']}.{EXTENSION[fmt]}"
                if fmt == "csv":
                    name = f"nextgen-demo-{name}"
                path = f"sources/representative/{fmt}/{name}"
                target = out / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(built["data"])
                ids[(fmt, area, k)] = fixture_id
                info = built.get("info") or {}
                inventory.append({"id": fixture_id, "path": path, "format": fmt, "language": "en", "area": area, "title": built["title"],
                                  "issue_date": built["date"], "pages": info.get("pages"), "sheets": info.get("sheets"), "rows": info.get("rows"),
                                  "features": sorted(set(built["features"])), "pair_ids": []})
                expected[fixture_id] = {"id": fixture_id, "path": path, "format": fmt, "area": area, "facts": built["facts"],
                                        "expected_reading": built["answer"], "pairs": []}
        if log:
            log(f"  representative {fmt}: {number} files")
    pairs = []
    for n, (kind, a, b, resolution) in enumerate(PAIRS, start=1):
        pair_id = f"pair-{n:02d}"
        first, second = ids[a], ids[b]
        pairs.append({"pair_id": pair_id, "kind": kind, "fixture_ids": [first, second]})
        for fixture in inventory:
            if fixture["id"] in (first, second):
                fixture["pair_ids"].append(pair_id)
        for fixture_id in (first, second):
            expected[fixture_id]["pairs"].append({"pair_id": pair_id, "kind": kind, "with": second if fixture_id == first else first,
                                                  "resolution": resolution})
    return inventory, pairs, expected
