---
purpose: Departments as built. The teams a school's admin sets up (Finance, the Office, Medical), their dated members, the head and named jobs, the starting list, subject departments, the rules that keep a switched-on department from ever being empty, who reads and writes each, the Departments page of School set-up, the heads-up when one is down to one person, the home page's lines, requests to a department with who is handling each, a department's messages on Messages with the head's list, Hand to and Hand back, the access being in Finance, Medical, Transport or Library carries with its per-person untick, the Office's work that everyone in it does, salary questions going to Finance, a staff notice to a department, the principal's Departments tile, departments in the Rahat bar, and what is not built yet
read_when: Changing departments, department_members, department_jobs, department_member_jobs or their functions, the Office's membership, subject_department_staff(), lib/school/departments.ts, School set-up › Departments (app/[school]/admin/departments, app/actions/setup-departments.ts), the department lines of "Your responsibilities", or the words the Staff page says when a last day or a kind would empty a department; request_recipients' department or handed_at, claim_request(), hand_request(), release_request(), accept_request() on a department's task, request_departments() or department_work_counts(); department_members.carries_access, department_access_code(), department_gives() or what my_abilities() reads from a department; pay_finance_route(); a notice's 'staff_department' audience, notices.department_id, or the principal's Departments tile (lib/school/departments-tile.ts); a department's messages on Messages (app/[school]/messages, lib/requests/messages.ts, lib/requests/news.ts); "Not received" (app/actions/pay-ask.ts); the Rahat bar's departments tools and cards (lib/agent/tools/setup-departments.ts, lib/agent/changes/setup-departments.ts); or building anything that sends work or a notice to a team
kind: living
verified: 2026-12-26 at 7aca33de
---
# Departments

A department is a team the school's admin sets up: Finance, the Office,
Medical. Mrs Sharma does not know who in Accounts handles her salary query;
she walks to the accounts window and whoever is free helps her. A department
is that window. The owner decided what a department is on 20 November 2026
([What the owner decided](#what-the-owner-decided), near the end). This
document says what is built, in the eight pull requests it took, D1 to D8,
and, at the end, what is not built yet.

## What is built: the records (D1)

Migration `20261120220000_departments.sql`. Requests reach a department since
D3 (below), and being in one lets a person read its requests; since D5 being
in Finance, Medical, Transport or Library also carries that department's access (below). The
admin keeps departments on School set-up's Departments page (D2, below).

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
admin and switches itself on, so the first admin is its first member
(`office_takes_its_people(school, person)`, called by the triggers on
`staff`). Once it is on, nobody joins it by themselves: not a clerk, not
someone whose kind or own abilities come to admit children, and not a later
admin, who reads every department's messages anyway. The admin adds each
person on the Departments page, as Mrs Rao (admin) adds Mrs Gupta (office
clerk), and from that day she reads the office's messages, families'
included. A clerk who joins the staff before the admin adds her reads none
of them. Decided by Harsh on 5 December 2026 (audit F-167, pick (c)), built
by `20261222050000_nobody_joins_the_office_by_themselves.sql`, which took
away the rule of 21 November 2026 (#929) that put whoever admits children in
the Office by themselves. Those already in it stay. So an admin hands the
Office over by hand: while the first admin is its only member, her last day
is refused (`department_would_be_empty`, below) until she or another admin
puts someone else in it, a second admin included.

**Everyone in the Office does all of its work.** Harsh, 26 December 2026:
"How about we let everyone in the office department handle admissions as well
as when a child is leaving?" Being in the Office gives "admit children"
(`pupils.admit`) for the whole school (migration
`20261226120000_everyone_in_the_office_admits_children.sql`). So Ms Iyer
(office), on a kind of account that ticks nothing, admits a child, records a
child leaving, answers a family's leaving notice and does the rest of what
that code opens, from her first day in the Office to her last. The Office has
no per-person untick. "Admit children" taken away on the Staff page does
nothing while the person is in the Office, so the Staff page and the Rahat
bar refuse to take it away then and name what does stop her: end her place in
the Office.

**The work ends with the place.** From the day after Mrs Gupta's (office
clerk) place in the Office ends, her kind of account no longer lets her admit
children or record a child leaving, though the kind ticks it (`my_staffing()`,
migration `20261226140000_one_operations_department_for_each_person.sql`; the
coordinator's reading, 26 December 2026, of Harsh's rule that admissions come
with being in the Office). It gives nothing before the joining day either
(#1580, migration `20261225020000`, which goes live first). The admin takes no second step. Three people keep
it: whoever the admin gave "admit children" as an ability of their own (where
it was given: for one Class, in that Class alone), the admin, and someone whose kind ticks it and who was never in the Office. Her
Staff page and the Rahat bar say since when it stopped, and how to give it
back, unless she has left the school or was given it for the whole school
(`officeWorkEnded()`, `officeEndedWords()`). While it is also taken away from
her for the whole school, what she was given by name does nothing, so both say
to end that first. Ending a place in the Office says it beforehand.

**The admin is asked only when nobody else in the Office can act** (#1826).
"Waiting for you" puts the Office's work to those who hold it by their own
place (`my_own_codes()`). An admin in the Office, as a school's first admin is
from the start, may do that work but is not asked to while a clerk in it can
(#1025). While nobody but an admin in the Office has a sign-in and has joined
(`request_office_today()`), "Waiting for you" counts "admit children" as the
admin's own, so a family's leaving notice always reaches somebody. Someone in
the Office who is on leave that day still counts as able to act.
One kind of request is asked of the admin while a clerk is there: a certificate
the only clerk asked for as a parent, since nobody answers their own family's
request (`certificate_requests_only_the_admin_can_answer()`, migration
`20261226130000`, #1844). With a second clerk who is not that child's family,
that colleague is asked instead.

Remove on the Departments page deletes the row, and the database writes the
removal's `department.member_removed` line in the events ledger itself, in
the same transaction, with who removed it
(`department_member_removed_line()`), rather than the page writing it
afterwards on a best-effort basis. Only the database writes that kind of
line: any member of staff may add other lines to the ledger, but one of
this kind written through the API is refused
(`department_member_removed_line_guard`). A place that goes with its school,
its department or its person leaves no line.

"The office" as a shared inbox is this department since D3: whoever is in
it today and on Rahat reads the office's requests, and the admin
(`request_office_today()`, below).

### One operations department for each person

Harsh, 26 December 2026: "for whoever works in the office, will only work in
the office", then, on what that covers: "I was trying to basically keep the
operation type of kind of departments separate. So, that includes the office,
uh, admin, finance, accounting, HR, IT, etc." It replaces decision 1 below for
these departments only. Built by migration
`20261226140000_one_operations_department_for_each_person.sql`:

- The operations departments are the Office, Finance, HR and IT
  (`is_operations_department()`; `OPERATIONS_DEPARTMENTS` in
  `lib/school/departments.ts`, kept equal by a test, so a later one such as
  Accounting is one word in each). Transport, Library, Sports, the Exam cell,
  Medical and the school's own departments are not among them.
- Nobody is in two of them on the same day (`department_one_of_operations`).
  Mrs Gupta (office clerk) moves to Finance by ending her place in the Office
  on 31 December and joining Finance from 1 January.
- A teacher is in none of them (`department_not_for_teacher`). The Exam cell
  and Sports count as teaching (Harsh, the same day), so a teacher can be in
  either.
- The admin can be in the Office, which the first admin joins by itself, and
  not in Finance, HR or IT (`department_not_for_admin`; the coordinator's
  choice). They do every department's work without a place.
- Someone in one of them can't move to the Teacher kind, nor to the Admin kind
  from Finance, HR or IT, until their place there has ended
  (`staff_in_operations_department`), which the Staff page says under the kind.

Places written before the rule stay as they are; it is asked when a place is
added, or its days change so that it reaches days it did not. The Departments
page leaves out of the picker those whose kind keeps them out, and says so; the
Rahat bar refuses in the same words; and applying a school's plan refuses a
Finance name that breaks the rule before it writes anything
(`lib/adapting/apply-db.ts`).

### Members, the head and named jobs

- `department_members`: who is in a department, with dates like a
  responsibility (`valid_from`, `valid_to`), so Rahat can say who was in
  Finance on any day. A person is in only one of the four operations
  departments on a day ([below](#one-operations-department-for-each-person)),
  and in any number of the others, once at a time in each
  (`department_member_twice`). A member of
  another school is refused, and so is a membership that begins after the
  person's last day (`department_member_left`). A membership keeps its person
  and its department (`record_moves`).
- The head: a membership holds a headship with days of its own
  (`is_head`, `head_from`, `head_to`; migration
  `20261121120000_department_heads_dated.sql`, which came with D2). A head
  is head from `head_from` up to `head_to`, and never beyond their place's
  last day. One head at a time in a department, asked of the headships' own
  days (`department_head_taken`), so Mr Arun, in Finance since April, can be
  head from the day after Ms Kapoor's place or headship ends, and Rahat
  keeps the record of when she was head. A place holds one headship at a
  time: a member made head again after theirs ended has the new days in
  place of the old ones in the table, and the `events` ledger keeps the
  earlier days (`department.head_set` carries them as `before`). A place
  whose first day moves later keeps its headship inside it; a head written
  to begin before their place is refused (`department_members_head_check`).
  As first built (D1), the head was a flag on
  the whole place, which refused that change of head and forgot an ended
  one.
- `department_jobs` and `department_member_jobs`: the named jobs inside a
  department and who holds each. Rahat ships "Payslips" in Finance, keyed
  `payslips`; a school adds labels in its own words. Only a member of the
  job's own department holds it, and a retired job is given to nobody
  (`department_job_elsewhere`). Only Rahat's keyed jobs will change where
  work goes (D3); a school's own are labels a colleague can see.
- A member of staff's last day, set or moved earlier, ends their memberships
  on that day and removes one due to begin after it, with its jobs (#995,
  migration `20261221120000`) (`staff_left_ends_departments()`), as it ends their
  responsibilities. The Staff page and the Rahat bar say so before the admin
  saves ("…and their places in departments end on this day"). Moving the day
  later, or clearing it, gives each place back up to the new day, its jobs
  and headship with it (#921, `staff_left_back()`, migration
  `20261123120000`), and a removed one comes back once the new day reaches its
  first day; a place given back by hand since stays as it is, and one
  whose department someone else heads now comes back without the headship.
  Once the day is saved, the person's page lists the jobs and headships they
  hold past it, with who holds each after them (`docs/recheck.md`, "A
  person's last day").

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
   day that caused it: "Finance would have nobody in it who can sign in
   from 1 December 2026…" (`app/actions/setup-staff.ts`,
   `emptyDepartmentOf()` in `lib/school/setup-errors.ts`), and name the way
   through: "…put someone else in Finance first, or switch it off, on the
   Departments page." For the Office, which is never switched off: "…put
   someone else in it first, on the Departments page." An Office the school
   renamed is called by its new name in these words, as everywhere on the
   Departments page (`officeInWords()` in `lib/school/departments.ts`).
3. A department is switched off only by naming a switched-on department of
   the same school that takes its work (`department_work_goes_where`), and
   not while another department's work comes to it
   (`department_takes_work`). Switched on again, it takes its own work.

Three things the count is careful about:

- **Only someone who can sign in counts** (#901, the owner's answer "a" of
  21 November 2026; migration `20261121180000`). A member on a kind of
  account with no sign-in, or with a sign-in to their own bus alone (a
  driver), is in the department but keeps nobody's work moving, so `department_first_empty_day()` leaves them out, as the
  page's `staffsOn()` does. Someone not invited yet still counts: their kind
  signs in, and the admin can invite them. Moving someone to a kind with no
  sign-in, or making a kind one with no sign-in, is refused like a last day
  when a department would then have nobody who can sign in
  (`staff_kind_keeps_departments`, `staff_kinds_no_sign_in_keeps_departments`),
  and the Staff page says it under the kind: "That kind of account can't
  sign in, and a department that is switched on always has someone in it
  who can. Finance would have nobody who can sign in from 21 November 2026:
  put someone else in Finance first, or switch it off, on the Departments
  page."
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

Rule 2 is asked only of a change that could leave fewer people in a
department: a place ended earlier, begun later or removed, a last day at the
school, or a joining day moved later. Naming a head, ending a headship, or
widening a place is never refused by it (`20261121120000`), so a department
that a direct database change left short (the exemption below) can still be
put right from the page.

Rule 2 has one exemption, the last-admin rule's own: the Rahat team working
directly on the database (and a migration, the seed, or an account deleted
in the dashboard) is let through, so the Rahat team can still remove a new
school's only admin, who is then also the Office's only member
(`docs/school-architecture.md`, "Protecting the admin account"). It is told
apart by the role every request through the API runs as (`authenticated`,
`anon` or `service_role`), not by "no signed-in caller": Rahat's own server
writing with its secret key has no signed-in caller either, and is held to
the rule like a person when it writes through the API. An account deleted
through the sign-in service's own admin API (`auth.admin.deleteUser`) arrives
with no API role and passes, like one deleted in the dashboard; no code
deletes an account that has a staff row that way (`app/actions/setup-staff.ts` and
`lib/admissions/parent-sign-in.ts` only undo a sign-in made a moment before).

Decided by Harsh on 5 Dec 2026 (audit F-039): the admin is an account of its
own, with its own sign-in. When the person using it leaves, the account
stays and is handed to whoever the school names next, and nothing stops that
person leaving. Not built yet: the admin's account is a member of staff like
anyone's, and Rahat refuses to remove a school's only admin.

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
| `department_members` | Every member of the school's staff | The admin: adds, sets dates and the head's days, unticks or ticks the place's access (D5), removes |
| `department_jobs` | Every member of the school's staff | The admin: adds a job of the school's own, renames, retires |
| `department_member_jobs` | Every member of the school's staff | The admin: gives a job and takes it back |
| `subject_department_staff()` | Every member of the school's staff | Nobody: it is worked out |

Parents and other schools' staff see none of it. The tests are in
`supabase/rls.integration.test.ts`, "departments (20261120220000)", with the
head's days at its end.

## What is built: the Departments page (D2)

School set-up › Departments (`app/[school]/admin/departments/`), the sixth
area, after Staff. Every change goes through
`app/actions/setup-departments.ts`, which re-checks the admin (`gateAdmin`)
and writes with the admin's own session, so the database's rules above still
decide and their hints come back as words (`writeRefusal`).

- **A card for each work department**, side by side on a wide screen: its
  name and what it is for, on or off, and while off where its work goes.
  Who is in it from today on, with their dates, "Head", "no sign-in" and the
  named jobs they hold; earlier members fold away beneath.
- **Putting someone in** from a day, today unless the admin says otherwise.
  The picker offers everyone still at the school whose kind of account can be
  in that department, says when someone chosen is in another of the Office,
  Finance, HR and IT, and marks a kind of account
  that does not sign in; choosing such a person says beneath the picker that
  they won't see the department's work and that it needs someone who can
  sign in as well (#901, D3). Switch on then asks for someone who can sign
  in: "Put someone in it who can sign in to switch it on."
- **Ending a place** on its last day, and **removing** only a place put in by
  mistake that begins today or later: one that began before today keeps its
  record.
- **The head**: "Make head" while nobody is head today or about to be,
  from today (or from the place's first day, when it begins later); "No
  longer head" ends a headship on yesterday, keeping its record, so someone
  else can be head from today, and takes off one that begins today or later.
  The row says "Head", "Head · head until 30 November" or "head from 1
  December".
- **Switch on** is offered only once someone is in it for every day ahead.
  The page reads that day with `firstEmptyDay()` (`lib/school/departments.ts`),
  the same walk as `department_first_empty_day()`, so it can say before a
  press what the database would answer: "Nobody is in it from 12 December
  2026: to switch it on, put someone in it for that day." (Rahat never says
  "cover" on a screen.)
- **Switch off** asks which switched-on department takes its work, and is
  never offered on the Office; an off department's work can be sent
  elsewhere. The Office is named as the school calls it: "Its work goes to
  the Office" while it keeps Rahat's name, and "Its work goes to Front desk"
  once the admin renames it.
- **Rename** a department or what it is for; Rahat's own keep their key.
- **Named jobs**, folded beneath each card: Rahat's own (Payslips) stays in
  use and keeps its place; the school's own are added, renamed and stopped,
  and stopping one takes it from whoever held it. Giving a job to a place
  that begins later says so: "Mr Arun will hold Payslips from 1 December
  2026." Each job names who holds
  it today: a holder whose place has ended (or not yet begun) is left out,
  so the job reads "nobody holds it" rather than naming someone who can no
  longer do it, while their row stays as the record (`jobHoldersOn()`).
- The **Add department** form makes a department of the school's own, which starts off.
- **Subject departments**, read from `subject_department_staff()`: each
  subject taught this session with its heads (a subject may have more than
  one Head of department, and each is named) and who teaches it, and links to
  Who teaches what and the Staff page, where both are changed.

Each switched-on department's card says what being in it lets a person read
(#932, since D4): "Everyone in Finance reads the messages sent to Finance.
The admin reads them too.", and on the Office's card "Everyone in the Office
reads the messages sent to the office, families' messages included."
Finance's, Medical's, Transport's and Library's cards add what being in them lets a
person see (Transport's while the school uses Rahat's transport, and before
that what it will let them see), and each member's row there has the box that
unticks it for them (D5, below). The
Office's card adds "Everyone in the Office can admit children, record a child
leaving and do the rest of the office's work for every child. To stop someone,
end their place in it. If you also gave them "admit children" as an ability of
their own, end that on their Staff page too.", and its rows have no box. A take-away recorded earlier stays on the
person's Staff page, marked "no effect while they are in the Office".

### The heads-up when one is down to one person

A switched-on department with one person in it today who can sign in is a
set-up gap in the admin's "Waiting for you": "Ms Kapoor is the only one in
Finance who can sign in. If they are away, its work waits. Put in a second
person who can sign in." It opens that department on the
Departments page (`lib/waiting/setup-items.ts`, read in
`app/[school]/admin/setup-gaps.ts` with the database's count, `staffsOn()`).
It has no deadline, so it waits in the list and never rings the bell: a
department left with nobody is refused by the database, never only warned
about. Like the year's other gaps, it waits while no session is running.

### "Your responsibilities" on the home page

Each switched-on department the person is in today is a line after their
other responsibilities, in the school's order of departments: "Finance
department", "Head of the Finance department", "In the Office" or "Head of
the Office", with the named jobs they hold beneath ("Payslips")
(`app/[school]/my-responsibilities.ts`). A department that is off does no work
of its own, so it is not listed.

The Overview's Departments card says how many are on: "3 of 9 departments
on".

## What is built: work reaches a department (D3)

Migration `20261121180000_work_reaches_departments.sql`, in the database,
with the words above (#901); D4 below builds the screens.

**A request to a department.** `send_request()` takes a department
(`p_to_department_id`, staff only) and Rahat's key of a named job
(`p_to_job`, only `payslips` today). It reaches the department that takes
that department's work: itself while on, else the one named to take its
work, else the Office (`department_for_work()`), and is refused with
`request_nobody` when nobody on Rahat besides the asker is in it today: a
request only its asker could read would wait for nobody. With a named job it is
already with the job's holder when exactly one holder is in the department
today, at work (not away for the whole day) and not the asker
(`staff_away_until()`); otherwise it waits for everyone in it. `payslips`
may also name one person (`p_to_kind` `staff`), as "Not received" does
while Finance is off: it marks the request a salary question and is refused
with `request_out_of_reach` unless that person reads salary questions
(migration `20261222220000`); so does the principal's "Ask" to whoever holds a
late salary question. Only a member of staff names a job: a family is refused
with `request_to` (`checkRequest()` says the same). Each
`request_recipients` row names its department (`department_id`) and the job
it was sent for (`job_id`), kept as written. A request to the office keeps
its kind `office`, now with the Office's `department_id`; one to any other
department has the kind `department`, the department's name and the job as
its label. `request_departments(school)` lists what a member of staff may
write to: switched on, someone on Rahat in it besides them, not the Office (which the
address book offers as "the office"). Among departments, parents write only
to the office; whom on the staff a parent may write to is the admin's setting,
and the office is always open to them (Harsh confirmed this on 5 Dec 2026,
audit F-081; [communication](communication.md), "Who may write to whom").

**Who reads it.** Everyone in the department today who is on Rahat
(`department_people_today()`), its asker, and the school's admin, who reads
and acts on every department's requests (`department_readers_today()`,
`my_departments_today()`; the owner, 21 November 2026: "Treat admin as the
all powerful who can view anything and do anything inside a school"). The
principal reads none they are not in.

Decided by Harsh on 5 Dec 2026 (audit F-041, F-026): the admin can see and
do everything in the school except a short list of exceptions, which may
grow. So far the admin does not change a child's personal details, which the
parents keep (audit F-025), and does not read a conversation between two
people (one colleague's note to another, say), a private diary or a chat with
Rahat, as built; the Rahat team opens
one of those only to fix a problem its person reports, and a school gets no
review of one on request. Nor does the admin open a Workspace document of a
colleague on the staff that she has not shared or sent to be issued (added by
Harsh on 8 Dec 2026, audit F-041; built, [documents](documents.md), "Who may
read what"). A
department's messages are within what the admin reads. Nor does the admin change a child's
personal details or record their health (built, migration `20261221200000`).

**Handling, with no button for it.** The owner decided on 21 November 2026
that nobody presses "Take it": Rahat notes who is handling an item from what
they do. The first to open it (`claim_request()`), answer it or say "I'll do
it" is handling it (and "I'll do it" stays with whoever is handling it, #948,
below), never its own asker, and the others are told who is ("Ms Kapoor is handling
this", in D4's words; screens never say "take" or "Not taken"). Its asker is
the member of staff who asked it, or, for a family's question to the office,
a parent of the child it is from: a clerk whose own child is at the school,
who writes from the parent side and opens it on the staff side, never
handles it. Opening it tells her who is handling it once someone is, and
says nothing while nobody is (`claim-line.ts` beside the conversation page). The head or the admin hands it to
someone else in the department, never to its asker
(`hand_request()`, hints `request_not_head`, `request_hand_to`). Whoever is
handling it, the head or the admin lets it go back to the others
(`release_request()`). To anyone who cannot read the department's work,
both answer only that it is not a department's request
(`request_not_department`): nothing shows whether it is open, and its row
is not held for them. Each step is in the ledger: `request.claimed`,
`request.handed`, `request.released` (with who or why).

**The clock** (`requests_upkeep()`). A request to a department that was
switched off moves to the department taking its work, and its asker is told
("Rahat moved this to Finance."). An item goes back to the others when
whoever is handling it is no longer in the department today (the admin
keeps what they opened), or is away for the whole of today and still away
on the day it is needed by, at once when it names no such day (the owner's
reading 2, 21 November 2026). A leave that starts the day after another
ends counts as one absence with it (`staff_away_until()`); one that starts
after a gap, a Sunday included, does not, so an item can wait until the
needed-by day itself before it goes back. Away for some periods only is at
school.

**The principal's counts** (`department_work_counts(school)`, for the admin
and the Principal kind): each switched-on department with how many requests
are open, how many nobody is handling yet, and since when the oldest has
waited. No name and no words. The tile that reads it is D7.

The tests are in `supabase/rls.integration.test.ts`, "work reaches a
department (20261121180000)", and the way back is
`supabase/reverse/20261121180000_work_reaches_departments.sql`.

## What is built: Messages for departments (D4, part one)

No database change. Messages (`app/[school]/messages`, words and rules in
`lib/requests/messages.ts`) shows a department's messages to everyone in it
and to the admin:

- **The list.** A line under the intro names the departments whose messages
  reach the person ("Messages to the office and Finance reach everyone in
  them. Whoever opens one first is handling it, and the others see who
  is."), from their places today (`readMyDepartments()` in
  `lib/requests/read.ts`, by the database's rule in `my_departments_today()`:
  a place whose days cover today, of someone who has joined and not left).
  Only departments switched on are named there: one switched off keeps its
  people, who still read what reached it before, but its new work goes
  elsewhere, and the clock moves its open items to the department taking
  its work at its next run, so only the closed ones stay with it. The admin's own line says they read every
  department's, and that opening one of a department they are not in does
  not make them the one handling it, answering it does. Three tabs: "All",
  "Nobody handling yet" (with how many, grouped by department under "Finance
  · 2") and "You're handling"; a head and the admin have a fourth (part
  two). An old "?view=not-taken" address opens All.
- **Each row** says where it went ("From Meera Iyer, to Finance", "To
  Finance, Payslips") and who is handling it: "Nobody handling yet", "You're
  handling this", "Ms Kapoor is handling this", and once closed "Handled by
  Ms Kapoor". A member of staff who asked a department sees who is handling
  it once someone is. Screens never say "take" or "taken".
- **Opening one** (`ClaimOnOpen`, `claim-line.ts`): for someone in the
  department, nobody handling it, it becomes theirs ("You're handling this
  for Finance."); anyone else in it is told who is, and may still write. The
  admin, opening one of a department they are not in, is told "Nobody in
  Finance is handling this yet. If you answer it, you're handling it.":
  opening it to look takes nothing from the department. Anyone else outside
  it who reads it is not told that answering makes it theirs, since it
  never does; once someone is handling it, they read who is, as a colleague
  does. A question a person's own family wrote from the parent side reads
  as theirs on the staff side, as `request_side_of_me()` says (#934): no
  admin's line, no claim, no Decline and no reply as the office, only who is
  handling it once someone is; their Messages, Waiting for you, bell and
  late work leave it out.
- **Waiting for you and the bell** (`lib/requests/news.ts`): one nobody is
  handling waits for everyone in the department today, and only for them,
  so the admin's bell rings for a department's message only in a department
  the admin is in; once someone is handling it, it waits for them alone,
  on its turn as any message does. The one exception: a family's "was at
  school" sent to the office (a Class with no Class teacher) waits for the
  admin as well, whoever is handling it, since only the admin of the two can
  mark the child present (#953; docs/communication.md, "Absence notes"). One handed to them waits for them
  whatever its turn (next section). The bar's message tools mark "your
  turn" the same way. Rahat prepares a reply
  to a department's question only for whoever is handling it. "For your
  information" follows the same line: how a department's message ended (its
  asker marked it done or took it back) is told to the people in the
  department today and to whoever was handling it when it ended, and not to
  the admin reading every department's from outside (the owner, 21 November
  2026, #950); its asker is told how it ended as before. A family's reason
  for an absence that reached the office (its Class has no Class teacher) is
  not such a line: the office's clerks cannot write the register note it
  proposes, so it is still told to everyone who reads the office's messages,
  the admin included.
- **New message** offers the school's other departments right after the
  office (`request_departments()`, `withDepartments()`), each with what it is
  for, and sends with `p_to_department_id`. Among departments, parents still
  write only to the office (audit F-081, above). The Rahat bar's
  `draft_message` offers the same departments (D8, below).
- On a conversation the admin reads as a department's, the "Making the
  change" panel no longer shows: it is for a colleague's message to the
  admin themselves (#935).

## What is built: the head's list, Hand to and Hand back (D4, part two)

It presses `hand_request()` and `release_request()` from 20261121180000.
Migration 20261121211000 records a hand-over, so it can wait for the
person it went to (Hand to, below).

- **Everything open.** A department's head today (the headship's own days,
  `headshipOn()`, as `heads_department_today()` reads them; `head` in
  `readMyDepartments()`) and the admin get a fourth tab on Messages,
  "Everything open": every open message to the departments they run,
  handled or not, grouped by department under "Finance · 3", the longest
  waiting first, each with how long it has waited since it reached the
  department ("Waiting 3 days", "Waiting 5 hours", "Waiting under an
  hour"). Someone who heads nothing never sees the tab, and
  "?view=open" opens All for them. Every list reads the open messages
  apart from the closed ones: every open one, however many (#960), and the
  newest 200 closed (`readRequests()`, #949), so closed ones never hide one
  that has waited long, and neither do more than 200 open ones, here, in
  "Nobody handling yet" and its count, on the home page and in the Rahat
  bar.
- **Hand to** (`HandingControls`, `handRequest()`): on a department's open
  message, its head and the admin choose someone in the department today
  and on Rahat (`readDepartmentPeopleToday()`, by
  `department_people_today()`'s rule), never themselves, its asker,
  whoever already has it or, on a family's message, a member of staff who
  is the child's own parent (`readConfirmedParentUsers()`, the link
  `hand_request()` reads), and press "Hand over". The page loads afresh and says who is
  handling it now. It shows in their Waiting for you and their bell,
  "Handed to you" and dated by the hand-over, even when the department had
  the last word, until they write on it: `hand_request()` stamps
  `request_recipients.handed_at` with the claim, the person's own line
  empties it (`request_messages_hand_answered`), and so does any other
  change of who is handling it, such as letting it go or the clock freeing
  it (`request_recipients_hand_stands`). A line from the head or a
  colleague after the hand-over ("Ms B will take this from here") leaves it
  waiting for them. Taking a message on by opening it records no
  hand-over, so a clerk who reopens her own answered message after leave is
  not asked to answer it again, and one who opens an answered message that
  went back to the others sees it wait only once the asker writes. Handing
  on is not writing: it does not move the seven quiet days, so a message
  handed on its last quiet day still closes when they run out unless
  someone writes. A head opening a message nobody is handling becomes the one
  handling it first, as anyone in the department does, and then hands it
  on.
- **Hand back** (`releaseRequest()`): whoever is handling it, its
  head and the admin put it back under "Nobody handling yet". Someone who
  has just opened one nobody was handling sees it at once, since opening it
  makes them the one handling it. The browser
  goes to that view instead of reloading the conversation, because opening
  a message nobody is handling would make the person handle it again; a
  note in the tab's session storage keeps `ClaimOnOpen` from claiming it in
  the moment before the page leaves (`released.ts`). The action does not
  redraw the page for the same reason.
- The database checks both again, and its refusals are said in words
  (`request_not_head`, `request_hand_to`, `request_not_yours`,
  `request_not_department`, `request_closed`).

## What is built: "I'll do it" goes with whoever is handling it (#948)

Migration `20261122050000_acceptance_follows_handler.sql`. Something to do
sent to a department is said "I'll do it" to by whoever is handling it, and
that promise is theirs alone. When the head hands it to someone else, or it
goes back to the others (Hand back, or the clock freeing it from
someone no longer in the department or away), the promise of the person who
stopped handling it is cleared (`request_recipients_a_acceptance_follows_handler`,
a trigger that runs before the row's guard), so the next person to handle it
is offered "I'll do it" afresh, and nobody's Waiting for you keeps "You said
you'd do it" for a task that is no longer theirs. While a colleague is
handling it, the others are not offered "I'll do it", and the database
refuses it too (`accept_request()`, hint `request_handled`: "A colleague is
handling this, so it's theirs to say they'll do it."). In the department, only
the one who said it reads "You said you'll do it."; the others read the name
of whoever is handling it ("Sunita Teacher Test said they'll do it.",
`acceptedLine()`). The guard (`request_recipients_guard()`) still keeps the
promise write-once otherwise: it may be cleared only on a department's row
and only when its maker is no longer the one handling it. The migration also
clears, once, any open promise already left behind by an earlier hand-over.

## What is built: being in a department carries its access (D5)

Migrations `20261122070000_departments_carry_access.sql` and, for Transport,
`20261223120000_transport_in_the_menu.sql`. Ms Kapoor (accounts
clerk) is in Finance, where she holds Payslips: being in Finance lets
her see every employee's salary and record each month's, as the Accounts kind
does, so she can answer the salary questions that reach her. The owner
decided this on 20 November 2026 ([decision 5](#what-the-owner-decided)), with
one exception the admin can make for one person: "Ms Kapoor joins Finance for
fee receipts but should not see salaries" (answer (a)).

- **What each department carries.** By Rahat's key, so a renamed one keeps
  it (`department_access_code()`; `DEPARTMENT_ACCESS` in
  `lib/school/departments.ts`, kept equal by a test): Finance "Look after
  salaries" (`pay.manage`), Medical "See and record children's health
  information" (`health.manage`), Transport "Keep transport"
  (`transport.manage`: the Transport pages, with every child's stop), Library
  "Keep the library" (`library.manage`, since migration `20261226180000`;
  [library](library.md)), and since
  26 December 2026 the Office "Admit children" (`pupils.admit`), all for the
  whole school. Every other department, the school's own included, carries
  nothing beyond reading its messages. Transport's came with
  the buses (22 December 2026), because the owner's decision 5 is for every
  department and the job of Transport in-charge "is like a responsibility that
  can be handed over to any employee of a school" (the owner, 22 December
  2026). At a school that does not use Rahat's transport it gives nothing
  yet (`schools_i_keep_transport()`); the page says so ahead of the day and
  keeps the box, so nobody comes to see every child's stop without the admin
  having been told. Library's waits the same way for Rahat's library
  (`schools_i_keep_library()`).
- **When it counts.** A place that covers today, in a department that is
  switched on, of someone who has joined and not left
  (`department_gives()`). A place from tomorrow gives nothing yet, and a
  department that is off gives nothing, since it does no work of its own
  while another takes it.
- **How the access rule reads it.** The rule's list of what the admin gave a
  person or took away (`my_abilities()`) also lists what a department gives
  them, as given for the whole school. Every reader of that list follows:
  `has_ability()` and `my_codes()`, so the side menu offers Salaries;
  `children_in_scope()`, `codes_for_child()` and `codes_for_section()`, so a
  child's page shows the health panel; `schools_i_pay()`, so payslips and the
  month's saves open; and `pay_office_today()`, so `pay_contact()` can name a
  Finance member.
- **The untick.** Each place has `carries_access`, true unless the admin
  unticks it. Unticked, the member still gets the department's work but not
  its records. Only what the department gave goes: a kind of account keeps
  granting what it grants (an Accounts clerk unticked in Finance still looks
  after salaries), and an ability the admin gave on the Staff page stays.
  The Office has no untick ([The Office](#the-office)).
- **Taken away still wins.** An ability the admin took away for the whole
  school on the Staff page is read first, as before, so a member whose
  "Look after salaries" was taken away there does not get it from Finance.
  The Office's work is the one exception: a take-away of "admit children"
  counts for nothing while the person is in the Office.
- **The Rahat bar knows it too (#967).** Asked to "take away Tarun's
  salaries" while Tarun's place in Finance gives them, the bar proposes the
  take-away card rather than saying his kind of account doesn't give that,
  and the card says "Their place in Finance gives it". It reads a place as
  `department_gives()` does (`placeGives()` in `lib/school/departments.ts`,
  which a database test compares with it), on the day the take-away starts
  or any later day, so a place that begins on 1 December counts. Its read of
  a person says "Looks after salaries through Finance", by the school's name
  for the department, or that the Staff page took it away; it says nothing
  of a place for the admin, who records no health information anywhere
  (audit F-003), or for someone who never signs in. `health.manage` shows
  health information too, and records it only from a place in Medical or
  Rahat's Medical kind (`schools_i_record_health()`); from a school's own
  kind or an ability of their own it only shows it. So asked to stop
  someone seeing it (`health.see`), the bar makes the card when their kind
  gives seeing it and names what lets them record it and what only shows
  it, which the card leaves as it is; when nothing else gives seeing it, it
  points the admin to taking away `health.manage` (where their kind or a
  place gives it), to ending an ability of their own, or to the last day
  that ability runs to (the bar and the Staff page end only one with no
  last day), and never answers that there is nothing. Asked again once
  seeing it is taken away, it says what still shows it. The card taking
  away what Medical gives names their kind or an ability of their own when
  either also lets them see it, never whose children that leaves: the
  database alone works that out from every take-away, first day and Class.
  A source is left unnamed only once a take-away with no last day already
  covers everything the card reaches. The Staff page does not say it yet.
- **Anyone in it, the principal included.** A place counts
  whoever holds it: a principal in Finance sees names and amounts. Whether a school's principal sees pay at all is that school's own
  choice, asked in its onboarding week (decided by Harsh on 5 Dec 2026,
  audit F-017). Today a school gives it to her with "See salaries" on her
  Staff page, which reads every payslip and records nothing (migration
  `20261223070000`), or with a place in Finance or "Look after salaries",
  which record too; every principal also sees,
  on her home page, how many staff were paid, never names or amounts. That is in line with the owner's rule that the admin can see anything
  inside the school (21 November 2026), and since #1051 the admin looks
  after salaries and records health information without a place too
  (`admin_holds()`; [staff-kinds](staff-kinds.md)). The admin is never in
  Finance ([one operations department](#one-operations-department-for-each-person)),
  so a salary question reaches them only when nobody looks after salaries by
  a kind, an ability or a place in Finance (`pay_office_today()`,
  `pay_contact()`).

**On the Departments page.** Finance's, Medical's, Transport's and Library's cards say,
after the line on their messages: "Being in Finance also lets a person see and record
every employee's salary, unless you untick it for them below." (Medical: "see
and record every child's health information"; Transport: "look after the
school's buses and see every child's stop"; Library: "keep the library: give,
renew and take back its books"); while the department is off:
"Once Finance is switched on, being in it lets a person…", and at a school
that does not use Rahat's transport yet: "Once the school uses Rahat's
transport, being in Transport lets a person…". Before the admin
puts someone in, under the picker: "Joining Finance lets Ms Kapoor see and
record every employee's salary." (or "Once Finance is switched on…"), for
someone who can sign in; for someone the Staff page took that access away
from: "Joining Finance won't let Ms Kapoor see and record every employee's
salary: that was taken away on their Staff page." The plan's line
said "see every employee's salary"; the page adds "and record", because a
place in Finance lets a person record each month's pay too. Each member's row who can sign in has a box, "Sees salaries",
"Sees health information", "Sees bus lists" or "Sees library books", ticked while their place carries it, saved as it
is pressed (`setDepartmentAccess()` in `app/actions/setup-departments.ts`,
which writes `department.access_set` to the events ledger). Unticked, the
row says "no salaries through Finance"; when the Staff page took the same
access away from them, the row says "salaries taken away on their Staff
page".

Only the admin ticks or unticks a place: the column is written under the
members' rules, which only the admin passes. The tests are in
`supabase/rls.integration.test.ts`, "being in Finance or Medical carries its
access (20261122070000)" and "being in Transport lets a person look after the
buses", and the ways back are
`supabase/reverse/20261122070000_departments_carry_access.sql` and
`supabase/reverse/20261223120000_transport_in_the_menu.sql`.

The admin reads every child's health information and every payslip, without
a place in Medical or Finance, under the owner's rule of 21 November 2026 that
the admin can do anything inside their school. Decided by Harsh on 5 Dec 2026
(audit F-003): the admin sees every child's health information but does not
record it; the parents keep it, with the staff of the medical room (a teacher,
the nurse or the doctor). Built (migration `20261221200000`): only Rahat's own Medical kind and a
place in Medical that carries its access record it (`schools_i_record_health()`).
The admin, the principal, teachers and the counsellor read it with the
see-only tick `health.see` (migration `20261222040000`).
Not built yet: the parents' own screen.

## What is built: salary questions go to Finance (D6)

Migration `20261122080000_pay_goes_to_finance.sql`. Mrs Sharma presses "I
have not received it" under her October payslip. While the school has
Finance switched on and someone in it today besides her looks after
salaries, it goes to Finance, the department, by the school's name for it
("This goes to Accounts office, who look after salaries at your school."),
with Rahat's named job "payslips", which makes it a salary question
(`requests.about_pay`, kept as sent). Only those in Finance who look after
salaries today (`pay_office_today()`), and the admin, read it, open it,
answer it, are handed it or are reminded when it is late: Mr Bose, in Finance
with his payslip view taken off, never sees it, though he still reads
Finance's other messages (audit F-129, Harsh's pick (b) on 5 December 2026;
migration `20261222060000_salary_questions_reach_only_who_sees_payslips.sql`,
`reads_salary_questions_today()`). Ms Kapoor, who holds Finance's Payslips
job, has it already when she is the one holder at work that day who can see
payslips; otherwise it waits for everyone in Finance who can, and whoever
opens it first is handling it. If Ms Kapoor leaves Finance, is away past its
day or stops looking after salaries, it goes back to the others in Finance
who can, not to the admissions office (#860; reason `no_pay_view` for the
last). If the admin switches Finance off while it is open, it moves to the
department that takes Finance's work, the Office unless they chose another,
like any other request (#971), where again only those who look after
salaries, and the admin, read it. Wherever it waits, once nobody there
besides Mrs Sharma looks after salaries (that department has nobody who
does, or Ms Kapoor was the last and her view was taken off), the clock moves
it to the one person Rahat names for pay, as a question sent then would have
gone: who recorded the school's latest pay save, if they still look after
salaries, else anyone who does, else the admin (`salary_question_contact()`;
reason `no_pay_view`), with Rahat's line. "Hand to" offers only those
`hand_request()` takes, from the database (`request_hand_to_today()`), so a
salary question is never offered to Mr Bose. It is needed by the first
school day on or after the day Mrs Sharma sends it, a day Rahat sets
(`salary_question_needed_by()`), so once nobody has dealt with it, it climbs
like any late work: whoever has it is reminded, then the one above who looks
after salaries (Finance's head while she can see payslips, else the admin),
then the principal, who sees one item, Mrs Sharma's name and its title,
never its words (audit F-034, Harsh's pick (b) on 5 December 2026; migration
`20261222220000_late_salary_questions_climb_to_the_principal.sql`;
[communication](communication.md), "Late work moves up the line"). One she
sent to Mr Arun alone while Finance was off is his only while he looks after
salaries: once the admin takes his salary work away he stops reading it,
and the clock moves it, or one he leaves behind when he leaves the school,
to Finance while it is on and someone in it besides her looks after
salaries (to Ms Kapoor at once when she is the one Payslips holder at work),
else to the one person Rahat names for pay, else the admin (#1561, #860;
migration
`20261225100000_a_salary_question_moves_when_salary_work_is_taken_away.sql`). Mr Bose is
never reminded or shown it.

A place in Finance whose salaries the admin unticked, or took away on the
Staff page (D5), does not count: the owner wants a salary question always to
reach someone who can see payslips (decision 19 of
[capability 6's plan](adapting-plan.md)). `pay_finance_route(school)` says
where it goes, for the school's own staff: Finance, by its name, while it is
on and someone in it today besides the asker is among those who look after
salaries (`pay_office_today()`); and `to_payslips`, whether every Payslips
holder `send_request()` could hand it to today can see payslips. It gives
back nothing else, never who looks after salaries. Since `20261222060000`
the page always sends for the Payslips job and no longer reads
`to_payslips`: `send_request()` itself passes over a holder who cannot see
payslips, and refuses a salary question (`request_nobody`) where nobody
besides the asker can.

Otherwise, while Finance is off or has nobody besides the person asking who
can see payslips, it goes to one person who looks after salaries, as before
(`pay_contact()`). That is
only a guard: the owner wants no school to go live with nobody to handle
finance, so onboarding makes sure Finance is switched on with someone in it
who can sign in (22 November 2026; decision 19 of
[capability 6's plan](adapting-plan.md)). Requests already
open with one person stay with them. `app/actions/pay-ask.ts` decides,
through `pay_finance_route()`; the request names the job through `toJob` in
`lib/requests/compose.ts` (`send_request()`'s `p_to_job`, migration
`20261121180000`). [Salaries](pay.md), "Not received", has the
screen's words. The tests are in `supabase/rls.integration.test.ts`, "a
salary question goes to Finance only while someone there can see payslips
(20261122080000)" and, for F-129 and F-034, the cases of "work reaches a
department" and "late work moves up the line" marked 20261222060000 and
20261222220000; the ways back are
`supabase/reverse/20261122080000_pay_goes_to_finance.sql`,
`supabase/reverse/20261222060000_salary_questions_reach_only_who_sees_payslips.sql`
and `supabase/reverse/20261222220000_late_salary_questions_climb_to_the_principal.sql`.

## What is built: a notice to a department, and the principal's tile (D7)

**A staff notice to a department.** The principal writes "Salary slips change
in December" to Finance. Write a notice offers "A department" among the staff
groups, then "Which department?" (Everyone in it today.), and the notice
reaches everyone in Finance that day: their places cover today, they can sign
in, and they have joined and not yet left (`department_people_today()`). The
sender is never their own recipient, as with every notice. Migration
`20261122090000_notice_to_a_department.sql`:

- `notices.audience` may be `staff_department`, and `notices.department_id`
  keeps which department (null for every other audience). The words the
  people reached see are the department's name on the day, in
  `audience_label`, so a later rename leaves a sent notice as it was.
  `notices_guard()` lets `department_id` go empty, as the other references
  do, so removing a department one day empties it (the foreign key's
  `set null`) and the notice keeps its words; it never changes to another.
- `notice_audiences()` offers a department that is switched on and has
  someone in it on Rahat today besides the person. It offers every such
  department to whoever leads all staff (the admin, and the Principal kind
  when not an in-charge of only some Classes, `notice_leads_all_staff()`),
  and its own department to a head whose place and headship both cover
  today. Nobody else is offered one: a plain member, a clerk or a teacher
  writes to a department through Messages instead (D3).
- `audience_staff()` reads a department as everyone in it today,
  `notice_audience_label()` names it, and `notice_people()`, `send_notice()`,
  `send_notice_carrying()` (a Rahat document as its template) and
  `remind_notice()` treat it as any staff group.
- Meetings are unchanged: `meeting_audiences()` keeps only the families'
  audiences of that list, so a meeting cannot yet invite a department.

The app: `lib/notices/compose.ts` (the audience, its words and its label),
the form (`app/[school]/notices/new/NoticeForm.tsx`), a sent notice's own
page and "Withdraw & edit" (`app/[school]/notices/read.ts`, which reads
the department back, so the corrected notice starts with it chosen), the reminder count (`lib/notices/reminder.ts`), a template
(`lib/documents/notice-templates.ts`), and the Rahat bar's `draft_notice`
(`lib/agent/tools/notices.ts`), which offers the departments the person may
write to by name. The tests are in `supabase/rls.integration.test.ts`, "a
staff notice to a department (20261122090000)", and the way back is
`supabase/reverse/20261122090000_notice_to_a_department.sql`.

**The principal's tile.** Under "Your school at a glance" on the home page,
the principal sees "Departments": how many messages are open in all the
departments together, large, and one line for each switched-on department,
in the school's order: "Office: 3 open, the oldest for 2 days", "Finance: 1
open, since today", "Library: nothing open". Whole days are counted in
India's time from when the oldest open message reached the department.
Numbers only: no name and no word of any message, and nothing from a
department reaches the principal item by item. The counts come from
`department_work_counts()` (D3), which answers only the admin and the
Principal kind; the tile is the principal's, as the database counts them
(`schools_i_principal()`), and the admin's, like the other tiles (Harsh, 13 December 2026). A failed read says so on
the tile. The code is `lib/school/departments-tile.ts`, with its tests beside
it, and `app/[school]/page.tsx`.

**"The office today".** Someone in the Office department today, while it is
on, sees one box on their home page, above "Waiting for you" and under "Your school at a glance"
when the person has it (the office and Accounts plan,
A1, 2 December 2026): each family's open message to the Office as its own
line, its title and who wrote ("Fee receipt for Aarav · From Sunita
Mehta"), opening that message in Messages. Beside a message a colleague is
handling the line says "Mrs Das is handling it" ("You're handling it" beside
Mrs Gupta's own, "A colleague is handling it" if the name cannot be read); a
message nobody is handling stays in the list as still to do, ahead of the
others and the longest waiting first, and a closed one leaves it (opening a
message in Messages claims it, as it always did). The box lists the first
eight; when more wait, a last line "and 4 more messages" opens Messages, so a
term-end rush never turns the home page into a long list. The narrowed "Nobody
handling yet" view of Messages
(`?view=waiting&from=families&to=` the Office's id, with "Show unhandled"
back to the whole view) is no longer linked from the home
page and stays at its address. After the messages come "2 applications to
decide" for whoever admits children, as "Waiting for you" counts them, one
line for each certificate a family asked for that is still to be made
("Bonafide certificate for Zoya Khan · Asked by Imran Khan", opening it on
the child's record; eight, then "and 2 more certificates", opening "Waiting
for you"; [documents](documents.md)), and
"Riya Sharma joins 5-A on Monday 7
December" for each child whose first place at the school begins in the next
seven days ("tomorrow" for the next day), opening the record, read page by
page so the week before a session, when every promotion starts too, is read
whole. An admin who is in the Office reads the same applications and
certificates as the clerk beside them (#1867), and every certificate rather
than eight, because "Waiting for you" asks the admin for that work only while
nobody else in the Office can do it. Only what
reached the office is counted: a parent's simple question is answered by
Rahat from what the parent can already see and never becomes a message (the
owner, 2 December 2026). Everything is read under the person's own sign-in.
With nothing waiting it says "Nothing is waiting for the office right now.",
and a failed read says so in the box. The code is `lib/school/office-today.ts`
(the counting and the words, with its tests beside it) and
`app/[school]/office-today-read.ts`.

Decided by Harsh on 5 Dec 2026 (audit F-170, built 8 December 2026): no
screen says "taken" or "not taken"; an item shows who is handling it, and one
nobody is handling stays in the list as still to do. Handlers' names are read
from `staff` under the person's own sign-in (`readHandlerNames` in
`app/[school]/office-today-read.ts`).

## What is built: departments in the Rahat bar (D8)

"Who handles payslips?" is answered for every member of staff
(`school_departments`, `lib/agent/tools/setup-departments.ts`): each work
department by the school's name with what it is for, whether it is on, who is
in it today, its head, its named jobs with who holds each (Payslips' holder
first), where an off department's work goes, where the person's own salary
question goes (`pay_finance_route()`, the same answer "I have not received
it" acts on), and the subject departments with their heads. It reads the
Departments page's own `readDepartmentsPage()` under the person's sign-in,
which row-level security lets every member of the school's staff read; the
admin also reads each place's days, who joins later, whose access is
unticked, and what switching an off department on needs. Everyone else is
told, in a department's answer and in a person's, that being in Finance,
Medical or Transport gives its access except to anyone the admin unticks it for, without
the names, so the bar does not say whether a particular member has it,
and that everyone in the Office admits children.

The admin sets departments up by card, each the page's own action
(`app/actions/setup-departments.ts`) once Approve is pressed:
`change_department` (add one of the school's own, rename or change what it is
for, switch on, switch off into a switched-on department, or send an off
one's work elsewhere), `change_department_member` (put someone in from a day,
end a place on its last day, remove a place that begins today or later, make
or end a head, untick or tick a place's access in Finance, Medical or
Transport) and
`change_department_job` (add, rename, stop, give, take back). The fourteen
cards are in `lib/agent/changes/setup-departments.ts`, and how each is carried
out in `setup-departments-run.ts`. Before any card the tool says what the
database would refuse, by the same rules: a switched-on department left with
nobody who can sign in on some day (`firstEmptyDay()`), a second head, the
Office switched off, a department switched off into one that is off or whose
own work comes to it, a place that began before today removed, Rahat's
Payslips stopped. Approve carries a card out only while what it showed still
stands (the name, whether it is on, the place's days, the head, the tick, and
for a removal the head and named jobs the card named, which go with the place).
Undo takes out a person put in from today on while their place stands as the
card made it, names a department or a job back, puts an access tick back, and
takes back a job given; nothing about a department is deleted, and places,
heads and switching count at once, so the other cards have no Undo and say how
to put it right.

`draft_message` writes to one of the school's other departments as New
message does (`request_departments()`, sent with `toDepartmentId`): matched
by its name, its whole name before "the office", and never by what it is for;
the card says that everyone in it can read it and whoever opens it first is
handling it. The tests are `lib/agent/tools/setup-departments.test.ts`,
`lib/agent/changes/setup-departments.test.ts` and the department cases in
`lib/agent/tools/requests.test.ts`.

D8 was walked through on the owner's Mac on 23 November 2026, on a local
production build, as a teacher, the admin, a Finance member and the
principal: fourteen questions to the bar, every card and refusal as built, a
teacher's message reaching Finance's "Nobody handling yet". It found one
fault, fixed before merging: the bar told the principal that being in
Finance let both its members see salaries, without the admin's unticking
(the paragraph on what everyone else is told, above).

## What the owner decided

Departments were agreed with the owner on 20 November 2026, in the planning
discussion that followed the progress review, as one of two pieces of
groundwork built before the next type of user
([the build plan](build-plan.md), decision 14; the other is
[the re-check](recheck.md)). His words: "Disturbing the principal regarding
one teacher's pay is really not what I want. I would rather have just the
finance department handle this." The plan that held the design, the
groundwork plan, was deleted once its last pull request merged; what lasts of
it is here.

The decisions, answered by number in the project chat on 20 November 2026.
They are not reopened.

| # | Decision | The owner's words |
| --- | --- | --- |
| 1 | A department is a team the admin sets up. Any member of staff can be in it, and one person can be in several | "1. a". His own description: "another subcategory under which we can place multiple users, and they would have a bunch of common responsibilities, such as ... a finance department, HR, a medical department, or a sports department" |
| 2 | Every school starts with Finance, HR, Office, Medical, Sports, Exam cell, Transport, Library and IT. Estate is not on the list. The admin creates, renames, switches off and staffs every department, and this is set up when a school is onboarded | "I agree with finance, HR, office, medical, and sports ... I also agree with transport, library, and IT ... this should be something that is configurable through the admin account." The Exam cell (the staff who run exams: the exam timetable, invigilation, question papers and result sheets) stayed on the list after it was explained to him |
| 3 | Work reaches a department's shared inbox: everyone in it sees it, the first to open it takes it, and the others see who has it. Inside a department the admin can also set a hierarchy: an optional head, and named jobs such as a "Payslips" person in Finance | "Yes, I agree with your recommendation, which is option A, but we should also have the option to set the hierarchy within the departments as well. For example, there could be a finance department head, or there could be a person specifically in finance that handles the payslips for all the teachers" |
| 4 | A department with nobody in it must never happen. Rahat is designed so that it cannot | "This should never be a case, and I wanted to make sure it never is." |
| 5 | Being in a department carries the access its work needs, unless a school wants otherwise | "Yes, until a school specifically wants ... certain people to see certain something" |
| 6 | A department may have a head | "we should have an option to have a department head" |
| 7 | Subject departments (Hindi, Science) are departments too, filled automatically from who teaches what, as staff notices already are | "7. a" |
| With these | The principal sees a department as counts only. A salary question goes to Finance and never to the principal | The owner's message that opened the discussion, quoted above |

Decision 1 no longer holds for the Office, Finance, HR and IT: since 26
December 2026 a person is in only one of them, and a teacher in none
([one operations department](#one-operations-department-for-each-person)).

Later answers that changed how these were built are beside what they changed,
above: no "take it" button (21 November 2026), the admin reading every
department's requests (21 November 2026), and no school going live with
nobody to handle finance (22 November 2026; decision 19 of
[capability 6's plan](adapting-plan.md)).

Harsh's answers in the audit of 5 December 2026 add two points:

- The Office is always on and can be renamed; it is the one department the
  admin cannot switch off (audit F-166, as built).
- A salary question goes to Finance, never to the principal as such (a
  principal with a place in Finance gets it as one of Finance); once it is
  late it climbs to her as one item, like any late work (audit F-034;
  [communication](communication.md), "Late work moves up the line"). Built
  in migration `20261222220000`: "Not received" is needed by the first
  school day on or after the day it is sent, so it turns late, and it stays
  open until it is done rather than closing after seven quiet days.

What departments do not change: Substitution in Charge (15 November 2026) and
Leave approver (17 November 2026; [leave](leave.md)) stay responsibilities
given to named people. A leave application still goes to the person's Leave
approver, who since 22 December 2026 may hold departments as well as Classes:
a Leave approver for Finance approves the leave of Finance's members while
Finance is switched on (audit F-059; [leave](leave.md), "Who approves").

### Readings taken

Where the owner's answers left a detail open, the plan took the reading
below, and each is built as it reads.

- The admin, and nobody else, sets up departments, in School set-up and
  through the Rahat bar by card. A head runs the department's inbox but does
  not add or remove members.
- A new school starts with the Office switched on, holding its admin, and
  the other eight ready to switch on as the admin names their first member.
  The admin adds each clerk to the Office (audit F-167, 5 December 2026,
  in place of the reading that put whoever admits children in it). Onboarding ([capability 6](adapting-plan.md)) asks
  the school who is in each.
- Named jobs the admin adds in the school's own words are labels a colleague
  can see ("Ms Kapoor: Fee receipts"). Only the named jobs Rahat ships change
  where work goes, because routing by a free-typed label would be a guess.
- Among departments, parents write to the Office, as before departments;
  whom on the staff they may write to is the admin's setting, and the office
  is always open (audit F-081). Other departments reach
  a family only when a flow built for that department says so (Medical telling
  a parent a child is unwell, when that user is built).
- Every member of staff can see which departments exist and who is in them,
  as they can see who holds a responsibility.
- The principal's tile shows work departments. Subject departments get a line
  only once work is routed to them.
- Taken while building D3 (the owner agreed reading 2, and said readings 3 to
  8 stand unless he says otherwise, 21 November 2026): the admin reads and
  acts on every department's requests, the office's included, because the
  admin is "the all powerful who can view anything and do anything inside a
  school" (his wider rule for the admin, beyond departments, is later work);
  an item goes back to the others when whoever is handling it is away past
  the day it is needed by, or at once when it names no such day; a salary
  question is already with the Payslips holder only when exactly one holder
  is at work that day; the counts are read by the principal and the admin;
  a department is offered in the picker only while it is on with someone on
  Rahat in it; only someone who can sign in keeps a department staffed
  (#901), including when their kind of account changes; and requests already
  open with one person about a salary are not moved to Finance while that
  person still looks after salaries (once they stop or leave, the clock
  moves it by the order a new one follows, Finance first: #1561, #860).

### Sources

- The owner's messages in the project chat on 20 November 2026 (17:30, 17:45
  and 17:55 UTC), and the homework prepared for that discussion (the project's
  files, `progress/next-plan-homework-20-nov.md`).
- Issues #860 (a salary question reaching one person, and moved to the
  admissions office when that person left) and #310 (a member of staff
  reading a parent's link to a child the parent had denied), which went in
  ahead of departments because they widen who reads what (migration
  `20261120210000_staff_do_not_read_denied_links.sql`).
- How others send work to a team: help desks route a ticket to a group and
  any agent in it picks it up (Freshdesk and Zendesk groups); Microsoft 365
  has shared mailboxes a team owns together; school ERPs such as Fedena keep
  employee departments for records and payroll, not for routing
  (fedena.com/feature-tour, read 20 November 2026).

## Not built yet

- **The admin's exceptions.** The admin already sees everything in the
  school without a place: every department's messages, every child's health
  information and, since #1051, every payslip (Harsh confirmed the pay on
  5 Dec 2026, audit F-016). Harsh's list of what the admin does not do (audit
  F-041, F-003, F-025; "Who reads it", above) is built only in part: the
  admin already opens no conversation between two people, diary, chat with
  Rahat or unshared Workspace document of a colleague, and since migration
  `20261221200000` changes no child's personal details and records no health
  information.
- **A meeting cannot invite a department** yet: meetings keep only the
  families' audiences (D7, above).
