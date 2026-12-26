---
purpose: The re-check as built so far. When something Rahat arranged for a day stands on a fact that later changes, the owner gets one card with the step proposed and Keep beside it; the cases so far are a cover, a meeting or class, a test, and an exam week's "Marks due by" on a day the calendar closes, a note to a notice's sender when its deadline closes, for a person's last day, what stands on them after it, told to the admin, and what the day ended, given back when it moves later or is cleared, and a note to a meeting's organiser when a teaching group it invites closes. The registry, the record of cards, when they are raised, withdrawn and offered back, who answers, and what is still to build
read_when: Changing recheck_cards, recheck_covers(), answer_recheck(), recheck_all(), class_open_on(), calendar_closes_lesson(), lib/recheck, the cards in "Waiting for you" (app/[school]/cover/recheck-*.ts, app/[school]/recheck-reads.ts, components/app/RecheckButtons.tsx, components/app/DatedRecheckButtons.tsx, app/actions/recheck-dated.ts), the calendar's triggers, staff_leaving_stands(), staff_leaving_ends or the last-day triggers (staff_left_ends_assignments(), staff_left_ends_departments(), staff_left_back()), the person's page in School set-up, or lib/recheck/reach-notes.ts; or building a flow that arranges something for a day, a Section or a person
kind: living
verified: 2026-12-27 at 83409489
---

# The re-check

On Monday the Substitution in Charge confirms Ms Rao to cover Mr Mehta's
Period 4 Maths in 4-A on Friday. On Wednesday the admin closes Friday for
Classes 1 to 5. The moment the admin saves, the in-charge gets one card in
"Waiting for you" (in the bell too, like any item due that day, from two
school days before Friday):

> **From Rahat** Call off Ms Rao's substitution for Period 4, Maths, 4-A on Friday 27 November?
> The calendar now closes that day for 4-A. The substitution stands until you call it off.
> [Keep the substitution] [Call off]

Call off calls the cover off with its own reason and tells Ms Rao and Mr
Mehta. Keep leaves it as it is. Nothing changes until one is pressed: Rahat
never calls off, moves or sends anything on its own because of a change.

If the admin then takes the holiday back, an unanswered card is withdrawn, a
kept one lapses (a later closure asks again), and a cover called off through
a card is offered back:

> **From Rahat** Put Ms Rao's substitution for Period 4, Maths, 4-A back on Friday 27 November?
> That day is a school day again for 4-A, and Mr Mehta is still away.
> [Leave it off] [Put back]

For a substitute standing in for a teacher who has left the school by that
day (L6b, no absence behind it), the second line ends "and Mrs Gupta has
left the school." instead (`putBackDetail()` in `app/[school]/cover/copy.ts`).

That card was the first case, built in the first of the layer's five pull
requests, C1 to C5. C2 added the same card for a meeting or class, a test and
an exam week's "Marks due by" ([Everything else
dated](#everything-else-dated)), C3 a person's last day ([A person's last
day](#a-persons-last-day)), C4 who is in a group ([A Section or a child
changes](#a-section-or-a-child-changes)), and C5 the table that holds every
case to a test ([The table of cases](#the-table-of-cases)). Why the layer
exists, in the owner's words, is [near the end](#why-it-exists).

## The registry

`lib/recheck/registry.ts` lists, for each thing Rahat arranges, what it stands
on, and one of three answers when that changes:

- **Ask**: the owner gets one card naming the change and the step proposed,
  with Keep beside it.
- **Note**: nothing needs doing, but the owner is told.
- **Recount**: Rahat only counts or shows it, and already reads the change
  each time, so no card is raised.

Each entry names its finder, where "what of mine stands on this change?" is
answered from the flow's own records, so nothing keeps a second copy. Today:

| Arrangement | Change | Answer | Finder |
| --- | --- | --- | --- |
| A cover | A calendar day | Ask whoever arranges it: Call off, and Put back once the change is taken back | `recheck_covers()` |
| A meeting or class | A calendar day | Ask its organiser: Cancel day | `meetingCards()` (`lib/recheck/dated-cards.ts`) |
| A test | A calendar day | Ask the teachers who keep its marks: Move it | `testCards()` (`lib/recheck/dated-cards.ts`) |
| An exam week's "Marks due by" | A calendar day | Ask the examination in-charge, the principal and the admin: Move it | `examCards()` (`lib/recheck/dated-cards.ts`) |
| A notice's deadline | A calendar day | Note to its sender, in "For your information" | `noticeNotes()` (`lib/recheck/dated-cards.ts`) |
| Covers counted this month | A calendar day | Recount | `coversTaught()` (`lib/timetable/cover-count.ts`) |
| The bell's two school days | A calendar day | Recount | `inSchoolDays()` (`lib/waiting/items.ts`) |
| A member of staff's leave days | A calendar day | Recount: a leave of a type counted on school days counts only the days the school is open, read at each count (a type counted on every day does not follow the calendar) | `leave_counted_days()` with `school_open_on()` (migration `20261117060000`; [Leave](leave.md)) |
| A child's leave in the register | A calendar day | Recount: Approved leave is offered only on a school day for the Class, read each time the register opens | The register (`app/[school]/sections/[sectionId]/attendance/page.tsx`; [Children's leave](children-leave.md)) |
| A substitution they are to take | A person's last day | Note to the admin on the person's page, with who arranges another | `staff_leaving_stands()` (migration `20261123120000`) |
| A meeting or class they organise | A person's last day | Note to the admin: not held after it | `staff_leaving_stands()` |
| A leave application waiting on them | A person's last day | Note to the admin, with who decides it after them | `staff_leaving_stands()` with `leave_approvers()` |
| A request to them, or one they handle | A person's last day | Note to the admin, with where it goes | `staff_leaving_stands()` |
| A department job or headship they hold | A person's last day | Note to the admin, with who holds it after them | `staff_leaving_stands()` |
| Classes, a Class teacher post, a house, club or team in their charge, signatures, open notices and working files | A person's last day | Note to the admin, with who takes each on, and before Save for the day being typed (L7b) | `staff_leaving_stands(school, staff, day)` (migrations `20261201150000`, `20261201160000`, `20261202160000`, `20261223190000`) |
| A bus they drive, or are the marshal of | A person's last day | Note to the admin: from which day the bus has nobody, and who has it after, before Save too | `bus_jobs_left_by()` (migration `20261223120000`) |
| What their last day ended | Their last day moved later or cleared | Given back up to the new day; the save tells the admin what came back | `staff_left_back()` with `staff_leaving_ends` |
| A meeting or class that invites a teaching group | The group closes | Note to its organiser, in "For your information" | `meetingReachNotes()` (`lib/recheck/reach-notes.ts`) |
| Whom a meeting invites | A child moves Section | Recount: invitations name a group and are read each day | `audience_children()` (migration `20261029180000`) |

Each "ask" row says where its cards live: in `recheck_cards`, worked out by
the database (a cover), or worked out from the flow's own records each time
they are read (everything else dated, below). `lib/recheck/registry.test.ts`
holds a row of the first kind to the cards the database accepts and to the
Substitution page's words for its buttons, and a row of the second to a
finder `lib/recheck/dated-cards.ts` exports and the words of
`lib/recheck/copy.ts`, so a flow added later adds its row, its steps and its
words together.

## The table of cases

`lib/recheck/cases.ts` writes the cases down as a table: for each row of the
registry, a change, what had been arranged, what Rahat does, and the test that
holds it to that. "The admin makes a day inside the leave a holiday, and later
takes it back; an approved leave of a kind counted on school days; the day
stops counting against her leave and counts again once the holiday is taken
back" is one row, and its test is in the tenant suite.

Every test the table names runs in CI with no model: beside its source under
`npm test` (`Quality gates`), or in the files `npm run test:rls` lists when it
needs a database (`RLS integration`). `lib/recheck/cases.test.ts` fails when a
row of the registry has no case, when a case names a flow the registry does
not hold, when the test a case names is renamed, removed or commented out,
when a file the table names holds a test switched off (`it.skip`, `it.todo`,
`it.only`), or when it sits in a file CI does not run. So a flow built later
adds its row to the registry, its cases to the table and their tests in the
same pull request, and a case cannot outlive the test that proves it.

## The record of cards

`recheck_cards` (migration `20261121150000_recheck_covers_on_closed_days.sql`,
reverse in `supabase/reverse/`): what changed (`change_kind`, `day` for now),
what stood on it (`flow`, `cover`, with its `substitution_id`), the day, the
step proposed (`call_off` or `put_back`), and what became of it:

- `open`: waiting for an answer. One open card per cover and step
  (`recheck_cards_open_uq`), so a card is raised once.
- `done` or `kept`: answered, with who answered and when.
- `withdrawn`: closed by Rahat because what raised it is gone.
- `lapsed`: a kept card whose day opened again; it keeps who kept it.

Row-level security lets a card be read only by whoever arranges cover for its
lesson's Section (`arranges_for_cover()`, which asks the same rule as
`cancel_cover()`), so the admin, who arranges every Section (13 December
2026), reads them all; "Waiting for you" shows a card only to those it
reminds of the lesson's Section (`sections_i_am_reminded_of()`; the admin
only where nobody else arranges), so nobody is asked twice. Nobody signed in
writes a card: only `recheck_covers()` and `answer_recheck()` do.

## When a card is raised, withdrawn or offered back

`recheck_covers(school)` works the cards out from the covers and the calendar
as they stand, so running it twice changes nothing:

- **Raise Call off** for a cover not called off, whose period has not ended,
  on a day the calendar now closes for its lesson, unless a card is open or
  the in-charge chose to keep it.
- **Withdraw Call off** when the cover ended another way, its period passed
  unanswered, or the day is open again.
- **Lapse Keep** when the day is open again. A kept card for a day gone by
  is left as it is, so the cards asked about do not grow with time.
- **Offer Put back** for a cover called off as `school_closed` whose day is
  open again, its lesson still taught that day, its period still to come,
  its teacher still away, and no cover arranged for that lesson and day
  since, once. The lesson is taught that day as `confirm_cover()` asks it
  (its weekday, within its dates, its group not closed by then), and its
  teacher is still away as `confirm_cover()` asks it (the absence the cover
  was arranged for stands, and belongs to the teacher the lesson names now,
  since the admin can give a lesson not yet taught to another teacher in
  place). A leaver's substitution, which has no absence behind it, is
  offered back while the lesson's teacher has still left the school by that
  day, again as `confirm_cover()` asks it (migration 20261201130000), and its
  Call off card is answered like any other. So a lesson the admin ended or gave to someone else meanwhile is
  never offered back for a Put back that would be refused. A cover arranged since,
  standing or called off, speaks for the lesson instead: a cover the
  in-charge replaced is never offered back, and one lesson never gets two
  cards. One cover stands per lesson and day, so one arranged since was
  confirmed at or after this one was called off, as the cover news reads it.
- **Withdraw Put back** when the day closed again, the lesson is no longer
  taught that day, its period began, its teacher is back or no longer
  teaches the lesson, or someone covers the lesson or had a cover arranged
  for it since.

The calendar decides a lesson closed through `calendar_closes_lesson(lesson,
day)`: its group draws from Sections and none of their Classes is open
(`class_open_on()`, which reads a day for one Class as `schoolDay()` in
`lib/calendar/days.ts` does; the tenant-isolation suite compares the two for
the school and for every Class). A group with no Sections is never closed by
the calendar, as `lessonsOn()` reads it.

**When it runs.** Deferred constraint triggers on `calendar_days`,
`calendar_day_classes` and `calendar_weeks` call it when the transaction
that changed the calendar commits, however it was changed (School set-up, the
calendar planner, the Rahat bar). Deferred, so a day replaced by another (the
old one removed, the new one and its Classes added) is read once it is whole,
and a renamed holiday neither lapses a Keep nor asks again. Once per school,
not once per row: a constraint trigger fires for every row, so each row
changed only marks its school as waiting (a transaction-local setting, set by
the plain "mark" triggers beside them), and the first deferred firing for the
school does the work and clears the mark. A year's holidays saved for a dozen
Classes therefore work the covers out once, and a change made after the
triggers fired (`set constraints all immediate`) marks the school again. Each hour Rahat's
clock calls `recheck_all()` as the safety net (`lib/recheck/clock.ts`;
`docs/operations.md`, "Rahat's clock"): a change on the Substitution page or an
absence taken back does not run the triggers, so the hour withdraws what it
made moot.

## Answering

`answer_recheck(card, choice)` (`app/actions/recheck.ts`, under the person's
own sign-in) checks again that they arrange cover for the lesson, that the
card is open and that the answer is the card's own step or `keep`, then:

- **Call off**: the cover is called off with the reason `school_closed`
  (refused once the period is over, `cover_past`, and as `recheck_closed`
  when the cover was called off another way meanwhile, which keeps its own
  reason).
- **Put back**: the same lesson, day, kind and person are confirmed again
  through `confirm_cover()`, which checks everything a new cover is checked
  for (the teacher still away, the person present and free). It is refused
  (`recheck_closed`) when the day closed again, the lesson is no longer
  taught that day, its teacher is back or no longer teaches it, the period
  has begun, or someone covers the lesson now or had a cover arranged for it
  since, so a
  cover arranged meanwhile on the Substitution page is never replaced, and one
  arranged and dropped there is not undone.
- **Keep**: the card is kept; the cover stays as it is, or stays called off.

Each answer is one `events` row (`recheck.call_off`, `recheck.put_back`,
`recheck.keep`). Refusals are put into words by `recheckRefusalWords()` in
`app/[school]/cover/refusals.ts`.

## On screen

`readRecheckCards()` (`app/[school]/cover/recheck-read.ts`) reads the open
cards the person may see, leaves out those the hour would withdraw, and puts
each cover into words; `recheckWaitingItems()`
(`app/[school]/cover/recheck-items.ts`) makes them items in "Waiting for you"
on the home page and the admin's page and in the bell, due on the cover's day
and tagged "From Rahat". The Put back line names the lesson's Section only
when it has one: a lesson drawn from several is open again once any of them
is. Their buttons (`components/app/RecheckButtons.tsx`)
answer in place (`WaitingItem.recheck`); "Waiting for you" opens the Cover
page on the day otherwise.

A cover called off as `school_closed` tells whoever was to cover and the
teacher who is away, "The school is closed that day now." (cover news,
`app/[school]/cover/news.ts`), although the day is closed. Once the closure
is taken back and the cover left off, they read instead "It was called off
when the school closed that day. That day is a school day again." A cover kept stays
as [the timetable](timetable.md) describes: on the record, not counted on a
day its lesson is not taught, and standing again if the holiday is taken back.

## Everything else dated

C2, the layer's second pull request. On Monday Mrs Sharma sets up her weekly Olympiad
Maths class for Saturdays. On Friday the admin adds a winter break over two
of them. Her "Waiting for you" (and the bell, from two school days before
the first) then holds:

> **From Rahat** Cancel Olympiad Maths class on Saturday 28 November and Saturday 5 December?
> The calendar now closes the school those days (Winter break). It is held until you cancel it, and everyone invited is told if you do.
> [Keep it] [Cancel days]

And a teacher whose Unit test 2 for 4-A falls on Friday 27 November, which
the admin then closes for Class 4:

> **From Rahat** Move Unit test 2, Maths, 4-A, to Monday 30 November?
> The calendar now closes Friday 27 November for this group (Diwali break). The test stays on that day until you move it.
> [Keep date] [Move it]

And when the Half-yearly exams' marks are due on that Friday, the
examination in-charge, the principal and the admin each see:

> **From Rahat** Make the marks of Half-yearly exams due by Monday 30 November?
> The calendar now closes Friday 27 November, the day they are due (Diwali break). Tests of that week with no date of their own stay due that day until it is changed.
> [Keep date] [Move it]

**Worked out as it is read, so nothing new is stored.** These cards are not
rows of `recheck_cards`, whose rule takes covers only. Each is worked out
from the flow's own records and the calendar whenever "Waiting for you" is
drawn (`lib/recheck/dated-cards.ts`, read in `app/[school]/recheck-reads.ts`),
so it stands while what raised it holds and leaves by itself when the day
opens again, the meeting, test or date moves, or the day passes. Keep is a
row of `cleared_items` (migration `20261027120000`, each person's own) under
the card's key, `recheck:<flow>:<id>:<rule>:<moment>`, and for a test or an
exam week `:<the date it stands on>` after it (`datedKey()`): the rule that
closed the day and the moment it did, in milliseconds. So a Keep holds only
what the card showed.

**When a closure counts** (`closedAfter()`, `lib/recheck/dated.ts`). Only a
change made after the arrangement asks anything: a day the calendar already
closed when the meeting was set up or last changed was chosen knowingly (the
meeting form names every closed day of the meeting beside the dates, so any
save of it counts, its words included), and a test added on such a day
likewise. A calendar row is never changed, only added or marked removed
(`calendar_row_guard()`), so the calendar as it stood at any moment is read
back from its history, removed rows included
(`lib/recheck/history-read.ts`, a page of 1,000 rows at a time); the
school's staff read the whole calendar. A card stands when the date was open
then, for at least one of the Classes, and is closed now for all of them,
whatever closed it: a holiday or break, a week that has the Saturday off, a
Class's own week removed so the school's closes the Saturday, or a working
day taken away. The closure dates from the moment the date last went from
open to closed, and the rule in the key is the one that closed it at that
moment; days of a meeting closed at different moments, even by the same
break (a working Saturday inside it taken away later), are separate cards. A day the admin writes again (renamed, its Classes or dates changed)
is removed and replaced in one step, so the date never opens in between:
renaming "Diwali break" neither asks again nor forgets a Keep. A Sunday, and
a day of no session, are closed by no change. A later closure (another
holiday after the day opened again, one removed and added again, a day the
same break closes later) is a new card even after a Keep, and so is a test
moved to another closed day.

**A meeting or class** (`meetingCards()`): one the person set up, on days
still to begin, not cancelled and before the organiser's last day, that the
calendar closed for the whole school, the closed day a meeting's card on My
calendar names ([My calendar](my-calendar.md)). One card for each closure,
with every day of the meeting it closes. Cancel day calls each of those
days off through `cancel_meeting_day()`, as Cancel day on the meeting's own card does, so
everyone invited is told. A day cancelled stays cancelled
(`meeting_days_off` keeps a mark), so a closure taken back withdraws a card
nobody answered and offers nothing back.

**A test** (`testCards()`): one of a group the person keeps the marks of
(`groups_i_mark()`), not yet held or published, on a day the calendar closed
for every Class of the group's Sections. A test dates from when it was
added: its row keeps no time for when its date was last set, and the time of
its last save moves with any change, which would take away a card still
standing. So a test moved onto a day closed since it was added is asked
about too; the test's form names no closed day. Move it puts it on the
group's next school day, when one comes within 30 days and before its
session ends, keeping its "Marks due by" unless that would fall before the
new day (then it is cleared, which reads as a
week after the test, as the form reads an empty one). With no school day
that close, the card's button is Change date, which opens the test.
Every teacher of the group sees the card; one moving the test takes it away
for all, and a Keep is each teacher's own.

**An exam week's "Marks due by"** (`examCards()`): a date still to come,
on a day the calendar closed for every Class of the exam week (for a
whole-school week, the school's own calendar) after the date was set. The
calendar's history keeps exam weeks too, so the moment is read from it: the
week as it was last saved with another date, or none. A week written again
with the same date (renamed, its days or its Classes changed) keeps that
moment, and the card and its Keep name the week as first saved, so neither
is lost. A test with a date of its own keeps it; the rest of the week's tests
take the week's date ([School architecture](school-architecture.md), "Marks
due by"). Move it writes the week again with the next school day of its
Classes, when one comes within 30 days and within the 90 days after the
week its marks may be due in. The examination in-charge (today, by their own
responsibility rows), the principal and the admin each see the card, as
`set_exam_marks_due()` lets each set the date; one moving it takes it away
for all, and a Keep is each person's own. With no school day that close the
date can be changed only on the school calendar, which the admin keeps, so
that card goes to the admin alone, whose Change date opens School
set-up's calendar.

**A notice's deadline** (`noticeNotes()`): a notice the person sent, by
their account or their staff record, not withdrawn, whose deadline is still
to come and falls on a day the calendar closed, for every Class it reached,
after it was sent. A notice is never changed, so nothing is asked: its
sender gets a note in "For your information", tagged "From Rahat":

> **From Rahat** The calendar now closes Friday 27 November, the deadline of Science fair consent
> Diwali break · Parents of 4-A still see that deadline. To give another, open the notice and use Withdraw & edit while you can still write to them.
> [Open notice]

The Classes it reached are those whose families it names, its Section's
Class, its group's, or its child's Section's today (`readSentDeadlines()`,
`app/[school]/recheck-reads.ts`). A notice to every family or to staff (the
teachers of a Class too, who still work on a day closed for its children),
one whose group closed or whose child is no longer placed, and one whose
deadline falls in the next session, when its children are in other Classes,
ask the school's own calendar. The note's key names the closure
(`recheck:notice:<id>:<rule>:<moment>`), so clearing it holds for that
closure only, and like every item it stays 30 days from the closure while
the deadline is still to come.

**A reminder is not registered.** A reminder is the person's own and goes
off at its own time, whether the school is open or not
(`lib/reminders/view.ts`), so a day the calendar closes gets its owner no
note: the owner's choice on 23 November 2026, in place of the note to a
reminder's owner the layer's plan listed on 20 November.

**Answering** (`answerDatedRecheck()`, `app/actions/recheck-dated.ts`, under
the person's own sign-in). The card is worked out again before anything
changes, so a closure taken back, a meeting changed or a test moved since
the page was drawn is refused as "This has changed since the page was
drawn", and nothing happens. The step then goes through the flow's own
rules: `cancel_meeting_day()`, which only the organiser may call; the
test's own row rule, which lets those who keep its marks change it, while it
is not published (the write also asks that it still stands on the closed
day); and `set_exam_marks_due()`, which only the examination in-charge, the
principal or the admin may call, on the week's row as the card read it (a
week written again since is refused). Each answer is one `events` row
(`recheck.meeting_cancelled`, `recheck.test_moved`,
`recheck.exam_marks_moved`, `recheck.kept`). The buttons are
`components/app/DatedRecheckButtons.tsx`, in "Waiting for you" on the home
page and the admin's page and in the bell (`WaitingItem.datedRecheck`).

## A person's last day

C3, the layer's third pull request, with #921. On Monday the admin gives Mr Arun a last day,
Monday 30 November. The moment it is saved, his page in School set-up
(`app/[school]/admin/staff/[staffId]`) shows, under his details:

> **Three things stand on Arun Mehta after Monday, 30 November 2026**
> Each moves on by itself the day after their last day. Nothing needs doing
> unless a line says so; moving the last day later, or clearing it, keeps
> them with this person.
> - Substitution: English for 3-A, Period 2, Wednesday, 2 December 2026.
>   It needs another substitute: Ms Rao arranges one.
> - Staff meeting, which they organise, next on Thursday, 3 December 2026,
>   weekly until 25 March 2027. It is not held after their last day.
> - Head of Finance. Finance has no head after their last day: name one on
>   the Departments page.

When the last day is more than a week away, what waits on the person today
(leave applications for them to decide, requests to them, and requests they
are handling) is not mixed in with the rest. It goes under its own line,
"Waiting on Arun Mehta now: they may settle these before they leave.", since
most of it will be settled long before the day. The list before Save does the
same for the day being typed ("Waiting on them now: …"). With a nearer last
day, everything stays in one list. This was the coordinator's choice (a), on
16 December 2026, for #988 item 1 (`splitStands()` in
`lib/school/leaving-stands.ts`). Harsh added on 18 December 2026 that Rahat
should remind the leaver too: while the day is more than a week away, their
own "Before your last day" ends with "Your last day is coming. Please settle
these before you leave." over the same kinds of items from their "Waiting for
you" (docs/leaving.md, "Before your last day").

Nothing is called off, moved or sent because of the list: each thing already
moves on by its own rule, and the list says where it goes and who takes it.
The rules for who takes over live in the database, so the list is one read,
`staff_leaving_stands(school, staff)` (migration `20261123120000`), which
only the school's admin may call (`leaving_not_admin` otherwise). Its kinds,
in the order the page shows them (`lib/school/leaving-stands.ts`, the words;
`app/[school]/admin/staff/[staffId]/leaving-read.ts`, the names):

- **A substitution** they are to take after the day (from today, once it has
  passed): by someone who has left it covers nothing, so the lesson needs a
  substitute again, and whoever arranges cover for its Sections that day
  finds one (the Substitution in Charge for the Class or the whole school who
  can sign in and has joined by that day (#1760), else the principal, never an in-charge of only some Classes,
  as `sections_i_arrange()` decides; `cover_arrangers_on()`). With nobody to
  arrange one, the line asks the admin to give someone Arrangement
  in-charge.
- **A meeting or class** they organise with a day still to come after it,
  with its next such day and its last: it is not held after its organiser's
  last day.
- **A leave application** waiting on them: whoever approves that person's
  leave the day after decides it (`leave_approvers()`), or the line asks the
  admin to give someone Leave approver.
- **A request** to them: Rahat's upkeep moves it to the new Class teacher or
  teacher it came through, once they have joined (#1760), else the office
  (`requests_upkeep()`); a salary
  question goes to Finance while it is on with someone besides its asker who
  looks after salaries, else to the person Rahat names for pay, else the
  admin, never to the office while anyone takes it (#1561, #860). **One they
  are handling** for a department goes back to everyone in it.
- **A named job** of a department they hold, with its other holders after
  them, else its work reaches the department as a whole; **a headship**, with
  who heads it after them, or the line asks the admin to name one.

Leave, jobs and headships are listed only while the day is still to come or
is today; after it they have already moved on.

**Moving the day later, or clearing it, gives back what the day ended.** A
last day ends, on that day, the person's teaching, responsibilities (Class
teacher included) and department places (`staff_left_ends_assignments()`,
`staff_left_ends_departments()`); each one is now recorded in
`staff_leaving_ends` with where it ran before, so Rahat can tell what the
last day ended from what the admin ended herself. When the day moves later
or is cleared, `staff_left_back()` runs each recorded one again to where it
ran before, never past the new last day (`partly_back`, kept open for a
later move), and only to the day a teaching group closed since. One whose
dates someone changed since stays as it is (`changed_since`); a class
someone else began teaching after the day it ended, on a day it would come
back for, stays ended, and so does one the school's rules now refuse, such
as a Section with another Class teacher or a department they were put back
in by hand (`taken`); and a department place whose headship someone else
holds now comes back without it. Two colleagues do not count as having taken
a class over: one who taught it beside the person all along, and a stand-in
for a long leave, told by what it is and not by when it was arranged: an
assignment a leave plan made (`apply_long_leave_plan()` keeps its id in
`leave_plan_changes.assignment_ids`), whether the leave was planned before
the last day was typed or after, and whether it is the person's own leave or
that of a colleague who teaches the group with them. A stand-in holds the
class only for the days of the leave, so a last day typed by mistake the day
before the leave and cleared gives the class back, where keeping it ended
would leave it with nobody once the leave is over. Every check the
guards make is made, and a refusal never refuses the save of the day itself.
Anything a last day ended before this migration was never recorded, so it
stays ended.

Before the save, the Staff page's "Left on" says so, and the save's message
names what came back, what stays ended as someone else holds it, and what was
left as it was changed after the day (`cameBackWords()`, from the records of
that save: `staff_leaving_ends.changed_at` is the moment the person was
saved). The Rahat bar's card for a later day says so too, and its Undo of a
last day now gives back what that day ended (a card made before this change
still refuses).

The other changes to a person already follow live rules, so they need no
row: an approved leave or a reported absence calls off the substitutions the
person was to take in it (`substitute_away`, [the timetable](timetable.md)),
and a responsibility handed over moves its cards and approvals to the new
holder, because who arranges cover and who decides leave are read from who
holds it on the day.

## A Section or a child changes

C4, the layer's fourth pull request. Mrs Sharma's Saturday Olympiad Maths class invites the
families of the Maths Olympiad group, a group the admin made for the batch.
On Monday 30 November, the batch's last day, the admin closes the group in
School set-up (a group closes on the day it is closed, and its children's
places in it end that day too). Mrs Sharma then reads in "For your
information", tagged "From Rahat":

> **From Rahat** Maths Olympiad closes on Monday 30 November, and Olympiad
> Maths class still invites it
> From Saturday 5 December nobody from that group is invited. Change it on My
> calendar to invite others, or cancel it.
> [Open My calendar]

When she opens Change after the closing day, the form names the closed group
above the choices ("No longer invited: Parents of Maths Olympiad. …") and
leaves it out, so she can invite others and save, or only move the time when
the class still invites someone else. A class whose only invitation was the
closed group opens with nobody chosen, and saves once she invites someone
("Invite someone: a colleague, a staff group or families." until then). A
closed group is no longer offered, and `change_meeting()` refuses a save that
still sends it ([My calendar](my-calendar.md), "Adding to it by hand").

Whom a meeting invites is a group read each day (`audience_children()`), so
the rest of a group's changes need nothing: a child who moves Section, or is
placed in a group later, is invited by their new Section and groups, and one
ticked out of a group stops being invited. A group that closes, though,
leaves the class held for nobody from it. A child who leaves the school
leaves the groups the admin ticked them into on their last day, as their
place ends (`left_child_leaves_groups()`, migration `20261124003000`, #981),
so their family stops being invited from the next day; a mark in such a
group on a test held after that day refuses the leaving, as it does for a
whole Section's subject, and the form says so.

`meetingReachNotes()` (`lib/recheck/reach-notes.ts`, read by
`readReachNotes()` in `app/[school]/recheck-reads.ts`) finds, among the
person's own meetings that are not cancelled, each teaching group an
invitation names that has closed while the meeting still has a day after its
last day, not cancelled and within the organiser's own last day. One note for
each meeting and group (`recheck:reach:<meeting>:<group>`), from when the
group was closed: a group keeps no closing time of its own, so it is the time
the group was last saved, but never later than its closing day, so a later
change to the group does not bring the note back as new. A group's own name
names it ("Maths Olympiad"); a whole Section's subject group is named by the
invitation's words ("Maths, 9-A"). It is a note, not a card: nothing is
asked, and clearing it holds for that meeting and group. The words are
`DATED_COPY.reach` (`lib/recheck/copy.ts`) and the item `reachNoteItem()`
(`lib/recheck/dated-items.ts`).

What else stands on a group or a child already follows its own rule: a
group's substitutions still to come are called off when it closes
(`lesson_ended`, [the timetable](timetable.md)); a notice keeps the families
it reached when it was sent; and a family's open request stays with the
Class teacher it was sent to, who can still answer it.

## Why it exists

The re-check was agreed with the owner on 20 November 2026 as one of two
pieces of groundwork built before the next type of user
([the build plan](build-plan.md), decision 15; the other is
[departments](departments.md)). His words, about a substitution left standing
on a day the school later closed (#868): "I would definitely want Rahat to
deal with it smartly. I would definitely want us to build the groundwork to
handle such similar edge cases before the launch video or the demo video."
The plan that held the design, the groundwork plan, was deleted once its last
pull request merged; what lasts of it is here.

Much of what Rahat holds is arranged for a **day**, a **Section** or a
**person**: a substitution, a leave day, a marks deadline, a notice with a
date, a reminder, a consent form, a test, a meeting. When the day changes (a
holiday, a half closure, an exam week moved), the Section changes (a child
moves, a group closes) or the person changes (a teacher leaves, goes on
leave, hands over a responsibility), whatever was arranged on top can quietly
become wrong. Before this layer Rahat handled these one case at a time, each
found by a review or a walkthrough after its flow was built: a request moving
when a Class teacher changes (`requests_upkeep()`), a leaver's posts and
teaching ending on their last day (#323), a substitution on a day its lesson
is not taught left out of the counts (`coversTaught()`). The layer makes the
question part of building a flow: "what does this stand on, and what should
happen when that changes?"

Two readings were taken with the plan, and both are built as they read:

- #868 was settled on 17 November 2026 as "the substitution stays on the
  record and is not counted", with no database change. The card at the top of
  this document replaced that settlement, and
  [the timetable document](timetable.md) says so.
- A substitution the in-charge keeps stays as it was: on the record, not
  counted on a day its lesson is not taught, and standing again if the
  holiday is taken back.

## Still to build

A notice's bring-back joins once the clock sends it two school days before
the deadline (not built yet; [the build plan](build-plan.md), the school
calendar's row). It adds its row to the registry and its cases to the table
then.
