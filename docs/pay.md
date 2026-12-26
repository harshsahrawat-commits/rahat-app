---
purpose: Salaries as built, group 2's salary flow. Each employee's own payslips, the accounts office's month from a sheet or by ticks, the principal's count, the Rahat bar's answer about one's own pay, who reads and writes each, the ticks "Look after salaries" and "See salaries", the owner's decisions and what is not built
read_when: Changing pay_batches, payslips or their functions, the ticks pay.manage and pay.see, My pay, the Salaries page, the monthly sheet's upload, "Not received", the principal's salaries tile, or the bar's my_pay
kind: living
verified: 2026-12-27 at 6209647d
---
# Salaries

On the 3rd of the month Mrs Sharma wants to know whether October's salary
has come. Today she checks her bank app and, if it is missing, walks to the
accounts office. With Rahat she opens My pay and reads "October: paid on 1
November, ₹42,000", downloads October's payslip, and, if the money has not
come, presses "Not received", which reaches the accounts office as
a request it has to answer.

Rahat does not run payroll. The accounts office keeps doing the month in
whatever it uses today (Tally, a spreadsheet, the bank's file) and gives
Rahat the result: one sheet a month, or a tick against each person paid.
Rahat lays each person's row out as a payslip, checks that its lines agree
with its net, and shows it to that person alone.

## The owner's decisions

Planned with the owner on 15 November 2026 from his idea of that morning,
"all the employees of a school can also check whether they receive their
salary or not". His answers, "1. b 2. a 3. a 4. a 5. a":

1. **1b.** Each employee sees one line per month ("October: paid on 1
   November, ₹42,000", or "not paid yet") and a full payslip, with basic pay,
   PF and tax lines, to download.
2. **2a.** The accounts office uploads one sheet a month from what it
   already uses, or ticks staff as paid on a screen. Rahat calculates no pay
   and sends no money, so a payslip's lines are the sheet's own.
3. **3a.** Each employee sees only their own pay. Accounts sees everyone's.
   The principal sees one tile, "58 of 60 staff paid for October", with no
   amounts.
4. **4a.** "Not received" reaches Accounts as a tracked request,
   the way other requests move ([communication.md](communication.md)).
   Since D6 it reaches Finance while someone there can see payslips. No school goes live without someone in
   Finance (the owner, 22 November 2026; decision 19 of
   [capability 6's plan](adapting-plan.md)); while Finance is off it goes
   to one person who looks after salaries, only as a guard ("I have not
   received it" below).
5. **5a.** Built after timetable and substitution, before leave.

Pay is private, so every pull request of this flow has the reviewer's
security review, and the flow has its own check on the owner's Mac.

## Who looks after salaries

"Accounts" is a tick in Rahat's permission list, **Look after salaries:
see every employee's pay and record each month's** (`pay.manage`,
`lib/permissions/catalogue.ts`; [staff-kinds.md](staff-kinds.md), section
3). The Accounts kind holds it by default, in Rahat's defaults and in every
school's copy (migration `20261115220000`). The admin can take it off that
kind, give it to another kind, or give it to one person (the principal's
assistant who does salaries in a small school) or take it from one, as with
every tick. It is about staff, not children, so a kind's reach does not
change it, and it is given or taken for the whole school only: the admin's
form asks no "Where" for it, and the database refuses some Classes or one
Section (`staff_abilities_pay_whole_school`), since a given tick reaches
every payslip. Someone added ahead of their joining day holds it from that
day, not before. The Accounts kind's description says it looks after
salaries, so an admin placing a fee clerk on it knows.

Being in Finance gives it too, since D5 of the departments (migration
`20261122070000`; [departments](departments.md), "Being in a department
carries its access"): Ms Kapoor, a teacher who sits in Finance, looks after
salaries while Finance is switched on and her place covers the day, unless
the admin unticks it for her on the Departments page. Unticking takes only
what Finance gave: a kind's tick or an ability given on the Staff page
stays, and one taken away there still wins over Finance.

The school's admin does this work too, as the admin, since #1051 (migration
`20261125010000`; the owner's rule of 21 November 2026 that the admin can do
anything inside their school): `admin_holds()` lists `pay.manage`, so
`has_ability()` and `schools_i_pay()` answer the admin's school, and Mrs
Kapoor, the admin, can record the month with the accountant on leave. The
Admin kind is fixed and takes no ability, so nobody can tick it off her. She
may do the work but is not asked to: a salary question goes to someone who
looks after salaries by their kind, an ability or a place in Finance
(`pay_office_today()`, `pay_finance_route()`), and to the admin only when
nobody does ("Not received" below).

### See salaries

A second tick, **See salaries: every employee's payslips, without recording
them** (`pay.see`, migration `20261223070000`; should-have b22, audit F-017),
lets the admin show the school's pay to someone who should not record it,
most often the principal of a school whose owners want her to see it. No
kind of Rahat's holds it, so a school that changes nothing shows the
principal the month's counts only (the onboarding plan's default, Guide 1,
row 4); the admin gives it to one person on the Staff page, or to a kind,
for the whole school only (`staff_abilities_pay_see_whole_school`), from
their joining day. With it Mrs Priya (principal) has Salaries in the side
menu and reads every month, every person's month and every payslip
(`schools_i_see_pay()`), with no boxes to tick, no "Upload sheet", no "Tick
paid" and no leave without pay: recording stays with "Look after salaries"
(`pay_recorder()` asks `schools_i_pay()`), and so do salary questions
(`reads_salary_questions_today()`, audit F-129), which go to whoever
records. Each of the two ticks shows every payslip, so taking one away leaves
the other showing them, and the Rahat bar says so (`change_ability` in
`lib/agent/tools/setup-kinds.ts`): its card taking "Look after salaries" from
Ms Kapoor, who sits in Finance and was also given "See salaries", says she can
no longer record each month's salaries and still sees every payslip; asked to
take away only "See salaries" while Finance lets her look after salaries, it
names Finance and how to stop that instead. Harsh's words for F-017: "In some schools, the main people that own
the school assign or hire someone to be a principal. Then it is their
decision on whether they want the principal to be able to view the
payments, payslips, or whatever".

## The records

Migration `20261115220000_salaries.sql` holds two tables, both written only
through the functions below and never changed afterwards:

- **`pay_batches`**: one save of a month by whoever looks after salaries,
  with how many people's months it changed and how many it found already
  so. An uploaded sheet keeps its file's name, its SHA-256 and its columns
  as Accounts confirmed them (offered again the next month), never the file
  itself, so a whole school's pay never sits in storage where a broader file
  rule could reach it. A set of ticks keeps only who and when.
- **`payslips`**: one version of one person's month: paid on (or null for
  not paid yet), the net, gross and total deductions as the sheet gave them,
  the lines (each a label, an amount and a side, earning or deduction, in
  the sheet's order), the person's name and employee code as the sheet wrote
  them, and `adds_up`. The first record of a person's month is version 1;
  a corrected sheet or a tick adds the next, and the highest is the one in
  force. Every earlier version stays on record.

`adds_up` is a stored column the database works out from the row itself
(`pay_adds_up()`): the earnings less the deductions are the net, and the
gross and total deductions, where the sheet gave them, are the lines' sums,
each to the rupee. It is empty when there is nothing to check (no net, or no
earning lines). A row that does not add up is saved exactly as the sheet
gave it, and the screens say "Does not add up"; Rahat never fills in a figure
the sheet did not give.

The limits, held by the database: a month is its first day and never after
the current month; a pay day is never after today (so nobody reads "paid"
before the money has gone), at most a month before the month starts and
within about a year of it; amounts are rupees with at most two decimals,
under one crore a month (a bank account number read as an amount is refused);
at most 40 lines, each label 1 to 60 characters.

## Who reads what

| Who | Reads |
| --- | --- |
| Every employee, while on the staff | Their own payslips, every version (`payslips`' rule, through `my_staff_ids()`) |
| A member of staff in their last days after leaving (two by default, `docs/leaving.md`, "A member of staff's last days") | Their own payslips, every version (`payslips`' rule, through `my_leaving_days()`) |
| Whoever looks after salaries, by their kind, an ability or a place in Finance, and the school's admin | Every payslip and every save of the school, and they record (`schools_i_pay()`) |
| Whoever the admin gives "See salaries" (`pay.see`) | Every payslip and every save of the school, and records nothing (`schools_i_see_pay()`, which also answers whoever looks after salaries) |
| The principal | The month's numbers only, through `pay_month_counts()`: how many were on the staff on some day of it, how many have a payslip, how many are paid. Never a name or an amount, unless the admin gives her "See salaries" or "Look after salaries", or she has a place in Finance (the rows above). Decided by Harsh on 5 Dec 2026 (audit F-017): whether the principal sees names and amounts is each school's own choice, asked during its onboarding week: where the owners run the school themselves they may want her to see everything, and where they hired her they decide |
| Other staff, parents, another school | Nothing but their own (other staff's own payslips), unless a member of staff has a place in Finance (the row above) |

Of the school's pay, a leaver reads only their own payslips, and those only on
"Your time at the school" for the school's days after their last day
(`leaver_access_days`, two unless the school sets another number; Harsh,
5 December 2026, audit F-063; what else that page holds is in
[leaving](leaving.md), "A member of staff's last days"); then none.
Accounts still sees their months. "On the staff that month" counts everyone whose joining and leaving
dates touch the month, those who never sign in (drivers, guards) included,
since they are paid too.

## Recording a month

- **`record_pay_sheet(school, month, key, file name, SHA-256, columns,
  rows)`**: a month's sheet, each row already matched to a member of staff on
  the staff that month. A row the same as the version in force is left
  alone; every other row becomes that person's next version. All or nothing.
  Returns the save, how many changed and how many were already so. A sheet
  that changes nothing is still a save, so pressing it again later can never
  put it over a newer one.
- **`mark_pay(school, month, key, ticks)`**: people ticked paid on a day, or
  back to not paid yet ("ticked by mistake"), each change the person's next
  version with the amounts and lines of the one in force.

Both need the tick, re-check the person is on the staff that month and
refuse anyone named twice. One save of a school's month runs at a time, so
two versions never share a number. A second press of the same Save (the
same key) waits for the first and returns what it did, its counts included,
and saves nothing. The refusals carry hints the screens
put into words: `pay_not_yours`, `pay_not_staff`, `pay_key`, `pay_key_taken`,
`pay_month`, `pay_file`, `pay_layout`, `pay_rows`, `pay_row`,
`pay_staff_twice`, `pay_staff_unknown`, `pay_paid_on`, `pay_paid_later`,
`pay_amount`, `pay_lines`, `pay_sheet_words`.

## My pay

Every member of staff has **My pay** (`app/[school]/pay/page.tsx`), from
its row at the foot of the side menu, above My details (a wallet), and from
"My pay" on My details. It shows a card for each
month the accounts office recorded, newest first, with "Paid on 1 November 2026" or
"Not paid yet", the net pay when the record has one, "Does not add up" in
red where the database found the lines, the totals and the net disagree
(`pay_adds_up()`), and "See the
payslip". A month with no record is not shown, since Rahat knows only what
the accounts office recorded; with none at all the page says so.

A month's payslip (`/pay/2026-10`, `app/[school]/pay/[month]/page.tsx`)
shows the version in force: paid on, the employee code when the sheet gave
one, the net pay, the earnings and the deductions side by side in the
sheet's order with their totals, and Download PDF. A total is the
sheet's own, or, where the sheet gave none, the sum of the lines it did
give (`lib/pay/payslip.ts`); Rahat never makes up any other figure. A month
only ticked paid, with no lines, says so.

Both pages read through `lib/pay/reads.ts`, which asks for the person's own
staff row in this school, never the database's rule alone: that rule lets
whoever looks after salaries read the whole school's payslips, and "My pay"
must stay their own (`app/[school]/pay/pay-pages.test.ts` holds both reads
to it). My pay reads every version a page at a time, so no month is left off
however many corrections the months had. On an admin account handed on to the next person, My pay
and the paid-month line start with the first month that begins on or after
the hand-over (`my_own_pay_from()`, migration `20261223150000`): Kavita never
sees Anita's payslips as hers, and they stay on Salaries as the school's
records, under Anita's name: Salaries, the month's sheet and its template,
and a payslip's PDF name the person of that month at her own address
(`pay_names_in_month()`), though the account's staff record now carries
Kavita's ([leaving](leaving.md), "When the admin account is handed on"). The
sheet counts an employee code only from payslips of the same person's
months (`admin_hand_over_months()`, `holderOf()`), so Anita's code finds
nobody in Kavita's months and Kavita's template row has none.

**The PDF.** `GET /api/pay/<payslip id>/pdf` prints that version afresh as
an A4 payslip with headless Chromium (`lib/pay/print.ts`,
`lib/documents/print/pdf.ts`): the school's name, the person, the employee
code, the month, paid on, the lines and totals, the net pay, "Does not add
up" where it applies, and the day Rahat recorded it, saved as "Payslip,
October 2026, Asha Verma.pdf". It is not on the school's letterhead. The
payslip is read through the caller's own client, so the database decides
who may download it, as it decides who may read it: its owner while on the
staff, and whoever looks after salaries. One that the caller may not read
answers as one that is not there, and one person's downloads are kept to
30 a minute. Nothing is stored. A version a later correction replaced still
prints, since its address may be kept from before the correction, but with
a note at the top that it is not the payslip in force and the day the
correction was recorded.

## Salaries

Whoever looks after salaries, whoever the admin gives "See salaries", and the school's admin, has **Salaries** in the side menu (a banknote,
after Admissions and before School set-up), shown by the database's own
answer, `schools_i_see_pay()` (`app/[school]/menu-reach.ts`). Every page of it
asks the same first (`salariesForPage()` in `lib/pay/salaries-reads.ts`), and
`schools_i_pay()` beside it, so someone who only sees salaries gets every
page without its boxes, "Upload sheet", "Tick paid" or leave without pay;
everyone else, the principal included unless she is given one of the two ticks, finds it not there.
The principal's view is one count with no amounts, on the home page (below).

- **The months** (`app/[school]/salaries/page.tsx`): a card for this month,
  the one before, and every month with a save, the newest 24, newest first,
  each with "52 of 60 recorded, 50 paid" from `pay_month_counts()` and
  "Open October 2026". "Other month" opens any month up to this one,
  and says in red when what it was given is not a month or is still to come.
- **A month** (`/salaries/2026-10`, up to this month): the same three
  numbers, then everyone on the staff that month (`lib/pay/salaries.ts`,
  the rule `pay_on_staff()` and `pay_month_counts()` keep: joined by the
  month's last day and not left before its first) by name, each with the
  employee code the sheet gave, "Paid on 1 November 2026", "Not paid yet" or
  "Nothing recorded", "Does not add up" where it applies, the net pay, and
  "See payslip" once something is recorded. The school's admin account
  is a staff row, so it is listed and counted like everyone, as
  `pay_month_counts()` counts it.
- **Tick paid** (`app/[school]/salaries/[month]/TickPaid.tsx`,
  `tickPay()` in `app/actions/pay.ts`): choose people (or "Choose everyone
  not paid yet"), pick the pay day (the 1st of the next month to start
  with, never after today, from 31 days before the month up to 400 days
  after it, as `mark_pay()` takes it) and press "Tick paid", or "Back to
  not paid yet". Each change is the person's next version with the amounts
  of the one in force; someone already so is left alone; the page says "2
  changes saved. 1 was already so." Each save carries a key that names it:
  sending the same month, people and day again after "Couldn't save just
  now" keeps the key, so a save that did reach the database is recorded
  once, and anything else is a new save with a new key.
- **Leave without pay** (`app/[school]/salaries/[month]/unpaid-leave.ts`):
  under a month's list, each person's days of unpaid leave that month, and
  of paid leave beyond the days they have, from `leave_without_pay_days()`
  ("Ritu Sharma: 2 days"), with "Rahat only counts the days: any change to
  pay is made outside Rahat." A failed read says so, never "nobody"
  (`docs/leave.md`).
- **A person's month** (`/salaries/2026-10/<staff id>`): the payslip in
  force, drawn as the person sees it on My pay
  (`app/[school]/pay/PayslipBody.tsx`), with Download PDF, and under it
  "Earlier records of this month": every earlier version with the day it was
  recorded, paid on, the net pay and its PDF, which says on the page that
  it was replaced.

### Uploading the month's sheet

On a month of Salaries, "Upload sheet"
(`app/[school]/salaries/[month]/UploadSheet.tsx`, the actions in
`app/actions/pay-sheet.ts`) takes the salary sheet the accounts office
already keeps, as Excel (.xlsx, its first visible sheet) or CSV, up to 2 MB
and 2,000 people. "Download template" gives a register with the headings
Rahat reads and a row for everyone on the staff that month, with their
name, email and the employee code their last payslip gave, so every row
matches as it is; the school's own sheet works as well.

- **Check sheet** reads the file and saves nothing
  (`lib/pay/sheet.ts`). The headings row is the first of the top 15 with a
  column naming who (a name, an email or an employee code) and one more
  heading Rahat knows, so a register's title lines above it are fine. No
  model reads the sheet: each heading is matched to the words salary
  registers use (Basic, HRA, DA, PF, ESI, TDS, Professional tax, Gross, Total
  deductions, Net pay, Paid on and the like; any "… allowance" is an
  earning, any "… deduction" or "… recovery" a deduction), anything else is
  "Not used", and the accounts office can change what any column holds,
  which checks the sheet again. One column at most holds each of who, the
  day paid and the three totals, and at most 40 columns are earnings and
  deductions, as a payslip holds. A merged cell's words count once, empty
  rows and a "Total" row are left out, and a run of a thousand empty rows
  ends the sheet. A cell reads as Excel shows it: a code Excel shows as 00041
  keeps its zeros, a long whole number every digit, and a CSV saved in the
  Windows character set its curly quotes and accents.
- **Amounts and days** are read as registers write them: "₹42,000",
  "1,23,456.50", "Rs. 900/-", to the paisa; "01/11/2026", "1-11-2026",
  "1 Nov 2026", day first as Indian schools write it. Each earning or
  deduction above zero is a line, labelled with its heading; a zero or an
  empty cell makes no line. Rahat works out no figure: the totals and the
  net are the sheet's own.
- **Who each row is** (`lib/pay/match.ts`): someone on the staff that month
  named by the row's email, by an employee code an earlier payslip gave one
  person only (a code of digits alone compared without its leading zeros,
  which Excel drops), or by the one person of that name (without titles such
  as Smt. or Dr., dots, case or extra spaces). An email or a code of someone
  who has left still names them, so such a row is never passed to a
  namesake still on the staff. A row whose name, email and code point to
  different people, a name two people share with nothing to say which, a
  name, email or code of no one on the staff that month, and a second row
  for the same person are each a row to fix, named by its row number with
  the reason, as is an amount or a day Rahat cannot read, a day paid after
  today or far from the month, and a row with amounts but no one.
- **A blank row is left out**: a row with no amounts and no day of its own
  (someone not paid yet left blank on the template, a vacancy, someone who
  has left) is never a row to fix and is never made paid by "Paid on
  (optional)"; its person, when it names one, counts as on the sheet. A
  gross, total deductions or net of 0 is no amount, so a register whose
  formulas read 0, 0 and 0 for someone whose pay is not in yet leaves that
  row out too, rather than saving them as paid ₹0.
- **What it says**: how many people are ready to save, how many are already
  so, how many rows have no amounts and are left out, every row to fix,
  "Saved as the sheet gives them" for rows whose lines, totals and net
  disagree (as `pay_adds_up()` decides, to the rupee), and who on the staff
  that month is not on the sheet (ten by name and how many more).
- **Save** appears once no row is left to fix. It reads the same
  file again, against the school as it stands then, and hands every row to
  `record_pay_sheet()` in one go: all or nothing, a changed row the person's
  next version and an unchanged one left alone, then "12 payslips saved. 3
  were already so." A day paid left empty keeps the person's paid or not
  paid as it is, and "Paid on (optional)" gives every row one day for a
  sheet with no such column, for every row with amounts; a row with only a
  day keeps the amounts and lines in force, and a row that gives no
  employee code or name keeps the ones on that month's payslip in force, as
  a tick does. So a sheet never undoes a tick, or takes the employee code
  off a month's payslip, by leaving a cell out. (A month's first record
  has a code only when its sheet gives one.)
  Each check that reads cleanly gets a new key, and pressing Save again
  after an answer that never came saves once.
- **The file is not kept.** The save keeps each row, the file's name, its
  SHA-256 and the columns as each heading's words with what they held, so
  next month's sheet is read the same way (the accounts office's choice
  first, then the last sheet's, then Rahat's guess).

- **Someone who has left gets it by email.** A new payslip, from the
  sheet or a tick paid, of someone whose days in Rahat after their last
  day are over is emailed to them with the PDF attached, and the screen
  says whom it reached or could not; ticking back to not paid yet sends
  nothing (`docs/leaving.md`, "Later payslips and the relieving letter by
  email").

My pay and Salaries joined the side menu with migration
`20261116190000_pay_in_the_menu.sql`, which adds them to the list of the
menu's places that habits' nightly Quick links leave out
(`habits_suggest_links()`; `MENU_PLACES` in `lib/habits/quick-links.ts`).

## "Not received"

Under the person's own payslip for a month (`/pay/2026-10`), "If this
salary has not reached you" holds **Not received**
(`app/[school]/pay/[month]/NotReceived.tsx`, the actions in
`app/actions/pay-ask.ts`). Pressing it works out where it would go and
shows that before anything is sent:

- **While Finance is on** and someone in it today besides the person looks
  after salaries (`pay_finance_route()`, migration `20261122080000`), it
  goes to Finance, by the school's name for it: "This goes to Finance, who
  look after salaries at your school. You'll see their answer in Messages."
  ([departments](departments.md), "Salary questions go to Finance"). A place in
  Finance whose salaries the admin unticked, or took away on the Staff page,
  does not count, so the question always reaches someone who can see
  payslips. It is always sent to the department with Rahat's named job
  "payslips" (`send_request()`'s `p_to_job`), which makes it a salary
  question: only those in Finance who look after salaries today, and the
  admin, read and handle it, and a member whose payslip view was taken off
  never sees it (audit F-129, migration `20261222060000`). Whoever holds
  Finance's Payslips job has it already when exactly one holder who can see
  payslips is at work that day, and otherwise it waits for everyone in
  Finance who can. Inside Finance, someone who leaves, is away past its day
  or stops looking after salaries hands it back to the others
  (`requests_upkeep()`), so a salary question no longer moves to the
  admissions office when the one person it went to leaves (#860). If the
  admin switches Finance off while one is open, it still moves to the
  department that takes Finance's work (#971), where again only those who
  look after salaries, and the admin, read it. Once nobody where it waits
  besides the asker looks after salaries, the clock moves it to the one
  person Rahat names for pay, as below (else the admin), with Rahat's line
  (`salary_question_contact()`).
- **Otherwise**, while Finance is off or has nobody besides the person who
  can see payslips, it goes to one person, as before, for the Payslips job
  too, so it is a salary question there as well and, once late, climbs
  only to those who look after salaries (migration `20261222220000`). That is only a guard: the owner wants no school to
  go live with nobody to handle finance, so onboarding makes sure Finance is
  switched on with someone in it (22 November 2026; decision 19 of
  [capability 6's plan](adapting-plan.md)). `pay_contact(school, month)` names whoever recorded the person's
  payslip in force for that month, if that person still looks after
  salaries; else whoever recorded the school's latest save; else anyone who
  looks after salaries: "This goes to Arun Mehta, who looks after salaries
  at your school. You'll see their answer in Messages." Looking after
  salaries here means by a kind, an ability or a place in Finance
  (`pay_office_today()`), so a month the admin recorded as the admin goes to
  the accounts office, not to her (#1051). When nobody looks after salaries
  that way, it names the school's admin, who looks after salaries as the
  admin (the one who recorded the person's payslip for the month first, then
  the one who saved last), rather than telling the person nobody does. Never
  the person themselves; and when nobody else on Rahat looks after salaries,
  the screen says so and to ask the accounts office in person. `pay_contact()`
  picks only people with a Rahat account on the staff today, the same people
  the address book (`request_people()`) lets a member of staff write to. A
  salary question already with one person stays with them while they look
  after salaries. Once the admin takes their salary work away, they stop
  reading and answering it at once, and when they leave the school the same
  holds; either way the clock moves it on by the order a new one follows:
  to Finance for its Payslips job while Finance is on and someone in it
  besides the asker looks after salaries (with its one Payslips holder at
  work that day), else to the one person Rahat names for pay, else the
  admin, with Rahat's line ("Rahat moved this to Finance."). Only when
  nobody at all takes it does a leaver's go to the office, as before
  (#1561, #860; migration
  `20261225100000_a_salary_question_moves_when_salary_work_is_taken_away.sql`).

Send works it out again and sends there with `send_request()`, as
**something to do** (a task, so the accounts office can say "I'll do it" and
Done), titled "October 2026 salary not received", with Rahat's words first
("My payslip for October 2026 on Rahat says it was paid on 1 November 2026,
but I have not received it.", or "... says it is not paid yet ...") and
anything the person adds beneath, up to 1,500 characters (for example, that
their bank account changed). What the screen showed ("department:<id>" or
"staff:<id>") is never the recipient: it only says where the person saw it
would go, and if that changed in between (another person, or Finance
switched on or off, or Finance's last other member who can see payslips
gone), nothing is sent
and the screen shows the new one for Send to go again. It is needed by the first school day on or after the day it is
sent, a day Rahat sets and the person does not choose
(`salary_question_needed_by()`, migration `20261222220000`), and the screen
says so before Send: "If it isn't done by 22 December 2026, Rahat reminds
them and then moves it up the line, as far as the principal, who sees your
name and this title." It promises nothing about the words, since a principal
among those it goes to reads them. So a salary question nobody
deals with turns late like any other work and climbs, as far as the
principal, who sees one item, never its words (audit F-034, Harsh's pick (b)
on 5 December 2026; [communication](communication.md), "Late work moves up
the line"); it goes to Finance, and the principal is never asked to answer it
(F-128 (a)). Late work stays open until it is done, declined or taken back,
so it no longer closes itself after seven quiet days. The request then
lives in Messages like any other ([communication.md](communication.md)), and
the conversation opens on Send. The screen's key makes a second press, or a
retry after a dropped answer, send one request. It is offered only on a
month the person has a payslip for, checked by their own staff row
(`lib/pay/reads.ts`); a month with nothing recorded has no page.

## The home page and the principal's tile

- **For your information.** Once a month of the person's own pay is paid,
  their home page and the bell's list say "October salary paid on 1
  November", with "Your payslip for October 2026" and "See payslip",
  for 30 days or until they clear it (`lib/waiting/pay-item.ts`, read by
  `readMyPaidNews()` in `lib/pay/reads.ts`, the person's own payslips by
  their own staff row). Never the amount, since staffroom screens are
  shared; the amount is one click away. The item follows the month's
  payslip in force: a correction that keeps the day paid is the same news
  (its key is the month and the day), a new day is new news, and a month
  put back to "not paid yet" has no line.
- **A leave answer corrected after the month was paid.** When the admin
  corrects a short-notice absence from unpaid to paid leave or back
  (docs/leave.md, "Same-day emergency leave"; audit F-058) after that
  person's payslip for a month whose leave the correction changed (its own,
  or a later short-notice absence's that took a paid day it freed) was
  ticked paid, whoever looks after
  salaries reads "Mrs Sharma's leave changed after December 2026 was paid", with
  "Monday 14 December is now paid leave · corrected by Mrs Rao" and "Open
  Salaries", which opens that month's Salaries page and its days without pay
  as they are now (`lib/waiting/pay-correction-item.ts`, read by
  `readLeaveCorrectionsAfterPay()` from `leave_corrections_after_pay()`,
  which answers only pay.manage holders, never the admin who made the
  correction). Rahat calculates no pay, so any change to the money is made
  outside Rahat.
- **The principal's tile.** The principal's home page opens with "Your
  school at a glance", the whole school as tiles (the owner's rule for
  principals). Its salaries tile says "58 of 60" and "staff paid for October
  2026", with "1 recorded, not paid yet" when any are, from
  `pay_month_counts()`: numbers only, never a name or an amount
  (`lib/pay/tile.ts`). It counts this month once anything is recorded for
  it, else the month before, since salaries are paid at the start of the
  next month; with nothing recorded it says "No salaries recorded on Rahat
  for October 2026 yet." rather than "0 of 60", with "The accounts office
  records them on Rahat." for the principal and "Record them under
  Salaries." for the admin, who records them herself. Only the principal as the
  database knows them (`schools_i_principal()`) and the admin, who sees every
  tile the principal sees (Harsh, 13 December 2026), see it; the accounts office
  has Salaries, and so does the admin. A count that could
  not be read says so on the tile.

## From the Rahat bar

"Has my October salary come?" in the bar is answered by `my_pay`
(`lib/agent/tools/pay.ts`), offered to every member of staff. For one month
it gives "Paid on 1 November 2026" or "Not paid yet", the net pay, gross pay
and deductions with the payslip's lines, and "these figures don't add up"
where the database found they do not; with no month named, the six most
recent months, newest first, as My pay lists them. A month with nothing
recorded is said as nothing recorded, never as not paid. Every answer that
names a recorded month says that "paid" is the accounts office's record,
since Rahat does not see the bank, and that "Not received" on the
month's payslip is the way to say the money has not come, paid on the
record or not paid yet; a button under the answer opens that payslip (or My
pay). The bar points to the button and sends nothing itself. "Who handles
payslips?" is the bar's departments answer (`school_departments`, D8 of
[departments](departments.md)): Finance's Payslips holder and the rest of
Finance, and where the person's own salary question would go, by the same
`pay_finance_route()` that "Not received" acts on.

It reads only the person's own pay, through `lib/pay/reads.ts` by their own
staff row, found from their own sign-in, never a staff id the model names;
so whoever looks after salaries gets their own pay here too, and sees
everyone's on the Salaries page, which the bar does not read
(`app/[school]/pay/pay-pages.test.ts`). While Rahat looks it says "Reading
your pay for October…" (`lib/agent/doing.ts`), and the race's task bank asks
it as `pay-1`.

## Not built

Not built, and not planned: calculating pay, sending money, tax forms
(Form 16), loans and advances, bank files, cover counts turned into pay, a
payslip on the school's letterhead. Rahat keeps the salary record and is to keep the fee book
(not built yet), and the accounts office keeps Tally or its spreadsheet for the general books (the owner, 5 December
2026, audit F-175); he is open to adding more tools for Accounts and Finance later. NextGen's salaries come with the
loader's second half.
