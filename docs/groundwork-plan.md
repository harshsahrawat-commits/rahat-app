---
purpose: The agreed plan for the two pieces of groundwork built before the next type of user, departments and the layer that re-checks what depends on a change, with their pull requests in order
read_when: Building departments, sending a request or a notice to a team, or handling something arranged for a day, a Section or a person that later changes
kind: plan
delete_when: Every pull request in sections 2.6 and 3.5 is merged, and docs/departments.md and the living documents of the flows that plug in describe both pieces as built
verified: 2026-11-23 at cfaeee0
---
# Groundwork before the next user: departments, and re-checking what depends on a change

Agreed with the owner on 20 November 2026, in the planning discussion that
followed the progress review. [The build plan](build-plan.md) places this
groundwork (its step 7): after the flows now finishing (staff leave and
children's leave) and before
[capability 6](adapting-plan.md) and the next type of user. This file is the
detail: what the owner decided, how each piece works, what Rahat has today,
and the pull requests in order.

Both pieces are built once, like the pieces of the build plan's section 4.2,
so that every later flow plugs in from its first day instead of being patched
one issue at a time.

## 1. Why these two come first

The owner, 20 November 2026, on the first: "Disturbing the principal regarding
one teacher's pay is really not what I want. I would rather have just the
finance department handle this." On the second, about a cover left standing on
a day the school later closed (#868): "I would definitely want Rahat to deal
with it smartly. I would definitely want us to build the groundwork to handle
such similar edge cases before the launch video or the demo video."

From here Rahat is built one type of user at a time (the build plan, decision
12). The principal, the office and Finance come next, and what they need most
is exactly these two things: routine work that reaches a team and not the
principal, and arrangements that stay true when the day, the Section or the
person under them changes.

## 2. Departments

### 2.1 The picture

In a real school Mrs Sharma does not know who in Accounts handles her salary
query. She walks to the accounts window and whoever is free helps her. A
department in Rahat is that window: a named team with one shared inbox, that
notices can be sent to, and that the principal sees as one line of counts.

Mrs Sharma presses "I have not received it" under her October payslip. It goes
to Finance. Ms Kapoor holds the job "Payslips" in Finance, so it reaches her
first; she opens it, and Mr Arun, the other member, sees "Ms Kapoor is
handling this". The principal sees only "Finance: 1 open". If Ms Kapoor is
away, it sits under "Nobody handling yet" for the rest of Finance.

### 2.2 What Rahat has today

Checked against `main` at `712f5cd`. Rahat groups staff in four ways, each
built for one job, and none of them is a team the admin sets up.

| Today | Where | What it cannot do |
| --- | --- | --- |
| **Kinds of account**: one per person, chosen by the admin (admin, principal, teacher, counsellor, office, accounts, medical, library and lab, transport, support, and the school's own). A kind decides what a person may see and do | `lib/permissions/catalogue.ts`, [staff kinds](staff-kinds.md) | One per person, so it cannot say "Mrs Iyer is a teacher who also sits in Sports" |
| **Responsibilities**: dated duties the admin gives to anyone, several per person (Class teacher, Arrangement in-charge, Leave approver, Head of department, Examination in-charge, House master or mistress, Club or activity in-charge) | `lib/school/presets.ts` | Each belongs to one person; there is no team |
| **Groups a staff notice reaches**: all staff, the teachers of some Classes, the teachers of one subject. They fill themselves from who teaches what | `lib/notices/compose.ts`, `audience_staff()` (migration `20261029180000`) | Nobody can add non-teaching staff to one |
| **The office as a shared inbox**: "the office" is whoever admits children today; the first clerk to open or answer a request takes it, and the others see who has it | `request_office_today()` and the recipient kind `office` (migration `20261110150000`); [requests](communication.md), "The office and the admin" | It is one fixed team, found from a permission, not a team the admin names |

The office's inbox is a department in all but name, and it is the pattern
departments copy.

Where routing goes wrong today: "I have not received it" goes to one person,
whoever `pay_contact()` names (`app/actions/pay-ask.ts`; [salaries](pay.md)).
If that person leaves and nobody takes the post, the clock moves the request,
its note included, to the admissions office (#860).

### 2.3 The owner's decisions

All of 20 November 2026, answered by number in the project chat. They are not
reopened. They are numbered 1 to 7 here; D1 to D8 and C1 to C5, everywhere in
this plan and in the build plan, are pull requests (sections 2.6 and 3.5).

| # | Decision | The owner's words |
| --- | --- | --- |
| 1 | A department is a team the admin sets up. Any member of staff can be in it, and one person can be in several | "1. a". His own description: "another subcategory under which we can place multiple users, and they would have a bunch of common responsibilities, such as ... a finance department, HR, a medical department, or a sports department" |
| 2 | Every school starts with Finance, HR, Office, Medical, Sports, Exam cell, Transport, Library and IT. Estate is not on the list. The admin creates, renames, switches off and staffs every department, and this is set up when a school is onboarded | "I agree with finance, HR, office, medical, and sports ... I also agree with transport, library, and IT ... this should be something that is configurable through the admin account." The Exam cell (the staff who run exams: the exam timetable, invigilation, question papers and result sheets) stayed on the list after it was explained to him |
| 3 | Work reaches a department's shared inbox: everyone in it sees it, the first to open it takes it, and the others see who has it. Inside a department the admin can also set a hierarchy: an optional head, and named jobs such as a "Payslips" person in Finance | "Yes, I agree with your recommendation, which is option A, but we should also have the option to set the hierarchy within the departments as well. For example, there could be a finance department head, or there could be a person specifically in finance that handles the payslips for all the teachers" |
| 4 | A department with nobody in it must never happen. Rahat is designed so that it cannot | "This should never be a case, and I wanted to make sure it never is." |
| 5 | Being in a department carries the access its work needs, unless a school wants otherwise | "Yes, until a school specifically wants ... certain people to see certain something" |
| 6 | A department may have a head | "we should have an option to have a department head" |
| 7 | Subject departments (Hindi, Science) are departments too, filled automatically from who teaches what, as staff notices already are | "7. a" |
| With these | The principal sees a department as counts only. A salary question goes to Finance and never to the principal | The owner's message that opened the discussion, quoted in section 1 |

What departments do not change: Arrangement in-charge (15 November 2026) and
Leave approver (17 November 2026; [leave](leave.md)) stay
responsibilities given to named people. A leave application still goes to the
person's Leave approver.

### 2.4 How it works

**A department** belongs to one school. It has a name the admin can change, a
state (on or off), and what it is for. There are two sorts. A **work
department** (Finance, Medical) has members the admin names. A **subject
department** (Hindi) has no list to keep: its members are whoever teaches the
subject today, worked out the way `audience_staff()` works out "teachers of a
subject", and its head is whoever holds "Head of department" for that subject.

**Members** are dated, like responsibilities, so Rahat can say who was in
Finance on any day and a leaver stops being a member on their last day. A
member can be of any kind of account.

**Inside a department** the admin can name one **head** and give any member a
**named job**. Rahat ships the named jobs that its own routing uses, starting
with "Payslips" in Finance; the admin can add others in the school's own
words. Work that matches a named job goes to its holder first and falls to the
rest of the department when the holder is away, on leave or has left.

**The shared inbox.** A request can be addressed to a department, exactly as
one can be addressed to "the office" today. Every member sees it among the
items nobody is handling yet; the first to open or answer it is handling it,
with no button to press (the owner, 21 November 2026: "take it" sounds
weird, and Rahat should simply be aware who is tackling a task); the others
see "Ms Kapoor is handling this". Screens never say "take", "Not taken" or
"has this". The head also sees every open item with how long it has waited,
and can hand one to another member. When the person handling an item leaves
the department, or is away past the day it is needed by (at once when it
names no such day), it goes back to the others. The asker never has to
choose a person, and for the work Rahat routes by itself (a salary not
received) never has to choose a department either.

**The Office department takes over "the office".** Today's shared inbox
becomes the Office department's, with the same conversations, so nothing a
parent or a clerk sees changes on the day it lands.

**Notices.** A staff notice can go to a department, beside today's groups.

**The principal's view.** One tile, "Departments", with one line each: how
many items are open and how long the oldest has waited. No names and no
content. Nothing from a department reaches the principal item by item. This
follows the product rule that principals and admins see the whole school as
summary tiles.

**Access.** Being in a department gives a member the access its work needs:
Finance, the salaries (`pay.manage` today); Medical, children's health
information (`health.manage`). When the admin adds someone, the screen says so
in plain words before the tap: "Joining Finance lets Ms Kapoor see every
employee's salary." A school that wants a member to receive the work without
the records unticks that for the person (decision 5's "unless"). A kind of account
keeps granting what it grants today, so nobody loses access on the day this
lands.

**Never empty (decision 4).** Three rules, enforced by the database and not only by
the screens:

1. A department is on only while it has at least one member. The admin cannot
   switch one on without naming its first member.
2. No change is accepted that would leave a switched-on department with
   nobody on any day from today on. The rule is checked by date, not by who
   is "last" today, and it covers every way a department can lose a person:
   removing a member, ending a membership on a date, and giving any member a
   last day at the school. Finance has Ms Kapoor, whose last day of
   30 November is already set, and Mr Arun: removing Mr Arun is refused,
   because Finance would have nobody from 1 December, until the admin names
   someone else or switches Finance off and says which department takes its
   work (rule 3). The screen says why: "Finance would have nobody from
   1 December. Who takes over?" This is the rule that already protects a
   school's last admin, applied to every day ahead.
3. Work is only ever sent to a department that is on. When the admin switches
   a department off, they choose which department takes its work (a small
   school with no HR sends HR's work to Finance), and the Office can never be
   switched off. So every kind of work always has a team with a person in it.

A subject department is on while anybody teaches the subject, which the
admin's set-up gaps already watch ("whole-Section subjects nobody teaches").

### 2.5 Readings taken

Where the owner's answers left a detail open, this plan takes the reading
below. Each can be changed in the planning session that opens the build, with
no rework of what stands above.

- The admin, and nobody else, sets up departments, in School set-up and
  through the Rahat bar by card. A head runs the department's inbox but does
  not add or remove members.
- A new school starts with the Office switched on, holding its admin and
  whoever admits children, and the other eight ready to switch on as the admin
  names their first member. Onboarding ([capability 6](adapting-plan.md)) asks
  the school who is in each.
- Named jobs the admin adds in the school's own words are labels a colleague
  can see ("Ms Kapoor: Fee receipts"). Only the named jobs Rahat ships change
  where work goes, because routing by a free-typed label would be a guess.
- Parents write to the Office, as today. Other departments reach a family only
  when a flow built for that department says so (Medical telling a parent a
  child is unwell, when that user is built).
- Every member of staff can see which departments exist and who is in them,
  as they can see who holds a responsibility today.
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
  open with one person about a salary are not moved to Finance.

### 2.6 The pull requests, in order

"Database" marks a pull request that carries a migration. One database change
is in flight at a time across both lanes (the build plan, section 5). A pull
request that touches who can see what is sensitive under
[the review rules](code-review.md) and gets the security review.

| # | Pull request | Database |
| --- | --- | --- |
| D1 | The records: departments and their dated members, the head and named jobs, the starting list for every school, the Office holding today's office staff, subject departments worked out from who teaches what, the never-empty rules checked by date in the database (with tests for removing a member while the other has a last day set, ending a membership, and a last day at the school), who reads and writes each, tenant-isolation tests and the reverse | Change 1 |
| D2 | School set-up › Departments: create, rename, switch on and off with where its work goes, members, the head, named jobs; departments in "Your responsibilities" on the home page; the admin's set-up gap when a department is down to one member, so a second can be named before illness or leave keeps its work waiting (a department with nobody on a coming day is refused by the database in D1, never only warned about) | Change 1b: the head gets days of its own (`20261121120000`), found while building the page |
| D3 | Work reaches a department: a request addressed to a department, who is handling it (no button: the first to open or answer), hand on and back to the others; the upkeep on the clock when whoever is handling one leaves the department or is away past its day; the counts the principal's tile reads; the admin reading every department's requests; only someone who can sign in keeping a department staffed (#901). The office's conversations move under the Office department, written so the deployed app keeps working while the code catches up | Change 2 |
| D4 | Messages for departments, in two pull requests. Part one: the items nobody is handling yet and the person's own, for each department a person is in, "Ms Kapoor is handling this", and departments in the picker (built: [departments](departments.md)). Part two: the head's list with how long each item has waited, "Hand to" and "Back to the others" (built: [departments](departments.md)) | No |
| D5 | Membership carries access: the access rule reads department membership for Finance and Medical, with the per-member switch for a school that wants otherwise, and the Departments page's plain-words access line ("Joining Finance lets Ms Kapoor see every employee's salary."), moved here from D2 so the page never says what membership does before it does it (built: [departments](departments.md), "Being in a department carries its access") | Change 3 |
| D6 | Salary questions go to Finance: "I have not received it" reaches the Payslips person, then the rest of Finance; requests already open with one person stay with them; `pay_contact()` is no longer called (dropped in a later release). Fixes #860. As built, `pay_contact()` stays as a guard for while Finance is off; the owner wants no school to go live with nobody to handle finance, so onboarding makes sure Finance is on (22 November 2026; decision 19 of [capability 6's plan](adapting-plan.md)) (built: [departments](departments.md), "Salary questions go to Finance"); only while someone in Finance besides the asker can see payslips, which the self-check found D5 made necessary | Change 3b: `pay_finance_route()` (`20261122080000`), where a salary question goes |
| D7 | A staff notice sent to a department, with the notice form's "A department", moved here from D3; and the principal's "Departments" tile (built: [departments](departments.md), "A notice to a department, and the principal's tile") | Change 4: a notice's audience can be a department (`20261122090000`) |
| D8 | The Rahat bar: the admin sets up departments by card; anyone asks "who handles payslips?"; then the finish: `docs/departments.md` as built, the lines this makes untrue in [requests](communication.md), [salaries](pay.md), [staff kinds](staff-kinds.md) and [the school model](school-architecture.md), and a walkthrough as the admin, a Finance member, a teacher and the principal on the Mac. In two parts, both in one pull request (#976), so the Mac runs its checks once. Part one: the bar's read for everyone, the admin's fourteen cards, and `draft_message` writing to a department (built: [departments](departments.md), "Departments in the Rahat bar"). Part two: the living documents finished (built: [departments](departments.md), [requests](communication.md), [salaries](pay.md), [staff kinds](staff-kinds.md), [the school model](school-architecture.md)) and the walkthrough on the Mac, run on 23 November 2026 (recorded in [departments](departments.md), "What is built: departments in the Rahat bar") | No |

Eight pull requests and six database changes.

## 3. Re-checking what depends on a change

### 3.1 The picture

On Monday the Arrangement in-charge confirms Ms Rao to cover Mr Mehta's Period
4 Maths in 4-A on Friday. On Wednesday the admin closes Friday for Classes 1
to 5. Today nothing happens to the cover: Rahat stopped counting it (#870),
but it still stands, and the Substitution page for Friday lists no lessons, so nobody
can call it off (#868).

With this layer, the moment the admin saves the change, the in-charge gets one
card: "Friday 27 November is now closed for Classes 1 to 5. Call off Ms Rao's
cover of 4-A, Period 4?" One tap calls it off and tells Ms Rao and Mr Mehta.
Nothing changes without that tap.

### 3.2 The general pattern, and what Rahat does today

Much of what Rahat holds is arranged for a **day**, a **Section** or a
**person**: a cover, a leave day, a marks deadline, a notice with a date, a
reminder, a consent form, a test, a meeting, a cover of the register. When the
day changes (a holiday, a half closure, an exam week moved), the Section
changes (a child moves, a group closes) or the person changes (a teacher
leaves, goes on leave, hands over a responsibility), whatever was arranged on
top can quietly become wrong.

Today Rahat handles these one case at a time:

- A request moves when a Class teacher changes or a person leaves
  (`requests_upkeep()`, migration `20261110150000`).
- A leaver's Class teacher post, other responsibilities and teaching end on
  their last day (#323, requests' R1).
- A cover of a lesson the school does not teach that day is left out of the
  counts and the screens (`coversTaught()`, `lib/timetable/cover-count.ts`;
  [the timetable](timetable.md), "Counting covers").
- A timetable change must wait until no cover stands on the lesson.

Each was found by a review or a walkthrough after the flow was built. The
layer makes the question part of building a flow: "what does this stand on,
and what should happen when that changes?"

### 3.3 How it works

**One registry, in code.** Each flow that arranges something registers two
things: a **finder**, which answers "what of mine stands on this day for these
Classes, on this Section, or on this person?", read from the flow's own
records, so there is no second copy to drift; and a **choice** for each kind
of change, one of:

- **Ask its owner**, with one card that names the change and the proposed
  step ("Call off", "Move to Monday", "Hand to Mr Verma"), and "Keep" beside
  it. This is the default for anything a person arranged.
- **Keep it and note it**, where nothing needs doing but the owner should
  know.
- **Work it out again**, for what Rahat only counts or shows (the bell's two
  school days, covers this month), which already follows the calendar and
  needs no card.

**One list of what was raised.** Each card is recorded with the change that
raised it, who it is for, and what they chose, so it is raised once, shows in
"Waiting for you" and the bell like any other item, and can be read back
later. Taking a change back (the holiday is removed) withdraws the cards it
raised that nobody has answered, and raises the reverse where something was
called off.

**When it runs.** At the moment of the change, from the action that makes it
(saving a calendar day, approving a leave, giving a last day, moving a child),
so the owner hears at once; and once a night on the clock as a safety net.

**Whose tap.** The card goes to whoever owns the arrangement: the Arrangement
in-charge for a cover, the organiser for a meeting, the sender for a notice's
deadline, the admin where nobody else does. Rahat never calls off, moves or
sends anything to a family on its own because of a change.

### 3.4 Readings taken

- #868 was settled on 17 November 2026 as "the cover stays on the record and
  is not counted", with no database change. The card in 3.1 replaced that
  settlement with C1, and [the timetable document](timetable.md) says so.
- A cover the in-charge keeps stays as it is today: on the record, not
  counted on a day its lesson is not taught, and standing again if the holiday
  is taken back.
- The cases are written down as a table of tests (a change, an arrangement,
  the expected outcome) that runs in CI with no model, so a new flow adds its
  rows in the pull request that builds it.

### 3.5 The pull requests, in order

| # | Pull request | Database |
| --- | --- | --- |
| C1 | The registry and the record of what was raised, with the first case end to end: a calendar day closed for some or all Classes against confirmed covers, the in-charge's card, "Call off" with its own reason on the cover, and the reverse when the holiday is taken back. Closes what is left of #868. Built as [the re-check](recheck.md): the registry is `lib/recheck/registry.ts`, the record `recheck_cards`, and the safety net runs hourly on Rahat's clock rather than nightly | Change 1 |
| C2 | The same change against everything else dated: a meeting or class on My calendar (the organiser's card), an exam week's "Marks due by" and a test's date, a notice's deadline and its bring-back, a reminder, a leave day. Built as [the re-check's "Everything else dated"](recheck.md#everything-else-dated): meetings, tests and an exam week's "Marks due by" ask their owners, a notice's sender gets a note when its deadline closes, and a leave day of staff or of a child is recounted, each worked out from the flow's own records as it is read, with Keep kept in `cleared_items`, so `recheck_cards` (covers only) needs no change. A reminder gets no note when its day closes: it goes off at its own time, school open or not (the owner, 23 November 2026, in place of the note to a reminder's owner listed on 20 November). A notice's bring-back joins when the clock that sends it is built | No |
| C3 | A person changes: a last day, an approved leave or a responsibility handed over, against the covers they were to take, the meetings they organise, the leave applications waiting on them, and the department work they hold (after D3). The admin sees it as they set the last day: "Three things stand on Mr Arun after 30 November", each with who would take it. Built as [the re-check's "A person's last day"](recheck.md#a-persons-last-day): `staff_leaving_stands()` lists, for the admin, what stands on a person after their last day with who takes each, on their page once the day is saved; and, with #921, moving the day later or clearing it gives back what the day ended (`staff_leaving_ends`, `staff_left_back()`). An approved leave and a responsibility handed over already follow live rules, so they need nothing new | Change 2 |
| C4 | A Section or a child changes: a child moves Section or leaves, or a teaching group closes, against the meetings and extra-lessons groups they are in and what is addressed to them and not yet done. Built as [the re-check's "A Section or a child changes"](recheck.md#a-section-or-a-child-changes): whom a meeting invites is read each day, so a child's move or leaving needs nothing, and a meeting's organiser gets a note in "For your information" when a teaching group it invites closes (`meetingReachNotes()`) | No |
| C5 | The finish: the table of cases as tests in CI, the living document, each flow's own document brought level, and a walkthrough on the Mac | No |

Five pull requests and two database changes. C2 to C4 may each find a small
change the database needs (a reason added to a list, as C1 does); such a
change takes its own turn in the queue.

## 4. Order across both

The two pieces share no files, so they run in the two lanes side by side:
departments in one, the re-check layer in the other. The database changes
queue in this order: D1, D2, C1, D3, D5, D6, D7 (D6's small change was found
while building it). C3 uses D3 and comes after it.
Thirteen pull requests and seven database changes in all. One issue goes in ahead of
them, in the first database turn (the build plan, decision 18): #310, where a
member of staff can still read a parent's link to a child after the parent
has denied it ("this is not my child"). It is a fix to one table rule, which
must keep the admin's and the office's read of denied links, because the
office's "This isn't my child" item is built on it. Departments widen who
reads what, so they should stand on a rule that is already right. (Built on
20 November 2026, with the owner's answer that the admin and the office keep
that read: migration `20261120210000_staff_do_not_read_denied_links.sql`.)

D1, D3 and D5 are sensitive (who can see what), and so is anything C1 to C4
change under `supabase/`: each runs on a careful thread, gets the security
review, and gets its own browser check on the Mac. The rest share checks as
small pull requests do (`CLAUDE.md`, "Claude Code projects").

Each piece opens with a short planning session with the owner, as every flow
does: the plain picture, the readings above, and only the questions that are
still his.

## 5. Sources

- The owner's messages in the project chat on 20 November 2026 (17:30, 17:45
  and 17:55 UTC), and the homework prepared for that discussion (the project's
  files, `progress/next-plan-homework-20-nov.md`, read at `847b1fe`).
- The code and documents named above, read at `16256f1` and checked again at
  `712f5cd`; issues #860, #868
  and #870.
- How others send work to a team: help desks route a ticket to a group and
  any agent in it picks it up (Freshdesk and Zendesk groups); Microsoft 365
  has shared mailboxes a team owns together; school ERPs such as Fedena keep
  employee departments for records and payroll, not for routing
  (fedena.com/feature-tour, read 20 November 2026).
