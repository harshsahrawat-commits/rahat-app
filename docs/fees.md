---
purpose: Fees as built, part by part. The school's fee plan by head, what each child owes month by month, who sees a child's fees, the fees module and the tick "Keep fees", the owner's decisions, and what is not built yet
read_when: Changing fee_plans, fee_heads, fee_rates, fee_concessions, a child's fee choices or concessions, fee_child_months() or fee_school_months(), the tick fees.manage, or any fees screen
kind: living
verified: 2026-12-21 at 96fd3ef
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
| Accounts, the admin (keep fees) | read, write | read, write choices and concessions |
| Principal | read | read any child |
| The child's Class teacher today | none | read |
| The child's family | none | read (through `fee_child_months()`) |
| Anyone else, another school | none | none |

A plan's amounts can be changed during the session, and what each child owes
follows. Receipts (part 3) will keep their own copy of each amount.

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

## Not built yet

Payments and receipts (and so "paid" on the Fees page),
paying by UPI QR or bank transfer with "I've paid" and Accounts' confirmation,
the parent's Fees page, "Fees not paid" and the principal's tile. The plan and
its checks: `/mnt/project-files/planning/fees/plan-21-dec.md` in the project
files. Later: reminders and Accounts' follow-up (audit F-024), uploading the
bank's sheet, the income-tax fee certificate, and whether a transfer
certificate waits for unpaid fees (each school's choice, audit F-021 b).
