"""Fees: charges, concessions, payments, receipts, allocations, credit notes, refunds and arrears.

Brief s7. Tuition is billed in twelve monthly lines raised on the 1st and due
on the 10th, at the flat stage rate; transport is billed by distance band for
the days a pupil's assignment covers, never in June, never before a service
starts or after it ends (X and XII stop at Board study leave). A stop change
known before the 1st is billed as two pro-rated lines; one requested later
gets a credit note for the old band and a supplementary charge for the new.
Voluntary concessions (10% for a younger sibling, 50% for a staff member's
child while the parent works at NextGen, 50% dated hardship awards) apply
to tuition, the largest one only, and are recorded per child. Amounts are
integer paise, rounded half-up at the line.

Payments are simulated family by family in date order: most families pay
monthly by the 10th, some quarterly or for the year in advance (held as
credit and adjusted as each month is raised); some pay late or in part.
Every payment gets a receipt; UPI and bank payments also get the bank's
notification. Each session has 2 returned cheques (allocations reversed,
receipt cancelled, paid again), 3 duplicate bank notifications (ignored: no
second receipt), 3 corrected allocations (a payment put on a later month,
moved to the oldest month), and one family paying twice by mistake
(refunded). About 3% of 2026-27 pupils still owe February and March at the
31 March 2027 cutoff. A concession is never a payment, and unpaid fees
never touch attendance, results or reports.
"""

import calendar as cal
import datetime as dt
from fractions import Fraction as F

from .assessment import half_up
from .ids import uid
from .lookup import guardian_links
from .plan import (CLASSES, FEE_BAND, LAST_SESSION_END, RECORD_CUTOFF, SESSION_YEARS, STAGE_OF, TRANSPORT_BAND_PAISE,
                   after_cutoff, monthly_fee_paise, session_label)
from .rng import stream

SIBLING, STAFF, HARDSHIP = 10, 50, 50
HARDSHIP_PER_SESSION = 25
RETURNED_CHEQUES, DUPLICATE_NOTIFICATIONS, CORRECTED_ALLOCATIONS, DOUBLE_PAYMENTS = 2, 3, 3, 1
ARREARS_SHARE = 0.03
METHODS = [("upi", 45), ("bank_transfer", 20), ("cash", 15), ("cheque", 20)]
PROFILES = [("monthly", 82), ("quarterly", 15), ("annual", 3)]
HEAD_ORDER = {"tuition": 0, "transport": 1, "transport_supplement": 2}


def session_of(date):
    return date.year if date.month >= 4 else date.year - 1


def months_of(year):
    return [(year + (1 if m < 4 else 0), m) for m in (4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3)]


def prorate(monthly, days, month_days):
    return half_up(F(monthly * days, month_days))


class Fees:
    def __init__(self, world, transport):
        self.world = world
        self.transport = transport
        self.schedule, self.awards = [], []
        self.charges, self.concessions, self.credit_notes = [], [], []
        self.payments, self.receipts, self.notifications, self.allocations = [], [], [], []
        self.refunds, self.returned_cheques, self.corrections, self.duplicates = [], [], [], []
        self.balances, self.statements = [], []
        self.charge_by_id = {}

    def build(self):
        self._schedule()
        self._awards()
        self._charges()
        self._simulate()
        self._number_receipts()
        self._balances()
        return self

    # -- schedule ------------------------------------------------------------------------------
    def _schedule(self):
        for band, inr in sorted({FEE_BAND[s]: monthly_fee_paise(c) // 100 for c in CLASSES for s in [STAGE_OF[c]]}.items()):
            self.schedule.append({"id": uid("fee_schedule", f"tuition:{band}"), "head": "tuition", "band": band,
                                  "monthly_paise": inr * 100, "instalments_a_session": 12, "due_day": 10,
                                  "valid_from": "2021-04-01", "valid_to": None,
                                  "basis": "fictional approved schedule; flat across the six sessions (brief s7)"})
        for band, paise in sorted(TRANSPORT_BAND_PAISE.items()):
            self.schedule.append({"id": uid("fee_schedule", f"transport:{band}"), "head": "transport", "band": f"distance band {band}",
                                  "monthly_paise": paise, "instalments_a_session": 11, "due_day": 10, "valid_from": "2021-04-01",
                                  "valid_to": None, "basis": "no transport fee for June; pro-rated by calendar days for part months"})

    # -- concession awards ---------------------------------------------------------------------------
    def _awards(self):
        pop, groups = self.world.population, self.world.groups
        staff_by_id = {p["id"]: p for p in self.world.staff["persons"]}
        self.award_index = {}
        for year in SESSION_YEARS:
            label = session_label(year)
            enrolled = pop.enrolled(year)
            by_family = {}
            for key in enrolled:
                by_family.setdefault(pop.pupils[key]["family_key"], []).append(key)
            for family, kids in sorted(by_family.items()):
                ordered = sorted(kids, key=lambda k: (pop.pupils[k]["date_of_birth"], k))
                for key in ordered[1:]:
                    self._award(key, year, "sibling", SIBLING, dt.date(year, 4, 1), dt.date(year + 1, 3, 31),
                                f"younger sibling of {pop.pupils[ordered[0]]['admission_no']} enrolled in {label}", "accounts_officer")
                guardians = pop.families[family]["guardian_keys"]
                for gkey in guardians:
                    guardian = pop.guardians[gkey]
                    if guardian["is_nextgen_staff"]:
                        person = staff_by_id[guardian["id"]]
                        start = max(dt.date(year, 4, 1), dt.date.fromisoformat(person["joined_on"]))
                        end = min(dt.date(year + 1, 3, 31), dt.date.fromisoformat(person["left_on"])) if person.get("left_on") else dt.date(year + 1, 3, 31)
                        if start <= end:
                            for key in kids:
                                self._award(key, year, "staff_child", STAFF, start, end,
                                            f"parent {person['employee_no']} employed at NextGen", "principal")
            rng = stream(f"fees:hardship:{year}")
            staff_kids = {a["pupil_key"] for a in self.awards if a["kind"] == "staff_child" and a["session"] == label}
            pool = [k for k in enrolled if k not in staff_kids]
            for key in rng.sample(pool, HARDSHIP_PER_SESSION):
                first = rng.choice([5, 6, 7, 8, 9, 10, 11])
                length = rng.randint(3, 6)
                start = dt.date(year, first, 1)
                last_month = first + length - 1
                end_year, end_month = (year + (1 if last_month > 12 else 0), (last_month - 1) % 12 + 1)
                end = dt.date(end_year, end_month, cal.monthrange(end_year, end_month)[1])
                self._award(key, year, "hardship", HARDSHIP, start, min(end, dt.date(year + 1, 3, 31)),
                            rng.choice(["loss of the main earner's job", "a parent's long hospital stay", "a business closed during the year"]),
                            "manager", approved_on=start - dt.timedelta(days=rng.randint(5, 20)),
                            evidence="the family's written application and supporting documents (fictional)")

    def _award(self, key, year, kind, percent, start, end, basis, approver, approved_on=None, evidence=None):
        pupil = self.world.population.pupils[key]
        record = {"id": uid("concession_award", f"{key}:{year}:{kind}"), "pupil_id": pupil["id"], "pupil_key": key,
                  "session": session_label(year), "kind": kind, "percent": percent, "applies_to": "tuition",
                  "valid_from": start.isoformat(), "valid_to": end.isoformat(), "basis": basis,
                  "approved_by_role": approver, "approved_on": (approved_on or dt.date(year, 3, 25)).isoformat(),
                  "evidence": evidence or ("family register" if kind == "sibling" else "staff appointment record"),
                  "voluntary_school_concession": True}
        self.awards.append(record)
        self.award_index.setdefault((key, year), []).append(record)

    def _best_award(self, key, year, month_start, month_end):
        applicable = [a for a in self.award_index.get((key, year), [])
                      if a["valid_from"] <= month_end.isoformat() and a["valid_to"] >= month_start.isoformat()]
        if not applicable:
            return None, []
        order = {"staff_child": 0, "hardship": 1, "sibling": 2}
        best = max(applicable, key=lambda a: (a["percent"], -order[a["kind"]]))
        return best, [a["id"] for a in applicable if a is not best]

    # -- charges ---------------------------------------------------------------------------------
    def _charge(self, key, year, head, period, raised, due, amount, basis, extra=None):
        pop = self.world.population
        pupil = pop.pupils[key]
        assignment = (extra or {}).get("assignment_id") or ""
        charge = {"id": uid("fee_charge", f"{key}:{period}:{head}:{raised.isoformat()}:{assignment}"), "pupil_id": pupil["id"], "pupil_key": key,
                  "family_key": pupil["family_key"], "family_id": pop.families[pupil["family_key"]]["id"],
                  "admission_no": pupil["admission_no"], "session": session_label(year), "head": head, "period": period,
                  "raised_on": raised.isoformat(), "due_on": due.isoformat(), "amount_paise": amount, "basis": basis,
                  "concession_paise": 0, "credit_paise": 0, **(extra or {})}
        self.charges.append(charge)
        self.charge_by_id[charge["id"]] = charge
        return charge

    def _charges(self):
        pop, groups = self.world.population, self.world.groups
        for year in SESSION_YEARS:
            for key in pop.enrolled(year):
                class_name = groups.enrolments[(key, year)]["class"]
                monthly = monthly_fee_paise(class_name)
                for y, m in months_of(year):
                    first, last = dt.date(y, m, 1), dt.date(y, m, cal.monthrange(y, m)[1])
                    charge = self._charge(key, year, "tuition", f"{y}-{m:02d}", first, dt.date(y, m, 10), monthly,
                                          f"tuition, {FEE_BAND[STAGE_OF[class_name]]} rate")
                    award, others = self._best_award(key, year, first, last)
                    if award:
                        amount = half_up(F(monthly * award["percent"], 100))
                        charge["concession_paise"] = amount
                        self.concessions.append({"id": uid("fee_concession", charge["id"]), "charge_id": charge["id"],
                                                 "pupil_id": charge["pupil_id"], "award_id": award["id"], "kind": award["kind"],
                                                 "percent": award["percent"], "amount_paise": amount,
                                                 "not_applied_award_ids": others,
                                                 "rule": "largest applicable voluntary concession; never stacked; half-up at the line"})
        self._transport_charges()

    def _transport_charges(self):
        changes = {c["old_assignment_id"]: c for c in self.transport.stop_changes}
        for a in sorted(self.transport.assignments, key=lambda a: a["id"]):
            year = int(a["session"][:4])
            if a["replaces_assignment_id"]:
                continue  # billed with the assignment it continues (below)
            follow = next((b for b in self.transport.assignments if b["replaces_assignment_id"] == a["id"]), None)
            change = changes.get(a["id"])
            spans = [(a, dt.date.fromisoformat(a["effective_from"]), dt.date.fromisoformat(a["effective_to"]))]
            if follow:
                spans.append((follow, dt.date.fromisoformat(follow["effective_from"]), dt.date.fromisoformat(follow["effective_to"])))
            for y, m in months_of(year):
                if m == 6:
                    continue
                first, last = dt.date(y, m, 1), dt.date(y, m, cal.monthrange(y, m)[1])
                days_in = last.day
                pieces = []
                for assignment, start, end in spans:
                    lo, hi = max(first, start), min(last, end)
                    if lo <= hi:
                        pieces.append((assignment, lo, hi))
                if not pieces:
                    continue
                key = a["pupil_key"]
                late_change = (change and len(pieces) == 2 and change["from_band"] != change["to_band"]
                               and dt.date.fromisoformat(change["requested_on"]) >= first)
                if late_change:
                    # Billed on the 1st at the old band for the whole month; the change came later.
                    old, new = pieces[0][0], pieces[1][0]
                    whole_hi = min(last, dt.date.fromisoformat(new["effective_to"]))
                    covered = (whole_hi - pieces[0][1]).days + 1
                    charge = self._charge(key, year, "transport", f"{y}-{m:02d}", first, dt.date(y, m, 10),
                                          prorate(old["monthly_fee_paise"], covered, days_in),
                                          f"transport, band {old['transport_band']}", {"assignment_id": old["id"]})
                    rest = (pieces[1][2] - pieces[1][1]).days + 1
                    requested = dt.date.fromisoformat(change["requested_on"])
                    credit = prorate(old["monthly_fee_paise"], rest, days_in)
                    charge["credit_paise"] = credit
                    self.credit_notes.append({"id": uid("credit_note", charge["id"]), "number": None, "charge_id": charge["id"],
                                              "pupil_id": charge["pupil_id"], "family_id": charge["family_id"],
                                              "family_key": charge["family_key"], "issued_on": requested.isoformat(),
                                              "amount_paise": credit, "reason": f"stop change from {change['effective_date']}: "
                                              f"band {old['transport_band']} not used for {rest} days",
                                              "stop_change_id": change["id"]})
                    self._charge(key, year, "transport_supplement", f"{y}-{m:02d}", requested, requested + dt.timedelta(days=10),
                                 prorate(new["monthly_fee_paise"], rest, days_in), f"transport, band {new['transport_band']}, "
                                 f"{rest} days from the stop change", {"assignment_id": new["id"], "stop_change_id": change["id"]})
                    continue
                for assignment, lo, hi in pieces:
                    days = (hi - lo).days + 1
                    amount = assignment["monthly_fee_paise"] if days == days_in else prorate(assignment["monthly_fee_paise"], days, days_in)
                    self._charge(key, year, "transport", f"{y}-{m:02d}", first, dt.date(y, m, 10), amount,
                                 f"transport, band {assignment['transport_band']}" + ("" if days == days_in else f", {days} of {days_in} days"),
                                 {"assignment_id": assignment["id"]})

    # -- payment simulation ------------------------------------------------------------------------
    def _simulate(self):
        pop = self.world.population
        by_family = {}
        for charge in self.charges:
            by_family.setdefault(charge["family_key"], []).append(charge)
        credit_by_family = {}
        for note in self.credit_notes:
            credit_by_family.setdefault(note["family_key"], []).append(note)
        self._plan_specials(by_family)
        for family in sorted(by_family):
            Ledger(self, family, sorted(by_family[family], key=self._charge_order), credit_by_family.get(family, [])).run()

    @staticmethod
    def _charge_order(charge):
        return (charge["due_on"], charge["admission_no"], HEAD_ORDER[charge["head"]], charge["id"])

    def _plan_specials(self, by_family):
        """Choose, per session, the families for each special case (fixed counts from the plan's table)."""
        pop = self.world.population
        self.special = {}
        self.profile = {}
        for family in sorted(by_family):
            self.profile[family] = stream(f"fees:profile:{family}").weighted([p for p, _ in PROFILES], [w for _, w in PROFILES])
        for year in SESSION_YEARS:
            label = session_label(year)
            rng = stream(f"fees:special:{year}")
            active = sorted({c["family_key"] for c in self.charges if c["session"] == label})
            monthly = [f for f in active if self.profile[f] == "monthly"]
            multi = [f for f in monthly if len({c["pupil_key"] for c in by_family[f] if c["session"] == label}) >= 1]
            chosen = set()

            def take(pool, count, kind, months):
                picks = rng.sample([f for f in pool if f not in chosen], count)
                for family in picks:
                    chosen.add(family)
                    y, m = rng.choice(months)
                    self.special.setdefault(family, []).append((kind, year, (y, m)))
            mid = [(year, m) for m in (5, 7, 8, 9, 10, 11)] + [(year + 1, 1)]
            take(monthly, RETURNED_CHEQUES, "returned_cheque", mid)
            take(monthly, DUPLICATE_NOTIFICATIONS, "duplicate_notification", mid)
            take(multi, CORRECTED_ALLOCATIONS, "corrected_allocation", [(year, m) for m in (5, 7, 8, 9, 10, 11)])
            take(monthly, DOUBLE_PAYMENTS, "double_payment", mid)
            if year == SESSION_YEARS[-1]:
                pupils = {c["pupil_key"] for c in self.charges if c["session"] == label}
                target = round(len(pupils) * ARREARS_SHARE)
                pool = [f for f in monthly if f not in chosen]
                rng.shuffle(pool)
                count = 0
                for family in pool:
                    if count >= target:
                        break
                    kids = {c["pupil_key"] for c in by_family[family] if c["session"] == label}
                    self.special.setdefault(family, []).append(("arrears", year, (year + 1, 2)))
                    chosen.add(family)
                    count += len(kids)

    # -- numbering and balances ---------------------------------------------------------------------
    def _number_receipts(self):
        counters = {}
        for receipt in sorted(self.receipts, key=lambda r: (r["issued_on"], r["payment_id"])):
            label = session_label(session_of(dt.date.fromisoformat(receipt["issued_on"])))
            counters[label] = counters.get(label, 0) + 1
            receipt["receipt_no"] = f"R/{label}/{counters[label]:06d}"
            receipt["session"] = label
        counters = {}
        for note in sorted(self.credit_notes, key=lambda n: (n["issued_on"], n["id"])):
            label = session_label(session_of(dt.date.fromisoformat(note["issued_on"])))
            counters[label] = counters.get(label, 0) + 1
            note["number"] = f"CN/{label}/{counters[label]:04d}"

    def _balances(self):
        """Per pupil: what was charged, relieved, paid and still owed at each session end and at the cutoff."""
        by_pupil = {}
        for charge in self.charges:
            by_pupil.setdefault(charge["pupil_key"], []).append(charge)
        pop = self.world.population
        points = [(f"{y + 1}-03-31", session_label(y)) for y in SESSION_YEARS]
        if RECORD_CUTOFF > LAST_SESSION_END:  # version 1 ran on to 28 September; version 2 stops at the last session's end
            points.append((RECORD_CUTOFF.isoformat(), "cutoff"))
        timeline = {}
        for a in self.allocations:
            timeline.setdefault(a["charge_id"], []).append(a)
        for key in sorted(by_pupil):
            for as_of, label in points:
                charges = [c for c in by_pupil[key] if c["raised_on"] <= as_of]
                if not charges:
                    continue
                charged = sum(c["amount_paise"] for c in charges)
                relief = sum(c["concession_paise"] for c in charges)
                credit = sum(c["credit_paise"] for c in charges if c.get("_credit_issued_on", c["raised_on"]) <= as_of)
                paid = sum(a["amount_paise"] for c in charges for a in timeline.get(c["id"], []) if a["allocated_on"] <= as_of)
                outstanding = charged - relief - credit - paid
                assert outstanding >= 0, (key, as_of, outstanding)
                self.balances.append({"id": uid("fee_balance", f"{key}:{as_of}"), "pupil_id": pop.pupils[key]["id"], "as_of": as_of,
                                      "point": label, "charged_paise": charged, "concession_paise": relief, "credit_note_paise": credit,
                                      "allocated_paise": paid, "outstanding_paise": outstanding})


class Ledger:
    """One family's money in date order: charges raised, payments, allocations, reversals and refunds."""

    def __init__(self, fees, family, charges, credit_notes):
        self.fees = fees
        self.world = fees.world
        self.family = family
        self.charges = charges
        self.credit_notes = sorted(credit_notes, key=lambda n: (n["issued_on"], n["id"]))
        self.pool = []          # [payment id, remaining paise] in arrival order
        self.open = []          # charges raised and not fully paid
        self.paid = {c["id"]: 0 for c in charges}
        self.alloc_by_payment = {}
        self.payment_count = 0
        self.rng = stream(f"fees:family:{family}")
        pop = self.world.population
        fam = pop.families[family]
        self.family_id = fam["id"]
        payer = next(l for k in fam["children"] for l in guardian_links(self.world, k) if l["fee_payer"])
        self.payer = pop.guardians[payer["guardian_key"]]["id"]
        self.profile = fees.profile[family]
        self.special = {(kind, ym): year for kind, year, ym in fees.special.get(family, [])}
        self.arrears_from = next((ym for (kind, ym) in self.special if kind == "arrears"), None)

    def net(self, charge):
        return charge["amount_paise"] - charge["concession_paise"] - charge["credit_paise"] * charge.get("_credited", 0)

    def outstanding(self, charge):
        return self.net(charge) - self.paid[charge["id"]]

    # -- events -------------------------------------------------------------------------------
    def run(self):
        events = []
        for charge in self.charges:
            events.append((charge["raised_on"], 0, "raise", charge))
        for note in self.credit_notes:
            events.append((note["issued_on"], 1, "credit", note))
        months = sorted({c["period"] for c in self.charges})
        for period in months:
            y, m = int(period[:4]), int(period[5:])
            events.extend(self._payment_events(y, m, months))
        events = [e for e in events if not after_cutoff(dt.date.fromisoformat(e[0]))]  # a payment after the cutoff is not made
        events.sort(key=lambda e: (e[0], e[1], e[2], e[3]["id"] if isinstance(e[3], dict) and "id" in e[3] else str(e[3])))
        self.queue = events
        while self.queue:
            date, order, kind, payload = self.queue.pop(0)
            getattr(self, f"_on_{kind}")(dt.date.fromisoformat(date), payload)
        self._final_refund()

    def schedule(self, date, order, kind, payload):
        if after_cutoff(date):
            return  # falls after the record cutoff: not generated
        self.queue.append((date.isoformat(), order, kind, payload))
        self.queue.sort(key=lambda e: (e[0], e[1], e[2], e[3]["id"] if isinstance(e[3], dict) and "id" in e[3] else str(e[3])))

    def _payment_events(self, y, m, months):
        rng = stream(f"fees:pay:{self.family}:{y}-{m:02d}")
        due = dt.date(y, m, 10)
        if self.arrears_from and (y, m) >= self.arrears_from:
            return []
        special = next(((kind, ym) for (kind, ym) in self.special if ym == (y, m) and kind != "arrears"), None)
        if self.profile == "annual":
            if m != 4:
                return []
            return [(dt.date(y, 4, rng.randint(2, 9)).isoformat(), 2, "pay", {"id": f"{y}-{m}", "rule": "advance", "until": (y + 1, 3)})]
        if self.profile == "quarterly":
            if m not in (4, 7, 10, 1):
                return []
            until = (y, m + 2)
            return [(dt.date(y, m, rng.randint(2, 9)).isoformat(), 2, "pay", {"id": f"{y}-{m}", "rule": "advance", "until": until})]
        if special and special[0] == "corrected_allocation":
            # This month is skipped, then paid early next month and first put on the wrong (newer) month.
            ny, nm = (y + (m == 12), m % 12 + 1)
            day = dt.date(ny, nm, 3)
            return [(day.isoformat(), 2, "pay", {"id": f"{y}-{m}", "rule": "month_only", "month": f"{y}-{m:02d}",
                                                  "misallocate_to": f"{ny}-{nm:02d}"})]
        if any(k == "corrected_allocation" and ym == ((y - (m == 1)), (m - 2) % 12 + 1) for (k, ym) in self.special):
            # The month after a corrected allocation is paid on the 9th, after the correction.
            return [(dt.date(y, m, 9).isoformat(), 2, "pay", {"id": f"{y}-{m}", "rule": "clear", "upto": f"{y}-{m:02d}"})]
        roll = rng.random()
        if roll < 0.12:
            date = due + dt.timedelta(days=rng.randint(5, 40))
            rule = "clear"
        elif roll < 0.20:
            date, rule = dt.date(y, m, rng.randint(2, 10)), "partial"
        else:
            date, rule = dt.date(y, m, rng.randint(2, 10)), "clear"
        events = [(date.isoformat(), 2, "pay", {"id": f"{y}-{m}", "rule": rule, "upto": f"{y}-{m:02d}", "special": special[0] if special else None})]
        if rule == "partial":
            events.append(((due + dt.timedelta(days=rng.randint(15, 25))).isoformat(), 2, "pay", {"id": f"{y}-{m}b", "rule": "clear", "upto": f"{y}-{m:02d}"}))
        return events

    def _on_raise(self, date, charge):
        self.open.append(charge)
        self.open.sort(key=Fees._charge_order)
        self._allocate(date)

    def _on_credit(self, date, note):
        charge = self.fees.charge_by_id[note["charge_id"]]
        charge["_credited"] = 1
        charge["_credit_issued_on"] = note["issued_on"]  # working field: the credit note family records the date
        over = self.paid[charge["id"]] - self.net(charge)
        if over > 0:
            # Already paid in full: release the credited part back to the family's credit.
            self._reverse_part(date, charge, over, "credit note issued after payment")
        if self.outstanding(charge) == 0 and charge in self.open:
            self.open.remove(charge)
        self._allocate(date)

    def _due_now(self, date, until=None, upto=None):
        total = sum(self.outstanding(c) for c in self.open if upto is None or c["period"] <= upto)
        if until:
            y, m = until
            if m > 12:
                y, m = y + 1, m - 12
            limit = f"{y}-{m:02d}"
            total += sum(self.net(c) for c in self.charges if c not in self.open and self.paid[c["id"]] == 0
                         and c["raised_on"] > date.isoformat() and c["period"] <= limit and c["head"] != "transport_supplement")
        return total - sum(r for _, r in self.pool)

    def _on_pay(self, date, spec):
        rule = spec["rule"]
        if rule == "month_only":
            amount = sum(self.outstanding(c) for c in self.open if c["period"] == spec["month"])
        elif rule == "advance":
            amount = self._due_now(date, spec["until"])
        else:
            amount = self._due_now(date, upto=spec.get("upto"))
            if rule == "partial":
                amount = (amount * self.rng.randint(55, 80) // 100) // 10000 * 10000
        if amount <= 0:
            return
        special = spec.get("special")
        method = self.rng.weighted([m for m, _ in METHODS], [w for _, w in METHODS])
        if special == "returned_cheque":
            method = "cheque"
        if special in ("duplicate_notification", "double_payment"):
            method = "upi"
        payment = self._record_payment(date, amount, method)
        if special == "duplicate_notification":
            original = self.fees.notifications[-1]
            again = dict(original)
            again.update({"id": uid("bank_notification", f"{payment['id']}:2"), "received_at": f"{date.isoformat()}T{self.rng.randint(14, 20):02d}:10:00+05:30",
                          "duplicate_of_id": original["id"], "action": "ignored: same transaction reference already receipted"})
            self.fees.notifications.append(again)
            self.fees.duplicates.append({"id": uid("duplicate_notification", payment["id"]), "payment_id": payment["id"],
                                         "first_notification_id": original["id"], "second_notification_id": again["id"],
                                         "outcome": "no second receipt and no second allocation", "date": date.isoformat()})
        if rule == "month_only":
            self._misallocate(date, payment, spec)
        else:
            self._allocate(date)
        if special == "returned_cheque":
            self.schedule(date + dt.timedelta(days=4), 3, "cheque_return", payment)
        if special == "double_payment":
            self.schedule(date + dt.timedelta(days=1), 2, "double", {"id": payment["id"], "amount": amount})

    def _record_payment(self, date, amount, method, note=None):
        # Numbered within this family, so another family's payments never rename these (ids.py: stable keys).
        self.payment_count += 1
        number = self.payment_count
        pid = uid("payment", f"{self.family}:{date.isoformat()}:{number}")
        reference = {"upi": f"UPI-FICT-{self.rng.randint(10**9, 10**10 - 1)}", "bank_transfer": f"NEFT-FICT-{self.rng.randint(10**7, 10**8 - 1)}",
                     "cash": None, "cheque": f"CHQ-{self.rng.randint(100000, 999999)}"}[method]
        payment = {"id": pid, "family_id": self.family_id, "family_key": self.family, "payer_guardian_id": self.payer,
                   "date": date.isoformat(), "amount_paise": amount, "method": method, "reference": reference,
                   "status": "cleared", "note": note, "session": session_label(session_of(date)),
                   "recorded_at": f"{date.isoformat()}T{10 + number % 6:02d}:30:00+05:30"}
        self.fees.payments.append(payment)
        self.fees.receipts.append({"id": uid("receipt", pid), "payment_id": pid, "receipt_no": None, "issued_on": date.isoformat(),
                                   "amount_paise": amount, "family_id": self.family_id, "payer_guardian_id": self.payer,
                                   "method": method, "status": "issued", "cancelled_on": None, "cancel_reason": None})
        if method in ("upi", "bank_transfer"):
            self.fees.notifications.append({"id": uid("bank_notification", f"{pid}:1"), "payment_id": pid, "reference": reference,
                                            "amount_paise": amount, "received_at": f"{date.isoformat()}T{9 + number % 8:02d}:05:00+05:30",
                                            "duplicate_of_id": None, "action": "receipted"})
        self.pool.append([pid, amount])
        return payment

    def _add_allocation(self, date, payment_id, charge, amount, status="effective", reverses=None, note=None):
        number = len(self.alloc_by_payment.get(payment_id, [])) + 1  # within its payment, whose id is already unique
        record = {"id": uid("allocation", f"{payment_id}:{charge['id']}:{number}"), "payment_id": payment_id, "charge_id": charge["id"],
                  "pupil_id": charge["pupil_id"], "amount_paise": amount, "allocated_on": date.isoformat(), "status": status,
                  "reverses_id": reverses, "note": note}
        self.fees.allocations.append(record)
        self.paid[charge["id"]] += amount
        self.alloc_by_payment.setdefault(payment_id, []).append(record)
        return record

    def _allocate(self, date):
        """Apply the family's credit to open charges, oldest due first."""
        for charge in list(self.open):
            need = self.outstanding(charge)
            while need > 0 and self.pool:
                entry = self.pool[0]
                take = min(need, entry[1])
                self._add_allocation(date, entry[0], charge, take)
                entry[1] -= take
                need -= take
                if entry[1] == 0:
                    self.pool.pop(0)
            if self.outstanding(charge) == 0:
                self.open.remove(charge)
            if not self.pool:
                break

    def _misallocate(self, date, payment, spec):
        """Put the payment on the newer month first (the mistake), then correct it three days later."""
        wrong = [c for c in self.open if c["period"] == spec["misallocate_to"]]
        right = [c for c in self.open if c["period"] == spec["month"]]
        entry = self.pool[-1]
        records = []
        for charge in wrong:
            take = min(self.outstanding(charge), entry[1])
            if take > 0:
                records.append(self._add_allocation(date, entry[0], charge, take, note="allocated to the wrong month"))
                entry[1] -= take
            if self.outstanding(charge) == 0:
                self.open.remove(charge)
        if entry[1] == 0:
            self.pool.remove(entry)
        self.schedule(date + dt.timedelta(days=3), 1, "correct", {"id": payment["id"], "records": records, "right": [c["id"] for c in right]})

    def _on_correct(self, date, spec):
        moved = 0
        reversals = []
        for record in spec["records"]:
            charge = self.fees.charge_by_id[record["charge_id"]]
            reversals.append(self._add_allocation(date, record["payment_id"], charge, -record["amount_paise"], reverses=record["id"],
                                                  note="reversed: wrong month"))
            record["status"] = "reversed"
            moved += record["amount_paise"]
            if charge not in self.open:
                self.open.append(charge)
        self.open.sort(key=Fees._charge_order)
        new_records = []
        for cid in spec["right"]:
            charge = self.fees.charge_by_id[cid]
            take = min(self.outstanding(charge), moved)
            if take > 0:
                new_records.append(self._add_allocation(date, spec["id"], charge, take, note="corrected allocation: oldest month first"))
                moved -= take
            if self.outstanding(charge) == 0 and charge in self.open:
                self.open.remove(charge)
        if moved:
            self.pool.append([spec["id"], moved])
        for reversal in reversals:
            reversal["status"] = "effective"
        self.fees.corrections.append({"id": uid("allocation_correction", spec["id"]), "payment_id": spec["id"], "date": date.isoformat(),
                                      "reversed_allocation_ids": [r["id"] for r in spec["records"]],
                                      "reversal_ids": [r["id"] for r in reversals], "new_allocation_ids": [r["id"] for r in new_records],
                                      "reason": "payment was allocated to the newer month; the rule is oldest due first",
                                      "recorded_by_role": "accounts_officer"})
        self._allocate(date)

    def _reverse_part(self, date, charge, amount, note):
        for record in reversed(self.fees.allocations):
            if amount <= 0:
                break
            if record["charge_id"] == charge["id"] and record["amount_paise"] > 0 and record["status"] == "effective":
                take = min(amount, record["amount_paise"])
                self._add_allocation(date, record["payment_id"], charge, -take, reverses=record["id"], note=note)
                self.pool.append([record["payment_id"], take])
                amount -= take

    def _on_cheque_return(self, date, payment):
        payment["status"] = "returned"
        receipt = next(r for r in self.fees.receipts if r["payment_id"] == payment["id"])
        receipt.update({"status": "cancelled", "cancelled_on": date.isoformat(), "cancel_reason": "cheque returned unpaid by the bank"})
        reversals = []
        for record in list(self.alloc_by_payment.get(payment["id"], [])):
            if record["amount_paise"] > 0 and record["status"] == "effective":
                charge = self.fees.charge_by_id[record["charge_id"]]
                reversals.append(self._add_allocation(date, payment["id"], charge, -record["amount_paise"], reverses=record["id"],
                                                      note="cheque returned"))
                record["status"] = "reversed"
                if charge not in self.open:
                    self.open.append(charge)
        self.pool = [e for e in self.pool if e[0] != payment["id"]]
        self.open.sort(key=Fees._charge_order)
        self.fees.returned_cheques.append({"id": uid("returned_cheque", payment["id"]), "payment_id": payment["id"],
                                           "returned_on": date.isoformat(), "reason": "insufficient funds (fictional)",
                                           "reversal_allocation_ids": [r["id"] for r in reversals], "charge_effect": "charges reopened; no fine"})
        self.schedule(date + dt.timedelta(days=4), 2, "pay", {"id": payment["id"] + ":again", "rule": "clear"})

    def _on_double(self, date, spec):
        payment = self._record_payment(date, spec["amount"], "upi", note="paid a second time by mistake")
        self._allocate(date)
        self.schedule(date + dt.timedelta(days=6), 2, "refund", {"id": payment["id"], "reason": "the same month was paid twice"})

    def _on_refund(self, date, spec):
        amount = sum(r for p, r in self.pool if p == spec["id"])
        if amount <= 0:
            return
        self.pool = [e for e in self.pool if e[0] != spec["id"]]
        self.fees.refunds.append({"id": uid("refund", f"{spec['id']}:{date.isoformat()}"), "family_id": self.family_id,
                                  "payment_ids": [spec["id"]], "amount_paise": amount, "date": date.isoformat(), "method": "upi",
                                  "reason": spec["reason"], "approved_by_role": "school_administrator"})

    def _final_refund(self):
        """Money left with the school when the family's last child has completed XII is paid back."""
        left = sum(r for _, r in self.pool)
        if left <= 0:
            return
        pop, groups = self.world.population, self.world.groups
        kids = pop.families[self.family]["children"]
        last_year = max(y for k in kids for y in SESSION_YEARS if (k, y) in groups.enrolments)
        still_enrolled = any(groups.enrolments[(k, last_year)]["class"] != "XII" for k in kids if (k, last_year) in groups.enrolments)
        date = dt.date(last_year + 1, 4, 15)
        if last_year == SESSION_YEARS[-1] and (still_enrolled or date > RECORD_CUTOFF):
            # Still at school, or the refund falls after the cutoff: the credit is held at the cutoff.
            note = (f"advance credit carried to {session_label(last_year + 1)} (outside this record)" if still_enrolled
                    else "credit to be refunded after the cutoff: the family's last child completed XII in the final session")
            self.fees.carried = getattr(self.fees, "carried", [])
            self.fees.carried.append({"id": uid("credit_carried", self.family), "family_id": self.family_id, "amount_paise": left,
                                      "as_of": RECORD_CUTOFF.isoformat(), "note": note})
            return
        self.fees.refunds.append({"id": uid("refund", f"{self.family}:final"), "family_id": self.family_id,
                                  "payment_ids": sorted({p for p, r in self.pool if r > 0}), "amount_paise": left,
                                  "date": date.isoformat(), "method": "bank_transfer",
                                  "reason": "credit left after the family's last child completed school", "approved_by_role": "school_administrator"})
        self.pool = []
