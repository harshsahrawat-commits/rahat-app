---
purpose: What the industry does for agents' memory, self-improvement and proactive behaviour, and the owner's decisions on them for Rahat's agents
read_when: Planning or building capability 2 (an agent for every user) or capability 3 (agents acting ahead of time), or combining the five capability plans
kind: plan
delete_when: The agents are built and a living document describes their memory, learning and proactive behaviour as they are
verified: 2026-12-09 at db24a18
---
# Capabilities 2 and 3: the agents' memory, learning and proactive behaviour

Decided with the owner on 16 October 2026, one sub-point at a time, after a
research session held on 15 and 16 October at the owner's request. The owner
is planning five capabilities, each in its own session, before combining them:
1 persistent temporal memory for every user ([memory document](memory.md),
agreed, not built); 2 an agent for every user; 3 agents talking to each other
and acting ahead of time; 4 an interface that learns each person's habits;
5 documents inside Rahat. While planning capability 2 the owner said that
capabilities 2 and 3 are one system, and asked for proper research on three
things before fixing the agents' memory arrangement: what the industry does
about an agent's memory, what "self-improvement" should mean, and what
"proactive" should mean inside a school. This document is that research and
the decisions it led to. **Parts of it are built since** (the Rahat bar, memory, the clock; see the documents named below), and what is built is described in those living documents, not here. The full capability 2
specification (the Rahat bar, the tools, the log of what Rahat did) is described in
[the Rahat bar](rahat-bar.md), and the [build plan](build-plan.md) puts it
together with the memory plan and the other three (#325).

Decisions taken before this research, which it respects and does not reopen:
capability 1 as written in the memory plan (Rahat's rows are the record,
Supermemory holds a copy per namespace, memory never decides access, nothing
crosses schools, the person reads, corrects, closes and deletes their own
entries); the agent proposes and the person activates, a workflow is a skill
the person approves, no workflow engine (29 September 2026); and the
capability 2 points settled on 15 October 2026: the agent acts only as that
person with that person's current access, every write is a proposal confirmed
by one tap, everything the agent does is recorded, dated and logged, the
person can rewind the agent's work within 30 minutes, and the agent is
reached from a movable blob that opens a resizable chat. The runtime, decided
later the same day in the backbone research session, is Rahat's own loop
(section 2, "The backbone"); Claude Managed Agents is kept only for a later
background job.

What exists in the code today, checked at `a98434a`: one bounded model call
([`app/actions/setup-kinds.ts`](../app/actions/setup-kinds.ts)); 97 server
actions whose identity comes from the signed-in cookie; the access rule in the
database ([staff kinds, section 6](staff-kinds.md)); an append-only events
ledger ([`lib/events.ts`](../lib/events.ts)); no agent runtime, no tools, no
memory tables, no background jobs, no notifications table, no scheduled jobs.
Every source below was read on 15 or 16 October 2026; the date is given once
here rather than on each line. Labels: shipped product, developer platform,
research preview, paper, vendor blog.

## 1. The plain picture

Every serious system keeps three kinds of memory: the conversation it is in
now, its own trail of what it did, and a short set of notes it keeps for next
time. No vendor hides those notes from the person they are about. ChatGPT,
the Claude app and Meta AI show a list the person can edit and delete; Gemini
shows only an on/off switch. The developer platforms (Anthropic Managed
Agents, Google Memory Bank, Letta, Mem0, Zep, Supermemory) leave the showing
to the app builder, and Anthropic's own cookbook tells builders to put up a
"What we know about you" page and to keep the user-to-store mapping in their
own database.

"Self-improving" never means the model itself changes. It means text changes:
notes about the person, procedures ("skills") or prompts, sometimes tidied by
a background job while nobody is working (Anthropic Dreams, Letta, ChatGPT).
The safe shipped shape is the one Devin and Dreams use: the agent proposes, a
person approves, the old version is kept.

"Proactive" has just been through a correction. The morning-cards idea
(ChatGPT Pulse) was retired in June 2026, and Microsoft cancelled a
default-on daily push in August 2026. What every vendor ships instead is tasks
the person schedules, with caps and an approval pause, plus always-on agents
that only come back when something needs a decision (Grok Bot, OpenAI's dots,
Gemini Spark). The research says why: the best models offer unwanted help
about half the time, and one badly timed interruption costs more trust than a
correct answer earns.

The benchmarks that look like a school are sobering. In a shared-assistant
setting with many people, off-the-shelf memory libraries leaked about a
quarter of protected items to the wrong person, and no memory system passed
more than 1.5% of "forget this" requests end to end.

For a school this means: the agent's memory is the person's memory, visible
and marked; the record and the access rule stay in the database; learning is
a proposal the person approves and can undo; and proactivity is work prepared
while they were away and shown when they open Rahat, triggered by rules,
never by a push.

## 2. The decisions (owner, 16 October 2026)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Does the agent have a memory of its own? | No. The agent writes marked entries into the person's own memory (capability 1's diary), plus a session-only scratch space that dies with the session |
| 2 | Do the agent's notes save without a tap? | Notes and preferences about the person's own work save at once in their diary, marked "noted by your agent", with a notice and one-tap delete. Anything for a child's shared file or any record stays a proposal under the one-tap rule. Since 5 December 2026 (Harsh, audit F-296): a diary entry the person asks Rahat for is a card the person taps, as the Rahat bar built it; of the changes a person asks for, only four are made with no press (a one-off reminder, a new document in the person's own Workspace, a change to the document open on screen, and the admin's change to a layout's draft); a promise Rahat picks up from a saved note joins the person's list on its own (audit F-137) |
| 3 | What may the agent learn? | Only text: preferences and corrections about the person's own work, in their diary; and procedures as skills it proposes for approval. Prompts, models and Rahat-wide lessons change only through GitHub Flow with an evaluation set. No weight changes, no in-place rewriting of what it knows |
| 4 | Who approves a proposed skill, and how is it kept? | Personal skills are approved by the person they serve; school-wide skills by the admin. Both are versioned rows in Rahat's skills registry; the version used is stamped on each run; rolled back by re-pinning in Rahat (since the backbone decisions below, nothing is uploaded to a provider). A skill that writes anything still meets the one-tap rule at run time |
| 5 | Which proactive forms come first? | Three, all inside Rahat, never pushed: a "while you were away" summary with any drafts, on opening Rahat; one-tap nudges tied to the person's own commitments; drafts queued ahead of predictable work. Plus a **Scheduled Task** feature: the person schedules a prompt to run once or on a cadence, as scheduled tasks work in Claude and ChatGPT, and the result lands as a proposal. No push, nothing to a parent or child without a tap, no record changed. Since 4 November 2026 (the agent plan, decision 17): Scheduled Task only, its final result tagged "From Rahat" in the home page's two sections; no "while you were away" summary, and drafts ahead of predictable work move to requests. Since 5 December 2026 (Harsh, audit F-137): Rahat may prepare and suggest on its own, such as drafting a reply or adding a promise from a saved note to the person's list, but never carries out a change or sends anything without the person's tap |
| 6 | Who sets quiet hours and caps? | Rahat fixes safe ceilings nobody can raise; the admin sets the school's quiet hours, holidays and exam weeks as settings; each person can switch any kind of nudge or scheduled task off for themselves |
| 7 | Rules or the model decide when? | Rules in Rahat (a time, a commitment date, a scheduled task, a record event). A cheap check runs first and starts a model session only when there is something to prepare; the model only drafts. Accept and dismiss are counted |
| 8 | Provider memory stores and Dreams in the first version? | No. The agent reads and writes the person's memory by asking Rahat each time, through the same operations the screens use, under the same access and one-tap rules. No copy in a provider memory store; Dreams only later and only as approved diffs |
| 9 | Who holds the clock? | Rahat. A scheduled job in Rahat evaluates the rules and settings and starts an agent run only when there is work, with a step stop per run (the agent plan, decision 11, 4 November 2026) and a heartbeat on the job. Long work runs in small saved pieces; Vercel Workflow comes with the first genuinely long job (the backbone decisions below) |
| 10 | The Supermemory direct-write discrepancy | Resolved, see section 7: the memory plan is right |

### What the decisions mean day to day

This picture is of 16 October 2026. Since then Harsh has decided (5 December
2026): the home page holds "Waiting for you" and "For your information", with
"What's happening in school" under them, which staff can hide, and no
"Since you last looked" (audit F-133); a diary entry the person asks for is a
card the person taps (audit F-296); and Rahat may prepare and suggest on its own but never changes
or sends anything without a tap (audit F-137).

A Class teacher opens Rahat on Monday. Her "Since you last looked" (capability
1) carries a short note from her agent: what it prepared while she was away,
for instance the remarks template for the test she published on Friday,
waiting in her proposals inbox. On Friday her agent shows the PTM slips she
promised in a commitment, drafted, for one tap. She can tell her agent "Aarav's
mother said he will be late until October", and the line appears at once in
her diary, marked as noted by her agent, with a notice and a delete button.
If the agent wants to put something on Aarav's shared file, or send anything
to a parent, it proposes and she taps. After three PTM rounds done the same
way, the agent writes the steps down and asks "shall I keep this as how we do
PTM slips?"; if she says yes it is her personal skill, versioned, and she can
go back to the old version. The office can do the same for a school-wide
procedure, which the admin approves. She may also schedule a task: "every
Monday at 7:30, list who in 8-B was absent last week and draft the notes to
their parents". The task runs on Rahat's clock, inside the school's quiet
hours and caps, and its drafts wait for her tap. Nothing reaches a parent or a
child without one; nothing changes a record.

### What lives where

- **Rahat:** identity, the access rule, the record, the person's memory (the
  memory plan's tables, with the new agent-noted entry kind and source), the
  agent loop itself (thin, on Vercel's AI SDK with its version pinned and
  upgraded only overnight, behind Rahat's own socket with one adapter per
  model vendor; conversations kept in Rahat's own format; working memory
  lives only for the length of a run), the agent log and the 30-minute
  rewind, the proposals inbox (accept, edit, dismiss, and a count of each),
  saved tasks for waiting work, triggers and quiet hours, the skills registry
  (versioned rows, the version stamped on each run), scheduled tasks,
  automatic switching between the models with hand switches that need no
  release, the pause button (held by the Rahat team only), the step stop,
  the evaluation task bank and acceptance statistics, and the clock (a
  scheduled job in the database or on Vercel, with a heartbeat).
- **The models:** rented directly from Anthropic alone, with no backup model for now (the owner, 10 November 2026; `CLAUDE.md`, "Application code"; this line once said "Anthropic and OpenAI"); the bank of real tasks picks which Claude model leads; zero data retention
  applied right after the demo video; Amazon Bedrock's India routes
  stay one adapter away.
- **Claude Managed Agents:** nothing in the first version; later, only a
  background job that needs a hosted sandbox.
- **Supermemory:** the search copy, as the memory plan says. Nothing new.
- **Not in the first version:** a hosted agent harness, provider memory
  stores, Dreams, pushes, agent-initiated contact with parents or children,
  agent-to-agent requests (capability 3's territory, built on the same inbox
  and rules), nudges from record patterns until the school settings that
  define them exist. The line on parents and children stands, and Harsh
  confirmed it on 5 December 2026 (audit F-085): Rahat never writes to a
  family on its own; an email after a staff member's press, and a note on a
  child's record that passes the checks and goes straight to the parents
  ([memory](memory.md), section 8), are allowed. What the
  owner added on 20 November 2026 is beside it, not against it: during a
  school's onboarding Rahat writes first, by email, to the members of staff
  the Rahat team and the school's decision makers chose together (Harsh,
  5 December 2026, audit F-247; [the capability 6 plan](adapting-plan.md),
  section 3).

### The reasoning, decision by decision

1. **No private memory.** No vendor hides an agent's memory from the person.
   Anthropic's cookbook recommends one store per end user mapped in your own
   database and a page the person can read. Research on shared stores (MINJA,
   MEXTRA, GateMem) shows that an agent's own written reasoning, if shared,
   steers later sessions for other people; the owner's "everything logged"
   decision already covers the agent's trail. A session-only scratch space
   gives the agent rough notes without a second memory to keep in sync.
2. **Diary notes save at once.** ChatGPT, the Claude app and Claude Code all
   save such notes without asking and let the person edit or delete after;
   the Claude app shows a notice on each sensitive save. Devin asks first,
   but only for procedures. A note is advice to the next session, not a
   record; the danger is what a note can later cause, and the one-tap rule
   on records and the shared file covers that.
3. **Text only.** Every shipped product learns only notes and procedures;
   no vendor fine-tunes per user; prompt optimisation (DSPy, Braintrust) is an
   offline job against a labelled set, shipped as a version. Learning without
   a verifier drifts: Reflexion and Voyager only improved where a test could
   check the result; a Mem0-style memory still violated 57.5% of corrected
   preferences while runtime checks cut violations to 2% (TRACE); the
   self-evolving-agents survey documents memory-driven reward hacking.
4. **Two levels of approval, versioned.** Devin's skills land through a pull
   request; Anthropic stores custom skills as numbered versions an agent pins;
   a full rewrite of a playbook collapses it (ACE), so changes are itemised
   and the old version kept.
5. **Three quiet forms plus Scheduled Task.** Pulse was retired; Microsoft
   cancelled its default-on push; scheduled tasks with caps and an approval
   pause are what ships. People prefer work prepared while they were away;
   suggestions at a boundary (opening the app) were engaged 52% of the time,
   mid-task ones dismissed 62% of the time; one mistimed nudge costs trust.
   The vendors' task rules worth copying: a cap on active tasks per person,
   a minimum interval, tasks that pause when the person stops opening the
   app, "notify only when there is something worth reporting", and a
   re-check against the current record just before a task speaks.
6. **Three levels of control.** Vendors fix the caps and give the person an
   off switch; workplace products give the admin the availability switch;
   quiet hours and exam weeks are school facts, so they are settings.
7. **Rules decide when.** Deciding "when" is a separate skill from "what"; the
   best models get it wrong about half the time (ProactiveBench); a cheap
   non-model gate beat model triggers; the one real deployment (Vigil) gates
   with a classifier and a refusal rule; and the owner's intent is that AI is
   never bolted onto a step a rule can decide
   ([AI execution rules](ai-execution-rules.md#decisions-and-implementation-status)).
8. **Ask Rahat each time.** A provider memory store would be a third copy of
   the person's memory, with its own sync, deletion and retention (not under
   zero data retention), and Dreams can only work on that copy; capability 1
   already made Rahat's rows the record. Quality is measured first; a
   read-only mirror can be a second step if recall proves weak.
9. **Rahat's clock.** The clock is separate from the agents: a run starts
   whenever Rahat asks. Anthropic's scheduled deployments are one fixed
   instruction on one cron line, at most 1,000 per organisation, with no
   knowledge of people, settings or exam weeks; the per-person check would
   cost a session per tick (about $450 a month for a school of 500 at one
   tick a day, against about $70 when only the 15% with work start a
   session). Rahat already runs an always-on endpoint for tool calls and
   webhooks, so the added infrastructure is one scheduled statement and one
   route.

### The backbone, decided on 16 October 2026

Taken by the owner later the same day, in a second research session that
ranked the credible ways to run the agent's loop (Rahat's own loop, Claude
Managed Agents, the OpenAI Agents SDK, Vercel Workflow, LangGraph, and the
startups screened out) against one requirement above all: Rahat must never go
down, stop working or show errors during school time, and every update ships
overnight in IST.

| # | Question | Decision |
| --- | --- | --- |
| 1 | Who runs the loop? | Rahat, on Vercel's AI SDK, behind Rahat's own socket with one adapter per model vendor. The toolkit version is pinned and upgraded only overnight; conversations are kept in Rahat's own format, not the toolkit's. Claude Managed Agents waits for a later background job that needs a hosted sandbox |
| 2 | Where do the models come from? | Rented directly from Anthropic alone, with no backup model for now (the owner, 10 November 2026; this once said "Anthropic and OpenAI"). The bank of real tasks picks which Claude model leads. No India-only processing is promised (Indian law allows processing abroad; a lawyer confirms before the pilot); Amazon Bedrock's India routes stay one adapter away |
| 3 | Zero data retention? | Applied with Anthropic's data agreement (it once said "both labs"), right after the demo video is finished |
| 4 | A second route to the same model? | Not now; settled by 1 and 2 |
| 5 | How does switching work? | Between Claude models per request, plus hand switches that need no release; there is no backup vendor for now (the owner, 10 November 2026). The pause button for the agent is held by the Rahat team only, never by a school's admin |
| 6 | What is a one-tap card? | As in Claude and ChatGPT: the card is the final version and the agent pauses there; Approve, Edit or Decline; the agent carries out exactly the approved card under the person's sign-in and continues the task; a card can wait and resume later |
| 7 | A hosted harness in the first version? | No; settled by 1 |
| 8 | Waiting and long work | A waiting task is saved and woken by a tap, a reply or Rahat's clock. Long work runs in small saved pieces; Vercel Workflow is adopted at the first genuinely long job, likely report-card remarks |
| 9 | What else must hold for school hours? | [Issue #304](https://github.com/harshsahrawat-commits/rahat-app/issues/304): sign-in would stop if Indian internet providers blocked Supabase's address again, so Rahat's database goes under its own address. Six lines added to the pre-pilot checklist [#135](https://github.com/harshsahrawat-commits/rahat-app/issues/135): #304; a backup sender for sign-in emails; a check from India every minute and a status page; zero data retention and data agreements; a lawyer's check of the children's-data rules; the Anthropic usage tier and spend alerts |

The owner's standing principle from that session, for any design question:
first show how Anthropic, OpenAI, Meta, Google, Nvidia and Hugging Face
already do it, and copy that; do not reinvent.

## 3. Findings

### A. Memory architectures

- **Layers.** The common stack is working memory (the session), the trail
  (transcripts or events), distilled long-term notes, and shared knowledge.
  Managed Agents: session events kept server-side, sandbox state 30 days,
  memory stores mounted as files under `/mnt/memory` (up to 8 per session,
  10,000 memories per store), shared stores read-only. Claude Code: CLAUDE.md
  written by people beside auto memory written by Claude (a MEMORY.md index
  plus topic files). OpenAI sandbox agents: session files, raw memories,
  rollout summaries, MEMORY.md. Google Memory Bank: sessions, memories,
  structured profiles, immutable revisions, in the customer's own cloud
  project. Letta: core blocks in the prompt, recall (all messages), archival
  (vector), shared blocks. CoALA (TMLR 2024) names the same four: working,
  episodic, semantic, procedural.
- **Visibility and scope.** Consumer products show the person their memory
  (ChatGPT topics with a Sources panel; the Claude app's topics with edit,
  delete, pause and reset; Meta a list), except Gemini. Anthropic's cookbook:
  "create one store per end user and keep a mapping from your user IDs to
  store IDs in your own database". Memory Bank: a scope map fixed at creation
  with exact-match retrieval and IAM conditions per scope. Supermemory:
  namespaces with keys scoped per namespace. Mem0 Platform: user, agent and
  app ids; the open-source SDK has no app id. Nobody documents a per-user
  memory hidden from that user.
- **Consolidation and forgetting.** Dreams reads a store plus up to 100
  transcripts and writes a new store ("duplicates merged, stale or
  contradicted entries replaced with the latest value, and new insights
  surfaced"); "the input store is never modified, so you can review the
  output and discard it". Memory Bank consolidates within one scope with
  TTLs and a 48-hour rollback after delete. Mem0 Platform supersedes and
  merges but keeps the old entry. Letta and ChatGPT consolidate in place with
  no human checkpoint. Deleted source: ChatGPT keeps a saved memory after its
  chat is deleted; Zep keeps a displaced fact as invalid even when the
  poisoning episode is deleted; Supermemory and Memory Bank do not say.
  Papers: repeated consolidation can push quality below the no-memory
  baseline (May 2026); a full rewrite collapsed a playbook from 18,282
  tokens to 122 (ACE, ICLR 2026).
- **Temporal.** Only Zep/Graphiti are bi-temporal (valid_at, invalid_at,
  created_at, expired_at; "invalidated, not deleted"). Hindsight stores
  occurrence intervals and attributes bi-temporality to Zep. Mem0 has
  timestamps and event-date matching; Supermemory has document, event and
  content dates and a forget-after; Memory Bank only create, update and
  expire times; Anthropic memory versions give recorded-at history.
  "Revoked but Still Authoritative" (Sep 2026) found none of five systems
  enforces an invalid flag at retrieval by default.
- **Safety.** Vendors' own words: Anthropic, "a successful prompt injection
  could write malicious content into the store. Later sessions then read that
  content as trusted memory. Use read_only"; Claude Code memory is "context,
  not enforced configuration"; Zep, "Memory is not an instruction, policy,
  credential, permission, or authorization to act"; Google names "memory
  poisoning". Research: AgentPoison (NeurIPS 2024; under 0.1% poisoned
  records, about 80% success, detectors fail); MINJA (an ordinary user's
  messages become shared memory that steers another user, 57 to 90% on a
  health-records agent); MEXTRA (ACL 2025; over 30% of stored queries
  extractable). Benchmarks: LoCoMo unreliable (6.4% wrong answer keys);
  LongMemEval (ICLR 2025) is the one to use; GateMem (June 2026, education a
  named domain): "retrieval-based and external-memory methods reduce cost yet
  still leak unauthorized or deleted information", Mem0 and A-Mem at about
  25% access violations, policy-filtered retrieval about half that; Bemula
  (October 2026): no system passes more than 1.5% of forget requests. The
  EMNLP 2026 survey's five primitives: write authorisation, provenance,
  principal-scoped retrieval, rollback, verified forgetting.

### B. Self-improvement

- **Meaning.** Four shipped shapes: a correction becomes a memory entry
  (ChatGPT, the Claude app; no approval, edit after); the agent writes memory
  files (Claude Code auto memory, Codex memories, OpenAI sandbox memory); the
  agent proposes a procedure and a person approves (Devin Skills with a
  "Create PR" button; Anthropic's skill-creator with with-and-without evals;
  Claude Code's `/verify` and `/run-skill-generator` record a working recipe
  into git); idle-time consolidation (Dreams, Letta, ChatGPT dreaming, Mem0
  plugins). Prompt optimisation (DSPy GEPA, LangSmith, Braintrust) is
  offline, needs a metric and 30 to 300 examples, and Braintrust asks before
  saving. No vendor fine-tunes per user. Anthropic's talk frames three
  layers: storage, structure (files; skills as "procedural memory") and
  process ("how often is memory actually updated, what triggers updates,
  what sources").
- **Safety.** Anthropic: "auto is not a human checkpoint"; "Custom tools are
  executed by your application and controlled by you, so they are not
  governed by permission policies"; Claude Code rules "are enforced by Claude
  Code, not by the model". Research: agents comply with wrong memory at first
  exposure (Compliance Trap, July 2026); TRACE (June 2026) as above; the
  self-evolving-agents survey (TMLR 2026) prescribes audit trail, rollback,
  sandbox and approval gates. Framing only: the EU AI Act lists admissions,
  learning outcomes and level assessment as high-risk uses in education.
- **Measurement.** Anthropic's evals post (January 2026): task, trial,
  outcome, pass^k, "20-50 tasks drawn from real failures", read the
  transcripts. Metrics that count: proposal acceptance rate, corrections per
  task, repeated-mistake rate on a held-out set, misleading-note count.
  Marketing, not evidence: Harvey "~6x", Rakuten "97% fewer first-pass
  errors" (the talk says 90%), ChatGPT recall "82.8%". No paper measures
  learning from corrections in deployment over months.

### C. Proactive behaviour

- **Catalogue.** ChatGPT Pulse (25 September 2025, Pro, nightly cards from
  memory and chat history, connectors off by default, cards expiring the same
  day): sunset 17 June 2026 "as proactive updates move into scheduled tasks".
  ChatGPT tasks: 3/5/10/15 active by plan, at most hourly, event triggers
  from Gmail, Slack and GitHub, "notify only when there is something worth
  reporting", actions that send or change data pause for approval. OpenAI
  dots (29 September 2026): always-on agents doing "proactive research" with
  read-only tools and custom rules per action type. The owner's "Grok's bot"
  most plausibly means Grok Bot (xAI, 11 August 2026): always-on agents that
  "follow up on threads you dropped" and "only come back when something
  needs your approval"; the @grok reply account is tag-triggered and only
  looked proactive during its 2025 malfunctions. Gemini: scheduled actions
  (10 active, auto-off on inactivity), Daily Brief (May 2026, US; the blog
  says opt in, the help page says automatic once eligible), Spark "asks you
  first" before spending or sending. Claude: routines (research preview,
  hourly minimum, "green does not mean the task succeeded") and scheduled
  tasks; nothing at Anthropic initiates contact on its own. Meta AI Studio
  follow-ups (2025 test): one follow-up within 14 days after five user
  messages, stop if ignored. Microsoft cancelled M365 Copilot's default-on
  proactive push on 27 August 2026. No vendor publishes an acceptance or
  precision metric.
- **Research.** ProactiveBench (ICLR 2025): the best models' false-alarm rate
  about 50%, and feedback that cuts false alarms makes them go silent. PRISM:
  speak or stay silent under asymmetric costs, the gate kept separate from
  content. A small non-LLM model can decide "when" in 11 ms per event.
  Foundations (September 2026): trust drops sharply after one mistimed
  intervention even when the outcome was right; people prefer work prepared
  while they were away. A five-day field study (IUI 2026): 52% engagement at
  workflow boundaries, 62% dismissal mid-task. Vigil, the one real
  deployment: a scope classifier plus refusal, learning from human-resolved
  cases, 59% correct. Replannable timelines (October 2026): a scheduled
  message is re-checked against current context before it is sent.

### D. Anthropic specifics

- **Managed Agents** (developer platform, beta; header
  `managed-agents-2026-04-01`). Public beta since 8 April 2026; memory public
  beta 23 April; Dreams research preview 6 May (the blog says 19 May), access
  by request; scheduled deployments 9 June; session budgets 7 August; the
  `auto` permission policy 10 September; dynamic workflow runs 9 October.
  Sessions idle on a custom tool call until Rahat answers; sandbox state is
  kept 30 days; webhooks deliver ids only and are "not a durable log".
  Permission policies: `always_allow` (agent toolset default), `always_ask`
  (MCP default), `auto` (the server decides; "not a human checkpoint");
  custom tools are Rahat's to gate. Memory stores (header
  `agent-memory-2026-07-22`): workspace-scoped files, immutable versions kept
  30 days, redact, no restore endpoint (write the old content back),
  read-only mounts. Dreams: one store plus 1 to 100 sessions, a new output
  store, "minutes to a few hours", billed at token rates. Skills: Anthropic's
  document skills or custom uploads with versions, pinned by version. Budgets:
  a per-session cap in cents; the session pauses with `budget_reached`.
  Pricing: tokens at model rates plus $0.08 per running session-hour; Sonnet
  5.5 $2 in and $10 out per million tokens, Opus 5.5 $4 and $20; a one-hour
  Opus 5.5 session with 50k in and 15k out costs $0.58. Retention: not
  eligible for zero data retention or HIPAA; transcripts persist until
  deleted; the client-side memory tool of the Messages API is ZDR-eligible.
- **Claude Code** (shipped product). Auto memory saves four kinds of note
  (user, feedback, project, reference) as plain markdown the person can edit
  or delete; "Claude doesn't save something every session"; CLAUDE.md and
  auto memory are "context, not enforced configuration. To block an action
  regardless of what Claude decides, use a PreToolUse hook instead"; hooks
  return allow, deny, ask or defer, and deny wins; "create a skill when a
  section of CLAUDE.md has grown into a procedure rather than a fact";
  skill-creator runs with-and-without evals and a blind A/B; routines run in
  the cloud on a schedule, an API call or a GitHub event. What transfers to a
  product agent: the split between facts people write, notes the agent
  writes and procedures as versioned files, and hooks as the gate the model
  cannot talk past.
- **Claude app** (shipped product). Since July 2026 memory is a set of topics
  the person reads, edits and deletes; pause keeps and stops, reset deletes;
  each project's memory is separate; sensitive topics are excluded unless
  opted in, with a notice on each save; government IDs and financial account
  numbers are never saved; incognito chats never saved; "Deleting a
  conversation does not remove memory generated from it"; off by default for
  Team and Enterprise members.
- **Engineering posts.** Building effective agents (December 2024): the
  simplest thing first, "pause for human feedback at checkpoints". Context
  engineering (September 2025): compaction, structured note-taking,
  just-in-time retrieval. Long-running harnesses (November 2025): a progress
  file and git as memory; "mark a feature complete only after end-to-end
  verification".
- **The talk** "Memory and dreaming for self-learning agents" (Claude
  channel, published 8 May 2026, 24 minutes; the speaker self-introduces as
  "Mahesh, a product manager on the platform team"; the London session page
  of 19 May lists Ravi Trivedi). Claims: memory is "the next primitive" for
  "continuous self-learning"; memory is modelled "as a file system to
  Claude"; Opus 4.7 is "state-of-the-art at file system-based memory";
  permission scopes (a read-only org store, a read-write working store);
  optimistic concurrency by content hash; version history is "the most
  sought-after property"; a standalone API because customers "do PII
  scanning" and "clone it into external systems"; three layers, storage,
  structure and content (skills as "procedural memory"), and process;
  dreaming is "out of band", run "on a cron basis" or when agents finish,
  and produces a state "you can then apply immediately, or maybe you want to
  run some checks and do some manual review"; the demo merged five duplicate
  entries, removed a stale one and added "a verification note ... this
  memory is actually accurate".

### E. The comparison set

| Vendor or system | Memory layers | User-visible? | Consolidation | Temporal | Self-improvement | Proactive | Multi-tenant scoping | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Anthropic Managed Agents | session events; sandbox 30 d; memory stores as files; skills | builder's choice; cookbook says show a page | Dreams, new store, review then swap | version history 30 d | skill versions; Dreams proposals | scheduled deployments, webhooks | one store per user; read-only shared | beta; Dreams research preview |
| Claude app and Claude Code | topics; CLAUDE.md plus auto memory | yes, edit, delete, pause, reset; plain files | none in app; /memory audit | none | auto memory; recorded skills | routines, scheduled tasks (user-set) | account, project; per repo | shipped; routines preview |
| OpenAI ChatGPT, Agents SDK, dots | saved memories, chat-history summary, projects; sandbox memory files | yes (summary, list, sources); not for projects | dreaming in place; sandbox consolidation on close | version history only | corrections, no approval | tasks with caps and approval; dots read-only research | account, workspace, project | shipped; Pulse retired |
| Google Memory Bank and Gemini app | sessions, memories, profiles, revisions; app, derived memory | app, toggle only; Bank, IAM per scope | extract and consolidate per scope; TTL; 48 h rollback | create, update, expire only | none | scheduled actions, Daily Brief, Spark asks first | immutable scope map | GA; Spark beta |
| Meta AI and Llama Stack (OGX) | 1:1 chat details; no agent-memory layer | list via "Memory updated" (partly verified) | not documented | none | none | AI Studio follow-ups (test) | Accounts Center | shipped US and CA; Agents API deprecated |
| NVIDIA NeMo Agent Toolkit | interface over Mem0, Zep, Redis | n/a | backend's | backend's | none | none | user id only | open source |
| Hugging Face smolagents | in-process steps | n/a | manual callbacks | none | none | none | none | open source |
| Letta | core blocks, recall, archival, shared blocks, MemFS | builder's choice | sleep-time agent, no human checkpoint | none; git-backed MemFS | agent self-edits | none | agent, project, identity | platform |
| Mem0 | extracted memories with history | builder's choice | add, update, delete; supersede and merge; decay | timestamp and event-date matching | none | none | user, agent, app (Platform only) | platform; graph cut from open source |
| Zep and Graphiti | threads, user graph, shared graphs | builder's choice | invalidate, never delete | bi-temporal | none | none | user id, projects, groups | shipped; Community Edition ended |
| Supermemory | documents, versioned memories, profile | builder's choice | dreaming; forget-after; forget by match | event dates, not bi-temporal | none | none | namespace and scoped keys | platform, v5 |
| xAI Grok | not documented | not documented | not documented | none | "learn how you like things done" (marketing) | Grok Bot returns for approval; Automations | n/a | beta |

Notable changes in twelve months: Mem0 removed graph memory from open source;
Zep ended its Community Edition; Llama Stack became OGX with the Agents API
"not recommended"; Google renamed Memory Bank under the Agent Platform and
began metering compute on 1 September 2026; Letta's sleep-time docs now serve
a "dreaming" page; Supermemory moved to a namespace-scoped v5 API.

### F. Academic grounding, one line each

CoALA: the four-way vocabulary survives. Generative Agents: recency,
importance and relevance retrieval and the reflection loop survive; agents
embellished beyond their memory. MemGPT: the model edits memory only through
tool calls. A-MEM: linking survives, in-place evolution destroys provenance,
gains unreplicated. Zep: bi-temporal fields and "supersede, never overwrite";
vendor-run numbers. Hindsight: facts versus beliefs with confidence. Mem0: a
logged add, update, delete or no-op step on every write; its own table shows
full context beating it. Reflexion and Voyager: work only with an external
verifier. Sleep-time compute: cheap offline consolidation that needs review.
ACE: itemised edits, never full rewrites. DSPy and GEPA: evaluation-driven
prompt versions, never runtime self-change. LoCoMo: do not buy on its
numbers. LongMemEval: use it. GateMem, Bemula, MemoryAgentBench: isolation
and forgetting are unsolved in libraries. Proactive papers: a cheap gate for
when, a model only for what.

## 4. Risks for a school, with the vendors' own mitigations

1. **Poisoned memory steers a later action on a child** (AgentPoison, MINJA,
   OWASP ASI06). Anthropic's read-only stores and injection warning; Zep's
   "memory is not an authorization"; write-side provenance beats read-side
   detectors. Rahat: only Rahat's tools write memory, under the person's
   identity.
2. **One person's words reach another family** (MEXTRA; GateMem 25%
   leakage). Per-person stores (Anthropic cookbook), scope maps (Google),
   namespaces (Supermemory); enforce at the row, never trust the model to
   refuse. Rahat: the database answers, as for every record.
3. **Deleted does not mean gone** (Bemula 1.5%; ChatGPT keeps a memory after
   its chat is deleted). Anthropic redact and store delete; Zep delete-user;
   verified-forgetting tests. Rahat: a membership test after deletion belongs
   in the memory plan's hypothesis test.
4. **Superseded facts still win at retrieval** (Revoked but Still
   Authoritative). A guard between agent and store; bi-temporal fields.
   Rahat: closed rows are closed.
5. **Memory becomes authority** (authorization laundering, September 2026).
   Permissions only in the record. Rahat's access rule already does this.
6. **Quality falls after repeated consolidation** (May 2026; ACE). Dreams'
   review-then-swap and version history; itemised edits. Rahat: no in-place
   consolidation (decision 3).
7. **The agent nags or interrupts** (50% false alarms; trust loss after one
   mistimed interruption). Caps and approval pauses, a fixed daily slot with
   expiry, "only come back when something needs your approval", delivery at
   workflow boundaries. Rahat: decisions 5, 6 and 7.
8. **Cost.** Dreams and always-on agents are billed per token and per running
   hour; Pulse was retired partly for compute. Session budgets, sessions
   started only when there is work, cheap rule gates before any model call.
   Rahat: decisions 7 and 9.
9. **Provider churn and retention terms** (Pulse, Cursor memories, Zep CE,
   Mem0's open-source graph, Llama Stack; Managed Agents not ZDR-eligible;
   versions 30 days). Rahat's rows as the record, provider copies rebuildable.

## 5. What is measured from day one

The proposals inbox counts accepted, edited and dismissed proposals per kind
and per person; the agent log records why each session started and what it
cost; a frozen bank of real tasks (20 to 50, drawn from real failures, as
Anthropic's evals guidance says) is re-run after every skill or prompt change
for task success and repeated mistakes; the misleading-note count is the
number of agent-noted entries a person deletes. Customer figures from vendors
(Harvey "~6x", Rakuten "97%", ChatGPT "82.8%") are marketing until a method
is published, and Rahat publishes none of its own without one.

## 6. Where the plan touches capability 1 (flagged, not reopened)

- The memory plan's row design (closed, never overwritten; two dates plus
  until-when; version links) matches Zep's bi-temporal model and the EMNLP
  2026 five primitives. Nothing found contradicts approach B.
- A new entry kind, "noted by my agent", and a new source value for the agent
  join the diary; the memory plan already reserved "what the agent heard" as
  a later kind of entry.
- "Deleted is gone": vendors fail at this, so a membership test after
  deletion belongs in the hypothesis test.
- "Memory never decides access": confirmed by the authorization-laundering
  paper and Zep's security page.
- The one-tap rule: Managed Agents' permission policies do not govern custom
  tools, so the gate is Rahat's, and `auto` is not a human checkpoint.
- The 30-minute rewind: Rahat's agent log carries it; no provider version
  history is relied on.
- Credits: with Rahat's own loop the cost is tokens only, at each vendor's
  list price, under a per-run budget; a run lives inside a Vercel Function's
  limit (300 seconds by default), and longer work is saved in pieces.

## 7. The Supermemory discrepancy, resolved

The research first found, through Context7, a direct memory write (`POST
/v4/memories`) and flagged it against the memory plan's "in v5 there is no
direct memory write". The owner then supplied Supermemory's v5 migration
guide (<https://supermemory.ai/docs/migration/api-v5.md>, verified live on
16 October 2026): v5 is the namespace-scoped API (`/ns/{namespace}/...`;
TypeScript and Python SDKs 5.0.0 and later), "Memories come from documents;
there is no direct memory write", and `memories.add` and `updateMemory`
"have no v5 replacement". The v4 endpoint is legacy that Context7's index
still carries beside the v5 pages. The memory plan stands. Lesson for the
Context7 rule: check which API version an indexed page describes. Still
unknown: what happens to memories derived from a document after that
document is deleted; the guide's delete section does not say.

## 8. What could not be verified

The fate of Supermemory memories after their document is deleted; the talk
speaker's surname; xAI's quotas for Tasks and Automations and the companions'
retirement (no xAI page); OpenAI help pages behind HTTP 403 (read in a browser
or from indexed text); Google Memory Bank pricing figures; Meta's help
article body and the 2026 status of follow-up messaging; OWASP ASI06's
official mitigation text; a Claude Code "/dream" mentioned in one support
article only; Letta's git-backed block history as a product feature; Manus
"knowledge"; every 2026 preprint lacks independent replication.

## 9. Sources

Anthropic: Managed Agents overview, memory, dreams, permission policies,
events and streaming, scheduled deployments, budgets, webhooks, skills,
reference and release notes under <https://platform.claude.com/docs/en/>;
pricing at <https://platform.claude.com/docs/en/about-claude/pricing>; data
retention at
<https://platform.claude.com/docs/en/manage-claude/api-and-data-retention>;
the cookbook
<https://platform.claude.com/cookbook/managed-agents-cma-remember-user-preferences>;
the memory tool
<https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool>;
Claude Code memory, skills, hooks and routines under
<https://code.claude.com/docs/en/>; the Claude app's memory at
<https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context>
and <https://claude.com/blog/memory>; blogs
<https://claude.com/blog/claude-managed-agents-memory> and
<https://claude.com/blog/new-in-claude-managed-agents>; engineering posts
<https://www.anthropic.com/engineering/building-effective-agents>,
<https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents>,
<https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents>,
<https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents>;
the talk <https://www.youtube.com/watch?v=RtywqDFBYnQ>.

Other vendors: OpenAI memory
<https://help.openai.com/en/articles/8590148-memory-in-chatgpt>, release
notes <https://help.openai.com/en/articles/6825453-chatgpt-release-notes>,
scheduled tasks
<https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt>,
dots <https://openai.com/index/introducing-dots/>, sandbox-agent memory
<https://openai.github.io/openai-agents-js/guides/sandbox-agents/memory>;
Google Memory Bank
<https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/memory-bank>,
scheduled actions <https://support.google.com/gemini/answer/16316416>, Daily
Brief <https://support.google.com/gemini/answer/17077455>; Meta
<https://about.fb.com/news/2025/04/introducing-meta-ai-app-new-way-access-ai-assistant/>;
NVIDIA
<https://docs.nvidia.com/nemo/agent-toolkit/latest/build-workflows/memory.html>;
Hugging Face <https://huggingface.co/docs/smolagents/tutorials/memory>; Letta
<https://docs.letta.com/guides/agents/memory>; Mem0
<https://docs.mem0.ai/platform/platform-vs-oss>; Zep
<https://help.getzep.com/facts> and <https://help.getzep.com/memory-security>;
Supermemory <https://supermemory.ai/docs/migration/api-v5.md>; xAI
<https://x.ai/news/introducing-grok-bot>; Devin
<https://docs.devin.ai/product-guides/skills>; DSPy
<https://dspy.ai/current/api/optimizers/GEPA/overview/>.

Papers: CoALA <https://arxiv.org/abs/2309.02427>; Generative Agents
<https://arxiv.org/abs/2304.03442>; MemGPT <https://arxiv.org/abs/2310.08560>;
A-MEM <https://arxiv.org/abs/2502.12110>; Zep <https://arxiv.org/abs/2501.13956>;
Hindsight <https://arxiv.org/abs/2512.12818>; Mem0
<https://arxiv.org/abs/2504.19413>; Reflexion <https://arxiv.org/abs/2303.11366>;
Voyager <https://arxiv.org/abs/2305.16291>; sleep-time compute
<https://arxiv.org/abs/2504.13171>; Dynamic Cheatsheet
<https://arxiv.org/abs/2504.07952>; ACE <https://arxiv.org/abs/2510.04618>;
GEPA <https://arxiv.org/abs/2507.19457>; self-evolving agents survey
<https://arxiv.org/abs/2507.21046>; Misevolve <https://arxiv.org/abs/2509.26354>;
LoCoMo <https://arxiv.org/abs/2402.17753>; LongMemEval
<https://arxiv.org/abs/2410.10813>; GateMem <https://arxiv.org/abs/2606.18829>;
MemoryAgentBench <https://arxiv.org/abs/2507.05257>; Bemula
<https://arxiv.org/abs/2610.18052>; Revoked but Still Authoritative
<https://arxiv.org/abs/2609.08258>; AgentPoison <https://arxiv.org/abs/2407.12784>;
MINJA <https://arxiv.org/abs/2503.03704>; MEXTRA <https://arxiv.org/abs/2502.13172>;
authorization laundering <https://arxiv.org/abs/2609.01836>; memory security
survey <https://arxiv.org/abs/2604.16548>; Useful Memories Become Faulty
<https://arxiv.org/abs/2605.12978>; Compliance Trap
<https://arxiv.org/abs/2607.10608>; TRACE <https://arxiv.org/abs/2606.13174>;
Proactive Agent <https://arxiv.org/abs/2410.12361>; PRISM
<https://arxiv.org/abs/2602.01532>; non-LLM trigger
<https://arxiv.org/abs/2605.30152>; Foundations of Proactive Agents
<https://arxiv.org/abs/2609.37267>; five-day field study
<https://arxiv.org/abs/2601.10253>; Vigil <https://arxiv.org/abs/2604.09579>;
replannable timelines <https://arxiv.org/abs/2610.05159>; OWASP agentic top
ten <https://genai.owasp.org/2025/12/09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai/>.
