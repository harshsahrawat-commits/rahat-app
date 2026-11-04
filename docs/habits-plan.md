---
purpose: The agreed plan for capability 4, an interface that learns each person's habits, before it is built
read_when: Planning the other capabilities, combining the five plans, or building capability 4
kind: plan
delete_when: The habit-learning slots are built and a living document describes them as they are
verified: 2026-11-04 at 27c0dd5
---
# Capability 4: an interface that learns each person's habits

Agreed with the owner on 19 and 20 October 2026, one sub-point at a time, in a
session that planned this capability alone, with one research session beside
it. The owner's process: each of the five capabilities (memory; an agent for
every user; people reaching each other through Rahat; an interface that learns
each person's habits; documents worked on inside Rahat) gets its own planning
session, then all five plans are put together, their relations checked, gaps
found, and only then is anything built. So **nothing here is built**, and
nothing is built from this plan alone. Four documents are given inputs and are
not repeated: the [memory document](memory.md) (capability 1), the
[agents plan](agents-memory-learning-proactive-plan.md) (the agents' memory,
learning, proactive behaviour and the backbone), the [agent plan](agent-plan.md)
(capability 2) and the [communication plan](communication-plan.md)
(capability 3). The code facts below were checked at `78fc873`; check them
again before building. The owner's framing, from the reference document of
9 October 2026: observe normal usage for about a month before adapting
anything; start with shortcuts, suggested defaults and work queues; keep
navigation stable, adaptations reversible and permissions unchanged; nobody
describes a preferred workspace in a prompt. The owner's guide for the whole
capability (20 October 2026): Rahat will grow many features and many tabs, and
this capability is what keeps each person's daily work one tap away however
big the menu becomes; the experience stays simple, easy to understand, and
gets the work done.

Two words. In planning prose this document says "adaptation" and "habit". On
Rahat's screens the words agent, assistant and AI do not appear (the owner,
17 October 2026); what Rahat did by itself reads "Rahat put this here because
you open it most mornings", and the page under a person's name is called "How
Rahat arranges your screens".

**Changed on 25 October 2026**, when the five plans were put together in the
[build plan](build-plan.md), with the owner: the home page has five blocks in a
fixed order (the lead, "Waiting for you", "Today for you", "Since you last
looked", Quick links), built for every kind of account in group 1 before this
capability; the nightly summary runs on the one clock; a leaver's summary
follows the grace period of the build plan's decision 8; the arrangement keeps
its own table. Nothing else here changes.

**Changed on 26 and 27 October 2026**, with the owner, while the home pages
were built: one home page for every member of staff, which Rahat fills from
what the person holds (decision 15), with two sections, "Waiting for you" and
"For your information", beside "Your responsibilities" (the build plan,
decision 3). Slot 5, "Today, for you", is part of "Waiting for you": the day's
register is an item there until every child is marked
([register-item.ts](../lib/waiting/register-item.ts)). The lead (slot 1) is
not on the page today; where it fits the two sections is for this capability's
own planning. Quick links go into the side menu.

**Changed on 31 October 2026**, with the owner, when habits was planned again
for building (the brief in the project's files, `step-4/habits-plan.md`; #407).
Slot 1 has no block of its own: a screen the person usually opens that is not
already waiting becomes a suggested Quick link, and inside "Waiting for you"
habit breaks ties between items equally urgent and due the same day, in place
of today's alphabetical last step ([items.ts](../lib/waiting/items.ts)), so the
home page keeps exactly its two sections (Q1 a). Quick links sit under the
school's own places in the side menu with a small "Quick links" heading, so
nothing above them moves (Q2 a). Parents stay out (decision 13 stands, Q3 a).
There is no real-teacher week: the gate is a simulated school year that runs
in minutes as an automated test, and a walkthrough on the Mac; real teachers
first use habits at the first pilot school (Q4). Students opens on a search
box, then Recent, then this session's children by Class and Section (Q5 a,
#445). The build is seven pull requests and two migrations: the tables and
every write first (`20261101090000`), the nightly summary's function with the
pull request that uses it. Where a line below still speaks of "the home lead"
or "the lead block", read the suggested Quick link and the tie-break.

**Settled while building, 1 November 2026** (habits pull request 3, the
nightly summary). "Not already waiting" is read as: the register is never a
suggested Quick link, since a Class teacher's own waits in "Waiting for you"
every morning and any other is a choice in "Take attendance for another
class", which the pre-fill by habit serves; a person may still pin one. The
silent scores of the pre-fill and the tie-break guess from the habits the
plain rule found the night before, ahead of the four steady weeks, so a
weekday habit can gather its 20 occasions within a term; either guess still
shows only once its habit is shown. The pre-fill beats the last choice only
for someone whose Section depends on the day; for someone who covers the same
Section every week the last choice already opens on it, so the pre-fill stays
off for them, as decision 8 asks. The simulated school year's weekday teacher
therefore covers 7-C on Tuesdays and 6-B on Thursdays. Each guess carries its
line and "Put it back" like any change: the nightly summary switches the
pre-fill and the tie-break on for a person as a change Rahat made once its
score passes and a shown habit gives it work (`habits_switch_guesses()`), and
after two "Put it back" of the same guess its bar rises from 80% to 90%.

## 1. What this is for a school in daily use

A good staff room knows its people without being told. The Class teacher of
8-B is at the register at 8:10; she writes her remarks after the last bell; on
Tuesdays she covers 7-C's first period. The office opens the applications every
morning in admission season and never in July. Capability 4 is Rahat noticing
the same things and quietly putting each person's usual work within one tap at
the moment it is usually wanted. At 8:10 Ritu's home page leads with "8-B's
register, 12 of 35 marked"; on Tuesday 7-C sits first in her list of other
Sections; the children she opened this week sit above the full list. Nothing in
the menu moves, nothing is hidden, and every such change carries one line,
"Rahat put this here because you open it most mornings", with "Put it back"
beside it. Nobody describes their workspace; they work, and Rahat arranges
around them. In the design system's terms, the frame stays fixed and a few
places inside it learn.

**What Rahat watches.** Four facts about each visit, all in Rahat's hands once
the page is shown: which screen was opened (its address pattern, not its
contents), when (Indian time to the minute, and the weekday), about which
Section, child, application, or for the admin which staff member or Class (the
id in the address, so "8-B's register", not what was on it), and which screen
it came from. Which actions were completed is
already recorded by the ledger for most actions ([events.ts](../lib/events.ts),
written on their success path or by the database function they call); a person
changing their own name, phone or sign-in email records nothing
([my-details.ts](../app/actions/my-details.ts)). What it never watches:
keystrokes, the mouse, scrolling, how long a page stayed open, anything typed,
anything in another school, anything on a device the person is not signed in
on. Shortcuts,
defaults and a queue need only "which door, when, about what"; anything finer
is surveillance, and the people Rahat is for would be right to distrust it.
Who may read the record: the person alone, on their own page; not a colleague,
not the principal, not the admin, the same rule as the diary (the memory plan,
decision 3); the Rahat team on the database for support. Parents are outside
this capability in its first version (decision 13): nothing on the parent side
adapts, and the one thing kept about a parent's visits is the "last looked" mark
that dates their "New" tags, as for staff.

**The five places that may change, each with a by-hand version first.** The
owner's intent is that every flow is designed so a person can do it by hand;
here the hand version is the person arranging their own screen, and the
adaptation is Rahat offering the same arrangement. No model decides any of
them: counting by weekday and hour, recency and "your last choice" are enough.

| Slot | By hand | What adapts | From when |
| --- | --- | --- | --- |
| 1. What the home page leads with | Nothing to do; it is the first block | The content of one fixed block at the top of the home page: the one thing this person usually does first at this hour, "8-B's register, 12 of 35 marked" at 8:10, "Applications, 4 waiting" at 10:00 for the office. Where a person lands never changes: everyone arrives at the home page, the admin at School set-up, except that a person whose sign-in lapsed on a page is still sent back to it, as today (`/app` with `next`, [redirects.ts](../lib/redirects.ts)). An occasion for the lead is the day's first opening of the home page, whenever it comes. The page's section order never changes; the block changes at most once a day, at the first opening, never while the page is open | After the person's own silent month and its pass mark |
| 2. Quick links | "Pin this page" on any screen, up to four pins | A suggested link fills an empty place among the four, marked "Suggested", one tap to keep or remove; a pin is never replaced; at most one suggestion changes a week | Pins from day one; suggestions after the month |
| 3. Recent | Nothing needed | A "Recent" block above long lists: the Students page (since #445 a search box, then this session's Sections folded until opened; Recent goes under the search box, [students/page.tsx](../app/[school]/students/page.tsx)) and the "another class" chooser (every Section in the school's order, [AnotherClass.tsx](../app/[school]/AnotherClass.tsx)). Plain recency, duplicates removed, about five to ten items, each removable; the list below keeps the school's order | Day one |
| 4. Remembered choices | Nothing needed | A picker or filter opens on the person's last choice, shown as the chosen value, reset in one step: the applications list's filters (today only in the address, [admissions/page.tsx](../app/[school]/admissions/page.tsx)), the entry Class on the claims page, the Section in the chooser. A pre-fill by habit (a different Section by weekday) is a guess and waits for the month; built 1 November 2026: once a person's own score switches it on, the chooser opens on the Section they take on that weekday, with its line and "Put it back", and so does the tie-break in "Waiting for you", which moves the person's usual pages ahead of the rest only among items equally urgent and due the same day, its line shown only on a day it moved something ([guesses.ts](../lib/habits/guesses.ts)). Precedent: the Admit form already suggests the Section with the most free seats, "(suggested)", by a rule ([AdmitForm.tsx](../app/[school]/students/admit/AdmitForm.tsx)) | Last choice from day one |
| 5. "Today, for you" | Nothing needed | The person's work for the day, ordered by rules about the work (what is due today, overdue, their own Sections), fixed for the day, each item marked done or not from the records; habit breaks ties only, and never hides an item. "8-B register, not marked yet", "Applications, 4 waiting". Since 26 October 2026 part of "Waiting for you" (above) | Day one, from the records |

Capability 1's "Since you last looked" and "Coming up", capability 2's "while
you were away" and capability 3's "Waiting for you" are blocks of their own and
slot 5 does not repeat them. The home page is collecting blocks from four
capabilities; the combined session lays it out, and capability 4 brings the
slots and their rules.

**What never changes, for anyone.** Navigation: the menu's items, their order,
their names, where any link leads, every address; consistent navigation and
identification are rules of WCAG 2.2 itself (3.2.3, 3.2.4), and Microsoft's
Office 2000 menus that rearranged themselves are the lesson. Permissions: the
database decides as it does today; a suggestion appears only if the person
reaches that Section or child today, re-checked when the page is drawn through
the same functions the screens already ask (`codes_for_child`,
`codes_for_section`); usage never grants access and never hints at a record the
person cannot open. The words: the school's own words and Rahat's copy.
Anything another person sees: adaptations are per person; the register and a
child's page show the same records to everyone who may see them. The records:
nothing in the register, a child's record or School set-up changes. The frame:
the side menu, the header, the type scale, the colours, the shared parts;
adaptations live only in the five slots. Nothing is ever hidden or demoted
because of habit. Nothing moves while a person looks at it.

**Where a person sees it, and how they undo it.** Every adapted slot carries
one short factual line about what the person did, "Rahat put this here because
you open it most mornings", never a feeling and never so specific that it feels
like watching, and beside it "Put it back" (one placement) or "Don't suggest
this". One tap undoes it and Rahat remembers: a removed suggestion is not
offered again for four weeks, and after two reversals of the same slot that
person's bar for it rises. For a plain Recent block the heading "Recent" is
explanation enough. The first time a slot changes for a person, Rahat says so
once, with a link to their page. Under the person's name, beside capability 1's
"My memory", the page "How Rahat arranges your screens" lists every adaptation
in force with "Put it back", every habit Rahat has noticed in words ("most
mornings at 8:10 you open 8-B's register") each with "Forget this", and two
exits kept apart: "Stop changing my screens", which puts everything back and
keeps what was noticed, and "Forget everything", which also removes the record
and keeps the switch itself, so recording stays off, and the pins the person
made by hand.
Pins a person made by hand are never touched. During the silent month the page
carries one line: "Rahat is learning how you use it; nothing changes for about
a month." Nothing about it appears on the home page.
Built 1 November 2026 ([page.tsx](../app/[school]/me/habits/page.tsx),
[arrangement.ts](../lib/habits/arrangement.ts)): the page opens from My details,
says each habit as "Most Tuesdays around 9 am, you open 7-C register", and,
once an exit is on, offers "Let Rahat arrange my screens again" (the owner's
answer on that is pending; recommended yes). The one-time notice sits under
the greeting on the home page, and under the introduction on School set-up for
the admin, from the first change Rahat makes for the person until they press
"See what changed" or "OK"; it is kept as a remembered choice.

**How it sits in the fixed frame.** Staff have the side menu down the left
since 26 October 2026: the Rahat name to the home page, Home, Students,
Admissions for whoever admits children, School set-up for the admin, then the
person's name, My details and Sign out
([SideMenu.tsx](../components/app/SideMenu.tsx);
[product look](product-look.md), "The side menu"); parents have their own side
menu since the same day, with Home, each child, the Welcome guide and the bell
([ParentSideMenu.tsx](../app/parent/ParentSideMenu.tsx)), and nothing on it adapts. The Quick slot's home is the menu's top
group, where Slack keeps Starred and Notion keeps Favorites; the fixed groups
below it never change. The slots use what the design system has: the card, the 15px muted
line, a text button, no new colour, no badge, Lucide icons when they arrive.

**Five people, on the screens that exist at `78fc873`.**

| Person | Exists today | Adapts first, on today's screens | Waits for a flow that does not exist |
| --- | --- | --- | --- |
| Class teacher of 8-B, teaches Maths to 7-C | The home page with "Your class: 8-B" in "Waiting for you", today's count and Take attendance ([page.tsx](../app/[school]/page.tsx), [register-item.ts](../lib/waiting/register-item.ts)); the another-class chooser; Students; a child's page by the access rule; "For your information" with the children new to her classes | 8-B's register leads at 8:10; 7-C first in the chooser on Tuesdays; Recent children; a pinned register | Remarks after the last bell, the owner's own example: no remarks table or screen exists. Marks entry and Publish at the usual time: the database is complete ([access rule](../supabase/migrations/20261003180000_access_rule_in_force.sql)), no screen reads or writes it. Her teaching-group pages |
| The office | Applications with filters, each application, Accept, claims, lists, draws, questions; Admit a child; Students; a child's record with the parent's sign-in; the home page's "Waiting for you" with "New applications", "Questions from parents" and "Checking claims" for each entry Class ([admissions-items.ts](../lib/waiting/admissions-items.ts)) | Filters remembered; in season Quick holds Applications, Questions and Admit a child, and the day's work says "4 waiting"; out of season those fade and Students leads. Season is read from the usage itself, not from a setting | Moving or withdrawing a child (database functions, no screen); documents on a child; notices; fees |
| The principal | Find a child; details, family and health. The home page shows "All clear" under "Waiting for you" and lists what they hold under "Your responsibilities" ([page.tsx](../app/[school]/page.tsx)) | Recent children; a pin or two. Thin | What the principal's responsibilities bring to the home page (decision 15); attendance across Sections (the "see any Section's attendance" tick is used by no screen); published marks |
| A parent | Confirm the children, each child's page (today's mark, "Waiting for you" with a child marked absent today, "For your information" with the absences of the last 30 days, the register and details), the bell, the welcome guide, My details | Nothing (decision 13) | Results, remarks and notices (the parents' dashboard builds 2 to 5); then this capability returns to the parent side |
| The admin | School set-up (11 screens), with the set-up's gaps in "Waiting for you" at its top, on the home page and in the bell ([setup-items.ts](../lib/waiting/setup-items.ts)); Students, Admissions | Recent staff and Classes; Quick holds Staff and Who teaches what around a session's start; the session and Class last viewed are remembered in Subjects. The admin sees nobody else's habits | Nothing in particular; the gaps list is capability 2's |

**The flows that must exist for the full picture.** Remarks; the tests and
marks screens; Rahat's own home page for every member of staff (decision 15:
one home, filled from what the person holds, the same in every school, which
is the manual flow this capability learns on top of; since 27 October 2026 it
has "Waiting for you", "For your information" and "Your responsibilities"); attendance across Sections for the
principal and the office; placing, moving and withdrawing children; notices;
homework; timetable and periods; fees; leave; PTM; the parents' results,
remarks and notices; and the side menu that should hold the Quick slot. None
exists at `78fc873`. Until each exists the slots learn only from the 47
screens that do ([product map](product-map.md)), and the table above is the
honest size of version 1's adaptation. The mechanism itself waits for none of
them; the combined session orders them.

**The owner's principle for every version** (16 October 2026): every version
does less and does it perfectly, because one bug or one confusing moment loses
a school's trust for good; a slot that fails its gate is cut from the version
rather than shipped.

## 2. Foundations that do not exist yet

Capabilities 1 to 3 plan the diary, the agent and the requests; none of it is
built, and this capability needs none of it to work. The table lists what
capability 4 needs against the code at `78fc873`.

| Piece | Exists today | Capability 4 adds |
| --- | --- | --- |
| **The usage record** | Nothing of Rahat's own. The ledger records actions with actor and time, is write-only for signed-in people (its read grant was revoked, [20260801220000](../supabase/migrations/20260801220000_provenance_and_ledger_floors.sql)) and is read by no screen; `middleware.ts` refreshes the session and logs nothing; the only browser-stored state is the public apply form's draft, the sign-in's pending code and the remembered-device cookie that sets the session's length. No outside counter either: Plausible, which the root layout loaded on every page, the signed-in app included, so that page addresses carrying a school's slug and a child's id left Rahat, is off every page since 25 October 2026 (#329, step 0) | One table of screen visits: school, person, the screen's address pattern, the Section, child, application, staff member or Class id in it (the last two for the admin's Recent, from `/admin/staff/[staffId]` and `/admin/classes/[classId]`), the screen it came from, the time. Written only once the person has really opened the page: a small client part on each staff page reports the visit after the page is shown, because Next.js may render a page or layout in advance when a link to it comes near the screen, and a write from the page itself would then record screens the person only saw a link to (Next.js 15 prefetching guide, "Triggering unwanted side effects during prefetching", which recommends this client pattern; Context7, 20 October 2026). The page is already on screen, so no page gets slower; best-effort like the ledger, so a failed write never breaks a page. Row rule: the person's own rows only, the pattern `staff_update_self` already uses ([20261003120000](../supabase/migrations/20261003120000_staff_presets_and_abilities.sql)), with `my_staff_id`. A person at two schools has two records. Nothing for parents. The ledger is left alone |
| **The rules, and the nightly summary** | Indian time is fixed throughout ([dates.ts](../lib/dates.ts); `todayInIndia()` in [register.ts](../lib/attendance/register.ts)); no scheduled job anywhere | Every night in Indian time, for each person, the last 20 school days on which they opened Rahat: which screens, on which weekdays, at which hours. A habit is a screen opened on at least 60% of those days in that hour, 12 of 20 mornings or 3 of 4 Tuesdays. The pages everyone lands on after signing in, the home page and the admin's School set-up ([redirects.ts](../lib/redirects.ts)), are never habits themselves; the home lead is scored on the first screen opened from them. The slots read that one summary row, so drawing a page costs one small read. Each summary is kept, not overwritten, as the person's habit history (decision 4), so the seasonal shifts that history promises survive the 90-day deletion of raw visits; the slots read the latest. Steadiness: a habit holds four weeks before it shows and is absent four weeks before it goes, so a holiday or an exam week flips nothing; a suggestion put back stays away four weeks; "Forget this" removes that habit from the kept summaries and records when it was forgotten, so the next night ignores the earlier visits for that habit alone; the visits stay for Recent and for any other habit they support, and a habit formed again from later visits takes the usual four weeks to show; the home lead changes at most once a day and a suggested Quick link at most once a week. Remembered choices are "your last choice on this screen", kept as the control's value in "The person's arrangement, and undo" below, not read back from the visit record, which holds only the address pattern and the id in its path. Zero model calls. The job runs under Supabase Cron (`pg_cron`; at most eight concurrent jobs and ten minutes each, deletions in batches of five thousand; Context7, 19 October 2026) |
| **The silent month, scored per person** | Nothing | A person's month is 20 school days on which they opened Rahat, not calendar days; a new teacher's month starts at her first sign-in; holidays do not count. Rahat has no school calendar yet (calendars are planned, [product architecture](rahat-product-architecture.md)), so a school day here is a day on which the person opened Rahat: holidays and leave, when they do not open it, do not count, and someone who works through a break, as the office does in admission season, keeps learning. During it Rahat records what each guessing slot would have shown and whether the person went there, and scores plain recency the same way as the baseline the home lead and a pre-fill by habit must beat (decision 8; a suggested Quick link has its own bar of 50%). A slot appears for a person only when their own score passes (section 3); some people wait longer for some slots, and a person with no routine may never see a lead block, which is correct for them. Recent and remembered choices need no month |
| **The person's arrangement, and undo** | No per-person state (the memory plan plans a `last_seen_at` row) | A second table: each person's pins, remembered choices, dismissed suggestions, items removed from Recent with the time of removal (one returns only when the person opens it again after that), habits forgotten with "Forget this" and when, the two exits and every change Rahat made, with the rule and the evidence in words ("shown because you opened it on 17 of 20 mornings"). Undo marks the change reverted and keeps the line, so the page can show the history. When a rule changes between releases, the adaptations a person has already seen stay as they were and the change is recorded on their page. It keeps its own table, because it keeps a history; the small markers and switches live in the one per-person row (the build plan, section 4.2) |
| **Three tiers of keeping** (decision 4) | Nothing | Raw visit rows for 90 days, deleted nightly in batches. The person's habit summary for as long as they are at the school, so that after two years Rahat knows that Ritu's rhythm shifts in exam weeks and in March; removed seven days after the person's last day, hidden from everyone in between and restorable by the admin in case the leaving date was wrong (the [build plan](build-plan.md), decision 8, 25 October 2026). A no-names view by school and by kind of account ("office accounts open Applications most between 10 and 12 in April"), kept for good, readable by the Rahat team only (decision 12), never naming a person. All three tiers, and the person's arrangement, are kept in Rahat's database only, with no copy in Supermemory (the owner, 20 October 2026) |
| **The slot contract and the recorder** | Cards, lists and empty states are written inline in Tailwind; no shared card, list or table part ([product look](product-look.md), #272) | One function per slot that the pages call (what leads, quick links, recent of a kind, the remembered value of a control, today's work), each returning items already re-checked against the person's reach through `codes_for_child` and `codes_for_section` and against the destination screen's own check (Applications asks for `pupils.admit`, [admissions/page.tsx](../app/[school]/admissions/page.tsx)); a pin to a screen the person can no longer open is set aside, not deleted, and returns if they can open it again; the recorder's single call; the "because" sentence templates; the fixture format. Fixed in step 1 so that the screens in step 4 share no files |
| **Where a model earns its place** | One bounded Claude call in the product ([setup-kinds.ts](../app/actions/setup-kinds.ts)) | Nowhere in version 1. The "because" sentences come from templates; noticing that a person repeats the same steps is counting, and proposing it as a skill is capability 2's flow: from 4 November 2026 the Rahat bar's skills reuse this nightly count, over the same silent month, with the same 60% bar and four-week steadiness (the agent plan, decision 6). One bounded JEV judgement, "is this borderline pattern worth suggesting?", is measured against the plain threshold at the gate, as section 7 of the [product architecture](rahat-product-architecture.md) requires; if it is measurably better it is adopted from a later version, never in version 1, so version 1 has no model spend. Capability 2's agent is the spoken door to the same arrangement operations ("pin the register for me", "why is this here?"), a relation for the combined session |
| **What is measured from day one** | Nothing | Per person and per slot: occasions (a chance for a slot to help); would-have-been-right, against plain recency; the person's own revisit ceiling; hits and utilisation once live; time to target; reversals ("Put it back", "Forget this", the exits, an unpinned suggestion, a pre-fill changed at once). Plus the owner's measure of the whole: taps to reach today's work, and the share of work started from the home page or a Quick link rather than by hunting through the menu. Withdraw a slot for a person if, after four live weeks, its hit rate is below half its silent-month score |
| **Cost** | Nothing | No model spend. At NextGen's size about 1.5 million visit rows per 90 days, well within the database plan; one write after each page; one nightly job; no new service and no new vendor |

## 3. The order of dependence inside capability 4, and the gate

This is an input to the combined session, not a list to start building from.
Capability 4 stands alone: it needs nothing from capabilities 1 to 3 to work
and waits for no missing flow. The owner's intent is that nothing is bolted
on and each flow is designed to work by hand first, a design principle and not
a build order (the owner, 21 October 2026, withdrawing the rule in `AGENTS.md`
that said it): the design here starts from a person pinning a page and opening
a list, both of which work with no learning, and the suggestions sit on that
path. Four relations are the combined session's: the home page, which collects
blocks from four capabilities; whether this capability's arrangement state
shares capability 1's per-person state row; the side menu (#272), where the
Quick links finally live; and the fixed home page per kind of account
(decision 15), which must exist before most people have anything to adapt.

| Step | What is built | How | Pull requests |
| --- | --- | --- | --- |
| 0. Plausible off | The counter's script leaves every page, the website included (#329; decision 3 as changed on 25 October 2026) | Done, in the pull request that started the script rule's trial (#351) | 1 |
| 1. Interfaces | The three tables (visits; the habit summary with the person's arrangement; the no-names view), their row rules and tenant-isolation tests; the recorder's shape; the slot contract; the nightly job's shape; the "because" sentence templates; the fixture format; the one migration | One pull request, alone, first | 1 |
| 2. Recorder and nightly job | Writing a visit after each page is shown; the summary, the 20-school-day rule, the four-week steadiness, suppression after "Put it back", the silent scoring; the 90-day deletion | One pull request, alone, second; no screen changes | 1 |
| 3. Fixture and gate | Simulated visits for 20 NextGen staff over 25 school days (one planted weekday habit over 20 weeks), with planted habits, planted unpredictable people, a two-week holiday, an exam week and noise, as a Rahat test fixture (NextGen's data holds records, not clicks); the measurements below, reported | One pull request of tests and a report | 1 |
| 4. Screens | Six side by side in worktrees, Claude Code and Codex, sharing no files beyond the slot contract: the tie-break in "Waiting for you" (31 October 2026, in place of the lead block and "Today, for you"); Quick links (pin by hand, then suggested); Recent on Students, the class chooser and the admin's Staff and Classes; remembered choices on the applications filters, the claims Class, the chooser and the session and Class in the admin's Subjects; "How Rahat arranges your screens" with undo, forget and the two exits; the one-time notice and the month's line | Parallel | 6 |
| 5. Finish | The teacher trial (below); a walkthrough in Chrome as a teacher, the office, the principal and the admin on a local production build; the product map and the documents; the migration promoted with the owner's approval, the rest merged on green, overnight in Indian time | Sequential | about 2 |

About twelve pull requests, one migration. Every pull request follows the rule
in `AGENTS.md` ("How a change moves"): the builder labels it `built-by-claude`
or `built-by-codex`, the other agent reviews it, and the builder merges only a
clean review. What step 1 must fix so that step 4's worktrees never touch the
same file: the tables' columns, the summary's shape, the slot contract, the
recorder's call, the sentence templates and the fixture format. The stray
`.claude/worktrees` folder fails local lint and tests until #294 is fixed, so
the parallel steps exclude it as the earlier plans did.

### The gate

Measured on the fixture in the local database after steps 1 to 3. A bad number
changes the foundation before any screen is built on it; a slot that fails is
cut from the version. Every row but the last two runs at step 4's start,
against the operations alone; the teacher trial and the walkthrough need the
screens and run as the first part of step 5.

| What we measure | Pass mark |
| --- | --- |
| Planted habits found; false habits invented from noise | All found; at most one false habit across the 20 people |
| The silent score of the home lead, of a pre-fill by habit and of suggested Quick links, computed as production would, per person | Shows exactly where the rule says: for the planted steady people the lead and a pre-fill by habit each pass at or above 80% over at least 20 occasions spread across at least 3 weeks and beat plain recency (the research's wording behind decision 8; a weekday pre-fill has one occasion a week, so one planted weekday habit runs for 20 weeks), a suggested link at or above 50% with its destination opened on at least 5 occasions in 3 different weeks; for the planted unpredictable people every guessing slot stays hidden |
| The two-week holiday and the exam week | No slot flips |
| Drawing the home page with every slot at NextGen size | Under 50 ms added, server time |
| Recording a visit; a page only prefetched from a link; the table unreachable | No visible delay; a prefetched page records nothing, on a local production build; every page still works |
| Isolation: own rows only, the admin reads none, a Recent child the person no longer reaches | Zero rows from another person or school; the stale child dropped at render; proved in the tenant-isolation suite |
| Put it back, Forget this, the two exits | Suppressed four weeks; the habit gone, and still gone after the next nightly run, while another habit sharing its visits and the Recent block stay; "Stop changing my screens" puts everything back and keeps the record; "Forget everything" removes it, keeps the switch, so recording stays stopped on every later page, and keeps the hand-made pins |
| 90-day deletion; the summary and the no-names view kept | Counts match |
| The JEV trial on borderline patterns against the plain 60% threshold | Reported side by side on accuracy, speed and cost; adopted in a later version only if measurably better |
| The counts of section 2, and taps to today's work | Present on the fixture run |
| The teacher trial, after step 4: a few real teachers on NextGen data for a week | Today's work reached in one tap without hunting; time to target, "Put it back" presses and switch-offs counted and reported; a confusing moment counts as a failure |
| Simplicity, after step 4: the walkthrough as each kind of person | One tap, plain words, nothing that needs explaining |

## 4. Decisions

| # | Decision | Owner's answer, 20 October 2026 |
| --- | --- | --- |
| 1 | Quiet, or asked first | Quiet: Rahat adds a suggestion and says why, with "Put it back" in one tap; it never asks first, because asking is itself an interruption |
| 2 | Where a person lands | Always the home page (the admin at School set-up); only the content of its top block adapts, once a day at the first opening, never while the page is open |
| 3 | Plausible | Changed by the owner on 25 October 2026: off every page, the website included ("lets not use plausible and if required build something of our own and save the data in supabase or a normal excel sheet or postgres"). A visitor counter of Rahat's own is built later only if it is needed, with its data in Rahat's own database; until then nothing counts visits. The 20 October answer was off the signed-in pages only, with a first-party counter for the website built later |
| 4 | Keeping | Three tiers: raw visit rows 90 days; each person's habit summary while they are at the school; a no-names view by school and kind of account kept for good |
| 5 | Models | Rules only in version 1; one measured JEV trial at the gate, and a model that wins it is adopted from a later version, never in version 1, so version 1 has no model spend; capability 2's agent as the spoken door to the arrangement operations later |
| 6 | "Today, for you" (since 26 October 2026 part of "Waiting for you") | Ordered by rules about the work, fixed for the day; habit breaks ties only and never hides an item. On 31 October 2026: the tie it breaks is between items equally urgent and due the same day |
| 7 | The silent month | Only for the guessing slots (the home lead, suggested Quick links, a pre-fill by habit); Recent and remembered choices from day one |
| 8 | Pass mark | 80% per person over at least 20 occasions in 3 weeks, beating plain recency, for anything that changes what leads or pre-fills; 50% for a suggested Quick link |
| 9 | Quick links | Four; pinned by hand first; a suggestion fills an empty place only and never replaces a pin. Added by the owner on 1 November 2026 (choice (a), after the NextGen demo month showed a Class teacher "Your Class" suggested under Quick links while it sits in the menu above): Rahat never suggests a page the side menu already holds (Home, Your Class, Classes, Students, Marks, Remarks, Notices, School calendar, Workspace, Applications, School set-up, Your chats, My memory, My details), so a person whose habits all lead there is suggested nothing; pinning one by hand is still allowed (migration `20261101230000_habits_links_outside_menu.sql`, with Workspace added by `20261102040000_workspace_in_the_menu.sql`, Classes by `20261103220000_classes_in_the_menu.sql` and Your chats by `20261104160000_chats_in_the_menu.sql`; `MENU_PLACES` in `lib/habits/quick-links.ts`). A page about one record is suggested only with its record: a visit to a Workspace document keeps no record of which document it was, so "a document" is never suggested (the same migration) |
| 10 | The habits page | Two exits kept apart, "Stop changing my screens" and "Forget everything"; "Put it back" (one placement) worded apart from "Forget this" (the habit) |
| 11 | The gate | The planted-habits fixture, then a week with a few real teachers as the simplicity check, not a study of an age group |
| 12 | Who sees the no-names usage view | The Rahat team only; in a small school a count by kind is a count by person |
| 13 | Parents in version 1 | Out entirely: nothing adapts on the parent side. The one record of a parent's visits is the "last looked" mark in `person_state` that dates their "New" tags, the same as staff, written when a parent page asks for its lists (`/api/parent/waiting`, the owner's approval of the parents' lists, 29 October 2026); it is not a usage record. Revisit when results, remarks and notices exist |
| 14 | Telling people during the month | One line on the habits page only; nothing on the home page |
| 15 | Default arrangement | Rahat's own fixed home page, the same in every school; no admin-set default pins in version 1. Changed on 26 October 2026 (the owner): one home for every member of staff, not one per kind of account, which Rahat fills from what the person holds (their responsibilities, their teaching and their kind's ticks); Rahat decides what each responsibility brings, and the admin only assigns them. That home is the manual flow this capability learns on top of |
| 16 | The page's name | "How Rahat arranges your screens" |

Defaults applied without asking, changeable later: a person's habits about a
Section are dropped the day they stop reaching it and never pass to the next
Class teacher (the memory plan's decision 2, applied here); a leaver's summary
is removed seven days after the last day (the build plan's grace period, 25
October 2026) and the no-names counts stay; the admin's own screens adapt
like anyone's; habits follow the person, not the device; the first time a slot changes for a person Rahat says so once, with a link to
their page; after two reversals of the same slot that person's bar for it
rises; a rule change between releases leaves the adaptations a person has
already seen as they were and is recorded on their page; adaptation is on by
default with the two exits (the research found that vendors ask first the more
a change touches a fixed place, which is why slot 1 is the content of one
block and never the page's order); nothing crosses schools. And one the owner
settled on 20 October 2026 after review: the usage record and the arrangement
are kept in Rahat's database only, with no Supermemory copy; nothing in this
capability is searched by meaning.

## 5. What the research found

A research session read the industry and the literature on 20 October 2026,
every source dated and labelled, and checked the planned shape slot by slot.
The report (about 25,000 words, with a comparison table and a one-page
findings list) is kept in the session notes, not in the repository, as
capability 3's was; the findings this plan rests on are these.

- **Fixed navigation with a few adaptive places is the settled answer.**
  Office 2000's Personalized Menus hid and promoted items by use; Microsoft's
  own designer wrote "Adaptive Menus were not successful", people found an
  item "two days later … wasn't there anymore", and Office 2007 switched them
  off by default. Every product reviewed today keeps navigation fixed and
  adapts inside one or two dedicated places (Drive's top row, Pixel's
  suggestions row, Apple's Smart Stack, VS Code's "recently used" group).
  Google's design guidance names the failure "breaking habituation".
- **Copy, never move.** A copy of likely items in a separate fixed place
  helps and is preferred (Gajos and colleagues 2006, a sample of mean age 46);
  moving or re-sorting items does not (81% preferred static menus in a 1989
  study, abstract only; in a 2021 study 15 of 18 people noticed a re-sorting
  menu, 2 understood it, and they called it confusing).
- **Ordering a list by habit is the pattern the evidence rejects most.**
  Frequency-sorted menus ranked worst; frequency was the worst of eight ways
  to predict a person's next page (27% against 43% for plain recency); VS Code
  switched off its habit-based pre-selection in 2022 after complaints; ChatGPT
  retired Pulse, its habit-driven daily feed, in June 2026; Linear orders "My
  Issues" by rules about the work. Hence decision 6.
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
- **The home lead is the riskiest slot**, because it changes the exact layout
  of the most-used screen, where "even minor deviations" from predictability
  break skilled use (Jameson). Hence the page's order is fixed and the lead is
  the content of one block, once a day.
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
  colleagues 2019). Hence "Put it back" on everything and never hiding or
  demoting.
- **The "because" line is one short factual line beside a control.** Gmail:
  "Important mainly because of the people in the conversation"; Drive: "Based
  on recent activity"; Apple's guidance says to describe what the person did,
  never what they feel, and never so specific that people feel "watched too
  closely"; Meta found an explanation "wasn't enough without corresponding
  controls". In the one field study of Office 2000's menus, 7 of 20 people
  never knew their menus adapted, mostly the least confident.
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
  better with a screen a model rearranges for daily work.
- **Gaps.** No study tests older, middle-aged or technology-wary adults living
  with habit-based adaptation; the nearest evidence (older adults losing
  learned skills when functions moved) points to stability. No vendor states a
  warm-up period, and only Google has published measurements (time to target,
  hit rate). Nvidia and Hugging Face ship nothing of this kind. The shared
  web-search allowance ran out part way, so some "not found" items are limited
  rather than proven; the report lists them.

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

## 6. For the combined session

Flagged here, not decided here, because the owner keeps relations between the
capabilities for the session that puts the five plans together.

1. The home page is collecting blocks from four capabilities: "Since you last
   looked" and "Coming up" (capability 1), "while you were away" and the
   proposals (capability 2), "Waiting for you" (capability 3), the lead block,
   Quick links and "Today, for you" (this plan). One layout, decided together.
   **Settled 25 October 2026:** five blocks in a fixed order (the build plan,
   decision 3). **Changed 26, 27 and 31 October 2026:** two sections, "Waiting
   for you" and "For your information", beside "Your responsibilities"; this
   plan adds no block (Q1 a, above).
2. The fixed home page per kind of account (decision 15) is the manual flow
   this capability learns on top of; since 26 October 2026 it is one home for
   every member of staff, filled from what the person holds. Where it falls in the order decides when most
   people have anything to adapt. **Settled:** in group 1, before this
   capability (the build plan, section 6).
3. Whether this capability's arrangement state shares capability 1's
   per-person state row. **Settled:** its own table (the build plan,
   section 4.2).
4. The side menu of the design system (#272) is the Quick slot's final home;
   the home page carries it until then. **Settled:** the side menu is built
   in group 1.
5. Capability 2's agent as the spoken door to the arrangement operations ("pin
   the register for me", "why is this here?", "stop suggesting Students"), and
   this capability's usage record as the evidence for capability 2's "Rahat
   noticed you repeat these steps; keep it as a skill?" (the
   [product architecture](rahat-product-architecture.md), section 6, Learning).
   **Settled:** the spoken door arrives with the Rahat bar's voice step.
6. Step 0, taking Plausible off, landed on 25 October 2026 (#329), off every
   page rather than only the signed-in ones, before any usage record is written.

## 7. Found on the way, filed as issues

Checked at `78fc873` during the planning sweep and filed on 20 October 2026
with the owner's go-ahead; none is fixed here.

1. The website's visitor counter, Plausible, is loaded by the root layout and
   so runs on every signed-in staff and parent page, sending each page's
   address outside Rahat (#329). Fixed on 25 October 2026: Plausible is off
   every page.
2. Two marks permissions in the catalogue, `marks.enter` and
   `marks.see_published`, carry no "not built" note although no screen enters
   or shows marks (#330).
3. Three stale lines: the product map says the My details pages offer light or
   dark, a parent-layout comment says the staff header shows "Students, Tasks",
   and the map document's verified stamp predates the last route change
   (#331). The parent-layout comment was rewritten on 26 October 2026 with the
   parents' side menu.
