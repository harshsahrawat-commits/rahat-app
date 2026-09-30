<!-- Records what kinds of staff a CBSE school has and how a school defines its own kinds of Rahat account, so the fixed five kinds are replaced by data and never by per-school code. -->
# Staff in a CBSE school, and the school's own kinds of account

**Decided by the founder on 29 September 2026.** Rahat's fixed five kinds of staff account
(admin, principal, teacher, office, counsellor) become a list the school owns, seeded from
Rahat's defaults, with each kind's permissions drawn from one catalogue that is the same for
every school. This document records the research behind that decision and the model that
step 4a of the [school architecture](school-architecture.md#13-built-now-and-later) builds.
It changes no code; the [product architecture](rahat-product-architecture.md) rule holds:
only data differs per school.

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
| **Designation** | The post title: TGT, Laboratory Assistant, Bus Conductor | The school's list (`staff_designations`, step 4a) |
| **Account kind** | What a person may do in Rahat: a named set of permissions from Rahat's catalogue, with a description | Rahat's defaults, and the school's own kinds through the admin |
| **Responsibility or teaching assignment** | Class teacher of 8-B; teaches Mathematics for 8-A; head of English | Dated assignments (step 4b) |

## 3. The permission catalogue

One list for every school, part of the product. Each entry has a code, a plain sentence, and
where it is enforced today.

| Code | Plain words | Enforced today by |
| --- | --- | --- |
| `setup.manage` | School set-up | database and app; admin only, never granted to another kind |
| `staff.manage` | Add, change and remove staff and kinds | database and app; admin only |
| `pupils.read_names` | Every child's name and Section, school-wide | database (as today) |
| `pupils.read_details` | Personal details and parents' contacts | app; database school-wide until #64 |
| `pupils.write_details` | Correct details; place, move and withdraw | app; database by the hidden split until #64 |
| `attendance.own_sections`, `attendance.all` | Mark and see attendance | app; database by the hidden split until #64 |
| `marks.own_groups`, `marks.all` | Enter and see tests and marks | app; database by the hidden split until #64 |
| `health.read`, `health.write` | Children's health information | database: principal and counsellor only until #64 |
| `documents.capture`, `tasks.review` | Upload and read forms; the Tasks queue | app |
| `reports.issue`, `fees.*`, `transport.*`, `library.*` | Planned features | nothing yet; a kind may hold the code before the feature exists |

## 4. The default kinds

Shipped to every school. A school may rename a kind, adjust it within what the admin may
grant, or switch it off.

| Default kind | Typical designations | Permissions, in short |
| --- | --- | --- |
| Admin | School Administrator | everything, including set-up and staff |
| Principal | Principal, Vice Principal, Headmistress, in-charges | all pupils, attendance, marks, health read, tasks |
| Teacher | PGT, TGT, PRT, NTT, PET | own Sections' attendance, own groups' marks, names school-wide, details for own Sections |
| Counsellor | Counsellor & Wellness Teacher, career counsellor, Special Educator | names, details, health read and write; no marks entry |
| Office | Administrative Officer, clerks, admissions, personnel | names, details read and write, place, move, withdraw, documents, tasks; no marks, no health |
| Accounts | Accountant, fee clerk | names; fees when built |
| Medical | nurse, doctor | names; health read and write |
| Library and laboratory | Librarian, laboratory staff | names; library when built |
| Transport | transport in-charge, driver, conductor | names; transport when built |
| Support, no access | housekeeping, security, estate | nothing; on record only; can never sign in |

## 5. How a school adds a kind

In School set-up, Staff, Kinds: "Add a kind". The admin gives it a name and a description in
plain words, for example "looks after the buses and needs to know which children ride which
route and their parents' numbers". Rahat proposes a set of catalogue entries with a one-line
reason for each. This is a bounded model call, as the [AI execution rules](ai-execution-rules.md#choose-the-execution-method)
define one: the description and the catalogue go in, codes come out, and the answer is
checked against the catalogue before anyone sees it. The proposal is a draft. The admin ticks
or unticks entries and approves; the kind becomes active. Rahat keeps the proposal and the
decision, so a later reader can see what was suggested, what was changed, and by whom.

Three limits hold whatever the description says: a kind never receives `setup.manage` or
`staff.manage`; a kind never reaches past what the database allows that day; and changing a
kind later makes a new version, which the people on it follow.

## 6. Enforcement, staged honestly

Step 4a enforces the catalogue in the app: every page and action checks the caller's kind.
The database keeps today's rules as the floor, so no kind can reach more than the floor
allows, and a kind with no entries is refused by both. The database rebuild that scopes marks
and attendance to a teacher's own Sections and groups is [#64](https://github.com/harshsahrawat-commits/rahat-app/issues/64),
sequenced right after step 5, because it needs Class teachers and teaching groups to scope by.
Until then the catalogue's "enforced today by" column says which of the two applies, so the
product never claims what the database does not yet do.

## 7. In the code (step 4a, migration `20260929120000_staff_kinds_and_designations.sql`)

`staff_kinds` (school, name, description, codes, built-in key, status draft, active or
retired, version, created by, approved by) and `staff_kind_proposals` (the model's proposal
and the admin's decision). `staff.kind_id` points at the kind; `staff.role` stays through the
transition, derived from the kind's built-in key or `custom`, so `has_role()`, `is_admin()`
and every existing policy keep working until #64. `admin` remains the one kind the database
knows by name. The catalogue lives in `lib/permissions/catalogue.ts`; `can(actor, code)` in
`lib/permissions/check.ts` is the one check every page and action uses.

Two more facts the migration settled: a school's own kind derives the role word
`custom`, which `is_school_staff()` admits (so every member of staff reads the
school's set-up) and the school-wide read of children's names admits (the owner's
rule that any staff member sees every child's name); nothing else in the database
opens to it. And a person on a kind that cannot sign in is refused a login by the
database (`kind_no_sign_in`), not only by the screen. The tenant-isolation suite
(`supabase/rls.integration.test.ts`, "staff kinds and designations") proves both.
