---
purpose: How Rahat keeps a school's principal, vice principal and admin up to date with the board's circulars (CBSE), and where each part is kept
read_when: Changing the board circulars, the tick "Receive the board's circulars", or anything that reads CBSE's page
kind: living
verified: 2026-12-23 at 07e9da8
---
# The board's circulars

**Decided by the owner on 31 October 2026** ("we also want to keep the admin and the principal
(or any other authoritative position, such as the vice principal) updated with all the CBSE
guidelines and notices so that they do not fall behind on anything"), and agreed again in the
principal's round of 27 November 2026.

## The picture

CBSE posts "Scheme of Studies for Class IX 2026-27" on 29 October. The next morning, at every
CBSE school on Rahat, the principal, the vice principal and the admin see an item in For your
information: "CBSE, 29 October: Scheme of Studies for Class IX 2026-27". It carries two plain
lines on what the circular says and what it asks of a school, the Classes it touches, and Rahat's
own copy of the circular with CBSE named as its source. One that asks schools to act by a date
also goes to Waiting for you with that date. One about assessment or report cards says "This may
change your report card layout". A Board circulars page keeps them all.

## Who receives them

- **The tick "Receive the board's circulars"**, marked "Not in Rahat yet." on the Kinds screen until
  the circulars reach a screen, (`circulars.receive`, `lib/permissions/catalogue.ts`)
  is on for the Principal kind, which the principal, the vice principal and the in-charges sit on,
  and the school's admin holds it by being the admin (`admin_holds()`). Once the circulars reach a
  screen, a school can tick it for any other kind on the Kinds screen, or give it to one person on
  their page, which hides a tick marked not built until then ([staff kinds](staff-kinds.md)). Like
  salaries, it is given or taken for the whole school only.
- **Only a school whose board is CBSE.** `school_board()` reads the board the admin typed on
  Settings ("CBSE", "Central Board of Secondary Education", in any case), the same words
  `isCbse()` in `lib/attendance-rules/setup.ts` reads. Another board, or none, receives nothing.
- `boards_i_follow()` answers the boards whose circulars the signed-in person receives today: in a
  school that follows that board, holding the tick, from their joining day, while on the staff.

## Where they are kept

Migration `20261128120000_board_circulars.sql`; reverse in `supabase/reverse/`.

| Table | One row is | Written by |
| --- | --- | --- |
| `board_circulars` | One circular, kept once for every school: the link it is known by on the board's page, its title and date as the page gives them, and Rahat's copy of the PDF (path, fingerprint, size). A link that is not a PDF is kept with no copy | Rahat's clock, once |
| `board_circular_readings` | Rahat's reading of one circular: the two lines, whether schools must act by a date (`by_date`), act with no date (`no_date`) or are only told (`info`), the date to act by, the stages it touches (Foundational, Preparatory, Middle, Secondary, Senior Secondary) or every Class, whether it is about assessment, the model that wrote the lines and the judgments' answers. A new reading is a new row; the newest is shown | Rahat's clock |
| `board_checks` | One check of the board's page: changed, unchanged or failed (with a short plain reason), how many circulars were new, and the page's ETag for the next day's `If-None-Match` | Rahat's clock |

All three are write-once: the secret key may insert and read, nobody may change or remove a row,
and nobody signed in writes. Each is read by whoever receives that board's circulars
(`boards_i_follow()`), and by nobody else: not a teacher on the Teacher kind, not the office, not a
parent, not a school on another board. The tenant suite holds this ("the board's circulars").

**Rahat's copies** sit in the private Storage bucket `board-circulars` (PDFs only, 20 MB a file),
at `cbse/<circular id>.pdf`. It has no policy on `storage.objects`: nobody signed in reads it, and
the server hands out a short link after the person's own rights have read the circular, as the
admission documents bucket does ([operations](operations.md), "The board circulars bucket"). CBSE's Website Policy (last changed
5 November 2024) lets anyone reproduce its material free of charge with the source credited, and
asks permission before linking to its site, so Rahat shows its own copy labelled "Source: CBSE",
not a link.

## The watcher

`lib/board-circulars/watch.ts`, run by Rahat's clock (`app/api/clock/route.ts`) every hour, works
once a day, from 5 in India's morning:

- **One request for the page**, `https://www.cbse.gov.in/cbsenew/cbse.html`, **through
  Firecrawl** (`lib/board-circulars/firecrawl.ts`, its v2 scrape API, fresh with `maxAge: 0`). CBSE
  answers 403 to a request that names Rahat (checked on 29 November 2026), and Harsh chose Firecrawl
  over passing Rahat off as a browser (29 November 2026). Firecrawl takes no `If-None-Match`, so the
  page is read whole each day and the check keeps no ETag. No retries: a failed check, a refusal
  by CBSE included (`metadata.statusCode`), waits for the next day.
- **The list** is read by `parseLatest()` in `lib/board-circulars/cbse-page.ts`: the `<ul>` after
  the heading "Latest @ CBSE", each live `<li>` (HTML comments are taken out of the whole page
  first, so old markup in them cannot cut the list short), known by its first link, with its title
  (no file size, at most 500 characters) and its dd/mm/yyyy date: the one outside the links, or else
  the last in the first link, so a last date in the title is not taken for the day it was posted. The test holds real entries of the page as read on 28 November 2026. A page without the list
  is a failed check, never a quiet day.
- **Only entries dated in the last 30 days** are kept, at most 15 a day: older ones were news
  before Rahat watched, and an undated one cannot be placed in time. Those past the 15 wait for the
  next day like a copy not fetched (below).
- **Each new PDF is downloaded once**, through Firecrawl unparsed (`parsers: []`, the file as
  base64), refused when its first bytes are not a PDF or it passes 20 MB, stored at `cbse/<id>.pdf`, and its row written. A link that is not a PDF is kept with its
  title and date only. A circular whose copy could not be fetched or stored is left for the next
  day, and that day's check keeps no ETag, so the next request reads the whole page again. A
  run of the clock with no time left records no check at all, so a later hour that day still checks.
- **Each check is a row in `board_checks`**: changed (with how many were kept), unchanged, or
  failed with a short plain reason, which becomes "Rahat couldn't check CBSE today". The clock's
  own run records the counts too (`clock_runs.summary.board`).

Fetching sits behind `fetchPage` and `fetchFile`, so a change of fetcher touches those two only.

**What Firecrawl costs** (its billing docs, read on 29 November 2026): one credit for the page and
one for each new PDF, also when CBSE answers with an error page. CBSE posts a few circulars a week,
so about 2 credits a day and 40 to 80 a month, well inside the free plan's 1,000 a month; a paid plan
starts at US$19 a month for 5,000. The key is `FIRECRAWL_API_KEY` (`.env.example`), set in Vercel
for Production; without it each day's check is recorded as failed with "Rahat has no Firecrawl key."
The account is shared: on 26 December 2026 other work's web research had used 97% of the last 30 days'
credits, and Firecrawl had refused CBSE's check every day since the 23rd (#1820). So the clock reads the
credits left each morning and emails the Rahat team before they run out, and when a check is refused
(`docs/operations.md`, "The Firecrawl credit warning").

The test-data wipe (`scripts/wipe-school-data.mjs`) empties these tables with the rest, but
removes files from the `documents` bucket only, so the copies in `board-circulars` stay behind
with no row (#1110); the next day's check keeps the last 30 days' circulars again under new names.

## The switch

Both the watcher and the reader run only when `BOARD_CIRCULARS=on` (`lib/feature-flags.ts`,
`.env.example`). It is on in production since 22 December 2026 (08:42 UTC, 2:12 pm in India), at
Harsh's word (his answer (a) to the should-have question on the circulars, b34), set in Vercel's
Production variables; a copy that leaves it unset or says anything else keeps both off.

## The reader

`lib/board-circulars/reader.ts`, on the same clock, reads each circular the watcher kept with a
copy, from 5 to 9 in India's morning, at most 5 a run, the oldest first, while the run has time:

- **One bounded Claude call** (`DEFAULT_MODEL` at `CIRCULAR_EFFORT`, `lib/ai-models.ts`), with no
  retry and at most a minute, less when the clock's run has less left once JEV's half-minute and the
  save are allowed for; with under 20 seconds to give it, the circular waits for the next hour. It reads
  Rahat's copy of the PDF and answers in a fixed shape: the **two plain lines** (what it is about;
  what it asks of schools and by when, or "For information: schools need do nothing."), a short
  **account** for the judgments, and **the sentence that gives its last date, copied word for
  word**. A Hindi or bilingual circular is read into English.
- **The date is never the model's.** `lib/board-circulars/dates.ts` reads CBSE's ways of writing
  a date from the quote (30.11.2026, 30/11/2026, 30th November 2026, November 30, 2026) and takes
  the last one, if it falls on or after the circular's own date and within a year of it. "Within
  15 days of this letter" gives no date: Rahat shows "act, no date given" rather than work one out.
  When JEV reads the circular as asking by a date and the quote holds none, the date the second
  line names is read the same way (the paid check of 29 November found quotes like "by the last
  date of practical examinations"), but only when the line names one date or one span ("from
  09.11.2026 to 19.12.2026"); two dates that are not one span give none. Without a judge only the
  quote counts.
- **The reader's own "For information" decides.** When the second line begins with the prompt's
  own words, "For information: schools need do nothing", the circular is For your information whatever JEV answers, and JEV's Classes stay. The prompt
  says that an invitation, an offer, a voluntary programme or a report asks nothing of schools.
- **JEV judges the account** (`lib/board-circulars/judgments.ts`, the candidate the owner liked
  on 1 November 2026) in one request: a Noul "does it ask schools to do anything?" with a Choice
  of by a date / no date / information, read only above 0.7; one Noul per stage (Foundational,
  Preparatory, Middle, Secondary, Senior Secondary) and one for every Class; one for assessment
  and report cards. The code decides from the answers. Without TypeSafe's key, or when JEV fails,
  only what code can tell is kept: a date the quote gives means "by a date", otherwise
  information, with no Classes; a second line of "For information: schools need do nothing"
  still makes it information.
- **One row of `board_circular_readings`** keeps the lines, the decision, the model and every JEV
  answer with the quote.
- **Only a failure of the circular's own counts against it** (#1812). The reader works in the
  morning's four hours, at most five circulars a run, those not tried yet first and then the one
  tried longest ago, so none holds up the rest. Claude refusing the circular or giving no usable
  answer counts, and so does a reading the database refused to keep; after two mornings of those
  it is shown by its title alone. No credit, a bad key, too many calls, Anthropic being down or a
  copy that would not open counts for nothing: the circular waits for a later morning, up to 14
  days counting the day it was kept. No answer in the full 60 seconds may be a long circular or
  Anthropic hanging, so that circular is tried once a morning. The circular's own failures and
  those are at most eight tries together. A reading cut off sooner, because the clock's run was
  ending, counts for nothing and is tried again the next hour. No credit, a bad key or too many
  calls also ends that hour's reading, since the next circular would meet the same. What each
  circular met is kept in the run's `clock_runs` summary (`boardReading.misses`, by the circular's
  id); when the earlier runs cannot be read, nothing is read that hour. No credit or a bad key also
  emails the Rahat team (`docs/operations.md`, "Rahat's clock").

**The bank** (`lib/board-circulars/bank.ts`) holds thirty past circulars, 22 July to 17 November
2026, marked on 28 November 2026 by a Claude reader from the PDFs (the owner may change any mark),
with the close calls flagged. Its free test checks that the code reads every marked date from the
circular's own words. `npm run circulars:read` (`reader.live.test.ts`, skipped by default) reads
all thirty for real through Firecrawl with the three keys (Anthropic, TypeSafe, Firecrawl), and writes report.json and
report.md with every line, quote, JEV answer and miss, and the cost. The 0.7 and 0.5 lines are set
from that report before the switch is turned on.

## Where they reach the principal

For whoever receives them (`circulars.receive`, at a CBSE school), read once a request in
`app/[school]/circulars-read.ts` through `readBoardCirculars()` (`lib/board-circulars/read.ts`),
the newest first, a year of them; row-level security decides whose they are, and since
`boards_i_follow()` answers for all the person's schools, a school whose own board is not CBSE
shows none, in its lists and its menu alike. A circular shows its newest reading.

- **Waiting for you**: a circular that asks the school to act by a day still to come, due on
  that day, "CBSE: " and its first line, then its second line, its Classes and, for one about
  assessment, "This may change your report card layout." **Read it** opens the circular on the
  page, and **Done** clears it for that person alone (`cleared_items`): the vice principal's Done
  is not the principal's.
- **For your information**: every other circular, and one whose day has passed, for 30 days from
  the day Rahat kept it. A circular still being read (it has Rahat's copy, no reading, and was kept
  the day before or today) waits for its lines, so it arrives once; one Rahat could not read by then,
  or has no copy of, arrives by its title. It counts as New from when it first appears: its
  first reading's time (a correction does not make it New again), the day after those two days for one not read yet, its finding for one with no copy.
- **The Board circulars page**, `/[school]/circulars`: every circular of the year with its
  standing (Act by a day, asks to act with no date, or For information), "Source: CBSE", its
  date, its Classes, the two lines, and **Open**, which shows Rahat's own copy
  (`/api/circulars/<id>/pdf`: the row is read through the person's own client, then the file is
  fetched from the private bucket with the secret key). A search finds every word in the titles
  and the lines (`?q=`). When the watcher's check failed today, the page says "Rahat couldn't check CBSE's site
  today" above the list (the newest row of `board_checks`), so an empty morning is never read as
  a quiet one. It has no row in the side menu yet: a row would need the nightly summary's
  list of menu places (`habits_suggest_links()`) changed by a migration. It can be pinned as a
  Quick link, and the principal's tile opens it.

When the circulars cannot be read, the two lists leave them out and add nothing in their place:
no card in "Waiting for you" and nothing for the bell, wherever the list is drawn (the home
page and School set-up). Decided by Harsh on 5 Dec 2026 (audit F-263, "Page line only"), in
place of the Urgent card "Couldn't read the CBSE circulars just now" that #1133 had added on the
coordinator's call of 30 November 2026. A failed check of CBSE's site shows only as the line
above the Board circulars page's list, and a failed read of the circulars as the page's own
line, "Couldn't read the circulars just now. Reload the page to try again." in place of the
list. So the pages still open and a failed read is never shown as no circulars
(`staffBoardCircularsForLists()` in `app/[school]/circulars-read.ts`; #1133). The principal's
tile keeps its own line for a failed read (below).

The items are made in `lib/board-circulars/items.ts` (pure).

## The principal's tile

Under "Your school at a glance" on the home page of the principal and the admin, "CBSE circulars", in the owner's
example of 27 November 2026 ("2 new circulars this week, 1 needs action by 15 December"): the
circulars new in the last seven days, today included, large ("new circulars this week"), counted
from when each first appears as New above and leaving out one still being read; under it, how
many still ask the school to act, taken from the person's "Waiting for you" after their Done and
the circulars in their "For your information" that ask the school to act with no last date, so
the tile and the lists always agree ("1 needs action by 15 Dec 2026", "2 need action, the first
by 10 Dec 2026", "1 needs action, no last date given", or "Nothing to act on"); "Rahat couldn't check CBSE's site today" when this morning's check
failed; the "From Rahat" tag with one line on why ("Rahat reads CBSE's site each morning and says
which circulars ask your school to act."); and **All circulars**, the way to the page.

Only the principal as the database knows them (`schools_i_principal()`) and the admin, who has
every tile the principal has (Harsh, 13 December 2026), holding the tick, whom
`boards_i_follow()` sends the circulars today, at a school whose own board is CBSE, has the tile; the vice principal has the
circulars in their lists and on the page. A failed read says so on the tile, never a number.
Words in `lib/board-circulars/tile.ts` (pure), the read in `app/[school]/circulars-tile-read.ts`.

## Still to build

A walkthrough on the local stack with a circular of the bank. The switch is on in production
(above).
