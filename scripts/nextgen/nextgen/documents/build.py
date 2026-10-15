"""Renders every complete source-document family from canonical/ and records their provenance.

Order: institutional packets, registers, attendance, assessment registers,
report cards, staff letters and orders, Board documents, fee, transport and
activity registers. The pool is flushed after each family so memory stays
bounded. Finally the source_artifacts and canonical_links families are handed
to the canonical sink, sorted by path so their order does not depend on
which family happened to be rendered first.
"""

import shutil

from ..plan import RECORD_CUTOFF
from ..writers import dumps
from .activities_docs import ActivitiesDocs
from .artifacts import Artifacts
from .board_docs import queue as board_queue
from .canon import Canon
from .fees_docs import FeeDocs
from .institutional import render_all as institutional
from .marksheets import Marksheets
from .registers import DICTIONARY, Registers
from .report_cards import queue as report_queue
from .staff_docs import queue as staff_queue
from .transport_docs import TransportDocs


def build_documents(out, log, workers=None):
    complete = out / "sources" / "complete"
    if complete.exists():
        shutil.rmtree(complete)
    canon = Canon(out)
    artifacts = Artifacts(out, workers=workers)

    def step(name):
        artifacts.flush(log)
        log(f"{name}: {len(artifacts.records):,} documents so far")

    institutional(canon, artifacts)
    step("institutional packets")
    registers = Registers(canon)
    registers.rosters(artifacts)
    registers.staff_registers(artifacts)
    registers.family_registers(artifacts)
    registers.staff_attendance(artifacts)
    step("rosters, staff and family registers")
    registers.attendance(artifacts, log)
    step("attendance registers")
    marks = Marksheets(canon)
    marks.queue(artifacts, log)
    step("marksheets")
    marks.result_registers(artifacts)
    step("result registers")
    report_queue(canon, artifacts)
    step("report cards")
    canon.drop("reports")
    staff_queue(canon, artifacts)
    board_queue(canon, artifacts)
    step("appointment letters, orders and Board documents")
    FeeDocs(canon).queue(artifacts)
    step("fee registers")
    TransportDocs(canon).queue(artifacts, log)
    step("transport registers")
    ActivitiesDocs(canon).queue(artifacts)
    step("activities and meetings")
    artifacts.write("sources/complete/registers/dictionary.json", (dumps(DICTIONARY) + "\n").encode("utf-8"),
                    {"family": "register_dictionary", "title": "Data dictionary for the register exports", "issue_date": RECORD_CUTOFF.isoformat(),
                     "domain": "policies_interviews"})
    order = {record["id"]: record["path"] for record in artifacts.records}
    records = sorted(artifacts.records, key=lambda r: r["path"])
    links = sorted(artifacts.links, key=lambda l: (order[l["artifact_id"]], l["family"], l["record_id"] or "", dumps(l["selector"] or {})))
    return records, links
