---
purpose: The agreed plan for capability 2, an agent for every user, before it is built
read_when: Planning the other capabilities, combining the five plans, or building capability 2
kind: plan
delete_when: The agent is built and a living document describes it as it is
verified: 2026-10-26 at c3d86e1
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
repeated here: the [memory plan](memory-plan.md) (capability 1, the memory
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
child. Anything across schools. Marks, until this plan is checked against the marks
screens built in October 2026.

**What each person gets, by the flows that exist today** (checked at
`090051c`; the "not yet" column is the honest cost of giving the agent only
the operations Rahat's screens already have):

| Person | By itself | Proposes, the person taps | Not there yet |
| --- | --- | --- | --- |
| Class teacher | Any Section's register for the last seven days, a child's page by the access rule, family contacts, "New in your classes", their own diary | A mark or note in the register, a diary entry | Tests and marks, remarks, moving a child, timetable |
| Office | Every application with its claims, lists and draws; a child's record; a parent's sign-in state; the welcome guide | Admit a child, accept or decline, decide a claim, build or publish a list, schedule or record a draw, end an offer, fix or move a parent's sign-in, admissions settings | Moving or withdrawing a child (the database can, no screen does), documents on a child, notices, fees |
| Principal | Find a child; a child's details, family and health; the set-up | Diary entries only | Attendance across Sections (no screen uses that tick), published marks, a home page. Thin until those screens exist |
| Parent | Their own children, attendance, details, the welcome guide, their own notes and reminders | Nothing in the first version: a parent's only write today, confirming a child, is already one tap | Results, remarks, notices, a message to the teacher, fees, leave |
| Admin | Everything in School set-up and every record, read only; the gaps | All 60 School set-up operations (sessions, Classes, Sections, subjects, kinds, post titles, staff, teaching, Class teachers, abilities, settings, the welcome guide) | Nothing in a child's record, ever: the admin writes none |

**Where the person meets it: the Rahat bar** (the owner, 25 October 2026,
replacing the movable blob of 16 October). One key, or "Ask Rahat" in the side
menu for anyone who does not know the key, opens a bar at the top centre of
the page over a lightly dimmed page. A quick press opens it to type; holding
the key opens it listening, once voice is built, and releasing it shows the
words to correct before sending. Rahat answers in the bar: a sentence or two
and cards (a list of children; "Mark 3 absent? Approve, Edit, Decline"; a link
to the record). Esc closes it and nothing stays on the page; "Continue"
widens it into a panel on the right for longer work. It knows the page it was
opened on. A web page hears keys only while its tab is in front, and the
operating system and Chrome keep some (Fn, Ctrl+N, Ctrl+T, Ctrl+W, Ctrl+Space
on a Mac), so the key is a combination picked in a short trial on Windows and
Mac laptops in Chrome; the first candidate is Ctrl+K (⌘K on a Mac). The card
for a proposal appears in the bar and on the record's page, and waits on the
person's one waiting list. It is called Rahat: "Ask Rahat"; "Rahat can't
answer right now. Everything else works." when no model answers; "What Rahat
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
| **The loop** | The Anthropic SDK (`@anthropic-ai/sdk` 0.91.1) and one bounded call (`app/actions/setup-kinds.ts`); the API key | The thin loop (`lib/agent/loop.ts`) on the Vercel AI SDK, its version pinned; the socket (`lib/agent/socket.ts`: start or resume a run, send a message, hand a tool call to Rahat and return its result, stream text, end, report cost); one adapter each for Anthropic and OpenAI; automatic switching per request and the hand switches; the per-run budget; a streaming route that runs inside the person's visit; the model ids in `lib/ai-models.ts` (Sonnet 5.5 since step 0, #284); "Rahat can't answer right now. Everything else works." when neither model answers |
| **The tools** | 97 typed server actions in `app/actions/`, each a plain function `(slug, ...args)` that checks the person's access before writing (`lib/school/staff-actor.ts`, `lib/permissions/check.ts`); the "same child?" and "changed since you looked?" checks already in those actions; the read modules under `lib/` | A registry (`lib/agent/tools/`, one file per flow): each tool's name and description in the school's own words (`lib/terms.ts`), what it accepts, which action or read it calls, whether a rewind is clean, leaves a trace or is impossible, how to read the before-state and what the inverse is. Because the actions take the person's sign-in from the request, the agent calls them directly inside the person's visit; no rewrite of the actions. All 60 School set-up operations get tools (the owner, 16 October 2026). No tools for moving a child, because no screen exists, and none for marks until this plan is checked against the marks screens built in October 2026 |
| **"This school"** | The facts as rows: name and board, sessions and terms, Classes, Sections, subjects, kinds of account, post titles, responsibilities, admissions settings, three settings (`school_settings`, `lib/settings/registry.ts`) | A renderer that turns those rows into a short briefing at the start of every run, plus one line about the person; three new settings (quiet hours, holidays, exam weeks) in the registry and in `school_setting_is_valid`. "Which capabilities the school uses and which it has marked unused" waits for the configuration catalogue |
| **Skills** | Nothing | Two tables (a skill and its versions) in Rahat's registry, the propose, approve, retire and roll-back operations, a small per-school index, and the applying skill handed to the run when it starts; the version used is stamped on each run. Nothing uploaded to a provider |
| **Memory** | The memory plan, not built | The entry kind "noted by my agent" and the source "agent" on the diary; the agent's memory tools are the memory plan's operations; "while you were away" grows out of "Since you last looked". The agent has no memory until capability 1's tables and operations exist: the one hard dependency |
| **Identity** | Inside a visit the agent runs under the person's own sign-in (`lib/supabase/server.ts` reads the cookie), so the database decides exactly as for a screen; Rahat gates every tool call | The away mode (section 4, decision 5): the remember tick recorded on the server at sign-in, one database function "does this person have a live remembered sign-in" callable only by the clock, and a one-minute pass minted by Rahat with a signing key held on the server (Supabase accepts a self-minted token; the client library takes it through its access-token option). Leavers are skipped |
| **The record of what the agent did** | The append-only ledger (`lib/events.ts`), which signed-in people cannot read | Four tables: runs, steps with before-state and undone-at, the proposals inbox (approved, edited, declined, expired, counted), and saved and scheduled tasks; conversations in Rahat's own format; one ledger line per confirmed write naming the person and the run; the 30-minute rewind, run from the steps table through the same operations, as the person; nothing durable with a vendor |
| **The clock** | Nothing: no scheduled jobs anywhere | A scheduled job in the database (`pg_cron` with `pg_net`) calling one Rahat route with a secret, to the minute on any Vercel plan; a cheap non-model check first; a run started only when there is work; idempotent run keys; a heartbeat row the admin's gaps list shows |
| **Cost and observability** | `console.error` and the ledger | Cost and reason recorded on every run; a frozen bank of real tasks run as a paid test on demand, like the voice test; the heartbeat. Cost is tokens only, a few cents a task; a per-run budget of about a quarter of a dollar |
| **The door** | The side menu, on the staff side and the parent side (since 26 October 2026) | The Rahat bar in both layouts (one key, or "Ask Rahat" in the side menu that group 1 of the build plan builds), proposal cards, "What Rahat did for you", the saved and scheduled tasks page, the admin's quiet-hours setting, each person's switches, the Rahat-team pause. Voice, its own later step: the microphone allowed for Rahat's own pages (`next.config.ts:28` blocks it today), a speech service and its key chosen by a spoken trial, each person's list of names sent with each recording, and a bank of spoken requests in Hindi and Indian English |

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
| Fallback: the lead model's key removed mid-bank; then both keys removed | Runs finish on the second model, noted in the log; with both gone, every screen works and the bar says "Rahat can't answer right now. Everything else works." |
| Speed and cost on the lead model | First words within 2 seconds; a typical task under 20 seconds; cost per task reported, target at most 10 cents |
| Away mode: a run under the one-minute pass | Reads exactly what the person reads, checked against a direct read; writes nothing |
| Simplicity: the walkthrough as each kind of person | Plain words, one tap, nothing that needs explaining; a confusing moment counts as a failure |
| Credits used | Reported |

### The build order (a dependency order, no dates)

After capability 1's first two steps and its gate; the combined session
orders the two.

1. **Interfaces** (one pull request, one migration), alone, first: the
   tables for runs, steps, the proposals inbox, saved and scheduled tasks,
   skills and their versions, each person's agent switches, the school's
   quiet hours (holidays and exam weeks are read from the school calendar),
   the remembered-sign-in record; row rules (a person's runs, steps, proposals and
   tasks are readable by that person alone) and tenant-isolation tests; the
   socket with a fake model for tests; the tool registry's shape; the waiting list,
   the card and the clock as the build plan builds them. Everything later is
   written against these.
2. **The loop** (one pull request), alone, second: the thin loop, the two
   adapters, switching and the hand switch, the per-run budget, the
   streaming route inside the person's visit, tool execution through the
   registry, the log per step, the card pause and resume, the 30-minute
   rewind, the "this school" briefing and the person's line, the memory
   tools, the resting state.
3. **The tools**, side by side in worktrees across Claude Code and Codex,
   one flow each, sharing no files beyond one registry file per flow:
   attendance; admissions; children's records and parent sign-ins; the
   parent side; the shared reads; School set-up (all 60, one or two
   worktrees). Each adds its registry entries, unit tests and task-bank
   entries only.
4. **The gate** above (one pull request of tests and a report).
5. **The screens**, five worktrees side by side, calling only step 2's
   operations: (a) the Rahat bar in both layouts; (b) proposal cards,
   "What Rahat did for you" and rewind; (c) saved and scheduled tasks, the away
   switch and the person's switches; (d) the admin's quiet hours and the
   Rahat-team pause; (e) skills: propose, approve,
   retire, roll back, and "while you were away" on the home page.
6. **Away mode** (one pull request, one migration), beside step 5, on the
   clock the build plan builds with memory: the one-minute pass (its
   signing key set up on the hosted project with the owner),
   prepare-on-arrival.
7. **The finish**: a walkthrough in Chrome as a teacher, the office, the
   principal, a parent and the admin on a local production build; the
   product map and the documents; promotion, migrations first with the
   owner's approval, the rest merged on green, overnight in IST.

About sixteen pull requests. Every one of them follows the rule in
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
| 1 | Where the person meets the agent | The Rahat bar: one key or "Ask Rahat" in the side menu; a press to type, a hold to speak once voice is built; answers and cards in the bar; "Continue" widens it to a panel (25 October 2026, replacing the movable blob and resizable chat of 16 October) |
| 2 | The trail and the rewind | Everything the agent does is recorded, dated and logged; the person can rewind the agent's work within 30 minutes. A rewind that would send a child's admission back ends it as entered in error with a trace; an email already sent or a public list already seen cannot be undone, and the card says so before the tap |
| 3 | Access | Exactly the person's own, never more; the database enforces it |
| 4 | Memory, learning, proactive behaviour, the backbone | Decided in the [agents plan](agents-memory-learning-proactive-plan.md): no memory of the agent's own, text-only learning with approval, three quiet proactive forms plus Scheduled Task, Rahat's own loop and clock |
| 5 | The agent while the person is away | A per-person switch, "Let my agent work while I'm gone", off by default; on only while the person is signed in on at least one remembered device, and off by itself when the last such sign-in ends (sign-out, 90 days, the admin's sign-out-everywhere, the last day at the school). On: Rahat's clock mints a one-minute pass in the person's name for reads and drafts only; no writes, no memory notes; drafts wait in the inbox and are re-checked on opening. Off: prepare on arrival. The same rule for every kind of account, the admin included |
| 6 | Skills | The text lives in Rahat as versioned rows and is handed to the run when it starts; nothing uploaded to a provider |
| 7 | Which School set-up operations the agent learns | All 60, in the first version; they exist as checked actions and each needs only its wrapper and test |
| 8 | Who reads a person's agent log and inbox | Only the person, as with their diary; the Rahat team on the database for support |
| 9 | A parent's agent in the first version | Yes, thin and honest: reads and the diary, no writes |
| 10 | The gate's pass marks and the cut rule | Anything that writes: every task in the bank, or the tool is cut; reads 95%; the second model 80% |
| 11 | Spend limits | A budget per run of about a quarter of a dollar, after which the agent stops and says so; no monthly cap per school for now; spend alerts on the owner's account |
| 12 | A card nobody answers | Waits seven days, then expires; the task closes as not done, the log says so, the person can ask again |
| 13 | What it is called | Rahat: "Ask Rahat", "Rahat can't answer right now. Everything else works.", "What Rahat did for you", "Noted by Rahat"; never agent, assistant or AI on screen (25 October 2026, replacing "Your agent") |
| 14 | Which model leads | Not a decision of the owner's: the task bank decides, on Rahat's own tasks |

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
