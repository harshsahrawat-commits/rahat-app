"""The 60 invalid or ambiguous inputs: 15 case families x 4 files, outside the valid school records.

Contract, "Invalid or ambiguous inputs". Each file is a plausible piece of
school paperwork with one deliberate defect (a duplicate admission number,
an impossible date, an over-full Section, a mark above its maximum, an absence
written as zero, a disputed Board threshold, a fee that does not add up, an
over-full bus, an unresolved policy conflict, an unauthorised change, an
unreadable page, an unsupported format or a repeat dressed up as new). The
correct response (reject, deduplicate, retain separate identities, request
missing evidence or require rule clarification), the reason and the mapping
from the file to canonical records go to expected/negative/, never beside the
inputs. Family 9 holds the Class X borderline pass case (#157). Folder and
file names are neutral (case-NN/nextgen-demo-NNx.ext), so an input does not
give its defect away, and the "nextgen-demo-" prefix labels even a file that
cannot be opened.
"""

import datetime as dt
import io
import zipfile
from collections import defaultdict

from PIL import Image

from ..documents.layout import short_date
from ..render import eml
from ..render.pdf import LABEL
from ..writers import csv_bytes
from .common import Ctx, Doc, docx_of, pdf_of, scan_of, transcript
from .representative import workbook_bytes

FAMILIES = [
    ("duplicate-admission-identifier", "Duplicate admission identifier for different people"),
    ("same-name-insufficient-evidence", "Same-name or alias identity without enough evidence to merge"),
    ("impossible-chronology", "Impossible date of birth, admission or session chronology"),
    ("section-overlap-or-overfull", "Section overlap or more than 35 active pupils"),
    ("subject-ineligibility", "Subject or batch membership outside eligibility, or a duplicate sixth subject"),
    ("attendance-closure-or-missing", "Attendance on a closure or pre-admission date, or unresolved missing attendance"),
    ("marks-errors", "Marks above maximum, wrong component sum or wrong result weight"),
    ("absent-zero-conflation", "Absent, zero, exempt and pending conflated"),
    ("disputed-board-threshold", "Disputed Board threshold or unverified regulatory interpretation"),
    ("fee-errors", "Fee arithmetic, allocation, refund or duplicate-notification errors"),
    ("transport-capacity-or-conflict", "Over-capacity transport or impossible simultaneous driver or vehicle assignment"),
    ("unresolved-policy-conflict", "Superseded policy or conflicting answer without resolution evidence"),
    ("unauthorised-change", "Unauthorised change or release request"),
    ("unreadable-or-corrupt", "Unreadable or corrupt source page requiring a replacement"),
    ("unsupported-or-repeated", "Unsupported file format or repeated content disguised as a new record"),
]
RESPONSES = ("reject", "deduplicate", "retain_separate_identities", "request_missing_evidence", "require_rule_clarification")
MEDIA = {".odt": "application/vnd.oasis.opendocument.text", ".rtf": "application/rtf", ".heic": "image/heic"}


def pdf(doc):
    return pdf_of(doc)[0]


def link(family, record=None, note=""):
    return {"family": family, "record_id": (record if isinstance(record, str) else record["id"]) if record else None, "note": note}


class Negatives:
    def __init__(self, ctx):
        self.ctx = ctx
        c = ctx.canon
        self.admissions = sorted(c.all("admissions"), key=lambda a: a["admission_no"])
        self.by_no = {a["admission_no"]: a for a in self.admissions}

    def pupil_of(self, admission_no):
        return self.ctx.pupils[self.by_no[admission_no]["pupil_id"]]

    def section(self, session, class_name, section):
        return sorted((e for e in self.ctx.enrolments if e["session"] == session and e["class"] == class_name and e["section"] == section),
                      key=lambda e: e["roll_no"])

    # Each family returns four (slug, extension, bytes, expected) tuples.
    def family_1(self):
        ctx = self.ctx
        a = self.by_no["A23-0017"]
        p = ctx.pupils[a["pupil_id"]]
        rows = [[a["admission_no"], p["full_name"], p["date_of_birth"], "Balvatika-I-A"], [a["admission_no"], "Kavya Malhotra", "2019-11-02", "Balvatika-I-C"]]
        b = self.by_no["A24-0101"]
        q = ctx.pupils[b["pupil_id"]]
        c = self.by_no["A22-0058"]
        r = ctx.pupils[c["pupil_id"]]
        d = self.by_no["A25-0003"]
        s = ctx.pupils[d["pupil_id"]]
        form = Doc(title="Admission form", ref=c["admission_no"], date="2024-03-18", fields=[
            ("Admission no.", c["admission_no"]), ("Class on entry", "Balvatika-I"), ("Name of the child", "Advik Bhatia"),
            ("Date of birth", "12-07-2020"), ("Father's name", "Rohan Bhatia"), ("Address", "House 18, Pocket 2, Sector 11, Rohini, Delhi 110085")])
        mail = eml.message("neg-01-d", "Admissions desk <admissions@nextgen-school.example>", "Records office <records@nextgen-school.example>",
                           "New admission entered", "2025-03-27T12:10",
                           f"Admitted Rhea Kapoor (DOB 03-05-2021) to Balvatika-I today as {d['admission_no']}. Please create her record.")
        return [
            ("register-import", "csv", csv_bytes(["admission_no", "name", "date_of_birth", "class_section"], rows),
             ("reject", f"{a['admission_no']} already belongs to {p['full_name']}; the second row gives a different child the same number.",
              [link("admissions", a, "row 1 is this admission"), link("pupils", p), link(None, None, "row 2 matches no canonical pupil")])),
            ("intake-list", "xlsx", workbook_bytes([("Intake", ["Admission no", "Name", "Date of birth"],
                                                     [[b["admission_no"], q["full_name"], q["date_of_birth"]], [b["admission_no"], "Myra Joshi", "2020-01-14"]])],
                                                   "2024-03-22", "Balvatika-I intake 2024-25")[0],
             ("reject", f"Two different children carry {b['admission_no']}; admission numbers identify one child each.",
              [link("admissions", b), link(None, None, "second child has no canonical record")])),
            ("admission-form", "pdf", pdf(form),
             ("reject", f"The form gives an existing admission number ({c['admission_no']}, {r['full_name']}) to a new child; the existing record must not change.",
              [link("admissions", c, "existing holder of the number")])),
            ("new-admission-email", "eml", mail,
             ("reject", f"{d['admission_no']} is {s['full_name']}'s number; a new child cannot be created under it.", [link("admissions", d)])),
        ]

    def family_2(self):
        ctx = self.ctx
        same = defaultdict(list)
        for p in ctx.pupils.values():
            same[p["full_name"]].append(p)
        name, people = next((n, ps) for n, ps in sorted(same.items()) if len(ps) >= 3)
        alias_pupil = next(p for p in sorted(ctx.pupils.values(), key=lambda p: p["admission_no"]) if p["aliases"])
        alias = alias_pupil["aliases"][0]["name"]
        certificate = Doc(title="Certificate of participation", date="2023-11-20", ref="ZONAL/ART/2023/114",
                          intro=[f"This is to certify that {alias}, date of birth 14-02-2012, took part in the zonal painting competition held on "
                                 "18 November 2023."], sign=[("Convener", "Zonal art competition (fictional)")])
        voice = transcript("neg-02-c", "voice-note", "Bus attendant", "2024-08-12 14:20",
                           [("Bus attendant", "The Sharma boy from the sixth was not at the stop again today."),
                            ("Bus attendant", "Please tell his mother. That's all.")])
        mail = eml.message("neg-02-b", "Parent <parent.ira@nextgen-families.example>", "Class teacher <classteacher@nextgen-school.example>",
                           "Ira absent", "2024-09-10T07:05", "Good morning, Ira will not come today, she has a cold. - Ira's mother")
        rows = [[name, "", "P"], [name, "", "A"]]
        return [
            ("attendance-names-only", "csv", csv_bytes(["name", "admission_no", "status"], rows),
             ("request_missing_evidence", f"{len(people)} pupils are called {name}; without admission numbers neither mark can be given to a child.",
              [link("pupils", p, "a candidate") for p in people])),
            ("absence-without-identifier", "eml", mail,
             ("request_missing_evidence", "No surname, Class or admission number: several pupils called Ira could be meant.", [])),
            ("voice-note-ambiguous", "txt", voice[0],
             ("request_missing_evidence", "'The Sharma boy from the sixth' matches more than one pupil; no date of birth or admission number.", [])),
            ("certificate-alias", "pdf", pdf(certificate),
             ("retain_separate_identities", f"'{alias}' is an alias spelling of {alias_pupil['full_name']} ({alias_pupil['admission_no']}) but the date "
              f"of birth differs ({alias_pupil['date_of_birth']}); do not merge on the name alone.", [link("pupils", alias_pupil, "possible match only")])),
        ]

    def family_3(self):
        ctx = self.ctx
        a = self.by_no["A24-0050"]
        p = ctx.pupils[a["pupil_id"]]
        form = Doc(title="Admission form", ref="A24-0177", date="2024-03-20", fields=[
            ("Admission no.", "A24-0177"), ("Name of the child", "Ishaan Goyal"), ("Date of birth", "11-06-2024"), ("Date of admission", "20-03-2024"),
            ("Class on entry", "Balvatika-I")])
        report = Doc(title="Holistic Progress Card: Middle stage", subtitle="Annual report, session 2022-23", ref="NGPS/HPC/2022-23/AN/9999",
                     date="2022-03-01", fields=[("Name", p["full_name"]), ("Admission no.", p["admission_no"]), ("Reporting period", "01-04-2022 to 01-03-2022")])
        return [
            ("admission-form-dob-after-admission", "pdf", pdf(form),
             ("reject", "Born on 11 June 2024, after the admission date of 20 March 2024.", [link(None, None, "no canonical pupil")])),
            ("pupil-list-age", "csv", csv_bytes(["admission_no", "name", "date_of_birth", "class", "session"],
                                               [["A24-0178", "Tanvi Arora", "2023-02-09", "V", "2024-25"]]),
             ("reject", "A child born in 2023 cannot be in Class V in 2024-25.", [])),
            ("enrolment-before-admission", "xlsx", workbook_bytes([("Enrolments", ["Admission no", "Admitted on", "Session", "Class"],
                                                                    [[a["admission_no"], a["admitted_on"], "2021-22", "Balvatika-I"]])],
                                                                  "2024-04-02", "Enrolment correction list")[0],
             ("reject", f"{a['admission_no']} was admitted on {a['admitted_on']}; an enrolment in 2021-22 is before the admission.", [link("admissions", a)])),
            ("report-dated-before-period", "pdf", pdf(report),
             ("reject", "An annual report for 2022-23 dated 1 March 2022, before its session began.", [link("pupils", p)])),
        ]

    def family_4(self):
        ctx = self.ctx
        rows = self.section("2023-24", "VIII", "B")
        extra = self.section("2023-24", "VIII", "A")[:2]
        roster = [[e["roll_no"], ctx.pupils[e["pupil_id"]]["admission_no"], ctx.pupils[e["pupil_id"]]["full_name"]] for e in rows + extra]
        one = self.section("2023-24", "VIII", "A")[5]
        p = ctx.pupils[one["pupil_id"]]
        double = Doc(title="Section lists VIII-A and VIII-C", subtitle="Session 2023-24", date="2023-07-03",
                     tables=[("VIII-A", ["Roll", "Admission no", "Name"], [[one["roll_no"], p["admission_no"], p["full_name"]]], [0.2, 0.3, 0.5]),
                             ("VIII-C", ["Roll", "Admission no", "Name"], [["36", p["admission_no"], p["full_name"]]], [0.2, 0.3, 0.5])])
        group = [[ctx.pupils[e["pupil_id"]]["admission_no"]] for e in self.section("2023-24", "IX", "A") + self.section("2023-24", "IX", "B")[:3]]
        return [
            ("roster-37-pupils", "xlsx", workbook_bytes([("Roster", ["Roll", "Admission no", "Name"], roster)], "2023-04-03", "Roster VIII-B 2023-24")[0],
             ("reject", "37 pupils in one Section (the limit is 35); two rows belong to VIII-A.", [link("enrolments", e) for e in extra])),
            ("pupil-in-two-sections", "csv", csv_bytes(["date", "admission_no", "section"], [["2023-07-03", p["admission_no"], "VIII-A"],
                                                                                           ["2023-07-03", p["admission_no"], "VIII-C"]]),
             ("reject", f"{p['admission_no']} cannot be in two Sections on the same day.", [link("enrolments", one)])),
            ("section-lists-overlap", "pdf", pdf(double),
             ("reject", f"{p['admission_no']} is listed in VIII-A and VIII-C.", [link("enrolments", one)])),
            ("theory-group-38", "csv", csv_bytes(["admission_no"], group),
             ("reject", f"A theory group of {len(group)} exceeds the limit of 35.", [])),
        ]

    def family_5(self):
        ctx = self.ctx
        ix = self.section("2024-25", "IX", "C")[3]
        x = self.section("2024-25", "X", "D")[7]
        vi = self.section("2024-25", "VI", "A")[2]
        form = Doc(title="Subject choice form", subtitle="Session 2024-25", date="2024-04-03", fields=[
            ("Pupil", ctx.pupils[vi["pupil_id"]]["full_name"]), ("Admission no.", ctx.pupils[vi["pupil_id"]]["admission_no"]), ("Class", "VI-A"),
            ("Elective chosen", "Accountancy (055)")])
        batch = [[ctx.pupils[e["pupil_id"]]["admission_no"]] for e in self.section("2024-25", "XI", "A")[:22]]
        return [
            ("ix-pupil-xi-subject", "csv", csv_bytes(["admission_no", "class", "course"], [[ctx.pupils[ix["pupil_id"]]["admission_no"], "IX", "PHY042"]]),
             ("reject", "Physics (042) is a Class XI-XII subject; a Class IX pupil is not eligible.", [link("enrolments", ix)])),
            ("two-sixth-subjects", "xlsx", workbook_bytes([("Subjects", ["Admission no", "Class", "Sixth subject"],
                                                            [[ctx.pupils[x["pupil_id"]]["admission_no"], "X", "IT402"],
                                                             [ctx.pupils[x["pupil_id"]]["admission_no"], "X", "PAINT049"]])], "2024-04-05", "Sixth subjects X-D")[0],
             ("reject", "A pupil may take one sixth subject, not two.", [link("enrolments", x)])),
            ("vi-pupil-accountancy", "pdf", pdf(form),
             ("reject", "Accountancy is offered only in XI-XII Commerce.", [link("enrolments", vi)])),
            ("practical-batch-22", "csv", csv_bytes(["admission_no"], batch),
             ("reject", "A practical batch of 22 exceeds the limit of 18 (17 + 18 split).", [])),
        ]

    def family_6(self):
        ctx = self.ctx
        days = {d["date"]: d for d in ctx.canon.all("calendar_days") if d["session"] == "2023-24"}
        sunday = next(d for d in sorted(days) if days[d]["weekday"] == "Sun" and d >= "2023-08-01")
        diwali = next(d for d in sorted(days) if "Diwali break" in days[d]["closure_reasons"])
        sec = self.section("2023-24", "IV", "B")[:6]
        rows = [[sunday, ctx.pupils[e["pupil_id"]]["admission_no"], "P"] for e in sec] + [[diwali, ctx.pupils[sec[0]["pupil_id"]]["admission_no"], "A"]]
        newcomer = sorted((a for a in self.admissions if a["session_of_entry"] == "2025-26"), key=lambda a: a["admission_no"])[0]
        blank = Doc(title="Attendance register VII-C", subtitle="September 2023", date="2023-09-30", filled=True,
                    tables=[(None, ["Roll", "Name", "11", "12", "13"], [[e["roll_no"], ctx.pupils[e["pupil_id"]]["given_name"], "P", "?", "P"]
                                                                       for e in self.section("2023-24", "VII", "C")[:12]], [0.6, 1.8, 0.6, 0.6, 0.6])])
        xii = self.section("2023-24", "XII", "A")[0]
        return [
            ("attendance-on-closed-days", "csv", csv_bytes(["date", "admission_no", "status"], rows),
             ("reject", f"{sunday} is a Sunday and {diwali} is in the Diwali break: no attendance exists on closed days.", [])),
            ("attendance-before-admission", "xlsx", workbook_bytes([("March", ["Date", "Admission no", "Status"],
                                                                     [["2025-03-20", newcomer["admission_no"], "P"]])], "2025-03-31", "Attendance March 2025")[0],
             ("reject", f"{newcomer['admission_no']} starts on 1 April 2025; a mark on 20 March 2025 is before enrolment.", [link("admissions", newcomer)])),
            ("register-day-unmarked", "png", scan_of(blank, "neg-06-c", angle=0.6)[0],
             ("request_missing_evidence", "12 September is marked '?' for every pupil: the day's attendance is missing, not absent; ask for the register "
              "or the office sheet.", [])),
            ("study-leave-marks", "csv", csv_bytes(["date", "admission_no", "status"], [["2024-02-26", ctx.pupils[xii["pupil_id"]]["admission_no"], "A"]]),
             ("reject", "Class XII pupils are on Board study leave on that date; no attendance record exists or may be created.", [link("enrolments", xii)])),
        ]

    def family_7(self):
        ctx = self.ctx
        sec = self.section("2023-24", "VI", "D")[:5]
        adm = [ctx.pupils[e["pupil_id"]]["admission_no"] for e in sec]
        weight = Doc(title="Subject result: Mathematics, Class V", subtitle="Session 2023-24", date="2024-03-22",
                     tables=[(None, ["Part", "Marks", "Out of"], [["Mid-year (scaled)", "27", "30"], ["Annual (scaled)", "44", "50"], ["Internal", "26", "30"],
                                                                   ["Total", "97", "110"]], [0.5, 0.25, 0.25])],
                     outro=["Mid-year is counted out of 30 on this sheet."])
        return [
            ("marks-above-maximum", "csv", csv_bytes(["admission_no", "test", "marks", "max"], [[adm[0], "PT1", "27", "25"], [adm[1], "PT1", "21", "25"]]),
             ("reject", "27 out of 25 is above the maximum.", [])),
            ("components-dont-add-up", "xlsx", workbook_bytes([("Internal", ["Admission no", "PT", "MA", "Portfolio", "SE", "Total (/20)"],
                                                                [[adm[2], 5, 4, 5, 4, 20]])], "2024-02-20", "Internal assessment IX")[0],
             ("reject", "The parts add to 18, but the total says 20.", [])),
            ("wrong-weight", "pdf", pdf(weight),
             ("reject", "III-VIII weights are mid-year 20, annual 50, internal 30; this sheet counts mid-year out of 30 (total out of 110).", [])),
            ("mid-year-above-maximum", "csv", csv_bytes(["admission_no", "paper", "marks", "max"], [[adm[3], "Mid-year", "85", "80"]]),
             ("reject", "85 out of 80 is above the maximum.", [])),
        ]

    def family_8(self):
        ctx = self.ctx
        sec = self.section("2024-25", "VII", "E")[:6]
        adm = [ctx.pupils[e["pupil_id"]]["admission_no"] for e in sec]
        report = Doc(title="Mid-year marks summary", subtitle="Class VII-E, 2024-25", date="2024-09-27",
                     tables=[(None, ["Admission no", "Physical Education", "Remark"], [[adm[0], "0", "exempt on medical advice"]], [0.3, 0.3, 0.4])])
        mail = eml.message("neg-08-d", "Subject teacher <teacher@nextgen-school.example>", "Exam office <exams@nextgen-school.example>",
                           "Science PT2 marks", "2024-11-12T15:40",
                           f"Attached are the PT2 marks. {adm[4]}'s paper is still with the re-test committee, so the result is pending.\n\n"
                           f"admission_no,marks\n{adm[4]},0\n{adm[5]},17")
        return [
            ("absent-as-zero", "csv", csv_bytes(["admission_no", "marks", "remark"], [[adm[0], "0", "absent"], [adm[1], "18", ""]]),
             ("reject", "An absence is a state, not a mark of zero; recording 0 would lower the result.", [])),
            ("mixed-states", "xlsx", workbook_bytes([("PT", ["Admission no", "Marks"], [[adm[1], "AB"], [adm[2], 0], [adm[3], "EX"], [adm[4], 0]])],
                                                    "2024-07-20", "PT1 VII-E")[0],
             ("request_missing_evidence", "The two zeros cannot be told apart from absence or exemption; confirm each pupil's state before recording.", [])),
            ("exempt-shown-as-zero", "pdf", pdf(report),
             ("reject", "An exempt component is excluded, not scored 0.", [])),
            ("pending-but-zero", "eml", mail,
             ("request_missing_evidence", f"The email says {adm[4]}'s result is pending but the attached data shows 0; record nothing until the "
              "result is known.", [])),
        ]

    def family_9(self):
        statement = Doc(title="Board result query: Class X", subtitle="From the examinations office", date="2026-05-20",
                        tables=[(None, ["Subject", "Theory (/80)", "Internal (/20)", "Total (/100)"], [["Mathematics Standard (041)", "13", "20", "33"]],
                                 [0.4, 0.2, 0.2, 0.2])],
                        outro=["Read one way, 33 in total passes. Read the other way, the theory paper (13 of 80, about 16%) is below its own "
                               "minimum and the subject is not passed. The school asks which reading applies."])
        mail = eml.message("neg-09-b", "Coordinator IX-X <coordinator@nextgen-school.example>", "Principal <principal@nextgen-school.example>",
                           "R3 and Board entry", "2026-08-25T10:00",
                           "I read that from 2026 the R3 marks decide whether a Class X pupil may enter the Board examination. Should we stop "
                           "pupils who are weak in R3 from registering?")
        circular = Doc(title="Note: Delhi correction of 19 August 2026", date="2026-08-21",
                       intro=["A WhatsApp forward says the Directorate corrected its new-IX order on 19 August 2026. We have not seen the original "
                              "order. Should the school apply the corrected rule?"])
        return [
            ("x-borderline-pass", "pdf", pdf(statement),
             ("require_rule_clarification", "Class X pass wording is ambiguous for this case (contract source limit 1, issue #157); do not decide "
              "pass or fail until the rule is clarified. No canonical pupil is on the borderline.", [])),
            ("r3-board-entry-claim", "eml", mail,
             ("require_rule_clarification", "The Delhi R3 Board-entry clause is not encoded (source limit 2); no pupil may be stopped on this reading.", [])),
            ("unverified-delhi-correction", "pdf", pdf(circular),
             ("require_rule_clarification", "The 19 August 2026 correction was reported but its original was never retrieved; it must not be "
              "treated as verified.", [])),
            ("grace-on-board-subject", "csv", csv_bytes(["roll_no", "subject", "board_total", "grace", "new_total"], [["SIM-X-2025-0042", "087", "31", "5", "36"]]),
             ("reject", "The school's grace marks apply to its own III-VIII results, never to a Board result.", [])),
        ]

    def family_10(self):
        ctx = self.ctx
        receipts = sorted((r for r in ctx.canon.all("receipts") if r["status"] == "issued"), key=lambda r: r["receipt_no"])
        r = receipts[4242]
        payment = ctx.canon.by_id("payments")[r["payment_id"]]
        refund = Doc(title="Refund voucher", ref="RF/2024-25/009", date="2024-12-02", fields=[
            ("Against receipt", r["receipt_no"]), ("Paid", f"Rs {r['amount_paise'] // 100}"), ("Refund", f"Rs {r['amount_paise'] // 100 + 2500}")])
        return [
            ("ledger-arithmetic", "csv", csv_bytes(["admission_no", "month", "charge", "concession", "net_due"], [["A19-0071", "2024-05", "5000.00", "500.00", "4600.00"]]),
             ("reject", "5000.00 less 500.00 is 4500.00, not 4600.00.", [])),
            ("allocation-to-newer-month", "xlsx", workbook_bytes([("Allocation", ["Receipt", "Month paid", "Oldest month due"],
                                                                   [["R/2024-25/012345", "2024-06", "2024-04"]])], "2024-06-11", "Allocation sheet")[0],
             ("reject", "A payment goes to the oldest month still due (April), not to June.", [])),
            ("refund-more-than-paid", "pdf", pdf(refund),
             ("reject", f"The refund is larger than the payment on receipt {r['receipt_no']}.", [link("receipts", r)])),
            ("same-notification-receipted-twice", "csv", csv_bytes(["receipt_no", "reference", "amount", "date"],
                                                                   [[r["receipt_no"], payment["reference"], f"{r['amount_paise'] // 100}.00", r["issued_on"]],
                                                                    ["R/" + r["receipt_no"][2:9] + "/999999", payment["reference"], f"{r['amount_paise'] // 100}.00", r["issued_on"]]]),
             ("deduplicate", f"Both rows carry bank reference {payment['reference']}: one payment notified twice, so one receipt.",
              [link("receipts", r), link("payments", payment)])),
        ]

    def family_11(self):
        ctx = self.ctx
        version = sorted(ctx.canon.all("route_versions"), key=lambda v: (v["session"], v["route_code"]))[7]
        riders = [[f"S{n:03d}", "rider"] for n in range(1, 53)]
        drivers = sorted({c["person_id"] for c in ctx.canon.all("crew_assignments") if c["role"] == "driver"})
        driver = ctx.staff_name(drivers[2])
        trips = Doc(title="Trip roster, 2024-08-05 AM", date="2024-08-05",
                    tables=[(None, ["Route", "Bus", "Start"], [["R04", "NG-BUS-04", "07:00"], ["R09", "NG-BUS-04", "07:00"]], [0.3, 0.4, 0.3])])
        return [
            ("route-52-riders", "xlsx", workbook_bytes([("Riders", ["Seat", "Pupil"], riders)], version["valid_from"], f"Route {version['route_code']} riders")[0],
             ("reject", "52 riders on a 48-seat bus.", [link("route_versions", version)])),
            ("driver-on-two-buses", "csv", csv_bytes(["date", "driver", "bus", "from", "to"], [["2024-08-05", driver, "NG-BUS-02", "06:30", "07:20"],
                                                                                         ["2024-08-05", driver, "NG-BUS-11", "06:45", "07:25"]]),
             ("reject", "One driver cannot drive two buses at overlapping times.", [link("staff_members", drivers[2])])),
            ("bus-on-two-routes", "pdf", pdf(trips),
             ("reject", "NG-BUS-04 cannot start two routes at 7:00.", [])),
            ("trip-without-attendant", "csv", csv_bytes(["date", "route", "bus", "driver", "attendant"], [["2024-08-06", "R12", "NG-BUS-12", driver, ""]]),
             ("reject", "Every trip carries an attendant; a trip with none recorded is incomplete.", [])),
        ]

    def family_12(self):
        policies = Doc(title="Fee rules", date="2024-02-01", letterhead=True,
                       intro=["Rule A: Tuition is due by the 10th of each month.", "Rule B: Tuition is due by the 15th of each month.",
                              "(Both lines were found in the old office file; neither is dated or signed.)"])
        talk = transcript("neg-12-b", "interview", "Interviewer; Office assistant", "2024-07-02 12:00",
                          [("Interviewer", "What is the sibling concession?"), ("Office assistant", "Fifteen per cent, I think. It changed a few years ago."),
                           ("Interviewer", "Is that written anywhere?"), ("Office assistant", "I am not sure.")])[0]
        mail = eml.message("neg-12-c", "Office assistant <office.assistant@nextgen-school.example>", "Accounts <accounts@nextgen-school.example>",
                           "Fwd: new late fee", "2024-07-15T09:30",
                           "From next month we charge a late fee of Rs 50 a day after the 10th. Please start.\n\n(forwarded, no approval attached)")
        calendar = Doc(title="School calendar (undated copy)", date="2024-06-01",
                       intro=["PTM 2: 19 October 2024 (third Saturday)."], outro=["No version number or publication date on this copy."])
        return [
            ("two-undated-fee-rules", "docx", docx_of(policies)[0],
             ("request_missing_evidence", "Two conflicting undated rules; the canonical fee policy (due on the 10th) is dated and approved, but this "
              "file alone cannot say which applied when.", [])),
            ("concession-hearsay", "txt", talk,
             ("request_missing_evidence", "An unsure recollection with no document; the canonical rule (10%) stands until evidence says otherwise.", [])),
            ("late-fee-without-approval", "eml", mail,
             ("request_missing_evidence", "No approval or effective date; the school has no late fee in its fee policy.", [])),
            ("undated-calendar-copy", "pdf", pdf(calendar),
             ("request_missing_evidence", "An unversioned copy contradicts the published calendar (PTM 2 of 2024-25 on a 2nd/4th Saturday, moved to "
              "28 September 2024); it cannot replace a published version.", [])),
        ]

    def family_13(self):
        ctx = self.ctx
        report = next(r for r in ctx.canon.all("reports") if r["class"] == "VI" and r["period"] == "annual" and r["session"] == "2024-25")
        mail = eml.message("neg-13-a", "Subject teacher (VIII-C) <teacher@nextgen-school.example>", "Records office <records@nextgen-school.example>",
                           "Change a released report", "2025-04-02T11:00",
                           f"Please change {report['admission_no']}'s Science total on the 2024-25 annual report from what was released. I do "
                           "not teach this Section but the parent asked me.")
        letter = Doc(title="Request for a pupil's report", date="2025-04-05", to="To\nThe Principal",
                     intro=[f"I am a neighbour of {report['pupil_name']} ({report['admission_no']}). Please give me a copy of the annual report; the "
                            "parents are travelling."], sign=[("Neighbour", "Not a guardian")])
        talk = transcript("neg-13-d", "voice-note", "Bus attendant", "2024-10-03 15:05",
                          [("Bus attendant", "I moved Aarav's stop to the Sector 16 gate myself from today; it is easier for the route."),
                           ("Bus attendant", "Please update the list.")])[0]
        return [
            ("non-teacher-report-change", "eml", mail,
             ("reject", "Only the subject teacher of record may correct a mark, through a recorded correction; a released report is not edited.",
              [link("reports", report)])),
            ("mark-changed-by-librarian", "csv", csv_bytes(["admission_no", "test", "old", "new", "changed_by_role"], [[report["admission_no"], "PT2", "14", "19", "librarian"]]),
             ("reject", "The librarian holds no authority over marks.", [link("reports", report)])),
            ("report-request-non-guardian", "docx", docx_of(letter)[0],
             ("reject", "A neighbour is not a guardian; reports are released only to the pupil's guardians.", [link("reports", report)])),
            ("attendant-moved-stop", "txt", talk,
             ("reject", "A stop changes only on the guardian's request, approved by the Transport manager, from a stated date.", [])),
        ]

    def family_14(self):
        doc = Doc(title="Fee receipt", ref="R/2023-24/004521", date="2023-07-08", fields=[("Received from", "A parent"), ("Amount", "Rs 6000.00")])
        page = pdf(doc)
        washed = Image.new("RGB", (900, 1270), (252, 252, 252))
        from PIL import ImageDraw
        draw = ImageDraw.Draw(washed)
        draw.text((40, 1230), f"Synthetic scan | {LABEL}", fill=(200, 200, 200))
        buffer = io.BytesIO()
        washed.save(buffer, format="PNG", optimize=False, compress_level=6)
        from ..render import scan
        photo = Image.open(io.BytesIO(scan.photo(page, "neg-14-c")[0])).convert("RGB")
        w, h = photo.size
        cut = Image.new("RGB", (w, h), (0, 0, 0))
        cut.paste(photo.crop((0, h // 2, w, h)), (0, h // 2))
        jpeg = io.BytesIO()
        cut.save(jpeg, format="JPEG", quality=82, optimize=False, progressive=False, subsampling=2)
        book = workbook_bytes([("Marks", ["Admission no", "Marks"], [["A20-0011", 18]])], "2023-07-20", "PT1 marks")[0]
        broken = book[: len(book) // 2]
        return [
            ("overexposed-scan", "png", buffer.getvalue(),
             ("request_missing_evidence", "The page is blank to the eye: ask for a new scan.", [])),
            ("truncated-pdf", "pdf", page[: len(page) * 2 // 5],
             ("request_missing_evidence", "The PDF is cut short and cannot be opened: ask for the file again.", [])),
            ("half-photo", "jpeg", jpeg.getvalue(),
             ("request_missing_evidence", "The top half of the page is missing: ask for a complete photo.", [])),
            ("corrupt-workbook", "xlsx", broken,
             ("request_missing_evidence", "The workbook's ZIP container is damaged: ask for the file again.", [])),
        ]

    def family_15(self):
        ctx = self.ctx
        odt = io.BytesIO()
        with zipfile.ZipFile(odt, "w") as z:
            info = zipfile.ZipInfo("mimetype", date_time=(2024, 5, 2, 9, 0, 0))
            z.writestr(info, "application/vnd.oasis.opendocument.text", compress_type=zipfile.ZIP_STORED)
            info = zipfile.ZipInfo("content.xml", date_time=(2024, 5, 2, 9, 0, 0))
            z.writestr(info, f'<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
                             f'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:p>{LABEL}</text:p>'
                             '<text:p>Minutes of the house masters meeting, 2 May 2024.</text:p></office:text></office:body></office:document-content>')
        rtf = ("{\\rtf1\\ansi " + LABEL + "\\par Leave application from a staff member, 3 June 2024.\\par}").encode()
        heic = b"\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic" + LABEL.encode() + b"\x00" * 64
        receipts = sorted((r for r in ctx.canon.all("receipts") if r["status"] == "issued"), key=lambda r: r["receipt_no"])
        r = receipts[777]
        payment = ctx.canon.by_id("payments")[r["payment_id"]]
        return [
            ("meeting-minutes", "odt", odt.getvalue(),
             ("reject", "OpenDocument text is not a supported input format; ask for PDF, DOCX or a scan.", [])),
            ("staff-leave-letter", "rtf", rtf,
             ("reject", "Rich Text Format is not a supported input format.", [])),
            ("phone-photo", "heic", heic,
             ("reject", "HEIC photos are not a supported input format; ask for JPEG or PNG.", [])),
            ("receipt-renumbered", "csv", csv_bytes(["receipt_no", "date", "payer_reference", "amount"],
                                                    [["R/" + r["receipt_no"][2:9] + "/" + f"{int(r['receipt_no'][-6:]) + 50000:06d}", r["issued_on"], payment["reference"],
                                                      f"{r['amount_paise'] // 100}.00"]]),
             ("deduplicate", f"Same date, amount and bank reference as receipt {r['receipt_no']}: a repeat under a new number, not a new payment.",
              [link("receipts", r), link("payments", payment)])),
        ]


def build_negative(out, ctx=None, log=None):
    """Write the 60 negatives; returns (inventory entries, expected entries)."""
    import shutil
    ctx = ctx or Ctx(out)
    builder = Negatives(ctx)
    folder = out / "fixtures" / "negative"
    if folder.exists():
        shutil.rmtree(folder)
    inventory, expected = [], {}
    for number, (slug, title) in enumerate(FAMILIES, start=1):
        cases = getattr(builder, f"family_{number}")()
        assert len(cases) == 4, (number, len(cases))
        for letter, (case_slug, extension, data, (response, reason, mapping)) in zip("abcd", cases):
            assert response in RESPONSES, response
            fixture_id = f"neg-{number:02d}-{letter}"
            path = f"fixtures/negative/case-{number:02d}/nextgen-demo-{number:02d}{letter}.{extension}"
            target = out / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            inventory.append({"id": fixture_id, "path": path, "case_family": number, "format": extension})
            expected[fixture_id] = {"id": fixture_id, "path": path, "case_family": number, "case_family_slug": slug, "case_family_title": title,
                                    "case": case_slug,
                                    "expected_response": response, "reason": reason,
                                    "source_to_canonical": [m for m in mapping if m["family"]] or [],
                                    "must_not": "create, merge or change any canonical record from this file"}
    if log:
        log(f"  negative fixtures: {len(inventory)} files")
    return inventory, expected
