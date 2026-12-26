---
purpose: The timetable and cover as built (group 2's first flow), with the school's bell times, rooms, each Section's week and its upload from Excel, a teacher's absence, the cover the Substitution in Charge confirms, who reads and writes each, the guards, the three cover settings, a teacher's own week on My calendar, telling people about each cover, the principal's "Substitutions this month", the Rahat bar's timetable tools, the first lesson's register, the owner's decisions and what is still to build
read_when: Changing timetable_periods, rooms, lessons, staff_absences, substitutions or their functions, the Substitution in Charge, the cover settings, School set-up's timetable or its Excel upload, "Can't come" on the home page or in the Rahat bar, who covers a Section's lesson or arranging cover in the Rahat bar, the Substitution page, a teacher's lessons on My calendar, telling people about a cover, how covers are counted or the principal's "Substitutions this month", or registers_i_cover()
kind: living
verified: 2026-12-26 at 58d871c1
---
# The timetable and cover

At 7:05 on a Tuesday Mrs Sharma, Class teacher of 3-A, has a fever and four
periods to teach. In most schools a vice principal then reads a printed
timetable, phones around and writes the day's "arrangement" on the staffroom
board. With Rahat she says "I can't come today", Rahat lists her periods with
a suggested teacher for each, the person who arranges substitutions for
Class 3 confirms once, and each substitute sees "Period 1, 3-A, English, room 12".

**The word on the screens is substitution** (the owner, 21 November 2026):
the Substitution page, Arrange substitutions, "Your substitution: Period 2,
English, 3-A", and the colleague is the substitute. The code, the database's
functions and most lines below still call it cover (`/cover`,
`app/[school]/cover/`, `arrange_cover`, `lib/timetable/cover-day.ts`); a
word a person reads says substitution, never cover.

This document describes what is built. Its first part, the database, came in
migration `20261115060000_timetable_and_cover.sql` (its reverse is
`supabase/reverse/20261115060000_timetable_and_cover.sql`). The screens are
School set-up › Timetable with the bell times, the rooms, the week and its
upload from Excel ([described below](#school-set-up--timetable)), and
"Can't come", "Mark a teacher absent", the Substitution page and the cover
suggestions ([The Substitution page](#the-substitution-page)), and each teacher's lessons and
covers on My calendar ([A teacher's own week](#a-teachers-own-week)), and
telling whoever covers, the teacher away and the Class teacher
([Telling people](#telling-people)), the principal's count of each
teacher's substitutions ([Substitutions this month](#substitutions-this-month)), and "I can't come",
who covers a Section's lesson, a teacher's own lessons and arranging cover by
card from the Rahat bar ([From the Rahat bar](#from-the-rahat-bar)). Nothing
in the agreed order is left ([Still to build](#still-to-build)).

## The owner's decisions

The owner agreed all eight recommendations on 15 November 2026 ("I agree with
all the recommendations for the eight questions"):

1. Timetable and substitution is group 2's first flow.
2. The school enters the week it already has, on a grid or by uploading Excel.
   Rahat building a timetable from rules comes later. Decided by Harsh on 5 Dec 2026
   (audit F-251): once a school tells the Rahat team in its onboarding week
   how it makes its timetables, Rahat builds them from those rules. Not built
   yet.
3. "Arrangement in-charge" (since 20261209110000 "Substitution in Charge") is a responsibility the admin gives to several
   people, each for their own Classes (the primary coordinator for Class 3, the
   senior coordinator for Class 11), or the whole school. The principal
   arranges cover for any Class nobody holds, and the admin may arrange it for
   every Section (decided by Harsh on 13 Dec 2026: "Let the admin also arrange
   substitutions"). Rahat suggests, the in-charge
   confirms everything in one tap, and nothing is a cover until it is
   confirmed. Decided by Harsh on 5 Dec 2026 (audit F-260): the responsibility is
   called "Substitution in Charge" ([Who arranges cover](#who-arranges-cover)).
4. Rahat learns a teacher is away from her own "Can't come", or from
   whoever arranges her cover marking her absent, for a whole day or some
   periods. Approved leave feeds the same absences (migration
   `20261117060000`; `docs/leave.md`). Decided by Harsh on 5 Dec 2026 (audit F-179): her
   own "Can't come" for a later day goes as a leave application,
   which whoever approves her leave decides before the day; the screens and
   the Rahat bar do this ([Absences](#absences)).
5. Rahat suggests in this order: free that period, then already teaches that
   Section or that subject, then fewest substitutions this month. At most two substitutions a
   day, and never the principal. The school can change these.
6. The substitute, the absent teacher and the Section's Class teacher are told,
   and so are the child's parents, on the day, as one line under "For your
   information" with no alert ("Maths, Period 2: taken today by Mr Arun as
   substitute"), never the reason the teacher is away nor who is away; and
   whoever holds Substitution in Charge is kept aware of every substitution
   Rahat suggests (Harsh, 5 Dec 2026, audit F-281; built since
   20261209140000, [Telling people](#telling-people)).
7. A cover is a substitute, or supervision (someone sits with the class).
   Merging, cancelling and swapping periods come later.
8. Rahat counts covers per teacher each month for the principal. Pay stays
   outside Rahat. Confirmed by Harsh on 5 Dec 2026: the principal sees a
   count per teacher and nothing more, because she cares only that work is
   done on time, not how much a teacher does (audit F-033); and a
   substitution never changes pay, which follows the days a person works
   (audit F-070).

Carried in from requests' cover (#718): the register cover that exists stays,
and the substitute for a Section's first period takes its register that day
while its Class teacher is away, unless she already asked someone to.
Decided by Harsh (audit F-046 on 8 Dec 2026, with F-266 on 5 Dec 2026), in
place of that carry-in: a Section's attendance register is taken by its Class teacher (Mrs Sharma,
4-A); when she is out she names a teacher for the day (Mr Iyer); the admin
can take it too, or name a teacher when nobody was named; and if it is still
not taken, the first teacher to teach that Section that day, even in Period
2, takes it, Rahat's clock telling her "No one has taken the attendance. You
go ahead and do that." Nobody else can open it to mark it, and a principal
only as one of these. Built in migration 20261208100000 (below, "The first
lesson's register"); the class attendance page's "Name a teacher for a day"
names one (`lib/attendance/naming.ts`).

Readings taken while building, each easy to change: the admin enters the
timetable in School set-up (a coordinator editing their own Classes can come
later); one set of bell times per school per session; every lesson belongs to a
teaching group; lessons are dated; an absence is one day or a run of days, and
some periods only for a single day; cover is arranged for today and the next 14
days; a confirmed cover can be changed or called off and the record keeps both;
the reason for an absence is never shown to a substitute.

Decided by Harsh on 5 Dec 2026, in place of two of these readings:

- Making the timetable is an add-on responsibility the school can give to any
  employee, settled with each school in its onboarding week (audit F-250).
  Built in the database since 20261213100000: the admin gives "Timetable in
  Charge" for some Classes or the whole school, and its holder enters and
  uploads the week of those Classes only ([Who enters the
  week](#who-enters-the-week)), on a Timetable page of their own.
- She can always shorten her own leave, and whoever approves her leave can
  too; her classes come back to her from that day and each substitute is told
  (audit F-177). Built since 20261209130000: she cancels her own absence, or
  cancels or ends her own leave, at any time, also once a substitution is
  confirmed ([Absences](#absences); "Shorten leave" in [Leave](leave.md)).

## The week: bell times, rooms and lessons

| Table | What a row is | Who reads | Who writes |
|---|---|---|---|
| `timetable_periods` | One period of the school day in one session: a name ("Period 1", "Zero period") and its start and end, in India's time. Periods are ordered by when they start; summer and winter timings change them in place | Every member of staff of the school who has not left | The admin |
| `rooms` | A room or lab by name, unique in the school whatever its case | The same | The admin |
| `lessons` | One teaching group taught by one teacher, maybe in one room, in one period of one weekday (1 Monday to 6 Saturday), from one date to another (`valid_from`, `valid_to`); `one_time` marks an exam or event day's lesson, which a new upload leaves on its day (migration `20261209190000`) | The same | The admin, and the Timetable in Charge for a group of their Classes |

A lesson always belongs to a teaching group, never to a bare Section: a
subject taught to the whole Section already has a group of its own ("English
for 3-A"), and an option group the school made ("Sanskrit, Class 9") names the
Sections it draws from. The lesson's teacher is entered with the week; School
set-up fills in the group's teacher from Who teaches what.

Lessons are dated so that a change of timetable in December keeps September's
week on record: the admin ends the old lesson and adds the new one.

### School set-up › Timetable

The admin's Timetable page (`app/[school]/admin/timetable/`, step 9 of School
set-up, in its Teaching group after Who teaches what) shows the bell times of one session, the
current one unless the session pills choose another, and the school's rooms
beside them. A period is added with its name and two times, changed in place,
or removed; a room is added, renamed or removed. The actions
(`app/actions/setup-timetable.ts`) check the form first, then name the period
a new time would overlap ("This overlaps Period 2 (8:40 am to 9:20 am)…")
before the database's own guard is reached, and put each refusal into words:
a period or room that lessons use stays ("Lessons are timetabled in this
period, so it stays."). Under each list's Add form only the latest change
speaks: "Period 1 added.", "Saved." after an edit, "Room 12 removed.", or the
latest refusal, so an earlier message never sits beside a later change. Each
change is recorded in the events ledger (`timetable_period.added`, `.changed`, `.removed`; `room.added`, `.renamed`,
`.removed`). The Overview's card says how many periods the current session has
and how many rooms the school has. The times are read and shown with
`lib/timetable/times.ts`.

Below them, "The week" lists each Section, Class by Class, with how many boxes
of its week are set ("12 of 48 periods set"), and everyone on the staff who
can sign in, but the admin, with their load ("28 periods a week"), together
with anyone else who still has lessons that week (a teacher whose last day is
set but not yet reached).

**A Section's week** (`timetable/sections/[sectionId]/`) takes the whole
screen, as the documents' editor does: the side menu folds to its icons and
School set-up's list steps aside, so the chosen box opens beside the grid on a
1440-pixel laptop. It is a grid of the session's periods down and Monday to
Saturday across, a long subject or name wrapping inside its box (at 1440 a
word up to about "Mathematics" stays whole, #857); Saturday is
left out when the session's calendar closes every Saturday for that Class and no lesson
is set on one. Choosing a box opens it beside the grid: its lessons, each with
Edit (teacher and room) and Remove, and a form to add one. The subjects offered
are the teaching groups that draw from the Section and are open; choosing one
fills in its teacher from Who teaches what, listed first, and any other member
of staff who can sign in may be chosen instead. The actions
(`app/actions/setup-lessons.ts`) work out the day a change starts with
`lib/timetable/week.ts`: today while the session runs, its first day before it
starts, and none once it has ended, when the week stays as it was. A lesson
that starts on that day or later is changed or removed in place; one already
taught ends the day before and, for a change, a new lesson starts that day to
the same last day (if the new one is refused, the end is taken back). An end
is written only while the lesson still ends where the page read it, so two
saves at once cannot leave two lessons in one box; the second is told the page
has changed. A lesson not taught yet that a cover names, even one called off,
stays on record and comes off once its first day has passed. Each is
recorded in the events ledger (`lesson.added`, `.changed`, `.removed`,
`.ended`), and the guard's refusals are put into words on the field at fault.
"Saved." and "English taken off." are said under the box's lessons, since a
changed lesson already taught comes back as a new row and a removed one has
none, and after a change the focus returns to the lesson's Edit.

**A teacher's week** (`timetable/teachers/[staffId]/`) shows the same grid for
one teacher, read only, with each lesson's Sections linking to their weeks and
the load in periods a week.

**Upload Excel**, under "The week" while the session's week can still
change, enters the week a school already keeps in a spreadsheet. The template
(`timetableTemplate` in `app/actions/upload-timetable.ts`) is a "Week" sheet
with six headings, Day, Period, Section (in the school's own word), Subject,
Teacher and Room, every cell set to text so "4-A" never becomes a date, and a
"Lists" sheet of the session's periods, Sections, subjects with the Sections
each is taught to, teachers with their emails, and rooms. The admin fills in
one row a lesson and chooses the file (Excel `.xlsx`, its first visible sheet,
or CSV; at most 2 MB, which the browser checks before sending, since a server
action's body stops at 3 MB, and 3,000 lessons; blank rows between them are
fine). "Check file" reads it and matches each row with
`lib/timetable/upload.ts`:

- the headings may sit below a title, in any order, among the first ten rows;
  a Class column may hold the whole Section ("4-A") or sit beside a Section
  column ("4" and "A");
- names match whatever their case, spaces, dots and dashes ("4 a", "4-A" and
  "Class 4 A" are one Section); a period may be named by its number ("3",
  "P3") when only one period's name carries it; a day by its name, its short
  name or 1 to 6;
- the subject is the name of a teaching group that draws from that Section
  (a whole-Section group's subject, or the name of a group the school made),
  and a teacher is named by name or by email; a name copied from the Lists
  sheet, such as "Mathematics (4-A)" or "Sara Khan (sara@…)", matches too;
  where two of the Section's groups share the name, the row's teacher picks
  the one they teach that day in Who teaches what, and a row whose teacher
  teaches neither or both is listed, to be set on the Section's week instead;
- the room may be left empty;
- a lesson of a group drawn from several Sections, written under each of
  them as a sheet laid out Section by Section does, is taken once.

Every row that does not match is listed with its row number and the reason
("No period is called "Period 9" in this session.", "Two members of staff are
called "Amit Das". Write the teacher's email instead."), and so are a row that
repeats an earlier one and a teacher given two rows in one period of one day
(one group's two teachers in one box stay, as on the grid). A row already in
the week, teacher and room alike, is counted and left as it is.

**The file replaces the week** from the day a change starts (today while the
session runs), as Harsh decided on 5 Dec 2026 (audit F-157) and made exact on
13 Dec 2026: an exam, a parents' meeting or a colleague's lessons for a
teacher's leave are temporary, for their own days only, and never touch the
permanent week around them; a new upload is permanent, so it stands at once
on every other day, and once a temporary change has passed the week follows
its permanent lessons. The check says how many lessons are ready, how many are
already in the week, how many the file takes off, how many temporary lessons
it leaves on their days and how many rows cannot be added because a temporary
change holds all of their days; the button reads "Replace week" and is not
offered for a file whose only new rows are held, which the page answers with
"Nothing in this file can change the week.". The whole sheet goes in one call,
`replace_timetable()` (migration `20261209190000`), so the week takes all of it
or none. From that day:

- a lesson the file has exactly (group, period, day, teacher and room) stays
  as it is, and that row is already set: nothing is added beside it, so a day
  the school left that lesson out of the week stays without it; only when
  every copy of it has a last day does the row go on after the last one, as
  the file says it continues (up to its teacher's last day);
- a temporary change stays on its own days: a lesson marked one-time
  (`lessons.one_time`, for an exam or event day's lesson, set when it is
  made) and a colleague's lesson that a teacher's long leave plan made (kept
  in `leave_plan_changes.lesson_ids`, while it is still the colleague's, and
  what the admin made of one since in Set-up's Timetable: a new room ends the
  lesson and begins another with a new id in the same class, period and
  weekday, inside the plan's days, which is told as `leave_plan_end()` tells
  it; the plan's days end the day before she came back, when she came back
  early (`ended_on`, #1363), so a lesson the admin gave the colleague after
  that is the week's own; a one-time lesson keeps its mark when its room changes). It
  is told by what recorded it, never guessed from its dates, so a lesson that
  merely has a last day, such as one cut short by a leave around it, is the
  week's own and is replaced like any other. A class a leaving teacher's
  notice plan handed on (`notice_plan_changes`, a changed lesson of it too) stays too while the file still
  names her for that box, since her own row ends on her last day and the plan
  said who goes on after it; a file that names someone else replaces it. A row
  of the file whose only copy in the week starts later is also added for the
  days before it;
- every other lesson ends the day before (once taught) or is taken off (not
  taught yet), and its
  substitutions from that day are called off (`timetable_replaced`): the
  substitute reads "The new timetable no longer has this lesson."; when only
  the room changes (the file has the same group, period, day and teacher),
  its substitutions to come are put back on the new lesson and never called
  off;
- each other row of the file is added, around the days a temporary change holds
  its box (the same teacher, the same group, the same room, or the same
  Section beside a whole-Section lesson), and no later than its teacher's
  last day, so a leaving teacher is still named in the file until she goes;
  the guard checks each against the week and the file's earlier rows, a
  lesson that stays because the file has it included, and its refusal is
  raised again with the sheet's row ("Row 14: This teacher already teaches or
  substitutes in another lesson in this period. Nothing was saved."), the
  check's "ready to save" and its button then go, and the file stays chosen
  to be checked again;
- a lesson the file takes off that has not started yet but has a
  substitution on record, even one called off, cannot be taken off (the
  record keeps it, as on the Section's week), so nothing is saved and the
  admin is told to upload again once its first day has passed
  (`timetable_cover_on_record`).

The check works out the same counts in `lib/timetable/upload.ts`
(`markDated`, `weighAgainstWeek`), and the tenant suite compares them with
what `replace_timetable()` answers it did on a real database. The sheet is
read once into a table of the call, so a whole week of 3,000 rows is matched
in one pass.

The button appears only once every row matches and the file changes
something, and the server reads the file again before saving, so a school
that changed in between saves nothing. A file put right and saved again
after it was chosen is chosen again, since the browser will not read a chosen
file that has changed on disk. A saved file is recorded in the events ledger
as `timetable.uploaded` on the session, with the lessons it added, kept,
ended, took off and the substitutions it called off.

**The guards** (`timetable_periods_guard()`, `lessons_guard()`,
`lessons_remove_guard()`), each refusal with a hint the screens put into words:

| Hint | Refused |
|---|---|
| `period_moves` | Moving a period to another school or session |
| `period_overlap` | Two periods of one session that overlap |
| `lesson_moves` | Changing a lesson's school, session, group, period or weekday (end it and add another) |
| `lesson_started` | Changing the teacher, room or start of a lesson already taught, or deleting it (end it instead) |
| `lesson_dates` | Rewriting days already on record: a lesson ends yesterday at the earliest, one that ended before then stays ended, and a first day not reached yet moves no earlier than today. A lesson the admin adds may start in the past (the week the school has been teaching) |
| `lesson_has_cover` | Changing a lesson so that a cover still arranged for it no longer fits: another teacher, a first day after the cover's day or a last day before it; and removing a lesson any cover names. The in-charge calls the cover off first |
| `lesson_outside_session` | A lesson's dates outside its session |
| `lesson_group_closed` | A lesson after its group closed |
| `lesson_teacher_admin` | The admin's account as a lesson's teacher |
| `lesson_teacher_left` | A lesson after its teacher's last day |
| `lesson_teacher_busy` | A teacher in two lessons in one period on overlapping dates, or given a lesson in a period they cover another class on one of its days |
| `lesson_room_busy` | A room holding two groups at once |
| `lesson_section_busy` | A Section's whole class in two lessons at once. Two groups the school made may share a period of a Section (9-A's Hindi and Sanskrit groups); a whole-Section subject may not join any other lesson of that Section |

`replace_timetable()` adds its own: `timetable_sheet` (more than 3,000 rows),
`timetable_changed` (the session is gone), `timetable_session_ended` (the
session's last day has passed), `timetable_cover_on_record` (a lesson the
file takes off has not started and a substitution names it) and
`timetable_not_yours` (a Timetable in Charge's file names a group outside
their Classes, with "(row N)"), and refuses anyone who is neither the admin
nor a Timetable in Charge with `not_admin`; a guard's
refusal of one of its rows keeps its hint and gains "(row N)".

The guards check the admin's writes. A signed-in caller who is not the admin
is refused by the tables' own rules, so `lessons_guard()`, like the guards on
teaching assignments and responsibilities, lets that caller's row by. The
exceptions are Apply on the plan for a long leave (`apply_long_leave_plan()`,
migration 20261121160000, `docs/leave.md`), run by the Substitution in Charge,
and giving that plan back when her leave ends early (`leave_plan_end()`,
migration 20261122010000), run for whoever said she was back, and Apply on
the plan for a leaver's notice period (`apply_notice_plan()`, with the
moves that follow her last day, migration 20261201120000, `docs/leaving.md`),
run by the admin: each sets the transaction-local `rahat.checked_writer`, and while that is set
the three guards check its writes as they check the admin's. The setting can
only turn checks on. A Timetable in Charge writing a group of their Classes
is checked as the admin is, by the guards themselves
(`writes_timetable_for_group()`), and `replace_timetable()` sets the setting
too.

### Who enters the week

The responsibility `timetable_in_charge` ("Timetable in Charge", Harsh's
name, 8 Dec 2026, audit F-250) is one of the Principal kind's presets
(`lib/school/presets.ts`, migration 20261213100000), given on the Staff page
for some Classes or the whole school, with dates, like any other. While it
runs, its holder adds, changes, ends and removes the lessons of every
teaching group whose Sections all lie in those Classes (`lessons`'
`lessons_timetable_*` policies, `writes_timetable_for_group()`), and uploads a
file for them (`replace_timetable()`): the upload replaces only those groups'
lessons, a row for any other group refuses the whole file
(`timetable_not_yours`), and a temporary change of another Class still keeps its
box. A group a new group cannot make but an older one can, drawn from the Sections of two Classes, stays the admin's: the holder is shown its lessons
without Edit or Remove and is not offered it, and a file row for it is named as the admin's. The admin still enters every week, and only the admin changes the
bell times and the rooms. Mr Dev (teacher; Maths, Class 6), given the job for
Classes 9 to 12, enters 9-A's week but not 3-A's; Ms Pillai (teacher; Class
teacher of 10-A), not holding it, enters none.

On screen the holder has a Timetable page of their own
(`app/[school]/timetable/`), from "Timetable" in the side menu after
Substitution, which only a holder sees (migration `20261213140000` keeps it
out of the suggested Quick links): the current session, each Section of their
Classes leading to its week, the same grid as School set-up's
(`app/[school]/admin/timetable/sections/[sectionId]/view.tsx`, shared), and
Upload from Excel, whose template lists only their Sections and the subjects
taught to them and whose check names a row for any other Section ("3-A is not
in the Classes you enter the timetable for."). The admin opening it is sent to
School set-up's page; anyone else on the staff is told who enters the weeks.
The actions ask `gateTimetable()` (`app/[school]/admin/action-gate.ts`): the
admin, or whoever `sections_i_timetable()` gives a Section of this school
today, the database's own answer; the bell times and rooms keep
`gateAdmin()`. The holder's check of a file weighs it against the whole
session's week and every plan that made a lesson temporary, as the save does:
since migration 20261213120000 two read-only functions, `timetable_leave_plans()`
and `timetable_notice_plans()`, give the holder those plan records, which the
tables show a teacher only for themselves. Which groups are the holder's is worked out again on screen
(`lib/timetable/holder.ts`), and the tenant suite compares it with
`writes_timetable_for_group()` group by group.

## Who arranges cover

The responsibility `arrangement_in_charge` ("Substitution in Charge") is one of
the Principal kind's presets (`lib/school/presets.ts`), given on the Staff page
for some Classes or the whole school, with dates, like any other.

Decided by Harsh on 5 Dec 2026 (audit F-260): it is called "Substitution in Charge",
an add-on responsibility the school can give to any employee, and who holds
it is settled with each school in its onboarding week. The admin can give it
to anyone. Migration 20261209110000 renamed the preset in every school whose
list still read "Arrangement in-charge" (a school that renamed it keeps its
own name) and in the list a new school starts with; the code
`arrangement_in_charge`, which the functions below read, stays.

- `sections_i_arrange()` lists the Sections the signed-in person arranges
  substitutions for today: those of the Classes their Substitution in Charge
  covers (every Section when it names no Class); for the principal, from her
  joining day, those of every Class that no current Substitution in Charge who
  has joined holds, so she arranges a newcomer's Classes until their first day
  (the admin account holding it counts from the day it is set up); and for the
  admin, every Section of their school (20261213160000; the joining day,
  20261225020000, #1580). Who is told about a leaver's lessons
  (`cover_arrangers_on()`) does not ask this function and leaves the admin out.
- `sections_i_am_reminded_of()` lists the Sections whose substitutions
  "Waiting for you" reminds the signed-in person of (the days needing a
  substitute, a leaver's lessons nobody has taken over, and the re-check
  cards): the same as `sections_i_arrange()` gives by the job or as the
  principal, and for the admin only a Section nobody else who has joined
  arranges: nobody `cover_arrangers_on()` names has joined (it names only people
  who have, 20261226060000, #1760), and no principal with a sign-in, at the school
  today and joined, stands in for it, as she does where no Substitution in
  Charge who has joined holds its Class, with a sign-in or without one. So a
  principal who has left, or whose first day is ahead, leaves the admin
  reminded (#1580). So nobody is reminded twice, as the admin is not
  asked to take attendance registers (#1025), and a school its admin runs
  alone still has someone told.
- `schools_i_arrange()` lists the schools where they arrange cover for any
  Section, or are the principal.
- `arranges_for_staff()` and `arranges_for_lesson()` answer the same question
  for one teacher's lessons or one lesson, for the functions below only.

## Absences

`staff_absences`: a member of staff away from one day to the day it ends (at
most 31 days), the whole day, or chosen periods of a single day; an optional
reason from a short list (unwell, family emergency, personal, training, school
duty, other);
whether she said so herself (`self`), an in-charge did (`in_charge`) or her
approved leave made it (`leave`, which may run up to a year; `docs/leave.md`);
and, when she is back, `withdrawn_at` and `withdrawn_by`; and, for a leave
whose last day she brought forward ahead of time, the last day it first had,
when and by whom (`ends_on_was`, `shortened_at`, `shortened_by`, since
`20261122020000`; `docs/leave.md`, `change_leave_last_day()`). Nothing is
deleted.

Since `20261117060000` an absence she or an in-charge reports for the same
day, unless it is for training or school duty, becomes leave by itself
(Casual, then Medical, then without pay), and withdrawing an absence gives
back the leave's days from her return; `docs/leave.md`, "Leave and absences".
Since `20261121090000` such an absence is a same-day emergency: it takes her
words (`p_note`, kept apart from the absence for whoever approves her leave)
and whoever approves her leave decides once whether it stays paid;
`docs/leave.md`, "Same-day emergency leave".

Read by the person herself, the admin, and whoever arranges cover anywhere in
the school (they must know who is away to know who is free); the principal
always arranges for somewhere, so reads them too. Never by a substitute or a
colleague as such, and never by a parent. Why she is away is read only by
herself, whoever approves her leave today, the principal, the admin and
whoever arranges substitutions today for a Section she teaches in the
absence's days (Harsh, 5 Dec 2026, audit F-071; the admin sees everything):
the app reads it through `absence_reasons(school, absences)`
(20261208130000), and Mr Arun, who arranges substitutions for Classes 9 to 12
only, sees that Mrs Sharma (Class 3) is away and no reason. Nobody signed in
selects the `reason` column of `staff_absences` itself, not even the principal
or Mrs Sharma: every other column is granted to signed-in people one by one,
and `reason` only through `absence_reasons()` (20261208150000, the second
step). A column added to `staff_absences` later needs its own grant.

Written only through these functions, each granted to signed-in people and
checking inside, and by the leave functions for an approved leave
(`docs/leave.md`):

- `report_absence(school, staff, starts, ends, periods, reason, key, note)`: she
  herself, or whoever arranges cover for her lessons on those days. Today up to
  14 days ahead. Her own day ahead is leave, not an absence (decided by Harsh
  on 5 Dec 2026, audit F-179): the screens and the Rahat bar send it as a
  leave application, and since 20261216110000 the database refuses her own
  absence starting after today too, while the school offers a kind of leave
  (`absence_ahead_is_leave`, #1219). A
  second press with the same key returns the same absence,
  even when both arrive at once. Her own covers still to come in the absence
  are called off (see Cover).
  Hints: `absence_not_staff`, `absence_not_yours`, `absence_when`,
  `absence_after_leaving`, `absence_periods`, `absence_reason`,
  `absence_already`, `absence_note`.
- `withdraw_absence(absence)`: she is back. She, or whoever arranges her
  cover, may withdraw it at any time (since `20261209130000`, audit F-177;
  before then she could only while no cover for it was still to come,
  `absence_has_cover`), which calls off the covers still to come
  (`absence_withdrawn`), telling each substitute she is back, and keeps those
  already taught. Hints: `absence_unknown`, `absence_when`,
  `absence_not_yours`. An absence her approved leave made (source `leave`) is
  withdrawn only by her or whoever approves her leave, as ending the leave,
  with the leave's hints `leave_not_yours` and `leave_sick_day`
  (`docs/leave.md`).

## Cover

`substitutions`: one lesson on one date, the absence it covers, a substitute or
supervision, the member of staff covering, who confirmed it and when, and, if
it was called off, when, by whom and why (`changed`, `absence_withdrawn`,
`substitute_away`, `lesson_ended`, `cancelled`, since migration
`20261121150000` `school_closed`, called off through Rahat's card because the
calendar now closes the day (`docs/recheck.md`), and since migration
`20261121160000` `plan_applied`, when Apply on the plan for a long leave gave
the class to a colleague for her leave: its substitute reads "A colleague now
teaches this class while its teacher is on leave", and since migration
`20261122010000` `plan_ended`, when her leave ended early and the class came
back to her, `docs/leave.md`, "The plan for a long leave"), and since migration
`20261201120000` `notice_plan`, when Apply on the plan for a leaver's notice
period, or her last day moved after it, gave the class's lesson that day to
another teacher, or moved a colleague's own lesson to another period for an
approved swap, and since migration `20261201130000` also when a leaver's last
day moved later or was cleared, or the admin gave her lesson to another
teacher or ended it, for a substitute still to come with no absence behind it,
`docs/leaving.md`), and since migration `20261209190000`
`timetable_replaced`, when a new timetable upload took its lesson off from the
day it was saved. One live cover per lesson and
date. Every member of staff reads
them, as they read the staffroom board; the reason for the absence is not on
this row.

- `confirm_cover(school, items)`: the in-charge's one tap. Every item is a
  lesson, a date, a kind and a person; all are saved or none. For each, the
  person confirming arranges cover for that lesson's Section, the date is today
  up to 14 days ahead and the lesson falls on it and has not ended, its teacher
  is away then or has left the school by then (a leaver's lesson nobody has
  taken over: the substitution has no absence behind it, migration
  20261201130000), and whoever covers is on the staff, not the admin, has not
  left, is not away and is free: no lesson of their own in that period that
  day and no other cover then. Reading the absence waits for an "I'm back"
  pressed at the same moment, and reading the lesson waits for an admin
  changing it or closing its group at that moment, so no cover is saved for a
  teacher who is in school or a lesson that has changed. The same person and kind again keeps the row;
  another replaces it, and the first stays on record as `changed`. A lesson
  of a group that has closed by that day takes no cover. Hints:
  `cover_not_staff`, `cover_items`, `cover_lesson_unknown`, `cover_not_yours`,
  `cover_when`, `cover_lesson_not_that_day`, `cover_past`,
  `cover_teacher_present`, `cover_kind`, `cover_staff_unknown`,
  `cover_staff_left`, `cover_staff_away`, `cover_staff_busy`.
- `cancel_cover(substitution)`: whoever arranges it calls one cover off before
  its period ends. Hints: `cover_unknown`, `cover_not_yours`, `cover_past`.

If whoever covers is later reported away themselves, `report_absence()` calls
off their covers still to come in that absence (`substitute_away`), and those
classes need cover again; the admin cannot give them a lesson in a period they
cover. When a teaching group closes, however it is closed, the trigger
`teaching_groups_close_covers` calls off its covers still to come from that
day (`lesson_ended`, by whoever closed it). A cover by someone whose last day
has since passed stays on the record, and the Substitution page will show that class
as needing cover; My calendar and the Rahat bar count it as no cover too.

### Counting covers

A holiday the school adds to its calendar after a cover was confirmed calls
off nothing by itself. Whoever arranges the cover gets one card asking
"Call off Ms Rao's substitution for Period 4, Maths, 4-A on Friday 27 November?",
with Call off and "Keep the substitution"; should the holiday be taken back, a
cover called off that way is offered back ("Put … back?"), and one kept
stands as it was (`docs/recheck.md`; migration `20261121150000`, which
replaced the settlement of #868 of 17 November 2026). Called off, the cover
keeps its own reason, `school_closed`. Until then, a lesson the school does
not teach that day is no duty, so its cover is not counted. `coversTaught()` (`lib/timetable/cover-count.ts`,
pure, with its test) keeps the covers whose lesson is taught on the cover's day
by the calendar (`lessonsOn()`), and `readCountedCovers()` in
`app/[school]/cover/read.ts` reads each cover's lesson, group and Sections,
whatever session they belong to. Rahat's "fewest substitutions this month" counts
these, and so does its most covers a day for one person (`cover_max_a_day`).
A cover whose lesson could not be read is counted, since only a lesson known
not to be taught that day leaves the count. Such a cover still makes its
person busy in its period, since `confirm_cover()` counts every cover that
stands, and the Substitution page and My calendar leave it out. On a
day closed for only some Classes, the Substitution page does not list it, so the
card is how the in-charge calls it off; kept, it keeps its person out of
that period's choices for the Classes still at school.

The database holds only what may never be broken. Rahat's order of suggestion
(decision 5) lives in the app, read from three school settings
(`lib/settings/registry.ts`, `school_setting_is_valid()`):

| Setting | Values | Default |
|---|---|---|
| `cover_max_a_day` | Most covers Rahat suggests for one person in a day, 1 to 8 | 2 |
| `cover_principal` | `never`, or `last` (offered last, only when nobody else is free) | `never` |
| `cover_order` | `knows_the_class` (teaches that Section or subject first) or `fewest_covers` (fewest covers this month first), after "free that period" | `knows_the_class` |

## The Substitution page

The screens of absences and cover, with no database change of their own: the
functions above hold every rule that may never be broken and check them again
inside each save, so the screens only propose.

- **"Can't come"** on the home page, folded under "Waiting for you",
  for anyone on the staff who teaches a lesson in today's session or has an
  absence still to come (the admin teaches none): From and To (today up to 14
  days ahead, at most 31 days, and never past her own last day at the school,
  which `report_absence()` and `apply_leave()` refuse; `absenceFormDays()` in `lib/leave/form-days.ts`, #1124), the whole day or some periods of one day (each
  period with the lesson she teaches then, "Period 2 (English, 3-A)"), and a
  reason from the short list or none. Once the school offers a kind of leave,
  her own today is an emergency: the reason is required, one of Unwell or
  medical, Family emergency or Other emergency, with a line of her words
  (`docs/leave.md`, "Same-day emergency leave"), and today is worked out again
  at the press (#909). Her own day ahead is leave: once From is
  a later day, the form asks the kind of leave, the whole day or half of one
  day, and a note instead, and applies for it (`apply_leave()`; `docs/leave.md`,
  "What leave changes elsewhere"). Below it, "You said you're away" lists
  her absences still to come, each with "Cancel absence"
  (`withdraw_absence()`), also once a substitute is confirmed;
  its words show under the list, since its line goes, and clears the
  form's "Sent." (#856). An absence her approved leave made reads "On leave"
  with "Open Leave" instead, and the heading reads "You're away".
  `app/[school]/cover/AbsenceForm.tsx` and `MyAbsences.tsx`, read by
  `readMyAbsences()` in `app/[school]/cover/read.ts`.
- **The Substitution page**, `/<school>/cover` (`app/[school]/cover/page.tsx`), for
  whoever arranges cover (`sections_i_arrange()`); anyone else reads "Cover is
  arranged by others here". Every member of staff may still read every
  substitution, never its reason (decided by Harsh on 5 Dec 2026, audit
  F-280); the Rahat bar's "Who is substituting…" answers it
  ([From the Rahat bar](#from-the-rahat-bar)). A strip of days, today and the next 14, says how
  many teachers in the person's Sections are away on each; `?on=` chooses the
  day. "Mark a teacher absent" is the same form with a Teacher choice (those
  who teach in the person's Sections, never the person themselves, whose own
  absence is "Can't come", and no one whose last day has passed),
  and for today an optional "What they
  said", for whoever approves their leave. `report_absence()` refuses an
  absence that runs past a last day, so the form offers a teacher only when
  its first day is not after hers, and its last day stops at hers
  (`markableOn()`, `offeredFrom()` and `lastDayTo()` in `lib/timetable/cover-day.ts`,
  and `absenceFormDays()` in `lib/leave/form-days.ts`, whose limits the
  tenant-isolation suite compares with `report_absence()` and `apply_leave()`;
  #1121, #1124). Then a card for each teacher away that
  day with a lesson in the person's Sections, in the order the absences were
  reported, then anyone else away who teaches there, with no rows: their
  absences ("Today, Period 2 and Period 3", the reason, "Said so on Rahat",
  "Marked absent by …" or "On leave", never the kind of leave) with "Back after
  all", or "Back since 10:05 am" for one taken back that day, and a table of
  their lessons in the order the day runs. A teacher on leave is marked back
  only by her or whoever approves her leave, since that ends it ("Their leave ends
  from now"); anyone else reads "Ended by them or whoever approves their
  leave". Each lesson shows "Over" once its period has ended
  today, its confirmed cover with "Change" and "Call off", or a choice of
  everyone free then, as a substitute or supervision, opening on Rahat's
  suggestion, tagged "Rahat" with its one-line reason. "Confirm 2 substitutions"
  saves the day's choices in one `confirm_cover()` call, all or nothing; one
  person chosen twice in one period, or a period that ended while the page was
  open, is named before anything is sent. Only the latest action speaks
  (#856): "Substitution called off." and "Mrs Sharma is marked back." show under the
  day's heading, since their row or card goes, and each new action clears
  what an earlier one said (`app/[school]/cover/voice.tsx`).
  `app/[school]/cover/CoverDay.tsx`. Below them, in the same form, "Lessons of teachers who
  have left" (#1106; L6b of `docs/leaving-plan.md`): for each teacher whose last day has passed, the lessons
  that day in the person's Sections that are still hers in the timetable,
  "Their last day was Monday 30 November.",
  each lesson with Rahat's suggestion and whom else the person may choose, as
  for a teacher who is away, or "Over" once its period has ended today. One
  Confirm saves them with the rest: `confirm_cover()` (migration
  `20261201130000`) accepts a lesson whose teacher has left the school by that
  day, with no absence behind it (`substitutions.absence_id` is empty), and
  makes every other check it makes for an absence. If her last day is then
  moved later or cleared, the substitutes for periods still to come on the days
  she teaches again are called off (`notice_plan`); one already taught stays
  on record and counts, and so does a substitute arranged for an absence of hers. When the admin ends her lesson in the timetable, or
  gives it to another teacher, its substitutes for the days it no longer
  covers are called off as the change is saved (`notice_plan`), instead of
  the change being refused. Rahat suggests for those away first and for her
  lessons only from whoever is still free after them, and a lesson of hers
  with a substitute for its day no longer counts for her card in Waiting for
  you (`leftOnDay()`). The page still says the admin gives each lesson
  to another teacher in School set-up › Timetable (on the Section's week,
  Edit). On a day ahead whose teacher's last day has not
  passed yet, it reads "Their last day is …" and says the admin gives the
  lessons away the day after it, since a change in the timetable starts the
  day it is made and would take them off her early. A lesson the admin gave to another teacher has ended
  and is that teacher's lesson from then, so it leaves the list; a lesson an
  absence of hers still takes her out of stays on her card among those away.
  The Rahat bar's "Arrange substitutions" still covers only those away.
  Reached from "Substitution" in the side menu,
  after Workspace, for whoever arranges cover at the school
  (`readMenuReach()` in `app/[school]/menu-reach.ts`; migration
  `20261116213000` keeps it out of habits' suggested Quick links), from "Arrange substitutions" in Waiting for you and under it. The page can be pinned in Quick links by whoever
  arranges cover.
- **Waiting for you**, for whoever arranges cover: one item a day, today or
  one of the next 14, with a period in their Sections still needing cover ("2
  periods need cover tomorrow", "Mrs Sharma is away."), due that day, until
  every period is covered or over (`app/[school]/cover/waiting-item.ts`, read
  by `readCoverNeeds()`). For everyone else one read of the absences answers,
  and nobody away answers for everyone. Beside them, one item for each teacher
  whose lessons there will have no teacher in those days because her last day
  passes, "Mrs Gupta's lessons have no teacher from Friday 1 January" ("today"
  once it has passed), with her last day and the admin's way out (on the day
  after it, while it has not passed), due on the
  first such day and opening the page on it, until the admin gives each lesson
  away (`leftWaitingItems()`, read by `readLeftNeeds()`). Until someone has a
  last day, one read of the staff with one answers for everyone.
- **Cover suggestions** in School set-up › Timetable
  (`app/[school]/admin/timetable/CoverRules.tsx`, `saveCoverRules()` in
  `app/actions/setup-settings.ts`): the three settings below, saved together.

What one day shows is worked out in `lib/timetable/cover-day.ts` (pure, with
its test): the lessons taught that day are those of its weekday within their
dates, their group not closed, and some Section of the group at school that day
by the school's calendar (a Class closed on a second Saturday has no lessons
to cover). A lesson needs cover when the absence reported earliest takes its
teacher out of that period, as `confirm_cover()` reads it: an absence taken
back counts for the periods that began before she said she was back, to the
second, so a teacher back at 10:05 still leaves her 9:40 period to cover and
is free from the next. The lessons of a teacher whose last day has passed,
in periods no absence of hers takes her out of, are read on the same
reading with `leavers` (`buildCoverDay()`, L6b), and apart for Waiting for
you (`leftOnDay()`), where a lesson whose substitute has herself left by that
day still counts as needing one; the strip of days counts only those away.
The strip of days counts as the day's list shows
(`listedFor()`): someone marked back counts only when that took her out of one
of her lessons in the person's Sections, so back at 8:50 with her only lesson
there in Period 3 is not counted. Whoever may cover is on the staff, not the admin, has not left by
that day, and teaches in the week or is the principal; free means no lesson of
their own in that period by the timetable (a teacher of a Class the calendar
closes is still counted busy, as `confirm_cover()` counts her), no other
cover, and not away then.

Rahat's suggestion (`lib/timetable/suggest.ts`, pure, with its test) takes the
periods in the order the day runs: someone free then, never the absent
teacher; then, by `cover_order`, whoever teaches that Section (and better,
that Section and the subject) or that subject, or whoever covered least this
month; then by name. Each suggestion counts against the next, so nobody is put
forward for two classes in one period or more than `cover_max_a_day` covers in
the day, counting covers already confirmed. The principal is suggested never,
or with `cover_principal` set to `last` only when nobody else is free, and is
among the choices the person arranging can pick only when the setting is `last`,
and then last in the list (`choicesFor`). Decided by Harsh on 5 Dec 2026 (audit
F-259): the principal is never the substitute unless the school switches it on.
Whoever already covers a period stays in its list, the principal too, so the page
still shows who it is. The setting shapes what Rahat suggests and what the page and
the Rahat bar offer, and since migration 20261209120000 `confirm_cover()` holds it
too (#1238): while it is `never`, or unset, it refuses the principal
(`cover_staff_principal`), so a page left open from before the setting was
switched off cannot confirm her; a substitution she already holds, confirmed
again unchanged, stands. "The principal" is counted the same way on both sides:
someone on the Principal kind of account who is not in charge of only some
Classes that day (`isThePrincipal()` in `lib/timetable/cover-day.ts`; the tenant
suite compares the two). A substitute teaches the lesson, so only someone who
teaches the subject is suggested as one; anyone else supervises. "This month"
is the covers confirmed and not called off in the day's calendar month, and a
person's covers in the day are theirs that day, each of a lesson taught on its
day ([Counting covers](#counting-covers)).

The database's refusals are put into words in `app/[school]/cover/refusals.ts`;
its test keeps the list equal to the hints the migration raises. A refusal only
an out-of-date page could send asks the person to reload. The reason for an
absence shows only to the teacher, whoever arranges cover, the principal and
the admin, as the table's row rule allows; whoever covers never reads it.

## A teacher's own week

Each teacher's lessons are on their own My calendar (`docs/my-calendar.md`),
with no database change: lessons, covers and bell times are read by all staff,
and a teacher's absences by the teacher herself. `readMyLessons()` in
`app/[school]/cover/read.ts` reads, for the days shown, her lessons in the
sessions touching them, the covers of them that stand, the lessons of others
she covers and her own absences; `teachingSlots()` in
`lib/timetable/my-lessons.ts` lays them out day by day.

- **Her own lessons**, at each period's bell time on the weekdays they fall on,
  by the session that day is in: "8:40 am, Period 2", "English, 3-A", the times
  and the room. A day the school calendar closes the lesson's Classes, a group
  that has closed, and a day outside every session have none.
- **A lesson she is away for**, dashed: "8:40 am, Period 2, you're away", and
  "Ms Rao substitutes" once a cover stands; its card says "Ms Rao teaches it for
  you" (or "sits with the class"), or that nobody covers it yet. A period that
  began before she said she was back stays away, as `confirm_cover()` reads it.
- **A lesson she covers**, with a coloured edge: "10:20 am, Period 4, substitution",
  "Maths, 4-A", "For Mr Mehta"; its card says whether she teaches the lesson
  or sits with the class. A cover called off is gone, and so is one on a day
  the calendar closed after it was confirmed: a holiday added later calls off
  nothing, but a lesson the school does not teach that day is no duty.

The month keeps the covers and the lessons she is away for, and leaves out the
lessons she simply teaches, which would fill every day alike; the week shows
them all. The admin teaches no lesson, so nothing is read for them. The Rahat
bar's calendar read (`my_calendar`) lists them the same way
([From the Rahat bar](#from-the-rahat-bar)).

## Substitutions this month

The owner's decision 8a: Rahat counts covers per teacher each month for the
principal, and pay stays outside Rahat. A count per teacher, never the covers
one by one, since the principal sees the school as numbers. No database
change: covers, lessons and names are read by all staff, under the
principal's own sign-in.

- **The tile.** "Substitutions this month" sits under "Your school at a glance" on
  the home page of the principal and the admin, beside Salaries. It shows the month's covers
  large, then "substitutions in November 2026, by 6 teachers", then "3 of them are
  still to come" when some are on a day after today, and **See each teacher's
  covers**. With none it says "No substitutions in November 2026 yet."; a count that
  could not be read says so in place of a number, and the home page still
  opens (`readCoversTile()` in `app/[school]/cover/month-read.ts`, its words
  in `month-copy.ts`).
- **The page**, `/<school>/cover/month` (`app/[school]/cover/month/page.tsx`):
  "Substitutions in November 2026", "14 substitutions by 6 teachers." and a row per teacher
  with a cover that month, the most first, then by name: their covers, how
  many they taught (a substitute) and sat with the class (supervision), and,
  while some are on a day after today, how many are still to come. "Everyone else
  on the staff has no covers" closes it. `?m=2026-10` opens another month;
  Other months steps back, and forward up to the month of the last
  day cover can be arranged for.
- **Who.** The principal as the database knows them (`schools_i_principal()`:
  the Principal kind, not an in-charge of only some Classes), as the Salaries
  tile asks it, and the admin, who sees every tile the principal sees (Harsh, 13 December 2026).
  Everyone else finds the page not there and sees no tile.
- **What counts** (`coverMonth()` in `lib/timetable/cover-month.ts`, pure,
  with its test): the covers that stand on any day of the month, the days
  still to come included, as Rahat's "fewest substitutions this month" counts them,
  and only those whose lesson is taught that day
  ([Counting covers](#counting-covers)). A cover by someone who has since left
  still counts, under their name.

## From the Rahat bar

The bar's timetable tools, built one at a time (docs/rahat-bar.md, section 4).
Each reads and writes as the screen it stands for, under the person's own
sign-in, and each change is a card the person approves.

- **"I can't come"** (`lib/agent/tools/cover.ts`, `report_absence`; the card
  in `lib/agent/changes/cover.ts`, its server half in `cover-run.ts`). A
  teacher tells Rahat they can't come, and the card is the absence their home
  page's "Can't come" sends: today, the whole day or some periods,
  named as the person names them ("Period 3", "3") against today's bell
  times, or from today for several days up to 31, with a reason only when
  they gave one. Once the school offers a kind of leave, today is an
  emergency: the card needs one of its three reasons and a line in their
  words, Rahat asks for whichever they left out, and Edit then changes only
  those two. A later day away is leave, as on the home page, so Rahat
  proposes the Leave page's application for it instead (`apply_for_leave`,
  `docs/leave.md`, "From the Rahat bar"); only when the school offers no
  kind of leave is a day in the next 14 an absence here. The card says when, the reason, the lessons that
  will need cover (eight by name, the rest counted), any cover of their own
  that `report_absence()` calls off, and "Whoever arranges substitutions for your
  classes sees it at once and chooses who takes each one." Edit changes only
  the reason, so the lessons on the card always match its days. Rahat
  proposes nothing for the admin, for someone who teaches no lesson this
  session (the home page shows them no form either) unless it is today's
  emergency at a school that offers a kind of leave, which they send as the
  Leave page does, for a period already
  over today, or for days they already said they can't come; it says each in
  words. Approve sends through `reportMyAbsence()` in `app/actions/cover.ts`,
  which takes who is away from the sign-in, never from the card, with the
  card as the press's key; a card for some periods of a day sends nothing
  once the first of them is over on that day, since `report_absence()` does
  not ask. Undo
  is "Cancel absence" (`withdrawAbsence()`) while the absence is as
  Rahat left it: once it was taken back, or a cover of it arranged, Undo
  leaves it and says so, never calling that cover off. A cover of theirs it
  called off stays called off. Some periods are named from today's session's
  bell times, so a day in the next session takes the whole day. Marking a
  colleague absent stays on the Substitution page.
- **"Who is substituting in 3-A's Period 2?"** (`section_timetable` in
  `lib/agent/tools/cover.ts`; the read is `readSectionDay()` in
  `app/[school]/cover/read.ts`, its pure half `lib/timetable/section-day.ts`).
  Any member of staff asks about any Section of this session, for one period
  or the whole day, from a week back to two weeks ahead. Rahat answers each
  lesson's period and times, its subject or option group, its teacher and
  room, and while a cover stands who covers it and how: teaching the lesson
  (substitute) or sitting with the class (supervision). A cover by someone
  whose last day has passed is no cover, as on the Substitution page. Both groups of a
  period the Section splits for (its Hindi and Sanskrit) are listed. It reads
  what every member of staff reads (bell times, lessons, covers and names),
  never absences, so it never says who is away or why: a lesson with no cover
  is the timetable's, and whether its teacher is away and not yet covered is
  the Substitution page's. It says so when the day has no session, falls in another
  session (whose Sections are not this one's), or the calendar closes the
  Section's Class, and lists the periods when none fits the name asked.
- **Lessons in the calendar read.** `my_calendar` lists a teacher's lessons
  and covers as My calendar does (`readMyLessons()`): over a week or less
  every lesson at its period's time with the room, one they are away for with
  who covers it, and a colleague's lesson they cover; over more than a week
  only the covers and the lessons they are away for, as the month shows them.
  The admin teaches none.
- **"Arrange substitutions"** (`arrange_cover` in `lib/agent/tools/cover.ts`; the card
  in `lib/agent/changes/arrange-cover.ts`, its server half in
  `arrange-cover-run.ts`). Whoever arranges cover asks Rahat to cover a day,
  today or one of the next 14, everyone away or one teacher, and Rahat
  proposes a cover for each period that still needs one in the Classes they
  arrange for: the Substitution page's own suggestion (`readCoverPage()`), with its
  one-line reason ("Free in Period 1, and teaches 3-A."), or the colleague
  they named for a period ("Put Mr Khan on 3-A's Period 3"), taken only from
  those the page offers for it, and marked when they already have as many
  covers that day as Rahat would suggest. A period whose cover has left the
  school needs cover again, and the card says whom it replaces. A period
  nobody is free for within the cover rules is named on the card and left
  for the Substitution page, and so is one whose suggestion the person put on
  another lesson then. Rahat asks which lesson, period or colleague when the
  words fit several or none, never puts one colleague in two classes at
  once, and proposes nothing for someone who arranges no cover. Approve is
  the page's "Confirm substitutions" (`confirmCovers()`, `confirm_cover()`), all or
  nothing. Just before confirming, Rahat checks that nobody has arranged one
  of the card's periods since, since `confirm_cover()` would replace that
  cover; if someone has, nothing is confirmed and the person is told (a
  colleague confirming in the same instant could still be replaced, as with
  two people pressing Confirm on the page at once). A card confirms nothing
  once the first of its periods is over on its day. Each teacher sees
  their cover at once, so the card says before the tap that it can't be
  undone here: a cover is changed or called off on the Substitution page, as is
  marking a teacher absent.

## The first lesson's register

`registers_i_cover()` (migration 20261208100000, `lib/attendance/takers.ts`)
lists a Section's register for today to the first teacher to teach that
Section today, from the start of her lesson by Rahat's clock, while nobody
else has marked a child there today and nobody else was named for it or took
on the Class teacher's or the admin's cover request (audit F-266, 5 Dec 2026, with F-046, 8
Dec 2026; [The owner's decisions](#the-owners-decisions)). The first lesson is
the Section's earliest lesson of the weekday, in its dates and in a group not
closed; its teacher is the substitute when a cover of it stands, and otherwise
the lesson's own teacher unless she is away that day or that period. A teacher
whose joining day is still ahead is passed over, unless that is the admin
account, and the next lesson counts (#1760, 20261226060000). Period 2
counts when Period 1 has no lesson for the Section (Mr Arun, 3-A); a later
teacher gets nothing (Ms Iyer, Period 5). Her own marks keep it open to her;
once anyone else marks a child, it is theirs. `registers_open_on(day, clock)`
holds the rule apart from the clock, so the tenant-isolation suite checks it
on a school day of its choosing. "Waiting for you" tells her: "No one has
taken 3-A's attendance yet. Your lesson is its first today, so you can take
it." (`lib/waiting/register-item.ts`), and the register says why it is open:
"Nobody has taken 3-A's attendance yet and you teach its first lesson today,
so this register is open to you until the end of the day." Someone who keeps
that register (its Class teacher, the admin) sees nothing new on it. This
replaces 20261115060000's first-period branch, which opened it only to a
substitute of an absent Class teacher's lesson.

## Telling people

Each cover is told to the people the brief names (its question 5), with no
database change: covers, lessons, bell times and names are read by all staff.
`readCoverNews()` in `app/[school]/cover/read.ts` reads the school's covers of
today and the next 14 days, standing or called off, and keeps those that
concern the person; `coverNews()` in `app/[school]/cover/news.ts` makes the
items, read once per request for both lists (`news-reads.ts`).
Parents read through their own function, since a parent reads no staff rows
(Harsh, 5 Dec 2026, audit F-281; migration 20261209140000):
`parent_child_substitutions()` carries the confirmation gate and answers, for
today in India only, the substitutions still standing for the lessons of the
child's own Section; `lib/waiting/substitution-items.ts` makes one line each
under "For your information", with no alert, and GET `/api/parent/waiting`
reads it. On Monday 14 December Aarav's mother reads "Maths, Period 2: taken
today by Mr Arun as substitute" ("…: Mr Arun sits with the class today" for
supervision); parents of 3-B read nothing of it, and a substitution called off
before the day is gone. It never says why or who is away. Reading: a custom
group's lesson (a batch of some children) is left out, because Rahat records
no list of which children are in a custom group.
Nobody is told of a cover they confirmed or called off themselves.
A cover still standing on a day the school calendar closed after it was
confirmed makes no item, as on My calendar, until whoever arranges it
answers its card (`docs/recheck.md`). Called off through the card
(`school_closed`), it tells whoever was to cover and the teacher who is away
that the school is closed that day now. Called off any other way on such a
day, it makes none, since there was nothing to cover. A cover called off for a lesson that then ended, by its
group closing or by a timetable change (which must wait until no cover
stands on it), still tells why.

- **Whoever covers, on the day**: in "Waiting for you" and the bell, from the
  day's start until the period ends, as today's meetings are: "Substitution:
  Period 2, English, 3-A", "Today, 8:40 am to 9:20 am, in Room 12 · Substitute for Mrs
  Sharma" (or "Supervision for…"). It opens My calendar on the day; the
  earliest cover in a Section whose register is open to them today because
  they were named for it or took on a cover request (`registers_i_cover()`)
  opens the register instead, "Take attendance". A register open to them as
  the Section's first lesson has its own item instead ("No one has taken
  3-A's attendance yet", above).
- **Whoever covers, before the day**: in "For your information", from when it
  was confirmed, "Your substitution: Period 2, English, 3-A on Thursday 19 November";
  once called off, "Your substitution for … is called off" with why ("Mrs Sharma is
  back.", "Someone else takes it now.", "You're marked away then.", "The
  lesson's group has closed."). A cover called off and given to them again,
  as when its kind changes, says nothing: the newer cover speaks for it,
  standing or called off in its turn (#871).
- **The teacher who is away**: "Ms Rao takes your Period 2, English, 3-A
  tomorrow", and "Ms Rao no longer takes…" when the one covering is away too
  or whoever arranges cover called it off. A cover changed to someone else is
  the new cover's news, and one called off because she is back is no news to
  her.
- **The Section's Class teacher**, when the lesson is not hers and she does not
  cover it: "Ms Rao takes Period 2 in 3-A tomorrow", "Maths, 3-A · Mr Iyer is
  away · 8:40 am to 9:20 am", opening Your Class; gone once called off.
- **Whoever confirmed it**, once it is called off because the teacher is back
  by someone else's press: she may say so herself at any time, or her leave
  may be shortened (audit F-177; the Substitution in Charge stays aware,
  F-281): "Mrs Sharma is back tomorrow", "Ms Rao's substitution for Period 2,
  English, 3-A is called off.", opening the Substitution page on that day.
  One line for each press, however many periods it freed ("2 substitutions
  are called off: …"), and none once anyone is confirmed for that lesson and
  day again. It goes to whoever pressed Confirm, which is the Substitution in
  Charge of those Classes unless they changed since.

Each item of "For your information" stays until its day has passed or the
person clears it, and its key names its cover. The admin covers nothing,
teaches nothing and is no Class teacher, so nothing is read for them.

## Still to build

Nothing in the order agreed for this flow is left. Telling people
([Telling people](#telling-people)), each teacher's own week
([A teacher's own week](#a-teachers-own-week)), the Rahat bar's timetable
tools ([From the Rahat bar](#from-the-rahat-bar)) and the principal's
"Substitutions this month" ([Substitutions this month](#substitutions-this-month)) are built.

Not planned: merging, cancelling or swapping periods; paying for a
substitution, since a substitution never changes pay, which follows the days a
person works (Harsh, 5 Dec 2026, audit F-070); period-wise attendance;
separate bell times for a wing or shift. Leave writes its own absences
(`docs/leave.md`).

Decided by Harsh on 5 Dec 2026 and not built yet: Rahat making the timetable
from the school's own rules, learned in its onboarding week (audit F-251).
Built since 20261213100000: making the timetable as a responsibility any
employee can hold, "Timetable in Charge", with a Timetable page of its own
(audit F-250).
Built since 20261213120000: two read-only functions, `timetable_leave_plans()` and
`timetable_notice_plans()`, giving the admin and a Timetable in Charge of a school
the plan records a check of an uploaded week needs (audit F-250), which the
holder's own check of a file reads.
Built since 20261209190000: a new upload replacing the year's timetable, with
an exam or event day's change, a colleague's leave lessons and a leaver's handed-on class left on their days, told by the records that made them (audit F-157; Harsh, 13 December 2026).
Built since 20261209140000: telling parents of a substitution, as a quiet
line on the day (audit F-281), left out on a day the calendar closed after it was
confirmed, as the staff screens leave it out.
Built since 20261209130000: a teacher always able to end her own leave or
absence herself once a substitution is confirmed (audit F-177).
Built since 20261209110000: the name "Substitution in Charge" (audit F-260).
Built since 20261208100000: who takes a Section's attendance register (its
Class teacher, the teacher she names for the day, the admin, and then the
first teacher to teach the Section that day; audit F-046, with F-266 of 5 Dec
2026; [The owner's decisions](#the-owners-decisions)); the screen to name a
teacher for the day is not built yet.
