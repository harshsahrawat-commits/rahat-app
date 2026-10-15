# NextGen package validation

Fictional demo data: NextGen Public School.

Produced by `scripts/nextgen/validate_package.py`, whose validators (`scripts/nextgen/validate/`) never import the generator: every rule is re-derived from `docs/nextgen-plan.json`, the approved documents and the package's own files.

Reproduce: `cd scripts/nextgen && .venv/bin/python validate_package.py`. Result: **all checks passed with zero failures** (59 checks, 0 failures).

| Check | What it verifies | Expected | Actual | Failures |
| --- | --- | ---: | ---: | ---: |
| `schema_types` | Every record's fields and JSON types match canonical/schema.json, and a field missing from some records is declared optional | 11,202,020 | 11,202,020 | 0 |
| `ids_unique` | Ids are unique within each family and across the package (the staff-parent person exception only) | 11,202,020 | 11,202,020 | 0 |
| `references_resolve` | Every *_id / *_ids value, nested ones included, resolves to a record in the package (registry ids to the registry) | 38,162,145 | 38,162,145 | 0 |
| `population_flow` | 35 per Section, 175 per Class, 2,625 per session, 175 new Balvatika-I a year, 3,500 pupils, one Class up each April, no withdrawal, return, repeat or Section move except at XI | 16,299 | 16,299 | 0 |
| `ages_and_chronology` | Age on 31 March before entry (Balvatika-I 3+, one more per Class), birth before admission, admission before enrolment, guardians old enough for their children, dated records inside the record period | 448,598 | 448,598 | 0 |
| `excluded_scenarios_absent` | No withdrawal, transfer, return, repeat, reserved-admission or alternative-medium record | 18,031 | 18,031 | 0 |
| `family_records` | A child shares the father's surname and a mother with another surname marks the family as having different surnames; a staff parent's occupation is their NextGen post; contact changes fall while a child is enrolled | 6,726 | 6,726 | 0 |
| `calendar_open_days` | Every date's Balvatika and I-XII open flags equal the plan's calendar (validate_brief.py rule) | 2,191 | 2,191 | 0 |
| `pupil_attendance_keys` | One attendance record per enrolled pupil and eligible date (stage open days less Board study leave); none on closed or ineligible dates | 3,482,850 | 3,482,850 | 0 |
| `staff_attendance_keys` | One record per post holder (on 1 April) and contracted date: I-XII open days, Balvatika days for early-years assistants | 394,657 | 394,657 | 0 |
| `assessment_outcome_keys` | Every eligible pupil has an outcome for every event of their group: all members for a regular event, the approved absentees for a re-test, the named pupil for an April paper | 389,189 | 389,189 | 0 |
| `outcome_versions` | Each pupil-event chain starts at version 1 and every later version names the one it supersedes | 389,189 | 389,189 | 0 |
| `report_keys` | Two formal reports (mid-year, annual) per enrolment, and a version 2 for each of the 30 corrections | 31,534 | 31,534 | 0 |
| `ptm_invitation_keys` | Every enrolled pupil's family is invited to each of the session's four PTMs | 63,000 | 63,000 | 0 |
| `feedback_keys` | One monthly feedback note per enrolled pupil for each month with eligible days for the Class | 169,050 | 169,050 | 0 |
| `competency_observation_keys` | At least one observation (or a dated not-observed reason) per pupil, stage learning area and month with eligible days | 892,150 | 892,150 | 0 |
| `term_grade_keys` | One term grade per pupil, stage learning area and term | 164,500 | 164,500 | 0 |
| `fee_charge_keys` | Twelve tuition lines per enrolment; a transport line for every month an assignment covers, never June; supplementary lines only for late stop changes | 243,387 | 243,387 | 0 |
| `trip_keys` | An AM and a PM trip for every route version and open day of the stage it serves | 57,444 | 57,444 | 0 |
| `boarding_keys` | One boarding/handover record per trip and every rider assigned to that route and direction on that date | 2,261,070 | 2,261,070 | 0 |
| `club_participation_keys` | Every member of a club group has a state for each of its Saturday club sessions on which their Class is in school | 228,200 | 228,200 | 0 |
| `event_participation_keys` | Every enrolled pupil of an event's Classes has a state for the event when it falls on their Class's school day | 266,175 | 266,175 | 0 |
| `timetable_clashes` | No teacher, room or pupil is in two lessons at the same clock time on any day | 675,321 | 675,321 | 0 |
| `group_sizes` | Theory groups at most 35 pupils, practical batches at most 18 | 5,208 | 5,208 | 0 |
| `teacher_loads` | Weekly periods within 28 (coordinators 18, heads of department 22), Saturday counted in the same week | 1,020 | 1,020 | 0 |
| `teacher_qualifications` | Every lesson's teacher holds a qualification its course requires | 18,968 | 18,968 | 0 |
| `leave_cover` | Every lesson of a teacher on leave that runs that day is covered by a qualified substitute who is free and not on leave; no cover is booked for a lesson that did not run | 29,626 | 29,626 | 0 |
| `delivered_periods` | Delivered periods per Section and course recounted from the slots, the calendar and the lost lessons equal the delivered_time records | 4,780 | 4,780 | 0 |
| `time_requirements` | Time requirements recounted (school days, instructional hours, course hours including the tagged CT/AI periods) equal the time_checks records; gated ones are met | 960 | 960 | 0 |
| `cpd_hours` | Each teacher completes at least 50 CPD hours a session: 25 external, 25 in-house, NPST 12/24/14 | 1,122 | 1,122 | 0 |
| `specialist_ratios` | Special Educator caseloads within 1:10 (primary) and 1:15 (above) on every date; counsellor posts at least one per 500 pupils (wellness) and 2 for IX-XII (career) | 57 | 57 | 0 |
| `subject_results_recomputed` | Every subject result's contributions, total, grade and status recomputed from its outcomes under the specification's weights, rounding, minima and grace rules | 43,327 | 43,327 | 0 |
| `report_attendance` | Each report's attendance (present, approved and unexcused absence, exempt, days, percentage) equals a recount of the attendance records up to its as-of date (the original's date for a corrected report); the originals of the planned attendance corrections differ, as their correction records say | 31,534 | 31,534 | 0 |
| `report_as_of` | Each report shows only what was recorded by its issue date: marks as the version current then, results dated by then, competency grades from the term grades, the Board result pending on X/XII annual reports | 31,528 | 31,528 | 0 |
| `report_corrections_applied` | Each corrected report differs from its original exactly in the corrected field, names the version it supersedes and keeps the original | 34 | 34 | 0 |
| `promotions` | Every pupil below XII is promoted once a session to the next Class, provisionally on the annual report and finally by the April paper or the Board result; the next enrolment is in that Class | 14,700 | 14,700 | 0 |
| `board_results` | Board statements: subject total = theory + submitted internal/practical; a subject passes with 33% of the theory maximum and 33 overall; amendments supersede their original; candidates need 75% attendance; every XII completion carries the final result | 5,040 | 5,040 | 0 |
| `exam_timetable` | No pupil has two sittings on a date; one date per Board paper; school assessment dated on open days | 251,272 | 251,272 | 0 |
| `sittings_follow_register` | Every sitting agrees with the pupil's attendance record for its date | 223,296 | 223,296 | 0 |
| `board_grades` | Every Board statement grade is the positional grade its total earns (E when failed) | 9,964 | 9,964 | 0 |
| `fee_charges` | Every charge line recomputed: tuition at the plan's stage rate, transport pro-rated by calendar days at the band rate, no June transport, raised on the 1st and due on the 10th, the largest concession only | 243,444 | 243,444 | 0 |
| `fee_money` | Payments, receipts, allocations, returned cheques, duplicate notifications and refunds reconcile in paise; allocations go to the oldest outstanding month | 131,378 | 131,378 | 0 |
| `duplicate_notifications` | A bank notification received twice is recorded once: no second receipt or allocation | 19 | 19 | 0 |
| `fee_balances` | Each pupil's charged, relieved, paid and outstanding totals recomputed at every session end and at the cutoff; the arrears share at the cutoff reported | 18,375 | 18,375 | 0 |
| `route_timings` | Stop times run in order; AM runs reach school by 7:20 (Balvatika 8:20) and PM runs leave at 1:50 (Balvatika 12:35); riders at the start fit the bus | 126 | 126 | 0 |
| `trip_capacity` | Every trip carries at most its 48 pupil seats; its rider counts equal its boarding records | 57,444 | 57,444 | 0 |
| `trip_crews_and_buses` | Every trip has a bus, driver and attendant with valid fictional papers on the date; none is on two trips at once, and a bus has 10 minutes between runs | 57,432 | 57,432 | 0 |
| `rider_eligibility_handover` | Every rider is enrolled with a school day on the date; Balvatika-V afternoon drops end with a handover to an authorised adult, a dated temporary pickup or a return to school; cancelled trips carry only 'trip cancelled' | 2,260,583 | 2,260,583 | 0 |
| `document_files` | Every rendered document exists with the size and SHA-256 its source_artifact records | 37,310 | 37,310 | 0 |
| `pdf_documents` | Every PDF opens with the recorded page count; every page carries the label; the identifiers are in the text; no missing glyph; no text off the page; fonts embedded | 33,893 | 33,893 | 0 |
| `spreadsheet_and_csv_documents` | Every XLSX opens with the label on each sheet and the recorded sheet count; every CSV parses with the recorded row count and a nextgen-demo- name | 3,416 | 3,416 | 0 |
| `representative_fixtures` | 240 representative files match their inventory (hash), 30 per format and per area, carry their labels, and cover every required feature and matched-pair kind | 240 | 240 | 0 |
| `visual_review` | Every template, stage, period, correction, simulated statement, scan and photo in the stratified set was looked at; each note names the exact file (SHA-256) it judged, so a changed template needs a new review | 49 | 49 | 0 |
| `negative_fixtures` | 60 negative inputs (15 case families x 4) under neutral names, each with an answer key giving an allowed response; family 9 holds the Class X borderline case requiring rule clarification | 60 | 60 | 0 |
| `answer_key_separation` | No input under sources/ or fixtures/ carries an answer-key field; no canonical record or document points at a fixture; every representative fixture's answer key exists and its canonical facts resolve | 37,851 | 37,851 | 0 |
| `corrections_keep_originals` | Every correction names an original that still exists; every superseded report, statement and document keeps its original file | 205 | 205 | 0 |
| `records_by_cutoff` | No date or timestamp in any canonical record is later than the cutoff 2027-03-31 | 16,607,562 | 16,607,562 | 0 |
| `v1_people_unchanged` | The pupils, admissions, guardian links, guardians, staff and identity corrections of version 1 (to 2025-26) are the same records in this package | 18,108 | 18,108 | 0 |
| `family_counts` | Every canonical family, document family and fixture set has the count its basis predicts | 161 | 161 | 0 |

## Notes and failure examples

- `schema_types`: a field on only some records of a family must be listed as optional in canonical/dictionaries.json
- `ids_unique`: 40 people are both a staff member and a guardian and keep one person id in both families (documented exception); ids in the seven largest families (pupil and staff attendance, boarding, feedback, club and event participation, links) are checked within their family
- `references_resolve`: expected = every reference value found, at any depth; a failure is one that does not resolve; 22 Society/SMC members from outside the school are identified by their governance_members record only
- `population_flow`: 684 Section changes, all at XI entry (stream allocation)
- `competency_observation_keys`: 892,150 observations cover 892,150 pupil-area-month keys
- `fee_charge_keys`: 51 months carry two pro-rated transport lines (stop changes billed before the 1st); 6 supplementary lines for changes known after the 1st
- `time_requirements`: 95 reported-only (not gated) results fall short: IT 402 and HPE syllabus design hours, as the README records
- `cpd_hours`: 1020 timetabled teacher-sessions; CPD records for 1122 staff-sessions (teachers, specialists, leaders)
- `exam_timetable`: sittings: tests, papers, practical exams, re-tests and April papers; Board papers are the Board's, so only their dates are checked
- `sittings_follow_register`: 0 sittings fall on dates with no register record (April papers after the record period, or Board study leave)
- `fee_money`: 131,378 payments, 252,503 allocation lines (51 reversed), 12 returned cheques, 6 refunds
- `fee_balances`: 79 pupils owe fees at the cutoff 2027-03-31: 3.0% of the 2625 pupils of 2026-27; 171 more owe only March, whose late payment would fall after the cutoff
- `representative_fixtures`: 10 matched pairs; features covered: alias_spelling, faint, formula_with_cached_value, handwritten, identical_names, interview_transcript, leading_zero_ids, mistaken_statement, multi_page, multi_purpose, repeated_content, reply_thread, rotated, stale_cached_total, superseded_version, twin, voice_note_transcript
- `v1_people_unchanged`: digests of version 1's delivered package, archive a73de33d8b23
- `family_counts`: bases: catalogue 4, constant 76, enumeration 13, relation 38, simulated 30

## Family counts

161 families have an independently computed expected count beside the actual one (`validation/expected_counts.json`, bases in `validation/count_bases.json`); 0 differ.

| Family | Basis | Expected | Actual |
| --- | --- | ---: | ---: |
| canonical:accommodations | relation: one accommodation per plan provision | 604 | 604 |
| canonical:admissions | constant: one admission per pupil | 3,500 | 3,500 |
| canonical:allocation_corrections | constant: 3 corrected allocations a session | 18 | 18 |
| canonical:allocations | simulated: allocations that pass the fees reconciliation (check fee_reconciliation) | 252,503 | 252,503 |
| canonical:appointments | constant: one appointment per holder | 336 | 336 |
| canonical:aptitude_records | simulated: records with a unique natural key and sound dates (pupil_id, session, subject) | 16 | 16 |
| canonical:assessment_events | relation: every assessment event has an outcome | 12,659 | 12,659 |
| canonical:assessment_outcomes | enumeration: enumerated pupil-event keys + one version per outcome correction | 389,218 | 389,218 |
| canonical:assessment_schemes | catalogue: catalogue schemes (used by results and events, or defining the X/XII and new-IX areas) | 39 | 39 |
| canonical:assessment_windows | simulated: records with a unique natural key and sound dates (session, kind) | 111 | 111 |
| canonical:attendance_condonations | constant: 1 condonation case a session | 6 | 6 |
| canonical:authority_assignments | simulated: records with a unique natural key and sound dates (session, role, scope, post_key, group_id, valid_from) | 5,487 | 5,487 |
| canonical:authority_changes | relation: each role whose holder changed from one session to the next (subject groups aside) | 24 | 24 |
| canonical:awards | simulated: records with a unique natural key and sound dates (contest_id, pupil_id) | 1,195 | 1,195 |
| canonical:bank_notifications | relation: one per UPI or bank payment + the duplicates | 85,599 | 85,599 |
| canonical:board_attempts | relation: one main paper per entry + each second or supplementary paper sat (the final session's papers sat, results to come) | 11,223 | 11,223 |
| canonical:board_candidates | constant: every X and XII pupil | 2,100 | 2,100 |
| canonical:board_entries | relation: one entry per submitted subject | 11,064 | 11,064 |
| canonical:board_examiners | relation: an internal and an external examiner for each XII group of a subject with a Board-appointed external examiner | 270 | 270 |
| canonical:board_statements | constant: 350 main + 20 X second + 5 XII supplementary + 3 amendments a session, for the 5 sessions whose results fall by the cutoff | 1,890 | 1,890 |
| canonical:board_submissions | relation: one internal/practical submission per entry | 11,064 | 11,064 |
| canonical:boarding | enumeration: independent enumeration (check 2) | 2,261,070 | 2,261,070 |
| canonical:bus_substitutions | constant: 6 spare-bus substitutions a session | 36 | 36 |
| canonical:calendar_days | constant: every date 1 April 2021 to 31 March 2027 | 2,191 | 2,191 |
| canonical:calendar_eligibility | constant: X and XII study leave a session | 12 | 12 |
| canonical:calendar_versions | relation: one calendar a session + one version per moved PTM | 8 | 8 |
| canonical:canonical_links | simulated: records with a unique natural key and sound dates (artifact_id, family, record_id, role, selector) | 1,270,752 | 1,270,752 |
| canonical:class_levels | constant: 15 Class levels Balvatika-I to XII | 15 | 15 |
| canonical:club_participation | enumeration: independent enumeration (check 2) | 228,200 | 228,200 |
| canonical:club_sessions | relation: every club group x every working Saturday of its session | 8,709 | 8,709 |
| canonical:clubs | constant: the agreed ten clubs (brief s6) | 10 | 10 |
| canonical:competency_indicators | catalogue: indicators observed | 87 | 87 |
| canonical:competency_observations | enumeration: one observation (or dated not-observed record) per pupil, area and month | 892,150 | 892,150 |
| canonical:concession_awards | simulated: records with a unique natural key and sound dates (pupil_id, session, kind, applies_to) | 4,003 | 4,003 |
| canonical:contact_changes | relation: one per superseded guardian phone or email and per superseded family address | 144 | 144 |
| canonical:contest_results | relation: four house results per contest held | 712 | 712 |
| canonical:contests | simulated: records with a unique natural key and sound dates (session, key) | 180 | 180 |
| canonical:corrections | relation: one entry per identity and report correction, allocation correction, returned cheque, amended Board statement, superseding result or outcome version, and later calendar version | 156 | 156 |
| canonical:council_appointments | constant: 32 posts a session + one replacement per council a year | 204 | 204 |
| canonical:council_vacancies | constant: one vacancy per council a year | 12 | 12 |
| canonical:courses | catalogue: catalogue courses taught or enrolled | 79 | 79 |
| canonical:cpd_records | simulated: records with a unique natural key and sound dates (person_id, date, time) | 16,830 | 16,830 |
| canonical:credit_carried | relation: no family keeps credit at the cutoff | 0 | 0 |
| canonical:credit_notes | relation: one per late stop change (with its supplement) | 6 | 6 |
| canonical:crew_assignments | constant: 20 drivers + 20 attendants a session | 240 | 240 |
| canonical:crew_substitutions | simulated: records with a unique natural key and sound dates (date, route_code, role) | 2,337 | 2,337 |
| canonical:delivered_time | relation: one per Section and course in the timetable | 4,780 | 4,780 |
| canonical:duplicate_notifications | constant: 3 duplicate notifications a session | 18 | 18 |
| canonical:enrolments | constant: 2,625 places x 6 sessions | 15,750 | 15,750 |
| canonical:event_participation | enumeration: independent enumeration (check 2) | 266,175 | 266,175 |
| canonical:exam_absences | constant: 15 medical + 3 sports exam absences a session | 108 | 108 |
| canonical:external_services | constant: the visiting medical service a session | 6 | 6 |
| canonical:fact_resolutions | relation: one resolution per open fact, except the April papers and Board results that fall after the cutoff | 1,831 | 1,831 |
| canonical:families | relation: every family has a child at NextGen | 2,610 | 2,610 |
| canonical:fee_balances | relation: one per pupil enrolled by each session end | 18,375 | 18,375 |
| canonical:fee_charges | enumeration: independent enumeration (check 2) | 243,444 | 243,444 |
| canonical:fee_concessions | relation: one per tuition line with a concession | 46,529 | 46,529 |
| canonical:fee_schedules | simulated: records with a unique natural key and sound dates (band, head, valid_from) | 8 | 8 |
| canonical:feedback | enumeration: independent enumeration (check 2) | 169,050 | 169,050 |
| canonical:governance_bodies | constant: the Society and the SMC | 2 | 2 |
| canonical:governance_members | simulated: records with a unique natural key and sound dates (body_id, full_name, role, starts_on) | 34 | 34 |
| canonical:guardian_links | relation: one link from each pupil to each guardian of the pupil's family | 6,678 | 6,678 |
| canonical:guardians | relation: every guardian is linked to a child | 4,985 | 4,985 |
| canonical:house_memberships | relation: one persistent membership per pupil | 3,500 | 3,500 |
| canonical:house_points | relation: one ledger line per contest result, a result of no points included (dictionary) | 712 | 712 |
| canonical:house_totals | constant: four house totals a session | 24 | 24 |
| canonical:houses | constant: four houses (brief s6) | 4 | 4 |
| canonical:identity_corrections | constant: 35 dated identity corrections (plan table) | 35 | 35 |
| canonical:missing_sources | constant: 3 missing mark sheets a session | 18 | 18 |
| canonical:need_meetings | constant: 20 need-based meetings a session | 120 | 120 |
| canonical:orientation_invitations | constant: every IX family of 2026-27 | 175 | 175 |
| canonical:orientations | constant: the 2026-27 new-IX orientation | 1 | 1 |
| canonical:payments | relation: one payment per receipt | 131,378 | 131,378 |
| canonical:policies | simulated: records with a unique natural key and sound dates (policy_key, effective_date) | 9 | 9 |
| canonical:posts | constant: 286 staffed posts (plan) | 286 | 286 |
| canonical:practical_evidence | simulated: records with a unique natural key and sound dates (pupil_id, session, course, kind, date, title) | 131,590 | 131,590 |
| canonical:promotions | relation: one per enrolment below XII | 14,700 | 14,700 |
| canonical:ptm_invitations | enumeration: independent enumeration (check 2) | 63,000 | 63,000 |
| canonical:ptms | constant: four PTMs a session | 24 | 24 |
| canonical:pupil_attendance | enumeration: independent enumeration (check 2) | 3,482,850 | 3,482,850 |
| canonical:pupils | constant: 2,625 opening pupils + 5 intakes of 175 | 3,500 | 3,500 |
| canonical:receipts | relation: one receipt per payment | 131,378 | 131,378 |
| canonical:reexaminations | simulated: records with a unique natural key and sound dates (pupil_id, session, course) | 80 | 80 |
| canonical:refunds | constant: 1 double payment refunded a session | 6 | 6 |
| canonical:report_corrections | relation: 6 corrections a session; the final session's 3 annual ones only where they fall by the cutoff | 34 | 34 |
| canonical:report_supplements | relation: one per April result and per Board result issued by the cutoff | 1,813 | 1,813 |
| canonical:reports | enumeration: independent enumeration (check 2) | 31,534 | 31,534 |
| canonical:responsibilities | constant: 75 Class teachers, 10 HoDs, 5 coordinators, 4 house masters, 2 council advisers a session | 576 | 576 |
| canonical:returned_cheques | constant: 2 returned cheques a session | 12 | 12 |
| canonical:rooms | catalogue: rooms timetabled or homes of a Section, plus the brief's counselling, learning support and infirmary rooms | 104 | 104 |
| canonical:route_versions | constant: each route once a session | 126 | 126 |
| canonical:routes | constant: 3 Balvatika + 18 I-XII routes | 21 | 21 |
| canonical:rule_sources | simulated: records with a unique natural key and sound dates (rule_key, source_id, locator) | 44 | 44 |
| canonical:school | constant: one school | 1 | 1 |
| canonical:school_events | constant: 24 major events a session | 144 | 144 |
| canonical:section_sessions | constant: 75 Sections x 6 sessions | 450 | 450 |
| canonical:sessions | constant: 6 sessions 2021-22 to 2026-27 | 6 | 6 |
| canonical:source_artifacts | relation: every file under sources/complete | 37,310 | 37,310 |
| canonical:specialist_assignments | relation: one Special Educator assignment per support plan | 337 | 337 |
| canonical:staff_attendance | enumeration: independent enumeration (check 2) | 394,657 | 394,657 |
| canonical:staff_leave | simulated: records with a unique natural key and sound dates (person_id, starts_on) | 10,505 | 10,505 |
| canonical:staff_members | constant: 286 opening holders + 50 replacements (10 a later session) | 336 | 336 |
| canonical:stage_summaries | relation: one per annual report of II, V, VIII, X and XII | 5,250 | 5,250 |
| canonical:stop_changes | constant: 10 stop changes a session | 60 | 60 |
| canonical:stops | simulated: records with a unique natural key and sound dates (route_id, session, sequence_am) | 556 | 556 |
| canonical:subject_choices | simulated: records with a unique natural key and sound dates (pupil_id, choice, chosen_in_session) | 4,725 | 4,725 |
| canonical:subject_enrolments | simulated: records with a unique natural key and sound dates (pupil_id, course, session, starts_on) | 159,075 | 159,075 |
| canonical:subject_results | simulated: records with a unique natural key and sound dates (pupil_id, session, course, kind, version) | 43,327 | 43,327 |
| canonical:substitutions | simulated: records with a unique natural key and sound dates (date, unit_key, group_id, start_period) | 29,626 | 29,626 |
| canonical:support_consents | relation: one consent per support plan | 337 | 337 |
| canonical:support_needs | relation: the needs the plans serve | 74 | 74 |
| canonical:support_plans | relation: one plan per support need for each session the pupil is enrolled in from the session the need is identified | 337 | 337 |
| canonical:support_reviews | simulated: records with a unique natural key and sound dates (plan_id, date, kind) | 668 | 668 |
| canonical:teaching_groups | relation: every group is studied by an enrolment or appears in the timetable | 5,208 | 5,208 |
| canonical:team_members | simulated: records with a unique natural key and sound dates (team_id, pupil_id, starts_on) | 1,884 | 1,884 |
| canonical:teams | simulated: records with a unique natural key and sound dates (session, key, house) | 384 | 384 |
| canonical:temporary_pickups | constant: 20 temporary pickups a session | 120 | 120 |
| canonical:term_grades | enumeration: independent enumeration (check 2) | 164,500 | 164,500 |
| canonical:terms | constant: two terms a session | 12 | 12 |
| canonical:time_checks | relation: every requirement x its Classes' Sections x sessions | 960 | 960 |
| canonical:time_requirements | simulated: records with a unique natural key and sound dates (key) | 10 | 10 |
| canonical:timetable_slots | simulated: records with a unique natural key and sound dates (unit_key, group_id, day, start_period, effective_from) | 18,968 | 18,968 |
| canonical:transport_assignments | simulated: records with a unique natural key and sound dates (pupil_id, session, effective_from) | 5,157 | 5,157 |
| canonical:transport_waitlist | simulated: records with a unique natural key and sound dates (pupil_id, session) | 19 | 19 |
| canonical:trip_cancellations | constant: 2 trip cancellations a session | 12 | 12 |
| canonical:trips | enumeration: independent enumeration (check 2) | 57,444 | 57,444 |
| canonical:turnaround_checks | constant: three shared buses a session | 18 | 18 |
| canonical:unresolved_facts | relation: missing mark sheets + April results + Board results | 2,198 | 2,198 |
| canonical:validity_records | simulated: records with a unique natural key and sound dates (subject_id, kind, valid_from) | 1,170 | 1,170 |
| canonical:vehicles | constant: 18 operating buses + 1 spare | 19 | 19 |
| canonical:xii_completions | constant: 175 XII completions a session | 1,050 | 1,050 |
| documents:activity_results | constant: contract table or the records the family renders | 6 | 6 |
| documents:appointment_letters | constant: contract table or the records the family renders | 336 | 336 |
| documents:attendance_registers | constant: contract table or the records the family renders | 450 | 450 |
| documents:authority_orders | constant: contract table or the records the family renders | 24 | 24 |
| documents:board_statements | constant: contract table or the records the family renders | 1,890 | 1,890 |
| documents:board_submission_registers | constant: contract table or the records the family renders | 12 | 12 |
| documents:family_registers | constant: contract table or the records the family renders | 12 | 12 |
| documents:fee_adjustment_registers | constant: contract table or the records the family renders | 6 | 6 |
| documents:fee_allocation_registers | constant: contract table or the records the family renders | 6 | 6 |
| documents:fee_ledgers | constant: contract table or the records the family renders | 90 | 90 |
| documents:fee_receipt_registers | constant: contract table or the records the family renders | 6 | 6 |
| documents:fee_statements | constant: contract table or the records the family renders | 6 | 6 |
| documents:institutional_packet | constant: contract table or the records the family renders | 78 | 78 |
| documents:marksheets | constant: contract table or the records the family renders | 1,616 | 1,616 |
| documents:meeting_registers | constant: contract table or the records the family renders | 6 | 6 |
| documents:orientation_notices | constant: contract table or the records the family renders | 1 | 1 |
| documents:ptm_circulars | constant: contract table or the records the family renders | 24 | 24 |
| documents:ptm_exports | constant: contract table or the records the family renders | 24 | 24 |
| documents:register_dictionary | constant: contract table or the records the family renders | 1 | 1 |
| documents:report_cards | constant: contract table or the records the family renders | 31,534 | 31,534 |
| documents:result_registers | constant: contract table or the records the family renders | 450 | 450 |
| documents:section_rosters | constant: contract table or the records the family renders | 450 | 450 |
| documents:staff_attendance_exports | constant: contract table or the records the family renders | 6 | 6 |
| documents:staff_registers | constant: contract table or the records the family renders | 12 | 12 |
| documents:transport_route_lists | constant: contract table or the records the family renders | 126 | 126 |
| documents:transport_trip_rosters | constant: contract table or the records the family renders | 126 | 126 |
| documents:transport_validity_registers | constant: contract table or the records the family renders | 6 | 6 |
| documents:xii_completion_registers | constant: contract table or the records the family renders | 6 | 6 |
| fixtures:negative | constant: 15 case families x 4 | 60 | 60 |
| fixtures:representative | constant: 8 formats x 30 English files (owner, 12 October 2026) | 240 | 240 |

## Artifact hashes checked

- `canonical/canonical_links.jsonl`: `b7d8ca9233aa00f0dd80260d5ce6c687068cfeeeba10cf3011a5d7e865311c53`
- `canonical/dictionaries.json`: `38c31449693d10942d00d861c91cad6db5b59721e2918a5f195cc66831be647a`
- `canonical/schema.json`: `bfc76e02fe414c1f0063a437e058c4dec9516ff0cba43c4d303a51700bd2e7e9`
- `canonical/source_artifacts.jsonl`: `bbc28928d2e30d9df37dacbf5bbfcf3074cd7b13b4d020230f51534910662878`
- `docs/nextgen-plan.json`: `1f0da7cab76a2faa2ff28c3aeebec0d8fcfce1266979c2f7ad08ee6e27c6108a`
- `expected/representative/pairs.json`: `4c8e5c7903cf1014f3ccabe190eeee6e7e75d61781b4550fcd1afc4570cf4c5e`
- `fixtures/negative/inventory.json`: `7788d0989585110790dfd3b1d17d87a66e3685ae0639e2d9659fe0ddaecebd67`
- `sources/representative/inventory.json`: `5d73f701db8fc4b19c066172562d4ef482d927d854704fb3dfe199936deaae51`

## Not supported

- Hindi and mixed-language representative fixtures: dropped by the owner's English-only decision of 12 October 2026 (the contract's 8 x 3 x 10 became 8 x 30 English files).
- Text inside PNG scans and JPEG photos is not read back by machine (no OCR is used); they are covered by the visual review and by the facts in their answer keys.
- Board grades are positional against a synthetic reference distribution kept under expected/; they are not recomputed here, while every Board total, pass and attempt link is.
- The RTE Schedule's teacher working and preparation hours are not encoded: the Act could not be fetched on 12 October 2026.
- The legal and regulatory scope is the approved demo scope only; omitted areas are listed in manifest.json, not certified.

Reproducibility of the whole package (a second generation compared byte for byte) is recorded separately in `validation/reproducibility.json` by `scripts/nextgen/reproduce.py`, after the manifest and archive exist.
