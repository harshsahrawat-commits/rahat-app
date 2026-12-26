---
purpose: The kinds of staff a CBSE school has, and how each school defines its own kinds of Rahat account and their permissions
read_when: Changing staff accounts, kinds, designations or permissions
kind: living
verified: 2026-12-26 at 58d871c1
---
# Staff in a CBSE school, and the school's own kinds of account

**Decided by the founder on 29 September 2026.** Rahat's fixed five kinds of staff account
(admin, principal, teacher, office, counsellor) became a list the school owns, seeded from
Rahat's defaults, with each kind's permissions drawn from one catalogue that is the same for
every school. This document records the research behind that decision and the model that
step 4a of the [school architecture](school-architecture.md#13-built-now-and-later) built
(PR #178); step 4b (PR #179) added the dated responsibilities and teaching assignments;
the access rebuild (#64, migration `20261003180000_access_rule_in_force.sql`) put the kinds'
ticks, a person's abilities and their responsibilities in force. Section 7 says where each
part is in the code. The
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

**Who stands above the teacher over marks** (checked 3 October 2026, official sources only,
for the owner's answer recorded in section 4):

- CBSE Affiliation Bye-Laws 2018: 1.3.20 "Head of Institution means the Headmaster/Principal";
  9.2.2 the Principal "will function as the Head of the office of the school … and carry out
  all Academic and Administrative duties"; 9.2.27 the Principal acts as Centre Superintendent
  and "shall not delegate his authority"; 8.2.2(a) the Principal is ex-officio Member Secretary
  of the School Management Committee; 8.4.7 the committee must not jeopardise "the academic
  freedom of Principal"; 5.4 the teacher ratio does not count the principal, the PET or the
  counsellor as Class teachers ([official page](https://www.cbse.gov.in/cbsenew/aff-bye-laws.html),
  which refuses automated reading; quoted from the [reference copy](https://schoolserv.in/cbse-affiliation-bye-laws-2018/)).
- [Delhi School Education Act 1973](https://indiankanoon.org/doc/140462350/), s.2: the "head
  of school" is the principal academic officer, by whatever name called. Rule 59(2)(h): the
  head of school is in charge of admissions, the timetable, the "allocation of duties and
  teaching load to the teachers" and the conduct of school examinations, "shall supervise,
  guide and control the work of the teaching and non-teaching staff", keeps the school's
  records and sends progress reports to parents; rule 59(2)(m): the manager "shall not
  interfere with the day-to-day administration and academic work".
- Delhi Directorate of Education: the Vice Principal is a recognised post (recruitment rules
  amended 2018, Level 10, between PGT at Level 8 and Principal at Level 12) that performs the
  Principal's functions in the Principal's absence; the [Head of School duties circular](https://www.edudel.nic.in/asg_file/Duties_04_04.pdf)
  has the head observe teachers' classes daily, ensure "unit tests … are conducted, checked and
  students' performance analysed weekly", and keep the students' attendance record.
- CBSE assessment circulars: report cards are signed by the Principal; the Principal and the
  examiners answer for uploading correct internal-assessment marks
  ([January 2024 circular](https://www.cbse.gov.in/cbsenew/documents/Uploading_Correct_Practical_Marks_15012024.pdf)).

What it settles: in law only the head of school (Principal, Headmaster, Headmistress) stands
above teachers over examinations and records; the Vice Principal acts for the head; wing
in-charges lead part of the school; heads of department and coordinators are school
practice; the office and the counsellor are not above the teacher in authority (the
counsellor is a mandatory specialist, bye-laws 2.4.12).

## 2. Three things, kept apart

| Thing | What it is | Who defines it |
| --- | --- | --- |
| **Designation** (post title) | The post title: TGT, Laboratory Assistant, Bus Conductor. Belongs to a kind (PGT to Teacher), or to none for a title the school adds untied | The school's list (`staff_designations`, step 4a), starting from Rahat's presets for each kind (section 8) |
| **Account kind** | What a person may do in Rahat: a named set of permissions from Rahat's catalogue, with a description | Rahat's defaults, and the school's own kinds through the admin |
| **Responsibility or teaching assignment** | Class teacher of 8-B; teaches Mathematics for 8-A; head of English | Dated assignments (step 4b) |

## 3. The permission catalogue

One list for every school, part of the product (`lib/permissions/catalogue.ts`; the database
knows the same codes, `permission_code_is_known`). **Every tick is in force** since the access
rebuild (#64, #186): the database decides who sees and changes attendance, tests, marks and
health from them, and the screens ask the database which codes a person holds. A person holds
a code by their kind, by an ability the admin gives them, by a responsibility, or, since D5 of
the departments, by a place in a department that carries it: Finance `pay.manage`, Medical
`health.manage`, Transport `transport.manage`, for the whole school, unless the admin unticks it
for that person (`department_gives()`, `department_access_code()`; [departments](departments.md)), and
the Office `pupils.admit`, for everyone in it with no untick (Harsh, 26 December 2026, migration
`20261226120000`). An ability taken away for the whole school still wins over all of them but the
Office's: whoever is in the Office admits children until their place there ends. One taken away for some
Classes or a Section wins there, a teaching group's children included
(`children_closed_to_me()`, migration `20261225130000`: #1570, #1672). The school's admin also holds,
for the whole school, each code the database lists for the admin (`admin_holds()`, migration
`20261124210000`): `pupils.admit` (#1025) and, since #1051, every other code a kind can carry,
whatever the admin's kind says.

| Code | Plain words | Notes |
| --- | --- | --- |
| `setup.manage` | Set up the school | admin only, never granted to another kind |
| `staff.manage` | Add, change and remove staff, and define kinds | admin only |
| `pupils.details` | A child's personal details: date of birth, admission | by reach (below) |
| `pupils.family` | A child's family: parents' names, phone numbers, emails | by reach |
| `pupils.admit` | Admit a new child and give their parents a sign-in, correct a child's details, record a child leaving | everyone's in the Office department (Harsh, 26 December 2026, migration `20261226120000`; [departments](departments.md#the-office)) and the Office kind's by default (the owner, 3 October 2026), and the school's admin's since #1025 (the owner, 21 November 2026; "Waiting for you" keeps the work the office's, and asks the admin only while nobody else in the Office can act, `my_own_codes()`); the "Admit a child" page admits (docs/admissions.md, step 1), the holder also sets up admissions with the admin (step 2) and accepts applications (step 8), and giving, correcting or taking away a parent's sign-in follows this ability since step 9 (#239), on the child's record since step 9a; recording a leaving is "Record leaving" on the child's record since the documents' signing tail (S3), and correcting its last day "Correct" beside it (#1871), typing a child's APAAR ID and PEN after admission, and correcting or taking off a wrong one, is "Add" and "Change" beside them on the child's record (the families-own-details plan, P6; `set_child_id()`), and correcting details has no screen yet. Decided by Harsh on 5 Dec 2026: a child's personal details (name and surname, date of birth, the parents' names, emails and phone numbers, the address, blood group, health conditions and the emergency contact) are edited only by the parents, and blood group and health conditions also by the medical room's teacher, nurse or doctor (audit F-003); the database refuses the office and the admin too (audit F-001, F-025); the office keeps the email a parent signs in with, and the parent keeps her own contact email (audit F-011). Built (migration `20261221200000`): the database refuses this tick's holder, and the admin, on a child's name, date of birth and parents' names, on a parent's name and phone, and on which parent a child's link names, its relation and the main contact; the sign-in email stays the office's. Still open to this tick until the family's own screen is built: adding a new parent and linking them, as at admission, and removing a link. Built (migration `20261222175000`): a parent's contact email sits beside the sign-in email; only the family sets it, after a one-time code sent to the new address, or removes it, and the office and the admin cannot; it goes when they move or take away that sign-in. Nor can they add a parent's record that already carries a contact email, address, PAN or blood group. The family changes them on the child's page, under Details (the families plan, P2), and the parent whose sign-in is in use sets her contact email there with a code Rahat emails to it (P4); My details shows a parent her sign-in email with no Change, because this tick's holder changes it on the child's record. Built (migration `20261222185000`): the holder asks families to confirm their children's details again (a trip, say) and asks a family to check one detail, and lists who has not confirmed, all from the Students page and the child's record ("Ask families", "Ask family"; the families plan, P5). Built (migration `20261225030000`), with no screen yet: the holder reads which children's parents have not answered whether the school may keep the child's record in Rahat, and whose parents did not agree (`families_consent()`, [parents-consent.md](parents-consent.md)) |
| `pupils.place` | Put children into Sections and move them | "Move" on a child's record moves them to another Section of the Class mid-year (`app/[school]/students/[studentId]/MoveSection.tsx`); no screen places children in next year's Sections yet; no kind holds it by default: the Section allotment responsibility brings it for its Classes, whose holder, a teacher the admin chooses, starts by keeping each Section together (the owner, 5 December 2026, audit F-172) |
| `attendance.mark` | Read any Section's attendance register | every Section, whatever the reach. Since migration 20261208100000 the tick opens no register to mark (audit F-046, F-261, F-266, decided by Harsh on 5 and 8 December 2026): a Section's register is taken only by its Class teacher and the admin, and, today only, by the teacher named for the day, the teacher who took on the Class teacher's or the admin's cover request (teachers only, Harsh, 8 December 2026) and, while it is still not taken, the first teacher to teach that Section that day, whom Waiting for you tells; a principal only as one of these ([school-architecture.md](school-architecture.md#attendance), `lib/attendance/takers.ts`) |
| `attendance.see` | See any Section's attendance | every Section, whatever the reach |
| `marks.enter` | Add tests and enter marks for the groups they teach, and publish them | only the group's teachers |
| `marks.see_published` | See marks once the teacher has published them | by reach |
| `health.see` | See children's health information | by reach: the Principal, Teacher and Counsellor kinds by default, and the school's admin for every child (`admin_holds()`). Added by migration `20261222040000` (b37, audit F-003): until then those kinds held `health.manage` only to read, and the admin could let a teacher read a Section's health only by giving her the medical room's tick. Who reads full health notes is as Harsh kept it on 16 Dec 2026 (draft card D-0029, awaiting his tap; he chose to keep the code): the teachers who teach a child, his Class teacher, the principal (an in-charge for her Classes), the counsellor, the medical room and the admin; every other member of staff sees only the "In an emergency" box (`child_emergency_card()`, Harsh, 14 Dec 2026). The child's page asks the same question as the database (`seesFullHealth()`, `lib/school/health-readers.ts`), and `supabase/rls.integration.test.ts` compares the two for each kind of person |
| `health.manage` | See children's health information; records it only in Medical | Rahat's Medical kind, and anyone in Medical today while it is switched on, unless the admin unticks it for that person (D5 of the departments, migration `20261122070000`); by reach. Decided by Harsh on 5 Dec 2026: a child's standing health facts (blood group, an allergy such as Aarav's asthma, a past injury) are entered by the parents and kept up to date by them and the medical room's teacher, nurse or doctor (audit F-002, F-003, F-025); staff may add dated notes, such as the nurse's "inhaler used at 10:40 on 3 December", and the Class teacher sees both (audit F-002); the admin sees a child's health but does not record it (audit F-003). Built (migration `20261221200000`): only the medical room writes it (Rahat's own Medical kind, or a place in Medical carrying its access, `schools_i_record_health()`); anyone else given this tick only reads, and since migration `20261222040000` the see-only `health.see` is the tick to give them. A school's own kind that held this tick before keeps it, and so keeps reading. Since migration `20261222130000` the family records the standing facts too (`family_change_health()`), every change of the family's or the medical room's is kept with who and when, and whoever holds `health.see` or `health.manage` for a child, but the admin, adds dated notes (`add_health_note()`), both on the child's page, in "Health" ("Change" for the medical room, "Add note" for the readers but the admin) |
| `remarks.write` | Write remarks about children for their parent-teacher meetings | by reach: the children a teacher teaches or looks after, every child for a `school` kind; a subject remark names only a subject the writer teaches the child. The child's Class teacher shares her Section's remarks after the meeting, and only then do parents read them. In the catalogue since 30 October 2026 (migration `20261030130000`); the Principal, Teacher and Counsellor kinds hold it since migration `20261030150000`, which came after an app that knows the tick, so the app deployed before never met a tick it could not save. Written from Remarks in the side menu (for a Class teacher or a teacher with a group), Your Class and a child's page (`app/[school]/remarks`) |
| `notices.send` | Send notices to parents | by reach: the whole school for a `school` kind, an in-charge's Classes, a Class teacher's Section, the groups a teacher teaches (not the rest of their Sections, #326), the houses, clubs and teams a teacher is in charge of (migration `20261223095000`), each of them only while no child in it is of a Class or a Section this was taken away from the teacher for (a teaching group since migration `20261225130000`, #1570), one child's parents for anyone whose work reaches the child; the Principal, Teacher and Office kinds by default (29 October 2026, migration `20261029180000`), and the school's admin for the whole school since #1051 (below), written on "Write notice". Notices to staff need no tick: they follow the 19 October 2026 lines (`notice_audiences()`), and since D7 of the departments whoever leads all staff can also write to a department, and a department's head to their own (`docs/departments.md`) |
| `documents.capture`, `tasks.review` | Upload and read forms; the Tasks queue | not in Rahat: the paperwork pipeline is parked (#210). The owner confirmed on 5 December 2026 that the pipeline for a school's onboarding week stays on hold, and that it is separate from the everyday upload that lets any member of staff put an image, a PDF, a Word or an Excel file into Rahat for it to read, which needs no tick ([documents.md](documents.md), "Uploads and reading files"; audit F-095); there is no Tasks queue of documents Rahat could not read until the pilot (audit F-171) |
| `reports.issue` | Prepare and issue report cards | by reach: the Principal kind by default; whoever holds it for a child (or the school's admin) prepares and issues the child's report card from its Section's cards (the documents' core, pull request 11; `documents_may_issue_kind()`, migration `20261221230000`). Until that migration it covered every kind of document; each other kind now has its own tick, below |
| `documents.issue_certificates`, `documents.issue_letters`, `documents.issue_circulars`, `documents.issue_forms`, `documents.issue_other` | Issue certificates, letters, the school's circulars, forms, and its other documents, one tick each | by reach: the Principal kind by default, and everyone who held `reports.issue` before migration `20261221230000`, by kind or by person, was given them the same way, so a school that changes nothing issues as before. Whoever holds a kind's tick for a child (or the school's admin) issues a Workspace document of that kind about the child and shows it to the family; holding it anywhere in the school is enough for a document about no child (`documents_may_issue_kind()`). Everyone else who may edit a Rahat document sends it to be issued, and it waits in Waiting for you of whoever may issue its kind for its child (`20261103140000`, `20261221230000`). Decided by Harsh on 5 Dec 2026: who issues each kind of document depends on the person's kind and responsibilities, and is asked of each school during its onboarding week: a report card needs only the Class teacher's approval, a transfer certificate is issued by the office or HR (audit F-123). Not built yet: the onboarding week's question |
| `documents.issue_relieving` | Make and issue relieving letters to staff who leave | the school's admin by default, as the admin (migration `20261221230000`); about staff, not children, so given to one person or taken from one for the whole school only. Decided by Harsh on 5 Dec 2026: a relieving letter is issued by whoever the school gives that responsibility, most often someone in the office, HR or legal (audit F-062). The admin still makes the letter from School set-up and shares it with them (`docs/leaving.md`) |
| `pay.see` | See salaries: every employee's payslips, without recording them | no kind's by default, so a principal sees only the month's counts until the admin gives it (should-have b22, audit F-017; migration `20261223070000`); about staff, not children, so given to one person or taken from one for the whole school only, as salaries are. Whoever holds it, or `pay.manage`, reads every payslip and every save of the school and has Salaries in the side menu without its boxes, "Upload sheet", "Tick paid" or leave without pay; recording and salary questions stay with `pay.manage` ([pay](pay.md), "See salaries") |
| `pay.manage` | Look after salaries: see every employee's pay and record each month's | the Accounts kind's by default (the owner, 15 November 2026; migration `20261115220000`, which taught the database the tick and gave it to every school's Accounts kind at once, as production held no school); about staff, not children, so reach does not apply, and given to one person or taken from one for the whole school only (the admin's form asks no "Where" for it, and the database refuses some Classes or one Section). Also anyone in Finance today while it is switched on, unless the admin unticks it for that person (D5 of the departments, migration `20261122070000`), and the school's admin as the admin since #1051 (below). Without it, every employee reads only their own pay, and the principal a count with no amounts (`docs/pay.md`). Decided by Harsh on 5 Dec 2026 (audit F-017): whether the principal sees names and amounts is each school's own choice, asked during its onboarding week; today the admin gives it to her alone with this tick or a place in Finance |
| `circulars.receive` | Receive the board's circulars | the Principal kind's by default (so the principal, the vice principal and the in-charges), and the school's admin as the admin (migration `20261128120000`; the owner, 31 October 2026); only in a school whose board on Settings is CBSE (`school_board()`), and given to one person or taken from one for the whole school only, as salaries are. Each new CBSE circular reaches them in two plain lines ([board circulars](board-circulars.md)) |
| `fees.manage` | Keep fees | the school's fee plan and every child's fees, where the school has the fees module ([fees](fees.md)); given or taken for the whole school only; opens Fees in the side menu (the Fee plan page), and records payments with their receipts on a child's fees page |
| `transport.manage` | Keep transport | the school's buses and every child's place on one, where the school has the transport module ([transport](transport.md)); given or taken for the whole school only; opens Transport in the side menu, where the buses, their drivers and marshals are kept; anyone in the Transport department has it too, unless the admin unticks it for them |
| `library.manage` | Keep the library | the school's books, copies, loan rules and loans, where the school has the library module; the Library and laboratory kind's by default; given or taken for the whole school only, and never held by a kind that reaches only its own children (migration `20261223210000`). It opens Library in the side menu, where a book is given, renewed and taken back; anyone in the Library department today holds it too, unless the admin unticks it for that person (migration `20261226180000`; [library](library.md)) |

**Reach.** Each kind says whose records its ticks reach (`staff_kinds.reach`): every child
(`school`), or only the children in the person's care (`own`): the Section they are Class
teacher of, the children in the groups they teach, the Classes they are in charge of. The
Teacher kind is `own`; every other default is `school`. Reading attendance ignores reach,
and who takes a Section's register the database decides, not a tick (audit F-046, F-266):
its Class teacher, the admin, the teacher named for the day and, while it is still not
taken, the first teacher to teach that Section that day. Someone in charge of some Classes (the In-charge
responsibility) on a `school` kind reaches only those Classes: a Vice Principal in charge of
Classes I to V sees what the principal sees, for those Classes only. Decided by Harsh on 5
Dec 2026 (audit F-042): each kind reaches the children in its care, so a bus driver and the
bus in-charge see only the children on their own bus, and a school can widen a kind's reach
where its work needs it; anyone on staff can still find a child and see the name, surname,
admission number and basic details. Not built yet: Library and laboratory and Transport reach
every child.

**Responsibilities bring what they need.** The examination in-charge sees every published
mark; a head of department or subject coordinator sees the published marks of their
subject's groups; a Class teacher sees the published marks of their Section's children in
every subject; Section allotment, for its Classes, brings `pupils.place`, and, until the first
day carries out a list of next year for one of them, the published marks of the children
coming up to it, with each test and its date, and nothing else of theirs: no table's rule
opens, so neither the marking teacher's private note nor Rahat's lines about the marks nor
who published a test (`incoming_published_marks_i_see()`, migration `20261227170000`).

**A person's abilities.** The admin can give one person a code beyond their kind, or take one
away, for the whole school, some Classes or one Section, from a date (`staff_abilities`).
One given for one Section ends with that Section's year once the school starts the next
session, through the year's own last day, and is back when that year is reopened (#1741,
migration `20261226190000`): `my_abilities()` works it out each time and writes nothing, so
the admin's screens take the day from `withLastDays()`, which `rls.integration.test.ts`
compares with the database. One for the whole school or some Classes runs on, and so does one
taken away for a Section, which would otherwise open its children again. "Admit children"
(`pupils.admit`) given for a Section holds on too, until the admin ends it, because a leaving of
31 March is typed in April; past the year it brings only the children of that Section who are
still admitted (`children_i_admit()`, below).
Taken away wins over everything else; given comes next; then the kind's tick and reach; then
responsibilities.

The Kinds screen shows "Not in Rahat yet." beside a tick whose feature is not built, and
nothing beside the rest.

## 4. The default kinds

Shipped to every school. The admin changes any kind's ticks and reach, Rahat's defaults
included, renames, describes and retires them; a default kind changed from Rahat's says so
and offers "Restore default", which writes Rahat's ticks and reach back and keeps the
school's name and description. `setup.manage` and `staff.manage` stay the Admin's alone (the
owner, 3 October 2026, [#64](https://github.com/harshsahrawat-commits/rahat-app/issues/64)).

| Default kind | Typical designations | Ticks | Reach |
| --- | --- | --- | --- |
| Admin | School Administrator | set-up and staff only; see below | every child |
| Principal | Principal, Vice Principal, Headmistress, Headmaster, In-charge | details, family, take and see attendance, enter marks for the groups they teach (since migration `20261128000000`; the owner, 27 November 2026: a principal is a teacher with more responsibilities, and CBSE's Bye-Law 9.2.25 asks her to teach a period a day), see published marks, health, write remarks, send notices to parents; receive the board's circulars (since migration `20261128120000`); forms, Tasks and report cards when built | every child (an in-charge: their Classes) |
| Teacher | PGT, TGT, PRT, NTT, PET | details, family, take and see attendance, enter marks, health, write remarks, send notices to parents; forms when built. Pre-primary (NTT) teachers fill in a Holistic Progress Card in place of marks where a school switches it on during its onboarding week (the owner, 5 December 2026, audit F-162; not built yet) | the children they teach or look after |
| Counsellor | Counsellor & Wellness Teacher, Career Counsellor, Special Educator | details, family, see attendance, see published marks, health, write remarks | every child |
| Office | Administrative Officer, clerks, admissions, personnel | details, family, admit, see attendance, see published marks, send notices to parents; forms and Tasks when built; no health beyond the "In an emergency" box every member of staff sees (Harsh, 14 Dec 2026) | every child |
| Accounts | Accountant, fee clerk | look after salaries; fees when built | every child |
| Medical | nurse, doctor | health | every child |
| Library and laboratory | Librarian, laboratory staff | the library, where the school has the library module | every child |
| Transport | transport in-charge | transport (part 1 built, `docs/transport.md`; its pages follow) | every child |
| Driver | the school's bus drivers | nothing, and nothing can be given; a sign-in that opens their own bus of the day alone, held apart from every other sign-in (`staff.bus_user_id`; the owner, 22 December 2026, in place of audit F-043; migration `20261223130000`, `docs/transport.md`; the page follows) | the children on their own bus |
| Marshal | bus marshal, conductor, bus attendant | the same as Driver | the children on their own bus |
| Support, no access | housekeeping, security, estate | nothing; on record only; can never sign in | none |

Decided by Harsh on 5 Dec 2026 (audit F-257): Rahat's users are of two kinds, the school's
employees and the parents. The default kinds above (ten then, twelve with Driver and Marshal) stay for now, drawn from section 1's
research (the CBSE Bye-Laws, UDISE+ and the staff lists of two CBSE schools), and each
school's onboarding week settles the kinds it needs.

**The admin sees everything about the school** (the owner, 3 October 2026, reversing the 22
September decision that the admin never sees health). The database admits the admin to every
record's read rule (`schools_i_admin()`). Under the owner's rule of 21 November 2026 that the
admin may do anything in their school, the admin also holds, for every child, the codes the
access rule lists for the admin (`admin_holds()`;
[school-architecture.md](school-architecture.md#10-what-the-admin-controls)): admitting
children since #1025, and since #1051 a child's record (`pupils.details`, `pupils.family`,
`pupils.place`, `health.see` (`health.manage` until migration `20261222040000`, which the admin no longer holds: audit F-003) and `remarks.write`, with notes on record), the register
(`attendance.mark`, `attendance.see`) and published marks (`marks.see_published`; #1051 gave
`marks.enter` too, which migration `20261208110000` took back: audit F-028, F-073); and the rest of
the school's work (migration `20261125010000`): notices to the parents of the whole school, any
Class, Section, group or child (`notices.send`), report cards and certificates (`reports.issue`,
which the admin already issued by being the admin, and since migration `20261221230000` each kind of
document's own issue tick, the relieving letter's included), salaries (`pay.see` and `pay.manage`: every payslip, and
recording a month, `pay.see` since migration `20261223070000`), the board's circulars (`circulars.receive`, since migration `20261128120000`), and the codes of the work Rahat had not built then (`documents.capture`,
`tasks.review`, `fees.manage`, `transport.manage`, `library.manage`; fees, transport and the library are built since, [fees](fees.md), [transport](transport.md), [library](library.md)). So the admin holds every
code but "enter marks". The Admin kind's card says this in words and shows no ticks; it cannot be changed, and its
description says the admin can do any of the school's work.

Decided by Harsh on 5 Dec 2026 (audit F-041): the admin's rule is worked backwards, everything
first and then a list of exceptions that grows over time
([school-architecture.md](school-architecture.md#10-what-the-admin-controls)). So far the admin
does not open the case file (audit F-027), edit a child's personal details or record their
health, which are the parents' and the medical room's (audit F-001, F-003, F-025), read what
colleagues say to each other one to one, a person's own diary or her chats with Rahat (audit
F-026), open a Workspace document of a colleague on the staff that she has not shared or sent to be
issued (added by Harsh on 8 Dec 2026, audit F-041), read unpublished marks or
unshared remarks (audit F-028), or add or change a mark at all (audit F-073); the marks
exceptions are built (migration `20261208110000`), and so are personal details and health
(migrations `20261221200000` and `20261222040000`): the admin reads `pupils.details`,
`pupils.family` and `health.see` for every child and changes none of them.

Every member of staff finds any child: name, admission number, Class and Section. That needs
no tick (there is no "see names" code any more).

## 5. How a school adds a kind

In School set-up, Staff, Kinds: "Add kind". The admin gives it a name and a description in
plain words, for example "looks after the buses and needs to know which children ride which
route and their parents' numbers". Rahat proposes a set of catalogue entries with a one-line
reason for each. This is a bounded model call, as the [AI execution rules](ai-execution-rules.md#choose-the-execution-method)
define one: the description and the catalogue go in, codes come out, and the answer is
checked against the catalogue before anyone sees it. The proposal is a draft. The admin ticks
or unticks entries, chooses whose records it reaches (every child unless the admin says
otherwise), and approves; the kind becomes active and its ticks take effect at once. Rahat
keeps the proposal and the decision, so a later reader can see what was suggested, what was
changed, and by whom.

Three limits hold whatever the description says: a kind never receives `setup.manage` or
`staff.manage`; a kind never reaches past what the database allows; and changing a kind later
makes a new version, which the people on it follow.

## 6. Enforcement

The database enforces the ticks (migration `20261003180000_access_rule_in_force.sql`):

- **Attendance:** read by the admin and by whoever holds `attendance.see` or `attendance.mark`
  for the Section; written by whoever holds `attendance.mark` for it, for the last seven days.
- **Tests and marks:** a test and its marks belong to the teachers of its group who hold
  `marks.enter` there; they add, change, publish, unpublish and share it. Published, a test is
  frozen (`test_published`) and its marks cannot change for anyone (`mark_published`): to
  correct one, the teacher unpublishes, corrects and publishes again. Once published, the test
  is seen by the admin, the examination in-charge, the head of department or subject
  coordinator of its subject, and those who reach its Sections' children with
  `marks.see_published` (a Class teacher for their own Section). When the admin has taken one of
  the two abilities away for a Section or a Class, only its children's marks close, and the rest
  of a group drawn from several Sections stays open: with `marks.enter` taken away for 3-B a
  teacher of a group of 3-A and 3-B enters and reads the marks of 3-A alone, and with
  `marks.see_published` taken away the examination in-charge, a head of department or a
  coordinator reads none of 3-B's published ones (migration `20261225130000`, #1672, settled 22
  December 2026). A child who has left the school counts in the last Section they sat in. "No
  mark yet" and the number Publish asks about leave such a child out, so neither says whether
  they have a mark; another teacher of the group enters it, or the test goes out with a gap.
  Whoever holds Section allotment for a Class reads the published marks of the children
  coming up to its list of next year, with each test's name and date, through
  `incoming_published_marks_i_see()` only, never the test's or the mark's row. Sharing with
  parents needs
  publishing first (`share_needs_publish`), and unpublishing withdraws the share; a parent sees
  shared marks through `parent_child_results(child)`, with the class average and when a
  correction reached them (migration `20261030120000`, which also keeps every Publish,
  Unpublish, Share and Un-share in `assessment_releases`). Since migration `20261223045000` a
  Publish goes ahead with gaps after a warning, and a test never published can be deleted
  (Harsh, 22 December 2026, audit F-268).
- **Health:** seen by the admin and whoever holds `health.see` or `health.manage` for the child
  (migration `20261222040000`); recorded only by the medical room's staff among the holders of `health.manage` (`schools_i_record_health()`, migration `20261221200000`), never
  the admin; never deleted. The parents record the standing facts too (the owner, 5 December
  2026, audit F-002, F-003; section 3), through `family_change_health()` since migration
  `20261222130000`, and the readers but the admin add dated notes (`add_health_note()`): the
  family on its own page, the medical room and the note writers in "Health" on the child's
  page.
- **Staff whose last day has passed** get nothing from any of these rules. For two days after
  it (a number each school sets) they still keep their own payslips, files, relieving letter
  and messages to the office ([leaving.md](leaving.md); the owner, 5 December 2026, audit
  F-063).

The screens ask the database the same questions: `my_codes(school)` (what the person holds
anywhere), `codes_for_child(school, child)` and `codes_for_section(school, Section)` (what
reaches one child or one Section). A child's date of birth and parents' names are read
through `child_record(child)`, which gives each only to whoever the rule reaches (and to the
child's confirmed parent), and the parents' and guardians' contacts through
`child_family_contacts(child)` (migration `20261003200000_read_a_child_by_the_rule.sql`).
Since migration `20261222110000` `child_record` also gives the child's Aadhaar and the
family's address with his date of birth (both personal details), `child_family_contacts` each parent's PAN
and blood group and answers the child's confirmed parent too, and `child_detail_changes(child)`
lists what the family changed, each line by the same rule as its detail. Since migration
`20261225070000` `child_record` also gives the child's gender and category (General, SC, ST,
OBC or EWS), only to the family, the admin and whoever holds `pupils.admit` for him. A
child's page shows personal details, family and health by those answers; the attendance
register opens for whoever takes that Section's attendance.

**A child's record, the family, places and admissions** (the tidy-up, migration
`20261003230000_access_rule_tidy_up.sql`, #64):

- **A child's row:** every member of staff reads every child's name, admission number and the
  rest of the row, but not the date of birth, the Aadhaar number, the parents' names, the
  gender or the category: those come only
  through `child_record`, by the rule above (the `class_roster` view no longer carries them
  either). Admitting a child, correcting a child's details and recording a child leaving need
  `pupils.admit`. Making the record, the admission and the first place needs it anywhere in
  the school; recording a leaving, taking an admission back, the APAAR ID and PEN, the
  transfer package and the UDISE+ mark need it for that child (`children_i_admit()`, migration
  `20261223115000`, #1814): given or taken away for some Classes, it counts by the Section the
  child sits in today, else the last one of their newest stay at the school, else the one they
  are to join, else the Class they were admitted to. A kind that reaches only its own
  children counts the Class teacher of that Section and whoever teaches a group the child was
  in on their last day there or, while still admitted, is in now; before a first Section, whoever is Class teacher
  of or teaches a Section of the Class admitted to. These, and the permission given for one
  Section, last until that Section's session ends, except that a child who sat in the Section
  and is still admitted can have their leaving recorded after that day too. A child's personal details are to be corrected by the parents alone, and
  blood group and health conditions also by the medical room's teacher, nurse or doctor (the
  owner, 5 December 2026, audit F-001, F-003, F-025). The database refuses everyone else
  since migration `20261221200000`; the parents' own screen is not built yet.
- **Places:** a child's first place in a Section needs `pupils.admit` (the office places the
  child it admits); every other place, and every move, needs `pupils.place` for that Section
  (Section allotment for its Classes, or an ability). **Subject choices:** `pupils.admit` and
  the child's Class teacher. The admin writes all of these too, holding `pupils.admit` and
  `pupils.place` for the whole school (#1025, #1051), and ticks the children of a teaching
  group the admin made (`set_group_children()`; the owner, 7 November 2026).
- **Admission records** are read by the admin, by whoever holds `pupils.admit` or
  `pupils.place`, and by whoever the details rule reaches for the child; **subject
  memberships** by the admin, `pupils.admit`, the group's teachers and the details rule.
- **The family's records** (guardians and their links to children) are read by the admin, by
  whoever holds `pupils.admit` (who records them), and by whoever the family rule reaches for
  one of the guardian's children; they are written with `pupils.admit`. A parent's own reads
  are unchanged.
- **One Class teacher per Section at a time** (`class_teacher_taken`), by default: a school
  that runs two equal Class teachers asks the Rahat team, which builds it for that school (the
  owner, 5 December 2026, audit F-127). A post title tied to a kind is held only by someone on
  that kind (`designation_kind_mismatch`).
- The retired codes are no longer accepted.

The record checks on places, admissions and subject choices run for every write the table
rules allow (and those on places and subject choices for Rahat's own follow-up writes too); a
write the rules refuse is left to them, so the person is told it is not theirs to make rather
than something about the record.

**Still on the older account words** (no screen uses it today): consents (the principal,
the office or the counsellor; #239). Only the admin changes another member of staff's name,
email or phone (Harsh, 5 Dec 2026, audit F-031): `staff_update_admin` (migration
`20261208140000`) replaced `staff_update_privileged`, which let the principal and the office.
Giving a parent a sign-in and
linking it to a child moved to `pupils.admit` with admissions step 9
(`20261005240000_parent_sign_ins.sql`). The hidden primary/secondary split is gone: retired on
4 October 2026 (`20261004120000_retire_the_hidden_split.sql`).

## 7. In the code (step 4a, migration `20260929120000_staff_kinds_and_designations.sql`; the access rule, `20261003180000_access_rule_in_force.sql`)

`staff_kinds` (school, name, description, codes, built-in key, status draft, active or
retired, version, created by, approved by) and `staff_kind_proposals` (the model's proposal
and the admin's decision). `staff.kind_id` points at the kind; `staff.role` stays through the
transition, derived from the kind's base role, so `has_role()`, `is_admin()` and every
existing policy keep working until #64. The five original kinds keep their role words; every
other kind, Rahat's other defaults included, derives `custom`. The Admin kind is the one the
database treats specially: only it carries the admin role and the two admin-only codes. The
catalogue lives in `lib/permissions/catalogue.ts`; `can(actor, code)` in
`lib/permissions/check.ts` answers from the codes `staffForPage`/`staffForAction`
(`lib/school/staff-actor.ts`) read through `my_codes`, and `codesForChild`/`codesForSection`
there answer for one child or one Section. The Kinds screen is
`app/[school]/admin/staff/KindsManager.tsx`, with its words in `copy.ts` beside it; its
actions, `updateKind` and `resetKindToDefault`, are in `app/actions/setup-kinds.ts`.
A kind also carries `notice_days`, the days' notice someone on it gives before their last
day (0 to 180, empty for the school's `staff_notice_days`; Harsh, 5 December 2026, audit
F-153, migration `20261223180000`): the admin sets it in the kind's Edit form, it is no tick,
so it makes no new version, and `docs/leaving.md`, "The notice period", says what reads it.

**The access rule (#64).** `staff_kinds.reach`; `seed_default_staff_kinds` with the new ticks
(a test keeps it equal to `DEFAULT_KINDS`, and the one-time rewrite of every school's existing
kinds too). Answering for the signed-in person only, each a member of staff until their
left-on date: `my_staffing()`, `my_abilities(code)` and `my_responsibilities()` (called only by
the others); `sections_in_scope(code)` and `children_in_scope(code)`, the sets the table rules
ask for; `has_ability(school, code)`; `my_codes`, `codes_for_child`, `codes_for_section`;
`groups_i_teach()`, `groups_i_mark()`, `tests_i_mark()`, `groups_i_see_published()`,
`published_tests_i_see_whole()`, `tests_published()`, `schools_i_admin()`; for Next year's
Sections page alone, `incoming_children_i_see_published()` and
`incoming_published_marks_i_see()`, which no table rule asks. `assessments`
gained `published_at`/`published_by` and `shared_with_parents_at`/`shared_by`, stamped from
the signed-in person by `assessments_guard`; `marks_published_guard` keeps a published test's
marks. The attendance, test and mark guards now run for anyone who holds the ability, not only
the five original kinds. The older role checks (`is_admin`, `has_role`, `is_school_staff`,
and until the tidy-up dropped them `has_original_kind`, `sees_every_child`, `is_teacher_in`
and `in_division`) give a person who has left nothing. Since 26 October 2026 (#307) the
school's own row, its staff list, its lists and the ledger ask `is_school_staff` too, so a
leaver reads only their own staff row; `is_member` itself is unchanged, and no rule asks it
alone any more. The page that tells them their time there has ended finds the school through
`my_schools()`. The tenant-isolation suite proves the rule ("the access rule in force (#64)").

**The joining day opens the children (#1580, migration
`20261225020000_staff_read_children_from_their_joining_day.sql`).** A member of staff the admin
adds with a joining day still ahead (`staff.joined_on`) reads no child, in any table, until that
day (Harsh, 22 December 2026, answer (a): every kind of staff). Before it they still sign in and
see their own details, letters and payslips (`my_staff_ids()` asks only who they are and their
last day), the school, its staff list, the school calendar and the timetable (`is_school_staff()`
is unchanged and still opens the school's frame). `my_staffing()` counts a person from their
joining day, so every kind, tick, responsibility and teaching that reads through it waits too,
as do `has_role()`, `schools_i_principal()` and `fees_class_teacher_today()`. The rules that
let any member of staff read every child (`students`, `enrollments`, the patterns Rahat notices
and their tellings, the emergency box `child_emergency_card()`, a note's lines through
`child_note_line_note()`, the children in a house, club or team and their captains
(`student_group_members`, `student_group_posts`, `student_group_children()`), and a move to
another Section planned for a later day (`section_move_plans`)) ask `staff_has_joined(school)`
in place of `is_school_staff`, and a working document made for a child (`student_id` set) opens
to them only from that day (`document_access()`), as does a working file that passed to them from
a colleague who left, whoever it is about (migration
`20261227160000_a_leavers_files_open_from_the_new_teachers_joining_day.sql`, #2011): it is theirs
before that day, and shut. One they made and nobody else has saved a version of since, their own
copy of a document a notice carried, or one a colleague shared with them that names no child,
opens as before; so a colleague who returns opens what they once made, but not with what someone
else added, until their new joining day, however it came back to them. And a leaver's file already
with a colleague moves on to its part's next holder only once that holder has joined, the admin
account included (`documents_follow_parts_on()`). How many children each house, club or team holds (`student_group_sizes()`,
`houses_by_section()`) stays open, since a count names no child. The admin account is the one
exception: it reads every child from the day it is added, because it sets the school up before
anyone's first day; only a child's fees, bus place and library loans still wait for its joining
day, because the keepers' checks (`schools_i_keep_fees()`, `schools_i_keep_transport()`,
`schools_i_keep_library()`) count everyone from it (#1925). The suite proves it ("a member of
staff added before their joining day (#1580)"), and one of its tests fails when a read rule on a
table that holds a child asks nothing but `is_school_staff(school_id)`. A rule that adds other
conditions to it, or a function, is not caught by that test, so a new one that names a child
asks `staff_has_joined()` itself. The steps where Rahat picks the next person to hand work on to
(the next holder of a signing place or a notice, the Class teacher told of a pattern, the teacher
named on an attendance register) count a person from their joining day too (`20261226010000`, #1616).
So do the steps where work waits on one person, so that nothing waits on someone who can open
nothing yet: a person is chosen to sign, and signs, only from their joining day
(`signing_staff_today()`), and a signing of a child's document already waiting on them opens to
them, or shows in their Waiting list, only from then (`signing_reaches_me()`,
`signings_waiting_for_me()`, `signings_passed_for_me()`); a Leave approver, or the principal when nobody holds
it, decides a colleague's leave only from their joining day (`leave_approvers()`,
`leave_approvers_without()`); and a Substitution in Charge arranges a Class's substitutions only
from theirs, the principal arranging them until then (`sections_i_arrange()`,
`sections_i_am_reminded_of()`), and the admin is reminded of a Class's substitutions that nobody
who has joined arranges. The admin account counts from the day it is set up here too. Who is told
of a leaver's lessons (`cover_arrangers_on()`) counts them the same way (`20261226060000`, #1760).
A question sent to one person is read and answered by them only from their joining day
(`requests_i_see()`, `request_side_of_me()`); an open one stays with, or moves to, someone who
has joined, else the office (`requests_upkeep()`); and the email about a new child goes only to a
Class teacher who has joined (`lib/admissions/tell-class-teacher.ts`). A signing's sender whose joining day the school moves
ahead counts until then like one who has left, in the relieving-letter checks
(`staff_letter_being_written()`): their letter being signed stops no other letter about that
person, and completing it is refused if another was issued first. A signing already waiting on
someone whose joining day the school then moves ahead waits for that day, with nobody told: both
cases are issue #1980.

**The tidy-up (`20261003230000_access_rule_tidy_up.sql`).** Column grants on `students` (all
but `date_of_birth`, `father_name` and `mother_name`) and `class_roster` without them; table
rules on `students`, `enrollments`, `student_admissions`, `subject_enrollments`, `guardians`
and `student_guardians` from `schools_i_hold(code)`, `sections_in_scope('pupils.place')`,
`children_in_scope(code)`, `children_i_class_teach()`, `child_never_placed(child)` and
`guardians_in_scope()`; the three record guards re-poured to stand aside exactly when those
rules refuse a person's write (the ones on places and subject choices still check writes made
from another trigger, whoever set them off); `responsibility_assignments_guard` with one Class teacher per Section;
`staff_designation_guard` also on a change of kind; the global `co_class_teacher` row removed
from `vocab` and any open one ended (#198), and `sections_in_scope`, `children_in_scope` and
`has_ability` re-poured so that a school's own responsibility with that code reaches nothing
a Class teacher reaches; `permission_code_is_known` without the retired
codes; and the parked paperwork tables' rules dropped with `has_original_kind`,
`sees_every_child`, `is_teacher_in`, `in_division` and `may_change_child`. The screens put
`class_teacher_taken` and `designation_kind_mismatch` into words
(`lib/school/setup-errors.ts`). The tenant-isolation suite proves it ("the tidy-up: placing and
moving children, subject choices, admissions and post titles follow the rule", and "a school's
own responsibility coded co_class_teacher reaches nothing a Class teacher reaches").

**A link the parent denied (`20261120210000_staff_do_not_read_denied_links.sql`, #310).** The
table rule on `student_guardians` now agrees with `guardians_in_scope()`: staff the family
rule reaches (`pupils.family`) read a child's links to their parents except one the parent
has denied ("This isn't my child", `denied_at` set). The admin and whoever holds
`pupils.admit` still read every link of their school, denied or not (the owner, 20 November
2026), because the office's "This isn't my child" item and "Parent's sign-in" on the child's
record are built on that read; once the office puts the sign-in right the denial is cleared
and the link is read as before. The tenant-isolation suite proves it ("a link the parent
denied (#310)").

Two more facts the migration settled: the role word `custom` is admitted by
`is_school_staff()` (so every member of staff reads the school's set-up) and by the
school-wide read of `students`, which returned the whole row (date of birth, admission
number, parents' names), not only the name and Section every member of staff is to see
(#187, #64; since the tidy-up the date of birth and parents' names are left out). The migration meant nothing else to open to it, but the older any-member rules
also admitted `custom`: read and write on the old classes, tests, documents and document
links; adding to the ledger and to the documents bucket (and reading the bucket's scans);
and reading the school, the staff list with email addresses, vocab and class assignments
(#187). Step 5a (migration `20261001120000_records_on_sections.sql`) closed the records
half: tests, uploaded forms, their links, the scans in the documents bucket and every new
record table admitted only the five original kinds (`has_original_kind()`), and
`in_division()` counted only those kinds, so a teaching assignment gave a school's own kind
no attendance, marks or tests. (The access rule replaced both in #64, and the tidy-up
dropped them; section 6 says what reaches whom now.) Since 5a a school's own kind reads every
child's name and details (since the tidy-up, not the date of birth or parents' names unless
the rule reaches the child) and which Section each child is in (`enrollments`). Still open to it, as to every member of staff: adding to the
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
person read it, and the access rule reads it since #64. `my_staff_id(s)` is the caller's
staff row while they have not left; `school_exists(slug)` lets a refusal say "a school you
don't work at" (#228); `staff.phone` and the policy `staff_update_self` let a person change
their own name, phone and, to their sign-in address, email (`staff_email_not_sign_in`).

## 8. Presets and adding a person: decided 3 October 2026

The owner planned the staff set-up on 3 October 2026
([#225](https://github.com/harshsahrawat-commits/rahat-app/issues/225)). The owner wants the
admin's screens finished first, starting with this one, and then each kind's home screen,
which varies by post title. On 26 October 2026 the owner settled the home differently: one
home page for every member of staff, which Rahat fills from what the person holds (their
responsibilities, what they teach and their abilities), the same in every school, and not
from the post title ([build plan](build-plan.md), step 1). The owner put it the same way on 5
December 2026 (audit F-160): one layout for every member of staff, with sections added by
what each person does; the principal's adds the staff who work under her and any child or
Class with how they are doing, in their studies and beyond. Her extra section is "Your school
at a glance", which the admin's home page has too, with the same tiles (Harsh, 13 December
2026): first "Find child", a search box that opens any child's page, then numbers only. The
staff under her and a Class's picture stay where her side menu already leads, People and
Classes, so no tile repeats a menu row (Harsh's choice (a), 22 December 2026). Not built yet:
how a child is doing beyond their studies (clubs, houses and teams are being built).

**Built.** Migration `20261003120000_staff_presets_and_abilities.sql` seeds the presets
below into every school, new and existing, and lays down the Classes an in-charge covers,
abilities given to or taken from one person (`staff_abilities`) and a person's own phone.
The Staff screen shows the post titles under their kinds, each teacher title with the
Classes it usually teaches, and stops a preset responsibility instead of removing it. The
Staff page opens with six tiles, numbers only, each opening its own short page (Harsh, 13
December 2026, answer a; `app/[school]/admin/staff/page.tsx`, the counts in `tiles.ts`):
**Add person** (`add/`, `AddPersonForm.tsx`, in the order below), **Your staff** (`people/`),
**Kinds of account** (`kinds/`), **Post titles** (`titles/`), **Class teachers**
(`class-teachers/`) and **Other responsibilities** (`responsibilities/`); every page reads
through `setup-read.ts`. Every person has **their own page**
(`app/[school]/admin/staff/[staffId]/`): details, teaching, Class teacher, responsibilities
and abilities. What they do is recorded through the same actions as Who teaches what and the
Class teachers list (`app/actions/setup-staff-roles.ts`), and both pages read it from the
same rows (`work-read.ts`), so a change on one shows on the other. A post title of another
kind is refused (`titleOfAnotherKind`, and by the database since the tidy-up:
`designation_kind_mismatch`). A Section has one Class teacher at a time: School set-up offers
no co-class teacher, refuses a second Class teacher, and hands a Section over with Replace
(the old one ends the day before); the database holds the same rule since the access rule's
tidy-up (`class_teacher_taken`, #198). One is the default (audit F-127, above). Abilities and in-charge Classes are in force since
the access rebuild (#64, section 6).

**Presets.** Every school starts with the twelve kinds of section 4 and, for each, these post
titles and responsibilities, drawn from section 1's research and approved as drafted. The
school can rename, add or stop using any of them.

| Kind | Post titles | Responsibilities offered |
| --- | --- | --- |
| Admin | School Administrator | none: the admin sets the school up |
| Principal | Principal, Vice Principal, Headmistress, Headmaster, In-charge | In charge of a part of the school (the whole school, or Classes from one to another); Examination in-charge; Admissions in-charge; Discipline in-charge; Substitution in Charge (arranges cover for absent teachers, the whole school or some Classes; the owner, 15 November 2026; `docs/timetable.md`); Leave approver (approves the leave of the staff who work in some Classes, or of the whole school; the owner, 17 November 2026; `docs/leave.md`); Timetable in Charge (enters the week of some Classes, or of the whole school; the owner, 8 December 2026; `docs/timetable.md`) |
| Teacher | PGT, TGT, PRT, NTT (pre-primary), PET (physical education) | Teaches a subject to Sections; Class teacher of a Section; Head of department; Subject coordinator; House master or mistress; Club or activity in-charge; Examination duty; Section allotment (moving children into the new year's Sections, the whole school or some Classes; the owner, 3 October 2026) |
| Counsellor | Counsellor & Wellness Teacher, Career Counsellor, Special Educator | none yet |
| Office | Administrative Officer, Office Superintendent, Head Clerk, Upper Division Clerk, Lower Division Clerk, Admissions Clerk, Receptionist | none yet |
| Accounts | Accounts Officer, Accountant, Cashier | none until fees are built |
| Medical | Medical Officer, Nurse, Compounder | none |
| Library and laboratory | Librarian, Library Assistant, Laboratory Assistant, Laboratory Technical Assistant, Lab Attendant | keep the library |
| Transport | Transport In-charge | none |
| Driver | Driver | none |
| Marshal | Conductor, Bus Attendant, Marshal | none |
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
  Today the admin sets them on the Staff page, as the responsibility "In charge of a part of
  the school". Decided by Harsh on 5 Dec 2026 (audit F-036): which Classes they are in charge
  of is asked of the school during its onboarding week, and the Rahat team sets them when the
  school joins.
- **Every other kind:** the post title, and responsibilities once their features exist.

Every assignment keeps its dates and starts from a date the admin picks, today by default.

**Both views stay.** Assigning from the person does not replace the school-wide views:
Class teachers (every Section with its Class teacher) and Who teaches what (each Class's
subjects and who teaches them) still show every assignment at once, so gaps such as a
Section with no Class teacher are easy to spot. A change made in one shows in the other.

