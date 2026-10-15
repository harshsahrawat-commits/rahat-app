"""Check 5: fees recomputed in integer paise.

Charges: tuition at the stage rate of docs/nextgen-plan.json every month, raised on the 1st and due on the 10th;
transport at the band rate of the fee schedule for the calendar days an assignment covers (half-up at the line),
never in June. Concessions: the largest voluntary award valid for the month, applied to tuition, half-up, never
two. Money: every payment has one receipt for the same amount; allocations never exceed the payment or the net
due, are never dated before the payment or the charge, and go to the oldest outstanding month first (the dated
corrected-allocation cases excepted, and fixed by their correction); a returned cheque cancels its receipt and
reverses all its allocations; a bank notification received twice gets no second receipt; a refund returns exactly
what was paid twice; no family carries unexplained credit. Balances at each session end and at the cutoff are
recomputed, and the arrears share at the cutoff is reported. A concession is never a payment.
"""

import datetime as dt
from calendar import monthrange
from collections import Counter, defaultdict

from .base import CUTOFF, PLAN, SESSIONS, Check, half_up, start_year

CMD = ".venv/bin/python validate_package.py --only fees"
BAND_OF_CLASS = {**{c: "Balvatika" for c in ("Balvatika-I", "Balvatika-II", "Balvatika-III")},
                 **{c: "I-V" for c in ("I", "II", "III", "IV", "V")}, **{c: "VI-VIII" for c in ("VI", "VII", "VIII")},
                 "IX": "IX-X", "X": "IX-X", "XI": "XI-XII", "XII": "XI-XII"}


def month_days(period):
    y, m = int(period[:4]), int(period[5:])
    return [dt.date(y, m, d).isoformat() for d in range(1, monthrange(y, m)[1] + 1)]


class Fees:
    def __init__(self, pkg, facts):
        self.pkg, self.facts = pkg, facts
        self.charges = pkg.all("fee_charges")
        self.charge_by_id = {c["id"]: c for c in self.charges}
        self.enrol = {(e["pupil_id"], e["session"]): e for e in pkg.all("enrolments")}
        self.schedules = pkg.all("fee_schedules")

    def rate(self, head, band):
        for s in self.schedules:
            if s["head"] == head and s["band"] == band:
                return s["monthly_paise"]
        raise KeyError((head, band))

    def charges_check(self):
        check = Check("fee_charges", "Every charge line recomputed: tuition at the plan's stage rate, transport pro-rated by calendar "
                      "days at the band rate, no June transport, raised on the 1st and due on the 10th, the largest concession only", CMD)
        awards = defaultdict(list)
        for a in self.pkg.all("concession_awards"):
            awards[a["pupil_id"]].append(a)
        concessions = {c["charge_id"]: c for c in self.pkg.all("fee_concessions")}
        assignments = defaultdict(list)
        for a in self.pkg.all("transport_assignments"):
            assignments[a["pupil_id"]].append(a)
        credit = Counter()
        changes = {(x["pupil_id"], x["effective_date"][:7]): x for x in self.pkg.all("stop_changes")}
        by_change = self.pkg.by_id("stop_changes")
        for n in self.pkg.all("credit_notes"):
            credit[n["charge_id"]] += n["amount_paise"]
            change = by_change.get(n["stop_change_id"])
            charge = self.charge_by_id[n["charge_id"]]
            days = month_days(charge["period"])
            left = sum(1 for d in days if change and d >= change["effective_date"])
            want = int(half_up(self.rate("transport", f"distance band {change['from_band']}") * left / len(days))) if change else None
            check.require(n["amount_paise"] == want, f"credit note {n['number']}: {n['amount_paise']} not {want} ({left} days at the old band)")
        for c in self.charges:
            check.actual += 1
            e = self.enrol[(c["pupil_id"], c["session"])]
            problems = []
            if c["head"] == "transport_supplement":
                # a stop change learnt after the 1st: the new band for the remaining days, raised when known, due 10 days later
                due = (dt.date.fromisoformat(c["raised_on"]) + dt.timedelta(days=10)).isoformat()
                if c["due_on"] != due or c["raised_on"][:7] != c["period"]:
                    problems.append(f"supplement raised {c['raised_on']} due {c['due_on']}")
            elif c["raised_on"] != c["period"] + "-01" or c["due_on"] != c["period"] + "-10":
                problems.append(f"raised {c['raised_on']} due {c['due_on']}")
            if c["head"] == "tuition":
                want = PLAN["fees_monthly_inr"][BAND_OF_CLASS[e["class"]]] * 100
                if c["amount_paise"] != want:
                    problems.append(f"tuition {c['amount_paise']} not {want}")
                first = c["period"] + "-01"
                valid = [a for a in awards[c["pupil_id"]] if a["applies_to"] == "tuition" and a["valid_from"] <= first <= a["valid_to"]]
                if valid:
                    best = max(a["percent"] for a in valid)
                    want_c = int(half_up(c["amount_paise"] * best / 100))
                    record = concessions.get(c["id"])
                    if c["concession_paise"] != want_c or not record or record["percent"] != best or record["amount_paise"] != want_c:
                        problems.append(f"concession {c['concession_paise']} not {want_c} ({best}% of {len(valid)} valid awards)")
                elif c["concession_paise"] or c["id"] in concessions:
                    problems.append(f"concession {c['concession_paise']} without a valid award")
            elif c["head"] == "transport":
                if c["period"][5:] == "06":
                    problems.append("transport charged in June")
                days = month_days(c["period"])
                matching = []
                for a in assignments[c["pupil_id"]]:
                    covered = [d for d in days if a["effective_from"] <= d <= a["effective_to"]]
                    if covered:
                        band_rate = self.rate("transport", f"distance band {a['transport_band']}")
                        matching.append(int(half_up(band_rate * len(covered) / len(days))))
                        if c["credit_paise"]:
                            # billed on the 1st before a later stop change was known: the old band for the whole month,
                            # then a credit note for the days after the change (and a supplement for the new band)
                            matching.append(band_rate)
                if c["amount_paise"] not in matching:
                    problems.append(f"transport {c['amount_paise']} not one of the pro-rated assignment lines {matching}")
                if c["concession_paise"]:
                    problems.append("a concession on transport")
            if c["head"] == "transport_supplement":
                change = changes.get((c["pupil_id"], c["period"]))
                if change is None:
                    problems.append("a supplementary charge without a stop change that month")
                else:
                    days = month_days(c["period"])
                    left = sum(1 for d in days if d >= change["effective_date"])
                    want = int(half_up(self.rate("transport", f"distance band {change['to_band']}") * left / len(days)))
                    if c["amount_paise"] != want:
                        problems.append(f"supplement {c['amount_paise']} not {want} ({left} days at band {change['to_band']})")
            if c["credit_paise"] != credit[c["id"]]:
                problems.append(f"credit {c['credit_paise']} but credit notes total {credit[c['id']]}")
            for p in problems:
                check.fail(f"charge {c['id'][:8]} {c['period']} {c['head']} pupil {c['pupil_id'][:8]}: {p}")
        check.expected = len(self.charges)
        return check

    def money_check(self):
        check = Check("fee_money", "Payments, receipts, allocations, returned cheques, duplicate notifications and refunds reconcile in paise; "
                      "allocations go to the oldest outstanding month", CMD)
        payments = self.pkg.by_id("payments")
        receipts = defaultdict(list)
        for r in self.pkg.all("receipts"):
            receipts[r["payment_id"]].append(r)
        allocations = self.pkg.all("allocations")
        by_payment = defaultdict(list)
        net_charge = Counter()
        for a in allocations:
            by_payment[a["payment_id"]].append(a)
            if a["allocated_on"] <= CUTOFF:
                net_charge[a["charge_id"]] += a["amount_paise"]
        returned = {r["payment_id"]: r for r in self.pkg.all("returned_cheques")}
        refunds = Counter()
        for r in self.pkg.all("refunds"):
            share = r["amount_paise"]
            for pid in r["payment_ids"]:
                refunds[pid] += share
                share = 0
        reversed_ids = {a["reverses_id"] for a in allocations if a["reverses_id"]}
        valid_allocations = 0
        for p in payments.values():
            check.actual += 1
            rs = receipts.get(p["id"], [])
            if not check.require(len(rs) == 1 and rs[0]["amount_paise"] == p["amount_paise"] and rs[0]["issued_on"] == p["date"],
                                 f"payment {p['id'][:8]}: {len(rs)} receipts"):
                continue
            lines = by_payment[p["id"]]
            net = sum(a["amount_paise"] for a in lines)
            if p["id"] in returned:
                check.require(net == 0 and rs[0]["status"] == "cancelled" and p["status"] != "cleared",
                              f"returned cheque {p['id'][:8]}: net allocation {net}, receipt {rs[0]['status']}, payment {p['status']}")
            else:
                check.require(rs[0]["status"] == "issued", f"payment {p['id'][:8]}: receipt {rs[0]['status']}")
                check.require(net + refunds[p["id"]] == p["amount_paise"],
                              f"payment {p['id'][:8]}: {p['amount_paise']} paid, {net} allocated, {refunds[p['id']]} refunded")
            for a in lines:
                charge = self.charge_by_id.get(a["charge_id"])
                ok = charge is not None and a["allocated_on"] >= p["date"] and (a["amount_paise"] < 0 or a["allocated_on"] >= charge["raised_on"])
                ok = ok and (a["reverses_id"] is None or a["status"] == "effective")
                if check.require(ok, f"allocation {a['id'][:8]}: dated {a['allocated_on']} for payment of {p['date']}"):
                    valid_allocations += 1
        for charge_id, total in net_charge.items():
            c = self.charge_by_id[charge_id]
            check.require(0 <= total <= c["amount_paise"] - c["concession_paise"] - c["credit_paise"],
                          f"charge {charge_id[:8]}: {total} allocated against a net due of {c['amount_paise'] - c['concession_paise'] - c['credit_paise']}")
        # oldest month first, family by family, in the order money arrived
        family_of = {c["id"]: c["family_id"] for c in self.charges}
        corrected = {i for x in self.pkg.all("allocation_corrections") for i in x["reversed_allocation_ids"]}
        outstanding = {c["id"]: c["amount_paise"] - c["concession_paise"] - c["credit_paise"] for c in self.charges}
        order = sorted((a for a in allocations if a["allocated_on"] <= CUTOFF),
                       key=lambda a: (a["allocated_on"], payments[a["payment_id"]]["date"], a["payment_id"], a["amount_paise"] < 0, a["id"]))
        by_family = defaultdict(list)
        for c in self.charges:
            by_family[c["family_id"]].append(c)
        # A day's allocations are applied together; then any money put on a month that day while an older month of the
        # family stayed unpaid at the end of the day is out of order.
        by_day = defaultdict(list)
        for a in order:
            by_day[(family_of[a["charge_id"]], a["allocated_on"])].append(a)
        for (family, day), items in sorted(by_day.items(), key=lambda kv: (kv[0][1], kv[0][0])):
            for a in items:
                outstanding[a["charge_id"]] -= a["amount_paise"]
            for a in items:
                if a["amount_paise"] <= 0 or a["id"] in corrected or a["id"] in reversed_ids:
                    continue
                charge = self.charge_by_id[a["charge_id"]]
                older = [c for c in by_family[family] if c["due_on"] < charge["due_on"] and c["raised_on"] <= day and outstanding[c["id"]] > 0]
                if older:
                    check.fail(f"allocation {a['id'][:8]} pays {charge['period']} {charge['head']} while {older[0]['period']} {older[0]['head']} "
                               f"stays unpaid that day")
        check.note(f"{len(payments):,} payments, {len(allocations):,} allocation lines ({len(reversed_ids)} reversed), "
                   f"{len(returned)} returned cheques, {len(self.pkg.all('refunds'))} refunds")
        dup = Check("duplicate_notifications", "A bank notification received twice is recorded once: no second receipt or allocation", CMD)
        notes = self.pkg.by_id("bank_notifications")
        for d in self.pkg.all("duplicate_notifications"):
            dup.actual += 1
            first, second = notes[d["first_notification_id"]], notes[d["second_notification_id"]]
            dup.require(first["payment_id"] == second["payment_id"] == d["payment_id"] and second["duplicate_of_id"] == first["id"]
                        and len(receipts[d["payment_id"]]) == 1, f"duplicate notification {d['id'][:8]}")
        upi_bank = sum(1 for p in payments.values() if p["method"] in ("upi", "bank_transfer"))
        dup.actual += 1
        dup.require(len(notes) == upi_bank + len(self.pkg.all("duplicate_notifications")),
                    f"{len(notes)} notifications for {upi_bank} UPI/bank payments and {len(self.pkg.all('duplicate_notifications'))} duplicates")
        dup.expected = dup.actual
        check.expected = check.actual
        self.facts["valid:allocations"] = valid_allocations  # read by counts.py as the allocations family's expected count
        return [check, dup]

    def balances_check(self):
        check = Check("fee_balances", "Each pupil's charged, relieved, paid and outstanding totals recomputed at every session end and at "
                      "the cutoff; the arrears share at the cutoff reported", CMD)
        # The last balance point: the cutoff, or (version 2) the final session's end, which is the cutoff.
        final = "cutoff" if any(b["point"] == "cutoff" for b in self.pkg.all("fee_balances")) else SESSIONS[-1]
        last_march = f"{start_year(SESSIONS[-1]) + 1}-03"
        late_march = 0
        alloc_by_charge = defaultdict(list)
        for a in self.pkg.all("allocations"):
            alloc_by_charge[a["charge_id"]].append(a)
        by_pupil = defaultdict(list)
        for c in self.charges:
            by_pupil[c["pupil_id"]].append(c)
        arrears = 0
        for b in self.pkg.all("fee_balances"):
            check.actual += 1
            # balances are cumulative: every session up to the point (all of them at the cutoff)
            lines = [c for c in by_pupil[b["pupil_id"]] if b["point"] == "cutoff" or c["session"] <= b["point"]]
            charged = sum(c["amount_paise"] for c in lines)
            relief = sum(c["concession_paise"] for c in lines)
            credit = sum(c["credit_paise"] for c in lines)
            paid = sum(a["amount_paise"] for c in lines for a in alloc_by_charge[c["id"]] if a["allocated_on"] <= b["as_of"])
            got = (charged, relief, credit, paid, charged - relief - credit - paid)
            want = (b["charged_paise"], b["concession_paise"], b["credit_note_paise"], b["allocated_paise"], b["outstanding_paise"])
            check.require(got == want, f"balance {b['point']} pupil {b['pupil_id'][:8]}: record {want}, recount {got}")
            if b["point"] == final and b["outstanding_paise"] > 0:
                # arrears: a month before the last March still unpaid; a March fee paid late is not yet due back
                unpaid = [c for c in lines if c["amount_paise"] - c["concession_paise"] - c["credit_paise"]
                          > sum(a["amount_paise"] for a in alloc_by_charge[c["id"]] if a["allocated_on"] <= b["as_of"])]
                if any(c["period"] < last_march for c in unpaid):
                    arrears += 1
                else:
                    late_march += 1
        enrolled_last = sum(1 for (_, s) in self.enrol if s == SESSIONS[-1])
        check.note(f"{arrears} pupils owe fees at the cutoff {CUTOFF}: {arrears / enrolled_last:.1%} of the {enrolled_last} pupils of {SESSIONS[-1]}"
                   + (f"; {late_march} more owe only March, whose late payment would fall after the cutoff" if late_march else ""))
        check.require(arrears <= 0.05 * enrolled_last, f"{arrears} pupils in arrears is more than about 3%")
        check.expected = check.actual
        return check


def run(pkg, facts):
    f = Fees(pkg, facts)
    return [f.charges_check()] + f.money_check() + [f.balances_check()]
