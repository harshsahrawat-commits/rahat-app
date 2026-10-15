"""Check 4: marks, results, promotion, report snapshots and Board history recomputed from the raw records.

Rules from docs/nextgen-assessment-specification.md, recomputed here in exact
fractions with half-up rounding at each contribution and at the total:

- III-VIII: mid-year paper scaled to 20, annual to 50 (a re-examination, or an annual paper after a mid-year missed with
  approval, to 70 with mid-year 0), internal 30 as six
  parts of 5: attendance by band of the half-up integer percentage (96-100 5, 91-95 4, 86-90 3, 81-85 2, 76-80 1),
  the mean proportion of the two periodic tests x 5, and four 5-mark parts. V passes at 33 with 18/70 in the
  weighted mid-year + annual, VIII at 33 with 13/50 in the weighted annual; grace at most 5 a subject and 10 a
  pupil, only after that minimum; no grace on a re-examination.
- IX (2021-25 and the new IX's majors): 80-mark papers scaled to 30 (mid-year) and 50 (annual, or the compartment
  paper), internal 20 = best two of three periodic tests (proportion) x 5 + three 5-mark parts; pass at 33 with 25%
  of the annual paper. IT 402: theory and practical each 0.4 x mid-year + 0.6 x annual on 50.
- XI: theory scaled to 20/50 (70-mark papers) or 30/50 (80-mark papers); practical subjects 10 x mid-year + 20 x
  annual practical proportion, others the full-year internal 20.
- School grades: the nine-point bands A1 91-100, A2 81-90, B1 71-80, B2 61-70, C1 51-60, C2 41-50, D 33-40, E below.
- A report shows only what was recorded by its issue date: attendance counted to that day, each mark as the version
  current then, results dated by then; X/XII annual reports show the Board result as pending.
- Board: subject total = theory (from the attempt counted) + the submitted internal/practical; a subject passes with at
  least 33% of the theory maximum, 33% of the internal maximum and 33% overall (so under both readings of the pass
  sentence); eligibility needs 75% attendance.
"""

from collections import Counter, defaultdict
from decimal import Decimal
from fractions import Fraction

from .base import CLASSES, CUTOFF, SESSIONS, Check, half_up, start_year

CMD = ".venv/bin/python validate_package.py --only marks"


def ends_by_cutoff(session):
    """Whether results that come after a session's 31 March (Board results, April papers) fall inside the package."""
    return f"{start_year(session) + 1}-03-31" < CUTOFF
GRADE_BANDS = [(91, "A1"), (81, "A2"), (71, "B1"), (61, "B2"), (51, "C1"), (41, "C2"), (33, "D"), (0, "E")]


def grade_of(total):
    return next(g for floor, g in GRADE_BANDS if total >= floor)


def rnd(value):
    return int(half_up(value))


def shown(value):
    """The stored form of an unrounded value: exact if it terminates within 4 places, else half-up to 4 places."""
    d = half_up(value, 4)
    return format(d.normalize(), "f") if d == d.to_integral_value() or True else str(d)


def same(stored, value):
    """Does a stored decimal string equal the exact value (to the four places it keeps)?"""
    return abs(Decimal(stored) - half_up(value, 4)) <= Decimal("0.0001")


def taken(records, raw):
    """Periodic-test shares: a test taken counts its proportion, an unexcused absence 0; a test missed with approval at
    both sittings is left out and the others carry the component (the specification's redistribution provision)."""
    return [raw(o) / o["raw_max"] for o in records if o["state"] in ("present", "absent_unexcused")]


def band(percent_int):
    return 5 if percent_int >= 96 else 4 if percent_int >= 91 else 3 if percent_int >= 86 else 2 if percent_int >= 81 else 1 if percent_int >= 76 else 0


class Marks:
    def __init__(self, pkg, facts):
        self.pkg, self.facts = pkg, facts
        self.outcomes = {}
        for session in SESSIONS:
            for o in pkg.stream("assessment_outcomes", session):
                self.outcomes[o["id"]] = o
        self.results = pkg.all("subject_results")
        self.schemes = {s["key"]: s for s in pkg.all("assessment_schemes")}

    def raw(self, o):
        return Fraction(o["raw"]) if o and o["state"] == "present" and o["raw"] is not None else Fraction(0)

    # -- subject results ------------------------------------------------------------------------------------
    def results_check(self):
        check = Check("subject_results_recomputed", "Every subject result's contributions, total, grade and status recomputed from its "
                      "outcomes under the specification's weights, rounding, minima and grace rules", CMD)
        grace = Counter()
        for r in self.results:
            check.actual += 1
            try:
                problems = self.recompute(r)
            except Exception as error:  # a malformed result is a failure, not a crash
                problems = [f"could not recompute: {error!r}"]
            for p in problems:
                check.fail(f"{r['session']} {r['class']} {r['course']} {r['kind']} pupil {r['pupil_id'][:8]}: {p}")
            grace[(r["pupil_id"], r["session"])] += r["grace"] or 0
        for key, total in grace.items():
            check.require(total <= 10, f"pupil {key[0][:8]} {key[1]}: {total} grace marks in the session (at most 10)")
        check.expected = len(self.results)
        return check

    def items(self, r):
        by = defaultdict(list)
        for oid in r["outcome_ids"]:
            o = self.outcomes[oid]
            by[o["purpose"]].append(o)
        return by

    def recompute(self, r):
        scheme = r["scheme_key"]
        by = self.items(r)
        c = r["contributions"]
        problems = []

        def expect(name, value, maximum, stored):
            if stored is None:
                problems.append(f"{name} missing")
                return 0
            if "unrounded" in stored and not same(stored["unrounded"], value):
                problems.append(f"{name} unrounded {stored['unrounded']} but recomputes to {half_up(value, 4)}")
            if stored["rounded"] != rnd(value):
                problems.append(f"{name} rounded {stored['rounded']} but recomputes to {rnd(value)}")
            if maximum is not None and stored.get("max") != maximum:
                problems.append(f"{name} maximum {stored.get('max')} not {maximum}")
            return rnd(value)
        total = 0
        if scheme in ("elem-iii-v", "elem-vi-viii"):
            paper = self.schemes[scheme]["paper_max"]
            # an April paper (re-examination, or an annual paper missed with a medical certificate) is scaled to 70, mid-year dropped
            retest = r["kind"] == "re_examination" or "retest" in by
            # a mid-year paper missed with approval is redistributed: the annual paper carries 70 (Delhi s10.2)
            mid_missed = by["mid_year"][0]["state"] in ("absent_approved", "exempt")
            if retest or mid_missed:
                second = (by.get("retest") or by.get("annual"))[0]
                total += expect("mid_year", Fraction(0), 0, c.get("mid_year"))
                total += expect("annual", self.raw(second) / paper * 70, 70, c.get("annual"))
            else:
                total += expect("mid_year", self.raw(by["mid_year"][0]) / paper * 20, 20, c.get("mid_year"))
                total += expect("annual", self.raw(by["annual"][0]) / paper * 50, 50, c.get("annual"))
            parts = c["internal"]["components"]
            # the result lists the tests it used: a re-test stands in for a test missed with approval
            used = by.get("periodic_test", []) + by.get("periodic_test_retest", [])
            if len(used) != 2:
                problems.append(f"periodic tests used: {[(o['purpose'], o['state']) for o in used]}")
            shares = taken(used, self.raw)
            internal = 0
            internal += expect("periodic_tests", sum(shares) / len(shares) * 5 if shares else Fraction(0), None, parts.get("periodic_tests"))
            for name in ("subject_enrichment", "project", "portfolio", "multiple_assessment"):
                internal += expect(name, self.raw(by[f"internal:{name}"][0]), None, parts.get(name))
            percent = Fraction(r["attendance_percent"])
            internal += expect("attendance", Fraction(band(rnd(percent))), None, parts.get("attendance"))
            if c["internal"]["rounded"] != internal:
                problems.append(f"internal {c['internal']['rounded']} but parts add to {internal}")
            total += internal
            weighted = (c.get("mid_year", {}).get("rounded", 0) + c["annual"]["rounded"]) if r["class"] == "V" else c["annual"]["rounded"]
            minimum = 18 if retest or mid_missed or r["class"] == "V" else 13  # an annual paper carrying 70 needs 18
            problems += self.status(r, total, r["class"] in ("V", "VIII"), weighted >= minimum, grace_allowed=not retest)
            problems += self.grade(r, None)
        elif scheme == "sec-major":
            used = by.get("periodic_test", []) + by.get("periodic_test_retest", [])
            if len(used) != 3:
                problems.append(f"periodic tests used: {[(o['purpose'], o['state']) for o in used]}")
            best = sorted(taken(used, self.raw), reverse=True)[:2]
            parts = c["internal"]["components"]
            internal = expect("periodic_tests_best_two", sum(best) / len(best) * 5 if best else Fraction(0), None, parts.get("periodic_tests_best_two"))
            for name in ("multiple_assessment", "portfolio", "subject_enrichment"):
                internal += expect(name, self.raw(by[f"internal:{name}"][0]), None, parts.get(name))
            if c["internal"]["rounded"] != internal:
                problems.append(f"internal {c['internal']['rounded']} but parts add to {internal}")
            annual = (by.get("compartment") or by["annual"])[0]
            if by["mid_year"][0]["state"] in ("absent_approved", "exempt"):
                # mid-year missed with approval: promotion on the annual paper, which carries 80 (Delhi rule 17(c))
                total += expect("mid_year", Fraction(0), 0, c.get("mid_year"))
                total += expect("annual", self.raw(annual), 80, c.get("annual"))
            else:
                total += expect("mid_year", self.raw(by["mid_year"][0]) / 80 * 30, 30, c.get("mid_year"))
                total += expect("annual", self.raw(annual) / 80 * 50, 50, c.get("annual"))
            external = total
            total += internal
            if r["calculation_version"].endswith(":new-ix"):
                # new IX: 33% separately in the weighted external (of 80) and the internal (of 20), and 25% of the annual paper
                problems += self.status_new_ix(r, external, internal, self.raw(annual) >= 20)
            else:
                problems += self.status(r, total, True, self.raw(annual) >= 20, grace_allowed=r["kind"] != "compartment")
            problems += self.grade(r, total + (r["grace"] or 0))
        elif scheme == "it402-ix":
            # each term's part is a contribution, rounded half-up on its own
            theory = rnd(Fraction(2, 5) * self.raw(by["mid_year_theory"][0])) + rnd(Fraction(3, 5) * self.raw(by["annual_theory"][0]))
            practical = rnd(Fraction(2, 5) * self.raw(by["mid_year_practical"][0])) + rnd(Fraction(3, 5) * self.raw(by["annual_practical"][0]))
            total += expect("theory", theory, 50, c.get("theory"))
            total += expect("practical", practical, 50, c.get("practical"))
            problems += self.status(r, total, True, True)
            problems += self.grade(r, total + (r["grace"] or 0))
        elif scheme.startswith("senior-"):
            spec = self.schemes[scheme]
            theory_max = spec["theory_max"]
            mid_w = 20 if theory_max == 70 else 30
            annual = (by.get("compartment") or by["annual_theory"])[0]
            if by["mid_year_theory"][0]["state"] in ("absent_approved", "exempt"):
                # mid-year missed with approval: the annual paper carries the whole theory weight
                theory = expect("theory_mid_year", Fraction(0), 0, c.get("theory_mid_year"))
                theory += expect("theory_annual", self.raw(annual) / theory_max * (mid_w + 50), mid_w + 50, c.get("theory_annual"))
            else:
                theory = expect("theory_mid_year", self.raw(by["mid_year_theory"][0]) / theory_max * mid_w, mid_w, c.get("theory_mid_year"))
                theory += expect("theory_annual", self.raw(annual) / theory_max * 50, 50, c.get("theory_annual"))
            if theory_max == 70:
                # the two practicals are separate contributions, each rounded half-up
                mp, ap = by["mid_year_practical"][0], by["annual_practical"][0]
                inner_value = rnd(self.raw(mp) / mp["raw_max"] * 10) + rnd(self.raw(ap) / ap["raw_max"] * 20)
                inner_max = 30
            else:
                inner_value = int(self.raw(by["internal_full_year"][0]))
                inner_max = 20
            part = c.get("internal_or_practical") or {}
            if part.get("rounded") != inner_value or part.get("max") != inner_max:
                problems.append(f"internal or practical {part.get('rounded')}/{part.get('max')} but recomputes to {inner_value}/{inner_max}")
            total += theory + inner_value
            problems += self.status_senior(r, total, theory, theory_max, inner_value, inner_max, self.raw(annual) * 4 >= theory_max)
            problems += self.grade(r, total + (r["grace"] or 0))
        else:
            # The new IX school-assessed areas: each part within its maximum and the total their sum.
            for name, part in c.items():
                if isinstance(part, dict) and part.get("max") is not None and part["rounded"] > part["max"]:
                    problems.append(f"{name} {part['rounded']} above its maximum {part['max']}")
                total += part["rounded"] if isinstance(part, dict) else 0
            if scheme == "r3-ix26":
                want = "qualified" if total >= 33 else "not_yet_qualified"
                if r["status"] != want:
                    problems.append(f"R3 status {r['status']} but total {total} (qualifies at 33)")
        if r["total_before_grace"] != total:
            problems.append(f"total before grace {r['total_before_grace']} but parts add to {total}")
        if r["total"] != r["total_before_grace"] + (r["grace"] or 0):
            problems.append(f"total {r['total']} is not {r['total_before_grace']} + grace {r['grace']}")
        return problems

    def status(self, r, total, has_pass_rule, minimum_met, grace_allowed=True):
        problems = []
        grace = r["grace"] or 0
        if not has_pass_rule:
            if r["status"] != "recorded" or grace:
                problems.append(f"status {r['status']} grace {grace} in a Class without detention (expected recorded, no grace)")
            return problems
        if total >= 33 and minimum_met:
            want = "pass"
        elif grace and grace_allowed and minimum_met and total + grace >= 33 and grace <= 5:
            want = "pass_with_grace"
        else:
            want = "fail"
        if r["status"] != want:
            problems.append(f"status {r['status']} but total {total}, minimum met {minimum_met}, grace {grace}: expected {want}")
        if grace and (not grace_allowed or not minimum_met or grace > 5 or total >= 33):
            problems.append(f"grace {grace} not allowed (total {total}, minimum met {minimum_met})")
        return problems

    def status_senior(self, r, total, theory, theory_max, inner, inner_max, annual_minimum):
        """XI: 33 overall, 33% of the theory weight and of the internal/practical, 25% of the annual paper; grace up to 5 on
        theory to reach the shorter minimum, only with the annual and internal minima met, never on a compartment."""
        import math
        grace = r["grace"] or 0
        inner_ok = inner * 100 >= 33 * inner_max
        theory_floor = math.ceil(Fraction(theory_max * 33, 100))
        if total >= 33 and theory >= theory_floor and inner_ok and annual_minimum:
            want, want_grace = "pass", 0
        else:
            needed = max(33 - total, theory_floor - theory)
            if annual_minimum and inner_ok and r["kind"] != "compartment" and 0 < needed <= 5:
                want, want_grace = "pass_with_grace", needed
            else:
                want, want_grace = "fail", 0
        if (r["status"], grace) != (want, want_grace):
            return [f"XI status {r['status']} grace {grace} but total {total}, theory {theory}/{theory_max}, internal {inner}/{inner_max}, "
                    f"annual minimum {annual_minimum}: expected {want} grace {want_grace}"]
        return []

    def status_new_ix(self, r, external, internal, annual_minimum):
        problems = []
        grace = r["grace"] or 0
        internal_ok = internal * 100 >= 33 * 20
        if external * 100 >= 33 * 80 and internal_ok and annual_minimum:
            want = "pass"
        elif grace and annual_minimum and internal_ok and (external + grace) * 100 >= 33 * 80 and grace <= 5 and r["kind"] != "compartment":
            want = "pass_with_grace"
        else:
            want = "fail"
        if r["status"] != want:
            problems.append(f"new-IX status {r['status']} but external {external}/80, internal {internal}/20, annual minimum {annual_minimum}, "
                            f"grace {grace}: expected {want}")
        return problems

    def grade(self, r, total):
        if total is None:
            return [] if r["grade"] is None else [f"grade {r['grade']} where no grade is given"]
        return [] if r["grade"] == grade_of(total) else [f"grade {r['grade']} but {total} is {grade_of(total)}"]

    # -- attendance, reports -------------------------------------------------------------------------------
    def reports_check(self):
        att = Check("report_attendance", "Each report's attendance (present, approved and unexcused absence, exempt, days, percentage) "
                    "equals a recount of the attendance records up to its as-of date (the original's date for a corrected report); the "
                    "originals of the planned attendance corrections differ, as their correction records say", CMD)
        asof = Check("report_as_of", "Each report shows only what was recorded by its issue date: marks as the version current then, "
                     "results dated by then, competency grades from the term grades, the Board result pending on X/XII annual reports", CMD)
        corrections = Check("report_corrections_applied", "Each corrected report differs from its original exactly in the corrected "
                            "field, names the version it supersedes and keeps the original", CMD)
        reports = self.pkg.all("reports")
        cutoffs = defaultdict(set)
        for r in reports:
            cutoffs[r["pupil_id"], r["session"]].add(r["as_of"])
        # The planned attendance corrections: the original report printed a wrong count on purpose (kept as issued).
        wrong_on_purpose = {c["report_v1_id"] for c in self.pkg.all("report_corrections") if c["kind"] == "attendance"}
        counts = {}
        for session in SESSIONS:
            per = defaultdict(list)
            for row in self.pkg.stream("pupil_attendance", session):
                per[row["pupil_id"]].append((row["date"], row["status"]))
            for pupil, rows in per.items():
                for cutoff in cutoffs.get((pupil, session), ()):
                    tally = Counter(status for date, status in rows if date <= cutoff)
                    counts[(pupil, session, cutoff)] = tally
        chains = defaultdict(list)
        for o in self.outcomes.values():
            chains[(o["event_id"], o["pupil_id"])].append(o)
        term_grades = self.pkg.by_id("term_grades")
        results = {r["id"]: r for r in self.results}
        by_id = {r["id"]: r for r in reports}
        for r in reports:
            a = r["attendance"]
            tally = counts.get((r["pupil_id"], r["session"], r["as_of"]), Counter())
            eligible = sum(tally.values())
            att.actual += 1
            got = (tally["present"], tally["absent_approved"], tally["absent_unexcused"], tally["exempt"], eligible)
            want = (a["present"], a["absent_approved"], a["absent_unexcused"], a["exempt"], a["eligible_days"])
            if r["id"] in wrong_on_purpose:
                att.require(got != want, f"report {r['report_no']} v1: an attendance correction was recorded but the original matches the register")
                continue
            att.require(got == want, f"report {r['report_no']} v{r['version']}: attendance {want} but the register gives {got}")
            if eligible:
                pct = Fraction(tally["present"] + tally["exempt"], eligible)
                att.require(same(a["percent"], pct * 100) and a["percent_rounded"] == rnd(pct * 100),
                            f"report {r['report_no']}: {a['percent']}% / {a['percent_rounded']} but recount gives {half_up(pct * 100, 4)}")
            asof.actual += 1
            for s in r["subjects"]:
                for item in s["items"]:
                    if item["date"] > r["issue_date"]:
                        asof.fail(f"report {r['report_no']}: {s['course']} {item['purpose']} dated {item['date']} after the issue date")
                        continue
                    chain = sorted(chains[(item["event_id"], r["pupil_id"])], key=lambda o: o["version"])
                    current = [o for o in chain if (o["recorded_at"] or "")[:10] <= r["issue_date"]]
                    if r["version"] > 1:
                        current = chain  # a corrected report shows the corrected mark
                    shown_o = current[-1] if current else None
                    asof.require(shown_o is not None and shown_o["id"] == item["outcome_id"] and shown_o["raw"] == item["raw"]
                                 and shown_o["state"] == item["state"],
                                 f"report {r['report_no']}: {s['course']} {item['purpose']} shows {item['raw']}/{item['state']}, record current then is "
                                 f"{shown_o and shown_o['raw']}/{shown_o and shown_o['state']}")
                if s.get("result") and s["result"].get("result_id"):
                    result = results[s["result"]["result_id"]]
                    asof.require(result["result_date"] <= r["issue_date"] and result["total"] == s["result"]["total"],
                                 f"report {r['report_no']}: {s['course']} result {s['result']['total']} vs record {result['total']} dated {result['result_date']}")
            for g in r["competencies"]:
                tg = term_grades.get(g["term_grade_id"])
                asof.require(tg is not None and tg["grade"] == g["grade"] and tg["pupil_id"] == r["pupil_id"]
                             and tg["term"] == (1 if r["period"] == "mid_year" else 2),
                             f"report {r['report_no']}: {g['area']} grade {g['grade']} vs term grade {tg and tg['grade']}")
            if r["period"] == "annual" and r["class"] in ("X", "XII"):
                asof.require(r["board_result"] and r["board_result"]["status"] == "pending",
                             f"report {r['report_no']}: X/XII annual report without the pending Board result")
            if r["version"] > 1:
                corrections.actual += 1
                original = by_id.get(r["supersedes_id"])
                corrections.require(original is not None and original["version"] == r["version"] - 1,
                                    f"report {r['report_no']} v{r['version']} supersedes {r['supersedes_id']} which is not its v{r['version'] - 1}")
                if original:
                    differ = sorted(k for k in r if r[k] != original[k] and k not in ("id", "version", "supersedes_id", "correction_id",
                                                                                     "artifact_path", "recorded_at", "issue_date", "as_of"))
                    corrections.require(len(differ) >= 1 and set(differ) <= {"pupil_name", "attendance", "hpc_summary", "subjects"},
                                        f"report {r['report_no']} v{r['version']} changes {differ}")
        # six a session; the final session's three annual ones only where they fall by the cutoff (version 2)
        planned = sum(6 if ends_by_cutoff(s) else 3 for s in SESSIONS) + sum(
            1 for c in self.pkg.all("report_corrections") if c["period"] == "annual" and not ends_by_cutoff(c["session"]))
        att.expected, asof.expected, corrections.expected = att.actual, asof.actual, planned
        corrections.require(corrections.actual == planned, f"{corrections.actual} corrected reports, the plan has {planned}")
        return [att, asof, corrections]

    # -- promotion, Board ---------------------------------------------------------------------------------
    def promotions_check(self):
        check = Check("promotions", "Every pupil below XII is promoted once a session to the next Class, provisionally on the annual report "
                      "and finally by the April paper or the Board result; the next enrolment is in that Class", CMD)
        enrol = {e["id"]: e for e in self.pkg.all("enrolments")}
        by_pupil = {(e["pupil_id"], e["session"]): e for e in enrol.values()}
        promos = {(p["pupil_id"], p["session"]): p for p in self.pkg.all("promotions")}
        # April papers after the cutoff (version 2's final session): the promotion waits for them
        waiting = {(x["pupil_id"], x["session"]) for x in self.pkg.all("reexaminations") if x["outcome"] == "pending"}
        for e in enrol.values():
            if e["class"] == "XII":
                continue
            check.actual += 1
            p = promos.get((e["pupil_id"], e["session"]))
            if not check.require(p is not None, f"no promotion for {e['pupil_id'][:8]} {e['session']} {e['class']}"):
                continue
            nxt = CLASSES[CLASSES.index(e["class"]) + 1]
            following = by_pupil.get((e["pupil_id"], f"{start_year(e['session']) + 1}-{str(start_year(e['session']) + 2)[2:]}"))
            board_after = e["class"] == "X" and not ends_by_cutoff(e["session"])
            # (in a no-detention Class the April paper is for the record: the promotion does not wait for it)
            if board_after or ((e["pupil_id"], e["session"]) in waiting and p["report_outcome"] != "promoted"):
                # pending at the cutoff: no final date, and an X pupil has not yet joined XI
                check.require(p["to_class"] == nxt and p["status"] == "pending" and p["final_on"] is None and following is None
                              and (p["provisional_on"] is None) == board_after,
                              f"promotion {p['id'][:8]}: {p['from_class']} -> {p['to_class']} {p['status']} {p['provisional_on']}..{p['final_on']}")
                continue
            check.require(p["to_class"] == nxt and p["status"] == "promoted" and p["provisional_on"] <= p["final_on"]
                          and (following is None or (following["id"] == p["to_enrolment_id"] and following["class"] == nxt)),
                          f"promotion {p['id'][:8]}: {p['from_class']} -> {p['to_class']} {p['status']} {p['provisional_on']}..{p['final_on']}")
        check.expected = check.actual
        return check

    def board_check(self):
        check = Check("board_results", "Board statements: subject total = theory + submitted internal/practical; a subject passes with 33% of "
                      "the theory maximum and 33 overall; amendments supersede their original; candidates need 75% attendance; every "
                      "XII completion carries the final result", CMD)
        submissions = {s["entry_id"]: s for s in self.pkg.all("board_submissions")}
        attempts = self.pkg.by_id("board_attempts")
        entries = self.pkg.by_id("board_entries")
        candidates = self.pkg.by_id("board_candidates")
        statements = self.pkg.all("board_statements")
        by_id = {s["id"]: s for s in statements}
        for s in statements:
            check.actual += 1
            original = by_id.get(s["supersedes_id"]) if s["supersedes_id"] else None
            for subj in s["subjects"]:
                # the attempt whose theory mark the statement counts: main, the better second attempt, or the supplementary
                used = subj.get("attempt_used", "main")
                attempt = attempts.get(subj.get(f"{used}_attempt_id") if used != "main" else subj["attempt_id"])
                submission = submissions.get(entries[attempt["entry_id"]]["id"]) if attempt else None
                theory_ok = attempt is not None and attempt["theory_raw"] == subj["theory"]
                if original:   # a re-evaluation may raise a theory mark; the attempt record keeps the first marking
                    before = next(x for x in original["subjects"] if x["code"] == subj["code"])
                    theory_ok = subj["theory"] >= before["theory"]
                ok = theory_ok and subj["total"] == subj["theory"] + subj["internal"]
                ok = ok and submission is not None and submission["total"] == subj["internal"]
                passes = (subj["theory"] * 100 >= 33 * subj["theory_max"] and subj["internal"] * 100 >= 33 * subj["internal_max"]
                          and subj["total"] * 100 >= 33 * (subj["theory_max"] + subj["internal_max"]))
                ok = ok and (subj["result"] == "PASS") == passes
                check.require(ok, f"statement {s['id'][:8]} {subj['code']}: theory {subj['theory']}/{subj['theory_max']} internal {subj['internal']} "
                              f"total {subj['total']} {subj['result']}")
            if original:
                check.require(original["candidate_id"] == s["candidate_id"] and original["attempt"] == s["attempt"]
                              and original["issued_on"] <= s["issued_on"], f"amendment {s['id'][:8]} does not follow its original")
        for c in candidates.values():
            check.actual += 1
            check.require(c["attendance_eligible"] == (Fraction(c["attendance_percent"]) >= 75), f"candidate {c['board_roll_no']}: eligibility")
        chain = defaultdict(list)
        for s in sorted(statements, key=lambda s: (s["issued_on"], s["version"])):
            chain[(s["pupil_id"], s["session"])].append(s)
        for comp in self.pkg.all("xii_completions"):
            check.actual += 1
            items = chain.get((comp["pupil_id"], comp["session"]), [])
            if not ends_by_cutoff(comp["session"]):
                # the Board result comes after the cutoff: the school course is complete, the outcome pending
                check.require(not items and comp["board_outcome"] == "PENDING" and comp["board_outcome_date"] is None
                              and comp["board_statement_id"] is None, f"XII completion {comp['id'][:8]}: {comp['board_outcome']} at the cutoff")
                continue
            final = items[-1] if items else None
            # the outcome dates from the first statement declaring the final result (a later re-evaluation keeps the date)
            first_final = next((s for s in items if final and s["result"] == final["result"]), None)
            check.require(final is not None and comp["board_outcome"] == final["result"] and comp["board_outcome_date"] == first_final["issued_on"],
                          f"XII completion {comp['id'][:8]}: {comp['board_outcome']} {comp['board_outcome_date']} vs final statement")
        check.expected = check.actual
        return check


def run(pkg, facts):
    m = Marks(pkg, facts)
    return [m.results_check()] + m.reports_check() + [m.promotions_check(), m.board_check()]
