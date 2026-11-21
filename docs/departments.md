---
purpose: Departments as built so far. The teams a school's admin sets up (Finance, the Office, Medical), their dated members, the head and named jobs, the starting list, subject departments, the rules that keep a switched-on department from ever being empty, who reads and writes each, and what is still to build
read_when: Changing departments, department_members, department_jobs, department_member_jobs or their functions, the Office's membership, subject_department_staff(), lib/school/departments.ts, or the words the Staff page says when a last day would empty a department; or building anything that sends work or a notice to a team
kind: living
verified: 2026-11-21 at c7b41e9
---
# Departments

A department is a team the school's admin sets up: Finance, the Office,
Medical. Mrs Sharma does not know who in Accounts handles her salary query;
she walks to the accounts window and whoever is free helps her. A department
is that window. The owner decided what a department is on 20 November 2026;
the decisions, the whole design and the pull requests still to come are in
[the groundwork plan](groundwork-plan.md), section 2. This document says what
is built.

## What is built: the records (D1)

Migration `20261120220000_departments.sql`. Nothing is sent to a department
yet, no access follows membership yet, and there is no Departments page yet:
those are D2 to D8 of the plan. Until D2 the only department that is switched
on in any school is the Office, which fills itself (below).

### The starting list

Every school, existing and new, starts with Rahat's nine: Office, Finance,
HR, Medical, Sports, Exam cell, Transport, Library and IT. Each keeps a fixed
key (`built_in_key`), so a school that renames Finance to "Accounts" still
has the department Rahat sends a salary question to. A school adds its own.
The list lives twice and a test keeps the two equal:
`seed_default_departments()` in the migration and `PRESET_DEPARTMENTS` in
`lib/school/departments.ts`.

All nine start switched off, except the Office.

### The Office

The Office is switched on from the school's first admin and is never switched
off (hint `office_stays_on`). While it is still off, the Office takes in every
admin and whoever admits children that day (`pupils.admit`, read the way
`request_office_today()` reads it), and switches itself on. Once it is on,
only the person who has just become an admin joins it
(`office_takes_its_people(school, person)`, called by the triggers on
`staff`), so a clerk the admin took out of the Office is not put back the next
time someone becomes an admin. A person becomes an admin when their kind of
account changes, so the trigger watches the row, not the `role` column. A
clerk who joins the school after its admin is not put in the Office by a
trigger: the admin adds them (D2).

"The office" as a shared inbox still finds its people as before
(`request_office_today()`); D3 moves it to this department.

### Members, the head and named jobs

- `department_members`: who is in a department, with dates like a
  responsibility (`valid_from`, `valid_to`), so Rahat can say who was in
  Finance on any day. One person can be in several departments, of any kind
  of account, once at a time in each (`department_member_twice`). A member of
  another school is refused, and so is a membership that begins after the
  person's last day (`department_member_left`). A membership keeps its person
  and its department (`record_moves`).
- The head: `is_head` on a membership, one at a time in a department
  (`department_head_taken`).
- `department_jobs` and `department_member_jobs`: the named jobs inside a
  department and who holds each. Rahat ships "Payslips" in Finance, keyed
  `payslips`; a school adds labels in its own words. Only a member of the
  job's own department holds it, and a retired job is given to nobody
  (`department_job_elsewhere`). Only Rahat's keyed jobs will change where
  work goes (D3); a school's own are labels a colleague can see.
- A member of staff's last day, set or moved earlier, ends their memberships
  on that day (`staff_left_ends_departments()`), as it ends their
  responsibilities. The Staff page and the Rahat bar say so before the admin
  saves ("…and their places in departments end on this day").

### Never empty

The owner: "This should never be a case, and I wanted to make sure it never
is." The database decides it, by date, and the screens only explain it:

1. A department is switched on only once someone is in it from today on with
   no day uncovered (`department_needs_member`). A new department is created
   off.
2. No change is accepted that would leave a switched-on department with
   nobody on any day from today on (`department_would_be_empty`):
   removing a member, ending a membership on a date, giving a member a last
   day at the school, moving their joining day later, or removing the person
   from the staff. Finance has Ms Kapoor, whose last day of 30 November is
   already set, and Mr Arun: removing Mr Arun is refused, because Finance
   would have nobody from 1 December. The refusal's detail names the
   department, Rahat's key for it and that first empty day
   (`department_first_empty_day()`), and the Staff page says them, under the
   day that caused it: "Finance would have nobody in it from 1 December
   2026…" (`app/actions/setup-staff.ts`, `emptyDepartmentOf()` in
   `lib/school/setup-errors.ts`). For the Office the words say the way
   through that exists today: "…every admin is in it: make someone else an
   admin first."
3. A department is switched off only by naming a switched-on department of
   the same school that takes its work (`department_work_goes_where`), and
   not while another department's work comes to it
   (`department_takes_work`). Switched on again, it takes its own work.

Two things the count is careful about:

- **Someone added ahead of their joining day is not there yet.** A person
  counts from their joining day (`joined_on`), or from the day their
  membership starts when no joining day is recorded. Mr Arun, added on
  20 November to join on 1 December, does not staff Finance until 1 December.
- **Two changes at the same moment cannot each see the other's person still
  there.** Every change that could empty a department first locks that
  department's row (`for no key update`), so the second of two admins
  removing Finance's last two members at once waits for the first and is then
  refused. A last day locks all of the person's departments in one order.

A school that is being deleted takes its departments with it; the rule
protects nothing then.

Rule 2 has one exemption, the last-admin rule's own: the Rahat team working
directly on the database (and a migration, the seed, or an account deleted
in the dashboard) is let through, so the Rahat team can still remove a new
school's only admin, who is then also the Office's only member
(`docs/school-architecture.md`, "Protecting the admin account"). It is told
apart by the role every request through the API runs as (`authenticated`,
`anon` or `service_role`), not by "no signed-in caller": Rahat's own server
writing with its secret key has no signed-in caller either, and is held to
the rule like a person.

### Subject departments

The Science department has no rows. `subject_department_staff(school)`
answers, for the school's own staff, each subject's people today: whoever
teaches the subject in the current session's Sections (as `audience_staff()`
reads "the teachers of a subject"), and whoever holds "Head of department"
for it, who is its head. Someone whose last day has passed is not listed.

### Who reads and writes

| Record | Reads | Writes |
| --- | --- | --- |
| `departments` | Every member of the school's staff | The admin: adds one (off), renames, switches on and off, says where its work goes. Nobody deletes one; Rahat's key is never the admin's to set |
| `department_members` | Every member of the school's staff | The admin: adds, sets dates and the head, removes |
| `department_jobs` | Every member of the school's staff | The admin: adds a job of the school's own, renames, retires |
| `department_member_jobs` | Every member of the school's staff | The admin: gives a job and takes it back |
| `subject_department_staff()` | Every member of the school's staff | Nobody: it is worked out |

Parents and other schools' staff see none of it. The tests are in
`supabase/rls.integration.test.ts`, "departments (20261120220000)".

## Still to build

In the plan's order: the Departments page of School set-up and the home
page's lines (D2), requests to a department with the Office taking over "the
office" (D3), the shared inbox for a member and a head (D4), access by
membership (D5), a staff notice to a department (D6), the principal's tile
(D7) and the Rahat bar (D8). The Staff page's words for an emptied department
name no page yet; D2 adds where the admin puts someone else in.
