---
purpose: Fees as built, part by part. The school's fee plan by head, what each child owes month by month, payments and their receipts, the yearly fee certificate for income tax, who sees a child's fees, the fees module and the tick "Keep fees", the owner's decisions, and what is not built yet
read_when: Changing fee_plans, fee_heads, fee_rates, fee_concessions, a child's fee choices or concessions, fee_payments, a fee receipt or how it prints, Record payment, the school's ways to pay (fee_pay_settings), a family's "I've paid" (fee_pay_claims), Online payments, Payments to confirm, Fees not paid or the principal's fees tile, fee_child_months() or fee_school_months(), the fee certificate for income tax (fee_tax_certificates, fees_make_tax_certificate(), which heads count), the tick fees.manage, the parent fee endpoints, or any fees screen
kind: living
verified: 2026-12-26 at 4428835
---
# Fees

Mr Arun, the school's accountant, types the school's fee plan once, head by
head: tuition ₹5,000 a month for Class 4, due on the 10th; transport by bus
band, not in June; a 10% sibling and a 50% staff-child concession. Rahat then
knows what Kabir owes each month, head by head, and so do his family, his
Class teacher and the principal.

## The owner's decisions

| When | Decision |
|---|---|
| 30 Nov 2026 | Rahat keeps the school's fee book, broken down by head as on a fee receipt. Rahat never invents a fee: the school types its own (CBSE Affiliation Bye-Laws 7.2, 7.3). |
| 2 Dec 2026 | Fee heads, concessions and how concessions combine are the school's own settings, asked at onboarding; never assumed. |
| 2 Dec 2026 | A child's fees are seen by the family, Accounts, the admin, the child's own Class teacher and the principal (any child). |
| 5 Dec 2026 (audit F-020 a) | Families pay the school directly, by UPI QR or bank transfer to the school's own account; no payment company; the receipt follows Accounts' confirmation. |
| 21 Dec 2026 | Fees are a must-have for a school's first day (core: plan, payment with receipt, who has not paid with the principal's tile), and the UPI QR backend is built now, so onboarding a school needs only its QR. |
| 30 Nov 2026 (B7), asked for again on 22 Dec | In April a family downloads a certificate of the tuition fees it paid from April to March, for its income tax, with a number and a check code. |
| 22 Dec 2026 | Only the admin sets up or changes the school's QR, and its bank details with it, so nobody in Accounts can put their own UPI ID in its place. Every change is kept with what it was, and the principal is told. Accounts still sees them and confirms each payment. |
| Fixed | A leaving child owes fees only up to the month they leave (CBSE Bye-Laws 7.4). |

## Part 1: the plan and what each child owes (20261222010000)

| Piece | What it holds |
|---|---|
| Module `fees` | Off for every school until the Rahat team switches it on (`school_modules`). While off, nobody reads or writes a fee. `fees_on(s)`. |
| Tick `fees.manage`, "Keep fees" | Held by the Accounts kind and the admin; given or taken for the whole school only (`staff_abilities_fees_whole_school`). `schools_i_keep_fees()`: from the joining day, module on. |
| `fee_plans` | One a session; `concessions_combine` is `larger` (the largest counts) or `add` (added up, never past 100%), with no default. |
| `fee_heads` | Name, `charged_by` (`class`: every child by their Class's amount; `choice`: only children on one of its choices, such as a bus band; `library`: Rahat's own "Library late fee", added to a plan by itself with the first late fee of its session and changed by nobody, `fees_head_library`, `docs/library.md`), the calendar `months` it is charged (4 = April), `due_day` (1 to 28). |
| `fee_rates` | The amounts: one per Class for a head charged by Class (no row, no charge); one per choice for a head charged by choice, for every Class or one Class (the Class's own wins). |
| `fee_concessions`, `fee_concession_heads` | A percentage, and the heads it reduces. |
| `fee_child_choices`, `fee_child_concessions` | A child on a choice, or given a concession, from the first of a month until a month (or open). One choice of a head a month. A choice needs an amount for the child's Class (for every Class, or the Class of the place held in the plan's session), and while a child is on it the last such amount cannot be removed, renamed or moved to another Class (`fee_choice_priced()`, hint `fees_choice_in_use`). |

`fee_child_months(school, child, session)` gives a child's lines, month by
month and head by head: amount, concession, due, due date. A month counts from
the month of admission to the month of the last day, except a library late fee,
in the month the book came back, while the child holds a place in a Section of
that session (the place that month decides the Class).
`fee_school_months(school, session)` gives every child's monthly total, for
whoever keeps fees and the principal. Both refuse anyone else with
`fees_not_yours`.

| Who | Plan | A child's fees |
|---|---|---|
| Accounts, the admin (keep fees) | read, write | read, write choices and concessions, record and cancel payments |
| Principal | read | read any child |
| The child's Class teacher today | none | read |
| The child's family | none | read (through `fee_child_months()`) |
| Anyone else, another school | none | none |

A plan's amounts can be changed during the session, and what each child owes
follows. A payment's lines keep their own copy of each head's name and
amount (part 3), so a receipt never changes.

## Part 2: Accounts' fee pages and Fees in the menu (20261222030000)

| Piece | What it does |
|---|---|
| Fees in the side menu | A row after Salaries, for whoever keeps fees and the admin while the module is on (`schools_i_keep_fees()`, `app/[school]/menu-reach.ts`); it opens Fees. Migration `20261222030000_fees_in_the_menu.sql` adds `/fees` to the menu's places, so a nightly summary never suggests it as a Quick link. |
| Fees (`app/[school]/fees/page.tsx`) | Each Class and Section of the current session with what its children owe this month, so far and for the whole session: the sums of `fee_school_months()`, a child counted in the Section they are in today (`lib/fees/totals.ts`), and "Paid so far" (part 8). |
| A Section's fees | Its children today in roll order, each with the same amounts, each opening the child. |
| A child's fees | `fee_child_months()` month by month and head by head; the child's choices (a bus band from a month, until a month or open) and concessions, added and removed (`app/actions/fees-child.ts`). |
| Fee plan (`app/[school]/fees/plan/page.tsx`) | Start the current session's plan (Larger counts or Add up), add and remove heads (Class or Choice, months, due day; the months are listed from the month the school's session starts, never assumed to be April), save a head's amount for each Class, add and remove a choice with its amount, add and remove a concession with the heads it reduces, and mark which heads count for income tax (part 9) (`app/actions/fees-plan.ts`). |

Every page is for whoever keeps fees and the admin (`lib/fees/reads.ts`,
`feesForPage()`); every save runs through the person's own client, so the
fee tables' write rules decide, and comes back with "Saved." or the refusal
in words (`lib/fees/words.ts`). Each form is a `SaveForm`
(`components/app/SaveForm.tsx`), which opens the saved page as a full page
load: Next.js 15.5 can leave a long page unredrawn after a save (#252), so
any page whose saves send it back to itself uses it until the move to
Next.js 16.

## Part 3: payments and receipts (20261222100000)

On 21 December Mr Arun records Sunita Mehta's ₹21,000 cheque for Kabir's
October to December. Rahat numbers the receipt NGPS/FR/2026-27/0001, head by
head and month by month, and the family has it in Documents once it is
printed. When the bank returns the cheque, Mr Arun marks it returned: Rahat
numbers a cancellation, NGPS/FC/2026-27/0001, which replaces the receipt, so
the receipt reads "Replaced by" it for staff, the family and the check page,
and is never erased. Those months are owed again.

| Piece | What it holds |
|---|---|
| `fee_payments` | A payment for a child and session: the day received (today or up to a year before), the way (`cash`, `cheque`, `demand_draft`, `upi`, `bank_transfer`, `card`), its reference (needed but for cash and card), who paid ("Received from"), the amount, its receipt, and its standing: `received`, `returned` (the bank returned it; never cash) or `cancelled` (recorded in error, with the reason), with the cancellation. Never deleted; it changes standing once. |
| `fee_payment_lines` | What it pays: one head and month each, with its own copy of the head's name and the amount. Write-once. A head something was paid against stays in the plan (`fees_head_paid`). |
| Kinds `fee_receipt` (FR) and `fee_cancellation` (FC) | Issued documents Rahat numbers itself (`fees_issue_start()`), as the transfer package's two are; `documents_kind_code()` and `start_issue()` still refuse them. About a child, from no Workspace document. |

| Function | Who | What it does |
|---|---|---|
| `fees_record_payment()` | whoever keeps fees | Records a payment and numbers its receipt. Each line is a head and month the child owes, never more than is still owed after the payments that stand (`fees_pay_too_much`); one payment for a child at a time. |
| `fees_cancel_payment()` | whoever keeps fees | Marks a standing payment returned or cancelled and numbers its cancellation, which replaces the receipt. |
| `fees_print_again()` | whoever keeps fees | A receipt or cancellation whose printing failed, ten minutes on, gets a new number; the failed one stays spent, never valid: `fees_receipt_data()` no longer prints it and a trigger (`issued_documents_fees_current`) refuses to file it late (`fees_print_not_due`). |
| `fees_receipt_data()`, `fees_issue_shown()` | Rahat's server | What a receipt or cancellation prints (the school, the child's name, admission number and Class and Section, the payment and its lines); showing it to the family as soon as it is printed. |
| `fee_child_months()`, `fee_school_months()` | as part 1 | Also "paid": what stands paid of each line or month. A line paid that is no longer owed (Kabir's bus band ended after his December bus fee was paid) still shows, paid, with nothing due. |

Who reads a payment, its lines, its receipt and cancellation: whoever may see
the child's fees (`fee_child_readable()`, part 1), and no other member of
staff. A receipt is not read by everyone who sees the child's details, as a
report card is: the office and Kabir's English teacher see neither. The
family reads them in Documents (`parent_child_documents()`) and keeps them
there even if the school switches fees off, as a paper receipt stays theirs.

## Part 4: recording a payment and its printed receipt

On Kabir's fees page (`/<school>/fees/children/<child>`) Mr Arun sees each
month's lines with what is due and what stands paid, and Record payment
lists what is still owed, month by month: he ticks October to December (a
month's tick ticks its heads), each amount starting at what is still owed,
watches the total reach ₹21,000, and gives the day, the way, the cheque's
number and who paid. The database decides everything
(`fees_record_payment()`); the form (`lib/fees/payment-form.ts`) only says a
mistake in plain words first, and the button ignores a second press. For a
leaving child the page also says "Last day at school: 15 January 2027. Still
owed up to then: ₹7,000 for Dec 2026." (or "Nothing is owed up to then."), the
same sum the Leaving part of the child's record shows the office
(`readLeaverOwed()`, audit d55; drawn by `LeavingLine`).

Then Rahat's server prints the receipt (`lib/fees/receipts.ts`): it reads
what the receipt holds (`fees_receipt_data()`), lays it out
(`lib/fees/receipt-page.ts`: the lines month by month, the total in figures
and in words the Indian way, the way and reference, who received it), prints
it in the school's look with the check strip (`printIssue()`), files it
(`finish_issue()`) and shows it to the family (`fees_issue_shown()`), as the
transfer package's clock does. A receipt whose printing fails stays numbered
and unprinted, the payment stands, and Payments offers Print again ten
minutes on, under a new number. A receipt or cancellation that is printed
but that the family could not be shown (three tries failed) gets Show family
beside it under Payments: whoever keeps fees presses it, Rahat's server checks
that it is a printed fee receipt or cancellation of this child at this school
(`app/actions/fees-payment.ts`) and shows it (`fees_issue_shown()`). Without
it the family would never see that receipt, because Print again refuses a
printed one and the documents' own Show family takes no fee kinds.

Payments lists the session's payments, the newest first, each with its
receipt to download, its standing, and, while it stands, Returned (not for
cash: the bank returned it) and Cancel (recorded in error, with the reason),
which print the cancellation the same way. Removing a fee head something was
paid against is refused on the Fee plan page in words (`fees_head_paid`).
The tick "Keep fees" no longer says payments are not built.

## Part 5: paying the school directly (20261222120000)

Mrs Rao, the admin, uploads a picture of NextGen's own UPI QR once: it is a `upi://pay`
link holding the school's UPI ID (`pa`), its name (`pn`) and, for a bank's
merchant QR, a merchant code (`mc`) (NPCI UPI Linking Specification 1.6).
Rahat keeps those three fields, never the picture, and the school's bank
account for transfers, and she switches each way on or off; only she may
(20261223020000). Each change is kept, what it was and what it became, and
Mrs Kapoor, the principal, is told of it. Sunita taps
Pay ₹7,000 for Kabir's December: her QR carries the school's UPI ID, ₹7,000
and the note NG4127-DEC (Kabir's admission number and the month), or she
sees the account and IFSC and types the same note in the transfer. Then she
types the bank's reference her app shows (the UTR) and taps "I've paid".
December now waits for the school to confirm, and no receipt exists. When Mr
Arun finds the money in the school's bank he confirms it: the payment is
recorded as in part 3 and its receipt printed. If he cannot find it, he
marks it Not received: Sunita is told, December is owed again, and no
receipt is ever made for it.

| Piece | What it holds |
|---|---|
| `fee_pay_settings` | One row a school: UPI on or off with its UPI ID, name and merchant code (a QR's 0000 is kept as none, so a merchant code means a merchant QR), and bank transfer on or off with the holder, account number (9 to 18 digits), IFSC and bank. A way switched off keeps what was typed. Neither on: families pay at the window. Read and written only through its two functions. |
| `fee_pay_claims` | A family's "I've paid": the way (`upi` or `bank_transfer`), the bank's reference (UTR, 6 to 30 letters and digits, kept in capitals without spaces), the note it carried, the day (today or the 30 days before), the amount, who said so and their name, and its standing: `waiting`, `confirmed` (with its payment) or `not_received` (with Accounts' note for the family, if any). One UTR is one payment: it is refused while a claim with it waits or a payment with it stands, recorded at the window or confirmed (`fees_claim_used`), except by the same person for another of their children, so one transfer for Kabir and his sister is two claims; a claim not received, or a payment since returned or cancelled, frees it. A confirmed claim keeps reading confirmed; its payment says whether it still stands. Never deleted; it changes standing once. |
| `fee_pay_claim_lines` | What it pays: one head and month each, with its own copy of the head's name. Write-once. A head claimed against stays in the plan (`fees_head_paid`). |
| `fee_pay_ways_changes` | Each change to `fee_pay_settings` (20261223020000): who made it (sign-in and staff row), when, and the nine fields before (null for the school's first) and after. Written only by `fees_set_pay_ways()`; read by the admin and the principal while fees are on; never changed or erased (`fees_ways_change_kept`). The ledger's `fees.pay_ways_set` names only the fields that changed, because every member of staff reads it. |

| Function | Who | What it does |
|---|---|---|
| `fees_set_pay_ways()` | the admin only, while fees are on (20261223020000; `fees_not_yours` for anyone else, Accounts included) | Sets the two ways and their details; a way switched on needs them (`fees_upi_id`, `fees_upi_name`, `fees_upi_code`, `fees_bank_holder`, `fees_bank_account`, `fees_bank_ifsc`, `fees_bank_name`). Keeps each change in `fee_pay_ways_changes`; a Save that changes nothing (no row counts as both ways off and empty) keeps nothing. Two Saves at once take turns on the school's own lock, so even two first Saves each see what the other left. |
| `fees_pay_ways()` | whoever keeps fees, the principal; whoever may see the given child's fees | Always one row. A family sees a way switched on with its details, and a way switched off with none. |
| `fees_child_session()` | whoever may see the child's fees | The school's current session, whose fees a family sees and pays: a family cannot read the schools table. |
| `fees_pay_note()` | whoever may see the child's fees | The note for the months paid: the admission number without spaces and each unbroken run of months, NG4127-DEC, NG4127-OCT-DEC (October to December) or NG4127-OCT+DEC (October and December); a child with no admission number yet is named by the start of their record's id. |
| `fees_claim_payment()` | the child's own family | "I've paid": only by a way switched on (`fees_pay_off`, `fees_pay_way`), each line a head and month owed and never more than is still owed after the payments that stand and the claims waiting (`fees_pay_too_much`). |
| `fees_confirm_claim()` | whoever keeps fees | Records the payment with the claim's way, UTR, payer and lines through `fees_record_payment()`, on the day the money reached the school (the family's day if none is given), numbers its receipt and confirms the claim. Months paid another way meanwhile refuse it (`fees_pay_too_much`): Accounts marks it Not received instead. |
| `fees_claim_not_received()` | whoever keeps fees | Marks a waiting claim not received, with a note for the family if given. |
| `fee_child_months()`, `fee_school_months()` | as part 1 | Also "waiting": what a family said it paid that waits for the school to confirm. |
| `fee_family_links()` | whoever keeps fees, the principal | Which child shares a guardian with which (a link the parent denied left out), as two ids, so "Fees not paid" and the principal's tile count families (part 8). Neither reads the links themselves. |
| `fee_leavers()` | whoever keeps fees | Each leaving child and their last day, and nothing else of the leaving: the day the office recorded on the child's newest admission, else the day an open family notice names (`transfer_last_day()`), from the first day of the current session on, and never a child whose every admission was entered in error, whose family's notice stays open (audit d55; `20261224160000`). Accounts reads neither the admission nor the notice. |

Who reads a claim and its lines: whoever may see the child's fees, as a
payment. Only the child's own family claims; only whoever keeps fees
confirms one or marks it not received.

## Part 6: the family's Fees page

Sunita opens Fees in the parent side menu, which shows it only once a child's
school keeps fees in Rahat (`fees` on each child of GET /api/parent/children,
from `fees_on()`; check 10). Kabir's months are listed oldest first, each
with its due day and "Owed ₹7,000", "Waiting for the school to confirm" or
"Paid"; opening a month shows its heads. Where the school takes UPI or a bank
transfer and something is owed, "Pay ₹7,000" (what is owed of the months
already due) or "Pay ahead" opens the pay panel; with neither way on there is
no "Pay" (check 8).

The panel ticks the months already due, adds them up and asks
`fees_pay_note()` for the note (NG4127-DEC). Before the family pays, "What
you pay" shows the ticked months head by head: each head's charge, the
concession taken off, what already stands paid or waits, and what this
payment pays, adding up to the total (`payBreakdown()`; Harsh, 22 December
2026). A month with a concession also shows each head's charge and
concession when opened. For UPI it draws the school's
QR in the browser from a `upi://pay` link (`lib/fees/upi.ts`, NPCI's UPI
linking fields: `pa`, `pn`, `mc` and `tr` for a merchant QR, `am`, `cu=INR`,
`tn`), with "Open app" for a phone; for a bank transfer it shows the account
and the note to write in the remarks. "I've paid" sends the bank reference
and the day; the server works out the lines from what is still owed of the
chosen months (`claimLines()` in `lib/parent/fees.ts`) and calls
`fees_claim_payment()`, whose refusals reach the family in words
(`CLAIM_REFUSALS`). "Your payments" lists each claim, waiting, confirmed or
not received with the school's note.

| Endpoint | What it does |
|---|---|
| GET `/api/parent/children/[studentId]/fees` | `{ today, fees }`: the session, months and heads, the ways to pay that are on, and the claims; `fees: null` when the school takes fees at the office |
| GET `.../fees/note?months=` | The note for those months, from `fees_pay_note()` |
| GET, POST `.../fees/tax` | The child's tax years with where each stands; POST `{ year }` makes that year's certificate, or gives back the one that is still right (part 9) |
| POST `.../fees/claim` | `{ way, reference, paidOn, months, amount }`: the family's "I've paid"; refused when the months no longer come to `amount` (another guardian paid one meanwhile), so a claim never records less than was paid, or when they carry more than 60 heads-and-months |

They follow the other parent endpoints (`resolveApiSession`, a rate limit, a
child that isn't the caller's is a 404) and read through RLS only, so Android
and iOS can use them as they are. The child must be one
`parent_children_display()` names (`readOwnChild()` in
`lib/parent/fees-read.ts`): Accounts, the principal and the Class teacher
also read the child's fees through RLS, but they are not the family, so they
get the same 404 as a stranger.

## Part 7: Online payments and Payments to confirm

Fees opens **Online payments** (`/[school]/fees/ways`, the ways families may pay) and **To confirm**
(`/[school]/fees/to-confirm`, with how many wait). On Online payments, Mrs
Rao, the admin, ticks Accept UPI and picks the school's own UPI QR picture: the browser reads it
with jsQR (`lib/fees/read-qr.ts`; nothing is uploaded) and
`upiPayeeFrom()` (`lib/fees/upi.ts`) takes the UPI ID, name and any
merchant code from its `upi://pay` link, which stay editable for a code
Rahat can't read (a BharatQR in another format, say). Bank transfer takes
the account. Save calls `fees_set_pay_ways()` (`app/actions/fees-ways.ts`).
Mr Arun, who keeps fees, sees the same page without the form: the ways as
they stand, and that only the admin changes them. The admin and Mrs Kapoor,
the principal, also see **Changes**, every change with what it was and what
it became (`lib/fees/ways-changes.ts`, read in `lib/fees/ways-changes-read.ts`),
and each change someone else made reaches them in For your information,
"Mrs Rao changed the school's UPI details · UPI ID: nextgen.school@okaxis →
nextgen@hdfcbank", which opens Changes (`app/[school]/information.ts`).

Payments to confirm lists every claim still waiting, oldest first
(`lib/fees/claims-read.ts`), with the child, who paid, the months, the
reference and the note to look for in the bank statement. **Confirm** calls
`fees_confirm_claim()` on the day the money reached the bank (empty: the
family's day) and prints the receipt as Record payment does
(`app/actions/fees-claims.ts`, `lib/fees/receipts.ts`), so the family sees
it in Documents (check 6). **Not received** calls
`fees_claim_not_received()` with an optional note: the months are owed
again, no receipt is made, and the family is told in For your information
(`lib/waiting/fee-claim-items.ts`, read by GET /api/parent/waiting) and on
Fees (check 7).

## Part 8: Fees not paid and the principal's tile

On 11 December Mr Arun opens "Not paid" on Fees and sees every family that
still owes for a month whose due day has passed, the longest late first; the
principal reads "₹38.2 lakh of ₹41 lakh paid of what has fallen due, 46
families late" on the home page (the office and Accounts plan, B5; the plan's
check 9). It reads `fee_school_months()` and `fee_family_links()` (part 5),
and `fee_leavers()` for who is leaving (part 5, audit d55).

| Rule | Where |
|---|---|
| A month is late once its due day has passed (December, due on the 10th, is late on the 11th) and part of it is still owed. | `lib/fees/not-paid.ts` |
| Brothers and sisters are one family: children who share a guardian, directly or through a brother or sister. A link the parent denied joins nobody (`fee_family_links()`). A child with no guardian on record is a family alone. | `lib/fees/not-paid.ts`, part 5 |
| A family whose late months are all covered by an "I've paid" waiting for Accounts is shown apart under "Waiting for you to confirm", never as late; a family late for more shows what also waits. | `lib/fees/not-paid.ts` |
| The tile adds up everything whose due day has come this session and what stands paid of it (confirmed payments only, never an "I've paid" still waiting, and never more of a month than was due), and counts the late families. Numbers only, never a family or a child. | `lib/fees/not-paid-read.ts` |
| On the tile, lakh and crore are written to one decimal, what is paid rounded down and what has fallen due rounded up, so a school still owed never reads as paid in full (₹38,20,000 of ₹38,29,000 reads "₹38.2 lakh of ₹38.3 lakh"), and once everything due is paid both are written alike. | `tileRupees()` in `lib/fees/not-paid.ts` |
| Each late child shows under the Section they are in today; a move recorded ahead counts from its first day, as on the Fees pages. | `lib/fees/not-paid-read.ts` |
| A leaving child carries "Last day 15 January 2027" beside their name, so Accounts follows up before the family goes; never why or who told it. | `readFeeLeavers()` in `lib/fees/reads.ts`, `fee_leavers()`, drawn by `LateChildren` |
| The tile shows for the principal (the Principal kind, with the fees module on) and the admin (who keeps fees), once the session charges anything. A failed read says so on the tile. | `readFeesTile()` |
| Fees by Class and a Section's children also show "Paid so far": what stands paid of the months up to this one. | `lib/fees/totals.ts` |

| Screen | What it does |
|---|---|
| Fees not paid (`app/[school]/fees/not-paid/page.tsx`) | The late families, each child opening their own fees, with the months ("Oct to Dec 2026"), since when and how many days, and what is still owed; then the families waiting for Accounts to confirm, with "To confirm". For whoever keeps fees and the admin (`feesForPage()`). |
| Home page, "Fees" tile (`app/[school]/page.tsx`) | For the principal and the admin. |

Reminders to late families are not built yet (below).

## Part 9: the yearly fee certificate for income tax (20261222230000)

In April Sunita Mehta needs a certificate of the tuition fees she paid for
Kabir from 1 April to 31 March. Rahat adds up his receipts and numbers it
NGPS/FT/2026-27/0001. Sunita presses Get certificate on Fees and downloads
it there or from Kabir's Documents; Mr Arun makes the same one from Kabir's
fees page for a parent at the window.

| Rule | Where |
|---|---|
| Only tuition paid to a school in India for a child's full-time education may be claimed, never a development fee, a donation or a payment like them: [section 123 with Schedule XV, paragraph 1(q)](https://www.incometaxindia.gov.in/w/schedule-xv-3), of the Income-tax Act, 2025, for payments from 1 April 2026, and [section 80C(2)(xvii)](https://www.incometaxindia.gov.in/w/section-80c-59) of the Income-tax Act, 1961, for those up to 31 March 2026. The printed page names the law of its own year. | checked 22 December 2026 |
| The school says of each fee head whether it counts (`fee_heads.counts_for_tax`), empty until it does. While a head that was paid has no answer there is no certificate for that year (`fees_tax_heads`). | `fees_tax_state_of()` |
| A payment counts in the year it was received, whichever month's fee it pays: April's tuition paid on 28 March is on the year ending that March. | `fees_tax_lines_of()` |
| While the year runs, a certificate counts to the day it is made; once the year is over it counts to 31 March, so one made earlier is made again in full. | `fees_tax_state_of()` |
| Asked for twice, it is the same certificate and number. After another payment, a returned cheque, a head's changed answer, a corrected name or a receipt printed again under a new number, the next one has a new number and replaces the last printed one. | `fees_make_tax_certificate()` |
| A certificate that counted a payment since returned or cancelled no longer stands: its check code answers `lapsed`, never why, and the family's documents (`stands`) and the staff's list of the child's documents say so. A head's changed answer alone does not end one already given. | `fees_tax_stands()`, `verify_document()`, `parent_child_documents()`, `child_certificates_lapsed()` |
| One child has one certificate for a year, whoever of the family paid: it names who paid each receipt. | `fees_tax_certificate_data()` |

| Piece | What it holds |
|---|---|
| Kind `fee_tax_certificate` (FT) | An issued document Rahat numbers itself, as a receipt is (part 3). A slow printing of one that has since been given a new number, or that counts a payment returned meanwhile, is never filed (`fees_print_not_due`). |
| `fee_tax_certificates`, `fee_tax_certificate_lines` | The tax year (the year it starts), the day it counts to, the total, the child's name as printed and the heads paid but not counted; each payment and head it counted, with the receipt it names. Write-once, read and written only through the functions. |

| Function | Who | What it does |
|---|---|---|
| `fees_tax_years()` | the child's family, whoever keeps fees | The child's tax years with where each stands (`heads`, `none`, `due`, `making`, `hidden`, `current`), what counts, and the newest certificate the family has. |
| `fees_make_tax_certificate()` | the child's family, whoever keeps fees | The printed certificate that is still right, or a new one to print. A printing that failed gets a new number after two minutes. The server calls `fees_issue_shown()` after either, so one whose showing failed (`hidden`) reaches the family when it is asked for again. |
| `fees_tax_certificate_data()` | Rahat's server | What it prints: the school, the child, the year, each receipt and what of it counts, the total under each head, and the heads left out. |

| Screen | What it does |
|---|---|
| Fee plan, "Income tax" (`#tax`) | Every session's heads, the newest session first, because April's certificate counts the session that ended: each head Counts or Not counted, saved a session at a time (`markFeesForTax()`), with how many are not marked yet. Only the answers the person changed are saved, so a page opened earlier never undoes a colleague's; when an answer left alone was changed meanwhile, the page says so after Save (`tax_saved=moved`, or `tax_moved=1` beside a refusal). |
| The family's Fees, "Tax certificate" (`app/parent/TaxCertificates.tsx`) | A row for each year something was paid in, the newest first: Get certificate, Download, or why there is none (a head not marked: ask the office). |
| A child's fees, "Tax certificate" (`#tax`) | The same rows for whoever keeps fees, with Make certificate, and Fee plan while a head is not marked (`app/actions/fees-tax.ts`). A child who left is in no Section, so their record under Students links to their fees, for whoever keeps fees. |
| The printed page (`lib/fees/tax-page.ts`) | The school, the child, the year and its law, each receipt with its day, who paid and what of it counts, the total in figures and words, the heads paid but not counted, and the check strip. |
| The check page, the family's Documents and the child's Documents under Students | "No longer valid" for one that no longer stands (`lapsed`, `stands`, `child_certificates_lapsed()`). A child's fees page lists only the newest certificate, and says so there when that one no longer stands. |

What a row says and offers is one function for both sides (`taxYearView()` in
`lib/fees/tax.ts`). Making one numbers it, prints it, files it and shows it to
the family (`lib/fees/tax-certificate.ts`, with the receipts' printing in
`lib/fees/receipts.ts`); Rahat's server prints only a number its own call
gave.

Who reads a printed one: whoever may see the child's fees, as a receipt. The
principal and the Class teacher make none. Once a child has left more than 90
days ago the family's side is closed, and whoever keeps fees makes it.

## Part 10: last year's unpaid fees after the school moves on (20261225110000)

On 1 April 2027 NextGen makes 2027-28 its current session. Kabir's family
still owes ₹4,000 for March 2027. That month stays in sight and can be paid
like any other, marked with its year, and never counts in 2027-28's totals
(issue #1606).

| Piece | What it does |
|---|---|
| `fees_child_earlier_sessions(s, stu)` | The sessions before the current one that have a fee plan and in which the child held a place (not one entered in error), oldest first. For whoever may see the child's fees (`fee_child_readable()`), so a family sees them while its window is open and nobody while fees are off; a family cannot read the sessions table itself. A child who joined this year has none. |
| `fees_earlier_sessions(s)` | The school's sessions before the current one that have a fee plan, oldest first, for whoever keeps fees and the principal (with fees on): the school-wide pages ask it, so no screen works out which years count again. |
| Already true | `fee_child_months()`, `fees_record_payment()` and `fees_claim_payment()` take any session with a fee plan, and a receipt prints the session it pays ("Session 2026-27"). Its number follows the series of the year it is given (NGPS/FR/2027-28/0007), as every receipt's does. |

Accounts' and the admin's screens (`lib/fees/earlier-years.ts`):

| Screen | What it shows |
|---|---|
| A child's fees | This year's page lists **Earlier years**, each with what is still owed and Open. `?year=<session>` opens that year's page, only for one of the child's earlier years (else not found), marked "Session 2025-26, an earlier year" with a link back to This year. Record payment, Cancel, Print again and Show family carry the year, so the payment is for that year's months and the page opens on that year again; the server checks the year against `fees_child_earlier_sessions()` before recording (else "year"). An earlier year's choices and concessions are kept as they were and can no longer be changed: this year's page offers only this year's plan's, and the database counts a concession only within its own plan (`fee_months_of()`), so the earlier year's page says so rather than send anyone there (#2010's first review; the builder's choice, a later piece if a school needs to correct one). A leaving child's record shows "Open fees" when a month owed is in an earlier year too, since this page now reaches it (`readLeaverOwed()`). |
| Fees by Class | A line for each earlier year with families late, "Still owed from 2025-26: ₹14,000, 1 family.", opening its list on Fees not paid. The table stays this year's. |
| A Section's fees | An **Earlier years** column, once the school has one: what each child still owes from earlier years (due less paid). |
| Fees not paid | Below this year's lists, "Still owed from 2025-26" for each earlier year with families late or waiting, each child opening that year's page. With nobody late this year while an earlier year lists families, the line says so of this year alone: "No family is late for 2027-28." |
| The principal's tile | Unchanged: this year only. |

Four choices were made by the builder, not the owner, and can be changed: an
earlier year's dues are shown first and marked but not required before this
year's; the receipt is numbered in the new year's series and prints the old
year as its session; the principal's tile counts this year only; an earlier
year's choices and concessions are kept as they were and can no longer be
changed. A year with no fee line for the child (a plan that never charged his
Class) is left out of Earlier years, so it never reads "Paid in full".

Not built yet: the family's Fees page (the next pull request).

## Not built yet

The plan and its
checks: `/mnt/project-files/planning/fees/plan-21-dec.md` in the project
files. Later: reminders and Accounts' follow-up, the "nudge" of the plan's B5
(audit F-024), uploading the
bank's sheet. A transfer certificate never waits for
unpaid fees, in any Class: it goes out at once and Accounts follows up what is
owed (Harsh, 22 December 2026, in place of audit F-021 b; `docs/leaving.md`,
"Unpaid fees and the transfer certificate", which also says who sees what a
leaving family still owes: on the child's page, and for Accounts on "Fees not
paid" and the child's fees page).
