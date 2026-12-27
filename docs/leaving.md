---
purpose: What Rahat does when a member of staff or a child leaves the school, as built, starting with the registry of every link a person can have and what happens to each on the person's last day
read_when: Adding or changing a table that names a member of staff, a child, a family or a sign-in (npm test fails until its row is here), changing what a last day does, or building any part of docs/leaving-plan.md
kind: living
verified: 2026-12-27 at 7aca33de
---
# When someone leaves the school

Mrs Sharma, a teacher, resigns; Aarav, a child, moves to another city. Each
is woven into the school's work: Mrs Sharma teaches lessons, signs
certificates and has messages waiting for her; Aarav sits in groups, on
notice lists and in his mother's open messages. When either leaves, nothing
that depended on them should be left hanging, and nobody should have to
remember every place by hand.

This document describes what Rahat does about that today. What is still to
build, with the owner's decisions of 29 November 2026 and the eleven checks the
work must pass, is in [the leaving plan](leaving-plan.md); each pull request
of that plan updates this document as it lands.

## The registry and its check

Before a change to the code, Graphify shows everything the change touches.
The registry does the same for a person: every column of every table that
names a member of staff, a child, a family or a sign-in has one row in the
table below, saying what happens to it on that person's last day. The rows
speak of Mrs Sharma and Aarav, as the plan does.

What a row's "On a last day" means:

- **kept**: a record of what happened, kept with the person's name. Nothing
  is deleted, and nothing needs doing. Most rows are these, above all the
  stamps of who did something (`created_by`, `decided_by`).
- **ends**: a link with dates ends on the last day.
- **moves**: it goes to whoever comes next, by a rule already built.
- **stops**: what it would do after the last day does not happen.
- **erased**: it is removed some days after the last day.
- **closes**: the person's own way in closes the day after the last day, or
  after the days the row names (a member of staff's own things for the
  school's days, a family for the school's days, 90 unless it chose another
  number); the row stays.
- **open**: not settled yet. "Where" names the step of the leaving plan, or
  the issue, that settles it.

"Who" is the person the column names: `staff`, `child`, `family`, `account`
(a sign-in, which can be a member of staff or a parent), `several` (an id
whose row says what kind of record it is, such as an event about Aarav or
about Mrs Sharma) or `team` (a Rahat team account, which can never be a
school's staff or family). A sign-in's row may name whoever holds it
(`staff`, `family` or `team`); any other row says what the schema says.
"Where" names the function or migration that does it, when there is one.

**The check** (check 9 of the plan) is `lib/leaving/every-link.test.ts`, which
`npm test` runs. `lib/leaving/schema-people.ts` reads `supabase/migrations` as
text, in order, into the tables that are live today, and finds each column
that names a person: one a foreign key points at the id of `public.staff`,
`public.students`, `public.guardians` or `auth.users`, or, with no key, a
uuid whose name says who (`approved_by`, `teacher_id`), or a uuid whose row
says what kind of record it is (`entity_id` beside `entity_type`,
`subject_id` beside `subject_kind`). The test fails while any such column
has no row here, so a new table for fees, transport or a module in the
shared library cannot merge until it says what happens when someone leaves.
It also fails on a row for a table or column that no longer exists or names
nobody, on a Who the schema contradicts, on a rule that is not one of the
seven, and on an open row that does not say what settles it. A second test
checks that the reader saw every column `lib/supabase/database.types.ts`
knows, so a column added in a way the reader cannot follow (inside a `do`
block) shows up once the types are regenerated. A pull request that settles
an open row changes the row in the same pull request.

A table that points only at another table's row is not a link of its own:
a department member's job follows the department member, a chat's messages
follow the chat. An id of several kinds whose name does not show it (a
meeting invitation's `targets`, an imported record's `rahat_id`) is named by
hand in `SEVERAL_BY_HAND` in `lib/leaving/schema-people.ts` when it is built,
and then needs its row like any other. A person named only inside text or
JSON (a notice's audience) is not found by the check.

## The notice period

People leaving a school almost always tell it weeks ahead, so the telling
lives in Rahat (the plan's Part 1, built in L5). The database half is
migration `20261130120000_notice_period.sql`:

- **Three settings for each school** in `school_settings`, mirrored in
  `lib/settings/registry.ts`: `staff_notice_days`, how many days' notice a
  member of staff gives (0 to 180, 30 when unset); `family_notice_days`, how
  many a family gives (0 to 60, 30 when unset, since the office records a
  leaving at most 60 days ahead); and `leaver_access_days`, how many days
  after their last day a member of staff still signs in to their own things
  (0 to 14, 2 when unset; "A member of staff's last days" below, migration
  `20261202230000`; School set-up shows it from L10b's screens; each school's
  number is asked at onboarding: Harsh, 5 December 2026, audit F-063). None of them refuses a last day: a last day with less notice than
  the school asks for is still saved, and the screens say so (the owner's
  question 4). Decided by Harsh on 5 Dec 2026 (audit F-153): each school's
  notice days are settled in its onboarding week, either one number for
  every employee or different numbers for different staff. A fourth setting
  came later, `family_leaver_access_days`: how many days after their child's
  last day a family still reads him (0 to 365, 90 when unset; "What a family
  keeps" below, migration `20261223140000`, #1187). Since migration
  `20261223180000` a kind of staff can have its own notice days
  (`staff_kinds.notice_days`, 0 to 180, empty for the school's number): the
  admin types it on the kind's card under Staff › Kinds of account, so
  Greenfield's teachers can give 60 days while its office staff give the
  school's 30. Mrs Gupta's page, the staff list and My details warn by her
  kind's days, else the school's, else 30 (`noticeDaysFor()` in
  `lib/leaving/notice.ts`), and `staff_notice_began()` counts the same for her
  working files; a database test compares the two. The list before Save
  counts the kind still saved, so when the admin changes her kind to one
  asking other notice and types her last day in the same edit, a line beside
  the list says it counts the saved kind's days and that Save counts the new
  kind's, which can change who receives her work (`previewKindNote()`, #1575
  review).
- **Mrs Gupta's notice** (`staff_leaving_notices`). She gives notice of a
  last day from today on, never before she joined, with a few words if she
  likes, through `give_leaving_notice()`; one open notice at a time, and none
  once her last day is saved. However far ahead the day, it is kept: a notice
  is never turned away. She alone takes it back, through
  `take_back_leaving_notice()`, until the admin saves her last day. The
  admin confirms it with the Save of that last day on her page that the admin
  already has: any last day saved for her settles her open notice, the day she
  named or another, and keeps who saved it (`staff_leaving_notice_settles()`,
  a trigger on `staff`). She reads her own notices; the admin and the
  principal read everyone's.
- **Aarav's family's notice** (`child_leaving_notices`). Either of his
  confirmed parents tells the school his last day, the reason (as Record
  leaving needs one) and, if they like, the new school, while he is admitted,
  through `tell_school_child_leaving()`; one open notice for him at a time,
  however far ahead the day. Either parent takes it back, through
  `take_back_child_leaving()`, until the office records the leaving. The
  office's Record leaving (`withdraw_student()`) settles it, with the day it
  recorded and who recorded it (`child_leaving_notice_settles()`, a trigger on
  `student_admissions`). An admission ended as entered in error
  (`enter_admission_in_error()`) is not a leaving, so it leaves the notice
  open, for his admission once it is entered again. Whoever records a child
  leaving (`pupils.admit`: everyone
  in the Office department, whoever else holds the tick, and the admin) reads the notice of every child they admit
  (`children_i_admit()`, #1814: somebody given it for Class VII alone sees none
  of 3-A's), and the admin and the principal read every family's, though Waiting for you
  lists a notice only for whoever admits the child by their own place, and for
  the admin while nobody else in the Office can act (#1826, migration
  `20261226120000`); his parents read their own
  through `parent_child_leaving_notices()`.

Every giving, taking back and settling is in the events ledger, and nothing
is deleted. Each function takes the lock the Save or Record leaving it meets
also takes, so whichever comes first is seen by the other: a notice given or
told first is settled by the Save or Record leaving that follows, and one
that comes after them is refused or taken back with its own words.

The screens (L5's second pull request; the words and sums in
`lib/leaving/notice.ts` and `lib/leaving/family-notice.ts`):

- **Mrs Gupta, on My details**, has "Leaving the school": "Give notice" with
  her last day and a note for the admin (`app/[school]/me/GiveNotice.tsx`,
  `app/actions/leaving-notice.ts`), then her notice and "Take back" until the
  admin saves the day, and after that the day saved.
- **The admin** has an item in Waiting for you for each open notice, opening
  her page in School set-up, where her row carries the notice and "Confirm".
  Confirm reads the notice again and saves its day as it stands now through
  the same Save as Edit (`confirmLeavingNotice()`, then `updateStaffMember()`),
  which settles the notice; a notice taken back since the page opened saves
  nothing. To save another day the admin presses Edit. With no name or no
  kind saved, Confirm opens the edit form with the day filled in.
- **The principal** is told in For your information once the admin's Save
  settles a notice, with the day saved (the plan's reading 2), for as long as
  that day still stands as the person's last day.
- **A last day with less notice** than the school's `staff_notice_days` says
  "Less than the school's 30 days' notice" beside the day on My details, on
  the admin's banner and on the edit form (counted from the notice, or from
  today when there is none, as for Mr Khan), and is still saved. The edit
  form says nothing when it moves a last day already saved, or for a day
  already past, which catches the records up. The office sees the same words
  for a family's notice short of `family_notice_days`.
- **Aarav's parents**, on his page, have "Leaving the school": "Tell the
  school Aarav is leaving" with his last day, the reason and the new school
  if they know it (`app/parent/LeavingSection.tsx`,
  `/api/parent/children/[studentId]/leaving`), then the notice and "Take
  back" until the office records the leaving. Once the office has recorded
  a last day, from their notice or straight from his page after a phone call,
  the part says "The school has recorded Aarav's leaving. Last day: …" in
  place of the form or the notice (`app/parent/leaving-view.ts`, from the
  recorded last day `parent_children_display()` gives, #1131). Parents cannot
  read the school's settings, so their page names no number of days.
- **The office** (whoever records a child leaving by their own place, not the
  admin, as for admissions: #1025) has an item in Waiting for you for each
  family's open notice, from the day it can be recorded: the day it was told,
  or 60 days before the last day when that is later, since Record leaving
  takes a day at most 60 days ahead (`LEAVING_DAYS_AHEAD`, an application
  rule; `withdraw_student()` sets no limit ahead). On Aarav's page the notice
  shows above Record leaving, which is filled in with his last day, once it
  can be recorded, and the family's reason. A notice for a child with no open
  admission (one ended as entered in error leaves the notice open) brings no
  item, since there is nothing to record.
- **School set-up, Settings** has "Notice period", the two boxes for staff
  and families; an empty box is Rahat's 30 days. Two more boxes came later:
  "Staff access" for `leaver_access_days` (empty for Rahat's 2) and "Family
  access" for `family_leaver_access_days` (empty for Rahat's 90, #1187).
  The child's page tells whoever records a leaving how many days the family
  then keeps (`LEAVING_COPY.intro`), and the transfer package's "Send to the
  new school" says until which day the family has it in Documents, or that
  their days are over (`familyReadsUntil()` in `lib/leaving/leaver-days.ts`,
  compared with `parent_children_display()` on a real database).

## The plan for the notice period

Once Mrs Gupta's last day is saved, the admin sees how her classes carry on
from the day after it (the plan's Part 3, built in L6; the admin's screen,
"After Mrs Gupta leaves", in L12). Rahat proposes and the admin applies.

- **The screen** (`app/[school]/admin/staff/[staffId]/NoticePlan.tsx`, words
  in `lib/leaving/notice-plan-view.ts`), on her page in School set-up once
  her last day is saved. Share classes: each class with who can
  take it in free periods, or who could if the admin ticks "Approve this
  swap", each move in words ("Move Mr Verma's Hindi, 8-A on Tuesday from
  Period 3 to Period 6, so Mr Verma can take Hindi, 6-C"), or that nobody
  is free; the next Class teacher of each Section she leads; each
  colleague's week now and with the plan (a swap's periods only once
  ticked). Hire: the line to copy into an advertisement, shrinking as swaps
  are ticked. Apply asks once ("Hand over 3 classes and 1 Class teacher
  post from Friday, 1 January 2027?") and sends exactly what the page
  shows. Below, what Apply has handed over, with any the last day's move
  could not follow marked to change in the timetable.
- **"Give remaining"** (`giveTheRest()` in `app/actions/notice-plan.ts`;
  check 11). When a new teacher joins, the admin chooses them from the
  staff, newest first, and gives them what is left for a new teacher, as
  the Hire line counts it: each class nobody can take and whose swap is not
  ticked, and each Class teacher post with no next holder (`theRest()`).
  It goes through the same `apply_notice_plan()` with no swap, from the day
  after her last day or the new teacher's first day if later. What is left
  is read again and must be what the admin saw; a new teacher who joins
  after the session's timetable ends is told so; the database makes every
  check again (not the admin, nobody leaving, nobody already busy in those
  periods) and its refusal is put in words.

- **The plan** (`lib/leaving/notice-plan.ts`, pure). Each of her classes goes
  to a colleague who already teaches its subject and is free in all its
  periods, by the long-leave plan's rules with no end date
  (`lib/leave/long-leave-plan.ts`, with `subjectOnly`): the school's
  substitution order, at most its "substitutions a day" of extra periods on
  any one day, counting the classes its Apply has already handed over and
  those a long leave's plan gave, never the principal unless the school allows it. A period a
  colleague is already booked as a substitute in, on any day from the
  handover on, is not free, as the timetable's guard counts it (one for
  her own lessons too: Apply calls it off only after moving a swap's
  lessons). A colleague
  with a last day of their own, or who joins after the handover day, takes
  nothing. Where nobody is free, Rahat
  looks for a swap: a colleague who teaches the subject and whose clash is
  one or two of their own lessons, each of which can move to a period of the
  week where the colleague, that lesson's Sections and its room are free
  (the same day first); only a lesson that has begun by the handover day
  moves, as Apply allows. A swap never moves a lesson a long leave's plan gave
  the colleague, told as the timetable upload tells it (`markTemporary()`): a
  moved one would stay with them if the teacher came back early. Nor does it
  move a class this plan's Apply has already handed to them. Swaps follow the same order as the classes: never the
  principal unless the school allows it, and then only when nobody else's
  swap fits, then the fewest moves, then the school's substitution order. Each Section she is Class teacher of on
  her last day gets a proposed next Class teacher, by the long-leave plan's
  stand-in rule, judged by every post colleagues hold from the handover day
  on, whatever day it begins; a Section the admin has already given a Class
  teacher from that day or a later one is left out (`classTeachersForPlan()`). What is left becomes a new teacher's job, in words the admin can
  copy (`hireWords()`), and each colleague's week is shown as it is now,
  with the plan and with the swaps.
- **The read** (`app/[school]/admin/staff/[staffId]/notice-plan-read.ts`)
  makes the plan from the timetable of the session the handover day falls
  in: the day after her last day, never before tomorrow (`handoverDay()`,
  the day Apply records). A class or post
  Apply has handed over already is not planned again.
- **Apply** (`app/actions/notice-plan.ts`, the admin's alone) makes the plan
  again and hands over only what the admin saw: each class Rahat found a
  colleague for, a swap's class only when the admin approved that swap
  (`noticeItems()`), and each Class teacher post with a next holder. If the
  plan changed since the page opened, nothing is applied. The database's
  `apply_notice_plan()` (migration `20261201120000_notice_plan_apply.sql`)
  checks everything again, all or nothing, with every check the timetable's
  guards make, and takes the lock the Save of her last day takes. From the
  day after her last day (or the colleague's joining day, if later): an
  approved swap's lessons move to their new periods; her lessons of each
  class become the colleague's (a lesson of hers that only begins later is
  given whole), and the colleague's teaching assignment
  covers them; substitutions already arranged for those lessons from then
  are called off; the colleague's Class teacher post begins. Her refusals
  are worded in `lib/leaving/notice-plan-refusals.ts`.
- **A moved last day moves the handover** (check 10). Each change is a row of
  `notice_plan_changes`, which the admin, she and the colleague read. Moving
  her last day later or sooner moves every handover that has not begun to
  the day after the new last day; clearing it gives back everything that has
  not begun, and a handover that has begun stays. The last day is always
  saved. Each row moves on its own: one the timetable cannot follow (a clash
  on the new days), or one whose lessons or post the admin changed in the
  timetable after Apply, is left as it is and marked kept, and the admin
  changes it in the timetable. So is one whose new day would pass the set
  end of a lesson or teaching assignment it handed over, because that part
  could not be made again if the day came back. A lesson of hers that a
  moved day split, and that a sooner day reaches back before, goes back to
  the colleague whole. The two triggers that do this,
  `staff_left_a_notice_plan_waits` and
  `staff_left_notice_plan_comes_sooner`, are named so they run on either side
  of `staff_left_back` and `staff_left_ends_assignments`.

## Before your last day

From the day a member of staff's last day is saved until the end of that day, her home page shows "Before your last day" above "Waiting for you", with only what she alone can finish (L15 of [leaving-plan.md](leaving-plan.md), Part 5; check 5; `lib/leaving/before-last-day.ts`, read in `app/[school]/before-last-day-read.ts`): her marks to enter, her remarks for each class she teaches, and as Class teacher her own remark on each child of her Section, for the class's next parent-teacher meeting, even one after her last day, as she works up to it (Harsh, 2 December 2026; while a meeting is under way, a remark of hers shared since its first day counts as written, since sharing empties the next round; with how many of its children still have none of hers; a meeting under way today still counts, as the Class teacher shares the remarks after it), documents waiting for her signature, and her notices still collecting answers. A notice counts as the admin's list before Save counts it (not withdrawn, with a day to answer by that has not passed; `staff_leaving_stands()`, compared on a real database), and drops off once every family that can answer has (a family with no parent on Rahat cannot). Marks and signatures are her own "Waiting for you" items, picked by kind, so the two lists never disagree; what someone else can do after she goes (her attendance register, report cards to issue or that came back to her, which pass to her Section's next Class teacher, substitutions, leave to decide, notices sent to her) stays only in "Waiting for you". While her last day is more than a week away, a short reminder follows, "Your last day is coming. Please settle these before you leave.", over what waits on her today that colleagues would take on after she goes and that she can still settle herself: leave to decide, and a request sent to her or a department's she is handling, as the admin's list counts them (not one of her own whose answer came back, a department's nobody is handling, or late work that reached her only as the person above; `passesOn` on the request's item); a week before the day it goes, and those stay in "Waiting for you" only (#988 item 1; Harsh, 18 December 2026: "Rahat should remind them", short, simple and direct; `farLastDay()` in `lib/school/leaving-stands.ts`, which also sets the same items apart on the admin's list). When nothing is left it says so. Under that come the handover note for each part of her work (L16) and, while she has any working file, where Rahat sends each one, which she cannot change (F-068; "The staff handover package" below).

## The list before Save

Once the day is saved, the person's page shows the same kinds for the saved day, leaving out a class whose hand-over has already begun; the list for a day being typed still shows such a class, with the colleague teaching it. Before the admin saves a member of staff's last day, the edit form on the Staff page and the person's page lists, for the day being typed, what would stand on them after it and where each goes (`staff_leaving_stands(school, staff, day)`, migrations `20261201150000` and `20261201160000`, and `20261202160000` and `20261202190000` for whom her files pass to; `app/[school]/admin/staff/LeavingPreview.tsx`). Both lists show these kinds besides substitutions, meetings, leave, requests and department jobs: each class she teaches (handed over with Apply, and to whom, or not, and who arranges its substitutes), her Class teacher posts and who holds each after her, each house, club or team she is in charge of and who else is in charge of it after her (migration `20261223190000`), signatures waiting on her and who signs in her place, her notices still collecting answers and who can remind about them besides the admin, the days that leave a bus she drives, or is the marshal of, with nobody, and who has it after them (`bus_jobs_left_by()`, migration `20261223120000`; at a school that uses Rahat's transport), and how many working files she has and whom a file with no part passes to, each other file going with the part of her work it belongs to (counted only: the list never names them; F-068). Decided by Harsh on 5 Dec 2026 (audit F-038): once a leaver's handover package is ready and waiting for whoever takes her work over, the admin may go through its files. Built since (L16 and L17c, "The staff handover package" below): from the day her last day is saved, the admin goes through her files on "Working files" on her page, each by its name with where Rahat sends it and why, and, up to the end of her last day, sends any to another of her parts or keeps a passage from going (decision card D-0021, 13 December 2026); the admin reads a passage's words but never opens a whole file, since a member of staff's Workspace stays closed to the admin (decision card D-0003, 8 December 2026, the newer rule). The list before Save itself still only counts them. It asks the same rules the day after uses (`signing_place_next_holder()`, `notice_next_holders()`, `leaver_files_receiver_on()`), for the day after the typed day, leaving her out of who arranges substitutions (`cover_arrangers_on(school, section, day, leaver)`) as the save would, so the list and what happens agree. A day typed in the past still lists the posts, jobs and headships the save would end, and her working files pass to whoever holds those Class teacher posts then, as they will once the day is saved (`leaver_files_receiver_on()` is told the typed day, #1153). For a day typed in the past, the day after hers has already gone, so whoever takes each post, job, headship or leave decision is found on today instead, and a colleague whose own last day has passed since is never named (#1151). Once a last day is saved, the person's page also lets the admin choose the colleague who receives her working files from exactly those Rahat accepts (`files_receiver_choices()`, `choose_files_receiver()`; `FilesReceiver.tsx`). An admin who is leaving herself does not choose for her own files: on her own page the box says the principal names the next admin, who chooses, and the database refuses her (`files_own`; Harsh, 16 December 2026, migration `20261216090000`).

Before the office records a child leaving, "Record leaving" lists what already depends on him after the typed day (`child_leaving_stands()`; `app/[school]/students/[studentId]/ChildLeavingPreview.tsx`): his groups, which end; a test after the day with a mark of his, which would refuse the save (first, as it is what to settle; named, with its day, only when the person may open the test, else by its group alone); notices waiting on his family, documents being signed for him, meetings that invite him by name and open requests about him or his family, which go on. Notices, signings and requests appear only when the person may already read them, and meetings only when the person organised them, so the list tells nobody more than Rahat already shows them. It moves nothing. The library books he still has stand on the same list, each with its number and the day it is due, and a member of staff's on the admin's, while the school keeps its library in Rahat (`library_leaving_books()`, [library](library.md), part 4).

## Correcting a child's last day

The office typed 10 January for Meera, and her family's letter says 20 January. Beside "Meera left the school on 10 January 2027" whoever records a child's leaving has "Correct" (#1871, migration `20261226210000`; [CorrectLastDay.tsx](../app/[school]/students/[studentId]/CorrectLastDay.tsx)): the right day, why it changes, and, before Save, what moves with it (`preview_last_day()`, which makes the change and undoes it, so the list is what the save will do).

- **How it works.** `correct_last_day()` takes the leaving back as if it was never recorded and records it again on the right day through `withdraw_student()`, in one step, so every check of the first time is made again: a mark in a test, a day in the attendance register or a place after the new day refuses it, in words. It names the day the page showed, so two people never correct over each other. If the list can't be read, the box says so with "Try again" and the day can still be saved; only a day the school can't use holds Save.
- **What moves.** His place, his admission, his groups, house, clubs, teams and posts, and his bus end on the new day. For a later day, what the old day ended comes back up to the new one, each with its own dates where it was to end sooner. What someone changed after the leaving was recorded stays as they left it.
- **What can't come back is named and never stops the correction:** a bus seat taken since, a group closed since, a move to another Section the leaving called off. It is listed before Save and once more after it; when Rahat can't list it after Save, the box stays open, says so and names where to look: his groups, clubs, bus and any planned move to another Section. A closed group or club he was to join only after the new day is named by the later correction that reaches its first day. A bus journey that found no seat stays ended where it was; each later correction asks for it again and names it again while there is none, unless Transport has placed him or taken him off since.
- **What follows by itself,** because it is worked out from the last day each time: how long his family reads him, the fees owed, the lists of leavers, the UDISE+ reminder and what Rahat keeps of a leaver.
- **What is never changed:** a certificate already printed (the transfer certificate, and a character certificate, which is given separately and says until when he studied here), the UDISE+ mark and papers already emailed. The box names each first, with its number and day, also while the recorded day is still to come. A certificate is printed again with the right day by "Correct it" ([documents](documents.md)). One still being signed is named too, to whoever may read that signing: its words were fixed when it was sent, so whoever sent it withdraws it and sends a new one. Rahat's own progress record and cover page are made again by the clock only when the new last day comes after the day they were printed.
- **What is kept.** Each last day, with who wrote it, when and, for a correction, the day before it and why (`student_last_days`), read by the admin, the principal and whoever admits him, and shown under the day on his page.

The leaving itself can't be taken back: a child who comes back is admitted again.

`lib/leaving/list-before-save.ts` says, for each row of the registry below that is not simply kept, which line of either list shows it or why none does; its test fails when a row has neither.

## The day-after card

The day after a member of staff's last day, anything still pointing at them that nobody has taken on becomes one card in the admin's "Waiting for you": "Sunita Gupta left on 31 December 2026: 2 things still point at them", which opens their page in School set-up at "2 things still point at Sunita Gupta", one line for each with what the admin can do (L14 of [leaving-plan.md](leaving-plan.md), Part 6; migration `20261203120000`; `lib/leaving/day-after-card.ts`; `StillPointing.tsx` on the person's page). It is the same for anyone on the staff, a Finance accountant who heads Finance and holds its Payslips job as much as a teacher (Harsh, 3 December 2026).

- **What counts** (`leaver_loose_ends_on()`): a class of theirs still running that no colleague was handed with Apply, which runs only with a substitute each time; a Class teacher post in a session still running, a house, club or team still running, and not closed and opened again since, that they were in charge of (migration `20261223190000`), or a headship or a named job in a switched-on department, that nobody else has held since the day after the last day (once a colleague has, an empty post is on the card of whoever held it last, never back on an earlier leaver's); a substitution still to come that names them, when nobody is set to arrange another for that class; a document waiting for their signature that nobody signs in their place; and their working files when nobody is there to receive them. What passes on by itself does not count (notices, requests, leave to decide, signatures and files with someone to take them), and a meeting they organised is simply not held after the day. It is worked out from the records each time, so the card goes the moment the last thing is taken on; nothing is stored.
- **Who has it and when** (`leaver_cards_on()`): the school's admin (once their own joining day has come) from the day after the last day, even when the school is closed that day. If it is still there after the school's late-work step (`late_work_step_days`, one school day unless the school changes it), counted from the first school day after the last day, the principal has it too (so a thing that first points at the leaver weeks later, such as a substitution whose arranger has since left, reaches the admin and the principal on the same day), as late work moves up the line (docs/communication.md, section 3); an in-charge of only some Classes never does, and the climb stops at the principal. Mrs Gupta's last day is Thursday 31 December: the admin's card arrives on Friday 1 January, and the principal's on Monday 4 January.
- **The principal's card** is the same one card, with a count and never a list of what, and "Ask admin" in place of the leaver's page: New message to the school's admin, a question titled "After Sunita Gupta left", saying who left, when and how many things still point at them (`/messages/new?leaver=`, offered only while the card is the principal's).
- **The leaver's page** lists the things only for the admin (`leaver_loose_ends()` refuses anyone else), from the day after the last day; before it, "The list before Save" shows what would stand on them.

Rahat records no gender for staff, so the card and the page say "them", as the list before Save does.

## The school transfer package

Built: the database underneath (L8a of [leaving-plan.md](leaving-plan.md), Part 7; migration `20261202120000`), Rahat's clock with the office's side (L8b), the family's side with the affiliation number box (L8c), and "Send to the new school" (L9).

- **For the family.** Above his documents on his page, "School transfer package" reads the same line and offers "Download package": the browser fetches each ready document the family already sees in their list and joins them into one PDF, the cover page first, then the TC, his report cards and the progress record (`familyPackage()`, `app/parent/DocumentsSection.tsx`, read from `GET /api/parent/children/[studentId]/transfer-package`). These are the documents the cover page lists (`transfer_cover_parts()`, compared on a real database in `supabase/rls.integration.test.ts`): an earlier copy stays in until its correction is shown to the family, and a combined "Transfer Certificate cum Character Certificate" goes in once, as his TC. The route reads `transfer_package_for_family()`, which only the child's own family may call and which always counts only what the family has been shown, so a parent who also works in the office, or is the admin, gets exactly what any other parent gets (#1166); the ready count is worked out from the family's own list too. The cover lists only the TC the package names, the newest from this stay, with the same tie-break as the package (migration 20261202180000, #1163); a character certificate is given separately and is neither listed nor in the download (migration 20261223170000, audit F-097). The card shows even before any document reaches them, and a "Too many at once" from the download route is waited out (up to three tries) rather than failing the join. Each still downloads on its own below.
- **The affiliation number.** The admin types it in Settings, "School details", beside the board and UDISE code (`checkSchoolDetails()`, `saveSchoolDetails()`); the cover page prints it. A change that sends none, such as Rahat changing the board, leaves it as it is.

- **On the child's page.** For the office and the admin, once his last day is recorded, "School transfer package" reads "Aarav's school transfer package: 3 of 4 ready" and lists each part that applies with its number and date, or what it still waits on: the transfer certificate from the school's format, and the progress record and cover page "Rahat makes it on the evening of the last day" (`app/[school]/students/[studentId]/TransferPackage.tsx`, words in `lib/leaving/transfer-package.ts`). While the cover page is still to come, it says which of his APAAR ID and PEN the school has none of (`transfer_ids_missing()`), since the cover page prints a blank line for each. From the last day it offers "UDISE+ done" (`app/actions/transfer-package.ts`), and once marked says on which day.
- **Waiting for you.** Whoever records a child leaving by their own place (the office) gets "Release Aarav Mehta in UDISE+", detailed 'Mark as "Left School with TC": TC NGPS/CT/2026-27/0004 of 14 December 2026', or that the TC is still needed, opening the package on his page (`udiseItem()`, read in `app/[school]/leaving-notice-reads.ts`).
- **Rahat's clock.** Each hour `/api/clock` runs `runTransferClock()` (`lib/leaving/transfer-clock.ts`): it reads what is due and takes up to ten at random, so a few children whose documents keep failing cannot hold up every other school, each printed in the school's own look with the check strip (the pages themselves are in `lib/leaving/transfer-pages.ts`). The cover page comes in the run after the progress record is printed, since it lists it, and again when a document it lists reaches the family later. A failure before filing is logged and the next hour tries again; showing a filed document to the family is tried three times at once, because once filed it is no longer due, and each hour first shows again any document filed for a child it still looks after but never shown (`transfer_issues_unshown()`, #1160), without printing it again, unless a later printed cover page has replaced it. On the child's page, the card promises the two documents only while the clock will make them: for a last day more than 60 days ago it says Rahat no longer makes them, and at a school with no number prefix it says the admin must set one first. "Marked in UDISE+ on …" is read for his newest admission only, so a mark from an earlier stay never shows, and the page offers "UDISE+ done" only for a reminder of this leaving (matched by its last day). The public check page names the two kinds "Progress record" and "School transfer package (cover page)".

- **When it starts.** From the moment Aarav's family gives notice, or the office records his leaving, `transfer_package(school, child)` lists his package. His last day is the one recorded on his newest admission while he holds no open one, else the one an open family notice names (`transfer_last_day()`). It is read by the admin, whoever admits children for him (`pupils.admit`, the office by default; `children_i_admit()`, #1814) and his own family; the family's page reads it through `transfer_package_for_family()` (#1166), and both work out the parts in `transfer_package_rows()`.
- **The four parts.** One row each: the transfer certificate (a printed certificate made from a school certificate named as one, or whose title names it one once the child's name is taken out, so initials such as "T.C." are not read as one, `transfer_issue_is_tc()`, migration `20261227120000`, #1970; a name is read by the same test as `looksLikeTransferCertificate()`, `transfer_is_tc_title()`, both run on the same names in `lib/test-utils/tc-title-cases.ts`; issued since his admission, so a TC from an earlier stay of a child admitted again does not count), his report cards (they apply only when he has any), the progress record and the cover page. A character certificate is no part: it is given separately, even at a school with a certificate format named "character", and a combined "Transfer Certificate cum Character Certificate" counts as his TC (Harsh, 5 Dec 2026, audit F-097, pick (a); migration `20261223170000`, which took out the fifth part 20261202120000 had added). What a school's package holds can differ by school, so it is asked at onboarding (`docs/school-onboarding-plan.md`, question 16). A part is ready when its issue is printed and not replaced by a printed correction; for his family, only once it has been shown to them, as in Documents (a report card before the parent-teacher meeting is not yet ready for them, and a correction not yet shown leaves them the copy they were shown). Whether a part applies is the same for everyone, so the office and the family count out of the same four. "3 of 4 ready" counts the ready parts among those that apply.
- **Rahat's own two documents.** The progress record (kind `progress_record`, numbered PR) and the cover page (kind `transfer_cover`, numbered TP) are issued by Rahat itself, with no person as issuer, once the office has recorded the leaving and the last day has come: from 6 PM India time on the day itself, so that day's attendance is in, and for up to 60 days after. Only `issued_documents` accepts the two kinds: `documents_kind_code()`, which layouts, issue requests and every staff path check, does not list them, so nobody makes one by hand. The clock lists what is due (`transfer_packages_due()`), numbers each (`transfer_issue_start()`), prints and files it as any issue (`record_server_file()`, `finish_issue()`) and shows it to the family at once (`transfer_issue_shown()`). A progress record is refused while a printed one, or one started in the last hour, stands for this leaving. The cover page lists the progress record, so it waits until that is printed (`transfer_cover_wanted()`); once printed, it is due again when a document it lists reaches the family after it (a TC signed the next day, a corrected report card), or when the office adds, corrects or takes off his APAAR ID or PEN after it (`20261222170000`), and the new cover replaces the old one as a correction does, even after a try whose printing failed. The progress record prints `transfer_progress_data()`: this session up to the last day, his attendance counted by status and the marks of each test shared with his family. The cover page prints `transfer_cover_data()`: his name, date of birth, admission number, Class and Section, APAAR ID and PEN (the standing claims in `identity_claims`, which the office types on his record), the school's board, affiliation number (`schools.affiliation_no`, new) and UDISE code, and, with their numbers, the package's documents his family has (`transfer_cover_parts()`: his TC from this stay, his report cards and this leaving's progress record, each shown to the family). `transfer_ids_missing()` tells the office and the admin which of his APAAR ID and PEN the school has none of, since the cover page prints a blank line for each; the office adds one with "Add" beside it on his record, and corrects or takes one off with "Change" (`set_child_id()`, `20261222170000`).
- **UDISE+.** From his recorded last day, for up to 60 days, the office's reminder lists him with the number and date of his standing TC from this stay (`transfer_udise_waiting()`), for his newest leaving only, the admission the mark records, so a child who left twice within 60 days is listed once (#1159), until someone presses "UDISE+ done" (`mark_udise_released()`), kept once for his admission in `transfer_udise_releases`, with who and when. The admin and whoever records a child leaving read and mark it.
- **Send to the new school** (L9, the owner's answer B (a); check 6). Under the package on the child's page, once a part is ready, the office (or the admin) types the new school's email address the family gave and confirms (the confirm names what goes, and before the cover page is printed on the evening of the last day it says the email goes without one); Rahat emails every ready document there, each attached as the PDF filed on Issue with its check line, and the email says how to check each at the check page (`sendTransferPackage()` in `app/actions/transfer-package.ts`, words and choices in `lib/leaving/send-package.ts`). What goes is the cover page `transfer_package()` names and exactly the documents it lists now (`transfer_cover_data()`, so each as shown to his family: a report card held back for the parent-teacher meeting or a correction not yet released stays behind), the cover page first, then in the family's download's order (`packageToSend()`, compared with `transfer_cover_parts()` on a real database in `supabase/rls.integration.test.ts`). The package and the documents are read as the person pressing it; only the cover page's list and the files' bytes are read with the secret key. Nothing goes unless every file is in hand and the person can open the cover page and every document it lists (never a TC alone in place of the package), nor while a document the cover page lists reached the family after the cover page was printed, or his APAAR ID or PEN changed after it (`child_ids()`'s `changed_at`) (`packageProblem()`, compared with `transfer_cover_wanted()` on a real database, and `reprintsCover()` with `transfer_packages_due()`): the clock reprints that cover page within the hour, and more than 60 days after the last day, when it no longer does, the office is told to send the documents another way. A file's name is made safe for email, and replies reach the person who sent it. Each send is kept in `transfer_package_sends` (the address, the issued documents and who sent it) only after the email went, written by Rahat's server through `record_transfer_package_send()`, and listed under it for his newest stay (if the record does not keep, the page says the package went and not to send it again): "Sent to office@punepublic.edu.in on Wednesday, 16 December 2026 at 11:00 AM, 5 documents, by Meena Clerk".

## Unpaid fees and the transfer certificate

- **Nothing holds a transfer certificate for fees, in any Class.** The certificate goes out at once whatever the family owes, "Make certificate" is offered all the same, and Accounts follows up what is owed (Harsh, 22 December 2026: "let's follow the rules and regulations"). This replaces his audit pick F-021 (b) of 5 December 2026, under which each school chose at onboarding whether to hold it: no school is asked, and there is no hold to switch on. The law he was shown: the RTE Act, section 5, for Classes 1 to 8, the Kerala High Court (WP(C) 21991/2023, 21 August 2023), the Telangana High Court (W.P. 34185 of 2023, 3 June 2024) and the Madras High Court (W.P. 6996 of 2021; W.A. 3075 of 2021, 19 July 2024).
- **What is still owed, for whoever keeps fees.** Once a last day is recorded, or a family has told the school, the Leaving part on the child's page shows "Fees still owed: ₹7,000 for Dec 2026." with "Open fees", or "No fees owed.", to whoever keeps fees and sees that part: the admin, and an office member who keeps fees too, who follow it up during the notice period (Harsh, 2 December 2026, option a). It counts every month up to the month of the last day, never after (CBSE Bye-Laws 7.4; the database stops charging there once the leaving is recorded, `fee_months_of()`, so a told day is cut by `stillOwed()` in `lib/fees/owed.ts`), in every session of the school that began by the last day, so March's fees still show for a child leaving in April whether or not the next session is set up yet (`readLeaverOwed()` in `lib/fees/reads.ts`); the day counted to is the recorded last day, or else the day the family told the school (`leaverOwedDay()` in `lib/fees/owed.ts`); "Open fees" shows only when the child's fees page, which shows the current session, holds every month counted. While nothing is owed so far and the month of the last day is not charged yet (no session ending in that month or later holds fee lines for the child: its session has no dates yet, no fee plan, or no place for him), nothing shows rather than "No fees owed.", since those months are not charged yet; a session's last month is charged whole, so a last day after the session's last day in the same month counts as charged; a sum already owed always shows. Accounts alone does not see the Leaving part, since a child's admission and the family's notice are not theirs to read; instead `fee_leavers()` tells whoever keeps fees each leaving child and the last day, and nothing else (`20261224160000`): "Fees not paid" shows "Last day 15 January 2027" beside the child's name, and the child's fees page shows the day with the same sum still owed up to it. Nobody who keeps no fees sees what is owed, and nothing is read for them.
- **A note beside a dues row.** When the school's certificate asks about dues, such as the CBSE-shaped "Month up to which the pupil has paid school dues", or "fee" within three words of a word about paying or owing (paid, unpaid, payable, payment, due, owed, pending, cleared, remitted and the like), in either order and whatever marks stand between them ("Fee(s) paid up to", "Has the pupil paid tuition fees", "School fees: paid up to", "Unpaid fees, if any"), a word with a mark inside it counting once ("paid the school's tuition fees", "Fees for 2026-27 session paid"), but not across "concession" (`asksAboutDues()` in `lib/documents/fields.ts`), a line beside "Make certificate" says never to write on it what the family still owes: the Madras High Court forbids fee arrears on a transfer certificate (W.A. 3075 of 2021). Rahat itself never fills a dues row; the person types it.

## What a family keeps

Built (L10 of [leaving-plan.md](leaving-plan.md), Part 8, check 7; migration `20261202200000`). Aarav's last day is Tuesday 15 December 2026. Each school chooses how many days a family keeps, from 0 to 365, in School set-up › Settings › Notice period ("Family access"), and the onboarding week asks for it (Harsh, 2 December 2026; `family_leaver_access_days`, read by `family_leaver_access_days()`; migration `20261223140000`, #1187). A school that chooses nothing keeps 90, the number Harsh kept on 5 December 2026 (audit F-065), and the dates below are for 90. They are calendar days, counted whether the school is open or not. With 30, Aarav's parents read him until Thursday 14 January 2027 and their diary goes on Friday 22 January.

- **His last day** is the one the office recorded: the `left_on` of his newest admission while he holds no open admission, never one entered in error (`child_recorded_last_day()`). A family's own notice of leaving does not count until the office records it, and a child admitted again is at the school.
- **For the school's days after it** (90: until Monday 15 March 2027), his parents read his pages and documents: every parent read asks `family_window_open()`, through `is_guardian_of()`, `guardian_has_confirmed_link()` and `children_i_may_read()`, and in the functions that write the confirmed-link test out in full (`parent_children_display()`, `parent_meetings()`, `parent_notices()`, `parent_welcome_guides()`, `parent_pending_confirmations()`, `requests_i_see()`, `request_writer_name()`, `request_family_on_rahat()`, `signing_guardian_of()` and the family's own link rows). From Tuesday 16 March he is gone from their side of Rahat: a parent who never said yes to him is no longer asked to, and a notice sent about him counts his family as not on Rahat (`notice_people()`), as Remind does. The school keeps every record; no staff rule changed.
- **From the day after his last day**, Wednesday 16 December, the family's Rahat bar, chats and diary at the school are off (`memory_side_open()` asks for a child still at the school, `child_still_at_school()`), and they write about him only to the office and the principal (`request_people()`). Anything already open, a notice, a meeting or a signature, can still be answered for the school's days.
- **A family with another child still at the school** keeps everything for that child, the Rahat bar included: Diya stays at the school.
- **On the family's pages**, `parent_children_display()` gives each child's last day, the last day his family reads him (`reads_until`) and whether he is still at the school (`at_school`). His page says "Last day at the school: 15 Dec 2026" and until when the family reads it, leaves out the form to tell the school he is leaving, and keeps in "Leave" only the leaves still waiting for their reason, with "Give reason" and nothing else, so "Tell the school why Aarav is away" can still be cleared (`ChildDashboard.tsx`, `leavesAfterLastDay()` in `lib/children-leave/leave.ts`); the Rahat bar, Your chats with Rahat, My memory and Feedback and ideas show only while a child of theirs is still at a school (`rahatOn()`, `schoolForBar()`, `app/parent/parent-view.ts`), and My memory and Feedback and ideas list only such a school (`FamilyMemory.tsx`, `FamilyFeedback.tsx`).
- **Seven days after the school's days**, on Monday 22 March 2027 for 90, the family's diary at the school goes, with its Supermemory copy, and so do their chats, steps, cards, scheduled tasks and own skills there; the runs keep their numbers (`family_leaver_due()`: their last child's last day plus the school's days plus seven, 97 for 90; `memory_family_leavers_due()`, `memory_remove_family_leaver()`, `rahat_records_upkeep()`, `lib/memory/clock.ts`; migration `20261202210000`, #453). From the day after the last day their waiting cards there are cancelled and their scheduled tasks stop. A family with a child still at the school, or one whose last day the office has not recorded, keeps everything; a link the parent never said yes to does not count. A parent with no counted link left at the school (he said no to the invitation, or the office removed his link or took his login off his parent record) has the day his last counted link ended counted as his last day, so the same happens the school's days plus seven after it, but never later than his children's own last day when they had already left (Aarav left on 16 November and the office removes the link on 16 December: the 97 days still count from 16 November); a link he had already said no to keeps the day of his no when it is later removed; linked again and saying yes before then, nothing goes (`family_links_ended`, migration `20261216140000`, #1182). Nothing goes within seven days of a change to the school's number: when Sunrise School's admin types 3 in place of 30, Aarav's parents, whose son left 40 days ago, stop reading him at once, but their diary waits until the 3 has stood seven days, time to put 30 back (the setting's `updated_at`, which changes only with its value; an empty "Family access" box writes 90 over another number, so going back to 90 is dated too, and writes nothing at a school that never chose one or already has 90, so no change nobody made holds anyone's erasure; migration `20261223140000`). One school's number and its change touch only its own families: a school that chose nothing keeps 90 and 97 while another school changes its own.

## A member of staff's last days

Built in the database (L10b part 1 of [leaving-plan.md](leaving-plan.md), Part 9, check 8; migration `20261202230000`) and on the screens (L10b part 2). Mr Khan's last day is Monday 16 November 2026, and the school keeps the default two days.

- **His last days** are Tuesday 17 and Wednesday 18 November: `my_leaving_days()` gives each of the signed-in person's staff rows whose last day has passed and whose days after it (`leaver_access_days`) have not, unless they are on the school's staff again. With the days set to 0 there are none; set to 5 they run to Saturday 21 November. They are calendar days, counted whether the school is open or not, while the admin's day-after card climbs to the principal on school days only ("The day-after card" above; Harsh, 5 December 2026, audit F-069). On his last day itself he is still staff.
- **He is not staff in them.** `is_school_staff()`, `my_staff_id()` and `my_staffing()` are unchanged, so he reads no child and no colleague, and his Rahat bar stays off (`memory_side_open()`).
- **His payslips.** The payslip rule (`payslips_own_or_accounts_read`) lets him read his own, and nobody else's.
- **The office.** `send_question_after_leaving()` sends the office a question from him, about no child or Section; he can write to nobody else (`send_request()` and `request_people()` still refuse him). He reads, writes on, marks done and withdraws his own questions to the office, and the school's record names him (`mark_request_done()`, `withdraw_request()`), those sent in his last days and those he sent while he worked, about no child or Section (`leaver_office_requests()`, through `requests_i_see()`, `request_side_of_me()`, `request_writer_name()` and `reply_to_request()`). Questions he asked a colleague, a department or a family, and any about a child or a Section, stay behind.
- **His own files, read-only.** `document_access()` gives him "view" on the working documents and uploads he owned on his last day: those still his, and those Rahat passed to a colleague the day after (`leaver_files.passed_documents`), not those in the Deleted list, none made for a child (`student_id`, such as a transfer certificate draft for Aarav), none about a colleague (`staff_id`, a relieving letter he was writing as the admin; 20261203090000) and none merely shared with him. Of those he reads only the versions saved by the end of his last day, not what Mrs Sharma saves after the plans passed to her, and no comment or share (the read rules of `document_versions`, `document_comments` and `document_shares`). `file_readable()` lets him read the upload of such a document or a picture added to it by the end of his last day, and the PDF of his issued relieving letter ("The relieving letter" below), and no other file, not even another upload of his. `documents_for_change()`, the gate of every change to a working document, now lets only the school's staff through, so he cannot change, share, comment on, lock or delete them.
- **What he sees.** In his days every address of the school shows "Your time at the school" (`app/[school]/your-time/`), with only "Rahat" and "Sign out" across the top: no side menu, no Rahat bar and nothing of any child or colleague. The school layout asks `leaverForPage()` (`lib/school/leaver-actor.ts`), which asks `my_leaving_days()` and never works the days out itself, and `YourTimeOnly` sends any other address there. The page shows his payslips (each opens at `your-time/pay/[month]`, with Download PDF), the files he owned on his last day to download (a Rahat document or presentation as a PDF, a sheet as an Excel file, an upload as it was), and "Message office" with his questions to it (each opens at `your-time/messages/[requestId]`, where he writes again while it is open). The actions are in `app/actions/your-time.ts`. His payslip and his Rahat files print with the school's name and letterhead, which the database no longer lets him read: once `my_leaving_days()` confirms his days there, the download routes read those few facts of the school with the server's key (`lib/leaving/leaver-school.ts`). A Rahat file whose newest version a colleague saved after the file passed to them opens at his own last version (`readDocument()`).
- **School set-up's box.** School set-up › Settings › Notice period has a third box, "After leaving" (0 to 14; empty for Rahat's 2).
- **On Thursday 19 November** all of it ends: he signs in to nothing at the school and is told "Your time at Greenfield School ended on 16 Nov 2026." A November payslip saved after that reaches him by email (L13).

## The relieving letter

Built in the database (L11 of [leaving-plan.md](leaving-plan.md), Part 9, check 8; migration `20261203090000`) and on the screens (L11b). It is Rahat's first document about a member of staff. Mr Khan's last day is Monday 16 November 2026.

- **Made by whoever issues it.** Once his last day is saved, the admin makes it from his page in School set-up, and whoever holds "Issue relieving letters" (`documents.issue_relieving`, by default the admin alone) from "Relieving letters" on the Workspace page (`create_staff_letter()`): a Rahat document in the maker's own Workspace, remembered as about him (`workspace_documents.staff_id`). Only they make one, and only for a member of the school's staff whose last day is saved. Harsh chose the admin, with the principal signing, on 2 December 2026; decided by Harsh on 5 Dec 2026 (audit F-062), in place of that choice: who makes and issues a relieving letter differs by school and is asked at onboarding, as a responsibility the school can give to any member of staff, most often someone in the office, HR or legal. Built: one tick for both, issuing since migration `20261221230000` and making since `20261223160000`. With more than one maker, `create_staff_letter()` refuses two things: anyone but the admin making their own relieving letter, and a letter about Mr Khan while someone else is writing one (`staff_letter_being_written()`). A letter is being written until it is issued as a printed copy, and only while somebody can still issue it: an issue made from it collects signatures and can still complete (its sender is on the staff, to tap or finish it; or it completes with the last signature, whose place passes on when its sender leaves, and a signature is still to come), even once the letter is in the Deleted list; or it is not deleted and its owner, or a colleague it is shared with, still issues relieving letters (`relieving_letter_issuer_today()`, which answers for the writer what `documents_may_issue_kind()` answers for the signed-in person; a test compares the two). So a letter Mr Verma left unfinished when his own last day passed, or after the admin took the tick away, stops nobody unless he shared it with Mrs Kapoor, who issues them too, and a letter the admin deleted while the principal signs it still stops Mr Verma. A maker may start another of their own, as the admin always could, and `restore_document()` brings a letter about him back from the Deleted list unless that would put it in writing beside someone else's: one issued already, or one nobody may issue any more, comes back as before. `staff_letters_being_written()` tells the makers who is writing which, so the Workspace page says "Being written by Meena Iyer" in place of Make letter, and Mr Khan's page in School set-up names her too, with no Make letter, also when she has shared her letter with the admin, who opens it from the list (#1573 review).
- **At most one can be issued, whoever wrote it** (the rule after the second review of #1573, 22 December 2026). The refusals above keep a second writer from starting, but a letter can be in writing again later: a tick given back, a last day moved later, a letter shared with a colleague who issues them, or the admin's own second letter. So the database refuses the second wherever it comes from (`issued_documents_one_relieving_letter()`, hint `documents_letter_standing`): an issue about Mr Khan is not numbered while another letter about him stands (printed, not replaced by a printed correction) or is being signed and can still complete, and not printed while another stands, unless it is the correction of the one that stands. The page of a second letter offers the one that stands as the copy its Issue replaces, "This replaces NGPS/LT/2026-27/0001" ticked (`readStandingRelievingLetter()`), and a refusal says to issue it as the correction, or to complete or withdraw the signing first (`ISSUE_WORDS.errors.letterStanding`, `SIGNING_WORDS.errors.letterStanding`). Each state of a letter about Mr Khan, and what it does to anyone else's, each tested in `supabase/rls.integration.test.ts`:

  | His letter is | Stops another writer making one | Another is numbered and printed |
  | --- | --- | --- |
  | a draft of a writer on the staff with the tick (the admin, or Mr Verma given it) | yes, unless the maker is the writer | yes, while none stands or is being signed |
  | a draft whose writer left, or lost the tick | no, unless shared with a colleague who issues them | yes, as above |
  | in the Deleted list, never sent for signing | no; it comes back only if that puts no second letter in writing | yes, as above |
  | being signed, and the signing can still complete | yes, deleted or not | no: withdraw or complete it first |
  | being signed, and only a sender who left could finish it (his tap still to come, tapped already, or signed by everyone) | no | yes; should his last day move later, completing his is refused while another stands |
  | issued, and stands | no | only as its correction |
  | issued, and replaced by a printed correction | no | only as the correction of the one that stands |

- **Issued by the admin or whoever the school names, signed by the principal.** Issue and Start signing carry him over from the Workspace document (`start_issue()`, `issued_documents.staff_id`): whoever holds "Issue relieving letters" issues it (by default the admin alone; migration `20261221230000`), always as a letter (numbered LT, such as NGPS/LT/2026-27/0001) about nobody else, and a correction replaces only a letter about him. The principal signs it as any document is signed (`docs/documents.md`, "Signing"), and reads it through its signing only while she is asked to: once it is issued, its signers reach it no more (`signing_reaches_me()`). The check page answers for it as for any issue, never naming him.
- **Who reads it.** The admin, its issuer and whoever else holds "Issue relieving letters" (migration `20261221230000`), and Mr Khan once it is printed: while he works at the school, and on Tuesday 17 and Wednesday 18 November, his last days (`issued_document_readable()`, the `issued_documents_read` rule and `file_readable()` for its PDF). No other member of staff reads it, unlike a letter about nobody, which every member of staff reads. From Thursday 19 November he reads it no more in Rahat; a letter issued after that reaches him by email (L13).
- **Never anyone else's.** It is never carried by a notice, issued or as a template copied into each colleague's Workspace (`notice_attachments_not_staff()`; "Write notice" offers only documents about nobody, `ABOUT_NOBODY` in `lib/documents/signing/notice-forms.ts`, compared with `send_notice_carrying()` on a real database), and never sent to be issued to whoever issues the school's documents (`document_issue_requests_not_staff()`).
- **When the admin writing it leaves.** In her own last days she no longer views a letter she was writing about a colleague (`document_access()`), and it does not pass to whoever receives her files, on Rahat's clock (`documents_pass_on_leavers()`) or by the admin's hand-over (`hand_over_documents()`), nor counts among the working files her leaving list says pass on (`staff_leaving_stands()`): it stays with her account, which opens nothing after her last day, and the admin after her makes a new one.

- **On the screens.** Once his last day is saved, his page in School set-up has "Relieving letter" (`app/[school]/admin/staff/[staffId]/RelievingLetter.tsx`): "Make letter" has Rahat write it (`makeRelievingLetter()` in `app/actions/relieving-letter.ts`, the words in `lib/leaving/relieving-letter.ts`): the school's letterhead, places for the number and the date of issue, "Relieving letter", "To whom it may concern", that he worked at the school as his post from the day he joined to his last day and was relieved of all duties at the close of work that day, thanks, and a signature place on the right. It opens in the maker's Workspace, where any word can change. Whoever holds "Issue relieving letters" finds the same "Make letter" under "Relieving letters" on the Workspace page (`app/[school]/workspace/RelievingLetters.tsx`, `readLeaversToRelieve()`): the staff whose last day is saved, in the past year or still to come, the latest first, each with the letter issued for them, or the one being written to open, or "Being written by Meena Iyer" when someone else is writing it; the admin sees it too, and nobody else sees their own row. The section lists the letters being written and not yet issued, to open, and each issue: "Being signed", "Signing withdrawn", or issued with its number, to download, a corrected one saying which number replaced it. On the Workspace page Issue shows only for whoever holds "Issue relieving letters", the admin alone unless the school gives it to someone (`readIssueStart()` asks `documents_may_issue_kind()` for a letter about a member of staff, as `start_issue()` does; migration `20261221230000`), nobody is offered "Request issue", and the Issue panel names him under "About", offers only "Letter" and opens with "It needs signatures" ticked, a line under it saying the principal signs it (`RELIEVING_WORDS.signersHint`, not a transfer certificate's line), and the principal as the one signer, the issuer's tap issuing it; when the principal is the one leaving, or is the issuer herself, the issuer chooses the signer (`relievingLetterSigners()`). "Your time at the school" lists "Your relieving letter" once issued, the correction in place of a letter it replaced, to download (`readMyRelievingLetters()`).

## Later payslips and the relieving letter by email

Built with no database change (L13 of [leaving-plan.md](leaving-plan.md), Part 9 and check 8; Harsh's answer C (a) of 29 November 2026). Mr Khan's last day is Monday 16 November 2026 and the school keeps the default two days, so from Thursday 19 November he signs in to nothing at the school (`lib/leaving/after-days.ts`).

- **His payslips.** When the accounts office saves pay, by a month's sheet (`savePaySheet()`) or by ticking people paid (`tickPay()`), each new payslip of that save whose person's days are over is emailed to them at the address on their staff record, the one they signed in with, with the payslip attached as the PDF its own download prints. His November payslip, saved on Tuesday 1 December, reaches him so. One saved on Tuesday 17 November, inside his days, is not emailed: he reads it on "Your time at the school". Mrs Sharma, still at the school, reads hers in My pay. A correction, and ticking him paid, are new versions and go too; ticking him back to "not paid yet", a mistake put right, sends nothing, and a second press of the same Save, after the first's answer was lost, sends nothing again: Rahat asks whether the save's key was used before saving (`payKeyUsed()`), since the database answers such a press with the first save's counts.
- **His relieving letter.** When whoever issues it (the admin by default) does so after his days, on Issue (`issueWorkspaceDocument()`) or when its signing completes by the issuer's own signature or tap (`signWithCode()`, `completeSigningByTap()`), it is emailed to him with the PDF filed on Issue attached, named as its download is, less what Windows or macOS refuse in a file name ("NGPS-LT-2026-27-0001 Relieving letter Imran Khan.pdf"). One issued on Tuesday 17 November is not: he downloads it on "Your time at the school". A document about nobody or about a child never goes this way.
- **Who is told.** The accounts office, or whoever issued the letter, reads on the same screen whom it was emailed to ("Emailed to Imran Khan, who no longer signs in to Rahat, with the payslip attached.") or whom Rahat could not email, to send it themselves. Nothing of the email is kept in the database.
- **Where his reply goes.** A reply to either email reaches the person at the school who saved the payslip or issued the letter, at the address they sign in with, not Rahat, as a transfer package's reply reaches the office (`sendTrackedEmail()` with their address as the reply address).
- **Printing on the live site.** Saving pay prints his payslip inside the Salaries page's own request, so that page, like every page whose actions print (the signing page, a notice's page, a Section's report cards page and a parent's signing of a notice's form among them, #1195) and Rahat's clock, is given the packed Chromium and the document fonts in `next.config.ts` (`outputFileTracingIncludes`); the Salaries page, the report cards page and a parent's signing keep Vercel's default of five minutes to run.
- **When his days are over** is worked out on the server (`daysOver()`, `lib/leaving/leaver-days.ts`: his last day plus the school's `leaver_access_days`, before today), since the person saving cannot ask `my_leaving_days()` about someone else; a test on a real database compares the two for two days, none and five.
- **What is read, as whom.** The payslips, the person, the school and the letter's file record are read as the person saving or issuing, so the database decides what they may read; only the letter's bytes come from the private bucket with the server's key, as its own download does.

## The staff handover package

Built in the database (L16a of [leaving-plan.md](leaving-plan.md), Part 10, check 11; the answer key of ten checks Harsh approved on 3 December 2026; migration `20261211230000`). Mrs Gupta teaches Hindi to 6-A, 6-B, 6-C, 7-A and 7-B and is Class teacher of 6-B; her last day is Thursday 31 December 2026. The same holds for anyone on the staff: an accountant who heads Finance has a part for the headship and one for each job (Harsh, 3 December 2026).

- **Her parts** are what she held on her last day: each class she taught (her lessons running that day, and any class Apply handed over for her), each Class teacher post, and each headship and job of a switched-on department (`handover_parts_on()`). Nothing else: her diary, her chats with Rahat, her skills and habits, her leave and her pay are never part of it (`docs/memory.md`, decision 3).
- **Who takes each part: whoever holds the piece now** (today, or the day after her last day while that is still to come), never someone who held it for a while and gave it up. A class: the colleague Apply or "Give remaining" gave it to (`notice_plan_changes`) while a lesson of it Apply gave them still runs; else, when nobody Apply named still teaches it, each colleague whose own lessons of it begin after her last day and still run, so when the admin moves every 6-A lesson from Mr Verma to Mrs Iyer, 6-A moves to Mrs Iyer from her first lesson. A class closed by the day after her last day is no part. A Class teacher post or a headship: whoever holds it now, so a stand-in Class teacher of 6-B loses the part once Mr Rao takes the post. A job: whoever holds it now, dated from the day they were given it, so Mr Bose, given Payslips on 20 January, takes it from 20 January, and a colleague given it during her notice period takes it from the day after her last day. Each part opens to its holder on the day they took it, never before the day after her last day, so a moved last day moves it. A taker counts only while on the staff, so a part nobody holds, or whose holder has left, has no holder and waits with the admin.
- **A leaver whose last day ends the session** (31 March): next session's teachers are chosen afresh (primary to middle, another Section, or the same), so nothing hands her classes or Class teacher post on by itself. From 1 April those parts wait with the admin, who passes her notes on by hand (Harsh, 3 December 2026). A headship or a job is not tied to a session, so it goes to whoever holds it then, as above.
- **Who sees what.** The admin sees every part. She sees every part up to the end of her last day, while she writes her notes. Anyone else sees only the parts they took, from the day each opens, while they are on the staff: Mr Verma, who took 6-A and 6-C on Friday 1 January, sees those two, and Mr Rao, who took nothing, sees none (`handover_package()`).
- **Her notes** (`handover_notes`). From the day her last day is saved to the end of that day she writes or changes a few lines for each part (`write_handover_note()`): each save is a new row and the newest is the note, an empty one clearing it; nothing is changed or deleted, and no role reads or writes the table except through these functions.
- **Her working files follow the parts of her work** (migration `20261213110000`; [leaving-plan.md](leaving-plan.md), Part 11, L17a). From the day her last day is saved until it ends, Rahat's clock sorts each working file of hers (not a letter about a colleague, not a template, not one in the Deleted list) to one of her parts, with a one-line reason and any passage another part's holder must have (`leaver_files_to_sort()`, `save_file_sort()`; `leaver_file_sorts`, `leaver_file_pieces`). A file changed after its sort counts as not yet sorted until Rahat reads its new words, so a passage she has since taken out never goes; if her last day passes first, it goes as before with no passage. A failed call is tried at most three times for each version of a file, and a missing key until there is one; an hour when Claude could not be asked (no credit, a bad key, too many calls, Anthropic overloaded, down or not reached) uses none of the three, except that a version Anthropic itself has failed on in 24 hours of the last seven days uses one each further hour, since the fault may be the file's own. The admin can send a file to another of her parts, or back to going as before, and keep a passage from going, up to the end of her last day (`change_file_part()`, `drop_file_piece()`, the parts listed by `file_parts_for()`); after that Rahat no longer sorts that file. The admin reads where each file will go at any time, and she reads it up to the end of her last day, not-sure files first (`file_sort_for()`, whose `can_change` says when Change and Drop work and `passed` whether her files have passed). A file sorted to a part she no longer holds by the day after her last day goes as before, and the card names that receiver.
- **The day after her last day** each sorted file goes to whoever holds its part then, or to the admin while nobody does, and each kept passage becomes a document of its own for its part's holder, titled "From Sunita Gupta's 'Hindi plan, 6-B'", that says where it came from (`file_excerpt_from()`). Every other file, a not-sure one included, and a file or passage sorted to a part that is no longer hers (#1368), goes as before: the admin's pick, else her Class teacher post's next holder, else the admin (`documents_pass_on_leavers()`). Her parts are read as the admin sees them, so while the school has no admin her sorted files wait with her. Each hour after that, a file or passage that went to its part (`leaver_files.part_documents`) moves on to whoever holds the part now when that changed, for 400 days, with its holder's own changes, but only while it is still with whom Rahat gave it: one its holder handed on, such as Mrs Iyer's PTM notes given to the office, stays where they put it (`documents_follow_parts()`; `leaver_files.passed_holders`). A last day moved later gives back only what is still with whom Rahat gave it, and the passages' documents go to the Deleted list. Each file is listed for its present holder and the admin (`handover_files()`).
- **The line on the new holder's home page** (Harsh's option (a), 3 December 2026): `my_handovers()` gives each leaver whose parts a person holds, for the first 14 days from the day the first opened.
- **The admin reads every test of a class she hands over** (migration `20261213130000`; Harsh, 13 December 2026: "if a teacher is leaving, then the admin should be able to see everything inside the handover page, even unpublished"). Elsewhere the admin sees a test only once it is published (audit F-028 and F-073, migration `20261208110000`), so `handover_class_tests()` gives the school's admin, for a class that is a part of her package as the admin sees it, each of its tests not archived that was made by the end of her last day, whoever made it, published or not, held or planned, with how many of its children have marks, are absent or are on its list; never a child's mark. A test whoever took the class makes afterwards stays published-only for the admin. Anyone else gets nothing from it and reads tests by the table rules.
- **Whoever holds a Class teacher part reads how many tests each class of the Section has** (migration `20261213150000`; Harsh, 13 December 2026). The table rule hands someone who does not teach a class its published tests only, so the part's line for each class would hide the unpublished and planned ones. `handover_section_tests()` gives whoever the package shows the Class teacher part to (the admin, the leaver up to her last day, the new Class teacher from the day she takes it), for each class taught in the Section and still open on the day after her last day (as the class parts count them), how many of its tests made by the end of her last day, whoever made them, are held, how many of those are published, and how many are still to come; never a test's name or a child's mark. Anyone else gets nothing from it.
- **The screens** (L16b; `lib/leaving/handover-package.ts`, `app/[school]/handover/[staffId]/`):
  - In "Before your last day", once her last day is saved and she has any part, "Handover notes": a note box for each part of her work, named as on the package page ("Class teacher of 6-B", "Hindi, 6-A"), with "Save" (plan check 1). A note is saved without the blank lines around it, so a box of blank lines clears the note.
  - The package page, "Sunita Gupta's handover": a card for each part the database shows the viewer, Class teacher posts first, then classes, headships and jobs. Each card says who took it and from which day, or that it waits with the admin, then her note. Up to the end of her last day she has a note box and "Save" on each card. Below the cards come her working files: the ones passed to the viewer, or for the admin how many each colleague holds now (by name, or by email when no name is saved; F-068, below). Anyone the database shows no part to reads "There is nothing here for you."
  - On the new holder's home page, for their first 14 days, "Handed over to you" above "Waiting for you": "Sunita Gupta's handover for you: Hindi, 6-A and 6-C" (the parts they took, by name, as option (a) words it), "From Friday, 1 January 2027" and "Open".
  - On the leaver's page in School set-up, once her last day is saved, the admin's "Open handover".
- **What each part holds** (L16c; `lib/leaving/handover-contents.ts`, read in `app/[school]/handover/[staffId]/contents-read.ts`), under its note, read as the person looking so the database decides what they see (Mr Verma sees 6-A's tests because he teaches 6-A now, not because of the package):
  - A class part: its periods on the timetable today; this session's tests held, newest first, with how far their marks have got (entered for so many children, published, or shared with families), and the tests still to come; how many of its children have no remark yet from the person looking in its subject (their own remarks only, as on the remarks page) for the next parents' meeting (a remark not yet shared is read only by its writer and the child's Class teacher, so the admin reads "Remarks not yet shared are seen only by the teacher who writes them." instead of a count, unless she is the leaver or keeps the class's marks, when she counts her own); its Class's current book list with a link to each page; and the notices to it or its Sections, not withdrawn, whose deadline is today or later (a notice to a class or a Section never takes replies, so the line names its deadline) and the messages about its Sections still open (read as the person, so the admin sees those with a department, the office or her; unless she is the leaver she is also told that messages sent to a teacher are seen only by that teacher).
  - The admin reads every test of the class made by the end of her last day, whoever made it, unpublished and planned ones too, each with how far its marks have got but no child's mark, through `handover_class_tests()`, which counts the children exactly as the marks page's `countTest()` does (compared on a real database in `supabase/rls.integration.test.ts`) (Harsh, 13 December 2026, in place of published-only on this page); a test whose page does not open to the admin, one not yet published, is listed without a link. An admin who keeps the class's marks, and every teacher, read the tests by the table rules, each linked.
  - A Class teacher part: the Section's tests class by class (held, published, to come, counted and never named, from `handover_section_tests()`, so whoever holds the part counts unpublished and planned tests too; a class with no test reads nought); how many children have no remark as a whole yet from the person looking (for the admin, that only the Class teacher sees these before they are shared); the Class's book list; the families' messages and notices still open (about the Section or one of its children; a notice to one child that asks for a reply stays open until replies close, seven days after it was sent or its deadline if later, as `repliesCloseOn()` holds it, and is still shown by its own deadline, or by the day replies close when it has none; messages are read as the person (`requests_i_see()`), and the admin, unless she is the leaver, is also told that messages sent to a teacher are seen only by that teacher); the children by roll number; health notes to know; attendance this term, with the children below a line of the Class's attendance rules, counted over the school year as Your Class counts them (`readSectionRules()`), lowest first, named even before this term's register is taken; this session's attendance warnings, those sent under an earlier rule too; leave told ahead that has not ended; and documents for its children asked for and not issued, or sent for signing and not signed. Days of saved times (a warning sent, a document asked for) are India's days.
  - A department part: its open requests, the longest waiting first (to the department for a headship, to the job for a job), and its jobs with what each does (after what the department is for, for its head).
- **Download PDF** (L16d, check 9; `lib/leaving/handover-print.ts`, `GET /api/handover/<staff id>/pdf?school=<school id>`): one PDF of exactly what the page shows the person, read the same way, so Mr Verma's holds his two parts and the admin's all six. A book list's page links last ten minutes, so the PDF names the list and leaves the links to the page.
- **Where her working files go, on the screens** (L17c; `lib/leaving/working-files.ts`, `app/[school]/admin/staff/[staffId]/WorkingFiles.tsx`, `app/actions/working-files.ts`). On her page in School set-up, once her last day is saved, "Working files" lists each file as `file_sort_for()` gives it, files Rahat is not sure of first: "Rahat: Hindi, 6-A (Mr Verma)" with Rahat's one-line reason, "Admin: Hindi, 6-A (Mr Verma)" after the admin's change, "Not sure: goes to Mrs Iyer" with why, or "Rahat has not read it yet", and each passage going to another part's holder with its words and reason. A file sorted to a part that is no longer hers goes as before and says to whom, and so does a passage for such a part (#1368): the inhaler paragraph for Class teacher of 6-B, after the admin ends that post of hers early, goes where her 6-B PTM notes go, and once her files have passed the line says who got it. Up to the end of her last day the admin has "Change" (each part of her work with whoever takes it, or "No part", which sends the file as before) and, on a passage, "Drop" and then "Undo"; the database says when they show (`can_change`) and refuses anything else, and the page puts its refusal in words. The admin reads each passage's words, never the whole file, which the admin does not open (decision card D-0003). Once her files have passed, each line says who has the file now. "Who receives their working files" above it chooses the colleague for a file with no part.
  - On her home page, in "Before your last day" under her handover notes, she reads the same list under "Working files", with neither "Change" nor "Drop" (Harsh, 12 December 2026: no sorting by the leaver; `leaverView()`), even if she is an admin herself; it shows while she has any working file, whether or not she holds a part (`app/[school]/before-last-day-read.ts`). For the admin, the package page's "Working files" names whom her files are with now, each with how many ("Working files passed on: 3 to Rohit Verma and 1 to Asha Kapoor. Only they open them."), from each file's present holder in `handover_files()` (`filesWith()`, `handoverFilesLine()`). Between midnight after her last day and the clock reaching her files, the admin reads "Working files are still being passed on. Look again soon.", decided from `file_sort_for()`, which lists her files as not yet passed (`filesStillPassing()`), and a colleague with none reads "No working files have reached you yet." on that first day, because a colleague cannot read whether her files have passed (#1391).
  - A document Rahat made from a passage says so under its title, for whoever may open it: a "Rahat" tag, "From Sunita Gupta's 'Hindi plan, 6-B', for Class teacher of 6-B." and Rahat's one-line reason (`file_excerpt_from()`, read for every document, since its holder may rename it).

## Emails that carry files

Two parts of leaving reach someone who cannot open Rahat: the school
transfer package the office sends to Aarav's new school, and the payslip or
relieving letter that reaches Mrs Sharma after her access has closed. So
Rahat's emails can carry files: `sendEmail()` and `sendTrackedEmail()` in
`lib/email/resend.ts` take `attachments` (a name, the bytes and a type such
as `application/pdf`) and send each as its own file, through Resend or, on
the local stack, Mailpit. A file that is empty, has a blank name, a name that
is a path or breaks a line, or a type that is not `type/subtype` is refused
before anything is sent, and so are files that together pass the 40 MB after
Base64 that Resend takes in one email. Built in L4 of the plan; the screens
that use it are L9 and L13. A family still receives its documents inside
Rahat, in Documents on the child's page, and Rahat's emails to families stay
plain text: files go by email only to a new school and to a member of staff
whose access has closed.

## When the admin account is handed on

Built in the database (migration `20261223150000`) and on the staff page (`app/actions/admin-hand-on.ts`), and not shown to schools yet: "Hand on this account" stays off (`HAND_ON_OPEN` in `lib/staff-page/hand-on.ts`) until the next pull request switches it on and walks it as user journey 34 (the coordinator, 22 December 2026). An admin account takes no leave in Rahat, so there is no leave balance to restart. A school's admin account is not a person's: decided by Harsh on 5 December 2026 (audit F-039), it stays when the person looking after it leaves, and the principal names who takes it on (16 December 2026). Anita looks after Greenfield School's admin account and is leaving; Mrs Kapoor, the principal, hands it to Kavita.

- **Never a last day.** An admin account can be given a last day only while another admin account of the school is in use with no last day of its own, by School set-up or by any other path (`staff_role_write_guard()`, hint `admin_account_stays`), so a school is never left with none; the Staff page tells the admin to hand it on instead, and, while Hand on is not shown, to make the next person an admin first. The other way round holds too: while Anita's account has a last day, the school's only other admin account, such as the counsellor's made an admin, cannot be made a teacher's, lose its sign-in or be removed, because an account with a last day no longer counts as the one that keeps the school's admin (#1968, migration `20261227110000`). A last day the account already had is cleared at the hand-over, and Anita's open notice of leaving is settled with that day as her last, so no leaving screen treats Kavita as leaving; as the school's admin, Kavita can still read it, as every admin reads every notice (`staff_leaving_notices_read`), and under any other kind of account she would see only her own notices from after the hand-over.
- **Who hands it on.** On the account's page on People, Mrs Kapoor, or another admin of the school, but never Anita herself, sees "Hand on this account", types Kavita's name and an email address of hers, and presses Hand on twice (`admin_hand_on_offered()`, `hand_on_admin_account()`). The address must be one Supabase's sign-in takes (the form the HTML standard calls a valid email address, so "kavita@example.com," with a comma pasted from a list is refused, by the form and the database alike) and sign in to nothing else in Rahat, and an account whose sign-in also opens another school's staff, a bus anywhere as its driver or marshal (`staff.bus_user_id`, [transport](transport.md)), or a family is not handed on. A press that is refused, for an address that already signs in to Rahat or the one the account already has, changes nothing and writes no line.
- **What goes on with the account.** Its working files and drafts, the notices it sent, its conversations with families, the Office and departments, the school's settings and every record it made stay, under its own name in each record: the account is the same account.
- **What does not pass.** What was Anita's own leaves the account at once, as it would leave with her (the coordinator, 22 December 2026, from audit F-026 and E8b, 8 December 2026, and the rule that a leaver's diary and chats never pass on): her diary and its copy in Supermemory, her chats with Rahat and their steps, her cards and scheduled tasks, her own skills and the skill offers Rahat made from her routines, her reminders, her habit records and the Part B lines Rahat learned about her work, which the nightly checks then read only from what the account does after the hand-over (`staff_patterns_to_check()`). Her saved signature stays kept, as every signature is, but Kavita does not see it (`staff.held_since`, `my_signature_image()`). Where Anita had named herself as whom families ask about their data, her phone and email go off the consent page: families read Kavita's name alone until she chooses (`family_consent_contact()`, #1960).
- **Messages with colleagues.** Rahat cannot tell a work request from a private chat, so every open one-to-one conversation between the account and a colleague is closed at the hand-over, with a Rahat line naming Anita and Kavita that tells Tarun to write to Kavita if it still needs the admin, and Tarun's "For your information" says "Admin account handed on" with that line, whether he asked Anita or she asked him, never "Nobody wrote for seven days", also when it was late work closed after its last day, since Rahat's line alone tells the hand-over's close from seven quiet days (`handedOnLine` in `lib/requests/read.ts`, `lib/requests/news.ts`); finished ones stay kept. Kavita sees none of the one-to-one messages from before (`in_my_time()`, `requests_i_see()`, `request_side_of_me()`; the coordinator, 22 December 2026). A request to take a Section's attendance register that the account had already accepted for today or a later day stays open, so that attendance register still has someone to take it, now Kavita; one not yet accepted, or for a day gone, closes. What the account sent to Rahat through Feedback and ideas before the hand-over was Anita's, and Kavita sees only her own (`feedback_to_rahat_own`, `in_my_time()`); a later update that answers Anita's feedback thanks nobody for it, and Kavita is thanked only for what she sent herself (`rahat_update_thanks_whom()`, #1985, migration `20261227110000`). A question that came to the account through Finance or the Office, such as Mrs Sharma's question to Finance moved on to Anita by name, is not a one-to-one: it stays open with the account and Kavita answers it. Each conversation that stays open goes on in Kavita's name from the hand-over: such a question, a family's question to Anita by name, and the account's own open questions to a family, the Office or a department, which Kavita asks from then on; the hand-over is the one change of name a conversation takes, and only to the account's present name (`requests_guard()`, `request_recipients_guard()`). It renames what had reached the account, or what the account had sent, by the moment of the hand-over; a family's question that arrives while Hand on is still running keeps the name it was sent to, and the hand-over goes through. A family's question to another member of staff, such as Aarav's mother's to Mr Khan, keeps his name. In every conversation Kavita does see, what the account wrote before the hand-over reads as Anita's, never as "You" (`readConversation()`).
- **Pay.** The salary questions the account asked before are closed the same way, with a line telling Finance to reach Anita directly; Finance and the admin still see them as the school's. Kavita's own pay starts with the first month that begins on or after the hand-over day: My pay shows no month before it (`my_own_pay_from()`, `lib/pay/reads.ts`), and Anita's payslips stay on Salaries as the school's records, under her name: Salaries, its pay sheet and template, and each payslip's PDF name the person of that month, at her own address, though the account's staff record now carries Kavita's (`pay_names_in_month()`, `namesInMonth()` in `lib/pay/salaries-reads.ts`; the coordinator, 22 December 2026). A payslip saved later for one of Anita's months, her December one saved on 1 January, is emailed to Anita at that address, as a leaver's is ("Later payslips and the relieving letter by email"), since she no longer signs in, and never to the account's address, which now opens Kavita's (`emailPayslipsAfterDays()` in `lib/leaving/after-days.ts`). The pay sheet counts an employee code only from payslips of the same person's months, so the code on Anita's payslips finds nobody in Kavita's months and Kavita's template gives none (`admin_hand_over_months()`, `holderOf()` in `lib/pay/salaries.ts`). Only the hand-over writes the line in the ledger these read (`admin_handed_on_line_guard`).
- **The sign-in moves.** In the same database step as everything above, the account's sign-in moves to Kavita's address, confirmed, on the account and its email identity, as Supabase's own admin update moves it, with anything pending on it cleared (an email change, a link or code not yet used, a phone), and every session ends, so her emailed six-digit code opens it and Anita's no longer does, on any device. A sign-in Anita finishes in that same second, which Supabase writes just after the hand-over, ends too: straight after the database answers, Rahat's server settles the account (`admin_hand_on_settle()`), waiting for any such sign-in and moving the sign-in to Kavita's address again if a session, a code or another address is left (part 45's third review of #1571). A stop before that step ends changes nothing at all; once it ends, nothing is left that Anita could still use (the coordinator, 22 December 2026, after part 45's second review of #1571). Rahat then emails both addresses (`lib/email/admin-hand-on.ts`), each note under a key of its own so a note tried again is sent once, and removes Anita's diary copies from Supermemory by their ids, never the whole space, which Kavita's own diary now shares (`lib/staff-page/hand-on-finish.ts`). The event `staff.admin_account_handed_on` records who did it, what was erased or closed and what is left to do, and each step done is a line of its own (`admin_hand_on_finished()`): a note is written only once it went. Fifteen minutes after the hand-over, Rahat's clock does each step not written, every hour until it is: it tells Kavita only on the account's latest hand-over while it still signs in with her address, tells the person before only while their address no longer opens the account and the latest hand-over did not give it back to them, each note for 12 hours after the hand-over, so a note that can never go does not leave every hour unfinished, and removes the copies again, in case one was on its way when the account was handed on (`admin_hand_ons_to_finish()`, `lib/staff-page/hand-on-clock.ts`).

## Every link a person can have

A family's "90 days" in the rows below are the school's own number of days after their child's last day, 90 unless it chose another (`family_leaver_access_days`, migration `20261223140000`, #1187), and their "97 days" are that number plus seven.

| Table | Column | Who | On a last day | What happens | Where |
| --- | --- | --- | --- | --- | --- |
| admission_age_rules | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| admission_application_claims | decided_by | staff | kept | A record of who did it, kept with their name. |  |
| admission_application_claims | original_seen_by | staff | kept | Who saw the original paper, kept with their name. |  |
| admission_application_people | guardian_id | family | kept | The family on an admission form, kept as the form was sent. |  |
| admission_application_steps | by_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| admission_applications | student_id | child | kept | The child an application became, kept with the application. |  |
| admission_class_settings | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| admission_questions | answered_by | staff | kept | A record of who did it, kept with their name. |  |
| admission_session_settings | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| assessment_releases | by_staff | staff | kept | A record of who did it, kept with their name. |  |
| assessments | published_by | staff | kept | A record of who did it, kept with their name. |  |
| assessments | shared_by | staff | kept | A record of who did it, kept with their name. |  |
| attendance | student_id | child | kept | His attendance register marks are kept; attendance registers after his last day do not list him. | `withdraw_student()` |
| attendance | marked_by | staff | kept | A record of who did it, kept with their name. |  |
| attendance_rules | created_by | staff | kept | A record of who did it, kept with their name. |  |
| attendance_rules | removed_by | staff | kept | A record of who did it, kept with their name. |  |
| attendance_warnings | student_id | child | kept | Warnings sent about him are kept. |  |
| attendance_warnings | sent_by_user_id | account | kept | A record of who did it, kept with their name. |  |
| attendance_warnings | sent_by_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| bus_answers | student_id | child | kept | Which child one who was not on the bus's list turned out to be is kept. | 20261224030000 |
| bus_answers | by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_changes | student_id | child | kept | The log of the changes to his bus is kept. |  |
| bus_changes | changed_by | staff | kept | A record of who did it, kept with their name. |  |
| bus_crew | staff_id | staff | ends | Driving a bus, or being its marshal, ends on their last day, and a turn still to begin is not theirs; a last day taken back gives it back. One who comes back on the same record has no bus until given one. | `bus_crew_dated()`, `staff_joining_day_moves_bus()`, `bus_jobs_left_by()` |
| bus_journeys | started_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_journeys | finished_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_marks | student_id | child | kept | Each time he got on and off a bus is kept with his record; his family reads it for 90 days after his last day, as his other pages. | 20261224030000 |
| bus_marks | to_guardian_id | family | kept | The parent he was handed to at the stop, kept with their name as it was then. | 20261224030000 |
| bus_marks | by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_marks | undone_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_message_children | student_id | child | kept | Which messages about a late or stopped bus his family was told is kept. | 20261224040000 |
| bus_messages | student_id | child | kept | An emergency on the bus that was about him is kept. | 20261224040000 |
| bus_messages | by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224040000 |
| bus_messages | driver_staff_id | staff | kept | Who drove the bus when it was said; the school reads their name and phone where the bus stopped or called for help. | 20261224040000 |
| bus_messages | marshal_staff_id | staff | kept | Who was marshal on the bus when it was said; read as the driver is. | 20261224040000 |
| bus_not_riding | student_id | child | kept | The days his family said he does not ride the bus are kept; nobody says a new one after his last day, when he has no place on a bus. | 20261224030000 |
| bus_not_riding | told_by_guardian_id | family | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_not_riding | told_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_not_riding | taken_back_by_guardian_id | family | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_not_riding | taken_back_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261224030000 |
| bus_places | student_id | child | ends | His place on the bus ends on his last day, for the journey to school and home, and one still to begin goes. His fees are not touched. | `student_admissions_left_ends_bus()` |
| bus_ride_changes | student_id | child | kept | What his family was told about his bus is kept. |  |
| calendar_announcements | created_by | staff | kept | A record of who did it, kept with their name. |  |
| calendar_days | created_by | staff | kept | A record of who did it, kept with their name. |  |
| calendar_days | removed_by | staff | kept | A record of who did it, kept with their name. |  |
| calendar_files | uploaded_by | staff | kept | A record of who did it, kept with their name. |  |
| calendar_weeks | created_by | staff | kept | A record of who did it, kept with their name. |  |
| calendar_weeks | removed_by | staff | kept | A record of who did it, kept with their name. |  |
| case_applications | put_back_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_applications | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_applied_changes | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_contradictions | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_emails | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_files | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_findings | corrected_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_findings | library_marked_by | team | kept | A Rahat team member who checked the library before a gap was called one, never a school's staff or family; kept with their name. |  |
| case_findings | struck_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_findings | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_nights | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_people | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_people | removed_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_plans | checked_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_plans | go_ahead_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_plans | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_proposals | checked_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_proposals | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_proposals | removed_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_questions | approved_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_questions | withdrawn_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_questions | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_readings | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_sources | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| case_sources | removed_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| certificate_requests | student_id | child | kept | The certificates his family asked for are kept; the open ones stay in the office's list after his last day, and his family asks and reads for 90 days more. | `certificate_request_parent()` |
| certificate_requests | asked_by_guardian_id | family | kept | A record of who did it, kept with their name. |  |
| certificate_requests | asked_by_user_id | account | kept | The sign-in that sent the request, so its person never answers it as the office, their own parent sign-in taken away or not. | `certificate_request_left_to_others()` |
| certificate_requests | taken_back_by_guardian_id | family | kept | A record of who did it. |  |
| certificate_requests | made_by_staff_id | staff | kept | A record of who did it; another person in the office may start the certificate again. |  |
| certificate_requests | closed_by_staff_id | staff | kept | A record of who did it. |  |
| child_leaving_notices | student_id | child | kept | His family's notice that he is leaving is kept, with the day they named and the day the office recorded. | `child_leaving_notice_settles()` |
| child_leaving_notices | told_by_guardian_id | family | kept | A record of who did it, kept with their name. |  |
| child_leaving_notices | taken_back_by_guardian_id | family | kept | A record of who did it. |  |
| child_leaving_notices | settled_by_staff_id | staff | kept | A record of who did it. |  |
| child_note_line_wrongs | staff_id | staff | kept | A record of who marked Rahat's line Wrong, kept with their name. |  |
| child_note_lines | student_id | child | kept | Rahat's lines repeating notes on his record are kept with the notes, and shown only while the note holds and he is on the page of someone who may read it. |  |
| child_pattern_checks | student_id | child | stops | The nightly checks stop looking at him after his last day (`child_patterns_to_check()`, 20261214030000). | `child_patterns_to_check()` |
| child_pattern_hides | user_id | account | kept | Which pattern lines a person hid with Not useful; only they read it. |  |
| child_patterns | student_id | child | kept | The pattern lines on his page stay as they were on his last day, since the nightly checks stop. |  |
| class_book_lists | uploaded_by | staff | kept | A record of who did it, kept with their name. |  |
| cleared_items | user_id | account | kept | What she cleared from her own lists; never changed, read only by her. |  |
| club_choice_answers | chosen_by | account | kept | Who of his family chose his clubs, kept with their name as it read then. |  |
| club_choice_answers | student_id | child | kept | The clubs his family chose for him, kept. After his last day he is offered none, his family is asked nothing more, and he is off the admin's list while the school still asks; the list of a choice that is over keeps him with what his family chose. | `club_round_offers()` (20261223230000) |
| club_choice_places | student_id | child | kept | The club he was given at the end of a yearly choice, kept; his place in it ends on his last day, as `student_group_members` below. |  |
| club_choice_rounds | asked_by | staff | kept | A record of who did it, kept with their name. |  |
| club_choice_rounds | drawn_by | staff | kept | A record of who did it, kept with their name. |  |
| club_choice_rounds | placed_by | staff | kept | A record of who did it, kept with their name. |  |
| club_choice_rounds | stopped_by | staff | kept | A record of who did it, kept with their name. |  |
| consents | student_id | child | kept | His family's consents are kept, never deleted. |  |
| consents | captured_by | staff | kept | A record of who did it, kept with their name. |  |
| department_members | staff_id | staff | ends | Her places in departments, their jobs and headship end on her last day; a last day that would leave a switched-on department empty is refused. A subject department that Rahat works out from who teaches (`subject_department_staff()`) has no places in it, so it never refuses a last day: Harsh said on 5 Dec 2026 (audit F-120) that the last teacher of a subject leaving is not a case to consider at all, so nothing new is built for it. | `staff_left_ends_departments()` |
| direct_sending_switches | turned_by | staff | kept | The principal or admin who turned Rahat's messages to families off or on: a record of who did it, kept with their name. | `switch_direct_sending()` |
| document_comments | author_id | account | kept | A record of who did it, kept with their name. |  |
| document_comments | resolved_by | account | kept | A record of who did it, kept with their name. |  |
| document_issue_requests | student_id | child | kept | A document about him sent to be issued stays open until it is issued, sent back or taken back. |  |
| document_issue_requests | sent_by | staff | kept | A record of who did it, kept with their name. |  |
| document_issue_requests | closed_by | staff | kept | A record of who did it, kept with their name. |  |
| document_layouts | made_by | staff | kept | A record of who did it, kept with their name. |  |
| document_layouts | activated_by | staff | kept | A record of who did it, kept with their name. |  |
| document_links | entity_id | several | kept | A document's link to the record it is evidence for, Aarav's among them; kept with the document. |  |
| document_settings | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| document_shares | user_id | staff | closes | A document shared with her: from the day after her last day she can no longer open it, as she reads nothing of the school but her own things in her last days. The row stays. | `document_access()` |
| document_shares | shared_by | staff | kept | A record of who did it, kept with their name. |  |
| document_signatures | user_id | account | kept | The certificate of a signature she gave, write-once. |  |
| document_signers | user_id | account | moves | A place she still has to sign is signed, from the day after her last day, by her post's next holder: for a place titled Class teacher, the Class teacher then of the child's Section when she was its Class teacher; else the principal when she was the principal, else the admin. A next holder counts only from their own joining day; until then the admin signs (#1616). The row stays hers, so a last day moved later gives it back; the signature records who signed, and the issuer can read whom the place passed to (`signings_passed_for_me()`). The next holder reads the signing only while her place waits on an open signing, never what she already signed. | `signing_place_holder()`, `signing_reaches_me()` |
| document_signings | sent_by | staff | kept | A record of who did it, kept with their name. |  |
| document_signings | tapped_by | account | kept | A record of who did it, kept with their name. |  |
| document_signings | withdrawn_by | staff | kept | A record of who did it, kept with their name. |  |
| document_versions | saved_by | account | kept | A record of who did it, kept with their name. |  |
| documents | uploaded_by | staff | kept | A record of who did it, kept with their name. |  |
| early_collection_people | student_id | child | kept | The people his school let collect him early, with who added and took off each, kept with his record; nobody adds or takes off a name, and nobody is recorded collecting him, after his last day (`add_collect_person()`, `record_early_collection()`). | 20261222210000 |
| early_collection_people | added_by_guardian_id | family | kept | A record of who did it, kept with their name. | 20261222210000 |
| early_collection_people | added_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261222210000 |
| early_collection_people | removed_by_guardian_id | family | kept | A record of who did it, kept with their name. | 20261222210000 |
| early_collection_people | removed_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261222210000 |
| early_collections | student_id | child | kept | Each time he was collected early is kept with his record; his family reads them for 90 days after his last day, as his other pages. | 20261222210000 |
| early_collections | collector_guardian_id | family | kept | The parent who collected him, kept with their name as it was then. | 20261222210000 |
| early_collections | recorded_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261222210000 |
| early_collections | in_error_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261222210000 |
| enrollments | student_id | child | ends | His place in his Section ends on his last day, with the reason. | `withdraw_student()` |
| entry_draw_results | recorded_by | staff | kept | A record of who did it, kept with their name. |  |
| entry_draws | scheduled_by | staff | kept | A record of who did it, kept with their name. |  |
| entry_lists | built_by | staff | kept | A record of who did it, kept with their name. |  |
| entry_lists | published_by | staff | kept | A record of who did it, kept with their name. |  |
| entry_offer_ends | ended_by | staff | kept | A record of who did it, kept with their name. |  |
| entry_schemes | published_by | staff | kept | A record of who did it, kept with their name. |  |
| entry_schemes | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| entry_twins | confirmed_by | staff | kept | A record of who did it, kept with their name. |  |
| events | actor_id | staff | kept | The ledger is append-only: every line keeps who acted. |  |
| events | entity_id | several | kept | The ledger is append-only: a line about Aarav or Mrs Sharma keeps naming them. |  |
| family_confirm_asks | student_id | child | kept | The school's asks to confirm his details again, and Rahat's own before an official form (20261225040000) or a certificate (20261225060000), stay with his record; once he has left nobody asks again (`ask_families_to_confirm()`, `family_forms_due()`, `ask_family_before_certificate()`). | 20261222185000 |
| family_confirm_asks | asked_by | account | kept | A record of who asked, kept with their name. | 20261222185000 |
| family_confirmations | student_id | child | kept | When his family confirmed his details, kept with his record; once he has left his family confirms nothing more (`family_confirm_details()`). | 20261222185000 |
| family_confirmations | confirmed_by_guardian_id | family | kept | A record of who confirmed, kept with their name. | 20261222185000 |
| family_confirmations | confirmed_by_user | account | kept | A record of who confirmed, kept with their name. | 20261222185000 |
| family_consent_answers | student_id | child | kept | Each answer his parents gave on keeping his record in Rahat is the school's proof, never changed or deleted; after his last day they may still change their answer for as long as they read his pages (`family_consent_school()`). | 20261225030000 |
| family_consent_answers | guardian_id | family | kept | A record of who answered, kept with their name. | 20261225030000 |
| family_consent_answers | user_id | account | kept | A record of whose sign-in answered, kept with their name. | 20261225030000 |
| family_consent_answers | sign_in_of | family | kept | A record of which parent's sign-in answered, so a later answer there replaces this one whichever email it had. | 20261225080000 |
| family_consent_contacts | staff_id | staff | stops | From the day after her last day the page names the school's admin, by name alone, as whom families ask about their data, until the admin chooses again. | `family_consent_contact()` |
| family_consent_contacts | set_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261225030000 |
| family_consent_papers | student_id | child | kept | The consent form a parent signed on paper is the school's proof, never changed or deleted. | 20261225080000 |
| family_consent_papers | guardian_id | family | kept | A record of who signed, kept with their name. | 20261225080000 |
| family_consent_papers | recorded_by | account | kept | A record of who uploaded it, kept with their name. | 20261225080000 |
| family_consent_papers | mistake_marked_by | account | kept | A record of who marked it a mistake, kept with their name. | 20261225080000 |
| family_detail_changes | student_id | child | kept | What his family changed in his details, kept with his record; his family reads it for 90 days after his last day, as his other pages (`child_detail_changes()`). | 20261222110000 |
| family_detail_changes | guardian_id | family | kept | Whose detail it was, kept with the change. | 20261222110000 |
| family_detail_changes | changed_by_guardian_id | family | kept | A record of who did it, kept with their name. | 20261222110000 |
| family_detail_changes | changed_by_user | account | kept | A record of who did it, kept with their name. | 20261222110000 |
| family_detail_checks | student_id | child | kept | The details the school asked his family to check stay with his record; once he has left nobody asks again (`ask_family_to_check()`). | 20261222185000 |
| family_detail_checks | asked_by | account | kept | A record of who asked, kept with their name. | 20261222185000 |
| family_email_codes | guardian_id | family | kept | The codes sent to a contact email stay as a record; once a child has left, his family can neither ask for one nor use one from his record (`family_own_row()`). | 20261222175000 |
| family_email_codes | user_id | account | kept | A record of who asked for the code, kept with it. | 20261222175000 |
| family_links_ended | user_id | account | kept | The day a parent's last counted link at a school ended (he said no, or the office removed his link or took his login off his parent record), counted as his last day there (never later than his children's own last day) so his diary and Rahat records go 97 days later (`family_last_day()`, 20261216140000, #1182); cleared when he is linked again and says yes. | 20261216140000 |
| fee_child_choices | student_id | child | kept | His bus band and other fee choices are kept; he owes nothing after the month of his last day, except a library late fee, in the month the book came back (`fee_months_of()`, 20261224220000). | `docs/fees.md` |
| fee_child_concessions | student_id | child | kept | His concessions are kept; he owes nothing after the month of his last day, except a library late fee, in the month the book came back. | `docs/fees.md` |
| fee_pay_claims | claimed_by | account | kept | The family member who said they paid, kept as a record; the claim keeps their name as the school had it. |  |
| fee_pay_claims | status_by | account | kept | A record of who did it, kept with their name. |  |
| fee_pay_claims | student_id | child | kept | A family's "I've paid" for him is write-once and kept beside his payments (20261222120000). | `docs/fees.md` |
| fee_pay_settings | updated_by | account | kept | A record of who last set the school's ways to pay. |  |
| fee_pay_ways_changes | changed_by | account | kept | A record of who changed the school's UPI or bank details, kept with what they were and became; never changed or erased (20261223020000). | `docs/fees.md` |
| fee_pay_ways_changes | changed_by_staff | staff | kept | The same, by their staff row, so the change keeps their name as the school had it. | `docs/fees.md` |
| fee_payments | recorded_by | account | kept | A record of who did it, kept with their name; the receipt prints it. |  |
| fee_payments | status_by | account | kept | A record of who did it, kept with their name. |  |
| fee_payments | student_id | child | kept | His payments are write-once and kept with their receipts, which his family keeps in Documents (20261222100000). | `docs/fees.md` |
| feedback_group_pieces | placed_by | account | kept | The Rahat team member who placed a piece of feedback in a group by hand, kept as a record; the Rahat team is not part of any school's staff, so a school's last day never reaches it. |  |
| feedback_groups | answered_by | account | kept | The Rahat team member who answered a group in the fortnightly review, kept as a record; the Rahat team is not part of any school's staff, so a school's last day never reaches it. |  |
| feedback_to_rahat | guardian_id | family | kept | A parent's feedback stays with the Rahat team, which reads them as no longer at the school once they leave; it never goes to the school. |  |
| feedback_to_rahat | staff_id | staff | kept | A member of staff's feedback stays with the Rahat team, which reads them as no longer at the school once they leave; it never goes to the school. |  |
| feedback_to_rahat | written_by | account | kept | Who sent a piece of feedback, kept with it; they read back only their own. |  |
| files | uploaded_by | account | kept | A record of who did it, kept with their name. |  |
| fit_request_answers | written_by | account | kept | Who wrote an answer on a Fit my school request (the admin, or someone on the Rahat team), kept with it. |  |
| fit_requests | asked_by | account | kept | The admin who sent a Fit my school request, kept with it; whoever is the school's admin reads the school's requests, an earlier admin's included (`is_admin`). Her waiting cards are cancelled the day after her last day, so a Ready request of hers becomes Not now. | `docs/fit-my-school.md` |
| fit_requests | staff_id | staff | kept | The admin's staff row on a Fit my school request, kept with her name; emptied if the row is ever deleted. | `docs/fit-my-school.md` |
| forms_signed_on_paper | mistake_marked_by | account | kept | A record of who did it, kept with their name. |  |
| forms_signed_on_paper | recorded_by | account | kept | A record of who did it, kept with their name. |  |
| forms_signed_on_paper | student_id | child | kept | His family's form signed on paper and its photo are write-once and kept with his signed forms (20261223060000). | `docs/documents.md` |
| guardians | verified_by | staff | kept | A record of who did it, kept with their name. |  |
| guardians | user_id | family | closes | A family's sign-in reads each child for 90 days after his last day, and has the Rahat bar only while a child of theirs is still at the school (`family_window_open()`, `memory_side_open()`, 20261202200000). Seven days after the 90 days their diary, chats, cards, scheduled tasks and own skills at the school are erased (`family_leaver_due()`, 20261202210000); the guardian row stays. A parent with no counted link left has the day that last link ended counted as their last day (`family_links_ended`, 20261216140000, #1182). | `family_window_open()`, `family_leaver_due()` |
| handover_notes | leaver_id | staff | kept | Her handover note for each part of her work, written up to the end of her last day and kept: whoever takes each part reads its note from the day they take it, and the admin reads every one (`handover_parts_on()`, 20261211230000). | `write_handover_note_on()` |
| habit_arrangement | user_id | staff | erased | Her arrangement history; read only by her while she is current staff, so nobody reads it after her last day; erased on the seventh day after her last day (`habits_nightly()`). | 20261101120000 |
| habit_summaries | user_id | staff | erased | Her nightly habit summaries; read only by her while she is current staff; erased on the seventh day after her last day (`habits_nightly()`). | 20261101120000 |
| habit_visits | user_id | staff | erased | The screens she opened, deleted after 90 days as everyone's are, and all of hers on the seventh day after her last day, with her summaries and arrangement (`habits_nightly()`; Harsh kept the seventh day on 5 December 2026, audit F-132); read only by her while she is current staff. | 20261101120000 |
| habit_visits | subject_id | several | kept | A child's or a colleague's page someone opened, deleted after 90 days as every visit is. |  |
| homework | set_by | staff | kept | Homework she set stays with its class, and its next teacher changes or deletes it (20261223110000). |  |
| homework | changed_by | staff | kept | A record of who did it, kept with their name. |  |
| homework | deleted_by | staff | kept | A record of who did it, kept with their name. |  |
| homework_handed_in | student_id | child | kept | Finished work his family handed in through Rahat is kept; nothing more can be handed in for him after his last day (20261224180000). | `hand_in_homework()` |
| homework_handed_in | handed_in_by | account | kept | A record of who did it, kept with their name. |  |
| homework_handed_in_files | student_id | child | kept | The photos and PDFs of that work, kept with it until 30 days after the family replaced them or the homework was deleted. | `documents_file_in_use()` |
| homework_not_done | student_id | child | kept | That a piece was not done stays with it; his family reads it for as long as it reads his homework, the last 30 days before his last day. | `homework_for_child()` |
| homework_not_done | marked_by | staff | kept | A record of who did it, kept with their name. |  |
| house_points | given_by | staff | kept | A record of who did it, kept with their name. |  |
| house_points | taken_back_by | staff | kept | A record of who did it, kept with their name. |  |
| identity_claims | student_id | child | kept | Where each fact about him came from; kept, never rewritten. |  |
| identity_claims | verified_by | staff | kept | A record of who did it, kept with their name. |  |
| import_records | rahat_id | several | kept | Which Rahat record an imported child or member of staff became; kept, so a second import does not add them again. |  |
| issue_requests | sent_by | staff | kept | A record of who did it, kept with their name. |  |
| issue_requests | closed_by | staff | kept | A record of who did it, kept with their name. |  |
| issued_documents | issued_by | staff | kept | A record of who did it, kept with their name. |  |
| issued_documents | staff_id | staff | kept | Her relieving letter is write-once and kept; the admin reads it, and she reads it while at the school and in her last days after it (`issued_document_readable()`, 20261203090000). | `start_issue()` |
| issued_documents | student_id | child | kept | Certificates and report cards issued for him are write-once and kept; his family downloads them from his page. |  |
| leave_emergencies | staff_id | staff | kept | Her emergency leave reports are kept. |  |
| leave_emergencies | decided_by | staff | kept | A record of who did it, kept with their name. |  |
| leave_emergencies | corrected_by | staff | kept | A record of who did it, kept with their name. |  |
| leave_holiday_rules | set_by | staff | kept | A record of who did it, kept with their name. |  |
| leave_plan_changes | leave_staff_id | staff | kept | What a long leave's plan handed over for her, kept as applied. |  |
| leave_plan_changes | staff_id | staff | kept | What a colleague's long-leave plan gave her, kept as applied; the teaching it gave her ends with the rest on her last day. | `staff_left_ends_assignments()` |
| leave_plan_changes | applied_by | staff | kept | A record of who did it, kept with their name. |  |
| leave_plan_changes | ended_by | staff | kept | A record of who did it, kept with their name. |  |
| leave_staff_days | staff_id | staff | kept | Her leave days and balances are kept. |  |
| leave_staff_days | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| leave_year_rules | set_by | staff | kept | A record of who did it, kept with their name. |  |
| leaver_file_pieces | dropped_by | account | kept | The admin who kept a passage of a leaver's file from going to another part's holder, while the passage stays kept back: letting it go again clears it, so only a standing drop names who made it. | `drop_file_piece()` |
| leaver_file_sorts | leaver_id | staff | kept | Rahat's sort of each of her working files to a part of her work, and the admin's changes, kept as the record of where each file went; read by the admin, and by her up to the end of her last day. | `file_sort_for()`, `documents_pass_on_leavers()` |
| leaver_file_sorts | changed_by | account | kept | The admin who sent a file to another part, or back to going as before: a record of who did it. | `change_file_part()` |
| leaver_files | staff_id | staff | kept | The record of her working files: whom the admin chose and what passed to whom, kept for the admin and for her two read-only days (L10). | `documents_pass_on_leavers()` |
| leaver_files | chosen_id | staff | kept | The colleague the admin chose to receive someone's files, who comes before the next holder of her Class teacher post: the colleague Apply gave it to with the plan for her notice period, else whoever holds it that day however it was given, such as in Roles (#1153), counting a post she held before her notice period began and handed on during it (or the day before, as Roles ends a post the day before its new holder starts); her notice period began on the earliest of the day her last day was first saved (`staff.left_on_saved_on`, which only the database writes, in the same statement as the save), the day she gave notice in Rahat (while that notice is open, or settled by the save that began her current last day), today while a last day is being typed, and the school's staff notice days before her last day (`staff_notice_began()`, #1167); if their own last day comes first, the files go to that Class teacher, else the admin. | `leaver_files_receiver()` |
| leaver_files | chosen_by | account | kept | A record of who did it. |  |
| leaver_files | passed_to | account | kept | Who received her files, kept as a record; the files themselves are theirs now. |  |
| lessons | staff_id | staff | open | Each lesson of hers that the admin hands over with Apply on the plan for her notice period ends on her last day, and the colleague's begins the day after; a moved last day moves both (`apply_notice_plan()`, L6). One not handed over stays hers and shows on the Substitution page under "Lessons of teachers who have left", with a card in Waiting for you for whoever arranges substitution (L3), until each of her lessons still to come has a substitute for its day (`confirm_cover()`, L6b). | L6b, #1106 |
| library_late_fees | student_id | child | kept | A late fee he owes is kept, in the fees of the last session he was in; a book he brings back after his last day may still make one, on the terms it was given on (`library_loan_ended()`, 20261224220000). | `docs/library.md` |
| library_late_fees | waived_by | account | kept | A record of who waived it, with the reason. |  |
| library_late_fees | paid_to | account | kept | A record of who took the money at the library. |  |
| library_loans | student_id | child | kept | A library book he still has stays open on the Library's list after his last day, with that day beside it; nothing is due later than it (`library_loans_out()`, 20261223210000), and it can still be returned or marked lost. | `docs/library.md` |
| library_loans | staff_id | staff | kept | The same for a library book she still has. | `docs/library.md` |
| library_loans | issued_by | account | kept | A record of who gave the book. |  |
| library_loans | allowed_by | account | kept | A record of who allowed the book in spite of a late fee (20261227070000). |  |
| library_loans | ended_by | account | kept | A record of who took the book back or marked it lost. |  |
| marks | student_id | child | kept | His marks are kept. A test held after his last day with a mark for him refuses the leaving. | `withdraw_student()` |
| medical_visits | student_id | child | kept | His visits to the medical room are kept with his record; none is written after his last day (`staff_may_add_medical_visit()`), and his family reads them for its 90 days. | 20261223200000 |
| medical_visits | written_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261223200000 |
| medical_visits | finished_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261223200000 |
| medical_visits | in_error_by_staff_id | staff | kept | A record of who did it, kept with their name. | 20261223200000 |
| meeting_cant_come | student_id | child | kept | A family's "I can't come", kept. |  |
| meeting_cant_come | staff_id | staff | kept | Her "I can't come", kept. |  |
| meeting_cant_come | answered_by | account | kept | A record of who did it, kept with their name. |  |
| meeting_invites | targets | several | open | A meeting that invites Aarav by name keeps inviting his family after his last day (`audience_children()` drops only an archived child). An invitation to Mrs Sharma by name stops reaching her after her last day, as a staff group does (`meeting_reaches_staff()`). The list before Save shows those still to come that the person reading it organised (`child_leaving_stands()`). | L7 |
| meetings | organiser_staff_id | staff | stops | A meeting or class she organises is not held after her last day; her page tells the admin. | `staff_leaving_stands()` |
| next_year_list_children | student_id | child | stops | His line on next year's list of his Class drops off the list as soon as his leaving is recorded: no Section is held for him, saving the list never waits on him, and the line is kept. | `next_year_list_members()` |
| next_year_list_children | set_by | staff | kept | Who placed a child on next year's list, kept with their name; the list stays for whoever holds Section allotment after her. |  |
| next_year_lists | opened_by | staff | kept | Who first opened next year's list of a Class, kept with their name. |  |
| next_year_lists | saved_by | staff | kept | Who saved next year's list of a Class, kept with their name; a list she saved still moves the children on the new year's first day. |  |
| note_tellings | student_id | child | kept | Who was told about a note on his record, kept. |  |
| note_tellings | writer_user_id | staff | kept | A record of who did it, kept with their name. |  |
| note_tellings | sent_by | account | kept | A record of who did it, kept with their name. |  |
| note_tellings | wrong_by | account | kept | A record of who did it, kept with their name. |  |
| notice_copies | staff_id | staff | moves | Her copy of a notice's template is a working file in her Workspace: it passes with her other files the day after her last day, and the row stays hers. | `documents_pass_on_leavers()` (L7a, #1108) |
| notice_files | student_id | child | kept | A file his family gave in answer to a notice, kept on his record. |  |
| notice_files | staff_id | staff | kept | A file she gave in answer to a notice, kept as the sender's reply. |  |
| notice_files | given_by | account | kept | A record of who did it, kept with their name. |  |
| notice_plan_changes | leaver_id | staff | kept | What the plan for her notice period handed over from the day after her last day, kept as applied; a moved last day moves it, a cleared one gives back what has not begun. | `notice_plan_follows_last_day()` |
| notice_plan_changes | staff_id | staff | kept | What a leaving colleague's plan gave her, kept as applied; the teaching and post it gave her end with the rest on her own last day. | `staff_left_ends_assignments()` |
| notice_plan_changes | applied_by | staff | kept | A record of who did it, kept with their name. |  |
| notice_recipients | student_id | child | open | A notice still waiting for his family's reply stays open, and the sender's count shows them as not done; the list before Save shows it. | L7b, #1192 |
| notice_recipients | staff_id | staff | open | A notice still waiting for her answer stays open, and the sender's count shows her as not done. | L15, #1192 |
| notice_recipients | done_by | account | kept | A record of who did it, kept with their name. |  |
| notice_recipients | replied_by | account | kept | A record of who did it, kept with their name. |  |
| notices | sender_staff_id | staff | moves | Her notices still collecting answers can be reminded, withdrawn and read (with what came with them and the files given in answer), from the day after her last day, by the next holder of what each was sent to (a Section's or a child's Class teacher, a teaching group's teacher, whoever is in charge of a house, a club or a team, a department's head) and by the admin, who find them among the notices they hold, never among the notices they sent. A next holder counts only from their own joining day (#1616); the rest stay as she left them. Worked out when read, so a last day moved later gives them back. | `notice_held_by_me()`, `notices_i_hold()`, `notices_held_for_me()` |
| notices | sender_user_id | staff | kept | Her sign-in on a notice she sent, kept as it was sent; what it still waits on is the row above. |  |
| notices | withdrawn_by_user_id | staff | kept | Who withdrew a notice, with their name that day (`withdrawn_by_name`): the sender, or the colleague holding it after the sender left, whom its page, the notice as it reached staff and families, and the Rahat bar name (#1149). Kept as it was written. |  |
| notices | closed_by_user_id | staff | kept | Who closed an overdue notice to families, with their name that day (`closed_by_name`): the sender, or after the sender's last day the admin, whom its page, the family's page and the Rahat bar name (should-have a46). Kept as it was written. |  |
| notices | student_id | child | open | A notice to his family alone, still waiting for them, stays open; the list before Save shows it. | L7b, #1192 |
| onboarding_cases | added_by | team | kept | A Rahat team member, never a school's staff or family; kept with their name. |  |
| pattern_tellings | student_id | child | kept | Which pattern lines on his page his family was told, in what words, kept. After his last day no new line is put to them (`pattern_tellings_due()`, 20261214070000). | `pattern_tellings_due()` |
| pattern_tellings | class_teacher_user_id | staff | kept | The Class teacher asked on a "Tell the parents?" card, kept as a record; once she is no longer the child's Class teacher, her Send is refused, and the next night's tidy withdraws her waiting card and puts the line to the Class teacher there is now (`pattern_tellings_tidy()`). | `send_pattern_telling()`, `pattern_tellings_tidy()` |
| pattern_tellings | sent_by | staff | kept | A record of who did it, kept with their name. |  |
| pattern_tellings | wrong_by | account | kept | A record of who did it. |  |
| pay_batches | recorded_by | staff | kept | A record of who did it, kept with their name. |  |
| payslips | staff_id | staff | kept | Her payslips are kept, and her last month's is still made. She reads her own in her last days (`my_leaving_days()`, 20261202230000). | `docs/pay.md` |
| person_state | user_id | account | kept | When she was last seen in Rahat at the school. |  |
| personal_memory | owner_user_id | account | erased | A member of staff's diary is erased seven days after her last day. A family's diary is hidden from the day after their last child's last day there (`memory_side_open()`, 20261202200000) and erased seven days after their 90 days (`family_leaver_due()`, `memory_remove_family_leaver()`), with its Supermemory copy. | 20261202210000 |
| personal_memory | student_id | child | kept | A note about him in someone's diary stays theirs. |  |
| personal_memory | staff_id | staff | kept | A note about her in a colleague's diary stays the colleague's. |  |
| progress_cards | student_id | child | kept | His progress cards are kept; permanent once shared. |  |
| progress_cards | writer_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| progress_cards | writer_user_id | staff | kept | A record of who did it, kept with their name. |  |
| progress_cards | shared_by | staff | kept | A record of who did it, kept with their name. |  |
| rahat_away_switches | user_id | staff | stops | Nothing runs for her after her last day: her scheduled tasks stop. | `rahat_records_upkeep()` |
| rahat_cards | user_id | account | erased | A member of staff's waiting cards are cancelled the day after her last day and erased seven days later; a family's are cancelled the day after their last child's last day there and erased seven days after their 90 days (`rahat_records_upkeep()`). | 20261202210000 |
| rahat_chats | user_id | account | erased | A member of staff's chats are erased seven days after her last day; a family's are hidden from the day after their last child's last day there (`memory_side_open()`) and erased, with their steps, seven days after their 90 days (`rahat_records_upkeep()`). | 20261202210000 |
| rahat_promise_reads | owner_user_id | staff | kept | Which of her notes Rahat read a promise from; no words. |  |
| rahat_remembered_sign_ins | user_id | account | kept | Devices she asked Rahat to remember; nothing runs for her after her last day. |  |
| rahat_reminders | user_id | staff | kept | Her reminders show only to her, so they stop showing; they are not erased. |  |
| rahat_reminders | student_id | child | open | A teacher's reminder about him stays open after he leaves; it is hers alone, so the list before Save leaves it out. | #1192 |
| rahat_runs | user_id | account | kept | Numbers only (model, tokens, cost), kept when the chat goes. |  |
| rahat_scheduled_tasks | user_id | account | erased | A member of staff's scheduled tasks stop the day after her last day and are erased seven days later; a family's stop the day after their last child's last day there and are erased seven days after their 90 days (`rahat_records_upkeep()`). | 20261202210000 |
| rahat_skill_offers | user_id | staff | kept | Routines Rahat might offer her as a skill, kept. When the admin account is handed on, its offers are erased at once (`hand_on_admin_account()`, 20261223150000). |  |
| rahat_skill_versions | written_by | account | kept | A record of who did it, kept with their name. |  |
| rahat_skills | owner_user_id | account | erased | A member of staff's own skills are erased seven days after her last day; a family's are hidden from the day after their last child's last day there (`memory_side_open()`) and erased seven days after their 90 days (`rahat_records_upkeep()`). School skills stay the school's. | 20261202210000 |
| rahat_skills | proposed_by | staff | kept | A school skill she proposed stays the school's. |  |
| rahat_skills | decided_by | staff | kept | A record of who did it, kept with their name. |  |
| rahat_team_members | user_id | team | kept | A Rahat team account, never a school's staff or family. |  |
| rahat_update_thanks | linked_by | team | kept | The Rahat team member who linked feedback to an update, so its senders are thanked, never a school's staff or family; kept with the link. |  |
| rahat_updates | released_by | team | kept | The Rahat team member who released an update to the school, never a school's staff or family; kept with the update. |  |
| recheck_cards | answered_by | staff | kept | A record of who did it, kept with their name. |  |
| record_notes | student_id | child | kept | Notes on his record are kept. |  |
| record_notes | writer_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| record_notes | writer_user_id | staff | kept | A record of who did it, kept with their name. |  |
| remarks | student_id | child | kept | Remarks about him are kept; permanent once shared. |  |
| remarks | writer_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| remarks | writer_user_id | staff | kept | A record of who did it, kept with their name. |  |
| remarks | shared_by | staff | kept | A record of who did it, kept with their name. |  |
| register_named_teachers | staff_id | staff | kept | The naming is kept as the record of it. A day she was named for after her last day opens nothing to her, as she no longer works at the school (`my_staffing()`), so the Class teacher or the admin names someone else; nobody can name her for a day after her last day. | `name_register_teacher()` |
| register_named_teachers | named_by | staff | kept | A record of who did it, kept with their name. |  |
| report_card_entries | student_id | child | kept | His report cards' entries are kept. |  |
| report_card_entries | written_by | staff | kept | A record of who did it, kept with their name. |  |
| report_card_releases | released_by | staff | kept | A record of who did it, kept with their name. |  |
| report_card_requests | student_id | child | kept | His report card on its way to the principal stays waiting until it is issued or sent back. |  |
| report_card_requests | sent_by | staff | kept | A record of who did it, kept with their name. |  |
| report_card_requests | replied_by | staff | kept | A record of who did it, kept with their name. |  |
| request_escalations | staff_id | staff | kept | Each time late work reached her, kept; late work never climbs to someone who has left. | `late_work_above()` |
| request_messages | author_user_id | account | kept | A record of who did it, kept with their name. |  |
| request_messages | author_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| request_recipients | staff_id | staff | moves | A request to her moves to the new Class teacher or teacher, or else to the office, and the asker is told. | `requests_upkeep()` |
| request_recipients | student_id | child | closes | A request to his family stays open after he leaves, and the list before Save shows it; his family reads it for 90 days after his last day (`requests_i_see()`), and then no longer. | 20261202200000 |
| request_recipients | claimed_by | staff | moves | A department's request she took is waiting for everyone in the department again. | `requests_upkeep()` |
| request_recipients | accepted_by | account | kept | A record of who did it, kept with their name. |  |
| request_standing_answers | author_staff_id | staff | open | Whether a typed answer she kept for parents is still given after her last day is not settled yet. | #1192 |
| requests | asker_staff_id | staff | open | A request she sent stays open, and its answer reaches nobody, except her own questions to the office, which she reads and answers in her last days (`leaver_office_requests()`, 20261202230000). When the admin account is handed on, its open one-to-one conversations with colleagues and its own salary questions are closed with a Rahat line instead, and the next holder sees none from before ("When the admin account is handed on"). | #1192 |
| requests | asker_student_id | child | closes | A message from his family stays open after he leaves, and the list before Save shows it. For 90 days after his last day his family reads it and writes to the office and the principal only (`requests_i_see()`, `request_people()`); then their way in closes. | 20261202200000 |
| requests | sent_by | account | kept | A record of who did it, kept with their name. |  |
| requests | about_student_id | child | open | A request about him stays open after he leaves; the list before Save shows it. | L7b, #1192 |
| requests | closed_by | account | kept | A record of who did it, kept with their name. |  |
| responsibility_assignments | staff_id | staff | ends | Class teacher and her other responsibilities, a house, club or team she is in charge of included, end on her last day; the list before Save names her Class teacher posts and her houses, clubs and teams, and the admin's Waiting for you says when nobody takes one over. | `staff_left_ends_assignments()` |
| school_modules | switched_on_by | team | kept | A Rahat team member who switched a module on for the school, never a school's staff or family; kept with their name. |  |
| school_modules | switched_off_by | team | kept | A Rahat team member who switched a module off for the school, never a school's staff or family; kept with their name. |  |
| school_rulebook | changed_by | staff | kept | The admin's correction of a line: a record of who did it, kept with their name. |  |
| school_rulebook | removed_by | staff | kept | The admin's taking a line out: a record of who did it, kept with their name. |  |
| school_settings | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| school_welcome_guides | updated_by | staff | kept | A record of who did it, kept with their name. |  |
| section_move_plans | planned_by | staff | kept | Who planned a move to another Section, kept with their name; a move she planned is still made on its day, by Rahat. |  |
| section_move_plans | student_id | child | stops | A move to another Section still waiting when his leaving is recorded is called off at once, with the reason that he left; every plan, made or called off, is kept. | `student_admissions_leaving_calls_off_moves()` |
| signature_images | user_id | account | kept | Her signature's photo, never changed or deleted; it stays on what she signed. When the admin account it belongs to is handed on, the next holder does not see it (`my_signature_image()`, 20261223150000). |  |
| signed_copies | student_id | child | kept | Signed copies about him are kept. |  |
| signing_codes | user_id | account | kept | A signing code lasts ten minutes; nobody can choose her as a signer after her last day. | `signing_staff_today()` |
| speech_uses | user_id | account | kept | Numbers only (seconds and cost). |  |
| staff | user_id | staff | closes | From the day after her last day she reads nothing of the school but her own things on "Your time at the school" for the school's days after it ("A member of staff's last days"), and then sees only a page saying her time there has ended. An admin account is given a last day only while another admin account of the school is in use with none: it is handed on ("When the admin account is handed on"). | migration `20261026120000` |
| staff | bus_user_id | staff | closes | A driver's or marshal's sign-in. From the day after their last day it opens no bus, no stop and no child, as from the day after their last turn on a bus; it finds only the school's name and that last day (`my_bus_schools()`). | `my_buses_today()`, 20261223130000 |
| staff_abilities | staff_id | staff | kept | Abilities the admin gave her stay with their dates; they open nothing, since she reads nothing of the school after her last day but her own things in her last days. |  |
| staff_abilities | created_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_absences | staff_id | staff | kept | Her absences are kept. |  |
| staff_absences | reported_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_absences | withdrawn_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_absences | shortened_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_kind_proposals | proposed_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_kind_proposals | decided_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_kinds | created_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_kinds | approved_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_leaves | staff_id | staff | kept | Her leave is kept. Leave waiting for her decision goes to whoever approves it after her. | `leave_approvers()` |
| staff_leaves | applied_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_leaves | decided_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_leaves | ended_by | staff | kept | A record of who did it, kept with their name. |  |
| staff_leaving_ends | staff_id | staff | kept | What her last day ended, so moving the day later or clearing it gives it back. | `staff_left_back()` |
| staff_leaving_notices | staff_id | staff | kept | Her notice is kept, with the day she named and the last day the admin saved. | `staff_leaving_notice_settles()` |
| staff_leaving_notices | settled_by_staff_id | staff | kept | A record of who did it. |  |
| staff_pattern_checks | staff_id | staff | stops | The nightly checks stop looking at her after her last day (`staff_patterns_to_check()`, 20261214040000). | `staff_patterns_to_check()` |
| staff_patterns | staff_id | staff | kept | The Part B lines stay as they were on her last day, since the nightly checks stop; after it her page shows none of them (`lib/staff-page/read.ts`), and she can no longer delete one, as she reads nothing of the school. When the school's admin account is handed on, its lines are erased at once (`hand_on_admin_account()`, 20261223150000). |  |
| student_admissions | student_id | child | ends | His admission ends on his last day, with the reason. | `withdraw_student()` |
| student_admissions | entered_in_error_by | staff | kept | A record of who did it, kept with their name. |  |
| student_claims | student_id | child | kept | Where each fact about him came from; kept. |  |
| student_claims | verified_by | staff | kept | A record of who did it, kept with their name. |  |
| student_claims | verified_by_guardian | family | kept | A record of who did it, kept with their name. |  |
| student_emergency_contacts | student_id | child | kept | His emergency contacts are kept with his record; his family changes them only while he is at the school (`family_set_emergency_contact()`), and the "In an emergency" box ends on his last day. | 20261222110000 |
| student_group_members | student_id | child | ends | His place in his house, clubs and teams, and any captain's post in them, ends on his last day; the list before Save names each. | `student_admissions_left_ends_student_groups()` |
| student_guardians | student_id | child | closes | His family reads his pages and documents for 90 days after his last day, then no longer (`family_window_open()`, in `is_guardian_of()` and every parent read); the link and every record stay the school's. | 20261202200000 |
| student_guardians | guardian_id | family | closes | The family's link to a child who left closes 90 days after his last day, and their Rahat bar the day after it; a family with another child still at the school keeps everything for that child, the Rahat bar included. | 20261202200000 |
| student_guardians | confirmed_by | account | kept | A record of who did it, kept with their name. |  |
| student_guardians | denied_by | account | kept | A record of who did it, kept with their name. |  |
| student_health | student_id | child | kept | His health notes are kept. |  |
| student_health_notes | student_id | child | kept | The dated notes on his health are kept with his record and can never be changed or deleted; no new one is added after his last day (`add_health_note()`). | 20261222130000 |
| student_health_notes | written_by | account | kept | A record of who wrote it, kept with their name. | 20261222130000 |
| student_last_days | student_id | child | kept | Each last day the office wrote down for him, with why it was corrected. | `correct_last_day()` |
| student_last_days | recorded_by | staff | kept | A record of who did it, kept with their name. |  |
| student_leaves | student_id | child | open | Leave told ahead for days after his last day stays. | #1192 |
| student_leaves | told_by_user_id | account | kept | A record of who did it, kept with their name. |  |
| student_leaves | told_by_guardian_id | family | kept | A record of who did it, kept with their name. |  |
| student_leaves | told_by_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| student_leaves | taken_back_by_user_id | account | kept | A record of who did it, kept with their name. |  |
| student_leaves | reason_given_by_user_id | account | kept | A record of who did it, kept with their name. |  |
| students | verified_by | staff | kept | A record of who did it, kept with their name. |  |
| subject_enrollments | student_id | child | ends | Groups he was ticked into and his whole-Section subject groups end on his last day. | `left_child_leaves_groups()` |
| substitutions | staff_id | staff | stops | A substitution she was to take after her last day needs a substitute again; her page names who arranges one. | `staff_leaving_stands()` |
| substitutions | confirmed_by | staff | kept | A record of who did it, kept with their name. |  |
| substitutions | cancelled_by | staff | kept | A record of who did it, kept with their name. |  |
| teaching_assignments | staff_id | staff | ends | Her teaching of each subject and Section ends on her last day; Waiting for you says when nobody takes one over. | `staff_left_ends_assignments()` |
| transfer_package_sends | student_id | child | kept | Each time his school transfer package went to the new school is kept: the address, the documents and when. | `record_transfer_package_send()` |
| transfer_package_sends | sent_by_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| transfer_udise_releases | student_id | child | kept | That the office marked him "Left School with TC" in UDISE+ is kept, once for each admission. | `mark_udise_released()` |
| transfer_udise_releases | marked_by_staff_id | staff | kept | A record of who did it, kept with their name. |  |
| verification_tasks | student_id | child | kept | A doubt about his record stays with the office, as his record stays. |  |
| verification_tasks | created_by | staff | kept | A record of who did it, kept with their name. |  |
| verification_tasks | resolved_by | staff | kept | A record of who did it, kept with their name. |  |
| workspace_documents | owner_id | staff | moves | Her working documents pass, the day after her last day, on Rahat's clock (`documents_pass_on_leavers()`, run hourly from `app/api/clock/route.ts`), to the colleague the admin chose, else the next holder of her Class teacher post (Apply's colleague first while they still hold the post Apply gave them, then whoever holds it that day, such as one set in Roles, #1153, or handed on during her notice period, #1167), else the admin; `leaver_files` keeps what passed, so a last day moved later gives back what is still with its receiver, and she views what she owned on her last day for her last days (`document_access()`, 20261202230000). Her diary and her chats with Rahat never pass, nor does a relieving letter she was writing about a colleague as the admin (20261203090000). Decided by Harsh on 5 Dec 2026 (audit F-068): her working files go to whoever takes over her work; when her responsibilities are shared among several colleagues, each receives the files for the part they take, and once a final replacement joins, the whole of her working files passes to them. Built (20261213110000): a file Rahat sorted to one of her parts goes to that part's holder instead, a passage it kept for another part becomes a document of that part's holder, and both move on each hour to the part's present holder while still with whom Rahat gave them (`documents_follow_parts()`; "The staff handover package" above). | `documents_pass_on_leavers()`, `leaver_files_receiver()`, `documents_follow_parts()` |
| workspace_documents | locked_by | staff | stops | Her edit lock runs out by itself. |  |
| workspace_documents | deleted_by | staff | kept | A record of who did it, kept with their name. |  |
| workspace_documents | staff_id | staff | kept | The relieving letter the admin is writing about her stays in the admin's Workspace (`create_staff_letter()`, 20261203090000). |  |
| workspace_documents | student_id | child | kept | A working document about him stays where it is. |  |

The open rows today, by the step that settles them: the lessons (L6b,
#1106); and the rest,
listed before a last day is saved (L7), with those the day-after card (L14)
does not count named under #1192.
