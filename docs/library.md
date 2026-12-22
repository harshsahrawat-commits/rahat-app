---
purpose: The Library as built, part by part. The school's books and copies, the school's own loan rules, who has which book until when, who sees it, the owner's decision, and what is not built yet
read_when: Changing library_books, library_copies, library_rules or library_loans, giving, renewing or taking back a book, the library module, the tick library.manage, or what a last day does to a library book
kind: living
verified: 2026-12-22 at 0d5cfc7
---
# The Library

Mrs Joshi, the Librarian, gives the sheet her library already keeps, one line
for each copy with its accession number. From then on Rahat knows that copy
1041 of "The Blue Umbrella" is with Aarav (Class 6-B) until 18 January, that it
is late on the 19th, and that it is still with him when his last day is typed.

## The owner's decision

| When | Decision |
|---|---|
| 22 Dec 2026 | Build the Library now, in its first size: books and copies from the school's own sheet; issue, return and renew; an overdue list; parents see what is out; books still due show when a child leaves. |

It follows decisions made for other work: a school's own rules are typed by the
school, never assumed (2 December 2026), and one child's books are seen by the
same people as the child's fees (2 December 2026).

## Part 1: books, copies, rules and loans (20261223210000)

| Piece | What it holds |
|---|---|
| Module `library` | Off for every school until the Rahat team switches it on. While off, nobody reads or writes a book. `library_on(s)`. |
| Tick `library.manage`, "Keep the library" | Held by the Library and laboratory kind and the admin; for the whole school only. `schools_i_keep_library()`: from the joining day, module on. |
| `library_books` | A title once for all its copies: the same title, author and ISBN is one book. |
| `library_copies` | One physical copy by the school's accession number, unique in the school. `standing`: `shelf`, `lost` or `withdrawn`. A `reference_only` copy is never given out; other copies of the title may be. |
| `library_rules` | Days, books at once and renewals, for children and for staff. One Class's row wins over the row for every Class. No defaults: with no rule no book is given. |
| `library_loans` | One copy with one child or one member of staff, open until returned or marked lost, then kept. |

| What the Library does | Function | What it refuses |
|---|---|---|
| Adds the sheet, all or none | `library_add_books()` | A line with no title or number, words too long, a number twice. A number already kept is left as it is, so the same sheet can be given again |
| Gives a copy, today or up to a year back | `library_issue()` | A copy that is out, lost or withdrawn; a Reference copy; someone not at the school; a book over the limit |
| Renews from today | `library_renew()` | More renewals than the school allows; someone who has left; a renewal that gives no extra day, so none is used up for nothing |
| Takes a copy back | `library_return()` | A loan that has ended |
| Marks a copy lost, withdrawn or back on the shelf | `library_mark_copy()` | Withdrawing a copy that is out. Lost ends the loan it is on |

**When a book is due.** The day it was given plus the school's days, moved on
to the next day the child's own Class is open, since a Class may have its own
Saturdays and holidays; for staff, the next day the school is open
(`library_open_from()`). A child's Class is the one they are in on each day
tried (`library_class_on()`), so a move in a break counts, and a child with no
Section yet is in the Class they were admitted into; their loan rule follows
the same Class. For someone with a last day it is never later than
that day. A child already admitted again for after a last day is under the old
admission, with its Class and its last day, until the new one begins
(`library_admission_on()`). The loan keeps only the day the rule gives; the rest is worked out
each time it is read (`library_loans_out()`), so a holiday added after the
book was given, or a last day moved or cleared, needs no repair. A book is
late from the day after it is due.

**Who sees what.** Books, copies, rules and every loan (`library_out()`) are
for whoever keeps the library. One child's books (`library_child_books()`) are
also for the family, the principal and the child's Class teacher today
(`library_child_readable()`). The books someone still has when their last day
is typed (`library_leaving_books()`) are for whoever records it: the office for
a child, the admin for staff. Everyone else is refused.

**No money.** Rahat counts no fine and no price of a lost book.

## Not built yet

- The Library department carrying the access, Library in the side menu, and
  every page, the line in the list before a last day included.
- Telling a family that a book is late, and fines: both wait for the owner's
  answer.
- Left out of the first size: reserving a book, families looking through the
  catalogue, barcode labels, buying books.
