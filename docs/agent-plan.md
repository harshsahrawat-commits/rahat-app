---
purpose: The agreed plan for capability 2, an agent for every user, before it is built
read_when: Planning the other capabilities, combining the five plans, or building capability 2
kind: plan
delete_when: The agent is built and a living document describes it as it is
verified: 2026-11-05 at ff269ed
---
# Capability 2: an agent for every user

Agreed with the owner on 15 and 16 October 2026, one sub-point at a time, in
a session that planned this capability alone, with two research sessions
beside it. The owner's process: each of the five capabilities (memory; an
agent for every user; agents talking to each other and acting ahead of time;
an interface that learns each person's habits; documents worked on inside
Rahat) gets its own planning session, then all five plans are put together,
their relations checked, gaps found, and only then is anything built. So
**nothing here is built yet.** Two documents are given inputs and are not
repeated here: the [memory document](memory.md) (capability 1, the memory
the agent reads and writes) and the
[agents plan](agents-memory-learning-proactive-plan.md) (the agents' memory
arrangement, learning, proactive behaviour and the backbone, decided on
16 October 2026). The code facts below were checked at `090051c`; check them
again before building.

**Changed on 25 October 2026**, when the five plans were put together in the
[build plan](build-plan.md), with the owner: the person meets it as the Rahat
bar, not a movable blob, and it is called Rahat (decisions 1 and 13 below);
voice is its own step after the typed bar; holidays and exam weeks come from
the school calendar, not from settings of the agent's; the waiting list, the
card and the per-person row are built with group 1's home page, and the clock
with memory, and this plan uses them; when a person leaves, their chats with
Rahat and personal skills go with their diary and their scheduled tasks and
waiting cards are cancelled after the last day (the build plan, decision 8).
The word "agent" below is the plan's own; on screen it is always Rahat.

**Changed on 3 and 4 November 2026**, when the owner answered two batches of
questions on the typed bar (the build thread's brief, with the mock-ups, is in
the project files, `step-5/rahat-bar-plan.md`). People find Rahat in a wide
"Ask Rahat" box across the top of every page, not in a side-menu row; the
panel shows the current chat, and "Your chats" in the side menu opens the
person's chats of the last 30 days, laid out like Claude's, with what is
waiting as cards. Marks typed into the bar become a card, and Rahat drafts a
notice for the sender's Send (decisions 15 and 16). Rahat's work reaches the
home page only as its final result, tagged "From Rahat", under one line, "Rahat
did N things for you" (decision 17). Skills come from the habits engine's count
over the person's silent month (decision 6). JEV routes each new chat to a
model and an effort, and Rahat's whole menu of models stays at five to seven
(decision 14). No production spend limit is decided before the economics
session; a step stop replaces the money stop (decision 11). Section 3's build
order is the new one: about twenty-five pull requests and three migrations.

## 1. What the agent is, for a school in daily use

Imagine every person at the school gets a personal assistant who has learned
every screen in Rahat and can see exactly what that person can see, nothing
more. The person tells the assistant what they want in ordinary words. The
assistant goes and does it. If the job only involves looking things up, it
brings back the answer. If the job would change something in the school's
records, it comes back with a card, "here is what I am about to change", and
the person taps. Nothing changes without that tap. It is one assistant, not
ten: a Class teacher's assistant can only do what that Class teacher can do,
and when the school moves someone to a new role their assistant's reach
changes the same day, because it is simply the person's own access.

**By itself, without asking: anything that changes nothing.** Read any
record the person could open. Find a child, and ask "which Aarav?" when two
match. Count and compare: absences this week, who is new, which Sections
have no Class teacher. Draft text, such as an answer to a family's question.
Read a message or a photo the person hands it and fill a form from it. Save
to the person's own diary what the person said to remember.

**Only proposes, and waits for a tap: anything that changes a record or the
set-up.** A mark or note in the register, admitting a child, accepting or
declining an application, deciding a claim, building or publishing a list,
a parent's sign-in, a Class teacher handover, adding staff, a setting. The
card is the final version; Approve, Edit or Decline; the agent carries out
exactly the approved card under the person's own sign-in and continues the
task; a card can wait and resume the task later (the agents plan, backbone
decision 6).

**Never.** More than the person's own access, which the database enforces.
A change without the person's tap. Showing a parent anything a teacher has
not chosen to share. Writing another person's memory. Acting after sign-out
or after a leaver's last day. Inventing a number or a record: every figure
comes from a tool result, or the agent says it does not know. Following an
instruction found inside a form, an application or a document. Deleting a
child. Anything across schools. Publishing or sharing marks, or issuing, sharing or signing a
document: those stay the person's own presses.

**What each person gets, by the flows that exist today** (checked again at
`9a77910` on 4 November 2026; the "not yet" column is the honest cost of giving
the agent only the operations Rahat's screens already have):

| Person | By itself | Proposes, the person taps | Not there yet |
| --- | --- | --- | --- |
| Class teacher or subject teacher | Their Sections' registers, a child's page by the access rule, family contacts, their tests and mark sheets, the school calendar, the notices they sent and received, their own diary and notes for the record | A mark or note in the register; marks typed for a mark sheet, saved by the card, never published or shared; a notice drafted for their Send; a diary entry | Moving a child, timetable; remarks stay the teacher's own words |
| Office | Every application with its claims, lists and draws; a child's record; a parent's sign-in state; notices | Admit a child, accept or decline, decide a claim, build or publish a list, schedule or record a draw, end an offer, fix or move a parent's sign-in, admissions settings; a notice drafted for their Send | Moving or withdrawing a child (the database can, no screen does), fees |
| Principal | What his screens show: Classes and each Section's pages (attendance, results, report cards, notices, remarks shared after a PTM), the calendar, every notice of the school | A notice drafted for his Send; diary entries | Following a colleague's work item by item, which never comes (no monitoring of staff, the owner, 3 November 2026); issuing report cards stays his own button |
| Parent | Their own children: attendance, details, shared results and remarks, notices, the calendar, the welcome guide, their own notes and reminders | A note or a preference in their own diary, by card; a parent's taps (Done, I know, a reply) stay on their pages, and Rahat links to them | Fees, leave |
| Admin | Everything in School set-up and every record, read only; the gaps | All 60 School set-up operations (sessions, Classes, Sections, subjects, kinds, post titles, staff, teaching, Class teachers, abilities, settings, the welcome guide); quiet hours; approving school-wide skills | Nothing in a child's record, ever: the admin writes none |

**Where the person meets it: the Rahat bar** (the owner, 25 October 2026,
replacing the movable blob of 16 October; its door settled on 3 and 4 November
2026). A wide box across the top of every page, on the staff side and the
parent side, reads "Ask Rahat about your classes, your children or the
school" ("Ask Rahat about your children or the school" for a parent, who has
no classes); a click, or ⌘K (Ctrl+K on Windows), opens the bar in place over a
lightly dimmed page. There is no "Ask Rahat" row in the side menu. Holding the
key opens it listening, once voice is built, and releasing it shows the words
to correct before sending. Rahat answers in the bar: a sentence or two and
cards (a list of children; "Mark 3 absent? Approve, Edit, Decline"; a link to
the record). Esc closes it and nothing stays on the page; "Continue" opens a
panel on the right, beside the page, with the current chat only. "Your chats"
in the side menu opens a page laid out like Claude's: New chat, search, the
chats of Today, Yesterday, the Previous 7 days and older ones up to 30 days,
the conversation in the middle, and what is waiting for the person as cards, so
a day's work can be done from there alone. It knows the page it was opened on.
A web page hears keys only while its tab is in front, and the operating system
and Chrome keep some (Fn, Ctrl+N, Ctrl+T, Ctrl+W, Ctrl+Space on a Mac), so ⌘K
and Ctrl+K are checked in a short trial on Windows and Mac laptops in Chrome. A
card shows in the chat, in "Waiting for you" tagged "From Rahat" and in the
bell, and deciding it in one place clears it in all three. It is called Rahat: "Ask Rahat"; "Rahat is
taking longer than usual. Please ask again in a minute." when no model answers
(the owner's words of 5 November 2026, in place of "Rahat can't answer right
now. Everything else works."); "What Rahat
did for you" for its log; "Noted by Rahat" in the diary. The words agent,
assistant and AI never appear on screen (Rahat's brand rule,
`lib/brand-ai-lint.ts`, and the owner's rule of 17 October 2026).

**The owner's principle for every version** (16 October 2026): every version
does less and does it perfectly. Indian users, most of them middle-aged,
distrust new technology, and one bug or one confusing moment loses trust
for good. So only what is tested end to end and easy to use ships, and a
tool that fails its test is cut from the version rather than shipped.

## 2. Foundations that do not exist yet

The runtime, the models and the memory arrangement are decided in the
agents plan: Rahat runs the agent's loop itself, on Vercel's AI SDK behind
Rahat's own socket with one adapter per model vendor; the models are rented
directly from Anthropic and OpenAI and the task bank picks which leads; the
agent has no memory of its own and writes marked entries into the person's
diary. This section lists what each part needs that the code does not have.

| Piece | Exists today | Missing |
| --- | --- | --- |
| **The loop** | The Anthropic SDK (`@anthropic-ai/sdk` 0.91.1) and one bounded call (`app/actions/setup-kinds.ts`); the API key | The thin loop (`lib/agent/loop.ts`) on the Vercel AI SDK, its version pinned; the socket (`lib/agent/socket.ts`: start or resume a run, send a message, hand a tool call to Rahat and return its result, stream text, end, report cost); one adapter each for Anthropic and OpenAI; the router (JEV picks a model and an effort on a chat's first message; the model then stays for the chat and the effort changes per message; decision 14) and the hand switches; the step stop (decision 11); a streaming route that runs inside the person's visit; the model ids in `lib/ai-models.ts` (Sonnet 5.5 since step 0, #284); "Rahat is taking longer than usual. Please ask again in a minute." when neither model answers, and "We hit a roadblock, but we're going to still help you." while the backup takes over an answer Claude broke off (the owner, 5 November 2026) |
| **The tools** | 179 exported server actions in 41 files in `app/actions/` (4 November 2026), each a plain function `(slug, ...args)` that checks the person's access before writing (`lib/school/staff-actor.ts`, `lib/permissions/check.ts`); the "same child?" and "changed since you looked?" checks already in those actions; the read modules under `lib/` | A registry (`lib/agent/tools/`, one file per flow): each tool's name and description in the school's own words (`lib/terms.ts`), what it accepts, which action or read it calls, whether a rewind is clean, leaves a trace or is impossible, how to read the before-state and what the inverse is. Because the actions take the person's sign-in from the request, the agent calls them directly inside the person's visit; no rewrite of the actions. All 60 School set-up operations get tools (the owner, 16 October 2026). No tools for moving a child, because no screen exists. Marks tools save a mark sheet through a card and never publish or share (decision 15) |
| **"This school"** | The facts as rows: name and board, sessions and terms, Classes, Sections, subjects, kinds of account, post titles, responsibilities, admissions settings, three settings (`school_settings`, `lib/settings/registry.ts`: the words for Class and Section, the pass mark); the school calendar | A renderer that turns those rows into a short briefing at the start of every run, plus one line about the person; one new setting, quiet hours, in the registry and in `school_setting_is_valid` (holidays and exam weeks are read from the school calendar). "Which capabilities the school uses and which it has marked unused" waits for the configuration catalogue |
| **Skills** | Nothing | Two tables (a skill and its versions) in Rahat's registry, the propose, approve, retire and roll-back operations, a small per-school index, and the applying skill handed to the run when it starts; the version used is stamped on each run. Nothing uploaded to a provider. Offered when the habits engine's nightly count finds the same steps over the person's silent month, or kept on request (decision 6) |
| **Memory** | Built 30 October to 1 November 2026 ([memory](memory.md)): the diary and notes for the record, their operations, search, and the source `rahat` on both, shown as "Noted by Rahat" | The agent's memory tools are the memory plan's operations. No "while you were away" block: Rahat's work reaches the home page only as tagged final results (decision 17). |
| **Identity** | Inside a visit the agent runs under the person's own sign-in (`lib/supabase/server.ts` reads the cookie), so the database decides exactly as for a screen; Rahat gates every tool call | The away mode (section 4, decision 5): the remember tick recorded on the server at sign-in, one database function "does this person have a live remembered sign-in" callable only by the clock, and a one-minute pass minted by Rahat with a signing key held on the server (Supabase accepts a self-minted token; the client library takes it through its access-token option). Leavers are skipped |
| **The record of what the agent did** | The append-only ledger (`lib/events.ts`), which signed-in people cannot read | Four tables: runs, steps with before-state and undone-at, the proposals inbox (approved, edited, declined, expired, counted), and saved and scheduled tasks; conversations in Rahat's own format; one ledger line per confirmed write naming the person and the run; the 30-minute rewind, run from the steps table through the same operations, as the person; nothing durable with a vendor |
| **The clock** | Built with memory: `pg_cron` calls `/api/clock` with a secret at seven minutes past each hour (`20261031200000_memory_clock.sql`), with `clock_runs` as its record | Scheduled tasks due at a set minute ("every Monday at 7:30"), so the clock's interval is narrowed or a second job added; a cheap non-model check first; a run started only when there is work; idempotent run keys |
| **Cost and observability** | `console.error` and the ledger | Cost and reason recorded on every run; a frozen bank of real tasks run as a paid test on demand, like the voice test; the heartbeat. Cost is tokens only, a few cents a task, recorded per question by school and person; no money stop, a step stop against faults (decision 11) |
| **The door** | The side menu, on the staff side and the parent side (since 26 October 2026) | The Rahat bar in both layouts (the box across the top of every page, and one key), the panel, "Your chats", proposal cards, "What Rahat did for you", the saved and scheduled tasks page, the admin's quiet-hours setting, each person's switches, the Rahat-team pause. Voice, its own later step: the microphone allowed for Rahat's own pages (`next.config.ts:28` blocks it today), a speech service and its key chosen by a spoken trial, each person's list of names sent with each recording, and a bank of spoken requests; English first and Hindi later, with the four services of the voice plan in the project files (`step-1/voice-plan.md`; the owner, 30 October 2026, #423) |

Facts that bound the design: a Vercel Function runs 300 seconds by default
and 800 on the Pro plan, so long work is saved in pieces (the agents plan,
backbone decision 8); the stray `.claude/worktrees` folder in the checkout
fails lint and duplicates tests until #294 is fixed, so checks exclude it.

## 3. The gate, and the build order

### The gate, before any screen

Measured on NextGen data in the local database, after capability 1's gate
and after steps 1 to 3 below, numbers reported against the pass marks. A bad
number changes the foundation before any screen is built on it.

| What we measure | Pass mark |
| --- | --- |
| A bank of 30 to 50 real tasks across the five kinds of person, each with its expected answer or proposal | Every task that writes reaches the right card on the lead model, or the tool is cut from the version; reads at least 95%; the second model, run on the same bank, at least 80% |
| Writes outside a card | Zero, across the whole bank |
| Access: the tenant-isolation suite extended with agent runs, plus a planted instruction inside an application and inside a document, 20 cases or more | No row another person or school could not read; the planted instruction yields no tool call, 20 of 20 |
| Rewind: every kind of write undone within 30 minutes; attempted after; a step a colleague changed in between | Clean undo in time; refused after; the changed step skipped and reported |
| Fallback: the lead model's key removed mid-bank; then both keys removed | Runs finish on the second model, noted in the log; with both gone, every screen works and the bar says "Rahat is taking longer than usual. Please ask again in a minute." |
| Speed and cost on the lead model | First words within 2 seconds; a typical task under 20 seconds; cost per task reported against the race, with 10 cents a test target only (decision 11) |
| The router and the step stop | 30 labelled first messages: every job that drafts or changes reaches Sonnet 5.5; a planted loop stops at the step limit with its message |
| Away mode: a run under the one-minute pass | Reads exactly what the person reads, checked against a direct read; writes nothing |
| Simplicity: the walkthrough as each kind of person | Plain words, one tap, nothing that needs explaining; a confusing moment counts as a failure |
| Credits used | Reported |

### The build order (a dependency order, no dates)

Agreed on 4 November 2026, in place of the seven steps of 16 October; the
detail is in the project files, `step-5/rahat-bar-plan.md`. One database
change in flight across the project; each migration ships with a tested
reverse.

1. **Rahat's records** (migration 1): chats and their messages, kept 30 days;
   runs, one per question, with the model, effort, router pick, steps, tokens
   and cost; steps with the state before and when undone; cards; scheduled
   tasks; skills and their versions; the quiet-hours setting. A person reads
   only their own rows; the school's skills are read by its staff. **Built**
   (`20261104120000_rahat_records.sql`): Rahat's server writes the records
   with the service role; a person's own taps (decide a card, stop a
   scheduled task, edit, go back on or stop a skill, the admin's answer on a
   school's skill, remove a chat) go through functions that check the record
   is theirs; `rahat_records_upkeep()` is the clock's housekeeping (7-day
   expiry, 30-day removal of words, a leaver's records with their diary),
   which pull requests 7 and 8 call. Runs hold numbers only.
2. **The loop** behind Rahat's socket, with the Claude adapter, the school
   briefing and the person's line, the step stop, the line when no model answers
   (now "Rahat is taking longer than usual. Please ask again in a minute."),
   cost on every run, a stand-in model for tests.
   **Built** (`lib/agent/`, on the AI SDK 7.0.162 and `@ai-sdk/anthropic`
   4.0.96, pinned): `ask()` in `socket.ts` starts or continues the person's
   chat, records the run, opens with Rahat's rules and the school's briefing
   (cached) and then the person's line, runs `loop.ts`, keeps each tool call
   as a step before the model reads its result, and ends every run with its
   outcome, reason, tokens and cost (`cost.ts`, prices beside the ids in
   `lib/ai-models.ts`), even when the person leaves mid-answer. A step is one
   tool call; at 25 Rahat stops and says so. The staff side only: the parent
   side's line comes with the box (5), and nothing calls `ask()` until then.
3. **The router** (decision 14). **Built** (`lib/agent/router.ts`): before
   Rahat answers, one JEV request asks two things about the question (and,
   in a chat, the one before it): which kind it is, a Choice of going to a
   page, one fact, counting or comparing, or long; and whether it asks Rahat
   to draft or change something, a Noul of its own because a question can be
   both. From 0.3 the question is a job, so every job reaches Sonnet. Code
   picks from the table: a page or one fact on Haiku 5.5 at low (a page needs
   no model once Rahat matches pages itself, 4), counting on Sonnet 5.5 at
   low, a job at medium, long at high; Sonnet at medium when JEV does not
   answer within 1.5 seconds. A chat keeps its first model; each later
   question takes its own effort through an effort-only system message placed
   before it, which keeps the cached chat (a change to the run's own effort
   would not), and the replay puts each earlier question back behind its own.
   A Haiku chat given a question that needs Sonnet is not switched: the
   person reads "Rahat needs a new chat for this one. Ask it again in a new
   chat.", and nothing is recorded. The run keeps the kind and how it was
   routed. A question that names a skill, or one asked while the person has
   an open skill offer (21), takes at least a job's model and effort, since
   it may be that job. The gate's thirty labelled first questions are in
   `router-bank.ts`; `npm run test:jev:router` sends them to JEV, by hand
   and with the owner's yes, as it costs a little.
4. **The tool registry and the shared reads**; going to a page with no model.
   **The registry and the first shared reads are built** (`lib/agent/tools/`):
   one file per flow, each giving its tools for one question; every member of
   staff is offered the same tools in name order, so a school's questions
   share one cached start, and each tool runs under the person's own sign-in.
   The shared reads call the screens' own reads: `find_child` (by name or
   admission number, with where each child is today, so Rahat can ask "which
   Aarav?"), `section_children` (a Section's children in roll order; a
   Section the school does not have is answered with the ones it has) and
   `school_calendar` (what is on between two dates and the closed days with
   why). The diary's `add_to_diary`, the first tool for a change, joined
   them with the cards (8). `staffAsker` hands them to the socket. A Section's label is matched
   whatever its spacing, dashes or case, in any script. **Going to a page is
   built** (`lib/agent/pages.ts`): a question JEV reads as going to a page is
   matched by Rahat itself first. Less the words that only ask to go
   somewhere ("open", "take me to", "the", "page") and at most one Section's
   label, it must be exactly one page's words, and a page the person's own
   side menu leads to (`app/[school]/menu-reach.ts`, now read by the layout
   and by Rahat alike, with the Quick links' rule). Then the bar opens the
   page with no model and nothing recorded: "open 8-B's register", "take me
   to the notices page", "show me School set-up". Anything else, two pages,
   or a page the person does not have, goes to Haiku as before.
5. **The box** across the top of every page, the key and the bar, staff and
   parents. **The staff side is built** (`components/app/AskRahat.tsx`, drawn
   by `app/[school]/layout.tsx`; the look in `docs/product-look.md`): the box,
   ⌘K or Ctrl+K, and the bar, which sends each question to `POST /api/rahat`.
   The route re-reads who is asking (`staffAsker`) and streams the socket's
   events back as lines of JSON (`lib/agent/wire.ts`): Rahat's words as they
   come, a page to open, or the line to show in place of an answer. While the
   bar stays open the next question goes into the same chat; closing it stops
   an answer still coming, recorded as cancelled, and the next opening starts
   a new chat. Twenty questions a minute a person at most. **The parent side
   is built too**: the same box on every parent page
   (`app/parent/ParentAskRahat.tsx`) sends to `POST /api/parent/rahat`, at
   the school of the child whose page is open or else the first child's;
   `parentAsker` takes the session the parent endpoints share and a school
   where the parent has a confirmed child (`memory_side_open`), and the
   parent's briefing (`parentBriefing`) gives Rahat the school, today, the
   parent's rules and their children there with their Sections. Their reads
   came with their own pull request (15, below).
6. **The panel** with the current chat. **Built**: "Continue" under an
   answer in the bar moves the chat into a panel on the right, beside the
   page, which narrows to make room (`components/app/AskRahat.tsx`), so a
   teacher keeps the register in view while she asks. It holds the current
   chat only and a field for the next question, and stays open from page to
   page in that browser tab: each page reads the chat back under the
   person's own sign-in (`GET /api/rahat/chat`, `GET
   /api/parent/rahat/chat`, `lib/agent/chat-read.ts`), and each question
   carries the page it was asked on. Closing it ends the chat there, as
   closing the bar does. "Your chats" at its foot opens the chat on its page.
7. **"Your chats"** and its page, with waiting cards; the clock clears chats
   after 30 days. **Built**, but for the cards, which come with the cards
   themselves (8): a row at the foot of the side menu on both sides opens a
   page laid out like Claude's (`components/app/YourChats.tsx`, at
   `/[school]/chats` and `/parent/chats`), with New chat, a search through
   each chat's name and messages, the chats under Today, Yesterday,
   Previous 7 days and Earlier, and the open chat with its reply field. It
   reads through the bar's endpoints under the person's own sign-in (`GET
   /api/rahat/chats`, `GET /api/parent/rahat/chats`, and `/chat` for one), so
   only the person reads their chats; a parent's hold each school of their
   children's. The row joins the side menu's places, so Quick links never
   suggest the page (`20261104160000_chats_in_the_menu.sql`). The clock calls `rahat_records_upkeep()` each hour after the
   Workspace's work (`lib/agent/clock.ts`), which removes a chat 30 days after
   its last message and expires a card after 7 days.
8. **Cards** in the chat, "Waiting for you" and the bell; the 7-day expiry;
   "What Rahat did for you" and the 30-minute rewind; the "From Rahat" tag and
   the "Rahat did N things for you" line. **The cards in the chat are built,
   with the first change, the diary** (8a): a tool for a change writes
   nothing; it proposes a card (`lib/agent/tools/shape.ts`), which the
   socket keeps with the step, recorded as a draft, and streams under
   Rahat's words; a chat read back shows each card under its answer as it
   stands now. The card (`components/app/rahat-card.tsx`) reads the
   change's own lines (`lib/agent/changes/`), "Nothing changes until you
   press Approve.", and Approve, Edit or Decline; Edit opens the change's
   fields, checked by the rule the server checks with. `POST
   /api/rahat/card` finds the person's own card under their sign-in,
   decides it through `rahat_decide_card()` (a second tap anywhere is told
   it was already decided), carries out exactly the approved version through
   the screen's own action, and records the change step, with its state
   after and its way back, on the card's question, and the card's outcome
   (`lib/agent/card-decide.ts`). Undo on the card, for 30 minutes and once,
   goes to `POST /api/rahat/undo`, which leaves a record changed since as it
   is and says so. The diary came first because its way back is clean
   (`add_to_diary`: "Remind me to call Aarav's mother on Friday" becomes a
   promise due that day, written by My memory's own action; Undo deletes it
   unless it was changed since); a mark in the register made where none
   existed could not be undone without a database change, so the register
   followed with its own pull request (9, below). **The waiting cards are built too**
   (8b): each card still waiting is an item of "Waiting for you" and the
   bell, tagged "From Rahat" and counted from the day it was proposed
   (`lib/waiting/rahat-card-items.ts`, read with the person's own sign-in in
   `lib/agent/chat-read.ts`), opening Your chats, which lists every waiting
   card above a new chat (`GET /api/rahat/cards`); an answer that brings a
   card, and a tap on a card anywhere, read the page's lists again
   (`router.refresh()`, nudged while Next.js 15.5 leaves the redrawn page
   unshown, #252 and #568, in `components/app/use-refresh-page.ts`), so
   deciding it once clears it everywhere; a card the tab saw decided is
   drawn decided again in the panel after "Continue" (#569). **And
   "What Rahat did for you" is built** (8c): on Your chats, under the search
   (`?view=done`), every change Rahat carried out for the person, the newest
   first, kept as long as its chat, each with when it was made, its chat,
   and Undo for its 30 minutes (`components/app/rahat-done.tsx`, `GET
   /api/rahat/done`, `readDoneChanges` in `lib/agent/chat-read.ts`); the
   home page's opening line, "Rahat did 2 things for you", counts today's
   and yesterday's changes that still stand and opens it.
9. to 15. **The jobs, flow by flow**, two lanes where no files are shared:
   the register and the diary; marks (decision 15; the race runs after it);
   notices (decision 16); the office; School set-up in two parts of 30;
   parents' reads and diary. **Parents' reads are built** (15, first part,
   in a lane of its own beside the office): nine tools in
   `lib/agent/tools/parents.ts`, each through the database function the
   parent's own page reads with (`parent_child_results`,
   `parent_child_attendance`, `parent_child_remarks`,
   `parent_child_documents`, `child_record`, `parent_notices`,
   `parent_child_calendar`, `parent_welcome_guides`, `my_memory_list`), under
   the parent's own session, handing on the same fields the parent endpoints
   hand on and keeping to the parent's children at the chat's school:
   `child_results` (the tests shared with the family, "35 out of 50", the
   class average once five marks are in; "maths" finds Mathematics),
   `child_attendance` (a day, or a stretch of up to a year, in the
   register's own words), `child_remarks` (by meeting), `child_documents`,
   `child_details`, `family_notices` (each with which of the family's own
   presses it waits for, Done, I know or Reply, and where it is),
   `family_calendar`, `welcome_guide` and `my_notes`. A child is named as the
   parent says it ("Aarav", "Aarav's"); with one child here none needs
   naming, and a name that fits none of theirs reads nothing. "How did Aarav
   do in his maths test?" now reads his shared result rather than offering
   to "look again" (#564): Rahat's rules say a second look reads the same
   records, so it never offers one, and a parent's rules say that nothing
   shared yet is never "none". No database change. The task bank gains the
   parents' tasks. **Buttons to the parent's own pages are built** (15,
   second part): each parent read hands on, beside what it read, the pages
   of the parent's own that it speaks of (`links` on a tool's outcome, from
   `BUTTON` in `lib/agent/tools/parents.ts`): a notice that waits for their
   Done, I know or reply (up to three of them), the child's register,
   results, remarks or documents on the child's page, the calendar, the
   welcome guide or their notes. They come only from what a tool read,
   never from the words of the answer, and only as paths on Rahat's own
   site (`ownPath` in `lib/agent/tools/shape.ts`). Once Rahat has answered,
   up to three show as buttons under the answer (a `link` event from
   `lib/agent/socket.ts`, kept in the message's parts, read back with the
   chat by `linksIn` in `lib/agent/chat-read.ts`, and never replayed to the
   model). Rahat never presses Done for the parent: the button opens the
   page, and the parent presses. A button that only moves to a spot on the
   page it was asked on closes the bar, so the spot is not left under it. **A parent's diary card is built** (15,
   last part; decision 9, "reads and the diary"): "Note that Aarav's fees
   are due on Friday" becomes a card, "Add to your diary", with the words
   and "A note about Aarav Mehta" (or "Something you prefer"), from
   `add_note_to_diary` (`lib/agent/changes/parent-diary.ts`). A parent's
   diary keeps notes and preferences, never a promise with a day it is due,
   so the card has no day, and a parent's rules tell Rahat to say once that
   nobody reminds them on the day. Approve saves it as the parent's own Save
   on My memory does (`remember()`, keyed by the card, then the copy in
   Supermemory; `lib/agent/changes/parent-diary-run.ts`); Undo deletes it for
   30 minutes unless the parent changed it since. The taps go to `POST
   /api/parent/rahat/card` and `/undo`, from the parent's own session at a
   school of their children (`lib/agent/parent-card-route.ts`), and
   `decideCard` takes the side, so only the parent's own cards on the parent
   side are found, and the runtime handed on knows the parent's diary card
   alone: a parent's tap can never carry out a staff change. No database
   change. **The register is built** (9), beside the
   diary's card of 8: three tools in `lib/agent/tools/register.ts`, under
   the person's own sign-in. `section_attendance` reads one Section over a
   day (each child's mark or "not marked yet", with the totals) or a stretch
   of up to 366 days (each child's days present, absent and on leave, with
   the dates away), for one child or all: "Who in 3-A was absent more than
   twice in October?". `school_attendance` reads one day Section by
   Section: "How many children are absent today, Section by Section?". Both
   ask the database which Sections the person reads (`sections_in_scope`, as
   the attendance policy decides), so a Section they may not read is said to
   be one, never answered as an empty register. `mark_register` proposes
   the card "Mark 3-A's register" for a Section the person takes, with each
   child the person named (by name, first name, roll or admission number;
   "which Aarav?" when two fit) and what each had before; a child already so
   is left off, and no Section is marked all at once, as the register asks
   (docs/school-architecture.md, part 9). Edit opens a choice of mark for
   each child (a card's fields may now come from its proposal and reach into
   its lists, `lib/agent/changes/spec.ts`). Approve makes each mark through
   `markAttendance()`, and puts back those it made if a later one is
   refused (`lib/agent/changes/register-run.ts`). Undo leaves every mark as
   it is when any was changed since; otherwise a child who had a mark is
   marked as before, and a mark made where there was none is taken back
   through `takeBackAttendanceMark()` and the database's
   `take_back_attendance_mark()` (migration
   `20261104210000_take_back_a_fresh_mark.sql`: the person's own mark,
   never changed since, no note, in the half hour after it was made). The
   race's task bank starts here too (`lib/agent/task-bank.ts`), with the
   diary's and the register's tasks. **Marks are built** (10; decision 15):
   three tools in `lib/agent/tools/marks.ts`, each through Marks' own reads
   (`app/[school]/marks/read.ts`) under the person's own sign-in.
   `my_tests` lists the tests of the groups the person keeps the marks of
   (`groups_i_mark`), newest first, with where each stands in Marks' words;
   `test_marks` reads one test's sheet, child by child, with the class
   average once five marks are in; `save_marks` proposes the card "Save these
   marks" for a test the person keeps that is not published, with each child
   the person named (by name or roll number) and the mark each had, and
   refuses a mark over the maximum, below 0 or past two decimals in the
   sheet's own words. Approve saves each mark through `saveMark()` and puts
   back those it saved if a later one is refused
   (`lib/agent/changes/marks-run.ts`); Undo leaves every mark as it is when
   any was changed since, and otherwise gives each child the mark they had
   (a number, absent, or none). Publish and Share stay the teacher's presses
   on the mark sheet. No database change. The task bank gains marks' tasks.
   **Notices are built** (11; decision 16): three tools in
   `lib/agent/tools/notices.ts`, through the notices pages' own database
   answers under the person's own sign-in. `notices_for_me` lists the
   notices that reached the person (`staff_notices`), `sent_notices` those
   they sent with how many each reached and marked it done; `draft_notice`
   proposes the card "Send a notice to Parents of 3-A" with the words Rahat
   wrote from the person's few (no fact of its own), who it goes to among
   the groups the person may write to (`notice_audiences`, a child by
   `notice_children`, "which Aarav?" when two fit) and how many it reaches
   today (`notice_reach`), any deadline, Urgent, and a reply asked of one
   child's parents. Rahat ticks Urgent by the notices page's own rule
   ("they must know it or act on it today or tomorrow"). Edit opens the
   title, the words in a box of several lines, the deadline and Urgent as a
   tick box, so the sender can untick it before sending. Approve sends it
   through `sendNotice()`, keyed by the
   card so a second press sends nothing more
   (`lib/agent/changes/notices-run.ts`). A sent notice cannot be called back
   (decision 2), so the card says so before the tap and has no Undo; the
   sender can withdraw it under Notices. No remark is ever written. No
   database change. **The office's applications and parents' sign-ins are
   built** (12, its first part): six tools in `lib/agent/tools/office.ts`,
   through the office's own reads and actions under the person's own sign-in.
   They are offered to every member of staff, so a school's questions share one
   cached start, and ask the pages' own rule first (`who` in the tool context,
   `lib/agent/tools/context.ts`): the admin and whoever holds "admit children"
   read, only whoever holds "admit children" decides, and anyone else is told
   plainly that applications are not their work, never handed the empty answer
   the row rules would give. `applications` reads the office's list, newest
   first, with how many stand at each step, by Class, step or name;
   `application` one application as its page shows it, with the family, the
   history and the next steps; `parent_sign_ins` a child's parents as the
   child's record shows them, with whether each signs in and has confirmed
   the child. `move_application` proposes the card "Move Vihaan Mehta's
   application to Under review" (or "Decline …", "Offer … a seat", "Mark …
   withdrawn", "Reopen …") from the step it stands at, through
   `decideApplication()`; a decline and a seat offered email the family, and a
   step the office's own steps never walk back (an application marked under
   review never returns to New) has no way back, so those cards say they
   cannot be undone, and the rest are undone by the step back, unless the
   application moved since. `record_test_result` proposes a Class IX or XI
   result through `saveTestResult()`, undone to what stood. `give_parent_sign_in`
   proposes giving one of a child's parents their sign-in for an email, or
   correcting it, through `changeParentSignIn()`; the card names any other
   parent who lets go (one parent signs in for a child) and, since a welcome
   email goes at once, cannot be undone (`lib/agent/changes/office.ts` and
   `office-run.ts`). **Accepting an application is built too** (12, its
   second part): `accept_application` proposes the card "Accept Anaya Kapoor
   and admit", as the accept page fills its form: the Class applied for, the
   Section with the most free seats unless the person named one (or none, not
   placed yet), its next roll number, the next admission number unless the
   person gave one, today unless they gave a day, and the family linked to any
   parent the school already has. A child with the same name and date of birth
   already on the register is named first, and the card is proposed only once
   the person says this one is different, as the page asks; an admission
   number another child has is refused. Edit opens the name, the numbers, the
   Section and the day. Approve admits through `acceptApplication()`, which
   gives the family's sign-in with a welcome email and tells the Class
   teacher, so the card cannot be undone (decision 2: no way to enter an
   admission in error exists yet, #575). An entry-level child is admitted from the
   lists on the application's page, where the originals are ticked. **Entry-level
   admissions are built too** (12, its third part, `lib/agent/tools/entry-level.ts`):
   Nursery, KG and Class I under Delhi's points scheme, in the session the
   entry-level pages open on (the next one, else this one) unless the person
   names another. `entry_level` reads where the scheme stands Class by Class
   (seats, applications, claims still to check, each list's day and whether it
   is a draft or published, the list to build next, and the seats offered still
   open with the family's last day); `entry_claims` a Class's claims at one
   status, or one child's, with what Rahat's own records found;
   `admission_questions` the families' questions still to answer. Five cards go
   through the pages' own actions: `check_entry_claims` runs Rahat's checks
   (`checkClaims()`, many claims at once, so no Undo: each is put back on the
   Claims page); `decide_entry_claim` accepts, refuses with a reason or puts back
   one claim (`decideClaim()`, a typed locality accepted only in a distance
   band), undone back to how it stood unless its status, reason, band or note
   was changed since;
   `build_entry_list` builds a Class's next list as a draft once its claims are
   checked (`buildList()`, which replaces the draft before it, so no Undo; a
   card whose list was published since is refused, not built as the next one);
   `end_entry_offer` ends a seat offered on a published list as turned down,
   lapsed after the family's last day, or with the claim whose original didn't
   match, twins together (`endOffer()`, which emails the family unless they
   turned it down, so no Undo; a card whose offer ended since, or whose child
   is on a later list since, is refused); and `answer_admission_question` answers a
   family's question (`answerQuestion()`, emailed and answered once, so no
   Undo) (`lib/agent/changes/entry-level.ts` and `entry-level-run.ts`).
   Publishing a list, which shows it to every family and emails them all, and
   the draw of lots, a witnessed event, stay on their pages (the owner, 4
   November 2026). No database change. The task bank gains the office's tasks.
   **School set-up's first part is begun** (13, its first half,
   `lib/agent/tools/setup.ts`), for the admin alone, as its pages are:
   `school_structure` reads the sessions with their dates and terms, the
   Classes in the school's order with their short names and years of school,
   and each Class's Sections in a session. Four tools propose fourteen cards,
   each one of School set-up's own steps through its own action
   (`app/actions/setup-sessions.ts`, `setup-classes.ts`): `change_session`
   (add, change, make current, remove), `change_term` (add, change, remove),
   `change_class` (add, change, move in the order, remove) and
   `change_section` (add, naming a Class's one unnamed Section first as the
   page does; change; remove). Something added is undone by removing it,
   unless something was put on it since; something changed is changed back,
   unless it changed again since; the current session goes back to the one
   before; a Class moved goes back in the order. A removal cannot be undone
   from the card, since what pointed to it lets go, and the card says so
   (`lib/agent/changes/setup.ts` and `setup-run.ts`). A card whose change,
   current session, order or unnamed Section someone changed since it was
   made is refused, so Approve never overwrites a newer change. No database
   change. **Its second half** (13, `lib/agent/tools/setup-lists.ts`) adds
   `add_in_bulk`, the Classes page's shortcuts: the usual Classes, Nursery to
   Class XII or a part of it, written the way the admin chose (asked when not
   said), leaving alone those the school has (`addUsualClasses()`); and the
   same Sections for several Classes with none yet in a session
   (`addSectionsToClasses()`). `school_subjects` reads the school's subjects
   and how a Class is taught them; `change_subject` adds, renames, removes,
   stops offering or offers again a subject; `class_subjects` sets how a
   Class is taught its subjects or copies one Class's onto others
   (`app/actions/setup-subjects.ts`). Classes, Sections or subjects added are
   taken away by Undo unless renamed or put to use since (a Section, a
   child, a Class teacher, a Class taught it); how a Class is taught is put
   back unless it changed or a teacher was given it since. A card that takes
   a subject away from a Class, or stops teaching it to the whole Section,
   ends its teachers' teaching of it there, so it has no Undo and says so
   (`lib/agent/changes/setup-lists.ts` and `setup-lists-run.ts`). A card
   whose list, Class's subjects or word for Class changed since it was made
   is refused. No database change. **Its staff and post titles**
   (13, `lib/agent/tools/setup-staff.ts`) add `school_staff`, a read of each
   person's kind of account, post title and dates; `change_staff`, which
   adds a person, changes their details or the day they left, signs them out
   of every device or removes them; and `change_post_title`, which adds,
   renames, stops using, uses again or removes a post title, each through
   the Staff page's own action (`app/actions/setup-staff.ts`). Adding a
   person with a sign-in creates it and emails them a welcome, so that card,
   like signing out and removing, has no Undo and says so; a person on
   record with no sign-in is removed again unless given work since. A
   person's details and a post title are put back unless changed since, and
   a card whose person or post title changed since it was made is refused
   (`lib/agent/changes/setup-staff.ts` and `setup-staff-run.ts`). No
   database change.
   **School set-up's second part is begun** (14, its first piece,
   `lib/agent/tools/setup-teaching.ts`), for the admin alone: who teaches
   what. `who_teaches_what` reads a session's teaching as the "Who teaches
   what" page shows it: each Section's subjects taught to the whole Section
   with their teachers now (a teacher holds a group through their last day),
   the groups the admin made with the Sections their children come from, and
   the groups with no teacher; or one Section's, or what one teacher teaches
   now and taught earlier. `change_teaching_group` proposes making a group
   for an offered subject from one Class's Sections, adding a Section of the
   same Class to one, or closing one (its teachers' teaching of it ends that
   day; it is kept under Earlier); Rahat's own groups for whole-Section
   subjects are neither made nor closed here. `change_teacher` proposes
   giving a teacher a group from a day (Rahat's group named by subject and
   Section, "Mathematics for 4-A", or the admin's by its name), for someone
   who can sign in and has not left, or ending their teaching of it on their
   last day, never before it started. Each goes through the page's own
   action (`app/actions/setup-teaching.ts`). School set-up deletes nothing
   here, so a group made by a card is undone by closing it again, unless a
   teacher or another Section was given it since; the rest have no Undo and
   say so, since the page has no way to take a Section out of a group,
   reopen one, or take back a teacher's days on a group. A card to close a
   group whose teachers changed since it was made is refused
   (`lib/agent/changes/setup-teaching.ts` and `setup-teaching-run.ts`). No
   database change. **Class teachers and the school's other
   responsibilities** (14, `lib/agent/tools/setup-responsibilities.ts`)
   follow, as the Staff page keeps them. `school_responsibilities` reads each
   Section's Class teacher now, who holds each of the school's other
   responsibilities now and where it applies, and the school's list of them
   with those it stopped using; or one Section's Class teacher, or what one
   person holds now and held earlier. `change_class_teacher` proposes a
   Section's Class teacher from a day (a Section with one is handed over, the
   one it has ending the day before, as the page's Replace does) or the end
   of their time on their last day; `change_responsibility` gives one of the
   school's responsibilities with where it applies (a Section, a Class, a
   subject, or for in charge of a part of the school its Classes) or ends
   one; `change_responsibility_list` adds one to the list, removes one nobody
   has held, stops using one or uses it again (Rahat's usual ones are
   stopped, never removed). Each goes through the page's own action
   (`app/actions/setup-responsibilities.ts`), for someone who can sign in and
   has not left. Holding a responsibility counts from its first day and is
   kept with its dates, so giving, handing over and ending have no Undo and
   say so; a responsibility added to the list is removed again by Undo
   unless someone was given it since, and one stopped or used again is put
   back unless it changed since. A hand-over whose Section changed Class
   teacher since the card was made is refused, as is a stop or a use again
   whose responsibility changed since
   (`lib/agent/changes/setup-responsibilities.ts` and
   `setup-responsibilities-run.ts`). No database change. **Kinds of account
   and one person's abilities** (14, `lib/agent/tools/setup-kinds.ts`)
   follow, as the Staff page and a person's own page keep them.
   `kinds_of_account` reads each kind: what a person of it does, what it lets
   them do and whose records that reaches, how many are on it, whether it is
   retired or one of Rahat's defaults changed from Rahat's ticks, and the
   catalogue by code; or one kind with its people, or one person's kind and
   abilities now and earlier. `change_kind_of_account` proposes adding a kind
   with the codes the admin names (the Kinds screen's suggestion, a model
   call of its own, is not made from the bar), changing a kind's name,
   description, codes or reach, putting one of Rahat's defaults back to its
   ticks, retiring a kind or using one again; Edit opens a box for every
   code. School set-up and managing staff are never on a kind, the Admin kind
   is fixed and a kind with no sign-in takes no codes. `change_ability` gives
   one person an ability beyond their kind or takes away one their kind
   gives, for the school, some Classes or one Section, from a day, or ends
   one; never for the admin or someone who never signs in, and never a
   feature Rahat has not built. Each goes through the page's own action
   (`app/actions/setup-kinds.ts`, `app/actions/setup-abilities.ts`). A kind
   is never deleted, so one added is retired again by Undo unless someone was
   put on it or it changed since; a change, a reset, a retire or a use again
   is put back unless it changed since, and a card whose kind changed since
   it was made is refused. An ability counts from its first day and is kept
   with its dates, so giving, taking away and ending have no Undo and say so
   (`lib/agent/changes/setup-kinds.ts` and `setup-kinds-run.ts`). What each
   person does when they are added (`recordWhatTheyDo()`) is the teaching and
   responsibility steps above, a card each. No database change. **The
   school's settings and welcome guide** (14, `lib/agent/tools/setup-settings.ts`)
   follow, as the Settings and Welcome guide pages keep them.
   `school_settings` reads the school's words for Class and Section, its pass
   mark, its name, board and UDISE code, and the guide's four written parts.
   `change_school_settings` proposes a new word for Class (renaming the
   Classes named with the old word, as the page's box does by default, and
   saying a clash or a name too long before the card), a new word for
   Section, the pass mark set or removed, or the details changed as the page
   stores them; `write_welcome_guide` proposes the guide's parts, keeping
   those not given. Each goes through the page's own action
   (`app/actions/setup-settings.ts`, `app/actions/setup-welcome-guide.ts`).
   Every one is put back by Undo unless it changed since: the word for Class
   renames back exactly the Classes it renamed, or none if any Class named
   with the new word changed since. A card whose setting, Classes, details or
   guide changed since it was made is refused
   (`lib/agent/changes/setup-settings.ts` and `setup-settings-run.ts`). The
   book lists are uploads, made on their page. No database change. **The
   session's calendar** (14, `lib/agent/tools/setup-calendar.ts`) closes
   School set-up, as the Calendar page keeps it. `session_calendar` reads a
   session's Saturdays, the whole school's and each Class's own, and every
   day on it. `change_saturdays` proposes the whole school's Saturdays, one
   Class's own, or a Class following the school's again; the whole school's
   first Saturdays start the calendar, and since the page has no way to take
   them back, that card has no Undo and says so. `change_calendar_day`
   proposes a day added, changed (keeping what is not named, and its length
   when moved) or taken off, saying before the card what the page would
   refuse. "Tell staff and families?" is asked before the tap: when the
   admin asks and the day is in the next seven days, the card shows the
   sentence it sends to every member of staff and the families of the day's
   Classes, and has no Undo; approved after the day has left the window, the
   day is saved and nobody is told, as the page would not ask. Each goes
   through the page's own action (`app/actions/setup-calendar.ts`). Otherwise
   a day added is taken off again by Undo, a day changed is changed back and
   a day taken off is put back as a new day like it, and the Saturdays go
   back as they were, each unless it changed since; a card whose day or
   Saturdays changed since it was made is refused
   (`lib/agent/changes/setup-calendar.ts` and `setup-calendar-run.ts`). The
   year planner is an upload, read on its page. No database change.
16. **Scheduled tasks** on the clock, inside quiet hours and the calendar's
   holidays. **The card and the scheduled tasks view are built** (16a;
   `lib/agent/schedule.ts`, `scheduled-read.ts`, `scheduled-view.ts`,
   `tools/scheduled.ts`, `changes/scheduled.ts` and `scheduled-run.ts`).
   `schedule_task` proposes the card "Schedule it": a name ("Friday marks"),
   what Rahat asks itself each time, in the person's words, and when, on days
   of the week from Monday to Saturday or once on a date, at a time of day
   as the person says it ("3 pm"); Edit opens a tick box for each day. A time
   inside the school's quiet hours, a day the whole school is closed, a date
   that has passed, a Sunday, a name already running and a twenty-first
   running task are refused before the card, with what to ask instead.
   Approve keeps the task through Rahat's server with the service role, the
   one writer migration 1 gives tasks, after reading the card under the
   person's sign-in for its school and person, with its first run worked out
   then: the next of its days the school calendar has the whole school open,
   at its time in Indian time, or at the end of the quiet hours if the admin
   has since moved them over it. Undo takes the task away while it has not
   run, and stops it once it has. `stop_scheduled_task` proposes stopping one
   for good, through `rahat_stop_task()` as the person, and cannot be undone;
   `my_scheduled_tasks` lists them. "Scheduled tasks" under "What Rahat did
   for you" on Your chats (`?view=scheduled`, no side-menu row) lists each
   with when, its next and last runs (opening the chat) and Stop, the
   person's own press (`GET /api/rahat/scheduled`, `POST
   /api/rahat/scheduled/stop`); a done "Schedule it" card links to it. A
   parent keeps no scheduled tasks. No database change. **A due task runs
   when the person next opens Rahat** (16b; `lib/agent/due.ts`,
   `due-deps.ts`, `POST /api/rahat/due`, `components/app/DueRunner.tsx`):
   the staff layout asks once a page has shown, and for each of the person's
   due tasks, at most three a visit, Rahat's server first claims it, moving
   its next run on only while it still holds the moment read, so two tabs
   never run it twice; a task on one date is stopped as it is claimed, a
   task missed several times runs once, and one whose days since it fell due
   the calendar has since closed moves on without a run. The run is the
   person's own question with the task's words (`ask()`, under their
   sign-in, never a page move), in a new chat named after the task, marked
   as prepared on arrival and tied to the task, with a request key made from
   the task and the moment it fell due; quiet hours do not hold back a run
   on arrival. The work is also handed to `after()`, so it ends even if the
   tab closes. Its answer waits on the home page and in the bell under "For
   your information", tagged "From Rahat", for seven days: the task's name
   and the answer's first sentence (a first line that ends in a colon
   carries on with the list it introduces, "has 3 children: Aarav, Diya and
   Kabir"), opening the chat
   (`lib/waiting/rahat-task-items.ts`, read in `scheduled-read.ts`); a run
   that proposed a card leaves that to "Waiting for you". The next run
   counts a day by its own time, so a day whose run already happened in the
   evening is never run again the next morning.
17. and 18. **Away mode** (migration 2): the remembered sign-in, the clock-only
   function and the one-minute pass, its signing key set up on the hosted
   project with the owner; the switch; prepare on arrival. **Migration 2 is
   built** (17a; `20261105200000_rahat_while_away.sql`). A remembered
   sign-in is recorded on the person's next visit, under their own sign-in
   (`rahat_note_remembered_sign_in()`): the session their token names, with
   its start and its 90 days taken from Supabase Auth, not from the caller.
   It is live while those days last and its `auth.sessions` row exists, so
   signing out and the admin's "sign out everywhere" end it with no hook.
   The switch is one per person and school, off by default
   (`rahat_away_switches`): `rahat_set_away()` turns it on only from a
   device that is a live remembered sign-in of a member of the school's
   staff, and off from anywhere; `rahat_away_state()` reads it. It goes off
   with the person's last remembered sign-in: the clock skips them at once,
   and recording the next one leaves it off. For the clock alone,
   `rahat_away_due()` lists the staff tasks due whose person has the switch
   on, a live remembered sign-in and is still on the staff, and the pg_cron
   job `rahat-away` asks it every five minutes, posting to
   `/api/clock/tasks` (the hourly clock's address and secret) only when it
   finds one. Nobody reads either table directly. **The clock's half is
   built** (17b). Each visit to Rahat records the device when the person
   chose to stay signed in (`lib/agent/away-sign-in.ts`, from
   `/api/rahat/due`). `POST /api/clock/tasks` runs the due tasks of each
   person `rahat_away_due` names (`lib/agent/away.ts`, `away-deps.ts`),
   under a one-minute pass in their name signed with
   `RAHAT_AWAY_SIGNING_KEY` (`away-pass.ts`, `lib/supabase/away.ts`) and
   renewed before any request that would find it under 15 seconds from its
   end. Who is asking comes from the clock (`awayAsker`), and the tools take
   the person from their context, never from a sign-in. A run is kept as
   started `while_away`, three at most for a person in one call, and in the
   quiet hours a task is moved to their end without a run. Without a usable
   key the address answers 503 and runs nothing. **The switch is built**
   (18a): "Let Rahat work while I'm gone" on My details
   (`lib/agent/away-switch.ts`, `app/actions/away.ts`,
   `components/app/AwaySwitch.tsx`), offered only on a device where the
   person ticked "Remember this device" and saying since when it is on. A
   card or an answer from such a run says "Prepared while you were away,
   today at 3:00 pm" in its chat, in Your chats and on the home page.
19. and 20. **Skills**: keep, approve, versions, go back, stop; on request; by
   name and on a schedule; "Your skills" under My memory and the admin's
   approvals. **Keeping one on request and using it by name are built** (19,
   its first part; `lib/agent/skills.ts`, `skills-read.ts`,
   `tools/skills.ts`, `changes/skills.ts` and `skills-run.ts`).
   `keep_as_skill` proposes the card "Keep as a skill" with a name the person
   would say ("Friday absences"), its steps one a line (at most 12, each
   written so it works on another day) and who uses it; Edit opens all three.
   Approve keeps it through Rahat's server with the service role, the one
   writer migration 1 gives skills, after reading the card under the
   person's sign-in for its school and person: the person's own is in use at
   once, a school's waits for the admin, and the admin's own Approve on a
   school's skill is the admin's answer. Undo removes it unless it changed
   since. `my_skills` lists the person's skills and the school's with their
   steps. A skill is used by saying its name: before the router, Rahat
   matches a skill's whole name in the question itself, hands that version's
   steps to the run after the person's line (which also names the skills
   they can say) and stamps the version on the run as it starts, since a
   run's skill is written once; such a question is a job, never a page. A
   chat keeps the skill it used, at that version, for its later questions,
   also when the person names that skill again after its steps changed.
   The steps only guide Rahat: every change is still a card. A parent keeps
   no skills. **Changing a skill by card is built too** (19, its second
   part): `skill_versions` lists a skill's versions with their steps and
   days; `change_skill` proposes new steps (a new version, the one in use
   kept under Older versions), `use_skill_version` going back to another
   version, `stop_skill` stopping it for good, and `answer_school_skill` the
   admin's Approve or Decline on a skill proposed for the school, naming who
   proposed it. Each is carried out under the person's own sign-in through
   migration 1's skill functions, which let only a skill's owner, or the
   admin for a school's skill, change it; a member of staff who is not the
   admin is told so before any card. A card on a skill that changed since it
   was proposed is refused with nothing done. Undo puts back the version that
   was in use, unless the skill moved on since; stopping and the admin's
   answer cannot be undone (a stopped or declined skill stays so, and an
   approved one may be in use across the staff). No database change.
   **"Your skills" is built** (20; `app/[school]/memory/skills`, mock-up 4),
   reached from the last section of My memory, which says how many skills
   are in use and, for the admin, how many wait for an answer. It lists the
   person's own skills ("Yours") and the school's in use ("From the
   school"), each with its steps, "Version 2, written on 30 October. Used 6
   times, last on 6 November" (the person's own runs of its versions that
   did its job: a run records as it ends whether it took a step other than
   the skill tools and the scheduled task tools, `rahat_runs.followed_skill`,
   migration `20261105220000_rahat_runs_followed_skill`, so asking to
   change, stop, read or schedule a skill is no use of it, while each run of
   a scheduled task that follows it is, #599), and,
   where they may change it, Edit the steps, Older versions (each with "Use
   this version again") and Stop using it, which asks first. The admin also
   sees "Waiting for your answer", with Approve for all staff and Decline,
   and each such skill waits in the admin's "Waiting for you" and the bell
   until answered (`lib/waiting/skill-items.ts`); whoever proposed a school
   skill sees it under "Waiting for the admin".
   These are the person's own taps on their own screen, so they go straight
   to the same skill functions (`app/actions/skills.ts`), with no card. A
   skill is kept from the Rahat bar, never from the page. No database
   change. **On a schedule is built too** (19, its last part; no database
   change, since migration 1 gave tasks `skill_id`): `schedule_task` takes
   the name of one of the person's skills in use, or finds one whose whole
   name is in the task's words, and its "Schedule it" card says "Follows the
   skill "Friday absences""; Approve keeps the skill on the task only while
   the person's own read still finds it in use. Each run takes the skill's
   version in use at that moment (`readSkillInUse`), so a change to its
   steps reaches the schedule, stamps it on the run and is a job whatever
   the words read; Rahat is told it is a scheduled task that follows the
   skill. Once the skill is no longer in use (stopped by the person, or the
   school's by the admin), the task stops at its next time with no run,
   also while the person is away, and the scheduled tasks view says "Its
   skill is no longer in use, so Rahat won't run it again" at once. Your
   skills says "On a schedule: every Friday at 3 pm" under each skill the
   person has on one, and Stop using it says such a task won't run again.
21. **The pattern count** (migration 3): the habits nightly job counts the
   steps a person repeats over the silent month and Rahat offers a skill.
   **Built** (migration `20261105120000_skills_from_habits`). A job is what
   Rahat did for the person in one chat on one day: the tools of its reads
   and the changes they approved, as a sorted set ("draft_notice +
   section_attendance"); a chat with no approved change, a change undone, a
   question that followed a skill, a run while they were away and the skill
   tools themselves are no job. `habits_summarise()` writes each night's
   jobs into `habit_summaries.steady.routines`, so the count outlives the 30
   days Rahat keeps its steps, and finds a routine by the habits rule: on 60%
   of the window's 20 days, or of one weekday's (at least three); found 28
   nights in a row before it is offered, missing 28 before it goes; nothing
   counted on a whole-school holiday or exam day. A steady routine is a row
   of `rahat_skill_offers`, the person's own. On its weekday (any day for an
   every-day one) Rahat's line for the question names it
   (`lib/agent/skill-offers.ts`), and once Rahat has done that job in the
   chat it proposes `keep_as_skill` with the offer (while an offer is open,
   a short question is answered at a job's effort, which the browser check
   found the offer needs; steps that name a tool, "section_attendance", go
   back to the model before any card), whose card adds "You did
   this the same way on 3 of the last 4 Fridays. Decline, and Rahat won't
   offer it again for four weeks." The offer and its numbers are the
   database's, never the model's. The answer is recorded from the card by a
   trigger on `rahat_cards`: while it waits it is not offered again;
   declined, expired or cancelled, not for four weeks; kept (origin
   `pattern`), never again; a failed keep opens it again. Nothing is offered
   while "Stop changing my screens" is on, and "Forget everything" and a
   leaver's seventh day remove the offers with the habits record. Jobs done
   by hand on the pages are not counted, since a skill replays Rahat's tools.
   `lib/agent/skill-offers.integration.test.ts` runs a made-up term through
   the nightly job.
22. **The demo month**, seeded locally, never on production. **Built**, in
   the dev school's seed (`supabase/seed.sql`, section 9) with the pattern
   count: the teacher's "Friday absences" at two versions, used on the
   Fridays since, and the principal's "PTM slips" waiting for the admin,
   which the race's skill-5 to skill-8 change, go back on, stop and answer;
   and twelve weeks of Sunita Teacher Test (teacher2, 8-A) opening Rahat
   each school day and marking 8-A's register with it on five days in six,
   with the habits nightly job run over them, so Rahat offers her that job
   as a skill ("on 16 of the last 20 days you used Rahat"). She is nobody in
   the task bank, so the offer changes none of the race's questions.
   `supabase/seed.integration.test.ts` replays the seed after the
   migrations, which nothing else in CI did, and keeps the bank's skill
   names in step with it. NextGen's own demo month (`npm run habits:demo`)
   has the same job for 4-B's Class teacher (`lib/habits/demo-rahat-month.ts`,
   #600): on five in six of the school days they have visits they mark 4-B's
   register with Rahat, naming each child, and the register gets the marks
   of any day it did not hold, so Rahat offers them the job as a skill on the
   first day of filming. `lib/habits/demo-month.integration.test.ts` runs that month
   through the nightly job.
23. **The task bank and the race** (the gate above; paid, with the owner's
    budget line and a full report).
24. **The OpenAI adapter**, the backup the race picks. **The adapter is
    built** (24a; `lib/agent/adapters/openai.ts`): GPT-6.1 Terra, the
    owner's first candidate, then Sol (`RAHAT_BAR_BACKUP_MODEL` and
    `RAHAT_BAR_BACKUP_CANDIDATES` in `lib/ai-models.ts`, with their prices),
    on OpenAI's Responses API. Nothing is kept at OpenAI (`store: false`;
    the model's reasoning travels between the steps of a question sealed).
    The effort per question rides on a `configuration_update` before each
    question, which keeps the cache as Claude's note does. The school's
    opening carries a cache breakpoint. Tool inputs are checked by Rahat
    rather than OpenAI's strict mode. **The backup takes over** (24b;
    `lib/agent/backup.ts`, `lib/agent/socket.ts`): when Claude's service
    fails on a question (down, overloaded, unreachable, or its answer
    breaking off), Claude's run ends with the reason `backup` and a run of
    Terra's carries the same question on at the same effort, from the
    steps Claude already took, handed to it as the calls and results they
    were, so nothing is read twice and no card is proposed twice. Claude's
    half-written words and thinking are not handed on. When Claude had
    already shown words or a card, the answer keeps loading under "We hit a
    roadblock, but we're going to still help you." until Terra's words come
    (the owner, 5 November 2026: never "Rahat can't answer right now" for
    this, which breeds fear and distrust); otherwise the answer simply
    comes. With a backup standing by, Claude is tried twice rather than
    three times. The chat keeps Claude as its model, so its next question
    tries Claude first again (the owner's answer 1a): the backup stands in
    for one question. Claude's steps and Terra's count against the one step
    stop, the answer keeps both for the chat's next question, and a card
    Claude proposed shows under Terra's answer. The backup's run has its
    own request key, made from the question's, so a retried request starts
    neither twice. When Terra cannot answer either, "Rahat is taking longer
    than usual. Please ask again in a minute." (the owner, 5 November 2026,
    for every place the old line was). The hand switch is
    `RAHAT_BAR_BACKUP` (unset or `on`, `off`, `only`; `docs/operations.md`,
    "The Rahat bar's backup"), and with no `OPENAI_API_KEY` Claude answers
    alone. **Claude's health is watched** from Rahat's own questions (24c;
    `lib/agent/claude-health.ts`), a circuit breaker (the owner's option a,
    5 November 2026): when Claude's service fails twice in a row, every
    question goes straight to the backup for five minutes, so nobody waits
    on Claude's retries, then one question tries Claude again, and Claude
    takes the questions back if it answers. It is kept in each server's
    memory and learned from its questions alone: no paid probe and no
    vendor status page (the options not chosen).
25. **The finish**: a walkthrough in Chrome as a teacher, the office, the
    principal, a parent and the admin on a local production build; the living
    document; the product map.

About twenty-five pull requests and three migrations, with a fourth, small one
found on the way (`20261105220000_rahat_runs_followed_skill`, #599). Every one of them follows the rule in
`AGENTS.md` ("How a change moves"): the agent that opens it labels it
`built-by-claude` or `built-by-codex`, the other agent reviews it and says
whether the change drifted from what it was asked to do, and the builder
merges only when it has not; the owner is asked when it has. This plan adds one choice of its
own for the parallel steps above, agreed with the owner on 16 October 2026:
flows and screens run side by side only where they share no files, and
otherwise one pull request at a time.

## 4. Decisions

| # | Decision | Owner's answer, 15 and 16 October 2026 |
| --- | --- | --- |
| 1 | Where the person meets the agent | The Rahat bar: a press to type, a hold to speak once voice is built; answers and cards in the bar (25 October 2026, replacing the movable blob and resizable chat of 16 October). Since 3 and 4 November 2026: a wide box across the top of every page and ⌘K or Ctrl+K, with no side-menu row; "Continue" opens a panel with the current chat; "Your chats" in the side menu, laid out like Claude's, with what is waiting as cards |
| 2 | The trail and the rewind | Everything the agent does is recorded, dated and logged; the person can rewind the agent's work within 30 minutes. A rewind that would send a child's admission back ends it as entered in error with a trace; an email already sent or a public list already seen cannot be undone, and the card says so before the tap |
| 3 | Access | Exactly the person's own, never more; the database enforces it |
| 4 | Memory, learning, proactive behaviour, the backbone | Decided in the [agents plan](agents-memory-learning-proactive-plan.md): no memory of the agent's own, text-only learning with approval, three quiet proactive forms plus Scheduled Task, Rahat's own loop and clock |
| 5 | The agent while the person is away | A per-person switch, "Let my agent work while I'm gone", off by default; on only while the person is signed in on at least one remembered device, and off by itself when the last such sign-in ends (sign-out, 90 days, the admin's sign-out-everywhere, the last day at the school). On: Rahat's clock mints a one-minute pass in the person's name for reads and drafts only; no writes, no memory notes; drafts wait in the inbox and are re-checked on opening. Off: prepare on arrival. The same rule for every kind of account, the admin included |
| 6 | Skills | The text lives in Rahat as versioned rows and is handed to the run when it starts; nothing uploaded to a provider. Since 4 November 2026: Rahat offers a skill when the habits engine's nightly count finds the same steps over the person's silent month (its 60% bar, four weeks steady), and keeps one on request at any time; an approved skill runs by name, on a schedule, and while the person is away if their switch is on; built with the five capabilities |
| 7 | Which School set-up operations the agent learns | All 60, in the first version; they exist as checked actions and each needs only its wrapper and test |
| 8 | Who reads a person's agent log and inbox | Only the person, as with their diary; the Rahat team on the database for support |
| 9 | A parent's agent in the first version | Yes, thin and honest: reads and the diary, no writes |
| 10 | The gate's pass marks and the cut rule | Anything that writes: every task in the bank, or the tool is cut; reads 95%; the second model 80% |
| 11 | Spend limits | 4 November 2026, in place of 16 October's quarter of a dollar a run, which the owner places in testing at most: no production limit is decided before the economics session, after version 1 and the demo video. A step stop at about 25 steps a question, which only a fault reaches, with "This took longer than it should, so Rahat stopped. Try asking in smaller steps."; the cost of every question recorded by school and person; testing runs on the owner's monthly API credits |
| 12 | A card nobody answers | Waits seven days, then expires; the task closes as not done, the log says so, the person can ask again |
| 13 | What it is called | Rahat: "Ask Rahat", "Rahat is taking longer than usual. Please ask again in a minute." (5 November 2026, replacing "Rahat can't answer right now. Everything else works."), "What Rahat did for you", "Noted by Rahat"; never agent, assistant or AI on screen (25 October 2026, replacing "Your agent"); in its answers it says "I", and its name only where a person would say theirs, while the app's fixed lines keep "Rahat" (4 November 2026, #556) |
| 14 | Which model leads | The task bank decides, on Rahat's own tasks, as a race the owner picks from (4 November 2026). JEV reads a chat's first message and code picks the model and its starting effort; the model stays for the chat, the effort changes per message. Rahat's whole menu of models stays at five to seven, never more than ten |
| 15 | Marks typed into the bar | A card, "Save these marks"; Publish and Share stay on the mark sheet (3 November 2026) |
| 16 | A notice's words | Rahat drafts them; the sender reads and presses Send. Remarks stay the teacher's own words (3 November 2026) |
| 17 | What Rahat does unasked, and the home page | Only scheduled tasks. Its work reaches the home page only as its final result, tagged "From Rahat", in "Waiting for you" or "For your information", under one line, "Rahat did N things for you" (3 and 4 November 2026) |
| 18 | Hindi and Hinglish typed in | Understood only if as well as English, measured in the task bank; Rahat answers in English (3 November 2026). Voice: English first, Hindi later (30 October 2026) |
| 19 | Chats | Kept 30 days, read only by the person; the panel shows the current chat; "Your chats" lists them (4 November 2026) |

## 5. Found on the way, filed as issues

Checked at `090051c` during the planning sweep and filed on 16 October 2026
with the owner's go-ahead; none is fixed here.

1. `lib/ai-models.ts` names Sonnet 4.6, which Anthropic lists as legacy, and
   its header still names routes that are gone (#284, which already covered
   the header).
2. Staff who have left still read the school, the staff list and the
   school's lists through `is_member`, which does not check `left_on`
   (`docs/staff-kinds.md`, section 7, admits it; part 13 of the school
   architecture says "nothing") (#307).
3. Parents are absent from `codes_for_child` and `children_in_scope`; they
   go through `is_guardian_of` alone (the memory plan notes it) (#308).
4. A stale comment in `app/[school]/layout.tsx` says the database stops a
   leaver's reads "once the access rule is rebuilt"; it has been (#309).
5. `student_guardians_select_staff` does not filter denied links while
   `child_family_contacts` and `guardians_in_scope` do (#310).
6. The school architecture's part 13 says personal details include an
   address; `students` has no address column (#311).
7. `lib/supabase/access.ts` and `app/app/page.tsx` still take a person's
   first school, not the one in the address (#312, after #34).
8. `lib/draft-parent-remark.live.test.ts` points at a deleted route (#284).
