---
purpose: What memory is in Rahat as built (capability 1), with the private diary, the notes on record, what changed, promises Rahat picks up, the copy in Supermemory, the clock's part, the owner's decisions and how it is checked
read_when: Changing anything that writes or reads personal_memory, record_notes or their copy, the promises reader, My memory, the notes on a child's page or an application, "What changed", or building the Rahat bar, requests or the profile page on top of memory
kind: living
verified: 2026-12-26 at 6209647d
---
# Memory: what Rahat remembers for each person

Memory is the first of Rahat's five capabilities ([the build plan](build-plan.md),
step 3). It was planned with the owner on 15 October 2026, one sub-point at a
time, changed with him on 25 and 30 October and on 1 November, and built from
30 October to 1 November 2026. This document describes it as it is; the plan
it replaced is in the history of `docs/memory-plan.md`.

## 1. What memory is, for a school in daily use

Think of what a good teacher or office person carries in their head and their
WhatsApp. The Class teacher of 8-B knows that Aarav's mother said he will be
late until October, that Priya must sit in front because of her eyes, and that
she promised to send the PTM slips by Friday. None of that is a school record.
By November half of it is forgotten, and when a new Class teacher takes over,
all of it is lost. Memory gives every person a private, dated memory of their
own work inside Rahat, a shared file on each child for colleagues, and a view of
what changed in the records they may see.

Three kinds of remembered things, kept apart:

- **The register: official records.** What officially happened to a child or a
  member of staff, with its dates: admission, places in Sections, attendance,
  tests and marks, health, family contacts, responsibilities. Changed only
  through its proper screen. Memory adds a child's story by date ("What
  changed" on the child's page) and "as of a date" (the child's Section and
  Class teacher on 3 September).
- **Notes for the record: the shared file on a child.** One file per child, a
  collective diary. Any member of staff who reaches the child writes in it and
  reads it: the Class teacher, the child's subject teachers, the office, the
  principal, the counsellor and the admin. Parents never see it (decision 1);
  they read only what they were told about a note (section 8, idea B).
  The same shape sits on an admission application, for everyone who handles
  admissions. A note is corrected by a new version and marked outdated ("Mark
  outdated") when it stops being true; the writer cannot delete it, because colleagues
  relied on it; only the admin removes one.
- **The private diary: one person's memory.** One per person per school, for
  every member of staff and every parent. Only its owner reads it: not the
  admin, not the next Class teacher. Three kinds of entry: a note (about a
  child, a Section, a family, an application, a colleague, or nothing in
  particular), a preference ("How I like to work") and a promise (a note with a
  By date). An entry can be corrected, marked no longer true, or deleted for
  good.
- **The person's view of change.** Not a store but a view. On the home page,
  "For your information" says what changed since the person last looked, for
  staff and parents alike; "Waiting for you" and the bell hold their promises;
  each child's page on the staff side has "What changed".

Rules every part obeys: memory never changes the register (a note may say the
phone number changed; the record changes only on its screen); memory never
decides who sees what; nothing crosses schools (a person at two schools has two
diaries); nothing Supermemory infers is shown as fact; every entry says who
wrote it, when, and from where; deleted is gone from Rahat.

"Temporal" in practice: every entry carries when it was noted, when it is
about, and until when it held. A correction keeps the old version, closed on the
day it stopped being true, so a person can see what they knew on any day, and
the register's own dates become a story a person can read.

## 2. Where memory lives

**Rahat's database is the record; Supermemory holds a copy** (approach B, chosen
on 15 October 2026 after a read of Supermemory's documentation and a research
check, section 7). Supermemory does what it was chosen for: search by meaning
for the search box and "Related", and later the Rahat bar. The copy can always
be rebuilt from the rows, never the reverse.

**The tables** (migration `20261031120000_memory.sql`), one row per version,
under the same kind of row rules as marks and health:

- `personal_memory`, the diary, and `record_notes`, the notes for the record.
  Each row carries when it was noted (set by Rahat), when it is about (the
  person picks, today by default), until when (empty while it holds), where it
  came from (`source`: the person, or `rahat` for a promise Rahat picked up),
  its version links, and its copy's state and Supermemory ids. A correction is
  a new row pointing at the old one, which is closed. Deleting removes the whole
  chain and its copy.
- Beside them: `person_state`, one row per member of staff per school with "last looked"
  (`note_visit()`, migration `20261027120000`; staff only since `20261221220000`, because Rahat records nothing about a parent's visits), `cleared_items` for what a person
  cleared from "For your information", `assessment_releases`, the history of
  every Publish, Unpublish, Share and Un-share of a test (migration
  `20261030120000`), `clock_runs` (migration `20261031200000`) and
  `rahat_promise_reads`, one row per note Rahat read for a promise, holding no
  words (migration `20261101210000`).

**The database functions.** Writing: `remember`, `correct_memory`,
`close_memory`, `memory_done`, `forget_memory`, `note_for_record`,
`correct_record_note`, `close_record_note`, `remove_record_note` (the admin),
`memory_copy_made`, `rahat_promise` and `not_a_promise`. Reading:
`my_memory_list`, `memory_about`, `application_notes`, `place_as_of`,
`child_timeline` (the last two made faster by `20261101140000_memory_reads_once.sql`;
the child's admission in it says only what the school gave since
`20261227200000`: a Class Rahat filled in when it loaded the school's list is
left out, a day it filled in is marked `day_filled_in` and "What changed" says
"(day filled in by Rahat)" beside it, as "First admission" does, and an
admission with no Class yet is still in the story, #2030)
and, for parents, `parent_child_changes` (`20261101160000`); today's
substitutions in a child's Section come from `parent_child_substitutions`
(`20261209140000`, `docs/timetable.md`).

**Who reads what: the database answers**, as for every record.

- A diary row is readable only by its owner.
- A note about a child, in the diary or on record, shows on the child's page
  only while the reader reaches the child: through `children_in_scope` for
  staff, or `is_guardian_of` for a parent, joined in `children_i_may_read()`
  (#308).
- A note about a child the writer no longer reaches stays in their diary, with
  the child masked ("A child you no longer teach"), and is hidden from the
  child's page, search and later the Rahat bar until they reach the child again;
  it never passes to the next Class teacher (decision 2).
- The admin reads no one else's diary. Since #1051 the details rule reaches
  every child of the school for the admin (`admin_holds()`), so the admin
  keeps diary entries about any child, as anyone does about the children they
  reach, and writes, reads and alone removes notes on record
  (`record_note_checks()`, migration `20261124230000`).
- Staff who have left get nothing from the day after their last day, as every
  helper filters on `left_on`; seven days later the clock removes their diary.
- A search result from Supermemory is a pointer: Rahat reads the rows through
  the rules before showing anything.

**The memory page's lines** (migration `20261214030000_child_memory_lines.sql`;
the owner, 14 December 2026), shown on a child's page (section 3).
`child_note_lines` holds Rahat's short lines repeating one
note for the record (`lib/memory/note-lines.ts`: Sonnet 5.5 at medium writes,
plain rules keep only lines with no guess, no judgment and no number the note
did not give;
measured on `lib/memory/note-lines-bank.ts`, off until `MEMORY_NOTE_LINES=on`),
written only by `child_note_lines_record()` (a note is read once,
`child_note_reads`). A line reads with its note while the note
holds (`replaced_at` and `until_on` empty), and a line someone marks Wrong
(`child_note_line_wrongs`, with who and when) is hidden for everyone.
`child_patterns` holds pattern lines with proof. The nightly checks that fill
it (`lib/memory/patterns.ts`, fixed code, never a model; run by Rahat's clock,
`lib/memory/patterns-clock.ts`) read each child still at the school once a day
(`child_patterns_to_check()`, `child_pattern_checks`): marks falling in each of
the last three published tests of a subject, absent on 4 of the last 6 of one
weekday (days inside any run of five absent days left out), and a long absence of five
recorded school days or more still going, and attendance under the Class's
rule (`attendance_below_rule`), judged as the attendance rules pages judge it
(`standingOf()` in `lib/attendance-rules/count.ts`: no verdict before 10 days
are marked until the rule's day has passed), one line for the strictest rule
the child falls below ("Present on 70.4% of school days to 1 Jan; the Class's
rule is 75%", the percentage rounded down to one decimal).
`child_patterns_record()` keeps what they found and ends what they no longer
find. Each line is worded from its numbers and dates alone
(`patternLine()`), never with a reason. A member of staff reads a pattern only when the table rules on
`marks` and `attendance` hand them every row behind it; Not useful
(`child_pattern_hides`) hides it for that person alone. Families read none of
these tables. Each line names its proof and links to it: a falling-marks line to the
child's Marks on the same page, an attendance line to the child's
attendance page, where the days it counts are marked (section 8).

**A pattern line reaches the family through Tell the parent** (migration
`20261214070000_pattern_lines_reach_parents.sql`; the owner's answer (b), 14
December 2026). A plain fact about attendance (a weekday the child keeps
missing, a long absence, attendance under the Class's rule) goes to the family
directly from Rahat; marks falling first goes to the child's Class teacher as
a "Tell the parents?" card (a Rahat card with the tool `tell_parents_pattern`)
and reaches the family only once she sends it, in her words
(`send_pattern_telling()`). Which is which is fixed by the pattern's kind,
never by a model. `pattern_tellings` keeps every line put to a family: its
route, the words, the records behind them, and whether it was offered, sent
(by Rahat or by the Class teacher), dropped or lapsed. The staff who read
every record behind it read it; a parent reads only what reached their own
children (`patterns_told_to_my_family()`). Only Rahat's server records one
(`pattern_telling_record()`, from the night's list `pattern_tellings_due()`),
and the database keeps the rules: a marks line only while every test behind
it is shared with families, at Send too; only a child with a confirmed family
on Rahat; the same line of a child at most once in 30 days, where a question
that lapsed unanswered does not count (it is put again) and a Decline does, so
a declined line that still holds is put again after its 30 days; a direct line only while the school's direct sending is open, otherwise the
Class teacher is asked, and with no Class teacher the line waits. A pattern
that ends cancels its waiting card, and `pattern_tellings_tidy()`, run before
each night's list, withdraws a card put to someone no longer the child's
Class teacher or about a test since taken back from families. A member of
staff who reads every record behind a direct line can mark it "shouldn't have
gone" (`pattern_telling_should_not_have_gone()`, with a line in the ledger);
`tell_parent_direct_open()` then answers no for the school, for notes and
pattern lines alike. Rahat's clock tells families each hour, right after
the nightly checks (`lib/memory/pattern-tellings-clock.ts`; `docs/operations.md`,
"Rahat's clock"): the tidy, then the list, each line worded by `patternLine()`
and recorded, directly unless `TELL_PATTERNS_DIRECT` is `off`. The Class
teacher's card is `lib/agent/changes/tell-parents-pattern.ts`: it shows what
the family would read and what Rahat found, Edit opens the words, and "Tell
parents" sends them under her sign-in (`tell-parents-pattern-run.ts`); what
was sent can't be called back. The calls to the record are
`lib/memory/pattern-tellings.ts`. A parent finds each line they were told
in "For your information", on the bell and on the child's page for 30 days,
read with the notes they were told about (`readToldToFamily()`;
`lib/waiting/told-items.ts`: "What the numbers show for Aarav Mehta, for
3-A's school team", or "from" the Class teacher, with the words beneath). On
the staff side, a pattern line the family was told about says who told them
and when, and one Rahat sent on its own carries "Shouldn't have gone" for
the child's Class teacher and the admin alone (`may_mark_telling_wrong()`,
Harsh, 16 December 2026; `components/memory/RahatLines.tsx`, `markPatternToldShouldNotHaveGone()` in
`app/actions/memory-page.ts`). Once that line ends, or the reader hides it,
what the family read stays under "Told the family" for the family's 30 days,
so the mark stays in reach.
For the check of attendance under a Class's rule, Rahat's server also reads
each checked child's rules and every mark they count
(`child_attendance_rules_to_check()`, `20261214050000`; see
`docs/attendance-rules.md`), and keeps every counted mark as the pattern's proof.
If that read fails, the clock records no child in that call, so no line under
a rule is ended by mistake.

**The operations** (`lib/memory/operations.ts`) are what every screen calls:
the staff side through `app/actions/memory.ts`, parents through
`/api/parent/memory` and `/api/parent/memory/[entryId]`. The Rahat bar's diary
cards call them the same way once the person approves: a member of staff's
through the same actions (`lib/agent/changes/carry-out.ts`), a parent's
through `remember()` and `forgetEntry()` as the parent routes do, with the
copy sent after the answer (`lib/agent/changes/parent-diary-run.ts`).

**The copy in Supermemory** (`lib/memory/copy.mjs`, with a stand-in for tests in
`lib/memory/stand-in-copy.mjs`; runbook in `docs/operations.md`, "Memory's copy
in Supermemory"):

- In the existing Supermemory account, apart from the coding agents' space, with
  Rahat's own key, `SUPERMEMORY_PRODUCT_KEY` (decision 4). It has been in
  Vercel's Production variables, as a Secret, since 2 November 2026.
- One namespace per person per school for diaries (`school-<id>-staff-<id>`,
  `school-<id>-parent-<id>`) and one per school for notes on record
  (`school-<id>-shared`, the child in metadata), because Supermemory v5 reads
  one namespace per call.
- Every version is sent as a document after the person has seen the save. A
  failed send never fails the save: the row is marked, and the person's next
  write or the clock sends it again. A version sent before (a closed entry, a
  promise marked done) replaces its document's words through Supermemory's
  update, because adding again with the same id adds to the old words.
- `npm run memory:reindex` puts the copy back in step with the rows. It leaves
  a school's onboarding namespace (`school-<id>-onboarding`) alone: that copy
  is of the onboarding case file, not of memory's rows
  ([the adapting plan](adapting-plan.md), section 5.7).
- Supermemory scores every entry a little alike (0.51 to 0.68 in a probe on 1
  November 2026, its own threshold of 0.5 keeping everything), so a search shows
  by meaning only the entries before the first clear drop in score, then the
  entries holding the words (`standingOut` in `lib/memory/related.ts`).
- When the key is missing, the credits run out or Supermemory is down, every
  page keeps working and only the search by meaning and "Related" go quiet.

**The clock's part** (`lib/memory/clock.ts`; `docs/operations.md`, "Rahat's
clock"): each hour it sends the copies still waiting, and on the seventh day
after a member of staff's last day it removes their diary and its Supermemory
space. A family's parent-side diary and space go seven days after the school's
days (90 unless it chose another number, migration `20261223140000`) that
follow their last child's last day at the school, or the day their last
counted link there ended, and never within seven days of a change to that
number (`family_leaver_due()`, migrations `20261202210000`
and `20261216140000`; `docs/leaving.md`, "What a family keeps").
When a school's admin account is handed on to the next person, its diary
goes at once instead, and Rahat's server removes the person before's copies
from Supermemory by their ids, never the whole space, which the next holder's
own diary now shares (`hand_on_admin_account()`, `app/actions/admin-hand-on.ts`,
`lib/staff-page/hand-on-finish.ts`; `docs/leaving.md`, "When the admin account
is handed on").
The same run warns the Rahat team by email before Supermemory's credit runs
out: once a day it reads the balance, and it emails on the day of a refusal
for want of credit (`lib/memory/credit-watch.ts`; `docs/operations.md`,
"Rahat's clock").
The admin sees whether it is running: one line at the top of School set-up,
read through `clock_last_run()`, says Running, Behind (runs start but none
has finished all its work in a day, or none ever has; a run that leaves work
for the next is ordinary), Stopped (no run in three hours) or Not started yet, and when it is not running leads to "Tell Rahat", the Feedback
and ideas box, since the admin cannot restart it herself
(`lib/school/clock-heartbeat.ts`; should-have a13, 22 December 2026).

## 3. The screens

**Staff.**

- **My memory** (`/[school]/memory`, in the side menu's rows under the person's
  name, `app/[school]/memory/page.tsx`): "Write note"; "Promises", the person's
  open promises with Done (and, for one Rahat picked up, "Rahat picked this up
  from your note" and "Not promised"); "Search memory", with "Show
  outdated"; then a card per child, each with its newest notes and a link
  to the rest, then a card per Section and per colleague, "Admission
  applications", "Children you no longer teach", "Not about a child", and "How
  I like to work" (layout B,
  `components/memory/cards.ts`, the owner's choice of 1 November 2026 over one
  long list, which looked cluttered). Each entry can show "Related": notes like
  it that the reader may read. Last, "Your skills": how many skills are in use
  and the way to `/[school]/memory/skills`, the steps Rahat follows by name
  ([the Rahat bar](rahat-bar.md), section 7).
- **A child's page**: at the top, for every member of staff of the school,
  "In an emergency": the child's blood group, conditions, allergies and the
  family's main contact (`child_emergency_card()`, migration
  `20261214020000_emergency_box.sql`; Harsh, 14 December 2026), with his
  regular medicines and the family's emergency contacts in the database since
  `20261222110000` (the page does not show them yet), never the
  health notes, which stay with the staff who teach or look after the
  child, the principal, the counsellor, the medical room and the admin. Then "Notes", with a note box ("Only I see this" or "For the
  record", and a By date that makes it a promise), "Your notes", "For the
  record", "What changed" and "As of" a date. The admin sees all of it
  for every child, and "Remove" on each note for the record (#1051). Under
  them, two parts Rahat fills (`components/memory/RahatLines.tsx`,
  `lib/memory/child-page-lines.ts`, the owner's plan of 14 December 2026):
  "What colleagues know", Rahat's lines repeating notes for the record, each
  tagged "Rahat" and naming the note it comes from, with Wrong (hidden for
  everyone, `child_note_line_wrongs`); and "What the numbers show", the
  nightly pattern lines, each naming the records behind it, with Not useful
  (hidden for that person, `child_pattern_hides`); a line the family was
  told about says who told them, with "Shouldn't have gone" on Rahat's own
  send for the child's Class teacher and the admin, and "Told the family" keeps for 30 days what the family read once
  its line is gone. Each reader gets only the
  rows the database lets them read; a second press on a line already hidden
  counts as done (`app/actions/memory-page.ts`).
- **An application** (`app/[school]/admissions/[applicationId]/page.tsx`): the
  same note box, for notes read by everyone who handles admissions.
- **The home page and the bell**: a promise sits in "Waiting for you" and the
  bell until Done (`lib/waiting/promise-items.ts`); a new note for the record
  about a child is told in "For your information" to the child's Class teacher
  and subject teachers, never to its writer (`lib/memory/new-notes.ts`, the
  owner's answer Q3 (a) of 30 October 2026).
- **The remarks panel**: "About the child" beside the remark box shows the
  teacher's own notes about the child, read by nobody else (the owner's answer
  Q4 (a), `app/[school]/remarks/AboutChild.tsx`).

**Parents.**

- **My memory** (`/parent/memory`, `app/parent/(family)/memory/page.tsx`): their
  own notes, a card per child, and their preferences under "What I prefer",
  private to them (decision 5).
- **For your information**: the list on the parent's home page and each child's
  page, which the plan called the parent's "What changed", including when the
  child moved Section or the Section has a new Class teacher (the owner's answer
  Q2 (a), `parent_child_changes`, `lib/waiting/child-changes.ts`). Parents never
  see the staff side's "What changed" or any note for the record.

The words on these screens are in `components/memory/copy.ts`,
`app/parent/copy.ts` and `lib/memory/words.ts`.

## 4. Rahat picks up promises

Just after a member of staff saves a note with no By date, in their diary or on
record, Rahat reads it once (`lib/memory/promise-reader.ts`, run after the save
like the copy; the owner's answer Q1 of 30 October 2026 and answers 1 (a), 2 (a)
and 3 (a) of 1 November).

- **Code reads the dates**: weekdays with "this", "next" or "coming", or
  "Friday next week"; today, tonight, tomorrow, "tmrw", the day after tomorrow;
  "10 Nov", "Nov 10", "6th of November", "5 Dec 2027"; dates in numbers, day
  first as in India ("12/11", or "06/11/2026" with a year; with a dash or a dot
  the year must be written, so "7-8 children" and "3.30 pm" are not days). A
  date with no year is this year's, or next year's when this year's is more
  than a month gone. A note that names no day is never sent.
- **TypeSafe's JEV answers yes or no**, in one request per note: for each
  sentence, "does it say the writer will do something themselves?" and "is it
  written as an item on a to-do list?"; for each day, "is it a day when
  something is still to happen?". Above 0.7 is yes, below 0.3 is no, between
  is unsure (TypeSafe's starting thresholds); JEV's confidence is never read.
- **Code decides** (`decide`): a sentence is the writer's promise when it says
  they will do something, or when it is a to-do in their own note. The promise
  is the note's own words, from the first promise sentence to the last, due on
  the one day still to happen inside them. Anything unsure, two different days,
  a day that is not real, a day gone by or more than a year away adds nothing
  (answer 2 (a)). A failed call is never read as "no", and the note is read
  again when corrected.
- **What the person sees**: the promise on their Promises and in "Waiting for
  you", in the note's own words (answer 1 (a)), marked "Rahat picked this up
  from your note", with "Not promised", which takes it off for good. Its
  buttons read "Not promised" then "Done" on every screen. A promise Rahat
  picked up is kept off the child's card on My memory and out of its count
  while it is still to keep and shows under "Promises", since it repeats the
  note it came from (#488); once done or closed it is on its card, and a
  search finds it either way. Each note
  is read once, corrections included (`rahat_promise_reads`).
- **Only while Rahat has its TypeSafe key** (`TYPESAFE_API_KEY`, in Vercel's
  Production variables as a Secret since 2 November 2026). The note goes
  to JEV alone: the writer's post and duties beside it were tried in three
  measured runs and never did better.
- **Measured on 82 made-up notes** before it was switched on (answer 3 (a), up
  to US$2 on the owner's key): `lib/memory/promise-bank.ts` holds the first 42,
  20 held out after the first run, and 20 to-dos and look-alikes;
  `npm run test:jev:promises` runs them and keeps every request and answer.
  The first run asked JEV for the parts of each date, as TypeSafe's date
  cookbook does: it invented no promise, but left clear dates unsettled and read
  "9/11" as 11 September, so the dates moved into code. The second missed most
  to-dos written as instructions ("Send 4-A's marks to the office by Friday"),
  so the to-do question was added. The third, on 1 November 2026, got 82 of 82
  right with the note alone; the three runs cost about US$0.016.

## 5. How memory is checked

**The gate** (run before any screen was built; `lib/memory/gate.live.test.ts`):

| What we measure | Pass mark |
| --- | --- |
| Child page notes and "Since you last looked" at NextGen size, server time | Under 100 ms per read |
| Writing a note, with the copy sent afterwards | No visible delay (a save under 200 ms at the median); the send measured separately |
| Supermemory add, list and search, median and worst of twenty | Reported |
| 2,000 notes, 200 corrections, 100 deletions, then rows compared with the copy | Zero differences after the re-index command |
| Supermemory key removed, then credits exhausted, then a fake outage | Every page works; only search and Related go quiet |
| The tenant-isolation suite, plus a search for a child the teacher no longer reaches | No row from another person or school; the stale result dropped |
| Thirty questions with known answers over seeded notes, including a December fact linked to a January one | At least 27 answered from the top five results; the link present |
| Delete the namespace, re-index from rows, repeat the thirty questions | Same answers |

It runs on the Mac with NextGen's own stack and `SUPERMEMORY_PRODUCT_KEY` in
`.env.local`: `npm run memory:gate`. Its fixture, `lib/memory/gate/fixture.ts`,
is the same every run (seed `memory-gate-v1`): 2,000 diary entries and 500 notes
on record for twenty NextGen staff and twenty parents, then 200 corrections,
100 closures and 100 deletions. It writes through memory's operations as the
app does, times the reads as the database runs them (`EXPLAIN ANALYZE`, as the
person), scores each question by reading Supermemory's hits through the rows'
rules (`lib/memory/gate/score.ts`), writes `memory-gate-report-<date>.md`
beside the stack folder, and removes its rows and spaces unless
`MEMORY_GATE_KEEP=1`. `npm run memory:gate:reads` runs the people, the rows and
the reads alone, in minutes, and with `MEMORY_GATE_TRY_SQL=<file>` times each
read with a candidate migration applied inside the read's own transaction,
rolled back.

**The first run** (1 November 2026, 62 minutes): 30 of 30 questions answered,
before and after the questions' spaces were deleted and rebuilt from the rows; a
save at 18 ms at the median; the save and every read kept working with no key,
no credit and Supermemory down; rows and copy equal after the re-index; nothing
found again after a delete. Three reads missed 100 ms for a member of staff who
reaches every child, because the database worked out the reader's reach three
and seven times instead of once; `20261101140000_memory_reads_once.sql` makes it
once. The re-index rebuilds about 57 copies a minute, one at a time.

**Every day**: the tenant-isolation suite (`supabase/rls.integration.test.ts`,
CI's RLS integration check) covers every memory table and function; the unit
tests sit beside their files (`lib/memory/*.test.ts`,
`components/memory/*.test.ts`, `app/actions/memory.test.ts`,
`app/api/parent/memory/route.test.ts`).

## 6. Decisions

| # | Decision | The owner's answer |
| --- | --- | --- |
| 1 | Do parents see the notes for the record on their child? | No. Parents see what a teacher deliberately shares, as with marks (15 October 2026) |
| 2 | A note about a child the writer no longer reaches | Kept in the diary, the child masked on My memory, hidden from the child's page, search and the Rahat bar until reached again; never passed to the next Class teacher (15 October 2026) |
| 3 | Who may remove a person's memory, and when it ends | Nobody reads a diary but its owner, the admin included (the Rahat team opens one only to fix a problem its owner reports: Harsh, 5 December 2026, audit F-026); retrieval stops the day after a leaver's last day; seven days later the diary and its copy are removed for good, and in between the admin can restore them, never read them, in case the leaving date was wrong (25 October 2026); notes for the record are closed by the writer and removed only by the admin |
| 4 | Which Supermemory account | The existing account, on the Scale plan through Supermemory's startup programme (25 October 2026). Guard rails: a product key that is not the coding agents' key; every school space named `school-<id>-…` so all school memory can be exported, deleted or moved to its own account in one sweep; the risk accepted is that when credits run out, search and "Related" go quiet together |
| 5 | Do parents write entries? | Yes: notes and preferences, on the parent side, private to them (15 October 2026) |
| 6 | Promises with dates | Yes, a kind of diary entry, in "Waiting for you", the bell and My memory's Promises until Done (15 October 2026; placed on 30 October, #407) |
| Q1 | Promises the person did not date themselves | Rahat picks them up from saved notes (30 October 2026); the note's sentence word for word, nothing added when unsure, measured first on made-up notes (1 November 2026) |
| Q2 | Where "what changed" shows | No new block: "For your information", for staff and parents alike, including a child's move to another Section and a new Class teacher; the child's page keeps the dated story (30 October 2026) |
| Q3 | Who is told of a new note for the record | The child's Class teacher and subject teachers, never the principal or vice principal (30 October 2026); Rahat choosing the audience note by note, and telling the parent, comes later (section 8) |
| Q4 | The remarks panel | Shows the teacher's own notes about the child (30 October 2026) |
| Q5 | What Supermemory learns | A page per person comes later (section 8); until then nothing it infers is shown (30 October 2026). Replaced on 14 December 2026 by the memory page plan: a child's page and a staff member's page show what Rahat found with its proof, worded by fixed code or repeating a colleague's note, never a guess (sections 3 and 8); Supermemory still feeds no page |
| B | My memory's layout | A card per child, over one long list (1 November 2026) |

## 7. Supermemory, and why the record stays in Rahat

**As documented on 15 October 2026** (read through Context7): in v5 there is no
direct memory write; memories come from documents, and "facts supported only by
the previous source can disappear after reprocessing"; documents carry a date
and metadata that search, list and profile can filter; documents are deleted
permanently, memories are soft-forgotten and retrievable with
`include.forgotten`; one namespace per request; its own rules page says
"Supermemory is not your system of record" and "Keep transactional data in your
database". Our plugin experience: search of 4 to 9 seconds and errors on 7
October, and two days of refusals when credits ran out.

**Read again on 30 October 2026 from the SDK itself** (`supermemory` 5.0.3, the
version Rahat installs; its types and `MIGRATION.md`): every call names its
namespace first (`client.add(namespace, { content, id, date, metadata })`,
`client.search(namespace, { query, filter })`, `client.list(namespace,
"documents")`, `client.documents.delete(namespace, { ids })`); a caller's own
document id replaces `customId`, and adding again with the same id appends to
that document, while `client.documents.update(namespace, id, { content })`
replaces its words; metadata values are text, numbers, true or false, or lists
of text; deleting a document "permanently" removes it "and their derived
knowledge"; a namespace or id is at most 100 letters, digits, '-', '_' or '.';
and the SDK falls back to `SUPERMEMORY_API_KEY` when given no key, so Rahat
always passes its own.

**The research check** (15 October 2026; the labs, the research literature,
startups): nothing contradicts keeping the record in Rahat. Anthropic's cookbook
says "keep a mapping from your user IDs to store IDs in your own database" and
"sync memories into your own database"; Mem0's guide says it "does not replace
clinical systems of record"; the 2026 benchmark GateMem found that
"retrieval-based and external-memory methods reduce cost yet still leak
unauthorized or deleted information"; the bi-temporal designs (Zep, Hindsight)
and the event-sourcing papers describe the same shape. Provider churn in
eighteen months (Zep's self-hosted edition dropped, Mem0's open-source graph
removed, Supermemory's product cuts and v5 rename, Cursor's memories screen
removed) is the strongest argument against keeping memory only in a vendor.
Seven refinements came from it, all built: the id ledger on each row; the copy
rebuildable from the rows, never the reverse; derived data with its own
retention; every derived memory traced back to rows; the copy treated as
something that can be poisoned, so every result is re-checked against the rule
and a memory never grants authority; rows closed, never overwritten; entries
sent in time order.

## 8. Open, and later

- **The first live check of both keys**: the owner added `TYPESAFE_API_KEY` and
  `SUPERMEMORY_PRODUCT_KEY` to Vercel and redeployed on 2 November 2026, but
  production has had no accounts since the wipe (`docs/school-architecture.md`,
  section 15). So the first check on app.userahat.com comes once the first
  school is loaded: a note that names a day becomes a promise, and a search
  finds a note by meaning (#490).
- **Rahat choosing who should know about a note, and telling the parent** (the
  owner's answer Q3 beyond its options, 30 October 2026, and his direction of 31
  October): a fact that plainly helps the parent (weak eyesight, so the child is
  seated in front) goes to the parent directly; a judgement call ("not doing
  well in maths") goes to the writer first as "Tell the parent?"; the notes that
  must never reach a parent on Rahat's word (a counsellor's note, a suspicion
  about home, a concern still being looked into) are part of a test bank. Rahat
  only narrows the people who may already read the note, never widens them. It
  comes at step 5, with the Rahat bar's proposals and requests (the build plan,
  section 4.3). The owner settled the criteria on 9 November 2026 (answer 6a;
  `docs/communication.md`, decision 22). **Built so far, with nothing
  live:** the judgement (`lib/memory/tell-parent.ts`). A model answers seven
  yes-or-no questions about the note: five for the never list (counselling,
  home or family, a concern still being looked into, health beyond what the
  school will do, another child), one for "the school is doing something for
  the child", one for "it judges how the child is doing". Code then decides:
  a counsellor's note never goes, before any model is asked; a yes on the
  never list never goes; a step the school takes with no judgement goes
  directly; anything else asks the writer. Who answers sits behind one
  interface, JEV or Sonnet 5.5 at low (`TELL_PARENT_CHECK_MODEL`), set side by
  side on a bank of sixty made-up notes (`lib/memory/tell-parent-bank.ts`,
  `npm run tell-parent:bank`, the owner's answer 7a). The gate is the owner's
  rule: no wrong direct send, and no never note offered to anyone. **The
  record of who was told** (`note_tellings`, migration `20261111040000`;
  `lib/memory/tellings.ts`) is built too. It keeps
  one row per version of a note Rahat judged: the judgement, who judged and
  their seven answers, the words for the family, and whether it was held
  back, offered to the writer, sent (by Rahat or by the writer), dropped or
  lapsed. The staff who may read the note and the admin read it; a parent
  reads only what reached their own children (`notes_told_to_my_family()`).
  Only Rahat's server records a judgement (`tell_parent_record()`), and the
  database keeps the rules: a direct one is sent only when the server asks
  and the school's direct sending is open, otherwise the writer is asked; a
  counsellor's note is refused anything but held; a family is told about a
  note once; a newer version's question replaces an older one's. The
  writer's card is a Rahat card with the tool `tell_parent`, linked to its
  telling as it is made; declining it drops the telling, and the writer's
  Send goes through `send_note_telling()`. Only the child's Class teacher
  and the admin can mark a direct send "shouldn't have gone"
  (`telling_should_not_have_gone()`, with a line in the ledger; who may is
  `may_mark_telling_wrong()`, Harsh, 16 December 2026; other readers of the
  note see no button), and from
  then on Rahat sends nothing directly at that school. Turning it back on is
  the owner's later call. Decided by Harsh on 5 December 2026 (audit F-044):
  the principal can also switch direct sending off for the whole school, and
  from then on every note waits for its writer's tap. That switch is built
  (migration `20261222080000`, `lib/memory/direct-sending.ts`): the
  "Rahat to families" tile under "Your school at a glance" on the
  principal's Home and the admin's says On or Off, who pressed it last and
  when, and offers Turn off or Turn on, each asking first
  (`app/[school]/DirectSendingSwitch.tsx`). Only the principal (the
  Principal kind, not an in-charge of only some Classes) and the admin may
  press it (`switch_direct_sending()`, with a line in the ledger); each
  press is kept (`direct_sending_switches`), and while it is off
  `tell_parent_direct_open()` is false, so notes go to their writers and
  attendance lines to the Class teacher's card. A "Shouldn't have gone"
  stop keeps it closed whatever the switch says, and Turn on is refused
  then: the tile says when the mark stopped it and offers no button. What
  reached a family stays theirs, even if the
  note is removed. **The writer's card and what the parent sees** are built
  too, and switched on in production since 11 November 2026, when Harsh set
  `TELL_PARENT_CHECKER` to `sonnet-low`, the bank's pick (Sonnet 5.5 at low
  effort placed 59 of 60 notes right in each of three rounds), and
  `TELL_PARENT_DIRECT` to `on` in Vercel. Once a note on a child is
  saved and seen, Rahat reads it with the writer's own sign-in, judges it and
  records the judgement (`lib/memory/tell-parent-flow.ts`, called from
  `saveNoteOnRecord()`); a correction is judged again as a new version, and
  the admin's notes, since the admin writes them (#1051), like anyone's. When
  the writer is to be asked, "Tell Aarav Mehta's parents about your note"
  waits in their "Waiting for you", with no chat behind it
  (`lib/agent/changes/tell-parent.ts`): it shows what the family would read
  and the note as written, Edit changes the family's words, and Approve,
  which says first that it can't be called back, sends exactly those words
  under the writer's sign-in (`tell-parent-run.ts`). The parent finds it in
  "For your information", on the bell and the child's page, as "A note about
  Aarav Mehta from Ritu Sharma" with the words beneath, for 30 days or until
  they clear it (`lib/waiting/told-items.ts`). Who judges is
  `TELL_PARENT_CHECKER` (`jev` or `sonnet-low`); unset, or without that
  contestant's key, no note is read. **The direct send** is built too, and
  on since the bank passed its gate: only while `TELL_PARENT_DIRECT` is `on`
  does Rahat ask the record to send a note it judged a plain step the school
  is taking, and the record sends it only while the school's direct sending
  is open; otherwise the writer gets the card like any other. The family
  reads the note's own words, which are the words the checks judged, under
  the "From Rahat" tag, "A note about Aarav Mehta, for 4-A's school team".
  The writer is told in their "For your information", "Rahat told Aarav
  Mehta's parents about your note", with the words beneath
  (`lib/waiting/rahat-told-item.ts`). On the child's page, a note the family
  was told about says who told them and when, and under one Rahat sent on
  its own, the child's Class teacher and the admin find "Shouldn't have gone"
  (`components/memory/NoteItem.tsx`, `markToldShouldNotHaveGone()`), which
  asks first and then stops Rahat telling any family at the school without
  the writer.
- **A page per person of everything known and learned** (the owner's answer
  Q5, built by the memory page plan of 14 December 2026). A child's page
  (section 3) is drawn for each viewer only from what they may already read:
  "What colleagues know" and "What the numbers show" follow the details rule,
  like the notes (the staff who teach or look after the child, the principal,
  the counsellor, the office and the admin), every line with its sources, and a pattern
  line only for whoever reads every record behind it; of the memory page,
  every other employee reads the "In an emergency" box alone, and the
  medical room also reads Health (section 3); the family reads what was told to
  them (section 2, "A pattern line reaches the family"). User journey 16
  (`docs/user-journeys.md`) walks it as a teacher of another Class, as
  Accounts and as the child's Class teacher. A falling-marks line links down
  to the child's Marks, and an attendance line (a weekday, a long absence,
  under the Class's rule) opens the child's attendance page,
  `/[school]/students/[id]/attendance?line=` (Harsh, 16 December 2026): the
  child's marked days of one school year, newest first, month by month, the
  line's own days marked "Counted", read as the person so `attendance_read`
  and `child_patterns_read` decide; the line itself only for whoever this
  page shows "What the numbers show" to (`lib/memory/child-attendance.ts`). A member of staff's page is read by every employee of the school
  (Harsh, 14 December 2026, replacing audit F-089's "that person and the
  people above them"): Part A, her work in the school's records, and Part B,
  what Rahat has learned about how she works, side by side; never her pay, why
  she was on leave or which kind, or a home address. Part A is built
  (`app/[school]/staff/[staffId]/page.tsx`, `lib/staff-page/read.ts`): her
  post title, Class teacher posts, subjects with their Sections, other
  responsibilities and departments, the same lines as her home page's "Your
  responsibilities", her substitutions this session, and her days of leave
  this session in school days with the latest leave's dates, read through
  `staff_on_leave()` and `leave_days()`, which every member of staff may call
  and which return no reason or kind; it opens from her name on
  People, the staff list in every employee's side menu (`app/[school]/staff/page.tsx`,
  `lib/staff-page/list.ts`; Harsh's answer (a), 14 December 2026), from "Your
  page" on My details and from "Staff page" on her page in School set-up. Under
  Part A of her own page, she (unless she is the admin) has "Request change",
  which opens New message to the school's admin as something to do, titled
  "My page"; a colleague reading it has none (`lib/staff-page/ask-change.ts`;
  task P6). Part B's lines (migration
  `20261214040000_staff_memory_lines.sql`, task DB3; task P5) stand beside
  Part A, each worded by fixed words with its proof as counts and dates
  (`lib/staff-page/learned-words.ts`), and on her own page each has "Delete",
  which asks once before the line goes for good: every
  member of the school's staff reads her open lines in `staff_patterns`, but
  not the records behind each one; only she deletes one, through
  `staff_pattern_delete()`, not the admin or the principal, and a deleted line
  never comes back. A line is one of three kinds only, the substitutions she
  usually takes, the time of day she usually takes a Section's attendance
  register, and answering parents the same day, so no line counts lateness
  (Harsh, 14 December 2026). The nightly checks on Rahat's clock
  (`lib/staff-page/learned.ts`, `lib/staff-page/learned-clock.ts`; the
  thresholds are in `docs/operations.md`, "Rahat's clock") read her work
  records alone through `staff_patterns_to_check()` (the
  substitutions she took, the attendance registers she saved, her replies to
  families' messages), never her diary or her chats with Rahat, and
  `staff_patterns_record()` keeps what they found, checking every proving
  record is hers. User journey 15 (`docs/user-journeys.md`) walks the page as
  Tarun and as a colleague, Part B included.

## 9. How it was built

Code comments that cite "the memory plan" and a pull request number refer to
the plan this document replaced. Its pull requests, and where each landed:

| The plan's pull request | What it built | On GitHub |
| --- | --- | --- |
| 1 | The tables, their functions and row rules (migration `20261031120000`) | #441 |
| 2 | The operations, the staff actions, the parent routes, the copy in Supermemory and the re-index command | #451, #470 |
| 3 | Rahat's clock (migration `20261031200000`) | #454 |
| 4 | The gate, then the reads made fast (migration `20261101140000`) | #461, #467 |
| 5 | My memory, for staff and parents | #473 |
| 6 | Notes, "What changed" and "as of" on a child's page; notes on an application | #472 |
| 7 | Promises in "Waiting for you" and the bell; the teacher's own notes beside a remark | #474 |
| 8 | Search by meaning and "Related" | #475 |
| Beside them | A new note for the record told to the child's teachers (Q3); parents told of a move or a new Class teacher (Q2, migration `20261101160000`); fixes from the checks on the Mac | #476, #477, #479 |
| 9 | Rahat picks up promises (migration `20261101210000`) | #485 |
| 10 | The finish: the walkthrough, this document in place of the plan, and the build plan brought up to date | The finishing pull request |
