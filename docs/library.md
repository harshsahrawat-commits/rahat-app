---
purpose: The Library as built, part by part. The school's books and copies, the school's own loan rules, who has which book until when, who sees it, the owner's decision, and what is not built yet
read_when: Changing library_books, library_copies, library_rules or library_loans, giving, renewing or taking back a book, the library module, the tick library.manage, or what a last day does to a library book
kind: living
verified: 2026-12-27 at 445b2c86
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
| `library_loans` | One copy with one child or one member of staff, open until returned or marked lost, then kept. `days_kept_late`: the days it was late, added up at each renewal and at the end. `renewed_on` and `due_before`: the day of each renewal and the day the book was due before it. `due_set_on`: the day the return date was last set, when it was typed, renewed or changed by hand (20261227210000). |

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

This part keeps the days a book was late; what they cost is part 3. What the family of a child who loses a book pays is part 7.

## Part 2: the Library page (20261226180000)

| Piece | What it does |
|---|---|
| Library in the side menu | A row after Fees, for whoever keeps the library and the admin while the module is on (`schools_i_keep_library()`, `app/[school]/menu-reach.ts`). The migration adds `/library` to the menu's places, so it is never suggested as a Quick link. |
| The Library department | Being in it carries `library.manage`, as Finance carries salaries, unless the admin unticks it for that person (`department_access_code()`; [departments](departments.md)). |
| Library (`app/[school]/library/page.tsx`) | One Find box for a child, a member of staff or a book. A person's card shows the books they have with each due day and how many were ever late, each with Return, Renew until a chosen day, the earlier day it came back, and Lost; then Give a book: by its number, typed or scanned, or by its title and author when it is not in the list, with the return date (the school's own days, or another day). A title already on the shelf is asked about once: which copy, or New copy, which adds one more and never takes one already in the list (`library_give_new_copy()`). A number typed in Find also finds the books whose title holds it, after the copy with that number. A book's card shows who has it. On the right the books that are out: Late first, or All. |

The page is only for whoever keeps the library (`libraryForPage()`,
`lib/library/reads.ts`). Due days and late days come from `library_out()` and
are never worked out on the page; it only proposes a return date. Whether a
person may have another book and which copies are offered (`lib/library/may-give.ts`)
are tested beside `library_issue()` on a real database. Each save (`app/actions/library.ts`) checks
that the copy or loan is this school's, calls the function in the table above,
and comes back with what happened or the refusal in words
(`lib/library/words.ts`). Mark lost also names the loan it was pressed for, so a page
left open never ends the loan of whoever has the copy now.

## Part 3: the late fee (20261224220000)

Each school's own (the owner, 22 December 2026): none, an amount a day with or
without the most a book can cost, or one amount a late book. Rahat fills in
none, and staff owe none.

| Piece | What it holds |
|---|---|
| `library_late_fee_rules` | A school's own late fee: `charged` (`none`, `day`, `book`), `amount`, `most`. |
| `library_loans.late_fee_charged`, `late_fee_amount`, `late_fee_most` | The terms a child's book was given on, because the family was told them: a later change is for books given after it. `late_from`: the day the loan was typed into Rahat, when the book was late already; the days before it are free. |
| `library_loans.told_due`, `told_before` | The return date the family was told when the book was given or last renewed, and beside each renewal the one told before it. |
| `library_late_fees` | What a late book cost, made when it comes back or is lost: the days, the amount, whether it was waived (who, when, why), and what the Library itself took of it (`taken`). |

Every calendar day after the return date the family was told counts
(`library_days_charged()`): a last day typed or a holiday opened afterwards adds
none, a day the school closes afterwards moves the first charged day on, and with
no most of its own a book never costs above ₹1,00,000. A late fee joins the child's fees as Rahat's own
head, "Library late fee", in the month the book came back, when the session has
a fee plan and the school uses Fees (never counted on the fee certificate for
income tax, and Accounts has nothing to mark): the family pays it there with the rest,
and `library_late_fee_paid()` refuses (`library_fee_in_fees`). At a school
without Fees, or once that session is no longer the current one (Fees takes
money only for the current one), the Library marks what is left of it paid. `library_waive_late_fee()` needs a
reason and refuses one that is settled, partly paid, or that the family says it
has paid (`waiting`, until Accounts confirms). `library_child_late_fees()` is
read by the same people as the child's books. A child who owes a late fee may
still borrow while no book is out; with one out, part 5.

| On the screens | What it does |
|---|---|
| Loan rules, Late fee | None, Each day with At most, or Each book. Saved with the loan rules in one Save; books already out keep the late fee they were given on. |
| Library, a child's card | What the child owes in late fees beside the books they have, what each late book comes to so far, and before Give what a late book would cost. Each late fee still owed has Waive, with its reason, and Paid, with one step to confirm; a fee paid with the school fees shows no Paid, and one partly paid or waiting for Accounts no Waive. |
| Fee plan | The Library's head is left out of the page (`readFeePlan()`): it has no amounts to type. |

## Part 4: loan rules, and the lists before a last day

| Piece | What it does |
|---|---|
| Loan rules (`app/[school]/library/rules/page.tsx`) | A row for Staff, one for Children in every Class, and one for each Class: Days, Books and Renewals. One Save keeps every row, and a mistake in any row saves none. A Class left empty follows the row for every Class. Rahat fills in none: with no row there is no limit, and the return date is set by hand. |
| The lists before a last day | The office typing a child's last day, and the admin typing a member of staff's, see each library book the person still has, with its number and the day it will be due once that day is saved (`lib/library/leaving.ts`, asking `library_leaving_books()`). Like the rest of the list it warns and stops nothing ([leaving](leaving.md)). |

## Part 5: the Books page

| Piece | What it does |
|---|---|
| Books (`app/[school]/library/books/page.tsx`) | Finds a title by its words, its author or a copy's number, 50 at a time. The title opened is corrected there, and so is each copy's number and whether it is for reference. A copy given before it had a number shows so, and takes its number there. |
| Add book, Add copies | By hand, through `library_add_books()`, which the sheet uses too: a number already in the library stays as it is. When one is refused, everything typed comes back with the reason, as it does when a title or a copy is corrected; only a list of numbers too long for the page's address (3,000 letters) has to be pasted again, and the refusal says so. |
| One way of writing a title | `libraryWords()` (`lib/library/words-kept.ts`) writes a book's words one way however they came in, so a Hindi title typed with ज़ as one character or as two is one title. |
| Withdraw, Restore, Lost, Found | `library_mark_copy()`. No book and no copy is ever deleted, so who had it is kept; a copy that is out is taken back on the Library page first. |

## Part 6: a late fee and a book out (20261227070000)

A child who has a book out and a late fee to pay gets no other book unless the
librarian makes an exception (the owner, 26 December 2026). Aarav (Class 6-B)
owes ₹7 for a book he brought back late and still has another: Give is refused
with the reason, and the page that opens shows Allow beside that same book. Mrs
Joshi (Librarian) presses it, and the book on his card says "Allowed by Mrs
Joshi". Meera, who brought every book back and still owes, may borrow.

| Piece | What it does |
|---|---|
| `library_late_fee_unpaid()` | A late fee still asked for, or one running now on a late book still out. One waived, paid, or that the family says it has paid (`waiting`) holds nothing up. Staff pay none, so none is asked of them. |
| `library_issue()`, `library_give_by_title()`, `library_give_new_copy()` | Refuse such a child with a book out (`library_late_fee`) unless `p_allow` is true. The number of books the school allows comes first: Allow never goes past it. |
| `library_loans.allowed_by` | Who allowed it; empty when nothing stood against the child, even if `p_allow` was sent. |
| Library, a child's card | Says before Give that another book needs the librarian's word (`needsAllow()`, compared with the database in the tenant-isolation suite). Allow is a form of its own with nothing to type, so Enter after a scanned number never presses it. |

## Part 7: a lost book's MRP (20261227150000)

A child who loses a book pays its MRP, on top of any late fee up to that day; a
member of staff pays nothing (the owner, 26 December 2026). Aarav (Class 6-B)
loses Godaan 4 days late: his family owes its MRP, ₹150, and the late fee, ₹4,
each on its own line.

| Piece | What it does |
|---|---|
| `library_books.mrp` | The price printed on the book, in rupees, or empty until someone gives it: on the Books page, in the school's sheet (`library_add_books()` keeps the highest of a title's lines, and gives it to a title that had none), or by the librarian as she marks a copy lost. |
| `library_mark_copy(p_copy, p_standing, p_mrp)` | Lost, for a child's loan, charges `p_mrp`, or the book's own MRP when none is given. 0, or none anywhere, charges nothing. A typed MRP is kept on a book that had none. |
| `library_lost_charges` | One line a lost loan: the amount, whether it was waived (who, when, why), what the Library itself took of it (`taken`), `found_at`, when the book was found afterwards, and `held`, the family's money it held then, which only ever falls. |
| Rahat's own fee head "Lost library book" | Beside "Library late fee", in the month the book was lost: paid, waived and refused by the same functions and the same rules (part 3). `library_charges_of()` holds the two together, and `library_child_late_fees()` says which a line is (`kind`). |
| Found, when none of the family's money is for it | The charge goes: waived, with the reason "The book was found". A payment Rahat had put on it goes to the other books lost that month. |
| Found, once it is paid, partly paid, or the family says it has paid | The family is asked for no more. What they paid stays in their fees, and the school settles it with them; if that payment is cancelled or never confirmed, the line goes by itself (`library_lost_due()`, `library_lost_hold()`). Nothing paid later counts for a found book, so a page left open cannot pay the rest of it. |
| The librarian's word (part 6) | A late fee asks for it; an MRP still owed does not. |

| On the screens | What it does |
|---|---|
| Library, More, Mark lost | For a child's book, MRP, filled from the book when it has one, and needed: 0 charges nothing. For a member of staff there is no box. |
| Library, a child's card | "Lost on 5 Jan 2027, to be paid at its MRP" beside the late fees, under To pay, with the same Waive and Paid. |
| Library and Books, Found | The line after it says that the family no longer pays, or that the school settles it with them (`readFoundCharge()`). |

A later migration that writes `fee_months_of()` again must keep both of the
Library's heads in it.

## Part 8: Upload sheet

On Books, whoever keeps the library chooses the sheet the library already
keeps, Excel or CSV, one row for each copy. Check says what each column was
read as, which can be changed, how many copies are new, how many titles take an
MRP they did not have, and which rows must be fixed, by their number in the
sheet (`lib/library/sheet.ts`). Nothing is saved until no row is left to fix;
Save then adds every copy or none (`app/actions/library-sheet.ts`,
`library_add_books()`), reading the file again by the same rules.

| In the sheet | What Rahat does |
|---|---|
| Its size | At most 10,000 rows and 2 MB, so that the save ends well within the 8 seconds a signed-in person's call may last; one too long to read to its end is refused. Only a workbook's first tab is read, and Check says how many others were not. |
| MRP | Read from a column headed MRP or Printed price, never by itself from "Price" or "Cost", which may be what the school paid after a discount; the Library can choose that column. "₹199", "Rs. 199/-" and "1,250.50" are read; empty, a dash or 0 is no MRP; anything else is a row to fix. |
| The same sheet again, with prices | Adds no copy, gives an MRP to each title that had none, and changes no MRP the library has. |
| A number Excel has cut short (9.78813E+12) | A row to fix, because the copy's real number is no longer in the sheet. |
| Words of question marks (?????) | A row to fix: Excel's plain CSV writes one for each Hindi letter. Rahat asks for the Excel file or a CSV UTF-8. |
| The headings repeated on a later page | Skipped. |
| A copy given before the sheet was uploaded | Takes its number from the sheet when it can be no other copy, and its title the sheet's MRP. Check says how many copies this may be, and Save how many it was. |

The file itself is never stored, and no AI model reads it.

## Part 9: what the family is told

In "For your information", for every child they have confirmed
(`lib/waiting/library-items.ts`, read by `GET /api/parent/waiting`). A line can
be cleared, stays 30 days, and asks for nothing else.

| When | What the line says |
|---|---|
| A book is given | The book, the return date, and the school's own late fee, with what it already comes to when a late book was renewed. A school with no late fee sends it without money. |
| It is renewed, or its return date is changed by hand | The new return date and the late fee, on the day it was set (`library_loans.due_set_on`), also when the first line was cleared or had gone |
| The day after it was due | It is late, the day it was due, and what the late fee comes to so far, or what it is while nothing is charged yet |
| A week after that, if it is still out | The same once more, in place of the first. There is no third. |

A book shows one line at a time, and none once it is back or lost. A book
renewed and late again is told again. A book given before Rahat is told from
the day it was typed in, never from an earlier day. A return day the school
makes a holiday moves the day in the line; a line already cleared stays
cleared, because nobody set a new date.

## Part 10: what the family and the child's page show

| Piece | What it does |
|---|---|
| Library in the family's menu (`app/parent/FamilyLibrary.tsx`) | Shown once a child's school keeps its library in Rahat. For each such child: the books they have now, each copy's number, the day it is due, how late it is, and the school's late fee (what it would be, or what it comes to so far); then To pay: the late fees for books already back and the MRP of a book the child lost, and where to pay, with the school fees or at the library. Read from `GET /api/parent/children/[studentId]/books`. |
| Library books on the child's page (`app/[school]/students/[studentId]/ChildBooks.tsx`) | The same books, for whoever keeps the library, the principal, the admin and the child's Class teacher today; left out when there is none. No money is shown here. |

Both ask `library_child_books()`, which refuses everyone else. Nothing can be
changed on either.

## Part 11: the photo of a book

On a person's card, Photo above Title and Author opens the camera
(`app/[school]/library/BookPhoto.tsx`). Take sends one picture, and Rahat fills
in the title, in the language the book prints it in, and the author. The person
at the library checks both, may change them, and presses Give; nothing is saved
before that. Where there is no camera, a photo is chosen instead. When the
photo can't be read, Rahat says so and the title is typed, and everything else
works the same. An author typed for the same book stays when the photo shows
none; another book's author is taken away.

| Piece | What it does |
|---|---|
| `POST /api/library/photo` (`app/api/library/photo/route.ts`) | Only whoever keeps the library, at most 60 photos in ten minutes each. The photo is never stored. The ledger keeps that a photo was read, by which model and at what size, not the words. Closing the box stops the reading, and Give never waits for one. |
| `lib/library/photo-reader.ts` | One Claude call that may write only what it reads in the photo, never what it knows of the book. The model is `BOOK_PHOTO_MODEL` (`lib/ai-models.ts`), proposed until the owner has chosen from the comparison. |
| `npm run bookphotos:read` | The comparison, by hand and paid: made-up covers in English and in Hindi, tilted, dim, shiny or partly behind a thumb, each read by Haiku 5.5, Sonnet 5.5 and Opus 5.5. It stops at US$2. Drawn covers have clean print, so the owner chooses the model from a larger test on real photos (26 December 2026). |

## Not built yet

- Left out of the first size: reserving a book, families looking through the
  catalogue, barcode labels, buying books.
