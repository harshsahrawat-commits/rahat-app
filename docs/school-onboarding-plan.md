---
purpose: The agreed work before any school's data is loaded, and the configurable onboarding checklist
read_when: Picking up the pre-load work, onboarding a school, or planning NextGen generation
kind: plan
delete_when: Every unticked item, including NextGen generation (item 4) and the full rehearsal (item 11), is done or moved to an issue, and every lasting decision lives in a living document
verified: 2026-12-27 at 7aca33de
---
# Configurable school onboarding and the NextGen rehearsal

Working plan from the founder's discussion on 28 September 2026. This records
agreed requirements, open decisions and an implementation order. Unchecked work
is not implemented. This checklist does not itself generate data or change a
database.

**Focus update, 28 September 2026:** item 1 now targets CBSE schools in India
across private, public and government management. Its
[configuration blueprint](school-configuration-model.md) separates applicable
requirements from school discretion. The founder accepted the written model and
worked examples as Rahat's product foundation on 28 September 2026, recorded in
[#166](https://github.com/harshsahrawat-commits/rahat-app/issues/166).

**Status, 13 October 2026:** item 1 is complete, and item 2 (NextGen's school brief)
was completed on 29 September. Of the [pre-load sequence](#the-sequence-before-loading-agreed-29-september-2026),
phases 1 to 5 are done: the restore drill, steps 4a and 4b, the wipe and step 5a;
phase 6's screens are being rebuilt page by page. Item 4, NextGen's data package,
was generated and validated on 12–13 October 2026, ahead of the loading dock, by
the founder's order of 9 October 2026; loading it waits for phases 7 and 8.
**Sixth session (the founder, 15 October 2026):** NextGen gained 2026–27, the real
current session, with records stopping on 31 March 2027; version 2 of the package
is generated into `artifacts/nextgen/v2/` (revised brief approved by the founder
the same day), beside the unchanged version 1. **Five finished sessions (Harsh,
5 December 2026, audit F-241):** NextGen keeps only 2021–22 to 2025–26, with no
current year, as version 1 has; Harsh is open to a sixth session again only if
NextGen's own data, a demo or a feature tried on it needs one.
**English only (the founder, 12 October 2026):** Rahat and the NextGen package are
in English; Hindi is built only if a government or Hindi-medium school later
needs it, and Hindi and Sanskrit remain subjects a school teaches.

[CLAUDE.md](../CLAUDE.md) governs delivery and production operations.
[school-architecture.md](school-architecture.md) governs the school model;
[ai-execution-rules.md](ai-execution-rules.md) governs AI execution and memory.
This checklist expands the remaining work without discarding either guide or
their existing requirements. The wider feature inventory remains
[issue #157](https://github.com/harshsahrawat-commits/rahat-app/issues/157).

## Outcome and product boundaries

A school can explain how it works in ordinary English and supply its existing
documents (English only, the founder's decision of 12 October 2026). Rahat turns that evidence into reviewable school settings,
records and reference material. The admin can subsequently change supported
settings through either explicit controls or natural-language proposals.

- Schools choose names, arrangements and operating procedures within the CBSE,
  government and school-system requirements applicable to their context and
  session. Assessment schemes, subject choices and weights are configurable
  only within those requirements; their source and effective version matter.
- The founder owns Rahat's features and product behaviour. Interviews discover
  operations, responsibilities, exceptions and information flows. Requests for
  unsupported capabilities remain explicit founder decisions.
- Configuration uses supported, validated school concepts. An unfamiliar rule
  becomes an unresolved item; it does not trigger automatic code generation or
  an arbitrary new workflow engine.
- Support for different schools must be demonstrated with contrasting examples.
  CBSE is the current design focus. NextGen's Class names, counts, houses and PT
  pattern are sample values, never application-wide constants. Other boards
  are outside this item; broad configurability is not a claim that every school
  workflow is already supported.
- People and AI prepare questions together. The Rahat team chooses the final
  questions and asks them in person or by email (no text messages: Harsh,
  5 December 2026, audit F-146). Existing voice tools
  can supply transcripts. A live autonomous AI interviewer is not selected.
  **Changed on 20 November 2026** ([the capability 6 plan](adapting-plan.md),
  section 3): Rahat itself now writes to the people the Rahat team and the
  school's decision makers chose together (Harsh, 5 December 2026, audit
  F-247), by
  email and in its own name, reads their replies and writes the follow-up
  questions, while the founder still asks in person. There is still no live
  voice or chat interviewer. **Confirmed by Harsh on 5 December 2026** (audit
  F-146): two ways only, in person at the school (Harsh, or people he later
  hires for the Rahat team) and by email, with every emailed question approved
  by the Rahat team first. Parents are not asked anything during
  onboarding, questions never go by WhatsApp, and the school's heads never
  see what an individual member of staff answered.
- Desktop web remains first: 1440 and 2000 pixels; phones get their own iOS and Android apps later, so phone widths are not checked (the owner, 3 October 2026).

## Separate capabilities, school choices and school records

Rahat's configurable capabilities are designed for a variety of CBSE schools.
NextGen supplies one concrete configuration and a dataset for exercising them.
Its brief determines its generated records; it does not define or limit the
configuration Rahat must support. An unresolved NextGen value does not block
designing the corresponding general capability.

| Layer | Houses example | Assessments example |
| --- | --- | --- |
| Applicable requirements | Source-backed co-curricular requirements and any applicable school-system instructions; do not assume four houses are mandatory | Dated board/government requirements for the relevant school, Class and subject; mandatory components cannot be overridden by a school preference |
| Rahat capability | Admin-managed houses with school-defined names, colours and dated memberships; schools choose the number of houses or use none | Configurable assessment names, rounds, components, maxima, weights and syllabus coverage, scoped to the relevant Classes, subjects and sessions |
| A school's configuration | NextGen chooses Udaigiri/green, Nilgiri/blue, Himgiri/yellow and Vikrant/red; another school supplies a different list | NextGen chooses its reviewed PT scheme within applicable requirements; another school configures its permitted choices using the same capabilities |
| School records | Named pupils belong to houses on particular dates; appointments and activity results reference those houses | Named pupils sit particular assessments and receive marks under the applicable scheme |

Onboarding discovers a school's choices and maps them into shared capabilities.
Names, colours and other configurable values do not require new product features.
A genuinely new capability still needs a founder decision. Official CBSE sources
and contrasting school configurations inform the reusable design alongside NextGen.
The [blueprint](school-configuration-model.md) records numeric, grade-only and
descriptive assessment support as planned. Its design prevents activation of clear
conflicts with verified mandatory requirements and sends uncertainties/exceptions
to review; these controls are not implemented yet.
NextGen's founder-selected current-rulebook simulation uses current requirements
with fictional 2021–26 dates; it must not claim those requirements applied in the
real historical years. Preserve actual source dates and the simulated mapping.

## Existing foundations: reuse and extend

The document capture, source-evidence, identity-extraction and Hindi-groundwork rows
below were parked on 2 October 2026 (#210): the owner cut the paperwork pipeline off from Rahat, and
its code is kept at the git tag `ingestion-pipeline-parked`. Steps that build on it
start by restoring it from there. What was parked is that pipeline alone: a way to
turn a school's physical paperwork into Rahat records during the onboarding week.
Uploading a document is separate and stays wanted across Rahat: any employee of the
school may upload an image, a PDF, a Word file or an Excel file and Rahat extracts
what is relevant (a form the admin sends out, a format the principal attaches to a
notice), and a photo of a paper list during onboarding is such an upload, read into
the school's case file and checked by the team (Harsh, 5 December 2026, audit F-095).
With the pipeline stay its Tasks queue and "Try again" for a document Rahat could not
read, until the pilot (#107 is superseded by #210; audit F-171), and no model reads a
family's admission proofs: the office checks the originals (audit F-094).

Static code review, not a fresh runtime verification:

| Foundation | Current evidence | Remaining boundary |
| --- | --- | --- |
| Admin School set-up | `app/[school]/admin/copy.ts`, `app/actions/setup-*.ts` | Sessions, Classes, Sections, subjects, settings, Staff (kinds, designations, Class teachers and other responsibilities; steps 4a and 4b) and Who teaches what (step 4b) exist; outside School set-up, nothing reads the staff and teaching arrangements until step 5 |
| Structured school setup | `supabase/migrations/20260922180000_school_structure.sql` | Everyday student records still need the transition onto Sections and teaching groups |
| Document capture | `app/[school]/documents/CaptureClient.tsx`, `app/actions/ingestion.ts` | File picker, duplicate-file detection and image/PDF processing; browser drives the sequence |
| Source evidence | `supabase/migrations/20260629120000_documents_evidence.sql`, `lib/ingestion/source-region.ts` | Reuse provenance; extend source locations for native documents, spreadsheets and interview turns |
| Identity extraction and matching | `lib/ingestion/identity-form.ts`, `lib/ingestion/triage.ts` | Admission and ID-card application forms only; other document types do not become school configuration |
| Hindi groundwork | `lib/ingestion/triage.ts`, `lib/ingestion/source-region.test.ts` | Unicode-aware matching and some Devanagari tests; not needed while Rahat is English only (the founder, 12 October 2026) |
| Direct AI call (one, bounded and checked against a schema) | `app/actions/setup-kinds.ts` (the permissions Rahat proposes for a school's new kind of staff account) | The roster-parse and parent-remark routes were removed with step 5a (#195) and the form reader's calls were parked with the pipeline (#211). No product onboarding agent or Supermemory integration |

## NextGen requirements agreed in this session

| Item | Agreed value |
| --- | --- |
| School | Private CBSE school in Delhi; English-medium, co-educational day school with transport |
| Classes | Balvatika-I, Balvatika-II, Balvatika-III, I, II, III, IV, V, VI, VII, VIII, IX, X, XI, XII |
| Sections | A, B, C, D and E in every Class |
| Opening strength | Each session starts with 35 pupils per Section: 175 per Class and 2,625 school-wide; normal annual progression, entry intake and XII completion. Decided by Harsh on 5 Dec 2026 (audit F-243): some children also leave or change Section during the year, so the leaving screens can be tested. Not built yet: v1 and v2 have no such movement |
| Academic sessions | 2021-22, 2022-23, 2023-24, 2024-25 and 2025-26, five finished sessions (Harsh, 5 December 2026, audit F-241). Version 2 also holds 2026-27, added by the founder on 15 October 2026, with records stopping on 31 March 2027 |
| Older pupils' hours | Classes I-XII: 7:30 am-1:45 pm |
| Houses | Udaigiri: green; Nilgiri: blue; Himgiri: yellow; Vikrant: red |
| Councils | Junior eligibility IV-V; senior eligibility XI-XII; posts, selection and tenure accepted in the revised brief |
| Board examinations | X and XII, represented separately from school examinations |
| Subject choices | Individual language choices in IX-X; explicit Science, Commerce and Humanities combinations in XI-XII |
| Primary written papers | Follow the applicable official maxima/methods. On 28 September 2026 the founder confirmed the earlier first-50-mark-paper-at-Class-V-final limit was illustrative and superseded after review of Delhi's III–V requirements. |
| Core history | Pupils, families, staff, attendance, assessments and results |
| Additional included history | Houses, activities, fees and transport |
| Deferred scope | Payroll, inventory and library transactions |
| Procedures and documents | Fictional operational rules and documents, generated with the rest of the package in its own session (12–13 October 2026, ahead of the done-gate in phase 8 below) |

There are 75 Sections per session and 450 Section-session combinations over the
six sessions (375 over five in version 1). The 15,750 opening student places
across six years are not the number of unique children. Version 2 uses 3,500
distinct pupils (version 1: 3,325) with normal annual progression,
175 new Balvatika-I pupils at each later opening and XII completion. The founder
removed manufactured withdrawals, transfers, returns, repeats and Section shuffles;
Harsh brought withdrawals and transfers during the year back on 5 December 2026
(audit F-243), not built yet.

**Assessment direction, clarified 28 September 2026:** the founder wants NextGen
to follow the applicable CBSE assessment specifications. The earlier VI-onward
PT 1 / PT 2 / PT 3 / PT 4 example of 50 / 100 / 50 / 100 and its syllabus pattern
came from personal school experience; they are not school requirements and are
superseded as the basis for the brief. Raw paper marks and result weight remain
separate concepts. Complete the dated Class/subject assessment matrix from
official requirements, then ask only about permitted school choices. The
[assessment specification](nextgen-assessment-specification.md), approved on
29 September 2026, records the rules chosen. The founder also retired the earlier primary-paper
limit after reviewing the Delhi rule; official maxima apply in their relevant
sessions. Both examples remain discussion history, not generation constraints.

## The sequence before loading (agreed 29 September 2026)

The founder approved, on 29 September 2026, the order of everything that must be finished
before a school's package is loaded into local and production. It refines items 4, 5, 9 and
11 below without replacing them, and it rests on three decisions of that day: production is
wiped (#8) before step 5 reaches it, so step 5 drops the old class tables outright and
carries nothing across; a practice restore of the production backup is done now, not at the
pre-pilot checklist; and staff account kinds become the school's own list
([staff-kinds.md](staff-kinds.md)).

| # | Phase | Changes production? | Founder needed | Status |
| --- | --- | --- | --- | --- |
| 1 | Restore drill (#7): "Restore to new project", verified, kept as the wipe rehearsal target, then deleted | No (a separate project) | In the dashboard, about an hour | Done 30 September 2026 (#7): usable about 6–10 minutes after the click; the wipe was rehearsed there; the project was then deleted |
| 2 | Architecture step 4a: account kinds, designations, the Staff screen, add-staff sign-in and welcome email, sign out everywhere | Migration, on approval | Approval; #64's six questions | Done 30 September (PR #178), on production. #64's six questions were put to the founder in that PR; the founder answered them on 3 October 2026 and #64 is closed |
| 3 | Step 4b: teaching groups, teaching assignments, Class-teacher and other responsibilities, Who teaches what | Migration, on approval | Approval | Done 30 September (PR #179), on production |
| 4 | The wipe (#8): a reviewed script, rehearsed locally and on the drill project, one approved run after 4b is promoted and before 5a | One approved operation | Present, with the backup taken first | Done 30 September at e8a220d (#8). Left: on 1 October the founder chose to remove 23 expired sign-in handshake rows (`auth.flow_state`), as its own approved step |
| 5 | Step 5a: admissions, dated places, subject memberships, attendance and tests on Sections and groups, the placement functions, old tables dropped; seed and tenant-isolation suite rewritten | Migration, on approval | Approval | Done 1 October 2026 (PR #195, migration `20261001120000_records_on_sections.sql`): 5a also removed the old class pages (the founder's decision that day), narrowed what the school's own kinds reach (#187), and changed the documents bucket's two rules, run on production by hand after the migration |
| 6 | Step 5b: the rebuilt screens; 5c: the #47 tidy-up | Deploy; a small migration | Browser check | Under way, page by page; the first page, the attendance register, went live on 1 October 2026 (PR #199) |
| 7 | The loading dock: `import_records`, `school:create`, `school:import`, `docs/school-import-format.md`, a mini fixture package. Confirmed by Harsh on 5 Dec 2026 (audit F-246): these stay as tools Claude Code runs from the repository, and nobody inside Rahat gets a screen or command that creates or loads a school | A small migration | Approval | Under way (step 2 of the [build plan](build-plan.md)): the format, `school:check`, `school:create`, the mini package (`scripts/school-import/mini-school/`), `import_records` and `school:import` are built, then the NextGen converter (`scripts/nextgen/to_rahat.py`), `school:signin`, NextGen's own local stack (`docs/operations.md`) and the test-bank runner (`docs/test-bank-format.md`); the load on the founder's Mac comes next. The founder's decisions for it are recorded below the table |
| 8 | Done-gate: the mini package loads, re-runs cleanly and shows correctly; then NextGen is loaded | No | Go or no-go | Under way: the mini package loads and re-runs cleanly in every pull request's tests, and NextGen loaded in full on a practice database on 30 October 2026, up to that day; its load on the Mac, the sign-ins and a walkthrough in the browser remain. The generation session no longer waits for it (the founder, 9 October 2026): NextGen's package was generated and validated on 12–13 October 2026 |

**Loading decisions for phase 7 (the founder, 15 October 2026).** These were made
before the loading dock is designed, for the later session the founder will call:

- Load all six NextGen sessions, 2021–22 to 2026–27.
- Load on the local stack first; when NextGen goes to production is decided
  separately, later.
- Load the school's shape in full (sessions, Classes, Sections, staff, who teaches what,
  children, families, the whole calendar), but the day-by-day records (registers, tests and
  marks, remarks, notices) only up to the day of loading, so NextGen's staff find today's work
  waiting as at a real school; a later load can go up to another day (the founder, 30 October
  2026, replacing "everything up to 31 March 2027" of 15 October).
- Sign-ins (changed by the founder on 25 October 2026, in the
  [build plan](build-plan.md)): local-only sign-ins for a handful of NextGen
  staff, chosen by working backwards from the five capabilities' gates, so their
  walkthroughs and the habits trial can run; the admin's sign-in, which
  `school:create` makes. This replaces "no sign-ins for NextGen's staff and parents
  until the five demo features are built". About six NextGen families can sign in
  too, picked for their cases: twins, two children in different Classes, a
  grandparent as guardian, a member of staff who is also a parent, parents with
  different surnames, and an ordinary family (the founder, 30 October 2026, replacing
  "no parent sign-ins yet").
- When it is built (the founder, 25 October 2026): its own track in two halves.
  The first half (the loading dock, the mini fixture package and the records
  Rahat can hold once group 1 of the build plan is built) comes after group 1
  and before memory's gate; the remaining families load flow by flow as their
  screens arrive (the build plan, section 4.4).
- Which package records go where in Rahat is decided in that loading session.

The loader is the "apply" step of item 9: it takes an already-reviewed package and writes
it through the same checks the screens use, over a direct database connection, never
updating or deleting, with a mapping from the package's stable IDs to Rahat's so a re-run
is safe. It is a Rahat-team tool, not a school door.

## Ordered work

**Since 20 November 2026** the unbuilt parts of items 3 and 7 to 11 (the
onboarding case, reading a school's documents, the questions and answers,
the proposal, and applying it) are planned as capability 6 in
[the capability 6 plan](adapting-plan.md), with their pull requests in order.
Where that plan and an item below differ, that plan is the newer decision:
it has no question guide for parents, one final plan the school's heads agree
in place of piece-by-piece review by the school, and the rehearsal on NextGen
as its pull request A8.

Each item below becomes a small feature brief and reviewable PR, or several
small PRs where needed. Finish a complete usable slice before expanding it.
Existing issue numbers are dependencies, not new duplicate issues. NextGen's
data was generated in its own session on 12–13 October 2026, ahead of the loading
dock: the founder's order of 9 October 2026 replaced the order of 29 September to
wait for the done-gate (phase 8 above). It did not wait for later features such as
fees or transport; loading each part waits for a supported, tested destination.
Reusable capability design continues alongside.

### 1. Define Rahat's reusable configuration model

**Written design available:** [CBSE configuration model](school-configuration-model.md).
Its [five-foundation register](school-configuration-model.md#the-five-cbse-foundations)
now gives concrete board requirements, reviewed scope, school discretion and
prevent/review/warn behaviour, including the ordinary April–March session and
documented exceptions. Foundation acceptance cases exercise these distinctions.
Its section 9 maps each requirement below to evidence. The founder accepted the
completed model and contrasting examples on 28 September 2026. This is product
design acceptance; the proposed schema and controls are not implemented.

- [x] Catalogue the school concepts Rahat supports and the dimensions each school
  can configure, drawing on multiple CBSE school examples rather than NextGen alone.
- [x] Distinguish flexible values/lists from new capabilities. Define reusable
  houses with names/colours, assessment schemes, subjects and responsibilities;
  keep particular house lists and PT values in school configuration.
- [x] Define the scope of each setting: school, session, Class, Section, subject
  or teaching group as appropriate, including effective dates and history.
- [x] Define shared validation and invariants while leaving school-specific
  choices configurable; use stable identities independent of display names.
- [x] Review contrasting examples, including a different house list and assessment
  scheme, before accepting the model. Include an unused/optional capability case.
- [x] Identify unsupported capabilities explicitly for founder decisions, without
  treating unfamiliar school-specific names or values as unsupported features.

**Done when:** we can explain which capabilities Rahat provides, what each school
can choose within applicable requirements, and how different configurations fit
the same model; the founder has accepted the worked examples.

### 2. Finish NextGen's example school brief

**29 September 2026: final version 1 approved; item 2 complete.** Read
[the school brief](nextgen-school-brief.md),
[assessment specification](nextgen-assessment-specification.md) and
[package contract](nextgen-generation-contract.md). The founder accepted the
operating choices now recorded in the brief, rejected the pupil-churn,
reserved-admission and alternative-medium scenarios, and requested explanations
of record dates, timetable and internal/external marks. Those explanations are
now in the brief.

The history now has 3,500 distinct pupils over six sessions (3,325 over five in
version 1) and unchanged 2,625 opening places per session. English remains the medium throughout. The brief's Hindi explanations
and mixed conversation describe the fictional school only: by the founder's
decision of 12 October 2026 the package itself is English only, with Hindi and
Sanskrit as subjects. All previously agreed curriculum/leadership choices
and the no-co-Class-teacher decision are preserved. Shorter vacations are an
explicitly accepted demo simplification. Omitted regulatory areas remain labelled
as demo coverage limits, not official exceptions.

- [x] Record the founder's approvals, rejections and requested clarifications.
- [x] Update the full package scope and arithmetic for normal annual progression.
- [x] Clarify school internal/practical contributions and examiner roles from CBSE sources.
- [x] Record final whole-brief approval, including the requested explanations and linked package scope.

Full offline generation ran in its own session on 12–13 October 2026 (item 4),
ahead of the done-gate by the founder's order of 9 October 2026. That session used
the approved [school brief](nextgen-school-brief.md) and
[generation contract](nextgen-generation-contract.md) without reopening the
school interview. Rahat's configurability was decided on 29 September 2026 in
[what Rahat is](rahat-product-architecture.md) (#171).

### 3. Design the onboarding brief and interview method

- [ ] Define the onboarding case: school, Rahat team operator, authorised school
  contacts, collected sources, proposed changes, questions and progress.
- [ ] Define the Rahat team's school-scoped onboarding access; keep it distinct
  from the school's admin account and ordinary employee/parent access.
- [x] Create question guides for leadership/admin, teachers, office/accounts
  and transport, grounded in their existing documents and responsibilities (the
  list is "The onboarding-week questions", below; parents have none, decisions 6 and 7
  of the capability 6 plan).
- [ ] Support human-written and AI-suggested questions; the team selects and
  edits the final set for an interview, text exchange or email.
- [ ] Track each question, respondent/role, answer, source, date, follow-up and
  attachments across channels. Preserve transcript versus summary distinctions.
- [ ] Separate official policy, current practice, personal preference, proposed
  change and unsupported feature request. Record disagreements explicitly.
- [ ] Define the review format: understood rule, affected Classes/subjects/session,
  source evidence, proposed setting, unresolved point and appropriate reviewer.
- [ ] Rehearse this format using the assessment discussion already supplied;
  ask only for unresolved information rather than restarting the questionnaire.

**Done when:** a team member can conduct one mock onboarding conversation and
produce a reviewable brief without requiring the school to understand data fields.

### The onboarding-week questions

The list of everything Harsh's decisions say each school answers in its
onboarding week, in the plain words the Rahat team can put to the school's
people, by email from Rahat or in person (never by text message, and none to
parents: decisions 6 and 7 of [the capability 6 plan](adapting-plan.md)). Each
question carries the decision behind it and what Rahat does until the school
answers, so the week-two plan can show every answer or its default
(F-numbers are audit items in `audit/picks.md`; dates are Harsh's). The list
is the question guides of item 3; the Rahat team chooses which staff to ask
together with the school's decision makers (F-247). Where the answer is saved
today, "Built" says so; "Not built" means the setting needs code first and the
answer is kept in the school's rulebook until then.

**Who we ask:** the decision makers first, then each person they list.
Questions about types of user not built yet (transport routes, fees in
detail) wait for them.

#### Guide 1: Owner, principal and admin

| # | Ask the school | Decision behind it | Until answered |
| --- | --- | --- | --- |
| 1 | Who is your admin: the principal herself, or an employee you give the work? | F-029, 5 Dec. Admin is a separate account with its own sign-in, never a toggle on a teacher or principal. | The Rahat team creates the first admin by hand. |
| 2 | Which positions exist: principal, vice principals, in-charges, department heads, others? | F-257, 5 Dec. Twelve kinds of staff account today, Driver and Marshal among them since 22 Dec; the week shows what is missing. | The twelve kinds. |
| 3 | How much of the school does each vice principal or in-charge see: which Classes? | F-036, 5 Dec. The Rahat team sets her Classes in the week. | The Rahat team sets her Classes in the week. |
| 4 | Does the principal see staff pay with names and amounts, or only the month's counts? | F-017, 5 Dec. Differs by school: owner-run schools want it, hired principals may not get it. | Counts only. Built: the admin gives her "See salaries" to read every payslip without recording (b22, migration `20261223070000`), or "Look after salaries" or a place in Finance to read and record. |
| 5 | Who handles money and salary questions? At least one person, who can sign in. | Decision 19 of the capability 6 plan, 22 Nov. No school goes live without one. | Finance is switched on before go-live; no school goes live without someone. |
| 6 | Who approves the principal's own leave, or does she take it freely? | F-056, 5 Dec. Built: the person holding Leave approver for the whole school. | Her leave is approved at once. |
| 7 | Who arranges substitutions (the "Substitution in Charge")? | F-260, 5 Dec. An add-on job any employee can hold. | Not set until the school names someone. |
| 8 | Who is in each department (Medical, Sports, Library, Transport, Finance, others)? | `docs/departments.md`: the Office starts on and the other eight are ready to switch on once the admin names a first member. | Off, except the Office. |
| 9 | Which children can each kind of staff reach? (A bus driver sees only his bus; a teacher, the children in their care.) | F-042, 5 Dec. Starts from "the children in their care" and grows per kind. Every teacher can look a child up by name and admission number. | Care only. |
| 10 | Do you hold parent-teacher meetings, how many a year and when, and do families come at a time by their child's roll number (such as roll numbers 1 to 15 from 9 am for an hour)? | F-286, 28 Sep and 5 Dec. The days go on the school calendar; the times are the setting `ptm_times` on Settings (built 22 Dec). NextGen's count is a sample. | No calendar, and no times. |
| 11 | Do you want Rahat to keep the notes and action points of your staff meetings? | F-287, 5 Dec (his pick a, in place of his answer b of 27 Nov): staff meetings stay in My calendar for every school; notes and action points come only for a school that asks. Not built: the design waits in `docs/my-calendar.md`, "Still to come". | Meetings in My calendar, with no notes. |
| 12 | Who may collect a child early at reception: only the parents, or also the people on a list? If a list, does the family or the office keep it? | F-012 c, F-100 c, 5 Dec. Built: the admin's setting `early_collection` (`docs/early-collection.md`). | Off: no child is recorded as collected early until the school names who may collect. |
| 34 | May an older child keep a visit to the medical room private from the family? From which age, 10 to 18? | Harsh, 22 Dec: below that age the family is told of everything that happens there, whatever the child says; a child who is sent home is always told of. Built: the admin sets it in School set-up › Settings › Private visits. | Not allowed: families are told of every visit. |

#### Guide 2: Office, HR and Accounts

| # | Ask the school | Decision behind it | Until answered |
| --- | --- | --- | --- |
| 13 | Which documents must follow a set layout (report card, transfer certificate, others)? Please share an example of each. | F-156, 5 Dec. A layout comes from the week, from the admin's upload, or from a member of staff with a task. | Rahat's own layouts. |
| 14 | Who issues each document: report card, transfer certificate, relieving letter, character certificate, others? | F-123, F-062, F-066, 5 Dec. Examples: report card by the Class teacher's approval; transfer certificate by the office or HR; relieving letter by whoever the school gives it to. | Each kind has its own issue tick, given through a kind of staff or to one person (built, migration `20261221230000`). Until the school answers, the principal issues every kind but the relieving letter and the admin issues every kind. Whoever issues relieving letters makes them too (migration `20261223160000`, audit F-062), so the school's answer for the relieving letter covers both. |
| 15 | Whose signatures does your school need on a transfer certificate? | F-066, 5 Dec. Harsh does not know the legal rule; the school tells us. | Class teacher, "Checked by" and principal (as built). |
| 16 | What goes in the package given to a leaving child's new school? | F-097, 5 Dec. Differs by school. | Cover page, transfer certificate, report cards and this session's progress; a character certificate is given separately (F-097, built in migration `20261223170000`). A school that wants it in the package says so here. |
| 17 | Not asked any more: a transfer certificate is never held back for unpaid fees. | Harsh, 22 Dec, in place of F-021 (b) of 5 Dec: it goes out at once in every Class, as the law says, and Accounts follows up what is owed. | Issued at once (as built). |
| 18 | What are your fee heads, and which concessions do you give (siblings, staff children, others)? | Office and Accounts release, 2 Dec. Per-school settings asked in the week. Fees are not built yet. | Waits for fees. |
| 19 | Who follows up a family that has not paid after the automatic reminders? | F-024, 5 Dec. Reminders go out by themselves; after 3 days without an answer Accounts calls or writes on WhatsApp. | Accounts. |
| 20 | How many days' notice does staff give, the same for everyone or different for each kind of staff? | F-153, 5 Dec. Built: one number for the whole staff in School set-up › Settings › Notice period, and a kind of staff can have its own on its card under Staff › Kinds of account (migration `20261223180000`). | One number. |
| 21 | How many days' notice does a family give before a child leaves? | `docs/leaving.md`, 5 Dec. A shorter notice warns and is never refused. | One number for the whole school (built). |
| 22 | How many days can a leaver still open their own things after the last day? Staff: payslips, own files. Families: the child's pages and documents. | F-063 (staff), #1187 (families). Both built: the admin sets them in School set-up › Settings › Notice period, "Staff access" (0 to 14) and "Family access" (0 to 365, migration `20261223140000`); a dismissal or a sudden resignation uses the staff number (F-064). | Staff 2 days, families 90. |
| 23 | Who moves children into next year's Sections, and who decides each child's Section? | F-172, 5 Dec. A teacher the admin chooses holds the allotment job. | No default: the admin names the teacher. |

#### Guide 3: Teachers, Class teachers and the timetable

| # | Ask the school | Decision behind it | Until answered |
| --- | --- | --- | --- |
| 24 | What do you call each kind of attendance, and how many do you offer (present, absent, leave, any "exempt" day)? | F-047, 5 Dec (his answer c). He had not heard of an exempt day; each school says how it labels attendance. | Rahat's standard marks. |
| 25 | What is your attendance rule per Class: the cutoff, and how strict are you? | `docs/attendance-rules.md`, 22 Nov. Rahat proposes the Board's rule; the admin saves it. | Nothing saved until the admin saves a rule. |
| 26 | How are marks and results categorised: a pass mark, grades, bands? | F-122, 5 Dec. Some schools categorise performance differently. | Rahat sets no pass mark. Each stage's report card prints CBSE's eight grades until the admin sets the school's own under Grades on that stage's page in School set-up › Documents (#512). |
| 27 | Does a child away for a test get a retest? | `docs/children-leave.md`. The school's own rule, in its rulebook. | Not decided by Rahat. |
| 28 | Is there a limit on how far ahead or how long a child's leave may be? | F-053, 22 Nov. Rahat has no limit of its own; a school may have one. Not built. | No limit. |
| 29 | How does your school make its timetable? Tell us the rules you follow. | F-251, 5 Dec. Harsh wants to automate it from the school's rules. | Entered by hand. |
| 30 | Which leave kinds does the school offer and how many days does each give: Casual, Medical, Maternity, Paternity, others? | F-277, 5 Dec. The six kinds are only a start; each school's own. Maternity and paternity are apart from paid leave. | Casual 12, Medical 10, Maternity 182 days, Paternity 15, Duty leave, Leave without pay. |
| 31 | Which training and school duties count as Duty leave (no leave days used)? Does training a teacher chooses herself come off her paid leave or is it unpaid? | F-178, 5 Dec. Built: Duty leave costs nothing; her own training is decided by whoever approves. | Duty leave for what the school sends; the rest decided case by case. |
| 32 | Does a holiday between two days of leave count (the "sandwich" rule), when does the leave year run, and how long a leave needs a plan? | F-278, 5 Dec. Leave year and long leave built; the sandwich rule is not. | No sandwich rule. |
| 33 | Who approves leave for each group (teachers, office, Accounts)? | `docs/leave.md`, F-059. Several Leave approvers can be named, each for some Classes, some departments (Finance, the Office, the school's own Accounts) or the whole school. Built 22 Dec. | The principal. |

#### Guide 4: Transport

Not asked in the first schools. Transport is not built (`docs/departments.md`).
When it is, this guide holds the bus in-charge's and driver's reach (question 9)
and the routes. Nothing here to answer now.

#### What the week also collects

- **Documents from the school** (F-092, 5 Dec): along with the answers, the handbook, report cards, staff list and student lists, uploaded into the school's onboarding case so Rahat can learn the school. They are kept at least 90 days (`docs/adapting-plan.md`, section 5.1, audit F-092; nothing erases them today).
- **Who answered each question** is kept with the answer; the case file stays the Rahat team's alone until the plan is approved (decision 18).
- **Anything the school wants that Rahat cannot do yet** is listed apart as an unsupported request and goes to Harsh; Rahat never promises it.

**Done when:** a team member can send questions 1 to 34 (as the rows
their guide holds) to the people the school lists, and every row of the
week-two plan shows the school's answer or the default above.

### 4. Design and generate the NextGen data package

**Version 2 done 15 October 2026 (the sixth session, 2026–27):** the founder added
2026–27 that day, with records stopping on 31 March 2027, moved the new IX scheme
to its real year and approved the revised brief. The package is in
`artifacts/nextgen/v2/` with its archive `nextgen-v2.zip`, beside version 1 below:
59 independent checks pass with zero failures (two new ones: nothing dated after
the cutoff, and version 1's people unchanged), the manifest is complete, and a
second generation reproduces every file and the archive byte for byte.

**Done 13 October 2026.** The package is in `artifacts/nextgen/v1/` (records,
documents, fixtures, `README.md`, `manifest.json`) with its archive beside it;
how to rebuild it is in the [generation contract](nextgen-generation-contract.md#how-to-run).
57 independent checks pass with zero failures, the manifest is complete, and a
second generation reproduces every file and the archive byte for byte
(`validation/report.md`, `validation/reproducibility.json`).

- [x] Implement the approved package contract: canonical file format, stable IDs,
  relationships, dates, version, reproducible generation method and validation.
- [x] Define expected outcomes separately from the material the importer sees.
- [x] Generate coherent five-year pupil/family/staff histories, then placements,
  subjects, attendance, assessments, results and the included operational records.
- [x] Preserve identities through normal annual progression, entry intake and
  XII completion. Exclude the founder-rejected churn scenarios; every opening
  Section has 35 pupils.
- [x] Generate dated school rules, circulars, templates and reference documents
  that agree with the canonical records and identify later superseding versions.
- [x] Produce an onboarding source collection: digital PDFs, Word and Excel files,
  CSV, scanned pages/photos, typed replies and interview transcripts, all in
  English (the founder, 12 October 2026). No audio in v1; typed transcripts stand in.
- [x] Include only the v1 edge cases selected in the revised package contract;
  the broader product catalogue below does not reinstate excluded scenarios.
  Keep expected interpretations and invalid inputs separate from valid records.
- [x] Validate references, chronology, roster counts, age progression, attendance
  eligibility, marks/components, fee arithmetic and transport memberships offline.
- [x] Document every generated record family and any deliberately missing data.

**Done when:** the full package is reproducible and internally consistent, and
can serve as independent expected results for onboarding. Generation does not
silently reset, replace or load an existing database.

### 5. Complete the existing school-model foundations

- [x] Deliver school-architecture step 4: staff accounts, designations, dated
  responsibilities, Class teachers and teaching groups, including its existing
  account-management requirements. Done on 30 September 2026: 4a (PR #178) and
  4b (PR #179), both on production.
- [x] Resolve the responsibility-based access decisions in
  [#64](https://github.com/harshsahrawat-commits/rahat-app/issues/64) before broadening
  access through onboarding or agent tools. The founder answered the six questions
  on 3 October 2026; the database and screens follow them (#236, #238, #240) and
  #64 is closed. One older job-title rule remains, consents (#239).
- [ ] Deliver step 5: one child identity, dated admissions and Section placements,
  family links, moves/withdrawals, history and attendance/tests tied to the new model.
  The database half is done (5a, PR #195, 1 October 2026); the screens are 5b.
- [ ] Preserve every existing requirement in school-architecture steps 4-5,
  including duplicate detection, date-correct membership and bounded data reads.
- [ ] Deliver step 6 subject choices and combination labels; remove the existing
  hard-coded pass-mark behaviour through the agreed configuration design.
- [ ] Load and verify the supported foundation of NextGen locally through
  validated operations. Preserve the current parent attendance/details experience.
- [ ] Connect parent account/detail work to
  [#3](https://github.com/harshsahrawat-commits/rahat-app/issues/3),
  [#112](https://github.com/harshsahrawat-commits/rahat-app/issues/112) and
  [#127](https://github.com/harshsahrawat-commits/rahat-app/issues/127), following
  their existing product decisions rather than silently redefining them here.

**Done when:** the same child, family and employee can be followed across the
six sessions, with correct responsibilities and authorised views.

### 6. Extend configurable school operations, one feature at a time

- [ ] Implement reusable assessment schemes and report calculations: raw marks,
  component weights, grades, missing/absent/exempt states, release and corrections.
- [ ] Add school calendars/timings, teaching schedules and dated exceptions;
  validate staff/room/group conflicts where timetables are supported.
- [ ] Let each school choose PTM frequency and dates during onboarding and let
  its admin manage that calendar per academic session, within applicable directions.
  Preserve rescheduling/cancellation/held-meeting history and keep regular PTMs,
  need-based meetings and report releases distinct. NextGen's four months are
  sample school values, not application-wide defaults or limits.
- [ ] Add school-defined house lists with editable names/colours, dated memberships,
  activities, council appointments and event participation. NextGen's four houses
  are configuration data; they do not determine another school's house list.
  The lists and dated memberships are in the database (`20261223080000`) and the
  admin makes the lists in School set-up and gives the children their houses
  there; activities, councils and events are not built yet.
- [ ] Add fee schedules, concessions, charges, payments, allocations and corrections
  with school-configured values; use NextGen as the first full dataset and model
  payment history without initiating real charges.
- [ ] Add transport routes/stops, vehicles, staff, dated pupil assignments and
  separate timing arrangements for Balvatika where agreed.
- [ ] Give each feature a usable admin control, scope/effective dates, validation,
  change preview and history. Derive results in code rather than model arithmetic.
- [ ] Test each feature with its corresponding NextGen records before moving on.
- [ ] Add a small contrasting school configuration to prove different names,
  structures, assessment patterns and timings work without NextGen-specific code.

**Done when:** supported school differences are ordinary configuration, and a
new session's changes do not silently rewrite previous sessions or published work.

### 7. Generalise source intake and document reading

- [ ] Retain original files, hashes, school ownership, source evidence and the
  existing identity-form handler as foundations of the common intake.
- [ ] Offer upload and camera capture with preview/retake, multi-page grouping,
  rotation and readable progress/error states.
- [ ] Read digital PDFs natively where suitable and OCR scanned pages; support
  mixed digital/scanned documents without losing page references.
- [ ] Add Word and Excel readers; decide and document support/conversion for
  older `.doc`/`.xls` formats as well as `.docx`/`.xlsx` and CSV.
- [ ] Preserve headings/tables, spreadsheet sheet/cell references, leading zeros,
  dates, formulas and values needed to understand the original records.
- [ ] Split multi-purpose documents into relevant sections; one almanac can
  describe several school rules rather than receiving only one useful label.
- [ ] Extract supported configuration and record types with source references;
  leave unknown content available for review and reference retrieval.
- [ ] Make long reads/batches durable, resumable and safely retryable. A closed
  browser or one failed file must not lose progress or duplicate completed effects.
- [ ] Prove English reading, handwritten values, poor scans and uncertain
  numbers using representative fixtures.

**Done when:** the agreed source formats enter one intake and produce attributable
staged information, with clear uncertainty and recovery rather than invented data.

### 8. Add natural-language and interview intake

- [ ] Accept typed explanations, pasted replies and imported transcripts against
  the same onboarding case and question records.
- [ ] Evaluate existing voice tools with English school speech, Indian names and
  accents included; compare names, dates, numbers, negation, speaker labels and
  export usefulness.
- [ ] Select the team's initial tool/process. Keep transcript import independent
  of that choice; build an embedded transcription integration only if needed.
- [ ] Keep original utterances and speaker/time references where available,
  alongside corrected transcripts and structured interpretations.
- [ ] Use direct model calls to organise bounded answers and propose supported
  settings. Check against sources already supplied before suggesting follow-ups.
- [ ] Support in-person, text and email collection without requiring school staff
  or parents to use a coding agent or learn a new technical format.
- [ ] Decide any future mailbox integration separately; preparing questions does
  not itself authorise the system to send messages.

**Done when:** answers obtained through different channels contribute to the
same brief, and people can correct what Rahat understood in ordinary language.

### 9. Review, reconcile and apply the onboarding proposal

- [ ] Present changes grouped by school task: setup, people, assessments and
  included operations, with before/after values and source evidence.
- [ ] Distinguish changed rules from contradictory accounts, uncertain extraction,
  missing answers and unsupported capabilities. Resolve each explicitly.
- [ ] Map identities and relationships before committing imports; admission
  numbers, names and phone numbers must not become interchangeable identity keys.
- [ ] Validate dependencies, authority, effective dates, sums/weights and counts.
- [ ] Apply through shared, school-scoped operations used by manual admin controls
  and AI tools. Keep school rules in Rahat, with no raw database authority for a model.
- [ ] Make each supported change atomic or recoverable with explicit progress;
  integrate [#122](https://github.com/harshsahrawat-commits/rahat-app/issues/122).
- [ ] Preserve drafts and case progress through interruptions; distinguish local
  browser recovery from shared/server progress when addressing
  [#126](https://github.com/harshsahrawat-commits/rahat-app/issues/126).
- [ ] Verify what actually saved; repeated import/delivery must not create extra
  children, Sections, assignments, charges or messages.
- [ ] Let the admin revisit and amend configuration after onboarding through the
  same reviewable operations, with previous values retained where required.

**Done when:** a reviewed source can produce a correct school change, with a
readable explanation, traceable provenance and safe recovery from failure.

### 10. Connect persistent knowledge and selective AI assistance

- [ ] Connect product Supermemory through Rahat-owned server functions, separate
  from the development-memory container used by coding tools.
- [ ] Scope personal and school/audience context from the authenticated actor;
  keep exact records, authority and onboarding task status in Rahat's database.
- [ ] Index suitable approved procedures and context with source/version/effective
  dates. Preserve originals and distinguish inferred statements from confirmed rules.
- [ ] Make corrections, supersession, delayed indexing, failed delivery and scoped
  retrieval observable and testable; current conversation context covers fresh input.
- [ ] Evaluate JEV for narrow text classification or review signals against a
  simpler baseline; adopt only if it helps.
- [ ] Use a managed agent only when the onboarding case demonstrates a need for
  multi-step investigation, missing-document follow-up, waiting or resumption.
- [ ] Verify the chosen managed provider with Rahat tools and Supermemory before
  adoption. Keep request IDs, pending work, user authority and important outputs in Rahat.
- [ ] Use one interviewee's answer to ask the next person better follow-up
  questions (Harsh, 5 December 2026, audit F-087), within decision 20 of
  [the capability 6 plan](adapting-plan.md): a doubt is first settled from
  everything the case holds, and a follow-up never mentions or hints at what
  anyone said. The case file keeps who said it for the Rahat team alone;
  nobody at the school sees what anyone answered (audit F-027). Cross-user requests use Rahat's recorded routing and current
  permissions.

**Done when:** assistance can recover relevant context and continue authorised
work without memory replacing school facts or execution machinery becoming a
separate platform to build.

### 11. Run the full NextGen onboarding rehearsal and verify delivery

- [ ] Start a clean, isolated local rehearsal and onboard from the generated
  source collection through the same paths intended for a school.
- [ ] Compare resulting settings/records with the independent canonical dataset;
  a direct seed load is useful for feature development but does not prove intake.
- [ ] Verify all six opening rosters, historical changes, calculations, family
  relationships and every documented edge case at full scale.
- [ ] Check no data disappears beyond a single API page and that uploads/imports
  recover from partial failure, repeated delivery and conflicting sources.
- [ ] Use the product as the school admin, employees and parents on a local
  production build. Verify current supported views and carry dashboard gaps into
  the appropriate existing feature issues.
- [ ] Measure school effort: time spent, repeated questions, manual corrections,
  unresolved items and whether the final review is understandable.
- [ ] Re-run the supported flows against the contrasting configuration so the
  rehearsal establishes configurability as well as NextGen correctness.
- [ ] Deliver each implementation through GitHub Flow and the checks in CLAUDE.md;
  new schemas need grants/RLS coverage and the required migration verification.
- [x] Hosted cleanup: the test-era data was wiped on 30 September 2026 by the reviewed
  script `scripts/wipe-school-data.mjs` at e8a220d, with the founder's approval
  ([#8](https://github.com/harshsahrawat-commits/rahat-app/issues/8)). Loading NextGen to
  hosted is a separate, reviewed operation with its own approval.
- [ ] Promote schema/code/data only through the applicable exact-commit approval
  and release procedure; verify production after the authorised deployment.

**Done when:** the team can demonstrate school onboarding end to end, account
for every imported result and exception, and identify any remaining unsupported
scope without describing it as shipped.

## Edge-case catalogue to include in the data design

**NextGen v1 scope override:** revision 2 excludes manufactured pupil transfers,
withdrawals, returns, repeat years and Section shuffles, as well as reserved-
admission and alternative-medium scenarios. Keep this broader catalogue for
future Rahat testing; the active package contract controls this demo.

| Area | Required examples and expected distinction |
| --- | --- |
| Identity | Same first/full name across Classes and within one Section; initials, single names and spelling variations remain attributable to the correct child |
| Families | Siblings across Classes, twins, several children per guardian, several guardians per child, different surnames, changed contacts and an employee with a child at school |
| History | Mid-session joins/leavers, Section moves, promotion, approved repeat years, direct XI admission, re-entry and graduation retain identities and prior records |
| Subjects/staff | Language/elective changes, mixed subject choices in one Section, groups across Sections, practical batches, same-name teachers, leave and dated replacements |
| Attendance/results | Missing differs from absent, zero, exempt and not enrolled; holidays/closures, corrections, unpublished results, theory/practical components and separate board attempts |
| Houses/activities | Overlapping house/club/team memberships, a replaced captain, cancelled events and tied competition results |
| Fees/transport | Partial/late/overpayments, concession changes, repeated transaction notifications, changed routes/stops and Balvatika transport timing |
| Sources | Old/new policy versions, contradictory interviews, repeated files, duplicate content in different files, multi-purpose documents, unreadable pages and unsupported formats |
| Invalid inputs | Duplicate admission numbers, impossible dates, out-of-range marks and unauthorised changes are rejected in separate test cases, not inserted as valid school data |

## Tracking and evidence

- [ ] Link this plan to #157 and create focused implementation issues only after
  checking open/closed issues and the requirements already carried into the
  school-architecture steps. Add evidence to existing issues instead of duplicating them.
- [ ] Each feature brief records user outcome, execution choice, authority,
  continuity, memory and completion evidence as required by ai-execution-rules.md.
- [ ] Update this checklist as reviewed work is completed; close implementation
  issues only with the repository's required merge and production evidence.

Research already reviewed in the planning conversation is an input, not a rule
to copy into every school. Recheck the relevant year/version when implementation
depends on it: [DPS Mathura Road's 2025-26 almanac](https://dpsmathuraroad.org/pdfs/Junior-Almanac-2025-26.pdf),
[Salwan's IV-V council example](https://salwanjuniorschool.edu.in/wp-content/uploads/2024/11/Investiture-Ceremony.pdf),
[CBSE's 2021-22 assessment scheme](https://cbseacademic.nic.in/web_material/Circulars/2021/51_Circular_2021.pdf),
[CBSE's Class X 2026 announcement](https://www.cbse.gov.in/cbsenew/documents/PR_Two_Board_Examinations_Class_X_2026_25062025.pdf),
[ChatGPT Voice](https://learn.chatgpt.com/docs/features/voice),
[Wispr dictation languages](https://docs.wisprflow.ai/articles/3191899797) and
[Wispr meeting languages](https://docs.wisprflow.ai/articles/3512887047-use-notetaker-with-multiple-languages).
