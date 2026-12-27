---
purpose: Staff leave as built, group 2's leave flow. The school's leave types and each person's days, applying and approving, the Leave approver, same-day emergency leave, its one paid-or-unpaid decision and the admin's correction of it, a training she chose decided paid or unpaid, coming back early and saying so ahead, who reads and writes each, the school-day count, the Rahat bar's leave tools, the plan for a long leave and applying it, the owner's decisions and what is still to build
read_when: Changing leave_types, leave_staff_days, staff_leaves, leave_emergencies or their functions (change_leave_last_day() among them), the Leave approver, how a same-day absence becomes leave or is decided paid or unpaid, how leave feeds staff_absences, school_open_on() or lib/calendar/days.ts, days without pay, or any leave screen, the Rahat bar's leave tools the plan for a long leave or applying it (leave_plan_changes, apply_long_leave_plan()), Rahat's kept plan (long_leave_plans), the leave year or the long-leave length (leave_year_rules, set_leave_year(), long_leave_plan_days), whether the holidays inside one leave count (leave_holiday_rules, set_leave_holidays(), leave_day_counts())
kind: living
verified: 2026-12-27 at 58d871c1
---
# Staff leave

Mrs Sharma, Class teacher of 3-A, needs Thursday and Friday off for her
sister's wedding. Today she writes a paper application or a WhatsApp to the
vice principal, does not know how many casual leaves she has left, and the vice
principal counts them in a register. With Rahat she sees "Casual leave: 7 of 12
days left", applies, and whoever approves her leave taps Approve. From that
moment she is away on those days, so her lessons come up for cover exactly as
if she had said "I can't come today" (`docs/timetable.md`).

On a morning she wakes up with a fever she says "I can't come today", as
before. Rahat counts that day as leave by itself: Casual first, then Medical,
and leave without pay once her paid days are used up. Nobody applies; the
day counts as paid leave at once, and whoever approves her leave may decide
once, within 14 days, that it is without pay (since 20 November 2026;
confirmed by Harsh on 5 Dec 2026, audit F-057).

## The owner's decisions

Planned with the owner on 17 November 2026, six questions and two follow-ups:

1. Approving leave is a responsibility the admin gives to anyone, "Leave
   approver", for some Classes or the whole school, like the Arrangement
   in-charge ("she asks the vice principal or sometimes the headmistress").
   Decided by Harsh on 5 Dec 2026 (audit F-059): it is an add-on responsibility any
   employee can hold, and a school may have one approver for everyone or
   several, such as one for the teachers, one for Finance and one for
   Accounts, settled with each school in its onboarding week. Built since
   22 December 2026 (migration 20261222180000): a Leave approver holds some
   Classes, some departments, both, or the whole school ("Who approves").
2. Rahat keeps track of the days each person has left of their paid leave.
3. A same-day sick call is an emergency that comes off paid leave by itself;
   once paid leave is used up it is leave without pay. No application.
   (Changed on 20 November 2026: whoever approves her leave now decides once
   whether it stays paid. "Same-day emergency leave" below. Confirmed by
   Harsh on 5 Dec 2026, audit F-057.)
4. The whole staff sees who is on leave or not present.
5. Maternity and paternity leave have their own days apart from paid leave.
   How many days each kind gives is each school's own, told in its
   onboarding week (decided by Harsh on 5 Dec 2026, audit F-277;
   [Leave types](#leave-types)).
   Rahat helps plan how her work is shared out and suggests schedules. When no
   other teacher of a subject can take her lessons, Rahat says so and the
   school decides: it suggests no temporary teacher (Harsh, 22 Dec 2026).
6. Parents tell the school of a child's leave through Rahat, ahead or on the
   day, with no approval ([children-leave.md](children-leave.md)).

Follow-ups, "I'll go with your recommendation":

- **A (a).** Colleagues see names and dates only. The kind of leave and her
  note stay with her approvers, the principal and the admin. Accounts sees
  each person's days without pay for a month.
- **B (c).** The plan for a long leave is built by rules first. A Claude model
  joins later, only once it is named, discussed with the owner and tested.
  Decided by Harsh on 5 Dec 2026 (audit F-279), in place of "rules first": the plan
  needs an AI model, because it has to weigh her responsibilities and the
  exams, assignments and events coming up, which matching timetables alone
  cannot do; it still only suggests. Built and switched on ("Rahat's own
  plan", [The plan for a long leave](#the-plan-for-a-long-leave)): Harsh
  picked Opus 5.5 from its test results on 22 December 2026, and the plan
  built by rules shows while Rahat writes and when it cannot.
  Rahat only suggests the school's schedule changes, to her Leave approver and
  the Substitution in Charge, and nothing is applied without their tap.

Same-day emergency leave, 20 November 2026 (#897, #895; replacing part of
decision 3): leave is approved beforehand, never for a day already passed
(#892). A same-day absence is an emergency with a reason (a pick of Unwell or
medical, Family emergency or Other emergency, and a line of her words). It
waits for nobody: she is away at once and cover starts at once. Whoever
approves her leave reads the reason and decides once: paid leave, or leave
without pay. Decided by Harsh on 5 Dec 2026 (audit F-058), in place of "never
changed": a genuine mistake is corrected by the admin, and her paid days are
given back. Built by migration 20261209150000 (D-2): the admin's "Correct"
on School set-up › Leave, in either direction and at any time ("Same-day
emergency leave" below). Until someone decides, and if nobody does, it
counts as paid. "Can't come" drops Personal, Training and School duty as
same-day reasons, and Apply on the Leave page for today is sent the same way.
Readings he confirmed at 22:56Z: her words are read only by her approvers,
the principal and the admin; with no paid days left there is nothing to
decide; the Substitution in Charge marking her absent (she phoned) brings the
same decision; and it is decided within 14 days of the absence's last day.
Someone nobody approves leave for (the principal) may end her own leave at
any time, also once cover is arranged, and the covers are called off.

On 21 November 2026 the owner decided how someone comes back early from a
long leave, in place of the Substitution in Charge ending the plan with one
button: "she has to report back through rahat (add an option to edit one's
leave and hence making the school and rahat aware about it)". So she changes
her own leave, and that one change does the rest: the leave is shortened,
what Apply handed over comes back to her from her first day back, and her
colleagues, her approver and the in-charge are told; nobody presses a second
time. Both halves are built: an early ending gives back what Apply handed
over ("The plan for a long leave", "Coming back early"), and she names an
earlier last day ahead of time with "Shorten leave" ("One leave",
`change_leave_last_day()`; "The Leave page"). It is built on these readings
of his words, which stand unless he says otherwise:
the change is to an earlier last day only, and a longer leave is a new
application; coming back early needs nobody's approval; whoever approves her
leave may make the change for her; said ahead, it is never refused because
substitutions are arranged, since they are for days she will be at school,
and each substitute is told.

Settled before planning: leave is built after salaries; approved leave feeds
`staff_absences` (the timetable's decision 4a); "What's happening in school"
shows who is on leave (notices, decision 2a); parents are not told about a
teacher's cover (6a); Rahat calculates no pay.

Readings taken where the owner did not say (reversible): several Leave
approvers may hold the same person, and the first to decide settles it; with
nobody holding it the principal approves; a sick day comes off the paid types
in the school's order (Casual first); only an absence reported for the same
day is a sick day (her own for a later day is planned, and goes as an
application from "Can't come"; training and school duty ahead go as
Duty leave, which counts against nothing); training and school duty on the
day are not leave; a sick
day counts what she missed: every period of the day's bell times is a whole
day and some periods are half a day, however many reports make them up and
whichever was taken back, a period counting when it began before she came
back; half a day left of a type is kept for a later half day; from an approved
leave, back before the day's first period, that day does not count, and back
after it, it does; maternity leave is 182 days each time,
counted every day; school days are those of the school as a whole; no
"sandwich" rule (a holiday between two days of leave is not counted).

Decided by Harsh on 5 Dec 2026, in place of some of these readings:

- Whether anyone approves the principal's own leave is each school's choice,
  settled in its onboarding week: in some schools she reports to someone
  above her, in others she takes leave when she needs it (audit F-056). A
  school whose principal reports to someone gives that person Leave approver
  for the whole school, who then approves hers; otherwise her leave is
  approved at once, unless someone holds Leave approver for a Class she
  works in, who then approves it (`leave_approvers()`).
- Training or a workshop the school sends her to is applied for ahead as
  Duty leave, which costs no leave days; one she chooses for herself is an
  ordinary application she marks "Training", which whoever approves her leave
  decides: "Paid leave" approves it as she applied, off her paid leave days,
  as an emergency's paid answer does, and "Unpaid leave" approves it as
  Leave without pay (audit F-178; migration 20261209160000).
- The kinds of leave and their days are each school's own, told in its
  onboarding week; the six kinds below are only what a new school starts
  with (audit F-277).
- Whether a holiday between two days of leave counts (the "sandwich" rule),
  when the leave year runs, and how long a leave must be to get a plan are
  each school's own choice (audit F-278). The admin sets the leave year and
  the long leave on School set-up > Leave (migration 20261209183000, below),
  and whether the holidays inside one leave count (migration
  20261221160000, "Holidays inside one leave" below).

## Leave types

`leave_types`: the school's own list, seeded in every school and in every new
school (`seed_default_leave_types()`, called from the schools trigger):

| Type | Paid | Days | Counted on | A sick day takes it |
| --- | --- | --- | --- | --- |
| Casual leave | yes | 12 a year | school days | first |
| Medical leave | yes | 10 a year | school days | second |
| Maternity leave | yes | 182 each time | every day | no |
| Paternity leave | yes | 15 each time | every day | no |
| Duty leave | yes | counts against nothing | school days | no |
| Leave without pay | no | counts against nothing | school days | when no paid day is left |

Each type is paid or not; has so many days a leave year (`year`), so many each
time (`each_time`) or none (`none`); counts school days or every day; and may
have a place in the order a sick day is taken from (`emergency_order`, paid
yearly types only). Rahat's own keep a `built_in_key`, so a renamed one is
still known; the school's own have none. A type is never deleted: retired, it
takes no new leave and keeps the leave on record. Leave without pay is always
there and never retired.

Every member of staff reads the list. The admin writes it directly (insert and
update, with the grants naming the columns they may set); `built_in_key` and
the school are never theirs to set.

`leave_staff_days`: one person's days of one yearly type for one leave year, in place
of the type's (a teacher who joined in October), and the days they took that
year before the school used Rahat. Read by the person and the admin; written
only by `set_leave_staff_days()`.

The leave year is each school's own choice (Harsh, 5 Dec 2026, audit F-278;
migration 20261209183000). `leave_year_rules` holds the admin's choices, each
from a day: the month leave years begin in (1 to 12), or none for the academic
sessions. A school with no row counts by its academic sessions: a leave year
runs from a session's first day to the day before the next one's, so a break
belongs to the year before it; a year no session is dated for yet begins on the
same day of the year, and only a school with no session at all counts April to
March (`leave_session_year_start()`, `leave_session_year_end()`; 20261225160000,
Harsh, 22 December 2026). `leave_year_start()` and `leave_year_end()` take
the rule in force on a day, and a year never runs past the day the next rule
begins. Every member of staff reads the rules; only `set_leave_year()` writes
them, for the admin alone (`leave_not_yours`), recording `leave_year.set`.
A month still waiting follows a session recorded or re-dated afterwards that
leaves less than six months between the start of the sessions' own year and the
waiting day: the change then holds from that year's first day, one short year,
and the days saved stay with the leave year that holds the day that waited (the
trigger `leave_year_change_follows_session`). A year that had already begun when
the change was made is never moved, and renaming a session moves nothing.

- **Before any leave is counted** (no leave, other than withdrawn,
  declined or cancelled, ending on or after the current year's start or the
  new rule's, a leave ended early counting to the day before she came back,
  and nobody's own days for such a year), the new year holds at once: Mrs Rao
  sets January before the school starts, and Mrs Sharma's Casual days start
  again on Fri 1 Jan 2027.
- **Once leave is counted**, this leave year stays as it is and the new rule
  begins the day after it ends, or after the leave year of the last leave
  already applied for (or anyone's own days set for a later year), when that
  is later: Mrs Sharma's Casual leave approved for May 2027 keeps the year and
  the 12 days it was counted in, a change already waiting included. The
  stretch until the new rule's first start is one short leave year: from
  1 April 2027 to 31 December 2027 under January, with each yearly kind's
  days in proportion, rounded to the half day (9 of Casual's 12, 7.5 of
  Medical's 10; `leave_year_allowance()`; a person's own days for that year
  are taken as set). The admin's page shows the change waiting and the short
  year in words.
- **Choosing the rule in force again** takes back a change still waiting,
  from the day after the last leave year anything is counted in.
- `leave_year_of()` gives any member of staff the leave year of a day, its
  share of a full year, the month of the rule in force that day and the next
  change waiting, so the screens never work any of it out themselves.

### Holidays inside one leave

Whether a holiday inside one leave counts as a day of it is each school's own
choice (Harsh, 9 Dec 2026, audit F-278 part 2, option a; migration
20261221160000). It is off unless the admin turns it on, and it touches only
kinds counted on school days: a kind counted on every day already counts every
day. With it on, a closed day counts when it falls inside one leave, between
an open day of that leave before it and an open day of it after: Mrs Sharma's
Casual leave from Fri 11 to Mon 14 Dec, with the Saturday a holiday and the
Sunday off, counts 4 days; with it off, 2. Only holidays inside one leave
count: two leaves on the Friday and on the Monday count 1 each, and a leave
from the Saturday to the Monday counts only the Monday, since no open day of
it comes before the Sunday. A half-day leave never counts a holiday, and
nor does a sick day's leave, which counts only what she missed: Mrs Sharma off
sick from Friday to Monday is charged 2 days (its days are chosen one open day
at a time, so a holiday counted between them would take days nobody chose).

`leave_holiday_rules` holds the admin's choices, each from a day, like
`leave_year_rules`; `leave_holidays_count_on()` (internal) takes the one in
force on a day. `leave_day_counts()` (internal) decides one day of one leave
over the leave's own days, and `leave_counted_days()` (approved leave),
`leave_days()` (the form's count) and `leave_balances()` (what is waiting, in
each leave year) all use it, so a leave counts the same before and after it is
approved, also across the first day of a leave year. Every member of staff
reads the rules and `leave_holidays_of()` (the rule on a day and each change
waiting, the soonest first: two can wait when leave was already counted in the
next leave year too); only `set_leave_holidays()` writes them, for the admin
alone (`leave_not_yours`), recording `leave_holidays.set`. The Staff page's
"leave taken" (`lib/staff-page/read.ts`) asks `leave_days()` for
`'open_days'`, the days the school was open, so it never counts a holiday
inside a leave: it counts the school days she was away, whatever the kind.

The change takes effect as the leave year's does: before any leave is counted
it holds at once; once leave is counted it holds from the day after the later
of this leave year and the leave year of the last leave already applied for,
so no day already counted changes; choosing the rule in force again calls off
a change still waiting.

## Who approves

The preset responsibility `leave_approver`, "Leave approver", for some
Classes, some departments, both, or the whole school (lib/school/presets.ts;
`responsibility_assignments.class_level_ids` and `department_ids`, both empty
for the whole school). Only a Leave approver holds departments, each the
school's own and each once, and they never change once given, like its
Classes (hints `responsibility_department_unknown`, `responsibility_moves`).
`leave_approvers(school, staff, day)` names whoever approves one person's
leave on a day: every holder then, not herself, not past their last day and
from their joining day (the admin account from the day it is set up, #1580),
whose Classes include one she works in (the Classes of the teaching groups
she teaches, and the Section she is Class teacher of), whose departments
include one she is in that day while it is switched on
(`leave_staff_departments()`; a switched-off department runs no team, so it
reaches nobody), or who holds it for the whole school. So Mr Rao, Leave
approver for Finance, approves Mrs Gupta's leave in Finance while Mrs Verma,
Leave approver for Class III, approves the Class III teachers' (audit F-059).
Several holders may reach the same person, and the first to decide settles
it. Someone reached by none of them (the office, with no approver for the
Office) reaches the whole-school holders. When nobody holds it for her, the
principal does (the Principal kind, not an
in-charge of only some Classes), from her joining day. The principal's own leave, with nobody
holding it for her, is approved as she applies; anyone else's, with nobody to
approve it (a school with no principal on its staff, or whose principal and
Leave approvers have not reached their joining day, #1580), waits until
someone holds it.

`staff_i_approve_leave()`: the staff whose leave the signed-in person approves
today, in every school they are on the staff of. A leave's readers and the
screens' "To decide" use it.

## One leave

`staff_leaves`: one leave of one member of staff, from one day to another (at
most a year), or half of one day (`first`, `second`, or `periods` for a sick
day of some periods), with her optional note (at most 300 characters). Its
source: `applied` (she asked), `emergency` (a sick day made it) or `recorded`
(an approver entered it for her, already approved). Its state: `applied`,
`approved`, `declined`, `withdrawn` or `cancelled`. Who applied, who decided
and when (nobody, for a sick day), an optional reason with a decline, the
absence it made or came from, `back_on` (her first day back) when she came
back early or has said ahead that she will, and who ended it. Its own last
day is kept as it was approved; every count and list reads the day before
`back_on` as its last (`leave_counted_days()`, `staff_on_leave()`, the
overlap checks). Nothing is deleted.

Read by herself, whoever approves her leave today, the principal and the
admin. Nobody else reads the rows; every member of staff reads names and dates
through `staff_on_leave()`. No parent reads any of it.

Written only through these functions, each granted to signed-in people and
checking inside:

- `apply_leave(school, staff, type, starts, ends, half, note, key, reason)`: she
  herself applies for today up to a year ahead (the screens and the Rahat
  bar offer from tomorrow: today is an emergency); it waits for whoever approves
  her leave, or is approved at once when nobody could. Whoever approves her
  leave may record one for her from a month back, approved at once (a driver
  who never signs in). Refuses days she is already on leave or waiting for
  leave, and, for an approved leave, days she is already marked away. A second
  press with the same key returns the same leave. `reason` (default none) is
  `training` for a training she chose (`staff_leaves.reason`): only she applies
  for one, never an approver for her, only when someone approves her leave (a
  principal nobody approves chooses the kind herself), and only with a kind that uses her paid
  days (paid, with an allowance), so her approver's "Paid leave" means just
  that (`leave_training`).
- `withdraw_leave(leave)`: she takes back an application nobody has decided.
- `decide_leave(leave, approve, reason, unpaid)`: whoever approves her leave today
  approves or declines; the first to decide settles it. A reason goes only with
  a decline. `unpaid` (default false) approves a training she chose as Leave
  without pay, which then counts in the month's days without pay; only such a
  training, and only as an approval (`leave_training`). Approving checks again what `apply_leave()` checked: a sick day's
  leave made while hers waited already counts that day (`leave_overlap`), and
  a standing absence is refused (`leave_already_away`), so one day never counts
  twice.
- `cancel_leave(leave)`: she or her approver cancels an approved leave that has
  not started.
- `leave_back_today(leave)`: she or her approver says she is back today; the
  days from her return no longer count: today too when she is back before its
  first period (`school_day_begun()`), otherwise from tomorrow. A leave none of
  which was taken is cancelled. On its last day once the school day has
  begun, the leave stays as it was (that day counts) and only its absence
  ends, calling off covers still to come. A leave whose day back is still to
  come (below) runs until then, so she may still be back sooner, or cancel it
  before it starts.
- `change_leave_last_day(leave, last day)` (migration 20261122020000): she or
  whoever approves her leave today names an earlier last day ahead of time,
  for an approved leave that is not a sick day's (`leave_sick_day`,
  `leave_decided`): a day before the last day it counts now
  (`leave_last_day`: a longer leave is a new application), from today on and
  on or after its first day (`leave_last_day_past`: for a day already gone
  there is "Back today"). The leave is back the day after (`back_on`); its
  absence ends on the new last day and records the last day it had, when it
  was brought forward and by whom (`staff_absences.ends_on_was`,
  `shortened_at`, `shortened_by`), so whoever arranges her substitutions,
  who reads absences and never her leave, can be told; the substitutions
  arranged for her lessons after it are called off, each substitute told;
  and what Apply handed over comes back from the day after
  (`leave_plan_end()`, "Coming back early"). It is never refused because
  substitutions are arranged, since those are for days she will be at
  school. She may bring it forward again, and the same day pressed twice
  changes nothing. A half day has no earlier day to name.

A sick day's leave ends only when she says she is back ("I'm back" on the
Substitution page), since one absence may have made several leaves
(`leave_sick_day`). Decided by Harsh on 5 Dec 2026 (audit F-177) and built
since 20261209130000: she can always cancel, end or shorten her own leave,
also once substitutions are arranged for days still to come, and whoever
approves it can too; her classes come back to her and each substitute is
told. Until then she could only if she arranged her own cover, and was
otherwise refused (`leave_has_cover`); "Shorten leave" ahead of time was
never refused.
Someone nobody approves leave for (`leave_approvers()` is empty for them
today, the principal) may end hers at any time (migration 20261121090000,
#895): her covers still to come are called off, and whoever covered is told.
The same rule holds when the absence an approved leave made is withdrawn
("Cancel absence" on the Substitution page): this migration replaces
`withdraw_absence()` so that such an absence ends only by her or whoever
approves her leave (`leave_not_yours`), never by whoever arranges her cover
alone, since withdrawing it ends the leave (`staff_absences_end_leave`).
- `set_leave_staff_days(school, staff, type, year_starts_on, days,
  taken_before)`: the admin only.

Hints, put into words by the screens: `leave_not_staff`, `leave_not_yours`,
`leave_key`, `leave_type`, `leave_when`, `leave_half`, `leave_note`,
`leave_after_leaving`, `leave_overlap`, `leave_already_away`, `leave_unknown`,
`leave_decided`, `leave_reason`, `leave_started`, `leave_not_started`,
`leave_sick_day`, `leave_last_day`, `leave_last_day_past`,
`leave_days`, `leave_year`; for an
emergency, `emergency_unknown`, `emergency_not_yours`, `emergency_decided`,
`emergency_when`, `emergency_nothing`, and `report_absence()`'s
`absence_note`.

## Leave and absences

An approved leave is an absence: `leave_make_absence()` writes a
`staff_absences` row with the source `leave` and the leave's own key, and calls
off her own covers still to come in it, as `report_absence()` does. A half day
is the first or the second half of that day's bell times; with fewer than two
periods there is nothing to cover and no absence. Ending a leave early
(cancel, back today) ends its absence and calls off covers still to come, as
`withdraw_absence()` does. An absence with the source `leave` may run up to a
year (maternity leave); every other stays within 31 days. The leave functions
write these rows directly, since `report_absence()` takes only today to 14
days ahead. Bringing a leave's last day forward (`change_leave_last_day()`)
moves its absence's last day and keeps on the row the last day it first
had, when and by whom (`ends_on_was`, `shortened_at`, `shortened_by`).

An absence reported (`self` or `in_charge`) starting on the day it is
reported, and not for training or school duty, is a sick day (a same-day
emergency, below) and becomes leave at once (`source` `emergency`, approved
by nobody), counted as paid until whoever approves her leave decides. An
absence reported for a later day makes no leave. What a school day of sick-day leave
counts is worked out in one place:

- `leave_sick_day_target(school, staff, day)` (internal): from the union of
  every period she is away that day, whatever number or kind of reports made
  it up. Every period of the day's bell times is a whole day, some are half a
  day, none is nothing. A period counts when one of her absences that day
  covers it (a whole-day absence covers them all) and it began before she
  came back from that absence, if she did. Training and school duty, and
  absences reported for a later day, never count; the absences an approved
  leave made do, and what that leave already counts of the day is taken off,
  so an approved first half and a sick afternoon make one whole day. A day
  with no bell times is a whole day while a whole-day absence stands, or once
  8 am has passed before she came back. So one report ticking every period is
  a whole day; Periods 1 to 4, then 5 to 8, a whole day; Periods 1 and 2, then
  Period 3, half a day; "Can't come" and back at 10 am, having missed
  the first periods, half a day.
- `leave_settle_sick_days(absence, from, to)` (internal) makes her sick-day
  leave on each school day match it. What is too much goes first: single-day
  sick-day leaves of that day are cancelled, the absence's own first and then
  the latest. What is missing is taken from the first paid type in the
  school's order that still has the day (or the half day) left in that day's
  leave year, else it is leave without pay; whole days in a row from one type
  make one leave, half a day is a leave of its own (`half` `periods`), and
  what it makes belongs to that absence. Once the emergency was decided
  leave without pay, everything it settles is leave without pay, so coming
  back early keeps the decision.

Two triggers on `staff_absences` call it:

- `staff_absences_make_leave`, after a sick day is reported: its days are
  settled.
- `staff_absences_end_leave`, when an absence is withdrawn ("I'm back"). An
  approved leave it came from counts the days it was approved for, up to her
  return (the day she came back, or the next day when that day's first period
  had begun), and one that had not started by then is cancelled. A sick day's
  run of whole days stops at the day she came back (or goes, if it starts
  then or later), and that day and the rest of the absence are settled again,
  which also takes back what another report's leave no longer needs: of
  Periods 1 to 4 and 5 to 8, the second taken back before its periods leaves
  half a day. A leave its own functions already ended is left as it is.

The Substitution page and the home page say "On leave" for an absence a leave made,
never its kind ("What leave changes elsewhere").

## Same-day emergency leave

Mrs Sharma's father is taken to hospital at 7 in the morning. She opens
Rahat, presses "Can't come", picks Family emergency and writes "My
father is in hospital". Whoever arranges cover for her classes sees her away
at once. The vice principal, who approves her leave, finds "Mrs Sharma was
away at short notice" in Waiting for you, reads her reason and her words, and
keeps the day as paid leave, or makes it leave without pay, once.

Built by migration 20261121090000 (an expand step: nothing the app deployed
before it sends is refused):

- `staff_absences` takes the reason `family_emergency` beside `unwell`
  ("Unwell or medical"), `personal`, `training`, `school_duty` and `other`
  ("Other emergency" for one's own today).
- `report_absence()` gains `p_note`, her words (at most 300 characters,
  `absence_note`). For an absence starting today, not for training or school
  duty, it writes a `leave_emergencies` row in the same save: the absence,
  her days, the reason and her words. Her words never sit on the absence,
  which whoever arranges cover reads.
- `leave_emergencies` is read by herself, whoever approves her leave today,
  the principal and the admin (`staff_leaves`' readers), and written only by
  `report_absence()`, `decide_emergency_pay()` and `correct_emergency_pay()`.
- `decide_emergency_pay(absence, paid)`: whoever approves her leave today
  decides once (`emergency_not_yours`); the same answer again changes
  nothing, another is refused (`emergency_decided`); within 14 days of the
  absence's last day (`emergency_when`); and only while some of it counts as
  paid leave (`emergency_nothing`; leave without pay already is nothing to
  decide). Leave without pay moves that absence's paid emergency leave to
  "Leave without pay"; paid leave keeps it. It locks the person first, as
  `report_absence()` does, so two answers for one person wait for each
  other, and then the absence, as "I'm back" does, so a day settled again
  meanwhile is not missed. Nobody approves the principal's leave, so hers
  stays paid, unless her school gave someone Leave approver for the whole
  school or for a Class she works in (each school's choice, decided by Harsh on 5 Dec 2026, audit F-056).
- **The admin corrects a mistaken answer** (migration 20261209150000; audit
  F-058, decided by Harsh on 5 and 8 Dec 2026). Mrs Kapoor, Mrs Sharma's
  Leave approver, presses Unpaid leave by mistake; Mrs Rao (admin) presses
  "Correct" beside it under **Away at short notice** on School set-up ›
  Leave, which, for the person chosen under "One person's days", lists every
  short-notice absence whose answer was given, at any time, with who decided
  it, any correction and what it counts as now, and confirms with "Make
  paid" or "Make unpaid". `correct_emergency_pay(absence, paid)`
  runs for the school's admin only (`emergency_not_admin`), for an answer
  already given (`emergency_undecided`; until then it is the approver's), in
  either direction and with no time limit; the same answer again changes
  nothing. Unpaid leave moves its paid days to Leave without pay and hands
  the freed days on, as the approver's answer does; paid leave first takes
  back the paid days her short-notice absences from its first day on were
  given (those a mistaken Unpaid answer handed to a later absence among
  them), then hands them out again, the soonest day first
  (`leave_give_freed_sick_days()`), so the corrected absence takes its day
  back and the later one is without pay again; a day with none left stays
  leave without pay, as when she reported it; with no paid day left at all
  it is refused (`emergency_no_days`), as the approver's answer is. Only the
  database writes a correction's line in the events ledger: a trigger
  (`leave_emergency_corrected_line_guard`) refuses one written through the
  API by anyone, the admin included, so nobody can put a false correction
  in front of whoever looks after salaries. `corrected_by` and `corrected_at`
  keep who corrected it last; `decided_by` and `decided_at` keep the
  approver's own answer, which she still cannot change (`emergency_decided`).
  It takes the same locks as `decide_emergency_pay()` and writes
  `leave_emergency.corrected` to the events ledger, with the months whose
  leave it changed: its own, and those of her later emergencies that took
  the paid days it freed. The month's unpaid days on Salaries follow by
  themselves (`leave_without_pay_days()` counts the leave rows). She is told
  in For your information. When her payslip for one of those months was
  already ticked paid at the moment of the correction, whoever looks after
  salaries is told too ("Mrs Sharma's leave changed after December 2026 was
  paid", opening that month's Salaries page;
  `leave_corrections_after_pay()`, which answers only pay.manage holders and
  leaves out the admin who made the correction). Rahat calculates no pay, so
  putting the money right stays outside Rahat.
- **A freed paid day goes on** (migration 20261121210000, #919). Once a
  without-pay answer has given paid days back,
  `leave_give_freed_sick_days()` (internal) hands them to her
  emergency leave from that emergency's first day on that was without pay
  only for want of days: the soonest day first, each taking the first paid
  kind in the school's order that still has the day (or half day) left in
  its leave year, as `leave_settle_sick_days()` chooses. Mrs Sharma's last
  Casual day went on Monday and Thursday was without pay; Monday made leave
  without pay makes Thursday Casual leave. An emergency decided leave
  without pay keeps that answer, one kept as paid leave still takes a day
  that comes free, and an earlier day is never touched. A day one of whose
  reports her approver made leave without pay keeps its other report's
  leave without pay too, then and when a day comes free later: the card
  read every report of that day, so the answer was for the day, and it does
  not come back to be decided a second time. The leave row keeps
  its id and when it arrived and changes its kind, so nobody is told of a
  new absence; a run of days only part of which fits is split where the
  kind changes, the row keeping its last stretch and the day she came back.
  Only school days take a day, and a stretch of a kind that counts every
  day ends at a closed day and runs only from its first counted day to its
  last, so that kind counts no day nobody checked it had left: the row
  itself then ends on its last counted day and no longer names the day she
  came back, which her absence keeps (`leave_settle_sick_days()` does not
  do that yet, #938).
  An emergency that takes a paid day this way then counts paid leave, so it
  comes to her approver to decide while its own 14 days last. A paid day
  that comes back another way (a planned leave cancelled, coming back
  early, the admin raising her days) is not handed on yet (#937).

Once the school offers a kind of leave, her own absence today needs Unwell
or medical, Family emergency or Other emergency and her words, and her own
day ahead is refused as an absence (it is leave, #909). The screens and the
actions ask first (`app/actions/cover.ts`, through `ownAbsenceRefusal()` in
`app/[school]/cover/own-absence.ts`), and the database insists on the same:
`report_absence()` refuses her own day ahead since 20261216110000
(`absence_ahead_is_leave`, #1219), and her own absence today without one of
those three reasons or without her words since 20261216150000
(`absence_emergency_reason`, `absence_emergency_words`, #914). Whoever marks
a colleague absent today may pass on what they said, or nothing, and whoever
arranges her substitutions may still mark her absent up to 14 days ahead. A
school that offers no kind of leave keeps absences as they were.

What the approver and she see of it (`app/[school]/leave/emergency-read.ts`,
the follow-up of #919):

- **Someone who leaves the school before it is decided** stays on her
  approver's list until the 14 days pass: `readPeopleIApprove()` reads, for
  emergencies only, those who have left too, whenever their last day was,
  since recording a last day does not shorten the emergency and its 14 days
  run from its own last day; `decide_emergency_pay()` asks the same
  `leave_approvers()`.
- **Her news of the decision** names only the paid days when it stays paid
  leave, never the days that were leave without pay from the start because
  her paid days ran out, and says nothing once the emergency counts no leave
  at all (taken back before school began, back on its first day, or every
  day of it made a holiday since).
- **The days it counts.** Her approver's card and her news name the days
  the emergency still counts, never the days she first reported, and each
  piece ends on the last day the school as a whole was open up to the day
  before she came back, or up to its own last day (`countedLeave()`, by
  `schoolDayIn(calendars, day, null)`, the twin of `school_open_on()`), as
  `leave_emergency_reports()` ends each report (#1040). Mrs Rao, away from
  Saturday at short notice and back on Monday morning, reads "Saturday 21
  November", never "21 to 22 November" with the Sunday between (#1041); away
  Wednesday to Friday with the Friday made a holiday since, she reads "25 to
  26 November" (#1056). The calendar is read whenever there is leave to
  count. A piece begins on an open day, so one with no open day left (every
  day made a holiday since, or back on its first day) counts nothing and
  brings no card, as `leave_emergency_reports()` says its report no longer
  stands. A last day named ahead stays the one she named ("The Leave
  page").
- **What the screens promise.** An emergency comes off the kinds of leave
  the school takes sick days from (`emergency_order`), while one of them
  has the day left, so the words say that, not "your paid leave". The row on
  her Leave page says "An absence at short notice ends when you press Cancel
  absence on your home page", whatever the reason. Someone who teaches nothing sends
  the whole day only, on the Leave page and in the Rahat bar, and the Leave
  page's form says "If you teach, \"Can't come\" on your home page also
  takes some periods of today".
- **Every report of a day** (migration 20261121210000, #919). Periods 1
  and 2 away unwell, then Periods 5 and 6 for a family emergency, are half a
  day between them, on the first report's leave: the second counts no leave
  of its own. The same holds when she is away for several days, comes back
  part-way through one of them and is away again that day. So the
  approver's card reads every report that still stands for a day the
  emergency counts, in the order sent, each with what it was for (every
  period by name, "The whole day", or its days, with "until they came back"
  for whole days she came back from), its reason and her words ("They sent
  2 reports that day, which count together."), and Waiting for you names
  each reason once. A report taken back before any of its periods began is
  left out, also when the half day is still on its leave, and so is one she
  came back from before the days the card counts. Her approver does not
  read `staff_absences`, so `leave_emergency_reports(absences)` answers,
  for the emergencies the caller may read (`leave_emergencies`' own
  readers), the periods each report was for, the last day it still stands
  for and whether she came back from it, as `leave_sick_day_target()`
  counts a period missed. That last day is always one the school was open
  (`school_open_on()`): a report she took back on Monday before her first
  period stood to Saturday, never to the Sunday between, and one that
  reaches no open day no longer stands (migration `20261124190000`, #1040).
  An emergency
  whose days have no other report is
  read on its own row, as before.

## Counting days

`school_open_on(school, day)`: whether the school as a whole is open on a day,
the rule of `lib/calendar/days.ts`'s `schoolDayIn(calendars, day, null)`: a
session with no whole-school week keeps Sundays off; otherwise a whole-school
holiday or working day that covers the day decides (the shortest, then the
later added, then the earlier starting), then Sunday is off and a Saturday
follows the school's week. A Class's own days and Saturdays, exam weeks, PTMs
and events never change it. A test in the tenant suite builds a calendar and
checks the SQL against the TypeScript day by day; change both together.

The count is read from the calendar each time, so a change to the calendar
needs nobody's answer: when the admin makes a day inside an approved leave a
holiday, that day stops counting against a kind counted on school days, and it
counts again if the holiday is taken back. A kind counted on every day does
not follow the calendar. This is one of [the re-check](recheck.md)'s
"recount" rows, with its case in `lib/recheck/cases.ts`.

- `school_day_begun(school, moment)` (internal): whether that day's first bell
  time had started by a moment, or 08:00 when the session has no bell times.
- `leave_counted_days()` (internal): each day an approved leave counts between
  two days, up to the day before she came back; half a day for a half; a
  holiday inside it too where the school counts those (`leave_day_counts()`).
- `leave_balances(school, staff, day)`: one person's days of each type for the
  leave year of a day: allowed, taken (before Rahat and since), waiting for a
  decision, and left (yearly types; below nothing is leave without pay). Read
  by herself, her approvers, the principal and the admin.
- `leave_days(school, counts, from, to, half)`: how many days a leave would
  count, for the form before Apply. The school's staff only, at most a year.
- `leave_without_pay_days(school, month)`: for whoever looks after salaries
  (`pay.manage`): each person's days of unpaid leave in a month, and of paid
  leave beyond the days they have, counted in the order the days fall (a
  yearly type over its leave year, a type with days each time over that one
  leave). Duty leave never counts. One number per person.
- `staff_on_leave(school, from, to)`: every member of staff of the school, at
  most 63 days: who is on approved leave, with names, dates and whether it is
  half a day. Never the type or the note.

## School set-up › Leave

The admin's page (`app/[school]/admin/leave/`), step 7 of School set-up's
list, in its "Your staff" group after Staff and Departments (audit F-254;
arranged 22 December 2026, because Leave needs nothing from Who teaches what
or the Timetable), with its count on the Overview ("6 kinds of leave · the
principal approves all leave"):

- **Who approves leave:** whoever holds "Leave approver" today and for which
  Classes and departments, or "the principal approves everyone's leave" while nobody does,
  with a link to the Staff page, where it is given like any responsibility. A holder
  added before their first day is not among today's: a line under the list says they
  approve from that day, and until then their leave goes to the other Leave approvers, or
  to the principal where none holds it; one whose holding, or time at the school, ends
  before that day is not named at all (`approverHoldings()`, as `leave_approvers()`
  decides, #1580). The School set-up home's count ("1 Leave approver") asks the same rule
  and counts each person once, so Sunita holding it for Class I and again for Class IV is
  one Leave approver (`countLeaveApproversToday()`).
- **The leave year:** the year holding today, from `leave_year_of()`: its
  academic session, the month it begins in, or a short year; then any change
  waiting for the next leave year, and the short year it makes; then whether
  a holiday inside one leave counts, and each change to it waiting, from
  `leave_holidays_of()`, the form showing the one made last. "Begins" chooses
  a month or Academic session, "Holidays" Counted or Not counted, and "Long
  leave" the days a leave needs for a plan (2 to 90, empty for Rahat's 15;
  the setting `long_leave_plan_days`), each with Save (`LeaveYearSettings.tsx`;
  `setLeaveYear()`, `setLeaveHolidays()`, `saveLongLeavePlanDays()`).
- **Kinds of leave:** each with its summary ("Paid · 12 days a year · school
  days counted · First for a sick day"). The admin renames one, changes
  whether it is paid, its days a year or each time or none, and which days
  count; adds the school's own; stops using one, which takes it out of the
  sick day's order and keeps the leave on record; and uses one again, unless
  its name is now in use. Leave without pay changes only its name and the
  days it counts. A kind that is no longer paid with days a year leaves the
  sick day's order.
- **A sick day:** each paid kind with days a year gets a place ("First",
  "Second") or "Not for a sick day", at most nine. The places are counted
  in the order a sick day takes them, so a kind that kept a stored 3 after
  another left the order still reads "Second". Saving clears the places of
  only the kinds that move and sets them one by one (no two kinds may hold
  a place even for a moment); if a write fails part way, those kinds are
  put back as they were, and two saves meeting at the same moment are told
  to reload.
- **One person's days:** choosing someone (`?person=`) shows each yearly kind
  with what they took since Rahat and what is left, and two boxes: their own
  days this year (empty keeps the kind's) and the days taken before Rahat.
  Below, the people with their own days this leave year (emptying both
  boxes keeps the row, so it no longer counts them). When the database does
  not take the leave year the page sent, the save says so in its own words
  and not that the person is gone.
- **Words made in the browser:** the page hands its three interactive parts
  the school's words for Class and Section (`terms`), and each makes its own
  copy with `leaveSetupCopy(terms)`, as the other School set-up pages do. The
  copy holds small functions, which a page drawn on the server cannot hand
  to a part that runs in the browser.
- **A "saved" line stays:** the sick day's boxes and a person's two boxes
  take the stored values again whenever those change, by comparing them
  while drawing and never by a `key` built from them. A `key` rebuilt the
  part when the page redrew after its own save, and "Order saved." and
  "Casual leave saved for …" were gone a tenth of a second after they came.

Every change goes through `app/actions/setup-leave.ts` as the admin, so the
table's own rules decide again; each is written to the events ledger
(`leave_type.added`, `.changed`, `.retired`, `.restored`,
`.sick_day_order`, `leave_staff_days.set`). The rules and words the Leave
page shares are in `lib/leave/types.ts` and `lib/leave/words.ts`.

## The Leave page

Every member of staff's page (`app/[school]/leave/`), from **Leave** in the
side menu, which everyone sees, right after Cover (migration
20261117090000 adds `/leave` to the menu's places in
`habits_suggest_links()`, so Rahat never suggests it as a Quick link;
pinning it by hand is still allowed):

- **To decide** comes first for whoever approves someone's leave today: each
  application waiting, the soonest first, with the person's name, the kind
  and dates, the days it would count (`leave_days()`), what is left of that
  kind for them (`leave_balances()` on its first day), who else is away then
  (`staff_on_leave()`, at most 63 days from its first day) and their note.
  Approve takes one press; Decline asks for an optional reason they read, at
  most 300 characters. A training they chose says so, and carries "Paid
  leave" (approved as they applied) and "Unpaid leave" (approved as Leave
  without pay) in place of Approve; on Apply she ticks "Training", which
  offers only the kinds that use her paid days, and her own list marks it.
  An application whose last day has passed cannot be
  approved (`decide_leave()`, `leave_when`), so it carries no Approve and
  says to decline it and then record the days: recording while it still
  waits is refused as an overlap (`apply_leave()`, `leave_overlap`). The
  person then reads both a decline and a recorded leave. Confirmed by Harsh
  on 5 Dec 2026 (audit F-059): leave told only after the day, whether or not
  the person signs in, is not paid unless whoever approves decides it is,
  since an emergency can be a good reason, and the approver keeps the way to
  enter leave by hand. Leave is approved
  beforehand, never for a day already passed (the owner, 20 November 2026;
  #892). Under it, **Approved leave**: the
  approved leave, running or still to come, of the people they approve
  (never their own, nor a sick day's), each with Cancel leave before it
  begins or "Back today" while it runs (`readLeaveToEnd()`), and "Change
  last day" while it has a day to give up, which opens a date and "Save new
  last day" under the row (`LastDayForm.tsx`); a leave whose last day was
  brought forward reads "last day now Friday 12 February" and stays listed
  through that day. One she said she is back from today, once the school
  day had begun, is no longer listed: that names tomorrow as her day back,
  like a last day named ahead, and an approver may not read her absence, so
  the leave's own row tells them apart (`saidAhead()` in
  `lib/leave/view.ts`: its last day falls after the day it was said on).
  The person can end their own leave at any time, and their approver can
  end it here for them (`leave_end_check()`; audit F-177); the person reads
  "Your leave was cancelled" or "Your leave now ends early" in For your
  information, except when "Back today" is pressed on the leave's last day
  once the school day has begun, which changes no leave row and so tells
  them nothing (#896). Someone nobody approves leave for (the principal)
  ends theirs at any time, also once cover is arranged (#895). Then
  **Away at short notice**: each same-day emergency of the people they
  approve still counting some paid leave, within 14 days of its last day,
  with the name, the days, the reason, the person's words, what it counts as
  now and the last day to decide, and two buttons: Paid leave (one press)
  and Unpaid leave (asked once more with "Make unpaid", since only the admin
  can correct it afterwards). Then,
  folded, **Someone else**, for a person
  whose leave they approve who told them instead: approved at once, from a
  month back to a year ahead. Someone whose last day at the school is before
  the first day is not offered, and the last day stops at theirs
  (`offeredFrom()` in `lib/timetable/cover-day.ts`, `leaveFormDays()` in
  `lib/leave/form-days.ts`, whose limits the tenant-isolation suite compares
  with `apply_leave()` and `report_absence()`; #1124).
- **Plans for long leave**, for whoever approves the leave of someone away
  as long as the school's long leave or longer (15 days unless the admin set
  another length), or arranges cover for their classes once it is
  approved: each with their name and dates, opening Rahat's plan ("The plan
  for a long leave" below).
- **Your days:** the leave year, and a card for each kind not retired: "7 of
  12 days left", "182 days each time", "2 days taken this year", or "3 days
  over: those days are without pay", with the days still waiting for a
  decision.
- **Apply for leave:** the kind, the first and last days (opening on
  tomorrow, up to a year ahead, at most a year long, and never past their own
  last day at the school, which `apply_leave()` refuses as
  `leave_after_leaving`; on that last day the form opens on it, as an
  emergency; #1124), the first or second
  half of one day, and a note at most 300 characters, read only by their
  approvers, the principal and the admin. The principal's own leave, with
  nobody to approve it, is approved as they apply. Each press carries its
  own key, so pressing twice saves one leave. Today chosen as the first day
  is an emergency: the form asks the reason and their words instead of a
  kind, whole days only (at most 31), and sends it as "Can't come"
  does. It adds "For longer, apply for the rest from tomorrow" only when
  their own last day, if one is set, comes after those 31 days
  (`emergencyCanRunLonger()` in `lib/leave/form-days.ts`; #1128). Today is worked out again at the press, so a page left open
  overnight is not wrong (#909), by the server's clock from the moment the
  page was drawn, so a device set to the wrong date cannot move it either
  (`todayByServerClock()` in `lib/attendance/register.ts`; #919). A page
  brought back by Back or Forward keeps counting from when it first arrived
  (`firstSeenAt()`), since Next.js brings it back as first drawn. The home
  page's "Can't come" does the same.
- **Your leave:** their leave of the last year and still to come, what waits
  or is coming first, each with where it stands and the one button it
  carries today (`leaveAction()` in `lib/leave/view.ts`): Take back an
  application, Cancel an approved leave not yet begun, "Back today"
  while one runs. An approved leave with a day to give up also carries
  "Shorten leave" (`lastDayChoices()`): the date offers today or its first
  day, whichever is later, to the day before its last, and on saving they
  read "Saved. Your last day of leave is Friday 12 February. Whoever
  approves your leave, whoever arranges substitutions and the colleagues
  holding your classes are told.", and the leave reads "Ends early: last
  day Friday 12 February". Every line about a last day named ahead says
  that last day, never the day after, which may be one the school is
  closed. Said on its last day once the school day had begun, the
  button goes and the leave reads "Back today, after the school day began,
  so today still counts" (its absence has ended, read by their own staff
  row); the same on any other day of it, when tomorrow is their day back. A sick day's leave ends only when they press "Cancel absence"
  on the home page.

The admin's account takes no leave, so the admin sees only what waits for
them and the way to School set-up › Leave.

Every read (`app/[school]/leave/read.ts`) names the person's own staff row,
or the people `staff_i_approve_leave()` answers kept to this school's staff
who have not left; never the row rule alone, which lets the principal and
the admin read everyone's leave (`leave-pages.test.ts` holds this). The
actions (`app/actions/leave.ts`) apply by the person's own staff row, never
one the page sent, and put each refusal into words
(`app/[school]/leave/refusals.ts`).

Elsewhere:

- **Waiting for you and the bell:** "Mrs Sharma asks for leave" for each
  application waiting for the person, with "Decide", due on its first day.
  It is in the list from the day it arrives and enters the bell about two
  days before the leave starts, counted in school days where the school's
  calendar is set, like every other dated item (`app/[school]/leave/waiting-item.ts`;
  decided by Harsh on 5 Dec 2026, audit F-134: a fixed window now, and Rahat
  estimating the time a bigger job needs comes later). Before that the
  application waits on the Leave page's "To decide", where it can be decided
  at any time; one for leave tomorrow, or already begun, is in the bell at
  once. A short-notice emergency is a different item and stays in the bell from
  the day it is reported: "Mrs Sharma was away at short notice", "Family emergency, Saturday 21 November:
  paid or without pay?" for each emergency to decide, due on its last day
  to decide (`app/[school]/leave/emergencies.ts`, read by
  `app/[school]/leave/emergency-read.ts`). Her words stay on the Leave page.
- **For your information,** for 30 days and until cleared
  (`app/[school]/leave/info-items.ts`): their own leave approved, declined
  (with the reason) or recorded for them, and their leave cancelled or ended
  early by someone else ("Your leave was cancelled", "Your leave now ends
  early: you are back on Mon 24 Nov", or, for a last day named ahead,
  "Your leave now ends early: its last day is Friday 12 February", each
  with who did it; said again when the day is brought forward a second
  time, since each line's key carries the day), and the
  decision on their emergency ("Your absence stays paid leave", or "is now
  leave without pay", with who decided, and the days it still counts once
  they came back early), and the admin's correction of it ("Your absence is
  now paid leave", "· corrected by Mrs Rao"), which stands in its place; and for whoever approves leave, a
  same-day absence of someone whose leave they approve ("away at short
  notice", "Counts as Casual leave"), a leave cancelled, or a return before
  its end, also one said ahead ("Mrs Sharma's leave now ends early, on
  Friday 12 February"). Each opens the Leave page. And for whoever
  arranges her substitutions, when her last day is brought forward
  (`app/[school]/leave/shortened-news.ts`, read from the absence's own
  record by `readShortenedIArrange()` in `plan-read.ts`): "Mrs Sharma's
  leave now ends early, on Friday 12 February", "It was to run until
  Wednesday 31 March · substitutions after its new last day are called
  off · changed by Mr Verma" (the last part when it was not she), opening
  the Substitution page; never for a change the in-charge made themselves,
  nor a second time to someone who also approves her leave and reads it
  there.

## What leave changes elsewhere

What leave changes on the screens that were there before it:

- **What's happening in school,** on every member of staff's home: a line
  for each colleague on approved leave today or in the next seven days,
  names and dates only ("Ritu Sharma is on leave today", "Amit Verma is on
  leave until 19 November 2026", "Neha Gupta will be on leave, 20 November
  to 21 November 2026"), never the person's own leave or its kind
  (`app/[school]/leave-news.ts`). Two half days of one person on one day (a
  sick day reported in two parts) are one whole day. Each line arrives a
  week before its first day, so a leave running for days is not "New" again
  each morning; a leave made less than a week ahead, such as a sick day,
  is dated a week back too, so it is not "New" either (#876, which needs
  `staff_on_leave()` to say when each leave was approved).
- **On leave today,** the tile of the principal and the admin (Harsh, 13 December 2026) under "Your school at a glance":
  how many are away today, how many of them for half a day, and how many
  more in the next seven days ("1 in the next 7 days" when nobody is away
  today). Numbers only, like the tiles beside it. Leave of one person that
  starts on the same day, overlaps or follows on the next day is one line
  and one count (`joinHalves()`, #903); a weekend or holiday between two
  leaves is not joined, since that read does not know the closed days.
- **Leave without pay,** under each month on Salaries for whoever looks
  after salaries: one line a person with any ("Ritu Sharma: 2 days"), from
  `leave_without_pay_days()`, with "Rahat only counts the days: any change
  to pay is made outside Rahat." The month not yet over also counts
  approved days still to come, and says so.
  (`app/[school]/salaries/[month]/unpaid-leave.ts`).

- **The Substitution page:** a teacher away on approved leave reads "On leave"
  where others read "Said so on Rahat" (`DayAbsence.source` `leave`), never
  the kind, which whoever arranges cover may not see. Marking her back ends
  her leave, so "Cancel absence" is offered only to her and whoever approves
  her leave (`staff_i_approve_leave()`, asked only when someone that day is on
  leave), with "Their leave ends from now", or on a day of a leave not yet
  begun "Their leave hasn't started, so all of it is cancelled"
  (`staff_absences_end_leave` cancels it whole); anyone else reads "Ended by
  them or whoever approves their leave". `withdraw_absence()`'s leave hints
  (`leave_not_yours`, `leave_sick_day`) are worded in the
  Leave page's own words (`app/[school]/cover/refusals.ts`,
  `LEAVE_END_HINTS`).
- **"Can't come",** on the home page: a day ahead is leave. Once
  From is a later day, the form asks the kind of leave, the whole day or the
  first or second half of one day, and a note read only by her approvers,
  and Apply sends `apply_leave()`, as the Leave page does; it may run up to a
  year from a day in the next 14. Today stays an absence, which makes a sick
  day by itself. Training or school duty ahead is Duty leave. With no kind
  of leave offered, a day ahead stays an absence, and the hint above the
  form leaves out the words about leave. "Mark a teacher absent" on
  the Substitution page stays an absence on any day, and makes no leave for a later
  day. The Rahat bar's "I can't come" sends a later day to Apply for leave
  the same way ([From the Rahat bar](#from-the-rahat-bar)).
- **"You said you're away"** under it lists an absence her approved leave
  made as "On leave" with "Open Leave", in place of "Cancel absence",
  since the Leave page cancels it or ends it with the right days given back;
  the heading reads "You're away" once one is there.
- **My calendar:** her own approved leave, a sick day's included, across the
  top of each day she is away that the school is open, up to the day before
  she came back if she did early: "On leave" (or "On leave, first half",
  "On leave, some periods") and its kind, which is hers to see; its card
  says "You're on leave this day" (true of a sick day nobody approved, and
  of someone with no lessons) and opens the Leave page (`readMyLeaveSpans()` in `app/[school]/leave/read.ts`,
  `lib/my-calendar/build.ts`). The Rahat bar's `my_calendar` reads it too.

The news and the tile share one read of `staff_on_leave()`. A failed read
leaves the news lines out, since nothing there says nobody is away, and
says so on the tile and on Salaries, never "nobody".

## From the Rahat bar

Three tools (`lib/agent/tools/leave.ts`; `docs/rahat-bar.md`, section 4),
each under the person's own sign-in and by their own staff row, never the
row rule alone, which would hand the principal and the admin everyone's
leave (`leave-pages.test.ts` holds the tools to it). The admin's account
takes no leave, so Rahat reads and proposes none for it.

- **"How many casual leaves do I have left?"** `my_leave` reads what her
  Leave page shows (`readMyLeaveNow()` in `app/[school]/leave/read.ts`):
  each kind's days this leave year, taken, left and waiting for a decision,
  days below nothing being without pay, and her leave still to come or
  running, waiting or approved, with where each stands; its button opens
  her Leave page.
- **"Who is on leave this week?"** `who_is_on_leave` reads
  `staff_on_leave()` between two days, a week from today unless asked, at
  most 63 days: names and dates only (decision A(a)), two halves of one day
  counted as the whole day (`joinHalves()`), her own named "You".
  Applications not yet approved are not listed.
- **"Apply for leave on 20 and 21 November."** `apply_for_leave` proposes a
  card with the application Apply sends (`lib/agent/changes/leave.ts`): a
  kind the school offers, matched to her words ("casual" or "CL" is Casual
  leave) or asked when it fits none or several, tomorrow up to a year ahead, whole
  days or half of one day, and a note only when she gave one. A training or
  workshop she chose herself goes with a kind that uses her paid days and is
  marked `training` on the card, as Apply's Training box does (#1353), but not
  for the principal, whose own leave may need no approver and so cannot carry
  one (she uses the Leave page); training the school sends her to is Duty
  leave. The card
  names the days, the kind, what it counts (`leave_days()`), what she has of
  that kind in the leave year of its first day and what would be left,
  counting what is waiting, or how far beyond what she has it goes (those
  days are without pay), that whoever approves her leave decides it (for
  the principal, that it is approved as she applies if nobody approves her
  leave), and that colleagues see only that she is away and when. Edit
  changes only the note. Rahat says when leave of hers waiting or approved
  already takes in those days, when the principal is already marked away on
  one of them (her leave approved at once would be refused,
  `leave_already_away`), or when the school is closed on all of them. Approve applies
  through `applyLeave()` with the card as the press's key
  (`lib/agent/changes/leave-run.ts`). Undo takes back an application nobody
  has decided, or cancels the principal's own leave approved as she
  applied (its `decided_by` is her own) while it has not begun; a leave decided, taken back or begun
  since is left as it is, and Undo says so.
- **A later day in "I can't come"** is leave, as on the home page: once the
  school offers a kind of leave, `report_absence` proposes no absence for a
  later day, however far ahead and between two sessions too, and says to
  apply for leave, and Rahat proposes `apply_for_leave` instead (the coordinator's decision of 17 November 2026
  for this pull request, confirmed by Harsh on 5 Dec 2026, audit F-179). Today stays an absence, and is an emergency:
  `report_absence` proposes it only with one of the three reasons and a line
  in her words, as she said them, and asks for whichever she left out; the
  card says whoever approves her leave decides whether it is paid, and Edit
  changes only the reason and her words. `apply_for_leave` sends today to
  `report_absence`.

## The plan for a long leave

Mrs Sharma's maternity leave runs from 1 December to 31 March. Whoever
approves her leave, from the moment she applies, and whoever arranges cover
for one of her Sections, once it is approved, see Rahat's plan for her weeks
away (decision 5 and follow-up B (c)): who takes each of her classes, who
stands in as 3-A's Class teacher, and how many periods a week nobody is
free for, which the school decides (Harsh, 22 Dec 2026). Whoever arranges substitutions for her classes applies it once
her leave is approved (the owner's answer "1. a" of 20 November 2026): Apply
hands each class and Class teacher post to its colleague for exactly her
leave's days, and the day after her last everything is hers again by itself.
Her approver sees the plan and what was applied, and applies nothing. Until
it is applied, substitutions for each day are still confirmed on the
Substitution page, up to
14 days ahead. A leave is long when it lasts the school's long leave or more,
counting its first and last day: 15 days unless the admin set another length
from 2 to 90 on School set-up > Leave (Harsh, 5 Dec 2026, audit F-278; the
setting `long_leave_plan_days`, read by `long_leave_plan_days()` in the
database and `isLongLeave()` in `lib/leave/long-leave-plan.ts`, which the
tenant-isolation suite compares). A new length holds at once.

- **Where:** "Plans for long leave" on the Leave page lists each one the
  person sees, with her name and dates and "Waiting for your decision" for
  an application; "See plan" opens `/leave/plan?who=<her staff
  id>&from=<her first day>` (`app/[school]/leave/plan/page.tsx`). The page
  looks the leave up among the person's own, so an address for anyone else's
  says only that it isn't a plan they see.
- **Which leave** (`app/[school]/leave/plan-read.ts`): the long leave,
  waiting or approved, of the people whose leave the person approves today
  (`readLongLeavesIApprove()` in `read.ts`, by `staff_i_approve_leave()`
  like every other read there), until it ends or she comes back; and the
  approved long leave of the teachers with a lesson during it in a Section
  whose cover the person arranges, read from the absence the leave made
  (`staff_absences` with `source = 'leave'`, which the school's arrangers
  read), as `arranges_for_staff()` reads it, or whose class or Class teacher
  post in such a Section Apply has handed over for it (`leave_plan_changes`),
  since none of her lessons there runs during it any more. Names and dates
  only, never the kind or her note (follow-up A): the plan reads no
  `staff_leaves` row.
- **Made from**, for the rest of her leave (from her first day, or from
  today once it is under way, which the page says), the timetable of the
  session that day falls in, or the first to begin after it; a leave that
  runs past that session's end says so, and the next session's timetable
  needs its own look. Her lessons that run on some day of it, in groups not
  closed by then; the Sections she is Class teacher of on that day, and those
  a colleague is Class teacher of on any day of it, one saved to begin later
  included; her colleagues at work
  through all of it (not her, not the admin's account, not leaving before
  her last day, not on approved leave on any day of it, which
  `staff_on_leave()` answers 63 days at a time; with Rahat's own plan
  switched off, only the first 63 days, and the Class teachers on the plan's
  first day, are read); each one's covers this month as the
  Substitution page counts them; and the school's cover settings
  (`cover_max_a_day`, `cover_principal`, `cover_order`). An in-charge's own
  long leave is not listed for them, as nobody approves their own.
- **The rules** (`lib/leave/long-leave-plan.ts`, pure and tested alone), the
  cover suggestion's (`lib/timetable/suggest.ts`) for a whole group at a
  time, so a class keeps one teacher: the groups with the most periods
  first; each to someone free in every period of its week, with no lesson then
  and not booked as a substitute then on any day still to be handed over, after what the
  plan has already given them, who already teaches its subject or one of its
  Sections (a class they have only for a colleague's leave makes them no
  teacher of its subject); in the school's cover order, those who know the class best first
  (its subject and a Section, then its subject, then a Section) and then the
  fewest periods from this plan and covers this month together, or the
  fewest first and then who knows it best; then by name. Unlike one period's
  cover, which puts the Section first, the subject comes before the Section
  here: for weeks on end the class needs its subject taught. At most the
  school's covers a day of extra periods on any day, counting what Apply has already handed over for any leave on these days (also a class the admin has since given to another teacher); never the principal
  unless the school lets Rahat suggest the principal when nobody else can. A group nobody can take counts its periods under
  "Nobody free". Her Class teacher stand-in is whoever teaches that
  Section the most periods a week and is Class teacher of no other Section,
  never the principal, and one person stands in for one Section only (Rahat
  has no co-class teacher: `docs/school-architecture.md`).
- **Rahat's own plan** (audit F-279), on since Harsh asked for it on 22
  December 2026; `LONG_LEAVE_PLAN=off` in Vercel switches it off.
  Off, nothing is read for it or sent anywhere, and the page is the rules'
  plan alone. On, the first person to open a plan has Rahat write it
  (`app/api/leave/plan/route.ts`, a route so that Apply can be pressed while
  it writes): one call to the model named in
  `LONG_LEAVE_PLAN_MODEL` (`lib/ai-models.ts`), asked once more when its
  answer breaks a rule (`lib/leave/rahat-plan-writer.ts`). It weighs all of
  the leave together: who takes each class, who stands in as Class teacher,
  who sets and marks the papers of each exam and test, who could hold their
  other responsibilities, and what each meeting or event needs, with a line
  of reason for each and a short summary. Someone who opens the page meanwhile
  sees it as soon as it is written. While it writes, and when it
  fails, the rules' plan shows, and the page says which it is. While it
  writes a new one in place of a plan of its own that still holds, that plan
  stays and the page says so.
  - **What it is sent** is `planText()` and nothing else: names of staff,
    classes, periods, dates, and the school's names of exams, tests, events
    and responsibilities. Never the kind of leave, the note or anything of a
    child's.
  - **The word "cover" never reaches a person**: the model is told so, and
    `inSubstitutionWords()` still rewords each of its sentences before the
    plan is kept, leaving a name the school typed as it is.
  - **What it may answer** (`lib/leave/rahat-plan.ts`, `planProblems()`): a
    class goes to one colleague who teaches its subject and is free in all
    its periods, inside the school's extra periods a day over the whole plan,
    or to nobody, which leaves it to the school, and only when no colleague
    is left for it as the plan is written. A sentence that suggests a
    temporary or outside teacher, or sharing one class between people, is
    refused (Harsh, 22 Dec 2026); sharing a class's results with parents, or
    splitting a class into groups for a fair, is not that. The periods of classes handed over already, for
    this or another long leave, count, and the principal, where the school allows it, is given
    a class only when no other colleague is left for it as the plan is
    written (a colleague back from leave later leaves it standing). Words
    that say or guess why the teacher is away are refused too; a name of the
    school's ("Medical check-up day") may be written, and lends its words to
    nothing beside it but the line on that very event, paper or
    responsibility ("collects the medical forms"). An answer that breaks this is never kept.
  - **Only suggested:** Apply hands over classes and Class teacher posts as
    below and nothing else. Naming someone for a paper gives them no access
    to papers or marks, and the admin moves a responsibility in School
    set-up.
  - **When something changes after it is written** (`planChanges()`): the
    page says what changed, and offers "Write again". If the plan could no
    longer be applied (the dates, the timetable, the substitution rules, the
    leave of a colleague it gives something, or a substitution arranged for
    them in a period of a class it gives them), the rules' plan takes its
    place until then; a new test, or the leave of a colleague it gives
    nothing, leaves it standing. So does a class or post handed over to
    someone else than the plan said, by the rules' plan applied while Rahat
    was writing: the page says so, and the class's papers go with whoever has
    it. It weighs who is on leave, the timetable, the Class teachers and her
    responsibilities over every day of the leave, never from today, so a
    lesson that runs out by its own date changes nothing. A substitution is
    checked by itself: once its day is over the plan may be used again.
  - **Free for part of it:** where nobody is suggested for a class but a
    colleague could take some of its periods, the page says that nobody is
    free for every period and that colleagues are free for some
    (`partlyFreeGroups()`, worked out by the code for both plans). It names
    nobody and suggests no sharing: the school decides (22 December 2026).
  - **How it is tested:** `npm run leave-plan:bank` puts seventeen made-up
    leaves (`lib/leave/rahat-plan-bank.ts`) to each model in the running and
    to the rules, and scores each plan on what a good one must hold. It makes
    paid calls and stops at US$8.
- **Apply** (`app/[school]/leave/plan/ApplyPlan.tsx`,
  `app/actions/leave-plan.ts`): under the plan, for whoever arranges cover
  for one of her Sections once her leave is approved, each change in words
  ("English, 3-B: Mrs Rao", "Class teacher of 3-A: Mrs Gupta"),
  the days (from her first day, or tomorrow once her leave is under way, to
  her last), and one confirm. Only the classes and posts of the Sections the
  person arranges are listed and applied (`itemsToApply()` in
  `lib/leave/long-leave-plan.ts`); a class nobody can take, or a post with
  nobody to stand in, is left out, and when someone else arranges the rest
  the page says so. The press carries what the person saw; the action makes
  the plan again from the timetable as it stands, and if it changed it
  applies nothing and says so.
- **In the database** (migration 20261121160000):
  `apply_long_leave_plan(absence, groups, class_teachers)`, all or nothing.
  For a class, each of her lessons of it on those days is split: hers ends
  the day before, the colleague's runs those days in the same period, day and
  room, and hers starts again the day after when it ran on past her leave (a
  lesson that only begins during her leave is simply given to the
  colleague). Live covers of
  those lessons on those days are called off first (`cancelled_why`
  `plan_applied`), and the colleague gets a teaching assignment for whichever
  of those days no assignment of theirs to the group covers already, so they
  reach the class's children as its teacher does all through her leave. For
  a Class teacher post, hers ends the day before, the stand-in's runs those
  days, and hers starts again the day after, as School set-up's hand-over
  does. Nothing is given back to her after a last day at the school that
  falls during her leave (`staff.left_on`). A class's lessons then stay with
  the colleague to the end of her leave, but a Class teacher post handed
  over ends when her own post does, which is her last day, because setting
  that day already ended her post there (`staff_left_ends_assignments()`,
  migration 20261110120000; moving the day later gives back what that day
  ended, up to the new day, unless someone else holds it then,
  `staff_left_back()`, migration 20261123120000). Her
  classes' teacher from the day after her leave, and the Section's next
  Class teacher, are the admin's to name in School set-up, and the Apply
  card says so. Every
  check the timetable's guards make for the admin is made (a clash for the
  colleague with another lesson or a cover, a room or a Section taken): the
  guards on lessons, teaching assignments and responsibilities now check a
  writer that asks for every check (the transaction-local
  `rahat.checked_writer`, which can only turn checks on). Refused: someone
  who arranges cover for no Section of the class (or the post's Section) and
  is not the admin (`plan_not_yours`), she herself (`plan_own`), an unknown
  leave (`plan_unknown`), a leave shorter than the school's long leave (`plan_not_long`) or
  already over (`plan_leave_over`), a class or post applied already
  (`plan_applied_already`), a colleague who is her, the admin account or
  not on the school's staff (`plan_colleague`, the same people the plan
  may suggest) or leaves before
  her last day (`plan_colleague_leaving`), a class with no lesson of hers
  then or a post she does not hold (`plan_not_hers`), a post that begins on
  the plan's first day (`plan_post_starts`, the admin's in School set-up),
  and a list that is not well formed (`plan_items`), besides the guards' own
  hints. The words are in `app/[school]/leave/plan-refusals.ts`. The admin
  may apply in the database too; the page offers Apply only to whoever
  arranges.
- **What was applied** (`leave_plan_changes`): one row for each class or
  post handed over, with the colleague, the days, who applied it and when,
  the very rows it made (`lesson_ids`, the colleague's lessons;
  `assignment_ids`, the teaching assignments it added; `post_id`, the
  stand-in's Class teacher post; since migration 20261122010000, which also
  filled them in for the rows applied before it), and, once her leave ended
  early, the first day it is hers again and who ended her leave
  (`ended_on`, `ended_at`, `ended_by`). Read by the admin, whoever arranges cover in the school, herself,
  whoever approves her leave today, and the colleague named (their own row
  only); written only by `apply_long_leave_plan()` and `leave_plan_end()`.
  To count a colleague's extra periods, the plan reads the classes handed
  over on its days for every leave through `handed_over_periods()`
  (migration 20261226100000, #1795): a Leave approver who arranges no
  substitutions would otherwise count only the leaves they approve.
  The plan page lists them
  under **Applied** ("English, 3-B: Mrs Rao", "Tuesday 1 December to
  Wednesday 31 March · applied by Mr Verma on Saturday 21 November") and
  plans only what is left; once nothing is, it says everything in the plan
  is applied.
- **Who is told,** in For your information
  (`app/[school]/leave/plan-news.ts`): each colleague, "From Tuesday 1
  December you take English, 3-B while Mrs Sharma is on leave" (or "you are
  Class teacher of 3-A"), "Until Wednesday 31 March · applied by Mr Verma",
  opening their calendar or Your Class; and she, once for each press, "Your
  classes are with colleagues while you are on leave", naming each, opening
  the Leave page. The substitute of a substitution it called off reads "A
  colleague now teaches this class while its teacher is on leave" with the
  Substitution page's other called-off substitutions (not by name: a lesson that only begins during her
  leave is handed over whole, so the lesson names the colleague by then).
- **Kept in the database** (migration 20261224150000; written and
  read only while Rahat's own plan is switched on): `long_leave_plans`, one row for each leave, holds
  the plan Rahat's model wrote, the model, a fingerprint of the facts it was
  made from, and whether one is being written now. `long_leaves_i_plan()`
  says who reads it: the admin and whoever approves her leave from her
  application on, whoever arranges substitutions for one of her classes once
  it is approved, while a lesson of hers there runs today or later or the
  class is handed over, and until she presses "Back today" (never a sickness
  reported the same day), as their page lists it, never she herself, and only while the leave is long and not
  over (`long_leave_last_day()`, counted as the page counts it). `long_leave_i_plan_from(staff, first day)`
  finds the one the page is on, the leave applied for when a sickness begins
  the same day; `long_leave_tests(staff, first day)`
  gives the same people the names and dates, never a mark, of her classes'
  tests held or due to be marked during the leave, on days the class would
  be hers. Only Rahat's server
  writes: `long_leave_plan_begin()` lets one writing run at a time (another
  may begin after five minutes) and six a day for each leave, and
  `long_leave_plan_save()` keeps the plan of the writing that is running, or
  records that it failed and leaves the plan before it; an answer from a
  writing another has replaced is not kept.
- **Coming back early** (migration 20261122010000, `leave_plan_end()`):
  whenever her leave ends before its last day, what Apply handed over comes
  back to her from her first day back, in the same moment and with nobody
  pressing anything. That covers every way a leave ends early: she
  cancels it before it starts, she or her approver presses "Back today", or
  the absence is taken back, all of which pass through the absence's trigger
  (`staff_absences_end_leave()`), which calls `leave_plan_end()`; and she or
  her approver names an earlier last day ahead of time
  (`change_leave_last_day()`, "One leave"), which calls it itself. For
  each class, the colleague's lessons that Apply made end the day before and
  hers run again from her first day back, in the same period, day and room,
  to the day the colleague's would have ended (her own lessons after the
  leave are untouched); a lesson of the colleague's that had not begun is
  simply hers again; the teaching assignment Apply added for the colleague
  ends the day before, or goes when it had not begun; and substitutions
  arranged for the colleague's lessons from that day are called off
  (`cancelled_why` `plan_ended`: "Its own teacher teaches it again: their
  leave ends earlier than planned"). For a Class teacher post, the
  stand-in's ends the day before and hers runs again from her first day
  back. Only the rows Apply itself made are touched, and a lesson the admin
  made of one since (a new room, in the same period and weekday); any other
  change the admin made by hand meanwhile stays. Her return is never
  refused, and what does not come back stays as it is, with its row not
  ended, while the rest still comes back (#943 is to tell the in-charge):
  a class the timetable's guards refuse (the admin gave her another lesson
  in that period meanwhile), a class none of whose lessons is the
  colleague's any more or a post the stand-in no longer holds (the admin
  named someone else), and everything when her last day at the school falls
  before the last day it was handed over for, which then stays with the
  colleague to that day as Apply leaves it, so no class is without a
  teacher once she has gone.
  When she is back sooner than was said before, the days between come
  back as well. Nobody may call `leave_plan_end()`
  directly. **Who is told** (`app/[school]/leave/plan-news.ts`, kept 30 days
  from the ending): each colleague, "From Monday 15 February Mrs Sharma
  takes English, 3-B again" (or "is Class teacher of 3-A again"), "Mrs
  Sharma's leave ends earlier than planned.", and Apply's own line then
  names their new last day; when their days had not begun, "You won't take
  English, 3-B after all: Mrs Sharma keeps it" takes the place of the line
  that said they would; and she, once, "Your classes come back to you",
  naming each and its day. Both lines are said again when her last day is
  brought forward a second time (each line's key carries the day). Her approver already reads that she is back
  ("The Leave page").

## Still to build

Children's leave, told by parents (decision 6), is its own document:
[children-leave.md](children-leave.md).

A model for moving lessons to free a period stays left out: counting by rules
on 21 November 2026 showed it offers no real benefit.
