---
purpose: What the offline NextGen package must contain and how it is checked
read_when: Generating or checking the NextGen package, or changing the NextGen plan
kind: plan
delete_when: The NextGen package is generated, validated and loaded, and anything lasting has moved into the living documents
verified: 2026-12-07 at 2c93c5b
---
# NextGen complete offline package contract

**Final version 1, approved by the founder on 29 September 2026. Generated and
validated on 12–13 October 2026, ahead of the loading dock: the founder's order of
9 October 2026 replaced the earlier one to wait for the pre-load done-gate in the
[onboarding plan](school-onboarding-plan.md).** Read with the [school brief](nextgen-school-brief.md) and
[assessment specification](nextgen-assessment-specification.md). The pupil-churn,
reserved-admission and alternative-medium scenarios below have been removed to
match the founder's feedback. **English only (the founder, 12 October 2026):**
every file in the package is in English, with no Hindi or mixed-language material
and no Devanagari font; Hindi and Sanskrit appear only as subjects. The package's
own validation report is `validation/report.md` in its version folder
(`artifacts/nextgen/v1/` or `v2/`); the
[planning report](nextgen-planning-validation.md) is not it.

**Decided by Harsh on 5 Dec 2026 (audits F-241 and F-243):** NextGen keeps only
the five finished sessions, 2021–22 to 2025–26, as version 1 does, and some
children leave or change Section during the year, so the leaving screens can be
tested. Not built yet: neither package has that movement, and version 2 below
still holds the sixth session.

**Version 2: revised and approved by the founder on 15 October 2026.** It adds
the sixth session, 2026–27 (1 April 2026 to 31 March 2027), and stops every
record on 31 March 2027: the 2027 Board results, the May second Class X
examination, the summer supplementaries and the April 2027 school
re-examinations and compartments are not generated, and those outcomes are
pending. The new IX scheme moves to its real year, 2026–27. The counts below are
version 2's; version 1's five-session counts are in its own `README.md` and
`validation/`.

## Deliverable and boundaries

Deliver a complete **agreed** six-session history, not an arbitrary large sample.
Completeness means every eligible record in the families and date ranges below,
with explicit legitimate absence/pending/exemption states. It does not mean every
possible real-school document, lesson utterance, homework page or financial domain.
Payroll, inventory, procurement/general accounts and library transactions remain
excluded. Also exclude pupil withdrawals/transfers/returns, forced repeat years,
artificial Section moves, reserved-seat/allotment/entitlement-fee cases and the
Hindi-medium option. Ordinary Class progression, entry intake and XII completion
remain. No audio is selected for v1 or v2; typed transcripts remain included.

Keep regulatory coverage explicit: these are selected demo omissions, not
fictional official exemptions or proof that the real requirements do not apply.
Validate the included data against the approved demo scope; do not claim full
regulatory coverage or generate missing compliance evidence for excluded areas.

The package's `README.md` and `manifest.json` record, as delivery metadata, the
demo exclusions (`demo_exclusions` in [nextgen-plan.json](nextgen-plan.json)) and
four source limits:

1. Class X's pass wording is ambiguous. Canonical outcomes agree under either
   reading; the borderline case is a `requires_rule_clarification` fixture (#157).
2. The Delhi new-IX order's R3 Board-entry clause is not encoded: the new IX
   cohort reaches X in 2027–28, which is not generated. A 19 August 2026 Delhi
   correction was reported, but its original was never retrieved; do not claim
   it was verified.
3. Individuals in Society and IX CT/AI have no retrieved official numeric scheme,
   so their evidence is labelled school assessment.
4. The package certifies no building, vehicle permit, fee increase or CBSE
   affiliation. Fictional safety, staff-validity and school-authority records are
   not real certificates.

Never generate documents that claim to satisfy or exempt the omitted requirements.
If later evidence changes a selected rule, revise the approved version openly
before generating records that conflict with it.

Use `artifacts/nextgen/v2/` for version 2's output, with its archive
`nextgen-v2.zip` beside it; version 1 stays, unchanged, in
`artifacts/nextgen/v1/` with `nextgen-v1.zip`. Git ignores everything in each
version folder except `README.md`, `manifest.json`, `manifest.json.sha256` and
`validation/`, and keeps each archive's own `.sha256` beside the folder but not
the archive (see `.gitignore`). The approved brief, specifications, scripts and source
registry stay in version control under `docs/` and `scripts/nextgen/`.
Supply a complete local archive plus its checksum. Do not create an archive that
contains only links to missing school documents. Real official references and
synthetic NextGen sources must remain visibly separate.

The generator and validators are offline and contain no database loading path.
The [research registry](nextgen-reference-sources.json) pins 87 reviewed sources
(49 from 29 September, extended on 12 October 2026 with every source the
generation used), and version 2 adds an 88th on 15 October 2026: the central
government's 2027 holiday list (`holiday-dates-2027`). Five more could not be fetched; each is recorded as
`unavailable` with the basis NextGen used instead (#289). Four Government holiday
lists left their official site and were recovered from the Web Archive, matching
their pins byte for byte (#290).
Downloading and preserving public reference documents during preparation is
separate from generating school data. No database credentials or live school data
are required. A future importer is a different task; making these files does not
mark onboarding/interview software implemented.

## The planning check

`python3 scripts/nextgen/validate_brief.py` checks the planning arithmetic in
[nextgen-plan.json](nextgen-plan.json): opening strength, calendar days and hours,
population flow, teacher and counsellor floors, transport seats and fixture
counts. It prints its report; with `--write` it rewrites
[nextgen-planning-validation.md](nextgen-planning-validation.md) instead, stamping
the header with the date and commit. The report records the plan's SHA-256, so
re-run it after any edit to the plan. It creates no school records, opens no
database and is not the package's validation.

## Reproducible structure

```text
artifacts/nextgen/v2/
  README.md
  approved-brief/             frozen brief, assessment spec and plan/hash
  reference-sources/          official/public reference originals and registry
  canonical/                 complete linked JSONL record families
  sources/complete/          complete agreed school documents and register exports
  sources/representative/    240 counted source-format fixtures
  fixtures/negative/         60 separate invalid/ambiguous input files
  expected/                  importer outcomes and private validation reference data
  validation/                coverage, arithmetic, document and reproducibility results
  manifest.json
  manifest.json.sha256
```

- Format version `nextgen.offline.v2` (version 1's layout, with six sessions);
  seed `nextgen-school-2026-09-28-v1`. The seed and the ID namespace keep their
  version 1 names on purpose, so the 2021–26 people keep their IDs and names.
  Use a documented stable PRNG or hash-derived per-entity streams, not runtime
  iteration order or the current clock. Adding a receipt must not rename every child.
- Immutable UUIDv5 IDs from a fixed documented namespace and stable entity keys;
  separate human admission/employee/document numbers. Names, phone numbers,
  Section roll numbers and admission events are not person identity keys.
- UTF-8 JSONL is the canonical interchange. CSV and XLSX are exports, with string
  identifiers/leading zeros preserved. Dates are ISO; timestamps have explicit
  Asia/Kolkata/UTC semantics. Store effective and recorded dates separately.
- Monetary amounts are integer paise; marks use decimal/rational fields. Include
  dictionaries, allowed statuses, relationship keys, date-boundary conventions,
  uniqueness constraints and rounding/selection rules in the format documentation.
- Sort output deterministically. Fix PDF/Office metadata dates and ZIP timestamps;
  pin renderer dependencies and fonts (Noto Sans and Patrick Hand; no Devanagari
  font, the package being English only). Any reference
  download is pinned by checksum and never silently refreshed on regeneration.
- Every artifact carries a visible fictional/demo label. Official reference PDFs
  remain unaltered references, not forged NextGen certificates. Synthetic external
  Board result sheets are plainly labelled simulated results and use no real seal.
- Manifest entries have relative path, media type, byte size, SHA-256, record count
  where applicable, Class/session/domain/language scope, completeness category,
  provenance/source links, producer version and seed. Hash every payload; record
  the manifest's own digest in `manifest.json.sha256` to avoid self-reference.

## Complete canonical records

The following is the coverage contract, not a promise of one summary row per
family. Define a finite catalogue of assessments, competencies, activities and
services first; generate every eligible outcome against that catalogue. The
validator independently enumerates expected keys and compares them with actual
records, so “all rows we happened to produce look valid” cannot pass completeness.

| Record family | Required coverage and expected volume |
| --- | --- |
| School and rulebook | One school; six sessions; twelve terms; 15 Class levels; 450 Section-session records; every selected course, scheme, calendar version, policy and reference-source mapping |
| Pupils and identity history | 3,500 distinct pupils under normal annual progression; names/aliases/transliterations, DOB, demographics, language background and dated identity corrections; no copied real profiles |
| Families and guardians | Every pupil has valid family/guardian links during each enrolment; 2,000 initial families with the agreed mix; later family/guardian totals are derived and reported, with sibling/twin/non-parent/contact-change examples |
| Admissions and enrolments | 15,750 session-opening places; 875 new Balvatika-I pupils across five later openings; no mid-year or higher-Class transfer admissions. The initial 2,625 are opening enrolments, not necessarily new admissions in 2021 |
| Pupil transitions | Normal annual progression and any dated provisional/final assessment confirmation; 175 new Balvatika-I pupils at each later opening and 175 XII completions per session through 2025–26. The 2026–27 XII completions and X pupils' move into XI wait for the May 2027 Board result, after the cutoff, and are recorded as pending. No manufactured transfers, withdrawals, returns, repeat years or Section shuffles. XI stream allocation may change the homeroom Section where necessary |
| Staff | Every active post/person/qualification/appointment/role assignment and change across six sessions; 286 posts at opening, 50 planned replacements after the initial year (eight teacher and two operational in each later session), plus visiting medical service; responsibilities do not multiply employees |
| Staff attendance and availability | Every contracted work date, leave span and required substitution; CPD/training participation sufficient for the applicable annual requirements; no lesson or service assigned to absent/unqualified staff |
| Governance and authority | Dated governing organisation, Manager/SMC roles and the basic school-authority assignments relevant to the included records; fictional evidence, no inferred account permissions or detailed managed-agent workflow |
| Calendars, groups and lessons | Every date's stage/Section attendance eligibility, every teaching-group/batch membership and complete recurring timetable with dated exceptions and resource assignments; 35 theory/18 practical limits |
| Student attendance | One record per enrolled pupil and eligible school date, with present/absent/leave etc.; not one row per calendar date irrespective of eligibility. The full-capacity ceiling is 3,570,000 pupil-days before Board study leave; actual expected volume is calculated from enrolment intervals and Class calendars |
| Foundational/other competency evidence | For every active pupil, every scheduled learning-area checkpoint: at least one observation per learning area in each month containing eligible teaching days; full adopted indicator catalogue, assessor, evidence reference and status; two HPC summaries plus required stage-end summaries |
| Subject enrolments | Every pupil-course/level/group/batch membership and authorised change; initial uptake counts followed by actual continuity, not a fresh random draw each session |
| Assessments and marks | Every defined event/component and every eligible pupil outcome, including applicable absence, retest, exemption and missing-source resolution; no imported previous-school transfer-credit scenarios; formal maxima/weights from the spec, with separate raw and weighted values |
| Practical/project evidence | Every pupil's required experiment/activity/file/project entry and component rubric under the selected syllabus; references to individual work. Full answer books and every finished student project are not rendered; the representative fixtures provide selected examples |
| Calculated results | Every eligible subject/term/year result, its components and grade/status, calculation version, promotion evidence, grace/retake and correction. No decision inferred from a display grade alone |
| Board history | X/XII candidate/subject entries, IA/practical submissions with separate school/internal and applicable external-examiner assignments, eligibility, each exam attempt and fictional issued result; 1,750 main candidate results, 100 X second-attempt results and 25 XII supplementary results planned for 2021–22 to 2025–26, plus amendments. The 2026–27 X and XII candidates have their entries, school submissions and February–March 2027 sittings; their results come after the cutoff and are pending |
| Reports and feedback | 31,500 initial formal school reports, 34 correction versions (six a session; in 2026–27 the annual ones that would fall after the 31 March 2027 cutoff are not generated, leaving four), complete applicable stage-end and normal XII completion summaries; monthly teacher feedback for each active pupil in a teaching month, linked to evidence available then |
| Parent meetings | 24 regular school PTM events, all active pupil-family invitations/appointment outcomes, actual participants and notes; 20 need-based meetings per session and one new-IX curriculum orientation in 2026–27, the scheme's first year |
| Houses and councils | Every pupil's dated house membership; 192 normal council appointments (32 × 6) plus 12 replacement appointments; all adviser/staff responsibilities, resignation/vacancy dates and eligibility |
| Clubs, teams and events | Every III–XII pupil's main-club membership, additional teams, all scheduled club/event participation states, 144 major events (24 × 6), cancellations, results, awards and reconciled house points |
| Fees | Every chargeable pupil-month/head and voluntary school-concession period, full charge/payment/receipt/allocation/credit/refund/arrears ledger through the cutoff, 31 March 2027. Include paid-up/zero-outstanding balances; exclude statutory-entitlement fee cases and never treat a concession as a payment |
| Transport | Every dated vehicle/driver/attendant/route/stop/service and pupil assignment; every eligible AM/PM trip, capacity, boarding/handover/not-travelling outcome and substitution; fees linked to effective service dates |
| Inclusion and school support | Every generated support need has an appropriate plan, consent/evidence where applicable, specialist assignment, review and assessment accommodation. This is the selected school-support record set, not a complete invented clinical record for every child |
| Provenance and changes | Every issued source artifact and revision, every canonical import/source link, effective and recorded date, unresolved-then-resolved fact and correction trail; a school report cannot show a result issued only later; separate date-view modes are not required |

Counts depending on enrolment dates, optional uptake, eligible teaching days or
transactions are formulas, not arbitrary quotas. The delivered manifest must
contain the **actual exact count and independently computed expected count** for
every family. A count mismatch is a failed package, even if the total is large.

Generate coherent score histories: pupils can improve, struggle in particular
subjects, miss events and respond to support. Do not draw unrelated uniform
marks each year or derive achievement from surname, gender, language or support
category. Keep plausible within-pupil correlation and bounded variation without
making every child follow the same pattern.

## Complete source-document families

These are rendered/exported for **the full population and all six sessions**.
They are additional to the 240 representative fixtures, not part of that limit.
The manifest must list and count each artifact and its canonical coverage.

| Source family | Required artifacts |
| --- | --- |
| Annual institutional packet | 13 documents per session, **78 total**: profile/handbook, dated calendar, curriculum/assessment policy, fees/concessions, staff/authority, language policy, transport handbook, council appointments, activities calendar, safety/inclusion summary and three dated operational circulars |
| Opening registers | **450 Section rosters**, with full pupil/guardian/house/subject cross-references; separate full school staff and family registers each session |
| Attendance registers | **450 complete Section-year pupil registers**, including monthly views/totals; full staff attendance exports for all six years. Use CSV/XLSX exports with a data dictionary, not hundreds of empty scans |
| Assessment registers | Every Section/course/event marksheet and all component/result registers needed to cover the entire assessment catalogue. Output count is derived from actual assessments/groups, not limited to a sample Class |
| Formal school reports | **31,500 initial individually addressable PDF reports**, plus 34 correction PDFs and their retained originals; full structured versions also included |
| Stage-end HPC and completion summaries | Every eligible stage-completion summary; may be a linked appendix to the report where appropriate. No transfer/withdrawal progress summaries |
| Normal XII completion registers | Six annual registers covering **1,050 normal XII completions**: 875 (2021–22 to 2025–26) with the actual Board-outcome date/status, and 175 in 2026–27 whose school course ended on 31 March 2027 and whose Board outcome is pending at the cutoff. No manufactured transfer certificates or withdrawal/return document set |
| Staff appointment/change records | Every appointment/replacement and material authority-assignment change within scope; all 286 initial post appointments and 50 later replacement appointments have linked documents; external visiting service remains distinct |
| Board-result sources | One clearly simulated source statement per issued candidate/attempt result, **1,875 planned** before amendments (none for 2026–27, whose results come after the cutoff); school pre-board sheets are separately labelled |
| Fees and transport registers | Full pupil ledgers, receipt/allocation register and year/term statements; complete route/stops/pupil lists, trip rosters and vehicle/staff validity registers for every service version |
| Activities and meetings | Full house/club/council/event results and PTM appointment/outcome exports; 24 regular PTM circulars and the curriculum-orientation notice; transcript examples remain representative |

All canonical record families have a complete structured export in the school
source collection. Human document families above have complete rendered coverage
where expressly stated. **Individual fee receipt PDFs, completed admission forms,
exam answer books, finished pupil project files, medical certificates, scans,
photos and interview transcripts are representative**, even though their agreed
underlying record entries are complete. Do not describe these representative
forms as the full set of real-world paperwork a school would possess.

## Representative source fixtures: 240 files

Eight formats × thirty files each = **240 files**, all in English. Formats:
digital PDF, DOCX, XLSX, CSV, PNG scan, JPEG photograph, EML reply, TXT
interview/voice transcript. The founder's decision of 12 October 2026 replaced the
approved three language categories (English, Hindi, mixed) with English only,
keeping the total. A fixture may have several pages/sheets. Record its exact page/sheet count and
coverage; count the file once, not again for each duplicated format.

Balance the collection across identity/admission, family links, staff/timetable,
assessment/reporting, attendance, fees, transport and policies/interviews.
Include multi-purpose documents, multi-page scans, rotated/faint but readable
content, handwritten-looking entries, spreadsheet formula and
stored-value distinctions, leading-zero identifiers, identical names and aliases.
A rendered scan is labelled a synthetic scan, not claimed to be a real camera
capture. Public templates may inspire structure; no real pupils/parents/staff
are copied. No image-generation service is required for these document fixtures.

Some representative sources deliberately disagree because one is superseded or
an interviewee is mistaken. Keep their attribution and dates. The valid canonical
answer and the resolution evidence remain separate; a newer statement does not
win simply because it is newer. Repeated documents must identify the same fact,
not create a second person or charge. Provide matched pairs for these cases in
the fixture inventory. Use the relevant parts of the onboarding plan's
[edge-case catalogue](school-onboarding-plan.md#edge-case-catalogue-to-include-in-the-data-design).
The founder's revision explicitly removes pupil-churn and reserved-admission or
alternative-medium cases from this package, including representative fixtures.
Those remain possible future product tests, not v1 or v2 completion requirements.

## Invalid or ambiguous inputs: 60 separate files

Fifteen case families × four files each = **60**, outside valid school records:

1. Duplicate admission identifier for different people.
2. Same-name/alias identity without enough evidence to merge.
3. Impossible DOB/admission/session chronology.
4. Section overlap or more than 35 active pupils.
5. Subject/batch membership outside eligibility or a duplicate sixth subject.
6. Attendance on a closure/pre-admission date, or unresolved missing attendance.
7. Marks above maximum, wrong component sum or wrong result weight.
8. Absent/zero/exempt/pending conflation.
9. Disputed Board threshold or unverified regulatory interpretation.
10. Fee arithmetic, allocation, refund or duplicate-notification errors.
11. Over-capacity transport or impossible simultaneous driver/vehicle assignment.
12. Superseded policy or conflicting answer without resolution evidence.
13. Unauthorised change or release request.
14. Unreadable/corrupt source page requiring a replacement.
15. Unsupported file format or repeated content disguised as a new record.

Expected responses are reject, deduplicate, retain separate identities, request
missing evidence, or require rule clarification, as appropriate—not invented
successful ingestion. Keep the expected result and source-to-canonical mapping
under `expected/`, unavailable to an importer exercising the fixture inputs.

## Validation and delivery gate

The validation report must name each check, expected/actual count, failure count,
reproduction command, checked artifact hashes and any unsupported coverage.
It must not use “passed” as shorthand for merely completing a generator run.

1. Validate schema/IDs/references and date chronology, person persistence, family
   ages/relationships, 35/175/2,625 opening counts, normal annual progression and entry/XII completion.
   Assert the excluded churn and quota/alternative-medium scenarios are absent.
2. Enumerate expected eligible pupil/staff/date, course/component, report, billing
   and trip keys independently. Detect missing as well as duplicated records.
3. Check the full timetable, subject-specific hours and staff qualifications,
   maximum loads, teaching/room/practical conflicts, leave cover, CPD and specialist
   ratios on each relevant date. Planning capacity alone does not pass this gate.
4. Recompute raw-to-weighted marks, attendance percentages, internal components,
   selection/rounding, promotion/retest/grace, Board-attempt relationships and
   issued/report versions from independent validation code.
5. Recompute fees and balances in integer paise; check concessions, liability
   dates, allocations, voids/refunds and idempotent repeated notifications.
6. Check service/trip capacities, ordered times, travel/turnaround, valid vehicle
   and adult assignments, pupil eligibility and handover record completeness.
7. Validate **all** generated documents for identifier/content agreement, page
   creation, fonts, readable text where intended, missing glyphs, clipping and
   correct completeness labels. Render and visually review every template and a
   stratified selection across stages and edge cases; do not claim to have
   manually looked at all 31,500 PDFs. Fail if an affected template has not been
   corrected and its entire output regenerated.
8. Prove negative-case isolation and expected outcomes, source/answer-key separation,
   dated report/result consistency and corrections with retained originals.
9. Regenerate twice from the same pinned inputs and compare payload checksums;
   validate archive contents and counts against the manifest. Record the exact
   reproducibility boundary and investigate any nondeterministic binary metadata.
10. Deliver the entire local archive, approved brief, generator/validator commands,
    manifest/checksum, coverage inventory and result report. If any required domain
    or file is missing, label the package **incomplete** and continue fixing it.

The generation session (12–13 October 2026, ahead of the pre-load done-gate by
the founder's order of 9 October 2026) executed this approved contract; it
authorised routine local generation, document rendering, validation and
corrections. It did not authorise imports, database operations, backend changes
or publishing a demo video, and loading still waits for the loading dock and the
done-gate. Choices the generator made where the plan left room are tabled in the
package's `README.md`. Version 2 is generated the same way in its own session,
after the founder approved this revision on 15 October 2026, into
`artifacts/nextgen/v2/`; it authorises nothing more.

## How to run

The generator and validators are in `scripts/nextgen/`. They need
[uv](https://docs.astral.sh/uv/) and nothing else installed; Python 3.14.7 and
the wheels pinned by version and SHA-256 in `requirements.txt` make the output
byte-identical on the same machine. The output goes to the plan's
`output_location` (`artifacts/nextgen/v2/` for version 2). From `scripts/nextgen`:

```sh
uv venv .venv --python 3.14.7
uv pip sync requirements.txt
.venv/bin/python fetch_pins.py        # the fonts pinned in pins.json, into artifacts/nextgen/cache/
.venv/bin/python pin_sources.py       # the registry's reference originals; --check verifies without the network
.venv/bin/python generate.py          # records, documents, fixtures, validation, manifest and archive (about 25 minutes for v1)
.venv/bin/python reproduce.py         # a second full generation, compared byte for byte (about 45 minutes for v1)
```

`pin_sources.py` keeps the originals in the version folder's
`reference-sources/`; version 2's starts as a copy of version 1's, so only the
2027 holiday list is fetched. Version 2's six sessions take somewhat longer than
the times above; its README records them.
`generate.py --stage canonical|documents|fixtures|validate|package` reruns one
stage from what is already on disk, and `validate_package.py` runs the
independent checks alone (`--only name,name` for some of them). The checks live
in `validate/` and never import the generator. The visual review's notes are in
`validate/review_notes.json`, each pinned to the SHA-256 of the file it judged,
so a changed template needs a fresh look before the check passes. Nothing here
opens a database or needs credentials.
