# NextGen package validation

Fictional demo data: NextGen Public School.

Produced by `scripts/nextgen/validate_package.py`, whose validators (`scripts/nextgen/validate/`) never import the generator: every rule is re-derived from `docs/nextgen-plan.json`, the approved documents and the package's own files.

Reproduce: `cd scripts/nextgen && .venv/bin/python validate_package.py`. Result: **all checks passed with zero failures** (57 checks, 0 failures).

| Check | What it verifies | Expected | Actual | Failures |
| --- | --- | ---: | ---: | ---: |
| `schema_types` | Every record's fields and JSON types match canonical/schema.json, and a field missing from some records is declared optional | 9,384,963 | 9,384,963 | 0 |
| `ids_unique` | Ids are unique within each family and across the package (the staff-parent person exception only) | 9,384,963 | 9,384,963 | 0 |
| `references_resolve` | Every *_id / *_ids value, nested ones included, resolves to a record in the package (registry ids to the registry) | 32,014,959 | 32,014,959 | 0 |
| `population_flow` | 35 per Section, 175 per Class, 2,625 per session, 175 new Balvatika-I a year, 3,325 pupils, one Class up each April, no withdrawal, return, repeat or Section move except at XI | 13,583 | 13,583 | 0 |
| `ages_and_chronology` | Age on 31 March before entry (Balvatika-I 3+, one more per Class), birth before admission, admission before enrolment, guardians old enough for their children, dated records inside the record period | 376,990 | 376,990 | 0 |
| `excluded_scenarios_absent` | No withdrawal, transfer, return, repeat, reserved-admission or alternative-medium record | 15,229 | 15,229 | 0 |
| `family_records` | A child shares the father's surname and a mother with another surname marks the family as having different surnames; a staff parent's occupation is their NextGen post; contact changes fall while a child is enrolled | 6,370 | 6,370 | 0 |
| `calendar_open_days` | Every date's Balvatika and I-XII open flags equal the plan's calendar (validate_brief.py rule) | 1,826 | 1,826 | 0 |
| `pupil_attendance_keys` | One attendance record per enrolled pupil and eligible date (stage open days less Board study leave); none on closed or ineligible dates | 2,905,000 | 2,905,000 | 0 |
| `staff_attendance_keys` | One record per post holder (on 1 April) and contracted date: I-XII open days, Balvatika days for early-years assistants | 329,207 | 329,207 | 0 |
| `assessment_outcome_keys` | Every eligible pupil has an outcome for every event of their group: all members for a regular event, the approved absentees for a re-test, the named pupil for an April paper | 324,788 | 324,788 | 0 |
| `outcome_versions` | Each pupil-event chain starts at version 1 and every later version names the one it supersedes | 324,788 | 324,788 | 0 |
| `report_keys` | Two formal reports (mid-year, annual) per enrolment, and a version 2 for each of the 30 corrections | 26,280 | 26,280 | 0 |
| `ptm_invitation_keys` | Every enrolled pupil's family is invited to each of the session's four PTMs | 52,500 | 52,500 | 0 |
| `feedback_keys` | One monthly feedback note per enrolled pupil for each month with eligible days for the Class | 140,875 | 140,875 | 0 |
| `competency_observation_keys` | At least one observation (or a dated not-observed reason) per pupil, stage learning area and month with eligible days | 744,100 | 744,100 | 0 |
| `term_grade_keys` | One term grade per pupil, stage learning area and term | 137,200 | 137,200 | 0 |
| `fee_charge_keys` | Twelve tuition lines per enrolment; a transport line for every month an assignment covers, never June; supplementary lines only for late stop changes | 203,509 | 203,509 | 0 |
| `trip_keys` | An AM and a PM trip for every route version and open day of the stage it serves | 47,916 | 47,916 | 0 |
| `boarding_keys` | One boarding/handover record per trip and every rider assigned to that route and direction on that date | 1,914,660 | 1,914,660 | 0 |
| `club_participation_keys` | Every member of a club group has a state for each of its Saturday club sessions on which their Class is in school | 191,100 | 191,100 | 0 |
| `event_participation_keys` | Every enrolled pupil of an event's Classes has a state for the event when it falls on their Class's school day | 221,550 | 221,550 | 0 |
| `timetable_clashes` | No teacher, room or pupil is in two lessons at the same clock time on any day | 562,707 | 562,707 | 0 |
| `group_sizes` | Theory groups at most 35 pupils, practical batches at most 18 | 4,341 | 4,341 | 0 |
| `teacher_loads` | Weekly periods within 28 (coordinators 18, heads of department 22), Saturday counted in the same week | 850 | 850 | 0 |
| `teacher_qualifications` | Every lesson's teacher holds a qualification its course requires | 15,791 | 15,791 | 0 |
| `leave_cover` | Every lesson of a teacher on leave that runs that day is covered by a qualified substitute who is free and not on leave; no cover is booked for a lesson that did not run | 24,762 | 24,762 | 0 |
| `delivered_periods` | Delivered periods per Section and course recounted from the slots, the calendar and the lost lessons equal the delivered_time records | 3,985 | 3,985 | 0 |
| `time_requirements` | Time requirements recounted (school days, instructional hours, course hours including the tagged CT/AI periods) equal the time_checks records; gated ones are met | 800 | 800 | 0 |
| `cpd_hours` | Each teacher completes at least 50 CPD hours a session: 25 external, 25 in-house, NPST 12/24/14 | 935 | 935 | 0 |
| `specialist_ratios` | Special Educator caseloads within 1:10 (primary) and 1:15 (above) on every date; counsellor posts at least one per 500 pupils (wellness) and 2 for IX-XII (career) | 47 | 47 | 0 |
| `subject_results_recomputed` | Every subject result's contributions, total, grade and status recomputed from its outcomes under the specification's weights, rounding, minima and grace rules | 36,224 | 36,224 | 0 |
| `report_attendance` | Each report's attendance (present, approved and unexcused absence, exempt, days, percentage) equals a recount of the attendance records up to its as-of date (the original's date for a corrected report); the originals of the planned attendance corrections differ, as their correction records say | 26,280 | 26,280 | 0 |
| `report_as_of` | Each report shows only what was recorded by its issue date: marks as the version current then, results dated by then, competency grades from the term grades, the Board result pending on X/XII annual reports | 26,275 | 26,275 | 0 |
| `report_corrections_applied` | Each corrected report differs from its original exactly in the corrected field, names the version it supersedes and keeps the original | 30 | 30 | 0 |
| `promotions` | Every pupil below XII is promoted once a session to the next Class, provisionally on the annual report and finally by the April paper or the Board result; the next enrolment is in that Class | 12,250 | 12,250 | 0 |
| `board_results` | Board statements: subject total = theory + submitted internal/practical; a subject passes with 33% of the theory maximum and 33 overall; amendments supersede their original; candidates need 75% attendance; every XII completion carries the final result | 4,515 | 4,515 | 0 |
| `exam_timetable` | No pupil has two sittings on a date; one date per Board paper; school assessment dated on open days | 209,431 | 209,431 | 0 |
| `sittings_follow_register` | Every sitting agrees with the pupil's attendance record for its date | 186,072 | 186,072 | 0 |
| `board_grades` | Every Board statement grade is the positional grade its total earns (E when failed) | 9,964 | 9,964 | 0 |
| `fee_charges` | Every charge line recomputed: tuition at the plan's stage rate, transport pro-rated by calendar days at the band rate, no June transport, raised on the 1st and due on the 10th, the largest concession only | 203,557 | 203,557 | 0 |
| `fee_money` | Payments, receipts, allocations, returned cheques, duplicate notifications and refunds reconcile in paise; allocations go to the oldest outstanding month | 109,593 | 109,593 | 0 |
| `duplicate_notifications` | A bank notification received twice is recorded once: no second receipt or allocation | 16 | 16 | 0 |
| `fee_balances` | Each pupil's charged, relieved, paid and outstanding totals recomputed at every session end and at the cutoff; the arrears share at the cutoff reported | 18,200 | 18,200 | 0 |
| `route_timings` | Stop times run in order; AM runs reach school by 7:20 (Balvatika 8:20) and PM runs leave at 1:50 (Balvatika 12:35); riders at the start fit the bus | 105 | 105 | 0 |
| `trip_capacity` | Every trip carries at most its 48 pupil seats; its rider counts equal its boarding records | 47,916 | 47,916 | 0 |
| `trip_crews_and_buses` | Every trip has a bus, driver and attendant with valid fictional papers on the date; none is on two trips at once, and a bus has 10 minutes between runs | 47,906 | 47,906 | 0 |
| `rider_eligibility_handover` | Every rider is enrolled with a school day on the date; Balvatika-V afternoon drops end with a handover to an authorised adult, a dated temporary pickup or a return to school; cancelled trips carry only 'trip cancelled' | 1,914,244 | 1,914,244 | 0 |
| `document_files` | Every rendered document exists with the size and SHA-256 its source_artifact records | 31,454 | 31,454 | 0 |
| `pdf_documents` | Every PDF opens with the recorded page count; every page carries the label; the identifiers are in the text; no missing glyph; no text off the page; fonts embedded | 28,606 | 28,606 | 0 |
| `spreadsheet_and_csv_documents` | Every XLSX opens with the label on each sheet and the recorded sheet count; every CSV parses with the recorded row count and a nextgen-demo- name | 2,847 | 2,847 | 0 |
| `representative_fixtures` | 240 representative files match their inventory (hash), 30 per format and per area, carry their labels, and cover every required feature and matched-pair kind | 240 | 240 | 0 |
| `visual_review` | Every template, stage, period, correction, simulated statement, scan and photo in the stratified set was looked at; each note names the exact file (SHA-256) it judged, so a changed template needs a new review | 49 | 49 | 0 |
| `negative_fixtures` | 60 negative inputs (15 case families x 4) under neutral names, each with an answer key giving an allowed response; family 9 holds the Class X borderline case requiring rule clarification | 60 | 60 | 0 |
| `answer_key_separation` | No input under sources/ or fixtures/ carries an answer-key field; no canonical record or document points at a fixture; every representative fixture's answer key exists and its canonical facts resolve | 31,965 | 31,965 | 0 |
| `corrections_keep_originals` | Every correction names an original that still exists; every superseded report, statement and document keeps its original file | 187 | 187 | 0 |
| `family_counts` | Every canonical family, document family and fixture set has the count its basis predicts | 161 | 161 | 0 |

## Notes and failure examples

- `schema_types`: a field on only some records of a family must be listed as optional in canonical/dictionaries.json
- `ids_unique`: 40 people are both a staff member and a guardian and keep one person id in both families (documented exception); ids in the seven largest families (pupil and staff attendance, boarding, feedback, club and event participation, links) are checked within their family
- `references_resolve`: expected = every reference value found, at any depth; a failure is one that does not resolve; 22 Society/SMC members from outside the school are identified by their governance_members record only
- `population_flow`: 555 Section changes, all at XI entry (stream allocation)
- `competency_observation_keys`: 744,100 observations cover 744,100 pupil-area-month keys
- `fee_charge_keys`: 42 months carry two pro-rated transport lines (stop changes billed before the 1st); 6 supplementary lines for changes known after the 1st
- `time_requirements`: 80 reported-only (not gated) results fall short: IT 402 and HPE syllabus design hours, as the README records
- `cpd_hours`: 850 timetabled teacher-sessions; CPD records for 935 staff-sessions (teachers, specialists, leaders)
- `exam_timetable`: sittings: tests, papers, practical exams, re-tests and April papers; Board papers are the Board's, so only their dates are checked
- `sittings_follow_register`: 12 sittings fall on dates with no register record (April papers after the record period, or Board study leave)
- `fee_money`: 109,593 payments, 211,251 allocation lines (45 reversed), 10 returned cheques, 5 refunds
- `fee_balances`: 79 pupils owe fees at the cutoff 2026-09-28: 3.0% of the 2625 pupils of 2025-26
- `representative_fixtures`: 10 matched pairs; features covered: alias_spelling, faint, formula_with_cached_value, handwritten, identical_names, interview_transcript, leading_zero_ids, mistaken_statement, multi_page, multi_purpose, repeated_content, reply_thread, rotated, stale_cached_total, superseded_version, twin, voice_note_transcript
- `family_counts`: bases: catalogue 4, constant 77, enumeration 13, relation 37, simulated 30

## Family counts

161 families have an independently computed expected count beside the actual one (`validation/expected_counts.json`, bases in `validation/count_bases.json`); 0 differ.

| Family | Basis | Expected | Actual |
| --- | --- | ---: | ---: |
| canonical:accommodations | relation: one accommodation per plan provision | 512 | 512 |
| canonical:admissions | constant: one admission per pupil | 3,325 | 3,325 |
| canonical:allocation_corrections | constant: 3 corrected allocations a session | 15 | 15 |
| canonical:allocations | simulated: allocations that pass the fees reconciliation (check fee_reconciliation) | 211,251 | 211,251 |
| canonical:appointments | constant: one appointment per holder | 326 | 326 |
| canonical:aptitude_records | simulated: records with a unique natural key and sound dates (pupil_id, session, subject) | 12 | 12 |
| canonical:assessment_events | relation: every assessment event has an outcome | 10,561 | 10,561 |
| canonical:assessment_outcomes | enumeration: enumerated pupil-event keys + one version per outcome correction | 324,813 | 324,813 |
| canonical:assessment_schemes | catalogue: catalogue schemes (used by results and events, or defining the X/XII and new-IX areas) | 39 | 39 |
| canonical:assessment_windows | simulated: records with a unique natural key and sound dates (session, kind) | 95 | 95 |
| canonical:attendance_condonations | constant: 1 condonation case a session | 5 | 5 |
| canonical:authority_assignments | simulated: records with a unique natural key and sound dates (session, role, scope, post_key, group_id, valid_from) | 4,572 | 4,572 |
| canonical:authority_changes | relation: each role whose holder changed from one session to the next (subject groups aside) | 19 | 19 |
| canonical:awards | simulated: records with a unique natural key and sound dates (contest_id, pupil_id) | 991 | 991 |
| canonical:bank_notifications | relation: one per UPI or bank payment + the duplicates | 71,452 | 71,452 |
| canonical:board_attempts | relation: one main paper per entry + each second or supplementary paper sat | 9,374 | 9,374 |
| canonical:board_candidates | constant: every X and XII pupil | 1,750 | 1,750 |
| canonical:board_entries | relation: one entry per submitted subject | 9,215 | 9,215 |
| canonical:board_examiners | relation: an internal and an external examiner for each XII group of a subject with a Board-appointed external examiner | 222 | 222 |
| canonical:board_statements | constant: 1,750 main + 100 X second + 25 XII supplementary + 3 amendments a session | 1,890 | 1,890 |
| canonical:board_submissions | relation: one internal/practical submission per entry | 9,215 | 9,215 |
| canonical:boarding | enumeration: independent enumeration (check 2) | 1,914,660 | 1,914,660 |
| canonical:bus_substitutions | constant: 6 spare-bus substitutions a session | 30 | 30 |
| canonical:calendar_days | constant: every date 1 April 2021 to 31 March 2026 | 1,826 | 1,826 |
| canonical:calendar_eligibility | constant: X and XII study leave a session | 10 | 10 |
| canonical:calendar_versions | relation: one calendar a session + one version per moved PTM | 7 | 7 |
| canonical:canonical_links | simulated: records with a unique natural key and sound dates (artifact_id, family, record_id, role, selector) | 1,063,980 | 1,063,980 |
| canonical:class_levels | constant: 15 Class levels Balvatika-I to XII | 15 | 15 |
| canonical:club_participation | enumeration: independent enumeration (check 2) | 191,100 | 191,100 |
| canonical:club_sessions | relation: every club group x every working Saturday of its session | 7,323 | 7,323 |
| canonical:clubs | constant: the agreed ten clubs (brief s6) | 10 | 10 |
| canonical:competency_indicators | catalogue: indicators observed | 87 | 87 |
| canonical:competency_observations | enumeration: one observation (or dated not-observed record) per pupil, area and month | 744,100 | 744,100 |
| canonical:concession_awards | simulated: records with a unique natural key and sound dates (pupil_id, session, kind, applies_to) | 3,352 | 3,352 |
| canonical:contact_changes | relation: one per superseded guardian phone or email and per superseded family address | 120 | 120 |
| canonical:contest_results | relation: four house results per contest held | 592 | 592 |
| canonical:contests | simulated: records with a unique natural key and sound dates (session, key) | 150 | 150 |
| canonical:corrections | relation: one entry per identity and report correction, allocation correction, returned cheque, amended Board statement, superseding result or outcome version, and later calendar version | 142 | 142 |
| canonical:council_appointments | constant: 32 posts a session + one replacement per council a year | 170 | 170 |
| canonical:council_vacancies | constant: one vacancy per council a year | 10 | 10 |
| canonical:courses | catalogue: catalogue courses taught or enrolled | 79 | 79 |
| canonical:cpd_records | simulated: records with a unique natural key and sound dates (person_id, date, time) | 14,025 | 14,025 |
| canonical:credit_carried | relation: no family keeps credit at the cutoff | 0 | 0 |
| canonical:credit_notes | relation: one per late stop change (with its supplement) | 6 | 6 |
| canonical:crew_assignments | constant: 20 drivers + 20 attendants a session | 200 | 200 |
| canonical:crew_substitutions | simulated: records with a unique natural key and sound dates (date, route_code, role) | 1,971 | 1,971 |
| canonical:delivered_time | relation: one per Section and course in the timetable | 3,985 | 3,985 |
| canonical:duplicate_notifications | constant: 3 duplicate notifications a session | 15 | 15 |
| canonical:enrolments | constant: 2,625 places x 5 sessions | 13,125 | 13,125 |
| canonical:event_participation | enumeration: independent enumeration (check 2) | 221,550 | 221,550 |
| canonical:exam_absences | constant: 15 medical + 3 sports exam absences a session | 90 | 90 |
| canonical:external_services | constant: the visiting medical service a session | 5 | 5 |
| canonical:fact_resolutions | relation: one resolution per open fact | 1,828 | 1,828 |
| canonical:families | relation: every family has a child at NextGen | 2,488 | 2,488 |
| canonical:fee_balances | relation: one per pupil enrolled by each session end, and every pupil at the cutoff | 18,200 | 18,200 |
| canonical:fee_charges | enumeration: independent enumeration (check 2) | 203,557 | 203,557 |
| canonical:fee_concessions | relation: one per tuition line with a concession | 38,938 | 38,938 |
| canonical:fee_schedules | simulated: records with a unique natural key and sound dates (band, head, valid_from) | 8 | 8 |
| canonical:feedback | enumeration: independent enumeration (check 2) | 140,875 | 140,875 |
| canonical:governance_bodies | constant: the Society and the SMC | 2 | 2 |
| canonical:governance_members | simulated: records with a unique natural key and sound dates (body_id, full_name, role, starts_on) | 34 | 34 |
| canonical:guardian_links | relation: one link from each pupil to each guardian of the pupil's family | 6,343 | 6,343 |
| canonical:guardians | relation: every guardian is linked to a child | 4,754 | 4,754 |
| canonical:house_memberships | relation: one persistent membership per pupil | 3,325 | 3,325 |
| canonical:house_points | relation: one ledger line per contest result, a result of no points included (dictionary) | 592 | 592 |
| canonical:house_totals | constant: four house totals a session | 20 | 20 |
| canonical:houses | constant: four houses (brief s6) | 4 | 4 |
| canonical:identity_corrections | constant: 35 dated identity corrections (plan table) | 35 | 35 |
| canonical:missing_sources | constant: 3 missing mark sheets a session | 15 | 15 |
| canonical:need_meetings | constant: 20 need-based meetings a session | 100 | 100 |
| canonical:orientation_invitations | constant: every IX family of 2025-26 | 175 | 175 |
| canonical:orientations | constant: the 2025-26 new-IX orientation | 1 | 1 |
| canonical:payments | relation: one payment per receipt | 109,593 | 109,593 |
| canonical:policies | simulated: records with a unique natural key and sound dates (policy_key, effective_date) | 9 | 9 |
| canonical:posts | constant: 286 staffed posts (plan) | 286 | 286 |
| canonical:practical_evidence | simulated: records with a unique natural key and sound dates (pupil_id, session, course, kind, date, title) | 109,299 | 109,299 |
| canonical:promotions | relation: one per enrolment below XII | 12,250 | 12,250 |
| canonical:ptm_invitations | enumeration: independent enumeration (check 2) | 52,500 | 52,500 |
| canonical:ptms | constant: four PTMs a session | 20 | 20 |
| canonical:pupil_attendance | enumeration: independent enumeration (check 2) | 2,905,000 | 2,905,000 |
| canonical:pupils | constant: 2,625 opening pupils + 4 intakes of 175 | 3,325 | 3,325 |
| canonical:receipts | relation: one receipt per payment | 109,593 | 109,593 |
| canonical:reexaminations | simulated: records with a unique natural key and sound dates (pupil_id, session, course) | 63 | 63 |
| canonical:refunds | constant: 1 double payment refunded a session | 5 | 5 |
| canonical:report_corrections | constant: 6 corrections a session | 30 | 30 |
| canonical:report_supplements | relation: one per April result and per Board result | 1,813 | 1,813 |
| canonical:reports | enumeration: independent enumeration (check 2) | 26,280 | 26,280 |
| canonical:responsibilities | constant: 75 Class teachers, 10 HoDs, 5 coordinators, 4 house masters, 2 council advisers a session | 480 | 480 |
| canonical:returned_cheques | constant: 2 returned cheques a session | 10 | 10 |
| canonical:rooms | catalogue: rooms timetabled or homes of a Section, plus the brief's counselling, learning support and infirmary rooms | 104 | 104 |
| canonical:route_versions | constant: each route once a session | 105 | 105 |
| canonical:routes | constant: 3 Balvatika + 18 I-XII routes | 21 | 21 |
| canonical:rule_sources | simulated: records with a unique natural key and sound dates (rule_key, source_id, locator) | 44 | 44 |
| canonical:school | constant: one school | 1 | 1 |
| canonical:school_events | constant: 24 major events a session | 120 | 120 |
| canonical:section_sessions | constant: 75 Sections x 5 sessions | 375 | 375 |
| canonical:sessions | constant: five sessions 2021-22 to 2025-26 | 5 | 5 |
| canonical:source_artifacts | relation: every file under sources/complete | 31,454 | 31,454 |
| canonical:specialist_assignments | relation: one Special Educator assignment per support plan | 283 | 283 |
| canonical:staff_attendance | enumeration: independent enumeration (check 2) | 329,207 | 329,207 |
| canonical:staff_leave | simulated: records with a unique natural key and sound dates (person_id, starts_on) | 8,777 | 8,777 |
| canonical:staff_members | constant: 286 opening holders + 40 replacements | 326 | 326 |
| canonical:stage_summaries | relation: one per annual report of II, V, VIII, X and XII | 4,375 | 4,375 |
| canonical:stop_changes | constant: 10 stop changes a session | 50 | 50 |
| canonical:stops | simulated: records with a unique natural key and sound dates (route_id, session, sequence_am) | 464 | 464 |
| canonical:subject_choices | simulated: records with a unique natural key and sound dates (pupil_id, choice, chosen_in_session) | 4,025 | 4,025 |
| canonical:subject_enrolments | simulated: records with a unique natural key and sound dates (pupil_id, course, session, starts_on) | 132,650 | 132,650 |
| canonical:subject_results | simulated: records with a unique natural key and sound dates (pupil_id, session, course, kind, version) | 36,224 | 36,224 |
| canonical:substitutions | simulated: records with a unique natural key and sound dates (date, unit_key, group_id, start_period) | 24,762 | 24,762 |
| canonical:support_consents | relation: one consent per support plan | 283 | 283 |
| canonical:support_needs | relation: the needs the plans serve | 70 | 70 |
| canonical:support_plans | relation: one plan per support need for each session the pupil is enrolled in from the session the need is identified | 283 | 283 |
| canonical:support_reviews | simulated: records with a unique natural key and sound dates (plan_id, date, kind) | 561 | 561 |
| canonical:teaching_groups | relation: every group is studied by an enrolment or appears in the timetable | 4,341 | 4,341 |
| canonical:team_members | simulated: records with a unique natural key and sound dates (team_id, pupil_id, starts_on) | 1,570 | 1,570 |
| canonical:teams | simulated: records with a unique natural key and sound dates (session, key, house) | 320 | 320 |
| canonical:temporary_pickups | constant: 20 temporary pickups a session | 100 | 100 |
| canonical:term_grades | enumeration: independent enumeration (check 2) | 137,200 | 137,200 |
| canonical:terms | constant: two terms a session | 10 | 10 |
| canonical:time_checks | relation: every requirement x its Classes' Sections x sessions | 800 | 800 |
| canonical:time_requirements | simulated: records with a unique natural key and sound dates (key) | 10 | 10 |
| canonical:timetable_slots | simulated: records with a unique natural key and sound dates (unit_key, group_id, day, start_period, effective_from) | 15,791 | 15,791 |
| canonical:transport_assignments | simulated: records with a unique natural key and sound dates (pupil_id, session, effective_from) | 4,359 | 4,359 |
| canonical:transport_waitlist | simulated: records with a unique natural key and sound dates (pupil_id, session) | 16 | 16 |
| canonical:trip_cancellations | constant: 2 trip cancellations a session | 10 | 10 |
| canonical:trips | enumeration: independent enumeration (check 2) | 47,916 | 47,916 |
| canonical:turnaround_checks | constant: three shared buses a session | 15 | 15 |
| canonical:unresolved_facts | relation: missing mark sheets + April results + Board results | 1,828 | 1,828 |
| canonical:validity_records | simulated: records with a unique natural key and sound dates (subject_id, kind, valid_from) | 975 | 975 |
| canonical:vehicles | constant: 18 operating buses + 1 spare | 19 | 19 |
| canonical:xii_completions | constant: 175 XII completions a session | 875 | 875 |
| documents:activity_results | constant: contract table or the records the family renders | 5 | 5 |
| documents:appointment_letters | constant: contract table or the records the family renders | 326 | 326 |
| documents:attendance_registers | constant: contract table or the records the family renders | 375 | 375 |
| documents:authority_orders | constant: contract table or the records the family renders | 19 | 19 |
| documents:board_statements | constant: contract table or the records the family renders | 1,890 | 1,890 |
| documents:board_submission_registers | constant: contract table or the records the family renders | 10 | 10 |
| documents:family_registers | constant: contract table or the records the family renders | 10 | 10 |
| documents:fee_adjustment_registers | constant: contract table or the records the family renders | 5 | 5 |
| documents:fee_allocation_registers | constant: contract table or the records the family renders | 5 | 5 |
| documents:fee_ledgers | constant: contract table or the records the family renders | 75 | 75 |
| documents:fee_receipt_registers | constant: contract table or the records the family renders | 5 | 5 |
| documents:fee_statements | constant: contract table or the records the family renders | 5 | 5 |
| documents:institutional_packet | constant: contract table or the records the family renders | 65 | 65 |
| documents:marksheets | constant: contract table or the records the family renders | 1,347 | 1,347 |
| documents:meeting_registers | constant: contract table or the records the family renders | 5 | 5 |
| documents:orientation_notices | constant: contract table or the records the family renders | 1 | 1 |
| documents:ptm_circulars | constant: contract table or the records the family renders | 20 | 20 |
| documents:ptm_exports | constant: contract table or the records the family renders | 20 | 20 |
| documents:register_dictionary | constant: contract table or the records the family renders | 1 | 1 |
| documents:report_cards | constant: contract table or the records the family renders | 26,280 | 26,280 |
| documents:result_registers | constant: contract table or the records the family renders | 375 | 375 |
| documents:section_rosters | constant: contract table or the records the family renders | 375 | 375 |
| documents:staff_attendance_exports | constant: contract table or the records the family renders | 5 | 5 |
| documents:staff_registers | constant: contract table or the records the family renders | 10 | 10 |
| documents:transport_route_lists | constant: contract table or the records the family renders | 105 | 105 |
| documents:transport_trip_rosters | constant: contract table or the records the family renders | 105 | 105 |
| documents:transport_validity_registers | constant: contract table or the records the family renders | 5 | 5 |
| documents:xii_completion_registers | constant: contract table or the records the family renders | 5 | 5 |
| fixtures:negative | constant: 15 case families x 4 | 60 | 60 |
| fixtures:representative | constant: 8 formats x 30 English files (owner, 12 October 2026) | 240 | 240 |

## Artifact hashes checked

- `canonical/canonical_links.jsonl`: `0592857c764bb37edd921072d175ddbe4adfacf58afd66a685c4a6f8dae1e3c6`
- `canonical/dictionaries.json`: `a4519f7ddc54c5fd884960180d56e7172a3e0254c4b41988807d1bad0904b611`
- `canonical/schema.json`: `6d6c55343002e5ee0597fc8b45afba51a8728218997f7527bd6923840dabefbe`
- `canonical/source_artifacts.jsonl`: `aff5bb9339e5a76ec3d310293558c13466227da72a690d736883453dafc128c8`
- `docs/nextgen-plan.json`: `cdf69c5e9b25b364cd53340ed5466ea537d61ffb3eebce168db235672c6134a4`
- `expected/representative/pairs.json`: `4c8e5c7903cf1014f3ccabe190eeee6e7e75d61781b4550fcd1afc4570cf4c5e`
- `fixtures/negative/inventory.json`: `2a7ad67eddcb63c21b0cf5561e2050b75ee91e4ab457dffc273da71b30294adc`
- `sources/representative/inventory.json`: `3df031931f4f75fd8ce7434657aca7194a2d3944214865b746a7ad7cfe6f01c4`

## Not supported

- Hindi and mixed-language representative fixtures: dropped by the owner's English-only decision of 12 October 2026 (the contract's 8 x 3 x 10 became 8 x 30 English files).
- Text inside PNG scans and JPEG photos is not read back by machine (no OCR is used); they are covered by the visual review and by the facts in their answer keys.
- Board grades are positional against a synthetic reference distribution kept under expected/; they are not recomputed here, while every Board total, pass and attempt link is.
- The RTE Schedule's teacher working and preparation hours are not encoded: the Act could not be fetched on 12 October 2026.
- The legal and regulatory scope is the approved demo scope only; omitted areas are listed in manifest.json, not certified.

Reproducibility of the whole package (a second generation compared byte for byte) is recorded separately in `validation/reproducibility.json` by `scripts/nextgen/reproduce.py`, after the manifest and archive exist.
