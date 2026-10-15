"""Provenance: facts that were open and later resolved, and one index of every correction.

Contract, "Provenance and changes": every unresolved-then-resolved fact and
correction trail, with effective and recorded dates, the original kept. The
facts: a mark sheet missing at entry (resolved by a found answer book), an
April result still to come when the annual report was issued (resolved by the
re-examination, compartment or medically missed paper), and a Board result
pending on the X/XII annual report (resolved by the simulated statement). A
fact whose resolution falls after the record cutoff (the final session's April
papers and Board results) stays open: it has no resolution record.
The corrections index points at the original and corrected records of every
family that corrects something: identity, report, mark (outcome and result),
fee allocation, returned cheque, Board statement and published calendar.
Source artifacts and their canonical links are added in Stage 3 when the
documents are rendered (documents.py).
"""

from .ids import uid
from .plan import session_label


def build_provenance(world, assessment, reports, board, fees, calendar_versions):
    pop = world.population
    facts, resolutions, corrections = [], [], []

    def fact(key, kind, subject_id, opened_on, question, resolved_on, resolution, evidence_ids, source):
        fid = uid("unresolved_fact", key)
        facts.append({"id": fid, "kind": kind, "subject_id": subject_id, "opened_on": opened_on, "question": question,
                      "source_record_id": source, "recorded_at": f"{opened_on}T16:00:00+05:30"})
        if resolved_on is None:
            return  # still open at the record cutoff
        resolutions.append({"id": uid("fact_resolution", key), "fact_id": fid, "resolved_on": resolved_on, "resolution": resolution,
                            "evidence_record_ids": evidence_ids, "recorded_at": f"{resolved_on}T16:00:00+05:30"})

    for case in assessment.missing:
        fact(f"missing:{case['id']}", "missing_mark_source", pop.pupils[case["pupil_key"]]["id"], case["noticed_on"],
             "mark-sheet page missing at entry: what did the pupil score?", case["resolved_on"], case["resolution"],
             [case["outcome_v2_id"]], case["outcome_v1_id"])
    first = {r["id"]: r for r in reports.reports if r["version"] == 1}
    by_id = {r["id"]: r for r in reports.reports}

    def original(report):
        return report if report["version"] == 1 else first[by_id[report["id"]]["supersedes_id"]]
    results = {r["id"]: r for r in assessment.results}
    for case in assessment.reexams:
        report = original(reports.by_key[(case["pupil_key"], case["session_year"], "annual")])
        if case["outcome"] == "pending":
            fact(f"pending:{case['id']}", "result_pending_after_report", pop.pupils[case["pupil_key"]]["id"], report["issue_date"],
                 f"{case['course']}: result to follow the April paper", None, None, [], report["id"])
            continue
        result = results[case["second_result_id"]]
        fact(f"pending:{case['id']}", "result_pending_after_report", pop.pupils[case["pupil_key"]]["id"], report["issue_date"],
             f"{case['course']}: result to follow the April paper", result["result_date"],
             f"{case['kind'].replace('_', ' ')}: {result['status']}", [result["id"], case["event_id"]], report["id"])
    for (key, year), final in sorted(board.final.items()):
        report = original(reports.by_key[(key, year, "annual")])
        fact(f"board:{key}:{year}", "board_result_pending", pop.pupils[key]["id"], report["issue_date"],
             "Board result not yet issued on the annual report", final["result_date"], f"simulated Board result: {final['status']}",
             [final["statement_id"]], report["id"])
    for key, year in board.pending:
        report = original(reports.by_key[(key, year, "annual")])
        fact(f"board:{key}:{year}", "board_result_pending", pop.pupils[key]["id"], report["issue_date"],
             "Board result not yet issued on the annual report", None, None, [], report["id"])

    def correction(family, record_id, original_id, corrected_id, effective, recorded, reason):
        corrections.append({"id": uid("correction", f"{family}:{record_id}"), "family": family, "record_id": record_id,
                            "original_id": original_id, "corrected_id": corrected_id, "effective_date": effective,
                            "recorded_at": recorded, "reason": reason, "original_retained": True})
    for c in pop.identity_corrections:
        correction("identity_corrections", c["id"], None, None, c["effective_date"], c["recorded_at"], c["reason"])
    for c in reports.corrections:
        correction("report_corrections", c["id"], c["report_v1_id"], c["report_v2_id"], c["corrected_on"], c["recorded_at"], c["reason"])
        if c["kind"] == "mark":
            correction("assessment_outcomes", c["outcome_v2_id"], c["outcome_v1_id"], c["outcome_v2_id"], c["corrected_on"],
                       f"{c['corrected_on']}T11:00:00+05:30", "re-totalling")
            correction("subject_results", c["result_v2_id"], c["result_v1_id"], c["result_v2_id"], c["corrected_on"],
                       f"{c['corrected_on']}T11:00:00+05:30", "re-totalling")
    for case in assessment.missing:
        correction("assessment_outcomes", case["outcome_v2_id"], case["outcome_v1_id"], case["outcome_v2_id"], case["resolved_on"],
                   f"{case['resolved_on']}T12:00:00+05:30", "missing source resolved")
    for c in fees.corrections:
        correction("fee_allocation_corrections", c["id"], c["reversed_allocation_ids"][0] if c["reversed_allocation_ids"] else None,
                   c["new_allocation_ids"][0] if c["new_allocation_ids"] else None, c["date"], f"{c['date']}T12:00:00+05:30", c["reason"])
    for c in fees.returned_cheques:
        correction("fee_returned_cheques", c["id"], c["payment_id"], None, c["returned_on"], f"{c['returned_on']}T12:00:00+05:30",
                   "cheque returned: receipt cancelled and allocations reversed")
    for s in board.statements:
        if s["supersedes_id"]:
            correction("board_statements", s["id"], s["supersedes_id"], s["id"], s["issued_on"], s["recorded_at"], s["note"])
    for v in calendar_versions:
        if v["supersedes_id"]:
            correction("calendar_versions", v["id"], v["supersedes_id"], v["id"], v["published_on"], v["recorded_at"], v["summary"])
    return facts, resolutions, corrections
