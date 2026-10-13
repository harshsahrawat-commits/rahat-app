"""Builds every record family in dependency order and hands each one to a sink.

Each family reads only what earlier families produced. The large families
(pupil attendance, staff attendance, competency observations, monthly
feedback, club and event participation, trips and boarding) are streamed to
the sink per session as they are generated, never held whole in memory; the
rest are handed over as lists once built. The sink decides what to do with
them (canonical.py writes JSONL; a counting sink only counts).
"""

import sys
import time

from .activities import Activities, HOUSES
from .assessment import Assessment
from .authority import build_authority
from .board import Board
from .competency import Competency
from .fees import Fees
from .hours import build_hours
from .inclusion import Inclusion
from .meetings import Meetings
from .plan import SESSION_YEARS, session_label
from .provenance import build_provenance
from .reports import Reports
from .transport import Transport
from .world import World
from . import records
from .ids import uid
from .groups import CLUBS
from .school import build_policies, build_rule_sources


class Pipeline:
    def __init__(self, sink, log=None):
        self.sink = sink
        self.log = log or (lambda message: print(message, file=sys.stderr, flush=True))
        self.started = time.time()

    def note(self, message):
        self.log(f"[{time.time() - self.started:6.0f}s] {message}")

    def run(self):
        sink = self.sink
        world = self.world = World()
        # -- school, calendar, people, staff ----------------------------------------------------
        static = world.static
        for name in ("school", "sessions", "terms", "class_levels", "section_sessions", "rooms"):
            sink.records(name, static[name])
        sink.records("policies", build_policies())
        sink.records("rule_sources", build_rule_sources())
        calendar_versions = [v for y in SESSION_YEARS for v in records.calendar_versions(y)]
        sink.records("calendar_days", [d for y in SESSION_YEARS for d in records.calendar_days(y)])
        sink.records("calendar_eligibility", [d for y in SESSION_YEARS for d in records.calendar_eligibility(y)])
        sink.records("calendar_versions", calendar_versions)
        sink.records("school_events", [d for y in SESSION_YEARS for d in records.school_events(y)])
        sink.records("assessment_windows", [d for y in SESSION_YEARS for d in records.assessment_windows(y)])
        sink.records("posts", records.posts(world))
        sink.records("staff_members", records.staff_members(world))
        sink.records("appointments", records.appointments(world))
        bodies, members = records.governance(world)
        sink.records("governance_bodies", bodies)
        sink.records("governance_members", members)
        sink.records("external_services", records.external_services(world))
        sink.records("admissions", records.admissions(world))
        sink.records("pupils", records.pupils(world))
        sink.records("families", records.families(world))
        sink.records("guardians", records.guardians(world))
        sink.records("guardian_links", records.guardian_links(world))
        sink.records("contact_changes", records.contact_changes(world))
        sink.records("identity_corrections", records.identity_corrections(world))
        self.note("school, calendar, people and staff")
        # -- curriculum, choices, groups, timetable ------------------------------------------------
        sink.records("courses", records.courses())
        sink.records("assessment_schemes", records.assessment_schemes())
        sink.records("time_requirements", records.time_requirements())
        sink.records("subject_choices", records.subject_choices(world))
        sink.records("aptitude_records", records.aptitude_records(world))
        sink.records("enrolments", records.enrolments(world))
        groups = world.groups
        sink.records("teaching_groups", [self._group(g) for g in sorted(groups.groups.values(), key=lambda g: (g["session_year"], g["key"]))])
        sink.records("subject_enrolments", groups.subject_enrolments())
        sink.records("timetable_slots", [r for y in SESSION_YEARS for r in world.timetables[y].records()])
        self.note("curriculum, groups and timetables")
        # -- staffing and attendance -------------------------------------------------------------------
        staffing = world.staffing
        sink.records("staff_leave", [r for y in SESSION_YEARS for r in staffing.leaves[y]])
        sink.records("substitutions", [r for y in SESSION_YEARS for r in staffing.substitutions[y]])
        sink.records("cpd_records", [r for y in SESSION_YEARS for r in staffing.cpd[y]])
        for year in SESSION_YEARS:
            with sink.stream("staff_attendance", session_label(year)) as emit:
                staffing.staff_attendance(year, emit)
        attendance = world.attendance
        for year in SESSION_YEARS:
            with sink.stream("pupil_attendance", session_label(year)) as emit:
                attendance.generate(year, emit)
        sink.records("attendance_condonations", attendance.condonations, id_from=("condonation", ("pupil_key", "session_year")))
        sink.records("exam_absences", attendance.exam_absences, id_from=("exam_absence", ("pupil_key", "date")))
        self.note("staffing and attendance")
        # -- support, assessment, Board, competency -------------------------------------------------------
        inclusion = Inclusion(world).build()
        for name, family in (("needs", "support_needs"), ("plans", "support_plans"), ("consents", "support_consents"),
                             ("assignments", "specialist_assignments"), ("reviews", "support_reviews"),
                             ("accommodations", "accommodations")):
            sink.records(family, inclusion.records[name])
        assessment = Assessment(world, attendance, inclusion).build().retest_elementary()
        board = Board(world, assessment, attendance, inclusion).build()
        self.note("assessment and Board history")
        competency = Competency(world, attendance, assessment)
        sink.records("competency_indicators", competency.catalogue())
        for year in SESSION_YEARS:
            with sink.stream("competency_observations", session_label(year)) as emit:
                competency.observations(year, emit)
            competency.build_evidence(year)
        sink.records("term_grades", competency.term_grades)
        sink.records("practical_evidence", competency.evidence)
        self.note("competency evidence")
        # -- meetings and reports ------------------------------------------------------------------------------
        meetings = Meetings(world, attendance, assessment, inclusion).build()
        reports = Reports(world, attendance, assessment, competency, board, meetings).build()
        for year in SESSION_YEARS:
            with sink.stream("feedback", session_label(year)) as emit:
                reports.feedback(year, emit)
        sink.records("assessment_events", assessment.events)
        for year in SESSION_YEARS:
            sink.records("assessment_outcomes", assessment.outcomes[year], part=session_label(year))
        sink.records("subject_results", assessment.results)
        sink.records("reexaminations", assessment.reexams)
        sink.records("missing_sources", assessment.missing)
        for name in ("candidates", "entries", "submissions", "examiners", "attempts", "statements", "completions"):
            sink.records(f"board_{name}" if name != "completions" else "xii_completions", getattr(board, name))
        sink.expected("board_reference_distribution", board.reference)
        sink.records("reports", reports.reports)
        sink.records("report_corrections", reports.corrections)
        sink.records("report_supplements", reports.supplements)
        sink.records("stage_summaries", reports.stage_summaries)
        sink.records("promotions", reports.promotions)
        sink.records("ptms", meetings.ptms)
        sink.records("ptm_invitations", meetings.invitations)
        sink.records("need_meetings", meetings.need_based)
        sink.records("orientations", [{k: v for k, v in o.items() if k != "invitations"} for o in meetings.orientations])
        sink.records("orientation_invitations", [dict(i, orientation_id=o["id"]) for o in meetings.orientations for i in o["invitations"]])
        self.note("reports, feedback and meetings")
        # -- houses, councils, clubs, events ---------------------------------------------------------------
        activities = Activities(world, attendance).build()
        activities.number_awards()
        sink.records("houses", [{"id": uid("house", key), "key": key, "name": name, "colour": colour} for key, name, colour in HOUSES])
        sink.records("house_memberships", activities.memberships)
        sink.records("clubs", [{"id": uid("club", key), "key": key, "name": name} for key, name in CLUBS])
        sink.records("council_appointments", activities.council_appointments)
        sink.records("council_vacancies", activities.council_vacancies)
        club_sessions = []
        for year in SESSION_YEARS:
            with sink.stream("club_participation", session_label(year)) as emit:
                club_sessions += activities.club_records(year, emit)
        sink.records("club_sessions", club_sessions)
        sink.records("teams", activities.teams)
        sink.records("team_members", activities.team_members)
        sink.records("contests", activities.contests)
        sink.records("contest_results", activities.contest_results)
        sink.records("awards", activities.awards)
        sink.records("house_points", activities.house_points)
        sink.records("house_totals", activities.house_totals)
        for year in SESSION_YEARS:
            with sink.stream("event_participation", session_label(year)) as emit:
                activities.event_participation(year, emit)
        self.note("houses, councils, clubs and events")
        # -- transport and fees ----------------------------------------------------------------------------------
        transport = Transport(world, attendance).build()
        for year in SESSION_YEARS:
            with sink.stream("trips", session_label(year)) as trip_emit, sink.stream("boarding", session_label(year)) as board_emit:
                transport.trips(year, trip_emit, board_emit)
        for name, family in (("routes", "routes"), ("route_versions", "route_versions"), ("stops", "stops"), ("vehicles", "vehicles"),
                             ("validity", "validity_records"), ("crew_assignments", "crew_assignments"),
                             ("assignments", "transport_assignments"), ("stop_changes", "stop_changes"),
                             ("temp_pickups", "temporary_pickups"), ("swaps", "bus_substitutions"),
                             ("crew_substitutions", "crew_substitutions"), ("cancellations", "trip_cancellations"),
                             ("waitlist", "transport_waitlist"), ("turnarounds", "turnaround_checks")):
            sink.records(family, getattr(transport, name), id_from=("turnaround_check", ("session", "bus_route_pair")) if name == "turnarounds" else None)
        self.note("transport")
        fees = Fees(world, transport).build()
        for name, family in (("schedule", "fee_schedules"), ("awards", "concession_awards"), ("charges", "fee_charges"),
                             ("concessions", "fee_concessions"), ("credit_notes", "credit_notes"), ("payments", "payments"),
                             ("receipts", "receipts"), ("notifications", "bank_notifications"), ("allocations", "allocations"),
                             ("refunds", "refunds"), ("returned_cheques", "returned_cheques"),
                             ("corrections", "allocation_corrections"), ("duplicates", "duplicate_notifications"),
                             ("balances", "fee_balances")):
            sink.records(family, getattr(fees, name))
        sink.records("credit_carried", getattr(fees, "carried", []))
        self.note("fees")
        # -- time, authority, provenance --------------------------------------------------------------------------
        delivered, checks = build_hours(world)
        sink.records("delivered_time", delivered)
        sink.records("time_checks", checks)
        responsibilities = [r for y in SESSION_YEARS for r in world.timetables[y].responsibilities] + activities.responsibilities
        sink.records("responsibilities", responsibilities)
        authority, changes = build_authority(world, activities)
        sink.records("authority_assignments", authority)
        sink.records("authority_changes", changes)
        facts, resolutions, corrections = build_provenance(world, assessment, reports, board, fees, calendar_versions)
        sink.records("unresolved_facts", facts)
        sink.records("fact_resolutions", resolutions)
        sink.records("corrections", corrections)
        self.note("time, authority and provenance")
        self.built = {"assessment": assessment, "board": board, "reports": reports, "meetings": meetings, "activities": activities,
                      "transport": transport, "fees": fees, "inclusion": inclusion, "competency": competency, "attendance": attendance}
        return self

    def _group(self, group):
        pop = self.world.population
        return {"id": group["id"], "key": group["key"], "session": session_label(group["session_year"]), "class": group["class"],
                "course": group["course"], "kind": group["kind"], "sections": group["sections"], "role": group["role"],
                "parent_group_id": group["parent_group_id"], "member_pupil_ids": [pop.pupils[k]["id"] for k in group["members"]],
                "size": len(group["members"])}
