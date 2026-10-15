"""The data dictionary written to canonical/dictionaries.json.

Contract, "Reproducible structure": include dictionaries, allowed statuses,
relationship keys, date-boundary conventions, uniqueness constraints and
rounding/selection rules. Descriptions and rules are written here; the
allowed values of status-like fields are collected from the records as they
are written (canonical.py), so the dictionary cannot drift from the data.
"""

CONVENTIONS = {
    "label": "Fictional demo data: NextGen Public School. No real pupil, parent, staff member, vehicle or certificate.",
    "encoding": "UTF-8 JSON Lines, one record per line, keys sorted, no trailing spaces",
    "ids": "UUIDv5 in the namespace uuid5(NAMESPACE_URL, 'https://userahat.com/nextgen/v1'); id = uuid5(namespace, '<entity>:<stable key>'). "
           "Names, roll numbers, admission numbers and phone numbers are never identity keys.",
    "human_numbers": "admission A<yy>-<nnnn>, employee E-<nnnn>, receipt R/<session>/<nnnnnn>, report NGPS/HPC/<session>/<MY|AN>/<nnnn>; "
                     "kept as strings so leading zeros survive",
    "dates": "ISO 8601 calendar dates (YYYY-MM-DD) in Asia/Kolkata",
    "timestamps": "recorded_at and similar fields are ISO 8601 with the +05:30 offset (Asia/Kolkata)",
    "effective_vs_recorded": "effective_date / valid_from say when a fact holds; recorded_at says when the school wrote it down",
    "date_ranges": "inclusive at both ends (starts_on..ends_on, valid_from..valid_to); a null end means still in force at the record cutoff",
    "sessions": "a session runs 1 April to 31 March and is labelled '2021-22'; records stop at the cutoff, 2027-03-31; nothing later is generated",
    "money": "integer paise (100 paise = 1 rupee); never floating point",
    "marks": "decimal strings (exact, or half-up to four places where a fraction does not terminate); raw and weighted values kept separately",
    "reference_fields": {
        "pupil_id": "pupils", "enrolment_id": "enrolments", "family_id": "families", "guardian_id": "guardians",
        "*_guardian_id(s)": "guardians", "person_id / *_person_id(s)": "staff_members (or guardians or governance_members for SMC members)",
        "group_id": "teaching_groups", "event_id": "assessment_events or school_events (by family)", "charge_id": "fee_charges",
        "payment_id": "payments", "report_id / report_v1_id / report_v2_id": "reports", "statement_id": "board_statements",
        "candidate_id": "board_candidates", "room_id": "rooms", "route_id": "routes", "stop_id": "stops", "vehicle_id": "vehicles",
        "trip_id": "trips", "assignment_id": "transport_assignments", "team_id": "teams", "contest_id": "contests",
        "club_session_id": "club_sessions", "plan_id": "support_plans", "need_id": "support_needs", "award_id": "concession_awards",
        "source_id / source_ids": "docs/nextgen-reference-sources.json registry ids",
    },
    "excluded_by_design": ["pupil withdrawals, transfers and returns", "forced repeat years", "artificial Section moves",
                           "reserved admission quotas and statutory-entitlement fee cases", "a Hindi-medium option",
                           "payroll, inventory, procurement, general accounts and library transactions", "audio files"],
}

RULES = {
    "attendance_states": "present, absent_unexcused, absent_approved and exempt are different states; closed dates, pre-admission dates and "
                         "X/XII Board study-leave dates produce no attendance record",
    "attendance_percent": "(present + exempt) / eligible enrolled days; III-VIII attendance marks use the integer percent rounded half-up: "
                          "96-100 -> 5, 91-95 -> 4, 86-90 -> 3, 81-85 -> 2, 76-80 -> 1, 75 or less -> 0",
    "elementary_result": "III-VIII: mid-year paper scaled to 20 + annual paper scaled to 50 + internal 30 (six components of 5); each contribution and "
                         "the total rounded half-up; V needs 33/100 and 18/70, VIII 33/100 and 13/50; grace at most 5 a subject only after the "
                         "paper minimum; re-examination scaled to 70 with internal 30 carried, no grace",
    "periodic_tests": "III-VIII: mean of the two periodic tests scaled to 5; IX-X: best two of three periodic tests (25 each) scaled to 5",
    "secondary_result": "IX: mid-year 30 + annual 50 from 80-mark papers + internal 20; legacy: 33 overall and 25% of the annual paper; "
                        "new IX (2025-26): 33% in weighted external and in internal separately and 25% of each annual paper",
    "senior_result": "XI: theory weighted by the Delhi 2022 school-year weights plus the subject's internal or practical part; "
                     "33 overall, 33% of theory and of internal/practical, 25% of the annual paper",
    "selection": "where a component takes 'best two', ties keep the earlier event; absent periodic tests with approval are re-taken within a week",
    "rounding": "half-up at each contribution and at the final total; unrounded values kept beside the rounded ones",
    "versions": "a correction creates a new version that names the one it supersedes (supersedes_id); the original stays",
    "as_of": "a report shows only what was recorded by its issue date; later results arrive as report_supplements",
    "board": "Board statements are simulated and labelled 'SIMULATED RESULT'; grade boundaries come from a synthetic external reference "
             "distribution kept under expected/, never from NextGen's own cohort",
    "house_points": "first 10, second 6, third 4; tied houses share the average of the places they occupy and the next place is skipped; "
                     "cancelled events award nothing",
    "fees": "tuition billed monthly on the 1st, due on the 10th; transport by distance band, none in June, pro-rated by calendar days "
            "for part months; the largest applicable voluntary concession only; allocations go to the oldest due charge first; "
            "a concession is never a payment",
    "transport": "48 pupil seats a bus; an authorised adult receives Balvatika-V pupils at the stop; temporary pickups need a dated "
                 "written authorisation; classroom and transport attendance are separate",
    "uniqueness": "every record's id is unique within its family and across the package, with one deliberate exception: a person who is "
                  "both a staff member and a guardian keeps one person id in staff_members and guardians (the same human in two roles); "
                  "other natural keys are listed per family",
}

# Fields whose distinct values are collected into allowed_values.
VALUE_FIELDS = {"status", "state", "kind", "outcome", "role", "method", "head", "purpose", "direction", "reason_key", "relationship",
                "structure", "category", "pool", "measure", "form", "card", "period", "catalogue", "scale", "level", "leave_type",
                "transport_band", "council", "grid", "day_kind", "point", "action", "result", "attempt", "subject", "gate", "met",
                "house", "club", "field", "noticed_by", "session", "class", "section", "fuel", "applies_to", "member_kind", "type",
                "media_type", "completeness", "domain", "language"}


def family(description, unique=None, group=None, optional=None):
    """A family's dictionary entry. `optional` names the fields only some records carry, by design; every other field is
    on every record, and validate/schema_refs.py fails a field that is missing from some records without being listed."""
    return {"description": description, "unique": unique or ["id"], "group": group, "optional": sorted(optional or [])}


# Fields that only some records of a family carry, and why (a result kind, a scheme's own parts, a late change).
SCHEME_PARTS = ["annual_scope", "basis", "class", "components", "course", "external_examiner_appointed_by_cbse", "form_components",
                "forms", "grades", "hpe_strands", "internal", "internal_kind", "internal_max", "levels", "notes", "paper_max",
                "paper_minutes", "paper_sections", "practical_components", "practical_max", "projects", "pt_count", "pt_max",
                "pt_rule", "qualifying", "rounding", "rule", "sewa_project", "statuses", "term_split_basis", "theory_max", "title",
                "weights", "written_checks", "xi_weights"]


FAMILIES = {
    # school and rulebook
    "school": family("The fictional school", group="school"),
    "sessions": family("The six sessions, 2021-22 to 2026-27", ["id", "label"], "school"),
    "terms": family("Two terms per session", ["id", "session+number"], "school"),
    "class_levels": family("The 15 Class levels, Balvatika-I to XII, with their stage", ["id", "name"], "school"),
    "section_sessions": family("450 Section-sessions (15 Classes x 5 Sections x 6 sessions)", ["id", "session+class+section"], "school"),
    "rooms": family("Home rooms, labs, workshops and other spaces", ["id", "key"], "school"),
    "policies": family("Dated school policies; a new version supersedes the old", ["id", "policy_key+version"], "school"),
    "rule_sources": family("Which official source each rule rests on (registry id and locator)", group="school"),
    "calendar_days": family("Every date of every session with its open/closed status per stage and closure reasons", ["id", "date"], "calendar"),
    "calendar_eligibility": family("X and XII Board study-leave windows (dates with no attendance record)", group="calendar"),
    "calendar_versions": family("Published calendar versions; each PTM move is a new version", ["id", "session+version"], "calendar"),
    "school_events": family("The 24 major events of each session (120), with cancellations", group="calendar"),
    "assessment_windows": family("Dated windows for tests, exams, pre-boards, Board papers and report issue", group="calendar",
                                 optional=["board", "note"]),  # Board windows say so; some windows carry a note
    # governance and staff
    "governance_bodies": family("The fictional society and the School Management Committee", group="governance",
                                optional=["members", "registered_on", "registration_no"]),  # the society is registered; the SMC lists members
    "governance_members": family("Society office-bearers, the Manager and SMC members with dated terms", group="governance",
                                 optional=["member_kind"]),  # SMC members only
    "external_services": family("The visiting medical practitioner (a service, not a staff post)", group="governance"),
    "posts": family("The 286 funded posts", ["id", "post_key"], "staff", optional=["focus", "wing"]),  # Special Educators; Vice Principals
    "staff_members": family("The 336 people who held posts across the six sessions", ["id", "employee_no"], "staff"),
    "appointments": family("Each appointment of a person to a post, including the 40 replacements", ["id", "letter_no"], "staff"),
    "responsibilities": family("Dated responsibilities (Class teacher, coordinator, HoD, house master, council adviser)", ["id", "session+role+scope"], "staff",
                               optional=["periods_a_week"]),  # timetabled responsibilities only
    "authority_assignments": family("Basic school authority per session (who releases reports, owns records, records changes)", ["id", "session+role+scope"], "staff"),
    "authority_changes": family("A change of holder for the same role and scope between sessions, with its order number", group="staff"),
    "staff_leave": family("Leave spans with type and approval", group="staff"),
    "substitutions": family("Every lesson covered while its teacher was on leave", group="staff"),
    "cpd_records": family("Continuing professional development hours (25 external + 25 in-house a year)", group="staff"),
    "staff_attendance": family("One record per staff member per contracted working date", ["id", "person_id+date"], "staff"),
    # pupils and families
    "pupils": family("The 3,500 pupils with names, aliases, date of birth and identity history", ["id", "admission_no"], "people"),
    "families": family("Families with address history", group="people"),
    "guardians": family("Parents and other guardians, with contact history", group="people"),
    "guardian_links": family("Pupil-guardian relationships with contact, pickup and fee-payer flags", ["id", "pupil_id+guardian_id"], "people"),
    "contact_changes": family("Dated guardian phone, email and address changes", group="people"),
    "identity_corrections": family("Dated corrections of a pupil's name or date of birth, original kept", group="people"),
    "admissions": family("One admission per pupil (opening pupils keep their pre-2021 admission)", ["id", "admission_no"], "people"),
    "enrolments": family("15,750 session enrolments with Class, Section and roll number", ["id", "pupil_id+session"], "people"),
    "promotions": family("Provisional and final promotion of every non-XII enrolment", ["id", "from_enrolment_id"], "people"),
    "xii_completions": family("875 normal XII completions with the Board outcome date", group="people"),
    "subject_choices": family("Language, IT 402, Mathematics paper and XI combination choices", group="people",
                              optional=["basis_source_id", "sixth_subject", "stream", "subjects"]),  # XI combinations; sourced choices
    "aptitude_records": family("Principal's aptitude records letting Basic Mathematics pupils take Mathematics 041 in XI", group="people"),
    # curriculum and timetable
    "courses": family("Every course with its official code or the reason it has none", ["id", "key"], "curriculum"),
    "assessment_schemes": family("Versioned assessment schemes with components, maxima and sources", ["id", "key"], "curriculum",
                                 optional=SCHEME_PARTS),  # each scheme carries only its own parts
    "time_requirements": family("Time requirements checked per Section (RTE floors, CT/AI, Kaushal Bodh, syllabus hours)", group="curriculum",
                                optional=["courses", "integrated_periods_a_week"]),  # course-specific requirements only
    "teaching_groups": family("Whole-Section groups, option bands, practical batches and clubs with members", ["id", "key"], "curriculum"),
    "subject_enrolments": family("Every pupil-course-session with its groups and batches", ["id", "pupil_id+session+course"], "curriculum"),
    "timetable_slots": family("The recurring weekly timetable: group, teacher, room, day and periods", group="curriculum"),
    "delivered_time": family("Periods and hours each Section-course actually received", group="curriculum"),
    "time_checks": family("Each time requirement checked per Section-session", group="curriculum"),
    # attendance
    "pupil_attendance": family("One record per enrolled pupil per eligible school date", ["id", "pupil_id+date"], "attendance"),
    "attendance_condonations": family("The one authorised attendance-shortage case per session", group="attendance"),
    "exam_absences": family("Planned medical and sports absences on exam days", group="attendance"),
    # support
    "support_needs": family("Identified support needs with evidence", group="support"),
    "support_plans": family("Support plans per session", group="support"),
    "support_consents": family("Family consent for each plan", group="support"),
    "specialist_assignments": family("Special Educator caseload assignments", group="support"),
    "support_reviews": family("Dated plan reviews", group="support"),
    "accommodations": family("Accommodations with scope and valid dates (not exemptions)", group="support"),
    # competency and assessment
    "competency_indicators": family("The finite catalogue of learning areas and indicators per stage", group="assessment"),
    "competency_observations": family("At least one observation per pupil, learning area and teaching month", ["id", "pupil_id+area+month"], "assessment"),
    "term_grades": family("Term grades per pupil and learning area on the stage's scale", group="assessment"),
    "practical_evidence": family("Each pupil's required experiments, files, programs, projects and vivas", group="assessment"),
    "assessment_events": family("Every defined assessment event (tests, papers, components, retests)", ["id", "key"], "assessment"),
    "assessment_outcomes": family("Every eligible pupil's outcome on every event, with versions", ["id", "event_id+pupil_id+version"], "assessment"),
    "subject_results": family("Calculated subject results with contributions, grace and status", group="assessment",
                              optional=["annual_paper_raw", "attendance_percent", "external_weighted", "grade_scale", "role",
                                        "supersedes_id", "version"]),  # by stage and kind; corrected results carry versions
    "reexaminations": family("V/VIII re-examinations, IX/XI compartments and medically missed annual papers", group="assessment",
                             optional=["note"]),  # a case whose April paper falls after the cutoff says so
    "missing_sources": family("Mark sheets missing at entry and how they were resolved", group="assessment"),
    "board_candidates": family("X and XII Board candidates with eligibility (75% attendance)", group="board"),
    "board_entries": family("Board subject entries per candidate", group="board"),
    "board_submissions": family("School internal/practical/project submissions to the Board", group="board"),
    "board_examiners": family("Internal and external examiner assignments for XII practicals", group="board"),
    "board_attempts": family("Each Board attempt: main, X second opportunity, XII supplementary", group="board",
                             optional=["note", "purpose"]),  # X second attempts: improvement or compartment; papers whose result comes after the cutoff
    "board_statements": family("Simulated Board result statements and their amended versions", group="board"),
    # reports and meetings
    "reports": family("31,500 formal reports plus 34 corrected versions (snapshot as of the issue date)", ["id", "pupil_id+session+period+version"], "reports"),
    "report_corrections": family("The 30 report corrections with reasons and both versions", group="reports",
                                 optional=["course", "outcome_v1_id", "outcome_v2_id", "result_total_after", "result_total_before",
                                           "result_v1_id", "result_v2_id"]),  # mark corrections only
    "report_supplements": family("Results issued after the annual report (re-examination, compartment, Board)", group="reports",
                                 optional=["result_id", "statement_id"]),  # a school result or a Board statement
    "stage_summaries": family("Stage-end summaries for II, V, VIII, X and XII, issued with the annual report", group="reports"),
    "feedback": family("Monthly teacher feedback per active pupil and teaching month, linked to evidence then available", ["id", "pupil_id+month"], "reports"),
    "ptms": family("The 20 regular PTMs with dates and moves", group="meetings"),
    "ptm_invitations": family("Every family's invitation, outcome, participants and notes for every PTM", ["id", "ptm_id+pupil_id"], "meetings"),
    "need_meetings": family("Twenty need-based meetings per session", group="meetings"),
    "orientations": family("The 2025-26 new-IX curriculum orientation", group="meetings"),
    "orientation_invitations": family("IX families' orientation invitations and attendance", group="meetings"),
    # activities
    "houses": family("The four houses", ["id", "key"], "activities"),
    "house_memberships": family("Every pupil's dated house membership", ["id", "pupil_id"], "activities"),
    "clubs": family("The ten clubs", ["id", "key"], "activities"),
    "council_appointments": family("160 council appointments plus 10 replacements", group="activities"),
    "council_vacancies": family("One vacancy per council per session", group="activities"),
    "club_sessions": family("Every scheduled club meeting on working Saturdays", group="activities"),
    "club_participation": family("Every club member's state for every scheduled club meeting", ["id", "club_session_id+pupil_id"], "activities"),
    "teams": family("School teams and house teams", group="activities"),
    "team_members": family("Team memberships", group="activities"),
    "contests": family("Contests inside house competitions, with entrants", group="activities"),
    "contest_results": family("Each house's place and points in each contest", ["id", "contest_id+house"], "activities"),
    "awards": family("Certificates for first to third places", ["id", "certificate_no"], "activities"),
    "house_points": family("The house points ledger, one line per contest result", group="activities"),
    "house_totals": family("House totals and ranks per session (reconcile with house_points)", group="activities"),
    "event_participation": family("Every pupil scheduled for an event: role and state", ["id", "event_id+pupil_id"], "activities"),
    # transport
    "routes": family("The 21 routes", ["id", "code"], "transport"),
    "route_versions": family("Each route's stops and times per session", group="transport"),
    "stops": family("Stops per route-session with AM and PM times", group="transport"),
    "vehicles": family("19 buses (18 operating, 1 spare), 48 pupil seats each", group="transport"),
    "validity_records": family("Fictional dated fitness, insurance, permit, pollution, licence and verification records", group="transport"),
    "crew_assignments": family("Drivers and attendants per bus per session, with spares", group="transport"),
    "transport_assignments": family("Dated pupil assignments to a route and stop", group="transport"),
    "stop_changes": family("Ten stop changes per session", group="transport"),
    "temporary_pickups": family("Twenty dated temporary pickup authorisations per session", group="transport"),
    "bus_substitutions": family("Six spare-bus substitutions per session", group="transport"),
    "crew_substitutions": family("Spare drivers and attendants covering leave", group="transport"),
    "trip_cancellations": family("Two trip cancellations per session", group="transport"),
    "transport_waitlist": family("Requests that could not be given a seat", group="transport"),
    "turnaround_checks": family("Shared-bus turnaround slack per session", group="transport"),
    "trips": family("Every scheduled AM and PM trip", ["id", "route_code+date+direction"], "transport"),
    "boarding": family("Every scheduled rider's AM boarding and PM handover outcome", ["id", "trip_id+pupil_id"], "transport"),
    # fees
    "fee_schedules": family("The fictional flat tuition and transport tariff", group="fees"),
    "concession_awards": family("Voluntary concession awards: sibling, staff child, dated hardship", group="fees"),
    "fee_charges": family("Every tuition and transport charge line (integer paise)", group="fees",
                          optional=["assignment_id", "stop_change_id"]),  # transport lines; late stop-change supplements
    "fee_concessions": family("The concession applied to each tuition line (largest applicable only)", ["id", "charge_id"], "fees"),
    "credit_notes": family("Credit notes for transport changes billed before they were known", group="fees"),
    "payments": family("Family payments by UPI, bank transfer, cash and cheque", group="fees"),
    "receipts": family("One receipt per payment; cancelled when a cheque is returned", ["id", "receipt_no"], "fees"),
    "bank_notifications": family("Bank/UPI notifications, including duplicates that were ignored", group="fees"),
    "allocations": family("Payment allocations to charges (negative lines reverse earlier ones)", group="fees"),
    "refunds": family("Refunds of money paid twice", group="fees"),
    "returned_cheques": family("Returned cheques with reversed allocations", group="fees"),
    "allocation_corrections": family("Allocations moved to the oldest due month", group="fees"),
    "duplicate_notifications": family("Duplicate bank notifications handled without a second receipt", group="fees"),
    "fee_balances": family("Each pupil's charged, relieved, paid and outstanding totals at every session end and at the cutoff", group="fees"),
    "credit_carried": family("Family credit carried beyond 2025-26 (may be empty)", group="fees"),
    # provenance
    "unresolved_facts": family("Facts that were open when first recorded", group="provenance"),
    "fact_resolutions": family("How and when each open fact was resolved", ["id", "fact_id"], "provenance"),
    "corrections": family("One index of every correction across families, originals retained", group="provenance"),
    "source_artifacts": family("Every rendered document under sources/complete with its path, SHA-256, size, page/sheet/row count, issue "
                               "date, version and the version it supersedes", ["id", "path"], "provenance"),
    "canonical_links": family("Which canonical records each rendered document carries: either one record_id, or a selector matching "
                              "record_count records (each selector key is a field that must equal its value, except 'part', the "
                              "per-session file, and 'via:<field>', whose value selects the referenced record in another family)",
                              ["id", "artifact_id+family+record_id|selector"], "provenance"),
}
