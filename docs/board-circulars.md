---
purpose: How Rahat keeps a school's principal, vice principal and admin up to date with the board's circulars (CBSE), and where each part is kept
read_when: Changing the board circulars, the tick "Receive the board's circulars", or anything that reads CBSE's page
kind: living
verified: 2026-11-28 at d5dd800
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
  and the school's admin holds it by being the admin (`admin_holds()`). A school ticks it for any
  other kind, or gives it to one person, on the Kinds and staff screens
  ([staff kinds](staff-kinds.md)). Like salaries, it is given or taken for the whole school only.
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

## Still to build

The watcher on Rahat's clock and the reader of each new circular, the items in For your
information and Waiting for you, and the Board circulars page come in the next pull requests of
this flow; this document grows with each.
