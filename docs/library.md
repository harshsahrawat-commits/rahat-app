---
purpose: The Library as built, part by part. The school's books and copies, the school's own loan rules, who has which book until when, who sees it, the owner's decision, and what is not built yet
read_when: Changing library_books, library_copies, library_rules or library_loans, giving, renewing or taking back a book, the library module, the tick library.manage, or what a last day does to a library book
kind: living
verified: 2026-12-26 at 336cf02b
---
# The Library

Mrs Joshi, the Librarian, gives the sheet her library already keeps, one line
for each copy with its accession number, or begins with no sheet and lets each
book join the list the first time it is given. From then on Rahat knows that copy
1041 of "The Blue Umbrella" is with Aarav (Class 6-B) until 18 January, that it
is late on the 19th, and that it is still with him when his last day is typed.

## The owner's decision

| When | Decision |
|---|---|
| 22 Dec 2026 | Build the Library now, in its first size: books and copies from the school's own sheet; issue, return and renew; an overdue list; parents see what is out; books still due show when a child leaves. |
| 22 Dec 2026, later | How giving a book works: the library teacher looks the child up and sees the books they have and what is owed; the book is kept from a photo of it; the return date is set in Rahat; the child's family is told of the book, the date and the late fee, which each school decides for itself. This part holds what that needs of the books and loans: a book outside the list, a return date set by hand, and how late each book came back. |

It follows decisions made for other work: a school's own rules are typed by the
school, never assumed (2 December 2026), and one child's books are seen by the
same people as the child's fees (2 December 2026).

## Part 1: books, copies, rules and loans (20261223210000)

| Piece | What it holds |
|---|---|
| Module `library` | Off for every school until the Rahat team switches it on. While off, nobody reads or writes a book. `library_on(s)`. |
| Tick `library.manage`, "Keep the library" | Held by the Library and laboratory kind and the admin; for the whole school only. `schools_i_keep_library()`: from the joining day, module on. |
| `library_books` | A title once for all its copies: the same title, author and ISBN is one book. |
| `library_copies` | One physical copy by the school's accession number, unique in the school, or with none until someone types it. `standing`: `shelf`, `lost` or `withdrawn`. A `reference_only` copy is never given out; other copies of the title may be. |
| `library_rules` | Days, books at once and renewals, for children and for staff. One Class's row wins over the row for every Class. No defaults: with no rule there is no limit, and the return date is set by hand. |
| `library_loans` | One copy with one child or one member of staff, open until returned or marked lost, then kept. `days_kept_late`: the days it was late, added up at each renewal and at the end. `renewed_on` and `due_before`: the day of each renewal and the day the book was due before it. |

| What the Library does | Function | What it refuses |
|---|---|---|
| Adds the sheet, all or none | `library_add_books()` | A line with no title or number, words too long, a number twice. A number already kept is left as it is, so the same sheet can be given again. A copy given before its number was typed takes the number, and its book the author and other words it lacks, when it is the title's one copy and the sheet has one new line for it; a lost one never does. A Reference mark is never taken away |
| Gives a copy, today or up to a year back, until a day it sets or the school's days | `library_issue()` | A return date before the book is given or over a year on; no return date where the school has no rule; a copy that is out, lost or withdrawn; a Reference copy; someone not at the school; a book over the limit |
| Gives a book by its title and author, in the list or not | `library_give_by_title()` | No title, or words too long; an accession number that is on another book; all that `library_issue()` refuses, and then nothing is added. A new number goes on the title's one copy when that has none and is on the shelf. With no number it gives a copy without one that is on the shelf before it adds another, and a book whose every copy is Reference is refused. An author missing here or in the list still finds the book when the list has the title only once; beside another author's it is a book of its own. Where the list has the title with an author and without, the Reference mark of the one it is counts |
| Renews until a day it sets, or from today by the school's days | `library_renew()` | More renewals than the school allows; someone who has left; a renewal that gives no extra day, so none is used up for nothing. A sooner day set by hand, from today on, corrects one set too far and is no renewal |
| Takes a copy back, today or on the earlier day it came back | `library_return()` | A loan that has ended; a day before it was given or after today |
| Marks a copy lost, withdrawn or back on the shelf | `library_mark_copy()` | Withdrawing a copy that is out. Lost ends the loan it is on |

**When a book is due.** The day the Library sets, or the day it was given plus
the school's days when it sets none, moved on
to the next day the child's own Class is open, since a Class may have its own
Saturdays and holidays; for staff, the next day the school is open
(`library_open_days()`). A child's Class is the one they are in on each day
tried (`library_class_on()`), so a move in a break counts, and a child with no
Section yet is in the Class they were admitted into; their loan rule follows
the same Class. For someone with a last day it is never later than
that day. A child already admitted again for after a last day is under the old
admission, with its Class and its last day, until the new one begins
(`library_admission_on()`). The loan keeps only the day set or given by the rule; the rest is worked out
each time it is read (`library_loans_out()`), so a holiday added after the
book was given, or a last day moved or cleared, needs no repair. A book is
late from the day after it is due. The days it was late are kept as they stood
when it was renewed or came back: a holiday added later does not change them. A book
typed later as back before a renewal is late only up to the day it came back.

**Who sees what.** Books, copies, rules, every loan (`library_out()`) and one
person before a book is given (`library_borrower()`: at the school or not, the
school's days and limit for them, how many of their books were late) are for
whoever keeps the library. One child's books (`library_child_books()`) are
also for the family, the principal and the child's Class teacher today
(`library_child_readable()`). The books someone still has when their last day
is typed (`library_leaving_books()`) are for whoever may admit that child
(everyone in the Office department, for every child; anyone else given
admissions, for the Classes they were given) and, for staff, the admin. Everyone else is refused.

**No money yet.** This part keeps the days; the school's late fee is a part of its own. Rahat counts no price of a lost book.

## Not built yet

- The Library department carrying the access, Library in the side menu, and
  every page, the line in the list before a last day included.
- The school's late fee, waiving one, and its line in Fees (20261224220000).
- The photo that fills in a book's title and author.
- Telling the family of a book given, with its return date and the late fee,
  then when it is late, and once more a week later (the owner, 22 December 2026).
- Left out of the first size: reserving a book, families looking through the
  catalogue, barcode labels, buying books.
