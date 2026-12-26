---
purpose: What habits are in Rahat as built (capability 4), the screens that learn each person's usual work, with the visit record, the nightly summary, Quick links, Recent, remembered choices, the two guesses, the habits page, the owner's decisions, how it is checked and the research behind it
read_when: Changing anything that records a visit or reads habit_visits, habit_summaries or habit_arrangement, Quick links, a Recent list or a Last opened tag, a remembered choice, the class chooser, the order of Waiting for you, How Rahat arranges your screens or the nightly summary, or adding a page to the side menu
kind: living
verified: 2026-12-26 at 83409489
---
# Habits: screens that learn each person's usual work

Habits are the fourth of Rahat's five capabilities ([the build plan](build-plan.md),
step 4). They were planned with the owner on 19 and 20 October 2026, one
sub-point at a time, with a research session beside it (section 9); changed
with the owner on 25, 26, 27 and 31 October as the home page and the side menu
took shape; and built on 1 November 2026 in seven pull requests and two migrations,
with the owner's two further answers of that day (decisions 9 and 17). Skills
from habits followed on 5 November 2026 with the Rahat bar (section 5). This
document describes habits as they are; the plan they replaced is in the history
of `docs/habits-plan.md`, deleted on 9 November 2026. The migrations written
before then cite that plan: a decision of it by number is that decision in
section 7, numbered as they were; its section 2 ("Foundations", with "The
rules, and the nightly summary") is section 3 here, and its section 3 ("The
gate") is section 6.

## 1. What habits are, for a school in daily use

A good staff room knows its people without being told. The Class teacher of
8-B is at the register at 8:10; on Tuesdays she covers 7-C's first period; the
office opens the applications every morning in admission season and never in
July. Habits are Rahat noticing the same things and quietly putting each
person's usual work one tap away. On Tuesday morning Ritu's "Another Section" already shows 7-C, with one line, "Rahat chose 7-C because
you take its register most Tuesdays", and "Undo" beside it. The pages
she opens deep in the school sit as Quick links under the side menu's own
places. The children she opened this week sit in "Recent" above the full list.
Nothing in the menu moves, nothing is hidden, and nobody describes their
workspace: they work, and Rahat arranges around them.

The owner's guide for the whole capability (20 October 2026): Rahat will grow
many features and many pages, and this capability keeps each person's daily
work one tap away however big the menu becomes; the experience stays simple,
easy to understand, and gets the work done. On Rahat's screens the words agent,
assistant and AI do not appear (the owner, 17 October 2026); what Rahat did by
itself says so in one plain line.

**What Rahat records.** Four facts about each page a member of staff opens,
once the page is on their screen: which screen (its address pattern below the
school, "/students/[studentId]", never the address itself), when (read in
Indian time), about which record (the one id in the address: a Section,
child, application, member of staff, Class, teaching group, test or notice),
and which screen it came from. Nothing else: never keystrokes, the mouse,
scrolling, how long a page stayed open, anything typed, anything on the page,
or anything about another school. Shortcuts, remembered choices and an order
need only "which door, when, about what"; anything finer would be surveillance,
and the people Rahat is for would be right to distrust it.

**Who reads it.** The person alone, on their own page: not a colleague, not
the principal, not the admin (the same rule as the diary, [memory](memory.md),
decision 3). The no-names counts (section 3) are the Rahat team's only. A
member of staff whose last day has passed reads nothing of it from the next
day, and their rows go on the seventh day (the build plan, decision 8).
Parents are outside habits (decision 13): nothing on the parent side adapts or
is recorded: Rahat keeps no "last looked" mark for a parent, so a parent's items
carry no "New" tag and show the day each arrived (Harsh, 5 Dec 2026, audit
F-076; built 21 Dec 2026, migration `20261221220000`).

### What never changes

- **Navigation.** The side menu's items, their order, their names, where any
  link leads, every address. Consistent navigation is a rule of WCAG 2.2
  itself (3.2.3, 3.2.4), and Office 2000's menus that rearranged themselves
  are the lesson (section 9). Quick links sit below the school's own places,
  so nothing above them ever moves.
- **Permissions.** The database decides as it does without habits. A Quick
  link, a Recent item or a guess appears only if the person can open that page
  and read that record today, checked when the page is drawn through the same
  reads and row rules the page itself uses; usage never grants access and
  never names a record the person cannot read.
- **Anything another person sees.** Every change is per person; the register
  and a child's page show the same records to everyone who may see them.
- **The records.** Nothing in the register, a child's record or School set-up
  changes because of a habit.
- **The frame.** The header, the type scale, the colours and the shared parts;
  habits change only the places in section 2. Nothing is ever hidden or
  demoted because of a habit, and nothing moves while a person looks at it.
- **Where a person lands.** Everyone arrives at the home page, the admin at
  School set-up (decision 2), and the home page keeps exactly its two
  sections; habits add no block of their own (the owner's Q1 a, 31 October
  2026). Harsh confirmed on 5 Dec 2026 that the two are "Waiting for you" and
  "For your information", with "What's happening in school" below them,
  which a person may hide (audit F-133), and that every member of staff has
  this one home page, with sections added by what they hold (audit F-159).
  The principal's is the same page with her own sections, from which she
  reaches every employee under her and any child or Class with how they are
  doing, in studies and beyond (audit F-160). Her extra section is "Your
  school at a glance", which the admin has too: "Find child" first, then
  numbers only; the staff and the Classes stay in her side menu (Harsh's
  choice (a), 22 December 2026). How a child is doing beyond their studies
  is not built yet.

## 2. The places that learn

Every place has a by-hand version first, and no model decides any of them:
counting by weekday and hour, recency and "your last choice" are enough
(decision 5). Two of them guess nothing and work from the first day; the rest
are guesses and wait for the person's own month (decision 7).

**The admin's screens stay as they are** (decided by Harsh on 5 Dec 2026,
audit F-254: "I don't want their screen to be adaptive"; `screensAdapt()` in
`lib/habits/adapts.ts`). The school's admin can see everything in the school,
so none of these places learns for them: no suggested Quick link, no Recent,
no "Last opened" tag, no remembered choice, no guess and no one-time notice,
on School set-up or anywhere else, and they always find everything in the
same place. Their own pins work as for anyone, as does every place's by-hand
version. Rahat still records which pages the admin opens, so "Forget
everything" keeps its meaning, but shows and applies nothing from it.
`app/[school]/screens-stay-fixed.test.ts` fails if a School set-up page reads
a habit, or if another page reads one without asking `screensAdapt()` first.

| Place | By hand | What Rahat adds | From when |
| --- | --- | --- | --- |
| Quick links, in the side menu | "Pin", up to four | A suggested page in a place the pins leave empty, marked "Suggested", with Keep and Remove | Pins from the first day; suggestions after the month, once a habit earns one |
| Recent, above long lists | Nothing needed | The records of one kind the person opened last, each removable; the list below keeps the school's order | The first day |
| "Last opened", on pickers | Nothing needed | A tag on the one card of a picker the person opened last | The first day |
| Remembered choices | Nothing needed | A picker or filter opens on the person's last choice, shown as chosen, reset in one step | The first day |
| The class chooser by the day | Choosing a class | "Another Section" opens on the Section the person takes on this weekday most weeks, with its line and "Undo" | When the person's own score passes |
| Same-day work in their order | Nothing needed | In "Waiting for you", work equally urgent and due the same day in the order the person usually opens it, in place of the alphabetical last step | When the person's own score passes |

**Quick links** (decision 9; `lib/habits/quick-links.ts`,
`components/app/QuickLinks.tsx`, `app/[school]/quick-links.ts`). Up to four
pages of the person's own, in the staff side menu under the school's places,
with a small "Quick links" heading (the owner's Q2 a, 31 October 2026). "Pin
this page", beside the heading, pins the page on screen, or unpins it when it
is pinned; it is offered only on a page Quick links can name (the page's own
title, or "7-C register", "Marks, Science 8-B", a child's name), never on the
home page, and never on one Workspace document, since a visit keeps no record
of which document it was. Pins come first, in the order pinned; a pin is never
replaced, and a fifth is refused ("Quick links hold four pages. Unpin one
first."). Rahat's suggestion fills only a place the pins leave empty: it shows
with a bulb, the tag "Suggested", one line ("You open it most afternoons",
"You open it most Tuesdays", never the hour itself), "Keep", which pins the
page, and "Remove", which keeps it away for four weeks. Rahat never suggests a
page the side menu already holds (Home, Your Class, Classes, Students, People, Marks, Homework,
Remarks, Notices, Messages, Calendar, Workspace, Substitution, Timetable, Leave,
School rules, Admissions, Salaries, Fees, Transport, Library, Medical room,
School set-up, Fit my school, Your chats, My memory, My pay, Feedback and ideas,
My details: `MENU_PLACES`), nor the day's register (a Class teacher's own waits in "Waiting for you" every morning, and any other is a
choice in the class chooser); a person may still pin any of them. Each link is
checked against what the person can open today; one they no longer can is set
aside, not deleted, and returns when they can. Collapsed, the menu shows the
links' icons alone, as it does the places.

**Recent** (`lib/habits/recent.ts`, `components/app/RecentList.tsx`). A copy
of the records of one kind the person opened last, newest first, each once,
six at most (five in the class chooser), above:

- the Students page, under its search box (and not while searching);
- "Another Section" on the home page, as the chooser's first
  group, counting only a Section's register.

Each item has "Remove", which hides it at once without moving the page; it
stays out until the person opens that record again. A record the person can
no longer read is dropped when the page is drawn. For a plain Recent block the
heading "Recent" is explanation enough.

**"Last opened"** (`readLastOpened` in `lib/habits/recent.ts`). One tag on the
card of a picker the person opened last: the group or Section on the Marks and
Remarks pages.

**Remembered choices** (`lib/habits/choices.ts`, `lib/habits/remember.ts`,
`app/api/habits/choice`). A picker or filter opens on the person's last choice,
shown as the chosen value and reset in one step: the Section in "Another Section", the applications list's session, Class and
status, and the entry Class on the claims page. The value is kept as the person's own arrangement row, and
the page checks it against what it offers today, so a removed Class or a
session no longer offered is simply not applied. A choice that fails to save
only means the control opens as it did before.

**The two guesses** (`lib/habits/guesses.ts`, `app/[school]/guesses.ts`,
`components/app/PutItBack.tsx`). They change what leads or what a picker opens
on, so each shows for a person only once their own silent score passes
decision 8's mark (section 3) and a shown habit gives it work, and the night
switches it on as a change Rahat made:

- *The class chooser by the day.* On a weekday when the person usually takes
  another Section's register, the chooser opens on that Section, "Rahat chose
  7-C because you take its register most Tuesdays", with "Undo: don't
  choose 7-C by the day". A Section they take every day (their own Class's,
  waiting for them) is never the guess. The line goes once they choose
  another. It is on only for someone whose Section depends on the day: for
  someone who covers the same Section every week the last choice already opens
  on it.
- *Same-day work in their order.* In "Waiting for you", on the home page and in
  the bell's list, work equally urgent and due the same day comes in the order
  the person usually opens those pages, instead of alphabetically (decision 6,
  31 October 2026). Habit breaks ties only, and never hides an item. The line,
  "Rahat put work due the same day in the order you usually open it.", with
  "Undo", shows only on a day the habit moved something.

The page guesses by the same rules the night scored, from the habits of the
person's latest summary, so what the person sees is what was measured.

## 3. The record and the nightly summary

Four tables, in migration `20261101090000_habits.sql`, and the nightly summary,
in `20261101120000_habits_nightly.sql`; `lib/habits/plain-rule.ts` says the
same rule in TypeScript, and a test holds the database to it night by night
(section 6).

| Table | What it holds | Who reads and writes it |
| --- | --- | --- |
| `habit_visits` | One row per screen opened: school, person, screen pattern, subject kind and id, the screen before, the time | The person reads their own while current staff; written only by `record_visit()`. Kept 90 days |
| `habit_summaries` | One row per person per night: the habits found, the person's days, the silent scores (`scores`) and what the next night continues from (`steady`) | The person reads their own while current staff; written only by the nightly summary. Kept, not overwritten, as the person's habit history (decision 4) |
| `habit_arrangement` | What the person arranged and what Rahat changed, with its history: pins, remembered choices, items taken out of Recent, things put back (`dismissed`), habits forgotten, every change Rahat made with its rule and evidence in words (`because`), and the two exits. Ending a row keeps it | The person reads their own while current staff; written only through the functions below and, for changes, the nightly summary |
| `habit_counts` | No names: visits by school, kind of account, month, weekday, hour and screen, kept for good (decision 12) | Nobody signed in, and not the service role: the Rahat team on the database only, since in a small school a count by kind is a count by person |

**The recorder** (`components/app/VisitRecorder.tsx`, `lib/habits/screens.ts`,
`POST /api/habits/visit`). Drawn once in the school layout, after the check
that the person is staff of this school, so every staff page has it. It runs
only once a page is mounted on screen, never while Next.js renders a page in
advance for a link nearby, which is the client pattern Next.js's prefetching
guide recommends ("Triggering unwanted side effects during prefetching";
Context7, 31 October 2026). One report per address; the screen before is kept
for the tab only. It never waits for the answer, so a failed write never
touches the page. `record_visit()` refuses anyone who is not current staff,
records nothing after "Forget everything", counts the same screen about the
same record within a minute once (a reload or the back button is not a second
opening), and brings an item taken out of Recent back once the person opens it
again.

**The rule.** No model (decision 5):

- The person's window is their last 20 school days, a school day being a day
  on which they opened Rahat, so holidays and leave do not count and the
  office working through a break keeps learning. Until they have 20, nothing
  is found: the silent month (decision 7). A new teacher's month starts at her
  first visit.
- A habit is a screen, about one record, opened in the same hour on at least
  60% of those days ("12 of 20 mornings"), or on at least 60% of one weekday's
  days in the window when it holds at least three of them ("3 of 4 Tuesdays").
- The home page and School set-up, where the admin lands, are where everyone
  lands, never habits themselves.
- Steadiness: a habit is found on 28 nights in a row before it shows, and
  missing on 28 nights in a row before it goes. On a whole-school holiday or
  exam day in the school calendar nothing is counted and nothing changes, so
  a break or an exam week flips nothing, and a suggestion or guess whose four
  weeks after "Undo" end on such a day waits for the next school day.
- "Forget this": the visits before the habit was forgotten no longer count
  towards it; for a weekday's habit only that weekday's, so the same page at
  the same hour on another weekday keeps its own habit. The visits stay, for
  Recent and for any other habit they support, and a habit formed again from
  later visits takes the usual four weeks to show.

**What else a night does.**

- *Silent scores* (decision 8), kept in `habit_summaries.scores` and carried
  night to night, each night guessing from the habits found the night before:
  for the class chooser, on a day the person opened another Section's
  register, would the weekday habit have chosen it, and would their last
  choice; for the order, of two pages they usually open that day at different
  hours, would the earlier habit have come first, and would the one opened
  most recently. A guess passes at 80% right over at least 20 occasions whose
  first and last are at least two weeks apart, and right more often than plain
  recency (`habits_passes()`, `lib/habits/pass-marks.ts`); after the person
  has put it back twice, at 90%.
- *A Quick link's score*: of the screens the person's shown habits lead to,
  each one opened over the last three weeks on at least 5 days, in at least 3
  different weeks, and on at least half the days they opened Rahat.
- *Switching on*: the best-scoring link becomes a suggestion only into an
  empty place, at most one new one a week, never a page put back in the last
  four weeks, never a page about one record without its record, and on three
  quarters of the days rather than half once the person has put two back. A
  suggestion ends once no shown habit leads to its page, once the person pins
  the page or a pin takes its place, or once the menu holds the page. The two
  guesses are switched on and off the same way (`habits_switch_guesses()`),
  never within four weeks of being put back. Nothing is switched on while
  either exit is in force.
- *The no-names counts*: the night's visits added to `habit_counts`.
- *Keeping* (decision 4): raw visits older than 90 days are deleted, 5,000 a
  call, once everyone is summarised; the summaries are kept while the person
  is at the school; the counts are kept for good. All of it stays in Rahat's
  database, with no copy in Supermemory (the owner, 20 October 2026).
- *Leavers* (the build plan, decision 8): their nights up to their last day
  are still summarised, so that day's visits reach the counts; their visits,
  summaries and arrangement are deleted on the seventh day after it, and
  hidden from everyone in between, so an admin who corrects a wrong leaving
  date brings them back untouched.

**On the clock** (`lib/habits/clock.ts`; `docs/operations.md`, "Rahat's clock").
Rahat's hourly clock (`/api/clock`, as the service role) runs habits after
memory's work: one database function, `habits_nightly()`, summarises the
nights not yet done for every current member of staff, oldest first, up to the
night before the last 1 a.m. in India, 500 person-nights a call, calling again
while anyone is behind; it starts no call 45 seconds after its part began nor
past the route's own stop, so the run fits the route's three minutes. Most
hours find nothing to do. Nobody signed in can run it or any of its parts.

## 4. Where a person sees it, and how they undo it

Every change Rahat made carries one short factual line about what the person
did, never a feeling and never so specific that it feels like watching, and
"Undo" (or "Remove" on a suggested link) beside it. One tap undoes it,
and Rahat remembers: a change put back is not offered again for four weeks,
and after two of the same, that person's bar for it rises (section 3).

**"How Rahat arranges your screens"** (decision 16;
`app/[school]/me/habits/`, `lib/habits/arrangement.ts`), opened from My
details. Nobody else sees it, as its first line says. It lists:

- **What Rahat changed for you**: every change in force, each with "Undo".
- **What Rahat has noticed**: every shown habit in words, "Most Tuesdays
  around 9 am, you open 7-C register", each with "Forget this". A page the
  person can no longer open is said without its name.
- **Turn it off**: the two exits, kept apart (decision 10). "Stop arranging" puts back everything Rahat changed and changes nothing more, and
  keeps what was noticed. "Forget everything", after a confirmation, removes
  the record, the summaries and the history, keeps the switch, so nothing is
  recorded again, and keeps the pages the person pinned. Either way the
  person's own pins are never touched.
- Once either exit is on, **Turned off**, what it means, and "Start arranging"
  (decision 17): after "Stop" Rahat picks up where it
  left off; after "Forget everything" it learns from the next visit, with a new
  month.

For the admin the page says in place of its introduction that their screens
stay as they are, and under "Turn it off" offers only "Forget everything",
which still removes what Rahat records of their visits; once it is on, it says
so, with no way back to arranging, since nothing is arranged for them (audit
F-254).

During the person's silent month the page says only "Rahat is learning how you
use it; nothing changes for about a month." (decision 14). Nothing about the
month appears on the home page.

**The one-time notice** (`components/app/HabitsNotice.tsx`). The first time
Rahat changes something for a person, one line under the greeting on the home
page (never for the admin, whose screens stay as they are): "Rahat has
started arranging a few things for you, from how you use it. Each one says
why, with "Undo" beside it.", with "What changed" (the habits page)
and "OK". Either press keeps it from showing again, kept as a remembered
choice.

## 5. Skills from habits

The Rahat bar's skills reuse this engine (migration
`20261105120000_skills_from_habits.sql`, 5 November 2026): each night also
writes down the jobs Rahat did for the person, as sorted sets of its tools, in
`habit_summaries.steady.routines`, and finds a routine by the same rule (60% of
the window's 20 days or of one weekday's, 28 nights steady, nothing counted on
a holiday or exam day). A steady routine becomes an offer to keep it as a
skill. Nothing is offered while either exit is in force, and "Forget
everything" and a leaver's seventh day remove the routines and the offers with
the rest. [The Rahat bar](rahat-bar.md), section 7, describes it.

## 6. How habits are checked

The owner's gate (Q4, 31 October 2026): not a week of real teachers, but a
simulated school year that runs in minutes as an automated test, and a
walkthrough on the Mac; real teachers first use habits at the first pilot
school.

- **The simulated school year** (`lib/habits/simulated-year.ts`): twenty
  made-up members of staff, some with planted steady habits, one with a
  weekday habit held over twenty weeks, some with no routine at all, a
  two-week holiday, an exam week and noise, from a fixed seed, so a failure
  fails the same way every time. `lib/habits/nightly.integration.test.ts` runs
  it through the real nightly summary on a throwaway database and proves,
  night by night: exactly the habits the plain rule finds, the silent month,
  the silent scores and the pass marks (higher after two put back), the guesses
  switched on for exactly those who passed, the Quick link rules (only from a
  shown habit, never the register or a menu page or a document, one a week,
  never replacing a pin), "Forget this" for one habit and for one weekday's,
  four weeks away after "Undo", nothing changing on a holiday, the
  exits, the counts through the 90-day deletion, a leaver's last day counted
  and their rows gone on the seventh day, and that nobody signed in can run
  it. It runs in `npm run test:rls` and in CI's RLS integration check.
- **Isolation**: `supabase/rls.integration.test.ts` proves each table is the
  person's own while current staff, that the admin reads none of it, that
  nobody reads the counts, and that the writes refuse another person's rows.
- **The pure rules** each have their own tests beside them (`screens`,
  `quick-links`, `recent`, `choices`, `guesses`, `pass-marks` through the
  simulated year, `arrangement`, `clock`, and the habits page's reads in
  `app/[school]/me/habits/read.test.ts`).
- **NextGen's demo months** (`npm run habits:demo`; `docs/operations.md`,
  "Habits' demo months"; `lib/habits/demo-month.ts`): sixty school days of
  visits for NextGen's sign-ins, local only, so the demo shows habits on its
  first day. On 1 November 2026 it wrote 2,881 visits for 13 people and every
  person had a suggestion; `lib/habits/demo-month.integration.test.ts` runs
  the same months through the nightly summary.
- **The walkthrough** on the Mac, 1 November 2026, as a teacher, the principal
  and the admin on a local production build, then on NextGen as 4-B's Class
  teacher, Rachna Sen and the admin: it passed, apart from Keep and Remove cut
  off at 1440 by 723, fixed in #465 (places and Quick links scroll together).

## 7. Decisions

Decisions 1 to 16 are the owner's of 20 October 2026, with the changes since,
numbered as the plan numbered them, so a code comment citing one still finds
it.

| # | Decision | The owner's answer |
| --- | --- | --- |
| 1 | Quiet, or asked first | Quiet: Rahat adds a change and says why, with "Undo" in one tap; it never asks first, because asking is itself an interruption |
| 2 | Where a person lands | Always the home page, the admin at School set-up. The home page's top block was to change once a day; on 31 October 2026 (Q1 a) there is no such block: a usual page becomes a suggested Quick link, and habit breaks ties in "Waiting for you", so the home page keeps its two sections |
| 3 | A visitor counter | Changed on 25 October 2026: Plausible is off every page, the website included (#329). A counter of Rahat's own is built only if needed, with its data in Rahat's database; until then nothing counts visits except habits' own record of staff pages. Confirmed by Harsh on 5 Dec 2026 (audit F-311), adding that only the Rahat team would see its numbers |
| 4 | Keeping | Three tiers: raw visits 90 days; each person's habit summary while they are at the school (removed seven days after their last day, the build plan's decision 8); the no-names counts for good |
| 5 | Models | Rules only in version 1, no model spend; one bounded JEV judgement on borderline patterns to be measured against the plain rule, adopted from a later version only if measurably better (not run yet, section 8) |
| 6 | The day's work | Ordered by rules about the work, fixed for the day; habit breaks ties only and never hides an item. Since 31 October 2026 the tie is between items equally urgent and due the same day in "Waiting for you" |
| 7 | The silent month | Only for the guesses (suggested Quick links, the class chooser by the day, the order); Recent, "Last opened" and remembered choices from the first day |
| 8 | Pass mark | 80% per person over at least 20 occasions across three weeks, beating plain recency, for anything that changes what leads or what a picker opens on; a suggested Quick link on at least half the days the person opened Rahat in the last three weeks, on at least 5 of them in 3 different weeks |
| 9 | Quick links | Four; pinned by hand first; a suggestion fills an empty place only and never replaces a pin; under the school's places in the side menu (Q2 a, 31 October 2026). The owner's choice (a), 1 November 2026: never suggest a page the side menu already holds; pinning one by hand is still allowed (migration `20261101230000_habits_links_outside_menu.sql`, with Workspace added by `20261102040000`, Classes by `20261103220000`, Your chats by `20261104160000`, Messages by `20261110170000`, My pay and Salaries by `20261116190000`, Cover by `20261116213000`, Leave by `20261117090000`, Feedback and ideas by `20261201180000`, Timetable, for the Timetable in Charge, by `20261213140000`, People, for everyone, by `20261214060000`, School rules by `20261221235000`, Fees by `20261222030000`, Fit my school by `20261223010000`, Homework by `20261223110000`, Transport by `20261223120000`, Library by `20261226180000`, and Medical room by `20261226220000`). A page about one record is suggested only with its record |
| 10 | The habits page | Two exits kept apart, "Stop arranging" and "Forget everything"; "Undo" (one change) worded apart from "Forget this" (the habit) |
| 11 | The gate | The planted-habits school year as an automated test and a walkthrough on the Mac; real teachers first use habits at the first pilot school (Q4, 31 October 2026) |
| 12 | Who sees the no-names counts | The Rahat team only; in a small school a count by kind is a count by person |
| 13 | Parents | Out entirely in version 1 (Q3 a, 31 October 2026): nothing adapts on the parent side, and nothing about a parent's visits is recorded, not even a "last looked" mark, so a parent's items show the day they arrived and no "New" tag (decided by Harsh on 5 Dec 2026, audit F-076; built 21 Dec 2026) |
| 14 | Telling people during the month | One line on the habits page only; nothing on the home page |
| 15 | Default arrangement | Rahat's own home page, the same in every school, filled from what the person holds (26 October 2026); no admin-set default pins |
| 16 | The page's name | "How Rahat arranges your screens" |
| 17 | The way back from an exit | Yes: "Start arranging" turns either exit off; after "Stop" Rahat picks up where it left off, after "Forget everything" it starts a fresh month (the owner's "go", 1 November 2026, in the thread that built habits) |
| 18 | The admin's screens | Fixed: nothing adapts for the school's admin, who can see everything, and Rahat arranges their School set-up so everything is easy to find (decided by Harsh on 5 Dec 2026, audit F-254). The fixed screens are built (section 2), and so is the arranging: School set-up's thirteen areas sit under five headings, School year, Classes, Your staff, Teaching and Your school, on its Overview and in its own menu (`app/[school]/admin/copy.ts`, `setUpGroups`; 22 December 2026) |

Applied without asking, and changeable later: habits follow the person, not the device; a habit never names
a record the person no longer reaches, and nothing about one passes to the
next Class teacher (memory's decision 2, applied here); the first change is
announced once; adaptation is on by default, with the two exits; nothing
crosses schools; nothing in habits is searched by meaning. Students opens on a
search box, then Recent, then this session's Sections folded until opened (Q5
a, 31 October 2026, #445).

## 8. Not built, and later

- **The JEV trial** on borderline patterns (decision 5) has not run; nothing in
  habits calls a model.
- **The teacher trial** waits for the first pilot school (decision 11).
- **The live measures** of the plan's gate: hit rate and use once a place is
  live, time to the target page, taps to today's work, and withdrawing a place
  for a person whose live hit rate falls below half their silent score after
  four weeks. The silent scores are kept; the rest is not built. The gate's
  row on drawing time (under 50 ms added to the home page at NextGen size) has
  no automated check in the repository.
- **A screen for the no-names counts**: none; the Rahat team reads them on the
  database.
- **The spoken door** ("pin the register for me", "why is this here?") arrives
  with the Rahat bar's voice step (#423).
- **Parents**: revisit now that results, remarks and notices exist on their
  side (decision 13).

## 9. What the research found

A research session read the industry and the literature on 20 October 2026,
every source dated and labelled, and checked the planned shape place by place.
The report (about 25,000 words) is kept in the session notes, not in the
repository; the findings habits rest on are these.

- **Fixed navigation with a few adaptive places is the settled answer.**
  Office 2000's Personalized Menus hid and promoted items by use; Microsoft's
  own designer wrote "Adaptive Menus were not successful", people found an
  item "two days later … wasn't there anymore", and Office 2007 switched them
  off by default. Every product reviewed keeps navigation fixed and adapts
  inside one or two dedicated places (Drive's top row, Pixel's suggestions
  row, Apple's Smart Stack, VS Code's "recently used" group). Google's design
  guidance names the failure "breaking habituation".
- **Copy, never move.** A copy of likely items in a separate fixed place
  helps and is preferred (Gajos and colleagues 2006, a sample of mean age 46);
  moving or re-sorting items does not (81% preferred static menus in a 1989
  study, abstract only; in a 2021 study 15 of 18 people noticed a re-sorting
  menu, 2 understood it, and they called it confusing). Hence Recent is a
  copy above the list, which keeps the school's order.
- **Ordering a list by habit is the pattern the evidence rejects most.**
  Frequency-sorted menus ranked worst; frequency was the worst of eight ways
  to predict a person's next page (27% against 43% for plain recency); VS Code
  switched off its habit-based pre-selection in 2022 after complaints; ChatGPT
  retired Pulse, its habit-driven daily feed, in June 2026; Linear orders "My
  Issues" by rules about the work. Hence decision 6: habit breaks ties only.
- **Memory needs no month; guessing does.** Every product shows Recent and a
  remembered last choice from first use; Nielsen Norman Group's recommended
  personalisation is one that "saves settings across one user's different
  sessions". Google Drive's team "simply logged" what its suggestions would
  have shown beside what people opened before showing anything; Sears and
  Shneiderman logged four weeks before one change that then never moved. Hence
  decision 7 and the silent month scored per person.
- **The pass mark.** On a desktop screen where everything is one click away, a
  suggestion right 78% of the time made people no faster and 50% made them
  slower (Findlater and McGrenere 2008); the authors say "above 80%"; Drive's
  own threshold was right 80% of the time. Where adaptation saves scrolling or
  searching, about 50% breaks even and 70 to 80% gives clear gains; where
  nothing moves, a wrong suggestion costs almost nothing. Hence decision 8; the
  20 occasions and 3 weeks are the researchers' judgement, not a finding.
- **The most-used screen is the riskiest place to adapt**, because changing
  its exact layout breaks skilled use after "even minor deviations" from
  predictability (Jameson). Hence the home page's order is fixed, and since
  31 October 2026 habits add no block to it.
- **Quick links: pinned by hand first, suggestions only into empty places.**
  Pixel adds a suggestion only "When there's an empty space in the row";
  Facebook gives each tab Pin, Auto or Hide; across about a hundred million
  Office 2003 users, fewer than 2% of sessions had customised command bars and
  85% of those changed four or fewer commands; Apple caps quick actions at
  four. Hence decision 9.
- **One visible mistake costs more trust than it should, and a little control
  buys it back.** People avoided a forecasting model after watching it err
  even when it beat humans (Dietvorst and colleagues 2015); letting them
  adjust it even slightly raised use from 32% to 73 to 76% (2018), and how
  much they could adjust barely mattered. Extra suggestions that can be
  ignored are forgiven; something hidden that was needed is not (Kocielnik and
  colleagues 2019). Hence "Undo" on everything and never hiding or
  demoting.
- **The "because" line is one short factual line beside a control.** Gmail:
  "Important mainly because of the people in the conversation"; Drive: "Based
  on recent activity"; Apple's guidance says to describe what the person did,
  never what they feel, and never so specific that people feel "watched too
  closely"; Meta found an explanation "wasn't enough without corresponding
  controls". In the one field study of Office 2000's menus, 7 of 20 people
  never knew their menus adapted, mostly the least confident. Hence the
  one-time notice.
- **Two exits, kept apart.** Apple separates "Learn from this App" from
  "Suggest App"; Gmail separates "Don't use my past actions" from "No
  markers"; Claude separates "Pause memory" from "Reset memory" and lists every
  remembered topic with delete; ChatGPT had to explain that "Don't mention this
  again" does not delete. No shipped product lists each noticed habit with its
  own forget button; Rahat goes further than any. Hence decision 10.
- **Rules, not a model, for one school.** Drive's learned model beat plain
  "most recently used" by only 3.8% for light users; Google's own engineering
  guidance says a simple rule gets "50% of the way there"; a predictable rule
  raised comfort and control (Gajos 2008). No study found shows people working
  better with a screen a model rearranges for daily work. Hence decision 5.
- **Gaps.** No study tests older, middle-aged or technology-wary adults living
  with habit-based adaptation; the nearest evidence (older adults losing
  learned skills when functions moved) points to stability. No vendor states a
  warm-up period, and only Google has published measurements (time to target,
  hit rate). The shared web-search allowance ran out part way, so some "not
  found" items are limited rather than proven; the report lists them.

Sources, all read on 20 October 2026: Jensen Harris's Office UI blog, "The End
of Personalized Menus" (20 January 2006)
<https://learn.microsoft.com/en-us/archive/blogs/jensenh/the-end-of-personalized-menus>
and "Combating the Perception of Bloat" (31 March 2006)
<https://learn.microsoft.com/en-us/archive/blogs/jensenh/combating-the-perception-of-bloat-why-the-ui-part-3>;
McGrenere, Baecker and Booth, CHI 2002
<https://www.cs.ubc.ca/labs/edapt/papers/mcGrenere2002.pdf>; Sears and
Shneiderman, "Split menus", TOCHI 1994
<https://www.cs.umd.edu/~ben/papers/Sears1994Split.pdf>; Findlater and
McGrenere, CHI 2004 <https://www.cs.ubc.ca/labs/edapt/papers/findlater2004.pdf>
and CHI 2008 <https://www.cs.ubc.ca/labs/edapt/papers/findlater2008_2.pdf>;
Findlater, Moffatt, McGrenere and Dawson, "Ephemeral adaptation", CHI 2009
<https://www.cs.ubc.ca/labs/edapt/papers/findlater2009.pdf>; Gajos,
Czerwinski, Tan and Weld, AVI 2006
<https://kgajos.seas.harvard.edu/papers/kgajos-avi06.pdf>; Gajos, Everitt,
Tan, Czerwinski and Weld, CHI 2008
<https://kgajos.seas.harvard.edu/papers/kgajos-chi08-predictability.pdf>;
Jameson, "Adaptive interfaces and agents", HCI Handbook 2008
<https://media.contaction.li/homepage-2017/pdf/Jameson08Handbook.pdf>; Todi,
Bailly, Leiva and Oulasvirta, CHI 2021 <https://arxiv.org/abs/2103.06807>;
Dietvorst, Simmons and Massey 2015
<https://marketing.wharton.upenn.edu/wp-content/uploads/2016/10/Dietvorst-Simmons-Massey-2014.pdf>
and 2018
<https://faculty.wharton.upenn.edu/wp-content/uploads/2016/08/Dietvorst-Simmons-Massey-2018.pdf>;
Kocielnik, Amershi and Bennett, CHI 2019; Aberdeen, Pacovsky and Slater, "The
Learning Behind Gmail Priority Inbox", 2010
<https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/36955.pdf>;
Tata and colleagues, "Quick Access: Building a Smart Experience for Google
Drive", KDD 2017
<https://storage.googleapis.com/gweb-research2023-media/pubtools/3908.pdf>;
Google's People + AI Guidebook <https://pair.withgoogle.com/guidebook>; Pixel
Phone Help, "Add apps, shortcuts & widgets to your Home screens"
<https://support.google.com/pixelphone/answer/2781850>; Apple's Human
Interface Guidelines, "Machine learning"
<https://developer.apple.com/design/human-interface-guidelines/machine-learning>
and the iPhone guide "Turn Siri Suggestions on or off"
<https://support.apple.com/guide/iphone/turn-siri-suggestions-on-or-off-iph6f94af287/26/ios/26>;
Facebook Help, "Personalise your tab bar"
<https://www.facebook.com/help/2741283262582983>; Slack Help, "Star channels
and direct messages"
<https://slack.com/intl/en-in/help/articles/201331016-Star-channels-and-direct-messages>;
Notion Help, "Navigate with the sidebar" <https://www.notion.com/help/sidebar>;
Linear Docs, "My issues" <https://linear.app/docs/my-issues>; microsoft/vscode
issue #136864 <https://github.com/microsoft/vscode/issues/136864>; ChatGPT
release notes
<https://help.openai.com/en/articles/6825453-chatgpt-release-notes>; Claude
Help, "Use Claude's chat search and memory"
<https://support.claude.com/en/articles/11817273-use-claudes-chat-search-and-memory-to-build-on-previous-context>;
WCAG 2.2, success criteria 3.2.3 and 3.2.4 <https://www.w3.org/TR/WCAG22/>.

## 10. How it was built

The plan was recorded in #332 (20 October 2026) and planned again for building
on 31 October 2026 (the brief in the project's files, `step-4/habits-plan.md`;
the owner's answers Q1 to Q5). Built on 1 November 2026, in this order:

| Pull request | What it added |
| --- | --- |
| #459 | The four tables and the person's own writes (migration `20261101090000`) |
| #460 | The recorder |
| #462 | The nightly summary on the clock, held to the plain rule on the simulated school year (migration `20261101120000`) |
| #463 | Recent and "Last opened" |
| #464 | Remembered choices |
| #465 | Quick links in the side menu, with "Pin", Keep and Remove |
| #469 | The class chooser by the day and same-day work in the person's order, each with "Undo" |
| #471 | "How Rahat arranges your screens", with undo, forget and the two exits, and the one-time notice |
| #481 | NextGen's demo months |
| #484 | "Undo" and "Forget this" kept at the end of every row on the habits page (#482) |
| #486 | Quick links never suggest a page the side menu holds (migration `20261101230000`) |

Since then the side menu's new places joined that list with the pull requests
that added them: the Workspace (#494), Classes (#534), Your chats (#554),
Messages, My pay and Salaries (salaries, pull request 3), and Cover (#864).
Skills from habits came with the Rahat bar in #601 (migration
`20261105120000`). This document replaced the plan on 9 November 2026 (#407).

## 11. Found on the way

- The website's visitor counter, Plausible, ran on every signed-in page and
  sent each page's address outside Rahat (#329). Fixed on 25 October 2026:
  Plausible is off every page.
- Two marks permissions read as built although no screen used them (#330),
  and three stale lines about the product map and a parent-layout comment
  (#331): both closed.
- "Your responsibilities" shows a practical batch's Section twice on NextGen
  (#483, open): the doubled name comes from NextGen's stored group names, not
  from habits.
- The plans described the home page's old five blocks after it became two
  sections (#407): fixed by this document.
