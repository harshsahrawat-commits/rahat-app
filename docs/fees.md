---
purpose: Fees as built, part by part. The school's fee plan by head, what each child owes month by month, payments and their receipts, who sees a child's fees, the fees module and the tick "Keep fees", the owner's decisions, and what is not built yet
read_when: Changing fee_plans, fee_heads, fee_rates, fee_concessions, a child's fee choices or concessions, fee_payments, a fee receipt or how it prints, Record payment, fee_child_months() or fee_school_months(), the tick fees.manage, or any fees screen
kind: living
verified: 2026-12-22 at ac5a13b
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
| Fixed | A leaving child owes fees only up to the month they leave (CBSE Bye-Laws 7.4). |

## Part 1: the plan and what each child owes (20261222010000)

| Piece | What it holds |
|---|---|
| Module `fees` | Off for every school until the Rahat team switches it on (`school_modules`). While off, nobody reads or writes a fee. `fees_on(s)`. |
| Tick `fees.manage`, "Keep fees" | Held by the Accounts kind and the admin; given or taken for the whole school only (`staff_abilities_fees_whole_school`). `schools_i_keep_fees()`: from the joining day, module on. |
| `fee_plans` | One a session; `concessions_combine` is `larger` (the largest counts) or `add` (added up, never past 100%), with no default. |
| `fee_heads` | Name, `charged_by` (`class`: every child by their Class's amount; `choice`: only children on one of its choices, such as a bus band), the calendar `months` it is charged (4 = April), `due_day` (1 to 28). |
| `fee_rates` | The amounts: one per Class for a head charged by Class (no row, no charge); one per choice for a head charged by choice, for every Class or one Class (the Class's own wins). |
| `fee_concessions`, `fee_concession_heads` | A percentage, and the heads it reduces. |
| `fee_child_choices`, `fee_child_concessions` | A child on a choice, or given a concession, from the first of a month until a month (or open). One choice of a head a month. A choice needs an amount for the child's Class (for every Class, or the Class of the place held in the plan's session), and while a child is on it the last such amount cannot be removed, renamed or moved to another Class (`fee_choice_priced()`, hint `fees_choice_in_use`). |

`fee_child_months(school, child, session)` gives a child's lines, month by
month and head by head: amount, concession, due, due date. A month counts from
the month of admission to the month of the last day, while the child holds a
place in a Section of that session (the place that month decides the Class).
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
| Fees (`app/[school]/fees/page.tsx`) | Each Class and Section of the current session with what its children owe this month, so far and for the whole session: the sums of `fee_school_months()`, a child counted in the Section they are in today (`lib/fees/totals.ts`). "Paid" comes with part 3. |
| A Section's fees | Its children today in roll order, each with the same three amounts, each opening the child. |
| A child's fees | `fee_child_months()` month by month and head by head; the child's choices (a bus band from a month, until a month or open) and concessions, added and removed (`app/actions/fees-child.ts`). |
| Fee plan (`app/[school]/fees/plan/page.tsx`) | Start the current session's plan (Larger counts or Add up), add and remove heads (Class or Choice, months, due day), save a head's amount for each Class, add and remove a choice with its amount, add and remove a concession with the heads it reduces (`app/actions/fees-plan.ts`). |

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
mistake in plain words first, and the button ignores a second press.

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

## Not built yet

Paying by UPI QR or bank transfer with "I've paid" and Accounts'
confirmation, the parent's Fees page, "Fees not paid" and the principal's
tile, and "paid" in the Fees totals by Class and Section. The plan and its
checks: `/mnt/project-files/planning/fees/plan-21-dec.md` in the project
files. Later: reminders and Accounts' follow-up (audit F-024), uploading the
bank's sheet, the income-tax fee certificate, and whether a transfer
certificate waits for unpaid fees (each school's choice, audit F-021 b).
