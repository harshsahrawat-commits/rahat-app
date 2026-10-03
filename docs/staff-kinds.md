---
purpose: The kinds of staff a CBSE school has, and how each school defines its own kinds of Rahat account and their permissions
read_when: Changing staff accounts, kinds, designations or permissions
kind: living
verified: 2026-10-03 at 3a2b251
---
# Staff in a CBSE school, and the school's own kinds of account

**Decided by the founder on 29 September 2026.** Rahat's fixed five kinds of staff account
(admin, principal, teacher, office, counsellor) became a list the school owns, seeded from
Rahat's defaults, with each kind's permissions drawn from one catalogue that is the same for
every school. This document records the research behind that decision and the model that
step 4a of the [school architecture](school-architecture.md#13-built-now-and-later) built
(PR #178); step 4b (PR #179) added the dated responsibilities and teaching assignments.
Section 7 says where each part is in the code. The
[product architecture](rahat-product-architecture.md) rule holds: only data differs per school.

## 1. What a CBSE school's staff looks like

Checked on 29 September 2026. The official CBSE bye-laws page refused automated reading, so
clauses are quoted from a full reference copy and from this repository's earlier citations of
the official page ([configuration model](school-configuration-model.md#4-source-backed-foundations-and-research-limits),
[NextGen staff note](nextgen-staff-and-authority.md#official-requirements-and-their-limits)).

| Post or category | Source | What it establishes |
| --- | --- | --- |
| Head of Institution: Principal or Headmaster | [CBSE Affiliation Bye-Laws 2018](https://www.cbse.gov.in/cbsenew/aff-bye-laws.html), clause 1.3.20 | The academic and administrative head |
| Vice Principal; Headmistress or Senior Mistress; junior, middle and senior school in-charges | Bye-laws (annual Principal and Vice Principal training); [Sanskriti School directory](https://sanskritischool.edu.in/about/contactus.php), updated 6 May 2026; [DPS Mathura Road faculty](https://www.dpsmathuraroad.org/faculty.php) | Leadership below the Principal varies in number and title by school |
| Teachers: PGT, TGT, PRT, pre-primary; 1.5 teachers per Section, 30:1 | Bye-laws clause 5.4 and Appendix VII; [Affiliation Circular 01/2026](https://saras.cbse.gov.in/SARAS/Circulars/Circular01_2026639038229508601060.pdf); KVS posts | The designation follows the level taught |
| Physical Education Teacher, 1:500 per stage, designated PRT/TGT/PGT (PE) | Bye-laws clause 2.4.10 | A mandatory teaching post |
| Special Educator, full time | Bye-laws clause 2.4.11 | Mandatory in secondary and senior secondary schools |
| Counsellor & Wellness Teacher (full time; part time under 300 pupils in IX–XII); career counsellor | Bye-laws clause 2.4.12; [Affiliation Circular 02/2026](https://saras.cbse.gov.in/SARAS/Circulars/Circular02_2026639044402638061650.pdf) | A mandatory specialist, not office staff |
| Librarian | KVS recruitment posts; DPS Mathura Road; UDISE+ "Library Assistant" | A standard post |
| Laboratory staff: Laboratory Assistant, Laboratory Technical Assistant, Lab Attendant | UDISE+ codes; KVS; DPS Mathura Road "Lab staff" | Standard non-teaching posts |
| Office and accounts: Accountant, Head Clerk, Upper and Lower Division Clerk; Administrative Officer, OSD, Personnel, Accounts | UDISE+ codes; KVS Junior and Senior Secretariat Assistant, Assistant Section Officer, Finance Officer; Sanskriti "Administrative Officer, OSD, Personnel Department, Accounts Department" | The office is several functions, not one |
| Medical: Medical Officer, compounder or dispenser, nurse; infirmary | [Delhi School Education Rules 1973](https://indiankanoon.org/doc/140462350/), Rule 38; Sanskriti "Infirmary" | Required in a recognised Delhi school |
| Transport: department, drivers, conductors and attendants | Sanskriti "Transport Department"; CBSE's 2017 press note on school-bus safety | Employees who never sign in but belong on the staff record |
| Estate, IT, security, housekeeping: Estate Department, IT Department, Night Watchman, Peon/MTS | Sanskriti; UDISE+ codes | Support functions every school has in some form |
| Department heads, coordinators, house masters, examination duty | [DPS R.K. Puram faculty](https://dpsrkp.net/faculty1/); the NextGen brief | Responsibilities held by teachers, not kinds of account |

The [UDISE+ Data Capture Format 2025-26](https://www.edudel.nic.in/upload/upload_2025_26/437_46_dt_13052025/AnnexureA.pdf),
the national school census every school files, fixes the vocabulary: teaching posts "Head
Master/Principal", "Asst. Head Master/Vice Principal", "PRT/Primary Teacher", "TGT/Trained
Graduate Teacher", "PGT/Post Graduate Teacher"; non-teaching "Current Post Held" codes
Accountant, Library Assistant, Laboratory Assistant, Laboratory Technical Assistant, Head Clerk,
Upper Division Clerk, Lower Division Clerk, Peon/MTS, Night Watchman.

What this settles:

1. A post title and what a person may do in Rahat are different things. The architecture
   already keeps designations and responsibilities apart from the account kind.
2. "Office" and "counsellor" are not similar. The counsellor is a mandatory specialist who
   handles sensitive pupil information; the office is several clerical and financial functions.
3. Many employees never use software and must still be on the staff record: the census counts
   them, and a real school's transport, estate and medical staff are its employees.
4. Titles vary by school and school system, so the list of kinds must be the school's own,
   seeded from defaults.

## 2. Three things, kept apart

| Thing | What it is | Who defines it |
| --- | --- | --- |
| **Designation** (post title) | The post title: TGT, Laboratory Assistant, Bus Conductor. Belongs to a kind (PGT to Teacher), or to none for a title the school adds untied | The school's list (`staff_designations`, step 4a), starting from Rahat's presets for each kind (section 8) |
| **Account kind** | What a person may do in Rahat: a named set of permissions from Rahat's catalogue, with a description | Rahat's defaults, and the school's own kinds through the admin |
| **Responsibility or teaching assignment** | Class teacher of 8-B; teaches Mathematics for 8-A; head of English | Dated assignments (step 4b) |

## 3. The permission catalogue

One list for every school, part of the product. Each entry has a code, a plain sentence, and
what refuses it today, by kind (never by the tick; see below).

| Code | Plain words | Refused today by |
| --- | --- | --- |
| `setup.manage` | School set-up | database and app; admin only, never granted to another kind |
| `staff.manage` | Add, change and remove staff and kinds | database and app; admin only |
| `pupils.read_names` | Every child's name and Section, school-wide | database (as today) |
| `pupils.read_details` | Personal details and parents' contacts | database: every member of staff, school-wide, until #64 |
| `pupils.write_details` | Correct details; place, move and withdraw | database by the hidden split until #64 |
| `attendance.own_sections`, `attendance.all` | Mark and see attendance | database, since step 5b: anyone on the Teacher kind marks any Section's attendance, for the last seven days, and the five original kinds see it |
| `marks.own_groups`, `marks.all` | Enter and see tests and marks | database by the hidden split until #64; the five original kinds only, since step 5a |
| `health.read`, `health.write` | Children's health information | database: principal and counsellor only until #64 |
| `documents.capture`, `tasks.review` | Upload and read forms; the Tasks queue | nothing: the paperwork pipeline is parked (#210), its screens are gone and the database grants no one its tables |
| `reports.issue`, `fees.*`, `transport.*`, `library.*` | Planned features | nothing yet; a kind may hold the code before the feature exists |

**No tick is in force yet (#186).** No page, action or database rule reads a kind's codes.
The attendance register, step 5b's first page, reads none either: the owner decided on 1
October 2026 that attendance is not private and any teacher takes any Section's, with Rahat
recording who marked it, so the database decides it by the Teacher kind. The two attendance
codes, which speak of a teacher's own Sections, are to be reshaped into "mark any Section's"
and "see every Section's" when the ticks take effect. The marks codes are to be reshaped too,
to the owner's decision of 3 October 2026: a teacher enters and sees their own groups' marks
until they press Publish, a Class teacher sees their Section's published marks, and other
kinds see published marks and change none ([architecture](school-architecture.md#the-access-rule-as-decided-on-3-october-2026)).
Screens and actions still decide by the role word each kind carries (section 7): the five
original kinds keep their old screens, and every other kind gets what the role `custom` gets.
So the column above says who refuses each code today by kind, and changing a kind's codes
changes nothing a person can do. The catalogue (`lib/permissions/catalogue.ts`) says the same
with its `enforcedBy` values: `both` only for the two admin-only codes (Rahat's screens and
the database keep them to the Admin), `database` for every other code whose feature exists,
and `nothing_yet` for planned features. There is no `app` value until step 5b checks the
codes. The Kinds screen says it to the admin beside every tick: "Not in force yet: today the
database decides this by kind, whatever is ticked", "Only the Admin: Rahat's screens and the
database both check this" for the admin-only codes, and "Not built yet: grants nothing today"
for planned features. Section 6 gives the notice under the list's intro and the pause on the
default kinds' ticks.

## 4. The default kinds

Shipped to every school. A school may rename a kind, change its description, or retire it.
Changing the codes of a default kind is paused until step 5b (section 6). From then the admin
may change the codes of any kind, Rahat's defaults included, with a "Back to Rahat's default"
button; `setup.manage` and `staff.manage` stay the Admin's alone (the owner, 3 October 2026,
[#64](https://github.com/harshsahrawat-commits/rahat-app/issues/64)).

| Default kind | Typical designations | Permissions, in short |
| --- | --- | --- |
| Admin | School Administrator | everything, including set-up and staff; the database still keeps children's health information from the admin (#64) |
| Principal | Principal, Vice Principal, Headmistress, in-charges | all pupils, attendance, marks, health read, tasks |
| Teacher | PGT, TGT, PRT, NTT, PET | own Sections' attendance, own groups' marks, names school-wide, details (every child until #64) |
| Counsellor | Counsellor & Wellness Teacher, career counsellor, Special Educator | names, details, attendance for every Section, health read and write; no marks entry |
| Office | Administrative Officer, clerks, admissions, personnel | names, details read and write, place, move, withdraw, attendance for every Section, documents, tasks; no marks, no health |
| Accounts | Accountant, fee clerk | names; fees when built |
| Medical | nurse, doctor | names; health read and write |
| Library and laboratory | Librarian, laboratory staff | names; library when built |
| Transport | transport in-charge, driver, conductor | names; transport when built |
| Support, no access | housekeeping, security, estate | nothing; on record only; can never sign in |

These are the codes each kind holds, not what its people can do today (section 3, #186).
For example, the database lets every teacher, not only a Class teacher, mark any Section's
attendance, and none of the Principal, Counsellor and Office (the owner, 1 October 2026); it lets a counsellor and the office enter marks for every Section,
refuses health information to Medical (its role word is `custom`), and gives every teacher
every child's details, not only their own Sections' (#64).

## 5. How a school adds a kind

In School set-up, Staff, Kinds: "Add a kind". The admin gives it a name and a description in
plain words, for example "looks after the buses and needs to know which children ride which
route and their parents' numbers". Rahat proposes a set of catalogue entries with a one-line
reason for each. This is a bounded model call, as the [AI execution rules](ai-execution-rules.md#choose-the-execution-method)
define one: the description and the catalogue go in, codes come out, and the answer is
checked against the catalogue before anyone sees it. The proposal is a draft. The admin ticks
or unticks entries and approves; the kind becomes active. Rahat keeps the proposal and the
decision, so a later reader can see what was suggested, what was changed, and by whom. Until
step 5b the new kind's ticks, like every kind's, change nothing a person can do: its people
get what the role `custom` gets (sections 3 and 6). The admin can still change the ticks of
the school's own kinds later, and the screen labels them as not in force.

Three limits hold whatever the description says: a kind never receives `setup.manage` or
`staff.manage`; a kind never reaches past what the database allows that day; and changing a
kind later makes a new version, which the people on it follow.

## 6. Enforcement, staged honestly

Step 4a stores each kind's codes and shows them on the Staff screen. It was meant to check
them in the app as well, through `can()`, but no page or action calls it yet (#186): the app
still decides by the role word the kind carries (section 7). The owner decided on 1 October
2026 to make the Kinds screen honest first and to wire the codes in with step 5b.

**Now: the honest screen.** In School set-up, Staff, Kinds:

- Under the list's intro, one notice, naming the school's own names for the five original
  kinds (`ORIGINAL_KIND_KEYS` in the catalogue): "The ticks are not in force yet. For now
  Rahat decides what a person can do from their kind alone: Admin, Principal, Teacher,
  Counsellor and Office keep the access Rahat has always given them, and every other kind,
  including the ones you add, gets the same limited access, whatever is ticked. Ticking or
  unticking takes effect when the pages your staff use are rebuilt." No date is promised.
- Beside every tick, on a kind's card and in its tick boxes, the label from section 3. A
  card lists its codes under "Ticked for this kind", not "Can do"; a kind that can sign in
  with nothing ticked says "Nothing ticked.", not "on the school's record only".
- The ticks of Rahat's default kinds (every kind with a built-in key, not only the five
  original ones) cannot be changed. Their edit form shows the ticks read-only with the
  reason, "For now the ticks of Rahat's default kinds stay as they are: editing them would not
  change what anyone can do yet.", and sends the ticks back unchanged. `updateKind`
  (`app/actions/setup-kinds.ts`) checks again: a different set of codes for a default kind is
  refused with the same words, and an accepted edit writes only the name and the description,
  so renaming a default kind never makes a new version.
- Renaming, describing, retiring and restoring a kind work as before, and so do adding a
  kind (description, proposal, approval) and changing the ticks of a school's own kind. Those
  ticks are just as inert, and the notice and the labels say so.

**Step 5b.** The rebuilt pages and actions check the person's kind with `can()`, so ticking
or unticking changes what that person can do, and the pause on the default kinds' ticks ends
([school architecture](school-architecture.md#what-each-remaining-step-must-also-do), step 5's
checklist, "A kind's ticks take effect").

The database keeps today's rules as the floor, so no kind can reach more than the floor
allows. The database rebuild that scopes marks to a teacher's own Sections and
groups is [#64](https://github.com/harshsahrawat-commits/rahat-app/issues/64), sequenced right
after step 5, because it needs Class teachers and teaching groups to scope by. Until then the
"refused today by" column in section 3 says what applies.

## 7. In the code (step 4a, migration `20260929120000_staff_kinds_and_designations.sql`)

`staff_kinds` (school, name, description, codes, built-in key, status draft, active or
retired, version, created by, approved by) and `staff_kind_proposals` (the model's proposal
and the admin's decision). `staff.kind_id` points at the kind; `staff.role` stays through the
transition, derived from the kind's base role, so `has_role()`, `is_admin()` and every
existing policy keep working until #64. The five original kinds keep their role words; every
other kind, Rahat's other defaults included, derives `custom`. The Admin kind is the one the
database treats specially: only it carries the admin role and the two admin-only codes. The
catalogue lives in `lib/permissions/catalogue.ts`; `can(actor, code)` in
`lib/permissions/check.ts` is the check pages and actions are meant to use, but none calls it
yet (#186). The Kinds screen is `app/[school]/admin/staff/KindsManager.tsx`, with its words
in `copy.ts` beside it.

Two more facts the migration settled: the role word `custom` is admitted by
`is_school_staff()` (so every member of staff reads the school's set-up) and by the
school-wide read of `students`, which returns the whole row (date of birth, admission
number, parents' names), not only the name and Section that `pupils.read_names` promises
(#187, #64). The migration meant nothing else to open to it, but the older any-member rules
also admitted `custom`: read and write on the old classes, tests, documents and document
links; adding to the ledger and to the documents bucket (and reading the bucket's scans);
and reading the school, the staff list with email addresses, vocab and class assignments
(#187). Step 5a (migration `20261001120000_records_on_sections.sql`) closed the records
half: tests, uploaded forms, their links, the scans in the documents bucket and every new
record table admit only the five original kinds (`has_original_kind()`), and
`in_division()` counts only those kinds, so a teaching assignment gives a school's own kind
no attendance, marks or tests. Since 5a a school's own kind reads every child's name and
details (as before) and which Section each child is in (`enrollments`), and nothing else
among the children's records. Still open to it, as to every member of staff: adding to the
ledger, and reading the school, the staff list with email addresses and vocab (#64). And a
person on a kind that cannot sign in is refused a login by the database
(`kind_no_sign_in`), not only by the screen. The tenant-isolation suite
(`supabase/rls.integration.test.ts`) proves the set-up and names reads and the sign-in
refusal ("staff kinds and designations"), and since step 5a what a school-added kind
reaches on every record table and in the bucket.

**The presets (migration `20261003120000_staff_presets_and_abilities.sql`, #225).**
`staff_designations` gained `kind_id`, `built_in_key` (fixed once set:
`designation_key_fixed`) and `usual_level_from`/`usual_level_to`; school-scoped `vocab`
rows of the domain `responsibility` carry `meta.built_in_key`, `meta.kind` and
`meta.scope`, and `vocab.archived_at` stops one (a preset is never deleted or recoded:
`responsibility_preset_kept`, `responsibility_key_fixed`; a stopped one is not given:
`responsibility_retired`). `seed_default_staff_designations(s)` and
`seed_default_responsibilities(s)` run from the schools trigger after the kinds, with the
same lists as `lib/school/presets.ts`, which a test keeps equal.
`responsibility_assignments.class_level_ids` is the Classes of an in-charge (null for the
whole school). `staff_abilities` holds an ability given (`given`) or taken away, with a scope
(`school`, `classes`, `section`) and dates; only the admin writes it, the admin and the
person read it, and nothing reads it for access until #64. `my_staff_id(s)` is the caller's
staff row while they have not left; `school_exists(slug)` lets a refusal say "a school you
don't work at" (#228); `staff.phone` and the policy `staff_update_self` let a person change
their own name, phone and, to their sign-in address, email (`staff_email_not_sign_in`).

## 8. Presets and adding a person: decided 3 October 2026

The owner planned the staff set-up on 3 October 2026
([#225](https://github.com/harshsahrawat-commits/rahat-app/issues/225)). The owner wants the
admin's screens finished first, starting with this one, and then each kind's home screen,
which varies by post title.

**Built.** Migration `20261003120000_staff_presets_and_abilities.sql` seeds the presets
below into every school, new and existing, and lays down the Classes an in-charge covers,
abilities given to or taken from one person (`staff_abilities`) and a person's own phone.
The Staff screen shows the post titles under their kinds, each teacher title with the
Classes it usually teaches, and stops a preset responsibility instead of removing it. The
Staff page opens with **Add a person** (`app/[school]/admin/staff/AddPersonForm.tsx`) in
the order below, and every person has **their own page**
(`app/[school]/admin/staff/[staffId]/`): details, teaching, Class teacher, responsibilities
and abilities. What they do is recorded through the same actions as Who teaches what and the
Class teachers list (`app/actions/setup-staff-roles.ts`), and both pages read it from the
same rows (`work-read.ts`), so a change on one shows on the other. A post title of another
kind is refused (`titleOfAnotherKind`). A Section has one Class teacher at a time:
School set-up offers no co-class teacher, refuses a second Class teacher, and hands a Section
over with Replace (the old one ends the day before); the database keeps the same rule once
the access rebuild's tidy-up lands (#198). **Not built yet:** the access rule that reads
abilities and in-charge Classes (#64); until then the person's page says abilities are
recorded and not yet in force.

**Presets.** Every school starts with the ten kinds of section 4 and, for each, these post
titles and responsibilities, drawn from section 1's research and approved as drafted. The
school can rename, add or stop using any of them.

| Kind | Post titles | Responsibilities offered |
| --- | --- | --- |
| Admin | School Administrator | none: the admin sets the school up |
| Principal | Principal, Vice Principal, Headmistress, Headmaster, In-charge | In charge of a part of the school (the whole school, or Classes from one to another); Examination in-charge; Admissions in-charge; Discipline in-charge |
| Teacher | PGT, TGT, PRT, NTT (pre-primary), PET (physical education) | Teaches a subject to Sections; Class teacher of a Section; Head of department; Subject coordinator; House master or mistress; Club or activity in-charge; Examination duty |
| Counsellor | Counsellor & Wellness Teacher, Career Counsellor, Special Educator | none yet |
| Office | Administrative Officer, Office Superintendent, Head Clerk, Upper Division Clerk, Lower Division Clerk, Admissions Clerk, Receptionist | none yet |
| Accounts | Accounts Officer, Accountant, Cashier | none until fees are built |
| Medical | Medical Officer, Nurse, Compounder | none |
| Library and laboratory | Librarian, Library Assistant, Laboratory Assistant, Laboratory Technical Assistant, Lab Attendant | none until the library is built |
| Transport | Transport In-charge, Driver, Conductor, Bus Attendant | none until transport is built |
| Support, no access | Multi-Tasking Staff (Peon), Security Guard, Night Watchman, Housekeeping, Gardener, Maintenance | none |

**Adding a person.** The admin chooses the kind, then one of that kind's post titles, then
what the person does:

- **A teacher:** each subject they teach, with its Class and Sections, and whether they are
  Class teacher of a Section. The usual Classes for the post title come first (NTT
  pre-primary, PRT Classes I to V, TGT VI to X, PGT XI and XII, PET physical education in
  any Class), but any Class can be chosen: Rahat suggests and does not limit (the owner).
- **The Principal kind:** the part of the school they lead (the whole school, or Classes
  from one to another) and any school-wide duty. Someone in charge of part of the school
  sees what the principal sees, but only for those Classes (the owner; also recorded with
  [the access rule](school-architecture.md#the-access-rule-as-decided-on-3-october-2026)).
- **Every other kind:** the post title, and responsibilities once their features exist.

Every assignment keeps its dates and starts from a date the admin picks, today by default.

**Both views stay.** Assigning from the person does not replace the school-wide views:
Class teachers (every Section with its Class teacher) and Who teaches what (each Class's
subjects and who teaches them) still show every assignment at once, so gaps such as a
Section with no Class teacher are easy to spot. A change made in one shows in the other.

