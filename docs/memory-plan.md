---
purpose: The agreed plan for capability 1, persistent temporal memory for every user, before it is built
read_when: Planning the other four capabilities, combining the five plans, or building capability 1
kind: plan
delete_when: Capability 1 is built and its living document describes memory as it is
verified: 2026-11-01 at 891910b
---
# Capability 1: persistent temporal memory for every user

Agreed with the owner on 15 October 2026, one sub-point at a time, in a session
that planned this capability alone. The owner's process: each of the five
capabilities (memory; an agent for every user; agents talking to each other and
acting ahead of time; an interface that learns each person's habits; documents
worked on inside Rahat) gets its own planning session, then all five plans are
put together, their relations checked, gaps found, and only then is anything
built. This plan deliberately says nothing about how capability 1 relates to
the other four: that belongs to the combined session. The code facts below were
checked at `e257c50`; check them again before building.

**Built so far** (step 3 of the build plan, 30 October 2026): the first step's
database, migration `20261031120000`: the diary (`personal_memory`) and the
shared file on a child or an application (`record_notes`), one row per version,
with their row rules and guards; writing them (`remember`, `correct_memory`,
`close_memory`, `memory_done`, `forget_memory`, `note_for_record`,
`correct_record_note`, `close_record_note`, and `remove_record_note` for the
admin) and recording their copy (`memory_copy_made`); the reads
`my_memory_list`, `memory_about`, `application_notes`, `place_as_of` and
`child_timeline`; and `children_i_may_read()`, which answers for staff and
parents alike (#308). Then the operations (`lib/memory/operations.ts`): the
staff side's actions (`app/actions/memory.ts`), the parent routes
(`/api/parent/memory` and `/api/parent/memory/[entryId]`), the copy in
Supermemory behind one interface (`lib/memory/copy.mjs`) with a stand-in for
tests (`lib/memory/stand-in-copy.mjs`), sent after the person has seen the
save, and the re-index command (`npm run memory:reindex`,
`docs/operations.md`, "Memory's copy in Supermemory"). Then Rahat's clock,
migration `20261031200000` (`app/api/clock/route.ts`, `lib/memory/clock.ts`,
`docs/operations.md`, "Rahat's clock"): each hour it sends the copies still
waiting and, on the seventh day after a member of staff's last day, removes
their diary and its Supermemory space; `clock_last_run()` is there for the
admin's set-up gap, which is still to build. Then the gate's code (section 3,
`npm run memory:gate`), written and not yet run. Nothing on screen yet. Supermemory
reports no credit balance, so the clock notices a 402 but cannot warn before
it (#452); a parent's diary after their children leave is an open question
(#453).

**Changed on 25 October 2026**, when the five plans were put together in the
[build plan](build-plan.md), with the owner: a leaver's diary and its copy are
hidden the day after the last day and removed for good seven days later, the
admin able to restore them in between (decision 3); the copy lives in the
existing Supermemory account, with guard rails (decision 4); the per-person row
is built with group 1's home page and this plan uses it; the clock is built in
this plan's operations step, its first user. Nothing else here changes.

**Changed on 30 October 2026** (#407): the home page had become two sections,
"Waiting for you" and "For your information" (the build plan, decision 3), and
the owner placed this plan's home page pieces in them. "Coming up" (decision
6) is the person's own promises with a By date in "Waiting for you" and the
bell, until they press Done (built: `lib/waiting/promise-items.ts`), and is
"Promises" above the cards on My memory, where the item leads. "Since you last looked" below, and the
parent's "What changed", mean what "For your information" shows; a new note on
record is told there to the child's Class teacher and subject teachers, and
never to its writer (built: `lib/memory/new-notes.ts`, read through the
reader's own row rules, so it needs no database function).

**Changed on 1 November 2026**: Rahat picks up promises (the owner's answer
Q1 of 30 October, and answers 1 (a), 2 (a) and 3 (a) of 1 November). Just
after a member of staff saves a note without a By date, in their diary or on
record, Rahat reads it once (`lib/memory/promise-reader.ts`: code finds the
days the note names and works out each one, day first as in India; JEV
answers two yes-or-no questions per sentence, "does it say the writer will do
something themselves?" and "is it a to-do?", and one per day, "is it still to
happen?"; code decides, and counts a to-do in the writer's own note as
theirs). A promise goes on the writer's own Promises
and "Waiting for you" in the note's own words, due from today to a year ahead,
marked "Rahat picked this up from your note", with "Not a promise", which
takes it off for good. When JEV is unsure, nothing is added. Once per note,
corrections included (migration `20261101210000`: `rahat_promise`,
`not_a_promise` and the table of reads, which holds no words). Only while
Rahat has its TypeSafe key; it is measured on eighty-two made-up notes before
it is switched on (`npm run test:jev:promises`). The first run, on forty-two,
asked JEV for the parts of the date as TypeSafe's date cookbook does: it added
no promise that was not one, but left clear dates unsettled and read "9/11"
as 11 September, so the date moved into code, with twenty fresh notes the
reader was never tuned on. The second run caught every "I'll…" promise but
missed most to-dos written as instructions ("Send 4-A's marks to the office
by Friday"), so the to-do question was added, with twenty more fresh notes
(the owner's answers of 1 November, 18:04 and 18:18 UTC). The writer's post
beside the note made no net difference in two runs, so the note goes alone.

## 1. What capability 1 is, for a school in daily use

Think of what a good teacher or office person carries in their head and their
WhatsApp. The Class teacher of 8-B knows that Aarav's mother said he will be
late until October, that Priya must sit in front because of her eyes, and that
she promised to send the PTM slips by Friday. None of that is a school record.
By November half of it is forgotten, and when a new Class teacher takes over,
all of it is lost. The office cannot say what it told a family last month. A
parent opens Rahat and cannot tell what changed for their child since last
week. Capability 1 gives every person a private, dated memory of their own work
inside Rahat, a shared file on each child for colleagues, and a view of what
changed in the records they may see.

Three kinds of remembered things, kept apart:

- **The register: official records.** What officially happened to a child or a
  member of staff, with its dates: admission, places in Sections, attendance,
  tests and marks, health, family contacts, responsibilities. Changed only
  through the proper screen; read by whoever the access rule reaches; a parent
  reads their child's part. It exists. Capability 1 adds a timeline per child
  and "as of a date" (the child's Section and Class teacher on 3 September).
- **The shared file on a child: school memory.** One file per child, a
  collective diary. Any member of staff who reaches the child by the details
  rule writes in it and reads it: the Class teacher, the child's subject
  teachers, the office, the principal, the counsellor, and the admin. Parents
  do not see it (decision 1). The same shape sits on an admission application
  for the office. An entry is corrected by a new version and closed when it
  stops being true; the writer can close but not delete it, because colleagues
  relied on it; only the admin removes one.
- **The private diary: one person's memory.** One per person per school, for
  every member of staff and every parent. Only the owner reads it, not the
  admin and not the next Class teacher. Three kinds of entry: a note (about a
  child, a Section, a family, an application, a colleague, or nothing in
  particular), a preference (how I like to work) and a commitment (what I
  agreed to do and by when, shown under "Coming up"). An entry can be
  corrected, closed, or deleted outright. Later kinds of entry (what the agent
  heard; what Rahat observed) will use the same shape.
- **The person's view of change.** Not a store but a view: "Since you last
  looked" and "Coming up" on the home page, "What changed" on each child's
  page, built from the register and the files, with one "last looked" marker
  per person.

Rules every space obeys: memory never changes the register (a note may say the
phone number changed; the record changes only on its screen); memory never
decides who sees what; nothing crosses schools (a person at two schools has two
diaries); nothing Supermemory infers is shown as fact; every entry says who
wrote it, when, and from where; deleted is gone from Rahat.

"Temporal" in practice: every entry carries two dates, when it was noted and
when it is about, plus until when; a correction keeps the old version, closed on
the day it stopped being true, so the person can see what they knew on any
day; and the register's existing dates become a timeline a person can read.

## 2. Foundations, and where memory lives

**Approach B, finalised on 15 October 2026 after an unbiased read of
Supermemory's current documentation and a research check.** Rahat's database
is the record of what people wrote; Supermemory holds a full copy and does what
it was chosen for: deriving memories, linking them (updates, extends, derives),
building a profile, and search by meaning for the search box, "Related" and
later the agent.

- **Two new tables in Rahat**, one row per version, under the same row rules as
  marks and health: `personal_memory` (the diary) and `record_notes` (the shared
  file), built in migration `20261031120000`. The per-person state row is
  built as `person_state` (migration `20261027120000`, #401). A release
  history for tests was needed because unpublishing a test wiped its publish
  and share dates
  (`supabase/migrations/20261003180000_access_rule_in_force.sql:767-783`). It
  is built: `assessment_releases`, every Publish, Unpublish,
  Share and Un-share with who and when, written by the database and never
  changed (migration `20261030120000`, step 1's marks flow).
- **Each row carries** when it was noted (set by Rahat), when it is about (the
  person picks, today by default), until when (empty while it holds), where it
  came from (the page or action; later the agent), its version links, and the
  Supermemory document and memory ids it produced (the id ledger). A correction
  is a new row pointing at the old one, which is closed. Deletion removes the
  whole chain, deletes the documents in Supermemory and forgets their derived
  memories.
- **The copy in Supermemory**: in the existing account, beside the coding
  agents' space and apart from it, with a product key of its own (decision 4,
  25 October 2026). One namespace per
  school–person for diaries (`school-<id>-staff-<id>`, `school-<id>-parent-<id>`)
  and one per school for shared files (`school-<id>-shared`, the child in
  metadata), because Supermemory v5 reads one namespace per call and a
  namespace per child would mean one call per child. Every entry is sent as a
  document, in time order within its namespace, after the person has seen the
  save. A failed send marks the row "not indexed" and is retried on the next
  write or by a re-index command. Nothing Supermemory infers is shown in
  capability 1. Retention of what Supermemory derives is a setting of its own.
- **Seven refinements from the research check**: the id ledger on each row;
  the copy is rebuildable from the rows, never the reverse; derived data has its
  own retention; every derived memory traces back to rows; the copy is treated
  as something that can be poisoned, so every result is re-checked against the
  rule and a memory never grants authority; rows are closed, never overwritten;
  entries are sent in time order.
- **Screens**: "My memory" under the person's name on the staff side
  (`/[school]/memory`) and the parent side (`/parent/memory`), from the staff
  side menu's rows under the name (`components/app/SideMenu.tsx`) and the
  parent side menu's (`app/parent/ParentSideMenu.tsx`), laid out as a card per
  child, each with its newest notes and a link to the rest, then a card for
  each Section and the other notes, and one for the person's preferences
  (layout B, `components/memory/cards.ts`: the owner chose it on 1 November
  2026 over one long list, which looked cluttered); on a
  child's page a note box with "Only I see this" or "For the record", then "Your
  notes", "For the record", "What changed" and an "as of" date; on the home page
  "Since you last looked" and "Coming up"; the same note box on an application;
  parents reach everything through their own routes under `/api/parent/*`; a
  search box and "Related" read Supermemory and are left out quietly when the
  key is absent or the service fails.
- **How permissions reach retrieval**: the database answers, as for every
  record. A diary row is readable only by its owner. A row about a child, and
  every shared entry, shows on the child's page only while the reader reaches
  the child through `children_in_scope`
  (`supabase/migrations/20261003230000_access_rule_tidy_up.sql:679-760`) or, for
  a parent, `is_guardian_of`, the leg the per-child check lacks today
  (`20261003180000_access_rule_in_force.sql:629-642`). The admin is in no diary
  rule and in the shared rule as reader and remover only. Staff who have left
  get nothing from the next day, as every helper already filters on `left_on`.
  A search result from Supermemory is a pointer; Rahat reads the rows through
  the rules before showing anything. Supermemory scores every entry a little
  alike (0.51 to 0.68 in a probe on 1 November 2026, its own threshold of 0.5
  keeping everything), so a search shows by meaning only the entries before
  the first clear drop in score, then the entries holding the words
  (`standingOut` in `lib/memory/related.ts`). The agent, when it comes, uses
  the same operations as the screens.

**What existed** (checked at `e257c50`; since then the home page's "For your
information" and `person_state` replaced "New in your classes", and the side
menu's rows under the name hold My details and the switch between sides,
`components/app/sign-out-copy.ts`, where pull request 5 added "My memory"): the register's dates (places,
responsibilities, abilities, admissions, attendance, tests); the ledger keeps old
rows but signed-in people cannot read it and no screen does (`lib/events.ts:39`
is the only use); no notes, remarks or preferences tables; no per-person state
since the tour went with step 5a (#195); "New in your classes" is the one view
of change (`lib/school/new-in-my-classes.ts:28`); the product map's draft
`changes/my-memory` (3 October) describes this page plus a plain-words change
box, which is capability 2.

**Supermemory, as documented on 15 October 2026** (read through Context7): in
v5 there is no direct memory write; memories come from documents, and "facts
supported only by the previous source can disappear after reprocessing";
documents carry a date and metadata that search, list and profile can filter;
documents are deleted permanently, memories are soft-forgotten and retrievable
with `include.forgotten`; one namespace per request; its own rules page says
"Supermemory is not your system of record" and "Keep transactional data in your
database". Our plugin experience: search of 4 to 9 seconds and errors on 7
October, and two days of refusals when credits ran out; the vendor's target is
under 300 ms at the median. Free tier $5 of credits a month, Pro $19, Max $100,
Scale $399.

**Supermemory, read again on 30 October 2026 from the SDK itself**
(`supermemory` 5.0.3, the version Rahat installs; its own types and
`MIGRATION.md`, since Context7's pages still showed the v3 and v4 calls): every
call names its namespace first (`client.add(namespace, { content, id, date,
metadata })`, `client.search(namespace, { query, filter })`,
`client.list(namespace, "documents")`, `client.documents.delete(namespace, {
ids })`); a caller's own document id replaces `customId`, and adding again
with the same id appends to that document, while `client.documents.update(namespace,
id, { content })` replaces its words; metadata values are text, numbers,
true or false, or lists of text; deleting a document "permanently" removes it
"and their derived knowledge"; a namespace or id is at most 100 letters,
digits, '-', '_' or '.'; and the SDK falls back to `SUPERMEMORY_API_KEY` when
given no key, so Rahat always passes its own.

**The research check** (the labs, the research literature, startups; key
quotes verified): nothing contradicts approach B. Anthropic's cookbook says
"keep a mapping from your user IDs to store IDs in your own database" and "sync
memories into your own database"; Mem0's guide says it "does not replace
clinical systems of record"; the 2026 benchmark GateMem found that
"retrieval-based and external-memory methods reduce cost yet still leak
unauthorized or deleted information"; the bi-temporal designs (Zep, Hindsight)
and the event-sourcing papers describe B. Provider churn in eighteen months
(Zep's self-hosted edition dropped, Mem0's open-source graph removed,
Supermemory's product cuts and v5 rename, Cursor's memories screen removed) is
the strongest argument against keeping memory only in a vendor.

## 3. The hypothesis test, before any screen is built

Run on NextGen data in the local database, after the loading dock session and
after the tables, operations and mirror exist:

| What we measure | Pass mark |
| --- | --- |
| Child page notes and "Since you last looked" at NextGen size, server time | Under 100 ms per read |
| Writing a note, with the copy sent afterwards | No visible delay; the send measured separately |
| Supermemory add, list and search from the local app and from Vercel's Mumbai region, median and worst of twenty | Reported |
| 2,000 notes, 200 corrections, 100 deletions, then rows compared with the copy | Zero differences after the re-index command; the count that needed it reported |
| Supermemory key removed, then credits exhausted, then a fake outage | Every page works; only search and Related go quiet |
| The tenant-isolation suite, plus a search for a child the teacher no longer reaches | No row from another person or school; the stale result dropped |
| Thirty questions with known answers over seeded notes, including a December fact linked to a January one | At least 27 answered from the top five results; the link present |
| Delete the namespace, re-index from rows, repeat the thirty questions | Same answers |
| Credits used | Reported |

The data is a Rahat test fixture: about 2,000 diary entries and 500 shared-file
entries for twenty NextGen staff and twenty parents, about real NextGen
children, spread across a session with corrections and closures. It is not part
of the NextGen package. The test needs a product Supermemory key, placed by the
owner in the local environment.

**How it runs** (built and first run 1 November 2026). The fixture is
`lib/memory/gate/fixture.ts`: 2,000 diary entries and 500 notes on record,
then 200 corrections, 100 closures and 100 deletions, the same every run
(seed `memory-gate-v1`); the thirty facts the questions ask about are each
written once and never changed. The run is `lib/memory/gate.live.test.ts`,
skipped unless asked for: on the Mac, with NextGen's stack running and
`SUPERMEMORY_PRODUCT_KEY` in `.env.local`, `npm run memory:gate`. It signs in
the test bank's people (`scripts/nextgen/people.json`) and enough more from
NextGen's register to make twenty staff and twenty parents
(`memory-gate.staff-NN@nextgen.test`, `memory-gate.parent-NN@nextgen.test`).
It writes as each of them through memory's operations, as the app does, and
times the reads as the database runs them (`EXPLAIN ANALYZE`, as the person).
It scores each question by re-reading Supermemory's hits through the rows'
rules, as the screens will (`lib/memory/gate/score.ts`). It writes the report,
each line against its pass mark, beside the stack folder
(`memory-gate-report-<date>.md`). Then it removes its rows and spaces, unless
`MEMORY_GATE_KEEP=1`. It is a test of its own rather than a bank
(`docs/test-bank-format.md`): a bank compares what a person reads, and the gate
also times things and talks to Supermemory. Three lines are reported from
elsewhere. "Since you last looked" is timed with the home page's pull request,
which builds its reads. The tenant-isolation suite is CI's RLS integration
check. Supermemory from Vercel's Mumbai region needs a deployed probe. "No
visible delay" is read as a save under 200 ms at the median.
`npm run memory:gate:reads` runs the people, the rows and the reads alone,
with no copy and no call to Supermemory, in minutes; with
`MEMORY_GATE_TRY_SQL=<file>` it also times each read with a candidate
migration applied inside the read's own transaction, rolled back, so the
stack never changes.

**The first run** (1 November 2026, on the Mac, 62 minutes): 30 of 30
questions answered, before and after the questions' spaces were deleted and
rebuilt from the rows; a save at 18 ms at the median; the save and every read
kept working with no key, no credit and Supermemory down; rows and copy equal
after the re-index; nothing found again after a delete. Three reads missed
100 ms for a member of staff who reaches every child: "My memory" (about
150 ms) and a child's story by date (about 360 ms), because the database
worked out the reader's reach (`children_in_scope`, about 50 ms at NextGen's
size) three and seven times instead of once. Migration
`20261101140000_memory_reads_once.sql` makes it once. Two findings for the
screens: a version sent again to Supermemory with the same id is added to the
old words, not put in their place, so a version sent before (a closed entry, a
commitment marked done) now replaces its document's words through Supermemory's
update, and the gate's next run checks that against Supermemory itself; and
the re-index command rebuilds about 57 copies a minute, one at a time.

## 4. Build order (a dependency order, no dates)

1. **Interfaces** (one pull request, one migration): the two tables, the
   database functions the screens ask (`my_memory_list`, `memory_about`,
   `child_timeline`, `place_as_of`, and the reads "For your information" needs
   once the open questions above are settled, in place of `changes_since`),
   the row rules, and their tenant-isolation tests. Everything else is written
   against these shapes. Built in migration `20261031120000`; the per-person
   state row and the test release history it once listed were built earlier
   (#401, and step 1's marks flow).
2. **Operations** (one pull request): remember, correct, close, forget, list my
   memory, notes about a child, a child's timeline, what changed since a time, a
   child's place as of a date; the mirror to Supermemory behind an interface
   with a stand-in for tests; server actions; parent routes.
3. **The gate**: the hypothesis test above, numbers reported against the pass
   marks. A bad number changes the foundation before any screen is built on it.
4. **Five pieces side by side**, one worktree each, in Claude Code or Codex:
   the My memory page (staff and parent); the child's page and the application
   note box; the home page and the parent's "What changed"; the search box and
   "Related"; the documents, the product map and the stale lines (the tour
   references in `docs/rahat-product-architecture.md` and `supabase/seed.sql`).
   They share no files and only call step 2's operations.
5. **The finish**: a walkthrough in Chrome as a teacher, the office, a parent
   and the admin on a local production build; then promotion, the migration
   first with the owner's approval, the rest merged on green.

About nine pull requests in all.

## 5. Decisions

| # | Decision | Owner's answer, 15 October 2026 |
| --- | --- | --- |
| 1 | Do parents see the shared file on their child? | No. Parents see what a teacher deliberately shares, as with marks |
| 2 | A note about a child the writer no longer reaches | Kept in the diary, the child masked on My memory, hidden from the child's page, search and the agent until reached again; never passed to the next Class teacher |
| 3 | Who may remove a person's memory, and when it ends | Nobody reads a diary but its owner, the admin included; retrieval stops the day after a leaver's last day; seven days later the diary and its copy are removed for good, and in between the admin can restore them, never read them, in case the leaving date was wrong (25 October 2026, replacing removal by the admin with the person); shared entries are closed by the writer and removed only by the admin |
| 4 | Which Supermemory account | The existing account, on the Scale plan through Supermemory's startup programme (25 October 2026). Guard rails: a product key that is not the coding agents' key; every school space named `school-<id>-…` so all school memory can be exported, deleted or moved to its own account in one sweep; the clock reads the credit balance daily and warns well before it runs out, and reminds before the Scale period ends; the risk accepted is the 29 September outage, when credits ran out and both stop together, and only search and "Related" go quiet |
| 5 | Do parents write entries? | Yes: notes and preferences, on the parent side, private to them |
| 6 | Commitments with dates | Yes, a kind of diary entry, shown under "Coming up" |
