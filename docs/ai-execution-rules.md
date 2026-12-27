---
purpose: When Rahat uses a direct model call or a managed agent, and how tools, memory and communication fit together
read_when: Designing or changing an AI feature
kind: living
verified: 2026-12-27 at fd3d3d75
---
# Choosing how Rahat uses AI

This guide records the execution rules discussed with the owner on
25 September 2026, and the backbone decisions the owner took on 16 October
2026 after the research recorded in the
[agents plan](agents-memory-learning-proactive-plan.md). Read it before
designing or changing an AI feature.
`CLAUDE.md` governs repository work, approvals and deployment;
[school-architecture.md](school-architecture.md) governs the school model.
This document does not replace either.

## Decisions and implementation status

- **Use direct model calls for bounded AI operations and the agent loop for
  work that needs autonomous coordination and continuity.** Both approaches
  belong in Rahat and can be used together.
- **Supermemory is selected for persistent agent memory.** Official school
  records remain in Rahat's database.
- **Rahat runs the agent's loop itself, behind its own socket** (the owner,
  16 October 2026, after the backbone research in the
  [agents plan](agents-memory-learning-proactive-plan.md)). The loop is thin:
  Vercel's AI SDK, its version pinned and upgraded only overnight, with one
  adapter per model vendor; conversations are kept in Rahat's own format.
  Rahat defines the capabilities and school behaviour; building an
  orchestration platform is still not the goal.
- **The working agent design is one personal agent experience per user,
  shared skills and selective specialists.** The personal agent is built as
  the Rahat bar, and shared skills as the school's skills, which a member of
  staff keeps and the admin approves ([the Rahat bar](rahat-bar.md), section
  7); no specialist exists yet.
- **The language models are rented directly from Anthropic, and only
  Anthropic's are used** (the owner, 10 November 2026: "I only want us to use
  Anthropic models even for Rahat"; "for now, let's not set any backup").
  TypeSafe's JEV, which answers yes-or-no questions about a notice's or a
  note's words, stays. Speech to text is not a language model: Sarvam's
  Saaras only writes down what a teacher says, and Claude does all the
  thinking (the owner, 14 November 2026, answer 1a and "Sarvam only";
  [Rahat's voice](voice.md)).
  This replaces the decision of 16 October 2026 to rent from Anthropic and
  OpenAI with automatic switching to a backup; OpenAI's backup was built
  (5 November) and removed (10 November) before it ever answered on
  production. When Claude does not answer, the bar says so calmly and the
  person asks again ([the Rahat bar](rahat-bar.md), section 3); the owner
  will come back to whether a backup is needed. Claude Managed Agents is
  kept only for a later background job that needs a hosted sandbox. The
  reason recorded with the decision: schools must never see the agent fail
  during school hours, and a hosted harness in beta, with no service-level
  agreement, no zero data retention and session state that no backup can
  continue, cannot promise that. The specialist roster is still open.
- **The agent for every user is built** (the Rahat bar, 4 and 5 November
  2026), on Rahat's own loop behind its socket (`lib/agent/`), on Claude
  alone. What it does, its tools and
  cards, scheduled tasks, away mode and skills are described in
  [the Rahat bar](rahat-bar.md); its memory, learning and proactive
  behaviour were decided in the agents plan. A tool for a change to a record
  only proposes a card, and Rahat's server carries out the version the person
  approved, under their own sign-in, with a 30-minute Undo where the change
  can come back; nothing that reaches another person, such as a sent notice
  or a message to a parent, has an Undo (Harsh, 5 December 2026, audit
  F-297). Of the changes a person asks Rahat for, only four, none of which
  changes a record, are carried out as soon as Rahat proposes them, the card showing it done, with
  the same Undo: a one-off reminder, a new document in the person's own
  Workspace, a change to the document open on screen, and the admin's change
  to a layout's draft. Harsh keeps it to this short named list (5 December
  2026, audit F-296). After the
  race of 7 November 2026 the owner sent every question to Sonnet 5.5 at
  medium ([the Rahat bar](rahat-bar.md), section 9 and decision 14), with
  no backup since 10 November 2026.
- **People reaching each other through Rahat is built** (capability 3,
  agreed on 19 October 2026, built from 9 to 11 November 2026). The request
  record, the address book read from the school's assignments, groups derived
  from the structure, standing answers and the gate are in the
  [requests document](communication.md); the five-step route below was its
  starting point.
- **An interface that learns each person's habits is built** (capability 4,
  agreed on 20 October 2026, built on 1 November 2026). What Rahat records,
  the places on a screen that learn, the counting rules that decide them and
  how they are checked are in the [habits document](habits.md). It makes no
  model call at all: the rules are arithmetic. One bounded JEV judgement on
  borderline patterns is to be measured against them, as section 7 of the
  product architecture requires, and has not run; if it is measurably better
  it is used from a later version, never in version 1.
- **Documents inside Rahat are built** (capability 5, agreed on 21 October
  2026; the core built 1 to 3 November 2026, the helper's four document tools
  on 9 November 2026, Rahat's own signing 11 to 13 November 2026).
  Each person's Workspace, the school's templates and issuing are described
  in [documents](documents.md), and the tools (find and read a file, make a
  new document, change the one open on screen, and the admin's change to a
  layout's draft) in [the Rahat bar](rahat-bar.md), section 4; Rahat's own
  signing and the rest of the gate are in the
  [documents plan](documents-plan.md). Documents read a school's own paper in
  three bounded calls (the letterhead, a report card, another document), each
  checked by the admin before use. The owner's decisions that
  bind AI there: a person's helper drafts and completes that person's own
  working file by itself, because writing into it changes no record;
  submitting, issuing, sharing and signing are always the person's taps.
  What the helper writes there carries no label, so it reads as the person's
  own; the "Rahat" tag stays on Rahat's own results alone (Harsh, 5 December
  2026, audit F-306). A
  sheet's Excel file, charts included, and a deck's PowerPoint file are
  written by Rahat itself with no model call (the owner, 9 and 11 November
  2026, in place of Claude's file skills; `docs/documents-plan.md`,
  sections 8 and 9).
- **The rule that AI follows the flow it serves is withdrawn** (the owner,
  21 October 2026, after it was read as a build order for the third time;
  it had been the bullet "AI goes where the flow earns it" in `AGENTS.md`,
  the rules file that `CLAUDE.md` has since replaced).
  The standing intent: nothing is bolted on; each flow is designed so a
  person can do it by hand; and AI is put where it improves the whole flow,
  decided capability by capability. Version 1 is the manual flows plus the
  five capabilities (memory; an agent for every user; people reaching each
  other through Rahat; an interface that learns habits; documents inside
  Rahat), built in the order the combined session sets once all five are
  planned, and each file kind is built together with its export. Ideas
  outside the five are collected on
  [issue #268](https://github.com/harshsahrawat-commits/rahat-app/issues/268)
  for review together. This guide applies when they are designed.
- **The NextGen School dataset is separate work.** This guide neither
  specifies that dataset nor authorizes a database operation.

The product today makes these model calls; the first ones are described in
[what Rahat is, section 13](rahat-product-architecture.md#13-what-exists-today-and-what-this-document-does-not-decide).
Bounded Claude calls, each checked against a schema and reviewed by the admin
before anything is used: the permissions Rahat proposes for a school's new
kind of staff account ([action](../app/actions/setup-kinds.ts)), the days
Rahat reads from a school's uploaded year planner, which code also checks
([reader](../lib/calendar/planner-reader.ts)), and the school's own report
card or another of its documents rebuilt as a draft layout
([reader](../lib/documents/example-reader.ts)) and its letterhead read
([reader](../lib/documents/letterhead-reader.ts)). One more, checked by the
person at the school library before Give: a book's title and author read from
a photo of it ([reader](../lib/library/photo-reader.ts)). One more is built and
switched off: which child a teacher meant by a name she spoke that no child on
her page matches, offered to her for one tap
([reader](../lib/speech/meant.ts), [voice](voice.md#6-a-name-rahat-could-not-place)).
Others are described where they are used: a school's papers and answers read,
and feedback grouped, for the Rahat team ([adapting](adapting-plan.md)); the
board's circulars ([circulars](board-circulars.md)); a leaver's files sorted to
the parts of the work ([leaving](leaving-plan.md)); a kept answer checked before
it is given again, and a note before a family is told of it
([requests](communication.md)); and a note repeated in short lines on a child's
memory page ([memory](memory.md)).
Two JEV judgements: how
urgent a notice is, from four yes-or-no questions about its words asked once
as it is sent, which code turns into its level ([level](../lib/notices/level.ts));
and whether a note a member of staff saved holds a dated promise of the
writer's ([reader](../lib/memory/promise-reader.ts)). And the agent loop: the Rahat
bar, for staff and parents (above), which Rahat's clock also runs for a
scheduled task while its owner is away. The parent-remark draft and roster
parsing left with the old class pages in step 5a, and the form reader with
the paperwork pipeline (#210). The drafter's code was retired on 30 October
2026: no AI writes a remark, which stays in the teacher's own words (the
owner). Decided by Harsh on 5 December 2026 (audit F-074): Rahat may only tidy
a remark's grammar and language, keeping its meaning. Not built yet. Persistent memory is built as rows in Rahat with a copy in
Supermemory ([memory](memory.md)); communication between people is built
([requests](communication.md); audit F-288). The feature inventory and existing
dependencies are in
[issue #157](https://github.com/harshsahrawat-commits/rahat-app/issues/157).
Do not confuse a dependency, provider capability or design note with a shipped
Rahat feature. Check current code before starting a change.

## Choose the execution method

**Use ordinary code for exact operations that do not need a model.** Calculate
totals, validate marks, read an explicit status and enforce permissions in
application code. These operations can be tools available to an agent; making
them agent-accessible does not require adding a model call.

**Use a direct model call when the input, output and completion condition are
bounded.** The caller supplies the relevant input and asks for a specific
result. Use the ordinary Anthropic API client. Validate the result
and return it, or surface a failure.

A direct operation may have a small, explicit sequence of calls or a bounded
validation retry. That alone does not make it a managed-agent workflow.
Examples include parsing pasted roster text, extracting fields from one
document, or proposing the permissions for a new kind of staff account.

**Use the agent loop when the agent must pursue a goal and manage the work
needed to reach it.** Use it when the work needs model-directed tool selection
across steps, coordination or delegation, persistent progress, or waiting and
resuming after another person or system responds. Since 16 October 2026 that
loop is Rahat's own: the agent log is its session record, waiting work is a
saved task woken by a tap, a reply or Rahat's clock, and long work runs in
small saved pieces (Vercel Workflow arrives with the first genuinely long job).

The rule discussed in the session still separates the two kinds of work: reach
for the agent loop when the work would run too long, do too much, or need to
survive a hiccup; reach for a direct call when the work is bounded.

**Duration alone does not make an operation an agent.** A slow document read,
a large batch of independent model calls or a fixed import pipeline may need
ordinary background processing. Choose the agent loop for the agentic work
and its execution needs, not just because a request is slow or contains AI.

**Rahat's own loop is the rule; a managed provider is the exception.** A hosted
harness, such as Claude Managed Agents, runs a job only when that job needs a
hosted sandbox Rahat cannot supply, and never the personal agent people use
during school hours. Record the concrete need before adding one, and verify the
provider's current support when it is added.

**Compose the two paths instead of rewriting one inside the other.** A
personal agent may call the staff-kind proposal the admin's screen uses as a
tool. A person's button and an agent's tool should reach the same reusable
operation and validation. Keep the bounded helper independently usable.

| Feature or operation | Default choice | Reason |
| --- | --- | --- |
| Parse pasted student names into a roster for review | Direct model call | Structured transformation |
| Work out which child on the page a misheard name means | Rules first, then a direct model call that only picks from the page's own list | A judgement of sound and context with a closed set of answers, which the teacher confirms |
| Calculate totals or identify missing required records | Ordinary code/tool | Exact rules and database facts |
| Process many independent extracts | Direct calls with ordinary background processing if needed | Volume alone does not require an agent |
| Prepare report cards, obtain missing information and continue later | Rahat's agent loop (saved tasks) | A goal with dependencies and continuing work |
| Coordinate staff requests and collect responses | Rahat's agent loop (saved tasks) | Multiple participants and pending work |
| Answer a known status lookup | Ordinary read/tool | The record already contains the answer |
| Investigate an open-ended request and take relevant actions | Rahat's agent loop | The agent determines the steps |

The examples describe classification, not approval to implement every feature.

## Define capabilities without rebuilding the runtime

**Keep school logic and the loop in Rahat; rent only the model.** Rahat owns
user identity, current authority, instructions, tools, authoritative records,
request routing, the agent log and the staff/parent experience, and runs the
thin loop behind one socket. A model vendor supplies the model through its own
adapter; nothing durable lives with a vendor. Do not grow the loop into a
competing generic agent runtime: it starts or resumes a run, sends a message,
hands tool calls to Rahat and returns their results, streams text, ends, and
reports cost.

**Use precise names when discussing SDKs.** An ordinary API SDK calls a service;
an Agent SDK includes an agent runtime we may need to host; a managed agent
service operates the runtime. The ordinary SDK may also be the client used to
call the managed service. The package name alone does not decide the
architecture.

**Give agents documented tools for school operations.** A tool describes its
purpose, inputs, results and failures. The server establishes the acting user
and school, checks current access and validates changes. Every tool call runs
inside the person's own request, under their sign-in, through the same
operation a screen uses; the loop never holds authority of its own.

**Make work resumable without repeating its effects.** Use recorded request
identifiers and safe retries so a resumed run cannot create duplicate
requests or repeat a completed write. Persist business status and important
outputs in Rahat. Rahat's agent log, not a vendor's session, is the record of
a run; a vendor's retention is never the school's record-retention mechanism.

**Choose models by verified task quality.** Prefer the smallest supported model
that performs the task reliably. A full agent does not require the largest
model. Do not assume that every school task is easy. Routing and fallback
between the two rented models is the one piece of such infrastructure Rahat
keeps, because the school-hours requirement demands it (16 October 2026): one
socket, one adapter per vendor, automatic switching per request, hand switches
that need no release. Keep model IDs in the repository's canonical location
and verify them against provider docs.

## Personal agents, skills and specialists

**Give each person continuity without duplicating the entire agent system.**
A personal agent means a stable user relationship, scoped memory and ownership
of their work. Reuse agent definitions across people with separate user and
task contexts. One person may have several sessions; they do not need a
permanently running process or a separately trained model.

**Start reusable expertise as a skill when one agent can perform the work.**
A skill is an instruction set for a repeatable procedure using available tools.
For example, the report-card skill can describe requirements, completeness
checks and the review procedure. Do not create another agent merely to give a
procedure a name.

**Add a specialist when separate execution has a clear benefit.** Reasons
include independent parallel work, a distinct context or a specialised tool
set. Use provider-managed delegation where it fits. Reuse the specialist's
definition, with only the memory and records authorised for each task; do not
share one user's conversation with everyone who uses that specialist.

## Inter-agent communication

**A message is the mechanism; the exchange is the inter-agent conversation.**
An agent's request becomes input to another agent, often text plus structured
metadata. Calling that input a prompt does not make the interaction a simple
one-shot feature. Classify the complete workflow, not its individual network
requests.

**Distinguish delegation within a task from communication between users.**
Claude Managed Agents documents coordinator/specialist communication inside
one session, with separate conversational threads but a shared sandbox and
credentials. That supports task delegation; it does not establish separate
school-user identities. See [Anthropic's multiagent documentation][multiagent].

**Route requests between personal agents through Rahat's authorised tools.**
For Ritu asking the Mathematics teacher's agent, the proposed integration is:

1. Ritu's agent calls a Rahat communication tool with the question and relevant
   record references. Rahat establishes Ritu as sender and resolves the
   responsible recipient from school assignments.
2. Rahat records a request ID, sender, recipient, school, purpose, related task,
   references, status and any deadline. These are requirements for the message
   contract, not a finalized database schema or API.
3. Rahat delivers the request to the Mathematics teacher's agent as a saved
   task, woken by Rahat's clock, a tap or a reply (16 October 2026). The
   message says who sent it, "From Ritu Sharma", and is not presented as the
   teacher's own instruction; the word agent stays off the screens (the
   [requests document](communication.md), agreed 19 October 2026).
4. The recipient checks authorised current records and relevant memory, then
   answers or asks its user for information it lacks.
5. Rahat correlates the reply to the same request and delivers the permitted
   response to Ritu's agent's saved task. Later replies or record changes can
   resume the pending task.

The [requests document](communication.md) (agreed 19 October 2026) turns this
route into Rahat's design, as built: one request record with each recipient's
state kept apart from the asker's, the recipient found from the school's
assignments at the moment of sending, delivery as a saved task, the reply
correlated by the request's own id, and a tap at each end for anything a
person says; what Rahat sends by itself, a found answer or a reused one,
carries only what the asker may read.

Claude Managed Agents documents sending message events to start or resume
sessions; in Rahat's own loop a saved task plays that part. The cross-user
routing above is Rahat's proposed integration, not a documented automatic
network of school agents. The API event name
`user.message` does not prove that a human authored it or grant the sender
additional authority. See [session events][events].

**Report facts and uncertainty accurately.** If marks are final and available
to the requester, return their references and current status. If some are ready,
state exactly which remain pending. Relay a completion estimate only when its
source supplied one. If progress is unknown, ask the teacher rather than invent
a reason. Entered marks are not automatically final or released marks.

**Let waiting work go idle and resume on an event.** Connect replies, approved
record changes and scheduled checks to the relevant managed session. Do not
keep agents repeatedly asking each other the same question while waiting for a
human. A simple status already available to the caller can be read directly;
do not manufacture an agent conversation merely to read it.

## Memory and improvement

The decisions taken on 16 October 2026 on the agents' memory, learning and
proactive behaviour (no agent-private memory, text-only learning with human
approval, rule-driven proactivity on Rahat's own clock) are in the
[agents plan](agents-memory-learning-proactive-plan.md); the paragraphs below
state the standing rules they follow.

**Keep long-term memory, execution state and school records distinct.**
Supermemory stores suitable personal context and lessons. The loop's working
state lives only for the length of a run; the agent log in Rahat keeps the
trail. Rahat stores exact records, business request status and durable
outputs. Retrieve current marks and authority from their
authoritative records; remembered statements do not replace them.

**Scope shared expertise separately from personal and school memories.**
A specialist retrieves the relevant permitted context for the acting user.
A personal preference belongs to that person; a school procedure belongs to
that school. Reusable Rahat-wide lessons must not carry a school's private
records or silently turn one person's preference into a shared rule.
Preserve source, date and supersession context when learned information changes.

**Measure improvement through outcomes and corrections.** Record useful
feedback, retain an evidence-backed lesson, retrieve it on a later task and
check whether it reduces repeated mistakes. Memory consolidation does not
retrain model weights or prove better performance. Check proposed changes to
shared skills before promoting them, retain versions and support rollback.
Changes to application code and tools still follow normal GitHub Flow.

**Verify provider learning features against the selected memory system.**
Supermemory documents extraction, updates and consolidation. Anthropic's
Dreaming uses its own memory stores and is access-gated research preview as of
the source review below. Do not assume it automatically improves Supermemory.
A managed reflection task writing through our Supermemory tools is a possible
integration, not a shipped or finalized implementation.

## Record the choice before implementation

For each feature, put a short decision in its issue or design brief:

- **User outcome:** What school work should be completed?
- **Execution choice:** Ordinary code, direct model call, Rahat's agent loop,
  or a combination; explain the boundary in one sentence. A managed provider
  needs the concrete need recorded first (above).
- **Tools and authority:** Which operations and records are needed, and on
  whose behalf?
- **Continuity:** Can it finish in one bounded operation? If it waits, what
  records its status and what resumes it?
- **Memory:** What should persist beyond the task, in which scope?
- **Completion evidence:** How do we know it worked, including errors, partial
  results and duplicate delivery where applicable?
- **Infrastructure added:** What concrete requirement needs each addition?

**Prefer visible school capability over speculative infrastructure.** Do not
create a general agent framework, model router, new memory engine or broad
specialist roster before a feature demonstrates why it is necessary. The
Rahat bar's router (`lib/agent/router.ts`) is not a general one: one JEV
request on each question and a fixed table of two Claude models, which the
owner chose so a one-fact question costs a fraction of a job (the agent
plan, decision 14, 4 November 2026). The race of 7 November 2026 found it
saved less than the third it had to, and the owner switched it off: every
question now goes to Sonnet 5.5 at medium ([the Rahat bar](rahat-bar.md),
decision 14). Document
an actual limitation when reopening a choice. Avoid another TaskOS detour.

## Source review

Provider documentation was checked on 25 September 2026. These links support
the capability descriptions, not a claim that the integrations have been
tested in Rahat. Verify current availability, model support, limits and event
semantics before implementation; do not treat this dated review as an API
reference.

- [Claude Managed Agents overview][managed]: managed execution, sessions and
  beta status.
- [Claude multiagent orchestration][multiagent]: coordinator/specialist scope.
- [Claude session events][events]: incoming messages, replies and resumption.
- [Claude custom tools][tools]: our operations behind managed execution.
- [Supermemory graph memory][supermemory]: relationships and consolidation.
- [Claude Dreams][dreams]: memory-store inputs, outputs and preview access.

[managed]: https://platform.claude.com/docs/en/managed-agents/overview
[multiagent]: https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration
[events]: https://platform.claude.com/docs/en/managed-agents/events-and-streaming
[tools]: https://platform.claude.com/docs/en/managed-agents/tools
[supermemory]: https://supermemory.ai/docs/concepts/graph-memory
[dreams]: https://platform.claude.com/docs/en/managed-agents/dreams
