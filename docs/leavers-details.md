---
purpose: What Rahat keeps about a child after he has left the school and what goes, the time each school sets for it, the admin's list of children who are due with Confirm and Keep, and the line every table that holds something about a child has in "Stays or goes"
read_when: Adding a table that holds something about a child or his family (npm test fails until its line is here), changing the leaver_details_months setting, leaver_details_decisions, leaver_details_asked, child_details_due_on(), child_details_last_written(), child_details_kept_months() or the leaver_details functions, or building the deletion (#1715)
kind: living
verified: 2026-12-26 at 27d644e
---
# A leaver's details

Aarav Mehta (student, 3-A) leaves Sunrise School on 31 March 2027. The school
keeps what proves what he did there, and lets go of what it only needed while
he was there: a year after his last day his health details, the notes about
him, his family's messages and his daily attendance are deleted. A week before
that, the admin, Mrs Kapoor, is asked to confirm it, or to keep them with a
reason.

What happens on his last day itself, and the days his family can still read
his pages, are in [leaving](leaving.md).

**Built so far:** the database underneath (migration `20261225150000`): the
school's time, the list of who is due, and Confirm and Keep. **It deletes
nothing**, and no screen shows the list, so nobody can confirm something that
does not happen. The deletion, Rahat's clock running it at night, and the
screens come next (#1715).

## The owner's decision

The owner, 22 December 2026 (option A):

- **Stay:** report cards and marks, the transfer certificate and other issued
  documents, and fee receipts.
- **Go:** the rest, meaning health details, staff notes, messages with the
  family and daily attendance, after a time each school sets when it joins.
- **The date is certain, with a confirmation a week before** (the owner, 26
  December 2026, in place of waiting for the admin however long it takes). The
  admin is asked seven days before a child's details go. When nobody answers
  they go on that date all the same; Keep, with a reason, holds them.
- **The history of changes goes the same way** (the owner, 26 December 2026,
  question 2): the old details of his that the append-only history holds are
  deleted with the records they came from, a third exception to that history,
  only for this.
- **Rahat's team holds a locked copy of what was deleted for 90 days** (the
  owner, 26 December 2026), so that a mistake can be undone. Only the team
  opens it, each opening is recorded with its reason, and after 90 days it is
  deleted too. Parents are told so on the page where they agree to what Rahat
  keeps.
- **Of his admission papers, three stay** (the owner, 26 December 2026,
  question 3): the admission form, the birth certificate and the previous
  school's leaving certificate. The photo, the address proof, the old report
  cards and the other proofs go with the rest. An Aadhaar number on the form
  is blanked; the form has not asked for one since 22 December 2026.
- **His parents' own details go with his** (the owner, 26 December 2026,
  question 4): their phones, emails, address, PAN, blood group and sign-in. A
  parent's stay while another child of theirs is at the school, while they work
  there and while they owe fees, and go once that has ended. Their names stay
  with the admission register's line, and the admission form stays as it was
  sent, so it still shows what they wrote on it.

One year as the time a school has until it chooses is Rahat's own suggestion,
as are the lines marked "our reading" below; the owner can change either.

## The school's time

`leaver_details_months` in `school_settings`: a whole number of months from 12
to 120, and 12 for a school that chose nothing (`leaver_details_months()`,
`lib/settings/registry.ts`). It is never under 12, because from 13 May 2027
rule 8(3) of the Digital Personal Data Protection Rules, 2025 has personal
data kept for at least a year. Some states ask for longer: West Bengal has its
aided schools keep attendance registers for two years (order 136-SC, 29
September 2022), so such a school sets 24. The onboarding week asks for it
(`docs/school-onboarding-plan.md`, question 34).

`child_details_kept_months(p_student)` tells a child's parent, or a member of
his school's staff, the number for that child's school, and tells anyone else
nothing. It is for the page on which parents agree to what Rahat keeps, so it
answers a parent who has not agreed yet.

## The day a child is due

`child_details_due_on()` gives the later of two days, in India:

1. his last day and the school's months (31 March 2028 for Aarav);
2. twelve months after the last thing written about him
   (`child_details_last_written()`), so nothing written after he left goes
   inside its own year. His father answers a notice on 20 June 2027, so
   Aarav's day becomes 20 June 2028.

His family has stopped reading his pages long before either: a school chooses
at most 365 days for that, and no school keeps details for less than 12
months.

What counts as written: every word, answer and value someone gives, from the
day they give it. That includes a question declined with words, an invitation
to a meeting for his family by name, the words of a working document filed
under him and a comment on it, a note or a question on the form he was
admitted on, and his family's own Done on a notice. A press
that writes nothing does not count, and neither does anything Rahat does by
itself: opening an old document, passing a teacher's files on when she leaves,
marking a reminder done, sharing, taking back or closing. Otherwise a weekly
reminder about Aarav would keep his health details for as long as someone
pressed Done, and Mrs Kapoor would be asked again each time. A new
title on an old document does not count either, because Rahat keeps no day for
it.

`npm test` fails when a new table that goes, in full or in part, is neither
read there nor named in `NOTHING_NEW_AFTER` (`lib/leaving/stays-or-goes.ts`)
with the reason nothing new can be written in it. It asks the same of a table
that hangs from one that goes, as a comment hangs from its document
(`HANGS_WITHOUT_WORDS`). The database test "Whatever is written about Aarav
after he left" writes one row of each kind and sees the day move, so a new
table is added there too.

The details are kept through that day, and for seven whole days after the
admin was asked (below). A child who is at the school has no
such day: one who comes back leaves the list. So does one the office admitted
by mistake, and a child nobody gave a last day is never on it, because Rahat
cannot tell that he has left. When the office corrects his last day, or the
school changes its months, the day moves with it.

## The admin's list

`leaver_details_due()` gives the school's admin, and nobody else, every child
due within seven days or already due: his name, last Section and last day, the
day through which his details are kept (`goes_after`), and how many of each
kind go then (`health`, `staff_notes`, `messages`, `attendance_days`,
`admission_papers`), never the words. The number of messages is those with his
family, their questions about the admission form included; what staff wrote to
each other about him, and the lines in their own diaries, are not counted yet
and join the numbers with the deletion's own migration. The admission papers
are each picture or PDF sent with the form, without the birth certificate and
the previous school's leaving certificate, which stay. Each child is one of
three:

- **waiting** for the admin;
- **confirmed**: `confirm_leaver_details()` records that the admin has looked;
  the date does not move. It takes every child ticked, or none. The press
  carries the last day and the due day the admin's page showed for each child,
  and is refused when a child has left the list, his days have changed since
  the page was opened, or he is kept. A Confirm counts only for those days:
  when either changes later, Rahat asks again.
- **kept**: `keep_leaver_details()` needs a reason ("Court case") and holds
  his details until the admin takes it back (`take_back_leaver_details()`),
  also for a child already confirmed. After 90 days, and every 90 days after
  she keeps him again, Rahat asks whether it is still needed; no answer never
  ends a Keep (our reading).

Every decision stays in `leaver_details_decisions` with who made it and when,
and how it ended. A principal, a teacher, the office and a parent can neither
confirm nor keep; the database refuses them.

## A week before, and when nobody answers

His details go in the night after `goes_after`: his due day, or seven days
after the admin was first asked about these days of his when that is later. So
Mrs Kapoor is asked about Aarav on 24 March 2028 and they are kept through 31
March. Rahat's clock notes each hour who is on the list
(`note_leaver_details_asked()`, one row a child in `leaver_details_asked`), and
the seven days start again when his last day, or the day he is due, changes.
They start afresh too for a child already past his day the first time Rahat
asks, because the school shortened its time, his last day was entered late or a
Keep was taken back. Nothing calls that clock yet; the deletion will need its
row, so a clock that stopped can never let a child's details go unasked.

`leaver_details_waiting()` gives the admin's home page the number of children
waiting, the first date, and how many kept children Rahat asks about again.
Nobody else is told: the date comes by itself, so there is no late admin to
chase.

Because no answer lets the details go, what stands between a mistake and a
deletion is:

1. a last day before a day of his attendance is refused when it is typed
   (`enrollments_guard()`);
2. nothing goes within twelve months of the last thing written about him;
3. a full week from the day the admin is asked, started again by any change;
4. the list shows the reason he left, who typed his last day and when, and the
   day of the transfer certificate printed for that stay, or that he has none
   (`leaver_details_last_day()`);
5. Keep, at any moment until the date;
6. the locked copy, for 90 days after.

## The check on the list below

`npm test` runs `lib/leaving/stays-or-goes.test.ts`: it reads
`supabase/migrations` for every table that names a child or a parent, and
fails when one has no line below. So a builder who adds such a table says
whether it stays or goes in the same pull request, and nothing about a child
is kept only because nobody thought of it. In the second column:

- **stays**: kept with the child's name;
- **goes**: deleted after the date, unless the admin keeps the child;
- **part**: some of each row stays; the line says which;
- **waits**: the owner has not said yet, and the last column names the issue.

A table that points only at another table's row, such as a message at its
conversation, goes or stays with that row and has no line; what is written in
one that goes still counts for the day a child is due (above). Nothing goes today,
whatever a line says: the deletion is built from this list.

Three things a deletion cannot reach, which no page may promise: his name
typed inside a document or a notice about something else, papers already
emailed or downloaded, and papers sent to his new school.

## Stays or goes

| Table | After the school's time | What stays or goes | Decided |
| --- | --- | --- | --- |
| admission_application_people | stays | The family as they wrote themselves on the admission form, which stays as it was sent. | the owner, 26 December 2026 |
| admission_applications | part | The form as it was sent stays, with the birth certificate and the previous school's leaving certificate. Its Aadhaar number, the photo, the address proof, the old report cards and the other proofs go. So do the test result, the office's notes and the family's questions about it (our reading). | the owner, 26 December 2026 |
| attendance | goes | Each day present, late, absent or on leave. How many days he came in each school year stays as two numbers, since a transfer certificate asks for them. | the owner, 22 December 2026; the two numbers are our reading |
| attendance_warnings | goes | Letters to his family about his attendance. | our reading |
| child_leaving_notices | goes | His family's own notice that he would leave. The last day and the reason the office recorded stay with his admission. | our reading |
| child_note_lines | goes | Rahat's short lines repeating the notes about him. | with staff notes |
| child_pattern_checks | goes | The nights Rahat looked for a pattern in his notes. | with staff notes |
| child_patterns | goes | The patterns Rahat pointed out about him. | with staff notes |
| consents | stays | What his parents agreed to: the school has to be able to show it. | our reading |
| document_issue_requests | stays | Who asked for each of his documents to be issued, and the answer. | with issued documents |
| document_links | goes | The link that files a working document under him. | our reading |
| early_collection_people | goes | Who was allowed to collect him early. | our reading |
| early_collections | goes | Each time he was collected early, and by whom. | our reading |
| enrollments | stays | The Class and Section he was in each year. | our reading |
| events | part | The history of changes: a line goes when the record it repeats goes, and stays when that stays. One new line says what was deleted, and when. | the owner, 26 December 2026 |
| family_confirm_asks | goes | The times the school asked his family to check his details. | our reading |
| family_confirmations | goes | The times his family said his details were right. | our reading |
| family_detail_changes | goes | Every earlier value of a detail his family changed. | our reading |
| family_detail_checks | goes | The details the office asked his family to look at again. | our reading |
| family_email_codes | goes | The record of codes sent to a parent's contact email, with that parent's own details. | with his parents' details |
| fee_child_choices | stays | The fees he was charged, such as transport. | with fee receipts |
| fee_child_concessions | stays | The concessions he was given. | with fee receipts |
| fee_pay_claims | stays | His family's "I've paid" and how the office settled it. | with fee receipts |
| fee_payments | stays | Every fee payment and its receipt. | the owner, 22 December 2026 |
| feedback_to_rahat | stays | What a parent told Rahat's team about Rahat; the school never sees it. | our reading |
| guardians | part | His parents' names stay with the admission register's line. A parent's phones, emails, address, PAN, blood group and sign-in go, unless another child of theirs is at the school, they work there or they owe fees; they go once that has ended. A sign-in another school or a staff record still uses stays, and only this school's link to it goes (our reading). | the owner, 26 December 2026 |
| habit_visits | goes | The times someone opened his page, which already go after 90 days. | already so |
| identity_claims | part | The numbers that stand (APAAR ID, PEN, board registration) stay; earlier values and where each came from go. | our reading |
| import_records | stays | Which Rahat record an imported child became, so a second import does not add him again. It holds no detail of his. | our reading |
| issued_documents | stays | The transfer certificate, report cards and every other issued document. | the owner, 22 December 2026 |
| leaver_details_asked | goes | Since which day the admin has been asked about him; it goes by itself once he is kept or his details have gone. | our reading |
| leaver_details_decisions | stays | Who confirmed or kept, and when: how the school shows it did what it promised. | our reading |
| marks | stays | His marks in every test. | the owner, 22 December 2026 |
| meeting_cant_come | goes | His family's "I can't come" to a meeting. | with messages |
| meeting_invites | part | An invitation to his family alone goes; one to a Section or a Class stays. | with messages |
| note_tellings | goes | What his family was told of a note about him. | with staff notes |
| notice_files | goes | A file his family gave in answer to a notice. Its name, date and fingerprint stay, as for every erased upload. | with messages |
| notice_recipients | goes | His family's own line and reply on a notice. | with messages |
| notices | part | A notice written to his family alone goes; one to a Section or a Class stays, without his family's line. | with messages |
| pattern_tellings | goes | What his family was told of a pattern. | with staff notes |
| personal_memory | goes | A line about him in a member of staff's own diary. Once the deletion is built the admin sees only how many, never whose. | our reading |
| rahat_reminders | goes | A reminder about him that a member of staff asked Rahat for. | our reading |
| record_notes | goes | Every staff note for the record about him. | the owner, 22 December 2026 |
| remarks | part | A remark printed on a report card stays; the others go. | our reading |
| report_card_entries | stays | The grades and results his report cards print. | the owner, 22 December 2026 |
| report_card_requests | stays | Who sent and who approved each report card. | with report cards |
| request_recipients | goes | His family's place in a conversation. | with messages |
| requests | goes | Every conversation with his family, and what staff wrote to each other about him. | the owner, 22 December 2026; between staff is our reading |
| section_move_plans | stays | The moves from one Section to another, made or called off. | with his Classes and Sections |
| signed_copies | stays | The signed copies of his documents. | with issued documents |
| student_admissions | stays | His joining and leaving days and the reason he left. | our reading |
| student_claims | goes | Each value first read from a form or a scan, and who confirmed it. | our reading |
| student_emergency_contacts | goes | Whom to call in an emergency. | with health details |
| student_guardians | stays | Who his parents are, for the admission register's line. | our reading |
| student_health | goes | Blood group, conditions, allergies, medicines and notes. | the owner, 22 December 2026 |
| student_health_notes | goes | Each dated health note. | the owner, 22 December 2026 |
| student_leaves | goes | Each leave and its reason. | with daily attendance |
| students | part | The admission register's line stays: name, date of birth, parents' names and admission number. His Aadhaar number goes. | our reading |
| subject_enrollments | stays | The subjects and groups he was in, which his marks belong to. | with marks |
| transfer_package_sends | stays | Which school his papers were sent to, and when. | our reading |
| transfer_udise_releases | stays | The day the office released him in UDISE+. | our reading |
| verification_tasks | goes | Doubts about a detail that waited for the office. | our reading |
| workspace_documents | goes | A working document filed under him that was never issued. | our reading |
