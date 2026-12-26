---
purpose: Rahat's own format for loading a school's records in one go, the files and fields of a package, and how the loader reads and checks them
read_when: Writing or changing a package, the NextGen converter, school:create or school:import
kind: living
verified: 2026-12-26 at 9f28bdc1
---

# The school import format

A package is a folder of plain text files that describes one school: its sessions, Classes and
Sections, its staff and who teaches what, its children and their families, and what happened
over the years (registers, tests and marks, remarks, notices, the calendar). Rahat's loader reads
a package and writes it into one school in a database on the same machine, through the same
checks the screens use.

The format is Rahat's own, not NextGen's. NextGen's records reach it through a converter
(`scripts/nextgen/to_rahat.py`), and a real school's spreadsheets can reach it the same way later
(`docs/school-onboarding-plan.md`, phase 7). The small test school in
`scripts/school-import/mini-school/` is a complete example, loaded by the tests.

The loader is a Rahat-team tool. Nobody at a school sees it, and it refuses any database that is
not on the machine it runs on.

## The package

A package is one folder holding `package.json` and one file per kind of record. Every kind but
`sessions` and `classes` may be left out.

`package.json` names the format, the school and how many records each file holds:

```json
{
  "format": "rahat-school-import/1",
  "source": "mini-school",
  "school": { "name": "Mini School", "slug": "mini-school", "board": "CBSE" },
  "files": { "sessions": 1, "classes": 2, "sections": 3 }
}
```

- `format` is `rahat-school-import/1`. A package in any other format is refused.
- `source` names where the records came from, in lowercase letters, digits and hyphens (`nextgen-v2`,
  `mini-school`). The loader keeps it beside every record it writes, so two packages can load into
  one school without their ids meeting.
- `school` is what `school:create` makes: the name, the address in Rahat (`slug`, the first part of
  every link: `/nextgen`), and optionally `board`, `udise_code` and `admin_name`, the name of the
  admin's account (`School Administrator` by its post).
- `files` gives the number of records in each file. The loader counts as it reads and refuses a
  file whose count differs, so a file cut short on the way is caught.

Every other file is JSON Lines: one record per line, named `<kind>.jsonl`. Every record carries
an `id`, the package's own name for it (any text up to 200 characters, unique within its kind), and
names other records by their ids. Rahat never shows these ids; it keeps them only to know what it
has already loaded. Attendance and marks are the exception: there are millions of them, so they
carry no id and are known by their child and day, or their test and child.

Dates are written `2026-07-15`. Moments, when something was done, are written with their offset,
`2026-07-15T15:00:00+05:30`. A field that is not known is left out or written `null`.

## The kinds of record

In the order the loader writes them. "Ref" means the id of a record of the named kind.

### sessions

| Field | What it holds |
| --- | --- |
| `id` | The session's id |
| `name` | As the school writes it, `2026-27` |
| `starts_on`, `ends_on` | The first and last day |
| `current` | `true` on the session that holds today; on at most one. Without it, the session holding the loading day is current, and each later run moves it with the loading day |
| `terms` | A list of `{ "name": "Term I", "starts_on": ..., "ends_on": ... }`, inside the session and not overlapping |

### classes

| Field | What it holds |
| --- | --- |
| `id`, `name` | `Class VIII`, `Balvatika I` |
| `short_name` | What starts every Section label: `8` for Class VIII, giving `8-B` |
| `level` | The hidden level: 1 to 12 for Classes I to XII, zero and below for the Classes before Class I, `null` if none fits (`docs/school-architecture.md`, part 5) |
| `order` | The Class's place in the school's list |

### sections

`id`, `session` (ref), `class` (ref), `name` (`B`, or `null` for a Class with one unnamed Section),
`capacity`.

### subjects

`id`, `name`, `short_name`.

### class_subjects

Which subjects a Class studies in a session: `id`, `session`, `class`, `subject` (refs),
`taught_to` (`whole_section`, or `by_choice` with a `choice_block` naming the choice, such as
`Second language`). Rahat makes the "Mathematics for 8-B" teaching groups of every
`whole_section` subject by itself, as School set-up does.

### staff

| Field | What it holds |
| --- | --- |
| `id`, `full_name` | |
| `kind` | The kind of account, by its built-in key: `principal`, `teacher`, `counselor`, `office`, `accounts`, `medical`, `library_lab`, `transport`, `driver`, `marshal` or `support` (`docs/staff-kinds.md`). The admin is not here: `school:create` makes the admin |
| `designation` | The post title (`PGT`, `Early Years Teacher`). One the school does not have yet is added under the person's kind. A `support` person whose title is a driver's or a marshal's (`Driver`, `Conductor`, `Bus Attendant`, `Marshal`) comes in as that user type, so a package from before 22 December 2026 still loads |
| `joined_on`, `left_on` | |
| `email`, `phone` | Optional. A phone is 10 to 15 digits |

Nobody in a package can sign in. Sign-ins are made afterwards, for the few people a test needs,
by `school:signin`.

### responsibilities

`id`, `staff` (ref), `code` (a responsibility Rahat or the school knows: `class_teacher`,
`in_charge`, `head_of_department`, `examination_in_charge` and the others School set-up lists),
`section` (ref; a Class teacher's), `classes` (refs; an in-charge's), `subject` (ref; a head of
department's), `from`, `to`, `note`. A Section has one Class teacher on any day.

### department_members

Who works in which of the school's departments: `id`, `department` (one of Rahat's own:
`finance`, `hr`, `office`, `medical`, `sports`, `exam_cell`, `transport`, `library`, `it`),
`staff` (ref), `from`, `to`, and `head: true` for the department's head. Written as School set-up's
Departments page adds a member, with its checks (one membership a person and department at a time,
one head, nobody after their last day). A membership that begins after the loading day waits, one
that ends after it loads as current and a later loading day ends it. A department is switched on
when a load puts its first member in, and switched off, its work going to the Office, once the
load has left nobody in it, as an admin must before its last member goes; one an admin switched off
in Rahat stays off. A package names its office staff's places in the Office too, since Rahat puts nobody there by
itself (`20261222050000`, audit F-167); where a clerk is already in it (Rahat put clerks there by
itself before that), that place is the one the package names.

### groups

The teaching groups a subject is taught in.

| Field | What it holds |
| --- | --- |
| `id`, `session`, `subject` | |
| `kind` | `whole_section`: the group Rahat made from `class_subjects` for one Section, found by its Section and subject. `custom`: any other group, such as a second language, an elective, a practical batch |
| `sections` | The Sections it draws from: one for `whole_section`; one or more of one Class for `custom` |
| `name` | A `custom` group's name as School set-up writes it, `Physics practical, batch 2`; the screens add its Sections after it |
| `closed_on` | When the group stopped meeting, if it did. The group closes once everyone who joins it is in; its closing then ends every child's membership on that day, a leaver whose last day the package gives later included, and takes out one that begins after it (#1021); it ends its teachers on that day and takes off one who begins after it (#1065). A subject choice or a teaching record of the group that begins after `closed_on` is named and left out |

### teaching

Who teaches each group: `id`, `staff`, `group` (refs), `from`, `to`, `note`.

### periods

The bell for a session (School set-up › Timetable): `id`, `session` (ref), `name` (`Period 1`, up
to 30 characters), `starts_at` and `ends_at` (India's time, `07:45`). No two periods of a session
overlap.

### rooms

`id`, `name` (`Room 121`, `Physics lab`; up to 40 characters).

### lessons

One period of a Section's week: `id`, `session`, `period`, `group`, `staff` (refs), `room` (ref,
or `null`), `weekday` (1 Monday to 6 Saturday; a Saturday lesson is held only on the Saturdays the
calendar opens), `from` and `to` (the first and last day it is taught, inside the session). A
double lesson is two lessons. The week is part of the school's shape and loads in full. Rahat's
rules for the grid apply: a teacher, a room or a whole Section is in one lesson a period.

### children

| Field | What it holds |
| --- | --- |
| `id`, `full_name`, `admission_no` | |
| `date_of_birth`, `father_name`, `mother_name` | Optional |
| `admitted_on`, `class_on_admission` | The admission: its date and the Class (ref) the child joined |
| `admitted_on_filled_in`, `class_on_admission_filled_in` | Optional, `true` when the import filled that in itself: a day the Rahat team named for a row that gave none, or the Class the child is in now where the list named none it can trust. A certificate leaves a filled-in Class empty and asks the office to check a filled-in day, and the office corrects both from the admission register on the child's page (#1895) |
| `left_on`, `leaving_reason` | When the child left the school and why, if they did |

### places

A child's place in a Section (Rahat's enrolment): `id`, `child`, `section` (refs), `from`, `to`,
`ended_as` (`promoted`, `repeated`, `completed`, `withdrawn` or `section_changed`; needed with
`to`), `roll_no`. Places of one child do not overlap. A child's whole-Section subjects follow
their place, as on the screens.

### subject_choices

A child's subject beyond their Section's own: a second language, an elective, a practical batch,
or an exemption. `id`, `child`, `session`, `subject`, `group` (refs; no group with `exempt`),
`from`, `to`, `exempt` (`true` when the child does not take the subject). An exemption is
replayed while the child's places are still open, also in a session that has ended: the child
leaves that subject's whole-Section group the day before it starts and is back in the group of
the Section they are in the day after it ends, also when they changed Section in between. A
choice of a group held by a child who has left ends on its own `to`, and on the child's
`left_on` when it has none or a later one: a child holds no group after their last day (#981).
A later loading day leaves a child the office has admitted again since as they are, in the
groups they were ticked into since.

### guardians

`id`, `full_name`, `phone`, `email`.

### guardian_links

`id`, `child`, `guardian` (refs), `relation` (`mother`, `father`, `grandmother`, ...),
`primary_contact` (`true` for the one the school calls first), `confirmed` (`true` when the school
knows this is the child's family; the link is marked confirmed by the parent once the parent can
sign in).

### calendar_weeks

The school's ordinary week for a session: `id`, `session`, `class` (ref, or `null` for the whole
school), `saturdays` (`all`, `none`, `second_fourth_off` or `first_third_off`).

### calendar_days

The days that differ from the ordinary week (`docs/build-plan.md`, the school calendar).

| Field | What it holds |
| --- | --- |
| `id`, `session` | |
| `kind` | `closed` (a holiday or break), `open` (a working Saturday), `exam`, `ptm` or `event` |
| `name` | `Diwali break`, `Half-yearly examination` |
| `starts_on`, `ends_on` | |
| `classes` | The Classes it is for (refs); empty for the whole school |
| `marks_due_on` | For an exam: when its marks are due |
| `replaces` | The id of an earlier day this one moves or changes |
| `recorded_at` | When the school wrote it down |
| `removed_at` | When it was taken off the calendar, if it was |

### attendance

The register, one line per child per school day: `child` (ref), `day`, `status` (`present`,
`absent`, `approved_leave` or `medical_leave`), `note`, `marked_by` (staff ref), `marked_at`. The
Section is the child's place that day. Days a child was not expected (a holiday, study leave)
have no line. Decided by Harsh on 5 Dec 2026 (audit F-047): each school is asked in its
onboarding week which attendance marks it uses and what it calls them, before its old records
are loaded, since some schools have no mark such as "exempt". Not built yet: Rahat keeps these
four marks.

### tests

| Field | What it holds |
| --- | --- |
| `id`, `group` (ref) | |
| `term` | The term's name in the group's session, `Term II` |
| `name` | `Periodic test 1`, up to 80 characters |
| `part` | The part of assessment: `theory`, `practical`, `oral`, `project` or `internal_assessment` |
| `max_marks`, `held_on`, `marks_due_on` | |
| `published_at`, `published_by` | When the teacher published it, and who (staff ref) |
| `shared_at`, `shared_by` | When it was shared with parents, and who; only once published |

### marks

`test`, `child` (refs), `marks` (a number up to the test's maximum, or `null`), `absent` (`true`
when the child missed it), `note`, `given_at`. A child has a mark only in a test of a group they
were in on its day. Without `given_at`, a mark counts as given when its test was published, or on
the evening of the test day if it never was, and waits with a test published after the loading day.

### mark_corrections

A mark changed after its test was shared, as the teacher does it: unpublish, correct, publish and
share again. `test`, `child` (refs), `marks`, `absent`, `at`. Parents see "Corrected on".

### remarks

`id`, `child`, `writer` (staff ref), `subject` (ref, or `null` for a remark about the child as a
whole), `body` (up to 2000 characters), `written_at`, `shared_at` (when parents were given it;
after the parent-teacher meeting). Decided by Harsh on 5 Dec 2026 (audit F-267): a teacher may write
several dated remarks for a child in a subject through the term, so an import may hold several rows
for one writer, child and subject, each with its own `written_at` (migration `20261223025000` took
away the one-open-remark rule, `remarks_one_open_idx`).

### notices

| Field | What it holds |
| --- | --- |
| `id`, `sender` (staff ref) | |
| `title`, `body` | Up to 120 and 5000 characters |
| `audience` | `school`, `classes`, `section` or `child` (to parents), or `staff` |
| `classes`, `section`, `child` | Refs, for the audience that names them |
| `recipients` | The children whose parents it reached (refs), or for `staff` the staff it reached, as they were on the day it was sent |
| `sent_at` | |

### staff_leaves

Approved staff leave: `id`, `staff` (ref), `type` (one of Rahat's own kinds of leave: `casual`,
`medical`, `earned`, `maternity`, `paternity`, `duty`, `without_pay`), `starts_on`, `ends_on`,
`applied_at`, `decided_at`, and who approved it: `decided_by` (staff ref) or `decided_by_admin: true`
(the account `school:create` made). It is written as the approver's tap writes it: the leave, then
the absence it makes, so its lessons come up for substitution. A leave applied for after the
loading day waits, and so does one approved after it. A leave on days the person already has leave
or is marked away is left out, as approving refuses it, and the substitutions the person was to
take on those days from the moment of approval on are called off, as approving does. Rahat's
starting list has no earned leave, so a package that uses `earned`
gets it as the admin would add it in School set-up: a kind of the school's own, "Earned leave",
paid, 30 school days a year.

### substitutions

A lesson taught by a colleague while its teacher was on leave: `id`, `lesson` (ref), `on_date`,
`leave` (the `staff_leaves` ref it was arranged for), `staff` (the substitute), `confirmed_by`
(the Substitution in Charge who confirmed it), `confirmed_at`. One a period. A substitution
confirmed after the loading day waits. One the Substitution page would refuse is left out and
named: the lesson is not taught that day (its group closed included), its teacher is not away then
on that leave, or the substitute is the teacher away, the admin, has left the school by then, was
away then, or teaches or substitutes in another class then, each as it stood when the substitution
was confirmed. A substitute's own leave approved after that, before the lesson began, calls it off,
whether the two load on the same loading day or on different ones, as approving does.

### payslips

A month's pay for one member of staff: `id`, `staff` (ref), `month` (its first day, `2026-09-01`),
`lines` (each a `label`, an `amount` in rupees and a `side`, `earning` or `deduction`), `gross`,
`deductions`, `net`, `paid_on`, and who recorded it and when: `recorded_by` (staff ref, the
Accounts Officer) and `recorded_at`. Written as Accounts' upload of the month's salary sheet
writes it: one save for the month, named `Salaries September 2026.xlsx` and holding a fingerprint
of the month's rows but no file, then each person's payslip as its first version. A payslip
recorded after the loading day waits and joins its month's save when it loads; a sheet Accounts
saved in Rahat is never added to or changed. One the sheet
would refuse is left out and named: the person is not on the staff that month, already has that
month's payslip, or the pay day is far from the month or after the day it was recorded.

## The tools

These are tools Claude Code runs from the repository, never a screen or command inside Rahat:
Claude Code sets a school up from the material gathered (confirmed by Harsh on 5 Dec 2026, audit
F-246).

- **`npm run school:check -- <folder>`** reads a package and checks it without touching any
  database: each kind is counted against `package.json`, every record is checked on its own (its
  fields, their shapes, the values a field allows, dates in order), every id is unique within its
  kind, and every reference names a record that is there. Each problem is listed with its kind,
  line and id.
- **`npm run school:create -- --package <folder> --admin-email <address>`** makes the school and
  its admin's account, as a new school starts in Rahat: the school's default kinds of account, post
  titles and responsibilities come with it, and the admin signs in by emailed code. Run again, it
  changes nothing. `DATABASE_URL` names the database, and only one on this machine is accepted.
- **`npm run school:import -- <folder> [--up-to 2026-10-30]`** writes a package into the school
  `school:create` made, up to the loading day (today in India unless `--up-to` gives another), and
  prints, kind by kind, what it loaded, what was already there, what waits for a later loading day
  and what it left out, with each record left out and the rule that refused it. A package
  `school:check` finds problems in is refused whole, before anything is written.
- **`npm run plan:apply`** (a school's week-two plan,
  [adapting-plan.md](adapting-plan.md), section 5.5) loads the staff list and the student list the plan
  takes in through the same code, `importPackage()` with `inside` (the caller's transaction stays
  open and decides whether anything is kept), `keepSession` (the session the school made current stays
  so) and `known` (the records of the list the school already
  has, by the rows they are in Rahat, which other records may name and which are never written; it
  wins over what an earlier run loaded). A place given to a child whose last day Rahat already has
  recorded goes in with its end, since a place stays open only while the admission does, and with the
  Section's subjects up to that end.
- **`npm run school:signin -- <people file>`** gives the few people a test needs a sign-in, by the
  six-digit code the stack's Mailpit receives. The file names the school, the package's source
  and, for each person, an address, the package id of the member of staff, of the parent, or of
  both (a teacher who is also a parent), and why they sign in. A driver or a marshal gets the
  sign-in that opens their own bus alone (`docs/transport.md`). A parent's family is confirmed as
  if they had said "yes, this is my child". A person not loaded yet (a parent whose first child is
  admitted after the loading day) is listed and left out. Run again, it changes nothing.
  `scripts/nextgen/people.json` is NextGen's list: twelve staff and six families.
- **`python3 scripts/nextgen/to_rahat.py <nextgen zip or folder> <out folder>`** turns NextGen's
  records into a package (Python 3.9 or later, nothing to install). It reads the zip as it is, so
  the 6 GB of records are never unpacked, and prints each kind's count and what NextGen holds
  that Rahat has no place for yet, with the reason (below).

## NextGen in this format

How the converter reads NextGen, where a choice had to be made:

- **One subject across the stages.** NextGen gives each stage its own course code (English in
  Class III, English in Class IX); Rahat holds one English with a row for each Class. The 44
  subjects keep Rahat's names (`Social Science`, `Health and Physical Education`).
- **Who takes a subject.** A subject every child of a Class takes in every Section, taught
  Section by Section, is `whole_section`; anything chosen, banded or split into practical batches
  is `by_choice`, with its groups named the way School set-up names them ("Physics practical,
  batch 2"; a second band of one subject in one Class is "Hindi, group 2").
- **Posts.** The Principal and Vice Principals are `principal`; teachers `teacher`; counsellors
  and special educators `counselor`, where Rahat keeps the Special Educator title; the office
  posts `office`; accounts `accounts`; the nurse `medical`; library, laboratory and IT staff
  `library_lab`; the Transport Manager and Dispatcher `transport`, bus drivers
  `driver` and bus attendants `marshal` (`docs/transport.md`); the rest `support`. A post Rahat already names
  takes Rahat's title (`PGT`, `TGT`, `PRT`, `NTT`, `PET`, `Nurse`), so the school's list holds one
  of each. NextGen's School Administrator is the school's admin, the post Rahat's admin holds:
  `school:create` makes that account under their name, and they are not loaded again as staff.
  A Vice Principal's wing, a stage coordinator's stage and a head of department's Classes are
  `in_charge` responsibilities with a note; a house master's house and a council adviser's club
  are noted on theirs.
- **The calendar.** Second and fourth Saturdays are off for Classes I to XII and every Saturday
  for Balvatika; closures for the whole school or some Classes come from NextGen's day-by-day
  record. Exam weeks come from its exam windows, with marks due a week after the last paper,
  and no later than a week before the term's report is issued. A PTM moved after it was planned
  is planned on the first day and moved on the day the calendar was changed.
- **Tests and results.** A test is published when its last mark was entered and shared with
  parents the next afternoon; a term exam is shared on its report's issue day. A mark changed
  before sharing is simply the later mark; one changed after sharing is a correction.
- **Remarks and notices.** Each term's report summary is the Class teacher's remark on the whole
  child, shared after the PTM that follows the report. The 24 PTM circulars and the Class IX
  orientation notice are the Principal's notices, sent as NextGen dated them (the owner, 30
  October 2026).
- **The timetable.** Each session has NextGen's eight periods for Classes I to XII, 7:45 to 13:35
  with a break after Period 4, and the rooms keep NextGen's names (a home room by its number,
  `Room 121`). Each slot of NextGen's week is a lesson for the session, a double slot two.
  Balvatika's lessons are left out: Balvatika keeps its own bell times, which overlap the main
  periods, and Rahat holds one bell a session.
- **Leave and substitutions.** NextGen's casual, medical and earned leave are Rahat's own kinds,
  applied for and approved in the afternoon NextGen records, by the Principal or by the School
  Administrator (the admin). The stage coordinators, who arrange NextGen's substitutions, are
  each the Substitution in Charge of their Classes too, and confirm each substitution at 7:20 on
  its day.
- **Departments and pay.** The Accounts Officer is in Finance, the nurse in Medical, the
  librarian in the Library, the IT technician in IT, the PET in Sports and the transport posts in
  Transport, headed by the Transport Manager; the Admissions Officer, the Records Officer and the
  Receptionist are in the Office, so the school starts with its Office staffed. NextGen keeps no salaries, so each post has a fixed monthly pay for 2026-27 (a Principal
  1,20,000 rupees, a PGT 55,000, a PRT 38,000), about 5% less for each earlier year, split into
  basic, dearness allowance, HRA and other allowances with provident fund taken off, recorded by
  the Accounts Officer of the day and paid on the 1st of the next month (the owner, 21 December
  2026). This pay is made up, stays on the Mac and is never a real school's.
- **Left out, for now:** clubs and their members, and houses (noted on their house masters'
  responsibilities): Rahat has a place for both since `20261223080000`, which the loader does not
  fill yet; the clubs' periods, Balvatika's lessons (above), staff attendance, board exams and
  supplementary exams (Rahat records the school's own tests), retests held in April after the
  session closed, and the few marks NextGen holds as "exempt" or with no source.

## How the loader writes

- **Kind by kind**, in the order above, as the screens would write each record: a test starts
  unpublished and is published once its marks are in, a child's place starts open and is then
  ended, a group closes once its teachers and children are in. Every table's rules and guards
  apply to every row (a place inside its session, a mark within its test's maximum, one Class
  teacher for a Section on any day). A record a rule refuses is listed with its kind, its id and
  the rule's own words, and left out, never forced in; the rest loads. A test with a mark left
  out stays unpublished, so a later run of the put-right package can still give that mark and
  then publishes it. In the same way a register line, a test's publishing and sharing, and a
  notice wait while the member of staff who marked, published or shared it, or anyone the notice
  reached, is left out; a group stays open while a teacher, a child's choice of it or a place in
  its Section is left out; and a child who left keeps their admission open while one of their
  places is. Records are written 500 to a transaction, and the register and marks 5,000 to a
  statement.
- **Nobody is signed in.** The loader is a direct connection to the database, so the guards keep
  the moments a package gives, as they already do for who marked a register and when a test was
  published; with a sign-in, the same guards stamp the time of the change. Migration
  `20261030210000_import_records.sql` lets a mark keep its given moment and dates a test's
  Publish, Unpublish, Share and Un-share by the setting `rahat.load_moment`, only with nobody
  signed in. No events are written to the `events` ledger: they come from the screens' own
  functions, which a load does not call.
- **Each record once.** For each record it writes, the loader keeps one row in `import_records`
  (no role of the app reads it): the package's source, the kind, the record's id and the Rahat
  row it became, written in the same transaction. A second run skips what is already there and
  adds only what is missing, so a load stopped part-way is finished by running it again.
  Attendance and marks are matched by their own child and day, or test and child.
- **What happened stops at the loading day.** The school's shape loads in full: sessions, Classes,
  Sections, subjects, staff, who teaches what, and the whole calendar as it was written down by
  then. What happened stops at the loading day (`--up-to`, today in India unless given): children
  admitted after it wait, with their places, subjects and families (a family comes in with its
  first child who does); so do the register, tests held, marks given, publishing and sharing,
  corrections, remarks, notices and calendar changes written after it. Staff then find today's
  work waiting, as at a real school (the owner, 30 October 2026). A place, a subject or a group
  that ends after the loading day loads as current, and a member of staff or a child who leaves
  after it has not left yet.
- **A later loading day carries on.** Run again with a later `--up-to`, the loader adds what
  happened in between and brings what it loaded before up to the new day: places and subjects
  that ended, children and staff who left, groups that closed, department memberships that ended,
  tests published, shared or corrected, remarks shared, calendar days taken off. NextGen's stack
  on the Mac does this every morning with `npm run nextgen:day` (`docs/operations.md`).
- **Moments are the package's own.** A test published in July 2023 shows as published in July
  2023, and a mark shows when it was given, not when it was loaded, so a parent's "For your
  information" lists a result by when it was first shared, and "Corrected on" only a mark changed
  after that. A correction is made as the teacher makes it: unpublish, correct, publish and share
  again, all at the correction's moment.
- **Notices are written as sent**, to the people the package says they reached, at the level
  "For your information", with the audience named as the notice form names it ("Parents of 5-A").
  A loaded notice carries its sender's staff record and no sign-in account (most staff have none
  at load time); Rahat recognises the sender by that record, so they find it in their Sent list,
  open it and can withdraw it once they sign in (migration `20261031130000`, #443).
