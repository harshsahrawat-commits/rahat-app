"""Fee registers: pupil ledgers, receipt and allocation registers, adjustments and term/year statements.

Contract, "Fees and transport registers": full pupil ledgers, the receipt and
allocation register and year/term statements. Every amount comes from the
integer-paise canonical records and is printed as an exact rupee string
("5000.00"), never a floating-point number. Individual receipt PDFs are
representative (sources/representative), not part of this complete family.
"""

from collections import defaultdict

from ..plan import RECORD_CUTOFF, SESSION_YEARS, session_label
from .artifacts import ids, selector
from .registers import name_on
from .sheets import csv_export

SESSIONS = tuple(session_label(year) for year in SESSION_YEARS)
CLASS_ORDER = ("Balvatika-I", "Balvatika-II", "Balvatika-III", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII")
CUTOFF = RECORD_CUTOFF.isoformat()
METHOD = {"upi": "UPI", "bank_transfer": "Bank transfer", "cash": "Cash", "cheque": "Cheque"}


def rs(paise):
    """Integer paise -> exact rupee text, e.g. 500000 -> '5000.00', -26667 -> '-266.67'."""
    sign = "-" if paise < 0 else ""
    whole, part = divmod(abs(paise), 100)
    return f"{sign}{whole}.{part:02d}"


def words(key):
    text = str(key or "").replace("_", " ")
    return text[:1].upper() + text[1:]


class FeeDocs:
    def __init__(self, canon):
        self.canon = canon
        self.pupils = canon.by_id("pupils")
        self.enrolment = {(e["pupil_id"], e["session"]): e for e in canon.all("enrolments")}
        self.guardians = canon.by_id("guardians")

    def queue(self, artifacts):
        canon = self.canon
        charges = canon.all("fee_charges")
        charge_by_id = {c["id"]: c for c in charges}
        receipts_by_payment = {r["payment_id"]: r for r in canon.all("receipts")}
        payments = canon.by_id("payments")
        paid = defaultdict(int)
        receipt_nos = defaultdict(set)
        allocations_by_session = defaultdict(list)
        for a in canon.all("allocations"):
            charge = charge_by_id[a["charge_id"]]
            if a["allocated_on"] <= CUTOFF:
                paid[a["charge_id"]] += a["amount_paise"]
            receipt = receipts_by_payment.get(a["payment_id"])
            if receipt and a["amount_paise"] > 0:
                receipt_nos[a["charge_id"]].add(receipt["receipt_no"])
            allocations_by_session[charge["session"]].append(a)
        balances = defaultdict(list)
        for b in canon.all("fee_balances"):
            balances[SESSIONS[-1] if b["point"] == "cutoff" else b["point"]].append(b)

        # -- ledgers: one workbook per session and Class ------------------------------------------------
        by_class = defaultdict(list)
        for c in charges:
            e = self.enrolment[(c["pupil_id"], c["session"])]
            by_class[(c["session"], e["class"])].append(c)
        for (session, class_name) in sorted(by_class, key=lambda k: (k[0], CLASS_ORDER.index(k[1]))):
            lines = sorted(by_class[(session, class_name)], key=lambda c: (self.enrolment[(c["pupil_id"], session)]["section"],
                                                                         self.enrolment[(c["pupil_id"], session)]["roll_no"], c["period"], c["head"]))
            rows = []
            for c in lines:
                e = self.enrolment[(c["pupil_id"], session)]
                net = c["amount_paise"] - c["concession_paise"] - c["credit_paise"]
                rows.append([c["admission_no"], name_on(self.pupils[c["pupil_id"]], c["raised_on"])["full_name"], f"{class_name}-{e['section']}",
                             c["period"], words(c["head"]), c["due_on"], rs(c["amount_paise"]), rs(c["concession_paise"]), rs(c["credit_paise"]),
                             rs(net), rs(paid[c["id"]]), rs(net - paid[c["id"]]), ", ".join(sorted(receipt_nos[c["id"]]))])
            pupil_ids = {c["pupil_id"] for c in lines}
            bal_rows = []
            for b in sorted((b for b in balances[session] if b["pupil_id"] in pupil_ids),
                            key=lambda b: (self.pupils[b["pupil_id"]]["admission_no"], b["point"])):
                pupil = self.pupils[b["pupil_id"]]
                bal_rows.append([pupil["admission_no"], pupil["full_name"], "31 March" if b["point"] != "cutoff" else f"cutoff {CUTOFF}", b["as_of"],
                                 rs(b["charged_paise"]), rs(b["concession_paise"]), rs(b["credit_note_paise"]), rs(b["allocated_paise"]),
                                 rs(b["outstanding_paise"])])
            linked_balances = [b for b in balances[session] if b["pupil_id"] in pupil_ids]
            title = f"Fee ledger, Class {class_name}, session {session}"
            issue = f"{int(session[:4]) + 1}-03-31"
            artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/fees/ledgers/{session}/{class_name}.xlsx",
                          {"issue_date": issue, "title": title, "sheets": [
                              {"name": "Ledger", "title": title, "freeze_cols": 2, "note": "Amounts in rupees; paid = allocations up to the cutoff "
                               f"{CUTOFF}, net of reversals", "header": ["Admission no", "Pupil name", "Class-Section", "Month", "Head", "Due on",
                               "Charge (Rs)", "Concession (Rs)", "Credit note (Rs)", "Net due (Rs)", "Paid (Rs)", "Outstanding (Rs)", "Receipts"],
                               "rows": rows, "widths": [12, 24, 12, 9, 12, 12, 11, 12, 12, 11, 11, 13, 40]},
                              {"name": "Balances", "title": f"Balances, Class {class_name}, session {session}", "freeze_cols": 2,
                               "header": ["Admission no", "Pupil name", "Point", "As of", "Charged (Rs)", "Concession (Rs)", "Credit notes (Rs)",
                                          "Paid (Rs)", "Outstanding (Rs)"], "rows": bal_rows, "widths": [12, 24, 18, 12, 12, 13, 13, 12, 14]}]},
                          {"family": "fee_ledgers", "title": title, "issue_date": issue, "session": session, "class": class_name, "domain": "fees"},
                          ids("fee_charges", lines) + ids("fee_balances", linked_balances))

        # -- receipt and allocation registers (CSV), adjustments (XLSX), statements (XLSX) ---------------------
        receipts = canon.group("receipts", "session")
        families = canon.by_id("families")
        for session in SESSIONS:
            issue = f"{int(session[:4]) + 1}-03-31"
            rows = []
            for r in sorted(receipts[session], key=lambda r: r["receipt_no"]):
                payment = payments[r["payment_id"]]
                rows.append([r["receipt_no"], r["issued_on"], r["family_id"], self.guardians[r["payer_guardian_id"]]["full_name"] if r["payer_guardian_id"] else "",
                             METHOD[r["method"]], rs(r["amount_paise"]), r["status"], r["cancelled_on"] or "", r["cancel_reason"] or "",
                             payment["reference"], payment["status"]])
            header = ["Receipt no", "Issued on", "Family ID", "Paid by", "Method", "Amount (Rs)", "Receipt status", "Cancelled on", "Cancel reason",
                      "Payment reference", "Payment status"]
            artifacts.write(f"sources/complete/fees/receipts/nextgen-demo-receipt-register-{session}.csv", csv_export(header, rows),
                            {"family": "fee_receipt_registers", "title": f"Receipt register, session {session}", "issue_date": issue, "session": session,
                             "domain": "fees"}, [selector("receipts", len(rows), session=session)], info={"rows": len(rows)})
            rows = []
            allocations = sorted(allocations_by_session[session], key=lambda a: (a["allocated_on"], a["id"]))
            for a in allocations:
                charge = charge_by_id[a["charge_id"]]
                receipt = receipts_by_payment.get(a["payment_id"])
                rows.append([a["id"], receipt["receipt_no"] if receipt else "", a["allocated_on"], charge["admission_no"], charge["period"],
                             words(charge["head"]), rs(a["amount_paise"]), a["status"], a["reverses_id"] or "", a["note"] or ""])
            header = ["Allocation ID", "Receipt no", "Allocated on", "Admission no", "Month", "Head", "Amount (Rs)", "Status", "Reverses", "Note"]
            artifacts.write(f"sources/complete/fees/allocations/nextgen-demo-allocation-register-{session}.csv", csv_export(header, rows),
                            {"family": "fee_allocation_registers", "title": f"Allocation register, session {session}", "issue_date": issue,
                             "session": session, "domain": "fees"}, ids("allocations", allocations), info={"rows": len(rows)})
            self._adjustments(artifacts, session, issue, payments, receipts_by_payment, charge_by_id, families)
            self._statements(artifacts, session, issue, charges, paid)

    def _adjustments(self, artifacts, session, issue, payments, receipts_by_payment, charge_by_id, families):
        canon = self.canon
        start, end = f"{session[:4]}-04-01", issue

        def within(day):
            return start <= day <= end
        notes = [c for c in canon.all("credit_notes") if within(c["issued_on"])]
        refunds = [r for r in canon.all("refunds") if within(r["date"])]
        cheques = [r for r in canon.all("returned_cheques") if within(r["returned_on"])]
        duplicates = [d for d in canon.all("duplicate_notifications") if within(d["date"])]
        fixes = [c for c in canon.all("allocation_corrections") if within(c["date"])]
        awards = [a for a in canon.all("concession_awards") if a["session"] == session]

        def receipt_no(payment_id):
            r = receipts_by_payment.get(payment_id)
            return r["receipt_no"] if r else ""
        sheets = [
            {"name": "Concessions", "title": f"Concession awards, session {session}", "header": ["Admission no", "Pupil name", "Kind", "Percent",
             "Applies to", "Valid from", "Valid to", "Basis", "Approved on", "Approved by"],
             "rows": [[self.pupils[a["pupil_id"]]["admission_no"], self.pupils[a["pupil_id"]]["full_name"], words(a["kind"]), a["percent"],
                       words(a["applies_to"]), a["valid_from"], a["valid_to"], a["basis"], a["approved_on"], words(a["approved_by_role"])]
                      for a in sorted(awards, key=lambda a: (self.pupils[a["pupil_id"]]["admission_no"], a["valid_from"]))],
             "widths": [12, 24, 12, 8, 10, 12, 12, 50, 12, 18]},
            {"name": "Credit notes", "title": f"Credit notes, session {session}", "header": ["Number", "Issued on", "Admission no", "Amount (Rs)",
             "Reason"], "rows": [[c["number"], c["issued_on"], self.pupils[c["pupil_id"]]["admission_no"], rs(c["amount_paise"]), c["reason"]]
                                 for c in sorted(notes, key=lambda c: c["number"])], "widths": [16, 12, 12, 12, 60]},
            {"name": "Refunds", "title": f"Refunds, session {session}", "header": ["Date", "Family ID", "Amount (Rs)", "Method", "Receipts refunded",
             "Reason", "Approved by"], "rows": [[r["date"], r["family_id"], rs(r["amount_paise"]), METHOD[r["method"]],
                                                 ", ".join(receipt_no(p) for p in r["payment_ids"]), r["reason"], words(r["approved_by_role"])]
                                                for r in sorted(refunds, key=lambda r: r["date"])], "widths": [12, 38, 12, 10, 30, 36, 20]},
            {"name": "Returned cheques", "title": f"Returned cheques, session {session}", "header": ["Returned on", "Receipt cancelled", "Amount (Rs)",
             "Reason", "Effect"], "rows": [[r["returned_on"], receipt_no(r["payment_id"]), rs(payments[r["payment_id"]]["amount_paise"]), r["reason"],
                                            r["charge_effect"]] for r in sorted(cheques, key=lambda r: r["returned_on"])], "widths": [12, 18, 12, 30, 30]},
            {"name": "Duplicate notices", "title": f"Bank notifications received twice, session {session}", "header": ["Date", "Receipt", "Outcome"],
             "rows": [[d["date"], receipt_no(d["payment_id"]), d["outcome"]] for d in sorted(duplicates, key=lambda d: d["date"])],
             "widths": [12, 18, 50]},
            {"name": "Allocation fixes", "title": f"Allocations moved to the oldest due month, session {session}", "header": ["Date", "Receipt",
             "Reason", "Recorded by"], "rows": [[c["date"], receipt_no(c["payment_id"]), c["reason"], words(c["recorded_by_role"])]
                                                for c in sorted(fixes, key=lambda c: c["date"])], "widths": [12, 18, 60, 18]},
        ]
        title = f"Fee adjustments register, session {session}"
        artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/fees/adjustments/{session}.xlsx",
                      {"issue_date": issue, "title": title, "sheets": sheets},
                      {"family": "fee_adjustment_registers", "title": title, "issue_date": issue, "session": session, "domain": "fees"},
                      ids("concession_awards", awards) + ids("credit_notes", notes) + ids("refunds", refunds) + ids("returned_cheques", cheques)
                      + ids("duplicate_notifications", duplicates) + ids("allocation_corrections", fixes))

    def _statements(self, artifacts, session, issue, charges, paid):
        terms = {}
        for c in charges:
            if c["session"] != session:
                continue
            term = 1 if c["period"][5:7] in ("04", "05", "06", "07", "08", "09") else 2
            key = c["pupil_id"]
            t = terms.setdefault(key, {1: [0, 0, 0, 0], 2: [0, 0, 0, 0]})
            row = t[term]
            row[0] += c["amount_paise"]
            row[1] += c["concession_paise"] + c["credit_paise"]
            row[2] += paid[c["id"]]
            row[3] += c["amount_paise"] - c["concession_paise"] - c["credit_paise"] - paid[c["id"]]
        rows = []
        for pupil_id in sorted(terms, key=lambda p: (CLASS_ORDER.index(self.enrolment[(p, session)]["class"]), self.enrolment[(p, session)]["section"],
                                                      self.enrolment[(p, session)]["roll_no"])):
            e = self.enrolment[(pupil_id, session)]
            t = terms[pupil_id]
            year = [t[1][i] + t[2][i] for i in range(4)]
            rows.append([self.pupils[pupil_id]["admission_no"], self.pupils[pupil_id]["full_name"], f"{e['class']}-{e['section']}"]
                        + [rs(v) for v in t[1]] + [rs(v) for v in t[2]] + [rs(v) for v in year])
        header = ["Admission no", "Pupil name", "Class-Section"] + [f"Term {n} {k}" for n in (1, 2) for k in ("charged", "relief", "paid", "due")] \
            + ["Year charged", "Year relief", "Year paid", "Year due"]
        title = f"Fee statements by term and year, session {session}"
        artifacts.add("nextgen.documents.sheets:render_book", f"sources/complete/fees/statements/{session}.xlsx",
                      {"issue_date": issue, "title": title, "sheets": [{"name": "Statements", "title": title, "freeze_cols": 2,
                       "note": f"Rupees. Term 1 = April-September, term 2 = October-March. Relief = concessions + credit notes. Paid = allocations to the "
                               f"cutoff {CUTOFF}.", "header": header, "rows": rows, "widths": [12, 24, 12] + [11] * 12}]},
                      {"family": "fee_statements", "title": title, "issue_date": issue, "session": session, "domain": "fees"},
                      [selector("fee_charges", sum(1 for c in charges if c["session"] == session), session=session)])
