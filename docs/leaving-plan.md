---
purpose: The agreed plan for what Rahat does when a member of staff or a child leaves the school, with the owner's decisions of 29 November 2026, the design, the pull requests in order and the twenty-one checks they must pass
read_when: Building any part of someone leaving the school (the notice period, the plan for the notice period, the list before a last day is saved, the school transfer package, what a leaver or a family keeps afterwards, the relieving letter, the day-after card, the staff handover package, a leaver's working files and who receives them), or adding a table that names a member of staff, a child or a family
kind: plan
delete_when: Every pull request in section 6 has merged and a living document describes leaving as built
verified: 2026-12-26 at 1e683542
---
# When someone leaves the school

The owner planned this on 29 November 2026 and decided every question that
evening (section 7), adding the staff handover package later that night (Part 10) and, on 12 December 2026, how her working files follow each part (Part 11). This file is the plan: what Rahat does today when a member
of staff or a child leaves (sections 2 and 3), the design (section 5), the
seventeen pull requests that build it (section 6) and the twenty-one checks they must
pass (section 8). The checks are the owner's answers written as scenes; a
builder writes a failing test for a check before the code and never changes a
check's expected answer to make a test pass. A check that looks wrong goes to
the owner as a question. Sections 2 and 3 were checked against `main` at
`cfb0865`.

## 1. The picture

Mrs Sharma teaches English and is Class teacher of 3-A. She resigns, and her last day is Monday 30 November. Aarav, in her class, moves to another city; his last day is Tuesday 15 December. His sister Diya stays in 1-B.

The owner's worry: each of them is woven into the school's work. Mrs Sharma is in the timetable, she signs certificates, she approves things, she has messages waiting for her. Aarav is in groups, on notice lists, in open messages from his mother. When they leave, nothing that depended on them should be left hanging, and nobody should have to remember all the places by hand.

The owner's idea is the Graphify one. Before a change to the code, Graphify shows everything that change touches, its "blast radius". Rahat should do the same for a person: before a last day is saved, show everything that depends on that person, and make sure each piece is handed over or closed cleanly.

## 2. What Rahat does today: a member of staff

The admin types Mrs Sharma's last day on her page in School set-up. Then:

### Handled already

| Link | What happens after her last day | Where |
|---|---|---|
| Class teacher of 3-A, other responsibilities, her teaching of English in 3-A and 3-B | All end on her last day. If nobody takes one over, the admin's "Waiting for you" says "Mrs Sharma is Class teacher of 3-A until 30 November. Nobody takes over the day after." | `staff_left_ends_assignments()`, migration `20261110120000`; `lib/waiting/setup-items.ts:120` |
| Her places in departments, their jobs and headship | End on her last day. Rahat refuses a last day that would leave a switched-on department with nobody in it. Harsh said on 5 Dec 2026 (audit F-120) that the last teacher of a subject leaving, such as a school's last Hindi or maths teacher, is not a case to consider at all, so nothing new is built for it. A subject department that Rahat works out from who teaches has no places in it, so this refusal never covers it; the refusal stays as built for the departments the admin staffs, such as Finance and the Office. | `staff_left_ends_departments()`; `docs/departments.md`, "Never empty" |
| Moving her last day later, or clearing it | Gives back what the day ended. | `staff_left_back()`, migration `20261123120000` |
| Substitutions she was to take after it | Each needs a substitute again, and her page names who arranges one. | `staff_leaving_stands()`, migration `20261123120000:463` |
| Meetings and classes she organises | Not held after her last day. Her page says so. | same |
| Leave applications waiting for her decision | Go to whoever approves that person's leave after her. | same, with `leave_approvers()` |
| Messages (requests) addressed to her | Move to the new Class teacher or teacher, or else to the office. | `requests_upkeep()`, migration `20261128100000` |
| Requests she was handling for a department | Go back to everyone in the department. | same |
| Late work moving up the line | Never reaches someone who has left. | `late_work_above()`, same migration |
| Her access | From the day after, she reads nothing of the school and sees only a page saying her time there has ended. (Since L10 and L11 she also keeps her own payslips, files, relieving letter and messages to the office for two days after it, a number each school sets: Part 9.) | migration `20261026120000` (#307) |
| Her Rahat bar | Waiting cards are cancelled and scheduled tasks stop. Seven days later her diary, its Supermemory copy and her own skills are removed. School skills she proposed stay the school's. | `rahat_records_upkeep()`, migration `20261104120000:890`; `docs/memory.md` decision 3 |
| Salary | Her last month's payslip is still made. | migration `20261115220000:424` |
| New work | Nobody can choose her as a signer, give her a lesson after her last day, or send a notice as her. | `signing_staff_today()`, `lessons_guard`, `send_notice()` |

Her page already shows a short list after the save: "Three things stand on Mrs Sharma after Monday, 30 November", with who takes each (`docs/recheck.md`, "A person's last day"). It covers seven kinds of link: substitutions, meetings, leave to decide, requests, requests she handles, department jobs and headships.

### Not handled: four clear gaps

1. **Her timetable lessons stay hers.** Her 28 periods a week stay in the timetable under her name. Her teaching assignment ends, but the lessons themselves (`lessons`, migration `20261115060000:137`) have no last day. The Substitution page only looks for teachers who are absent (`absenceIn()` in `lib/timetable/cover-day.ts`), and a teacher who has left is not absent. So from Tuesday 1 December her periods go untaught, and nobody is told. If the admin gives English in 3-A to Mr Rao, the timetable still shows Mrs Sharma. The list on her page does not mention lessons. *This is the biggest gap.*
2. **Documents waiting for her signature get stuck.** Aarav's transfer certificate goes out for signing with Mrs Sharma as Class teacher. Once she has left she can no longer sign (`signing_staff_today()`, migration `20261111060000:81`), and nothing tells the office. The certificate waits until someone notices, withdraws it and sends it again.
3. **Nobody can hand over her working documents.** Rahat can pass a leaver's Workspace documents to a current member of staff (`hand_over_documents()`, migration `20261101200000:1052`; `handOverWorkspaceDocuments` in `app/actions/documents.ts:807`). But no screen offers it. Only tests call it (checked at `cfb0865`).
4. **Her notices that are still collecting answers have no owner.** Her "Annual Day costumes, reply by 10 December" notice is waiting for 12 families, and her "Enter Unit Test 2 marks by 12 December" instruction is waiting for 5 colleagues. Only the sender can press "Remind the ones who haven't" or withdraw a notice (`remind_notice()`). The admin and the principal see the counts but can only read them. For families, 3-A's Class teacher still has "Notices waiting on families" and can message each family one by one. For staff, nobody can follow up. *Smaller than gaps 1 to 3.*

### Narrower gaps already filed

- #995: something due to start after her last day is kept as a one-day stub instead of removed.
- #988: the list shows things she will settle herself before a far-off last day, and repeats a post held in several date ranges.
- #860: while Finance is switched off, a salary question to a person who leaves went to the admissions office. Fixed by migration `20261225100000`: it goes to Finance, else the person Rahat names for pay, else the admin.

## 3. What Rahat does today: a child and family

The office presses "Record leaving" on Aarav's page and types Tuesday 15 December and a reason (`app/actions/leaving.ts`, `withdraw_student()`).

### Handled already

| Link | What happens | Where |
|---|---|---|
| His place in 3-A and his admission | End on his last day, with the reason. The ledger records it. Nothing is deleted. | `withdraw_student()` |
| Groups he was ticked into, whole-Section subject groups | End on his last day. | #981, #1006, #1021; `left_child_leaves_groups()` |
| Marks in a test held after his last day | Refuse the leaving, so no mark is stranded. | same (#1063 is about the wording) |
| New notices, registers, Section meetings | Stop reaching him, because they read who is placed today. | `audience_children()`, migration `20261029180000` |
| Transfer certificate | Made from his page, with the Class teacher, "Checked by" and the principal as signers. | `docs/documents.md`, "A child leaving the school" |
| His family writing to the school | They can still message the office and the principal, for example about the certificate. | `request_people()` |
| Undoing an admission recorded by mistake | Built. | #890, #904 |
| A wrong last day | The office corrects it on his page; what the old day ended moves to the right one. | #1871; `correct_last_day()` |
| A sibling still at the school | The family stays for Diya. | links are per child |

### Not handled

5. **Nobody sees what depends on Aarav before saving, and nobody is told after.** A member of staff gets a list on their page; a child gets none. His Class teacher and subject teachers find out only when he is missing from the register.
6. **The family stays a full Rahat user forever.** The owner's premise is that a family that leaves "is no longer a user of Rahat", but today that is not true. The parent's link to Aarav stays confirmed, so their whole side of Rahat stays open with no end date: every page about Aarav, Messages, their diary and the Rahat bar (`memory_side_open()`, migration `20261031120000`). Their private diary is never removed (#453, which asks the same question).
7. **Open things about him stay open.** Nothing closes them: a message from his mother to a teacher, a notice still waiting for the family's reply (the sender's count of replies shows them as not done), a form waiting for the family's signature, a teacher's reminder about him, and children's leave told ahead for days after he leaves. (Request upkeep does not touch these. Each one still has to be looked at when it is built.)

### Not built yet, but the map must cover them

Fees, transport and the bus, homework, trips, the library, and every module that joins the shared library (A16 and A17). Each will create new links to a person.

### Departments

A department being switched off already moves its work to the department that takes it, and a department can never be left empty (`docs/departments.md`). Nothing new is needed for this plan.

## 4. How big products handle someone leaving

- **Google Workspace** suspends first: sign-in is blocked and the data is kept. Before deleting, the admin transfers Drive files, calendars and reports to another person. Future meetings the leaver organised must be transferred or cancelled; otherwise nobody can change them, and the rooms they booked stay blocked. A deleted user can be restored for 20 days. ([delete a user](https://support.google.com/a/answer/33314), [calendar events](https://knowledge.workspace.google.com/admin/calendar/cancel-or-transfer-events-or-secondary-calendars-before-deleting-a-user?hl=en&rd=1))
- **Slack** keeps a deactivated member's messages and files, and the deactivation can be reversed. Some apps that person installed stop working. ([deactivate a member](https://slack.com/help/articles/204475027-Deactivate-a-members-account))
- **monday.com** switches off a leaver's automations, unless the admin moves them to a new owner while deactivating the person or has set a default owner in advance. ([automation ownership](https://support.monday.com/hc/en-us/articles/25116337794322-Transferring-automation-and-integration-ownership))
- **Salesforce** has two steps. "Freeze" blocks sign-in at once and keeps everything running while the admin hands work over. It refuses to deactivate someone who is the only approver in an approval process. Every other link is allowed, and those are the ones that "fail silently" later. ([deactivation checklist](https://vantagepoint.io/blog/sf/salesforce-user-deactivation-checklist))
- **Workday** reassigns the leaver's roles, inbox tasks and delegations, and a service step can reassign or cancel their unfinished steps automatically. ([termination impact](https://doc.workday.com/admin-guide/en-us/human-capital-management/staffing/hire-and-terminate/hire-and-terminate-concepts/dan1370797453963.html))

**The pattern:** keep the person's history, block their sign-in, show what they own, hand each piece to a named successor (with a default when nobody chooses), block only the few links nobody can do without, and check again afterwards, because silent failures come from links nobody listed.


## 4b. How a child's records reach a new school in India

The owner asked whether there is a name for this, and whether the new school wants a set format or the old school's PDFs.

- **The name.** In India it is "getting the TC". The transfer certificate (in some states called the school leaving certificate, or leaving certificate) is the one document every new school asks for. A CBSE school needs three things to admit a child who has been at another school: the TC "signed by the Head of the Institution last attended", the last mark sheet or report card, and a birth certificate ([CBSE, admission rules](https://www.cbse.gov.in/cbsenew/admission.html)). The new school must see "an authenticated copy of the Transfer Certificate" before the child's name goes into its admission register. A *migration certificate* is different: the board issues it, after Class 10 or 12, when a child changes board. The school does not make it.
- **No set data format.** India has no school-to-school data file. (England has one, the Common Transfer File, which the old school must send within 15 days ([guide](https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/911157/Common_Transfer_File_20_guide.pdf)).) What an Indian school receives is the signed TC in the board's format and the report cards as PDFs or printed copies. CBSE no longer asks for a TC to be countersigned when a child moves between CBSE schools; the new school checks it from a scan, online or through a portal ([summary](https://www.pw.live/school-prep/exams/cbse-board-exam-2026-new-tc-rule-eases-student-transfers)). So a signed PDF with a way to check that it is genuine is exactly what helps.
- **The government's two records travel by themselves, once released.** In UDISE+, the old school marks the child "Left School with TC", with the TC's number and date. That puts the child in the "Dropbox", from which the new school imports them with their PEN (the permanent education number). If the old school never does this, the new school cannot import the child at all ([UDISE+ 2026-27 FAQ](https://educationforallinindia.com/udise-2026-27-answers-to-the-questions-parents-teachers-and-school-heads-are-actually-asking/)). The APAAR ID ("One Nation One Student ID") links the child's academic records in DigiLocker ([NCERT brochure](https://ciet.ncert.gov.in/storage/app/public/files/19/Brochure/APAAR_Brochure_English.pdf)). Rahat already keeps the APAAR ID and the PEN, typed by the office on the child's record (applications sent before 22 December 2026 may carry them too). Decided by Harsh on 5 Dec 2026 (audit F-006): the APAAR ID and the PEN are kept on the child's record, where the office types each once, and the cover page prints them from there.
- **The TC cannot be held back.** The Right to Education Act says the head teacher "shall immediately issue the transfer certificate". A delay is no ground for delaying admission at the new school, and the head teacher who delays faces disciplinary action ([RTE section 5](https://www.advocatekhoj.com/library/bareacts/rightofchildrentofree/5.php)). Private schools do ask for clearance of dues first. For example, one school asks for a month's written notice or a month's fee, and for clearance from accounts, the Class teacher, the library and sports before the TC ([DPS Greater Faridabad](https://dpsgfaridabad.com/withdrawals/)). That is for the fees module, which is not built yet. Decided by Harsh on 22 Dec 2026, after seeing the court rulings, in place of his audit pick F-021 (b) of 5 Dec 2026 (each school's own choice at onboarding): a TC goes out at once whatever the family owes, in every Class, and Accounts follows up what is owed. No school is asked, and nothing holds a TC. Rahat leaves the TC's dues lines for the person to write by hand, with a note beside them never to write what the family still owes (Madras High Court, W.A. 3075 of 2021, 19 July 2024; `docs/leaving.md`, "Unpaid fees and the transfer certificate").

**What Rahat already has for this.** A TC made from the child's page, with three signatures (`docs/documents.md`, "A child leaving the school"); certificates and report cards the family downloads from Documents on the child's page (`app/parent/DocumentsSection.tsx`); a check that an issued document is genuine (`verify_document()`); and the papers the family uploaded at admission.

## 5. The design, with the owner's answers

The owner answered on 29 November 2026: questions 1, 3, 4 and 5 are (a), and later that evening A, B and C are (a) too. Question 2 is (a) widened: Rahat helps the school adapt during the notice period. On question 1 the owner added a school transfer package, and asked for a notice period that each school sets. Nothing is deleted, every history line keeps the person's name, and moving a last day later or clearing it gives back what it ended, as built.

**Part 1. The notice period, a setting for each school.** People leaving a school almost always tell it weeks ahead. School set-up gets two settings: how many days' notice a member of staff gives, and how many days' notice a family gives. Both start at 30 days. Notice is given in Rahat itself:
- A member of staff presses "Give notice" on My details and names their last day. It reaches the admin, who confirms it. Confirming saves the last day, as the admin's own Save does today. The principal is told.
- A family presses "Inform school" on his page, with his last day, the reason and, if they like, the new school. It reaches the office, whose "Record leaving" is already filled in. The office can record a leaving up to 60 days ahead (`docs/school-architecture.md`), so a family's notice setting can be at most 60 days.
- A notice is never turned away. A family that tells the school more than 60 days ahead is kept, and Rahat fills in the office's "Record leaving" once the day is within 60 days (section 7.1).
- A last day with less notice than the setting is never refused (question 4). The page says "Less than the school's 30 days' notice", and the plan below starts at once. The refusals Rahat already makes for other reasons stay: a last day that would leave a switched-on department with nobody in it, and a child's leaving while a test after his last day holds a mark for him (section 7.1).

**Part 2. The registry of every link.** Every kind of link a person can have is written down once, with what happens on a last day. A check fails when a new table names a person and is missing from the list, so fees, transport and every future module must say what happens when someone leaves. This is the Graphify part. Built in L2: the registry is the table "Every link a person can have" in [docs/leaving.md](leaving.md), and `lib/leaving/every-link.test.ts` is the check, run by `npm test`. Its open rows are the work of the steps below.

**Part 3. The notice period's plan: Rahat helps the school adapt** (question 2). From the day the last day is saved, the person's page in School set-up has "After Mrs Gupta leaves". Mrs Gupta teaches Hindi to 6-A, 6-B, 6-C, 7-A and 7-B, 30 periods a week, and is Class teacher of 6-B. Rahat shows two ways forward, side by side:
- **Share classes.** Mr Verma and Mrs Iyer also teach Hindi. Rahat works out which of her Sections each can take in periods when they are free, and what their week would become ("Mr Verma: 6-A and 6-C, 26 to 38 periods"). It uses the long-leave plan's rules, with no end date (`lib/leave/long-leave-plan.ts`). It also proposes who becomes 6-B's Class teacher.
- **Hire.** What is left becomes a new teacher's job, in plain words, ready to copy into an advertisement: "A Hindi teacher for 6-B and 7-B, 12 periods a week, Class teacher of 6-B, from Friday 1 January."
- The admin picks, or mixes the two, and presses Apply once. The handover takes effect from the day after the last day. When a new teacher joins, "Give remaining" hands over what was left. Until something is applied, her periods show on the Substitution page as needing a substitute each day, so nothing goes untaught unnoticed (#1106).
- **How far Rahat moves other teachers' lessons** (question A, answer a). Rahat gives each Section to a colleague who is free in its periods. Where nobody is free, it proposes moving one or two of a colleague's own lessons to another period, as a swap the admin approves ("Move Mr Verma's 8-A Hindi on Tuesday from period 3 to period 6, so he can take 6-C"). It never moves a lesson the admin did not approve, and it never rebuilds the whole week. What is left is the new teacher's job. Rahat's timetable maker stays for later, as decided on 15 November; Harsh added on 5 December 2026 (audit F-251) that once a school's onboarding week shows how it makes its timetable, Rahat will build it from those rules (not built yet). For a long absence he asked (audit F-253) that Rahat work like a smart meeting scheduler, matching the free periods of everyone who can take the lessons through the week and proposing the substitutes' whole schedule, so the Substitution in Charge need not work it out by hand; the plan for a long leave (`docs/leave.md`, "The plan for a long leave") and this plan's sharing among colleagues both work from colleagues' free periods in this way.

**Part 4. The list before saving.** Before the last day is saved, the page lists everything that depends on the person, with where each piece goes. Signatures she still has to give, her open notices and her working files go to whoever holds her post next, or to the admin (question 3, #1107, #1108, #1109). Decided by Harsh on 5 Dec 2026 (audit F-068): her working files go to whoever takes over her work; when her responsibilities are shared among several colleagues, each receives the files for the part they take, and once a final replacement joins, the whole of her working files passes to them. On 12 December 2026 Harsh settled how (Part 11): Rahat sorts each file into one of her parts, and each file follows its part's current holder, so a final replacement receives the files of the parts they take (built in the database as L17a; the admin's card is L17c). The same list is built for a child.

**Part 5. "Before your last day"** (question 5). From the day her last day is saved, the person's own home page lists only what she alone can finish: marks to enter, report card remarks, documents to sign, notices still collecting answers, and the handover note for each part of her work (Part 10).

**Part 6. The day-after check** (question 4). The day after a last day, anything still pointing at the person becomes one card in the admin's "Waiting for you". If it is ignored, it moves up the line like late work.

**Part 7. The school transfer package** (the owner's add-on to question 1). The moment a family gives notice, or the office records the leaving, Rahat starts Aarav's school transfer package. By his last day, the office sees "Aarav's school transfer package: 3 of 4 ready" (counting only the documents that apply: for a child with no report card yet, "2 of 3"), and the family gets it in Documents on his page, as one download and as each separate document:
1. The transfer certificate, signed by his Class teacher, "Checked by" and the principal (built; Harsh kept these three signers on 5 December 2026, and which signatures a TC legally needs is checked with each school in its onboarding week, audit F-066).
2. Every report card the school has issued for him.
3. A progress record for this session up to his last day, because a child leaving mid-year has no report card for it yet: attendance and the marks of each test shared with the family. This is new.
4. A cover page: his name, date of birth, admission number, Class and Section, the APAAR ID and PEN, the school's board, affiliation number and UDISE code, and how the new school can check each document is genuine.
- A character certificate is no part of the package: it is given separately (Harsh, 5 Dec 2026, audit F-097, built in migration `20261223170000`). What a school's package holds can differ by school, so it is asked at onboarding (`docs/school-onboarding-plan.md`, question 16).
- Each document carries Rahat's check line. The new school can confirm it is genuine without phoning, which suits CBSE's rule of no countersignature.
- On his last day, the office's card reminds it to mark him "Left School with TC" in UDISE+, with the TC's number and date filled in, because otherwise the new school cannot import him.
- **Straight to the new school** (question B, answer a). When the family gives the new school's email address and asks for it, the office presses "Email school". The package goes by email, each document attached with its check line, and the office sees when it went and to which address. The family always has it in Documents as well.

**Part 8. What a family keeps** (question 1a). For 90 days after the last day (each school's own number since #1187, 0 to 365, 90 when it chooses none; migration `20261223140000`), the family reads Aarav's pages and documents and can message the office, but the Rahat bar is off. After that their side of Rahat closes, and their diary is removed seven days later (#453). A family with another child at the school keeps everything.

**Part 9. Someone who leaves suddenly** (the owner, under question 4, and question C, answer a). Rare cases happen: an emergency, a dismissal, a resignation from one day to the next. The owner: "a good way to accommodate that is to have them keep the access for a couple of days: option A for question 1". So for two days after the last day (each school sets the number, asked at onboarding: Harsh, 5 December 2026, audit F-063), the member of staff signs in to a small "Your time at the school" page only: their payslips, their own working files, their relieving letter and messages to the office, with the Rahat bar off. Children's records and colleagues' details close when the last day ends, as now: a leaver is staff up to and including the last day and reads nothing of the school from the day after. A family already has its 90 days.
- **Everyone on the staff gets the two days, not only a sudden leaver.** First the plan's reading, then Harsh's decision on 5 December 2026 (audit F-064): Mrs Gupta, who gave notice, and Mr Khan, who left at a day's notice, both sign in to "Your time at the school" for two days after their last day, and one rule is simpler for the school than two.
- **The last payslip.** A month's salary is paid after the month ends (the 1st of the next month to start, `docs/pay.md`), so every leaver's last payslip arrives after their access has closed. Any payslip saved after the two days is emailed to the leaver, at the address they sign in with, with the payslip attached. So is the relieving letter when whoever issues it (the admin by default) issues it.
- **The relieving letter is new.** Rahat's documents today are all about a child (`docs/documents.md`, section 4). The relieving letter is the first document about a member of staff: the admin makes it on the leaver's page in School set-up and issues it, with a number, a check line and the principal's signature (Harsh, 2 December 2026, in place of "the office": the leaver's page is the admin's). Decided by Harsh on 5 Dec 2026 (audit F-062), in place of the 2 December choice: who makes and issues it differs by school and is asked at onboarding, as a responsibility the school can give to any member of staff, most often someone in the office, HR or legal. Built (migrations `20261221230000` and `20261223160000`): whoever holds "Issue relieving letters" makes and issues it, the admin alone unless the school gives it to someone.

**Part 10. The staff handover package** (the owner, 29 November 2026, answering section 7.1's question 3: "Just as I mentioned about a package that Rahat would generate for a student leaving ... similarly, if any employee of a school is leaving ... we would again have a package generated by Rahat for the person leaving." The contents were left to the plan.) Whenever a member of staff leaves a post, Rahat prepares a handover package, so whoever takes each part over, a colleague already at the school or someone hired later, starts with everything the work needs. It is the staff version of Part 7.
- **One part for each thing handed over.** Mrs Gupta's package has a part for each Section's Hindi, one for being Class teacher of 6-B, and one for each department job or headship. Each part goes to whoever takes that piece over (the Apply of Part 3, or the post's next holder of Part 4). A part nobody has taken yet waits with the admin, and "Give remaining" (Part 3) gives it to the new teacher with the work.
- **A teaching part:** the Section and subject, its periods in the timetable, the tests held this session with whether marks are entered, published and shared, the tests and marks still to come, the remarks and report card entries still to write, the book list, and the notices and messages about that Section still open.
- **A Class teacher part:** everything in a teaching part for the Section, plus its children with their roll numbers, the children with a health note to know about, this session's attendance so far and any attendance warnings open, children's leave told ahead, families' messages and notices still waiting on families, and the documents for the Section's children waiting to be signed or issued.
- **A department part:** the department's open requests, the jobs she held in it, and what each job does each week or month.
- **Her working files for that part,** handed over as Part 4 says, listed by name, and the meetings or classes she organised for it, which the new holder can set up again.
- **Her handover note.** During the notice period, "Before your last day" (Part 5) asks her to write a few lines for each part: what is half-done, what to watch, whom to ask. It is the one thing in the package only she can give.
- **What it never holds:** her private diary, her chats with Rahat, her own skills and habits, her leave and her pay. Those stay hers, as `docs/memory.md` decision 3 keeps them.
- **When and who.** The package is kept up to date through the notice period, and each part opens to its new holder on the day the handover takes effect, the day after the last day. It is a page in Rahat and one PDF download, like the transfer package. Each part shows only what its new holder may see in their new post; the admin sees every part.

**Part 11. Her working files follow each part of her work** (Harsh, audit F-068 on 5 December 2026, and his answers of 12 December 2026, which he approved to build at 01:29 UTC after two test rounds). Part 4 handed every working file to one person. From this part, the files follow the parts of Part 10:
- **Rahat sorts, the leaver never does.** When her last day is saved, Rahat reads each of her working files and puts it under one of her parts ("6-A Hindi worksheets, Term 2" under Hindi, 6-A), with a one-line reason the admin sees. One direct call to Claude Sonnet 5.5 at medium effort for each file (`FILE_SORT_MODEL` in `lib/ai-models.ts`, `sortWorkingFile()` in `lib/leaving/file-sort.ts`), as `docs/ai-execution-rules.md` says for a bounded job.
- **A file that serves two parts** (Harsh's answer (a)): the whole file goes to its main part, and a passage another part's holder has to act on, or must know to do that part's work, goes to that holder alone, as its own Rahat document titled "From Sunita Gupta's 'Hindi plan, 6-B'" and tagged Rahat with the reason. A line that only mentions another Section, such as "7-A is one chapter ahead", is not such a passage (the instruction was tightened for this after the second test round).
- **Rahat checks every answer before it counts.** Each part named must be one of hers, and each passage must be in the file word for word (spaces, line breaks and capitals set aside). Where any check fails, or Claude says it is not sure, declines or cannot be reached, the file is "not sure" and goes as today: the admin's pick, else the Class teacher post's next holder, else the admin. Not-sure files are listed first for the admin. When Claude is not sure of a file but finds passages in it that pass the checks, such as a handover draft split evenly across three parts, the file goes as today and each passage still goes to its holder, as Harsh saw in the second test round before he approved the build. A PDF or a scanned page is sent as it is, so a passage found in one cannot be checked word for word and makes the file not sure.
- **The admin decides last.** On the leaver's page, up to the end of her last day, the admin can change a file's part or drop a passage. Mrs Gupta sees where each file will go and cannot change it.
- **Each file follows its part's current holder.** A part's files and passages pass on the day the handover takes effect and move again whenever that part moves, so a final replacement who takes a part receives its files then.
- **What never passes:** her diary, her chats with Rahat, her leave and her pay, as Part 10 says.
- **How it was tested before it was built.** Two rounds of made-up files on Claude Sonnet 5.5 at medium: 60 of 60 files under the right part, 33 of 33 hidden passages found, and one harmless extra line, the "7-A is one chapter ahead" case above, at about US$0.005 a file. Run again through the built code with the tightened instruction on 12 December 2026: 60 of 60, 33 of 33, nothing to the wrong colleague, US$0.26. The files and their answers are kept in `lib/leaving/file-sort-bank/`, and `npm run files:sort` runs them again against Claude with a real key (paid, about US$0.30 for both rounds).
- **Built so far:** the sorting call and its checks, and reading each kind of working file for it (L17b, `lib/leaving/file-sort-input.ts`): a Rahat document, sheet or presentation and an uploaded Word, Excel, CSV, PowerPoint or text file as their words, the whole file with its hidden tabs and speaker notes rather than the Workspace's preview, a PDF or a picture as it is; an older .doc, .xls or .ppt, a damaged file, one with no words or one too long for one sort is not sure. Then where the sort is kept and how the files pass (L17a, migration `20261213110000`; `docs/leaving.md`, "The staff handover package"). Then the admin's "Working files" on her page in School set-up, with Change and Drop up to the end of her last day (L17c part 1, `app/[school]/admin/staff/[staffId]/WorkingFiles.tsx`; `docs/leaving.md`, "The staff handover package"). Then the "Rahat" line on a passage's own document (L17c, `app/[school]/workspace/[documentId]/`). Then her read-only list on her home page in "Before your last day", and the admin's line on her handover page naming each holder (L17c, `app/[school]/before-last-day-read.ts`, `app/[school]/handover/[staffId]/`).

## 6. Build order, as pull requests

Marked as the plan-before-starting rule asks. **Parallel:** needs nothing from another task and touches no file or table another running task touches. **In order:** needs another task's result, or shares its files or tables. **Mac:** needs the owner's MacBook (a migration pushed through Remote Control, or a browser check). Only one database push is in flight at a time, a single change or one group of up to five, so every pull request with a database change is also In order behind the project's database queue. Each database step is one pull request holding its migration and the code that uses it, never combined with other work. Pull requests with no database change share one browser check for two or three in a row.

**Can start now, in the cloud**

| # | Pull request | Database change | Mark |
|---|---|---|---|
| L1 | The agreed leaving design and its checks, written into `docs/` as this plan (deleted when the last pull request here merges) | no | Parallel |
| L2 | The registry of every link a person can have, and the check that fails when a new table names a person without saying what happens on a last day (Part 2) | no | Parallel |
| L3 | Safety net: from the day after a teacher's last day, each of her lessons nobody has taken over shows on the Substitution page as needing a teacher (#1106). A warning only: until L6b's database change (20261201130000) the database saved a substitute only for a teacher who is absent (`confirm_cover()`, `cover_teacher_present`; `substitutions.absence_id` was not null), so the fix it points to is the admin giving the lesson to another teacher in the timetable. Day-by-day substitutes for a leaver's lessons join L6 (coordinator, 29 Nov 22:19Z) | no | Parallel; Mac browser check |
| L4 | Rahat's emails can carry attached files (for L9 and L13). Built: `attachments` on `sendEmail()` and `sendTrackedEmail()`, `lib/email/resend.ts`; described in `docs/leaving.md` | no | Parallel |

**The database lane, one push at a time**

| # | Pull request | Database change | Mark |
|---|---|---|---|
| L5 | The notice period: the school's two notice settings and the two days for leavers, "Give notice" on My details for staff, "Inform school" for families, the short-notice warning (Part 1). In two pull requests: the database first (built: migration `20261130120000`, described in `docs/leaving.md`, "The notice period"), then the screens, with no database change, in two pull requests: staff first ("Give notice", the admin's Confirm, the principal told, the Notice period settings, #1139), then families ("Inform school", the office's Record leaving filled in from it) | yes | In order, database slot; Mac |
| L6 | In two parts, each a database pull request and then a code pull request (L6a's database part is #1143). L6a: the notice-period plan underneath: free periods, the one- or two-lesson swaps, the next Class teacher, and Apply, which hands everything over from the day after the last day (Part 3, answer A). L6b: whoever arranges substitutions can confirm a day-by-day substitute for a leaver's lesson nobody has taken over (`confirm_cover()` accepting a teacher who has left by that day; moved here from L3) | yes | In order, after L5; L6b after L6a; Mac |
| L7 | The list before Save for staff and for a child, and the handover of signatures, notices and working files to the post's next holder, else the admin (Part 4; #1107, #1108, #1109). Ships as L7a (the handover on the day after) and L7b (the list before Save), each a database pull request and then a code pull request | yes | In order, after L6 and L2; Mac |
| L8 | The school transfer package: this session's progress record, the cover page, "3 of 4 ready" for the office, the family's download, the UDISE+ reminder, and the record of each time it is sent (Part 7). In three pull requests: the database first (L8a, migration `20261202120000`, described in `docs/leaving.md`, "The school transfer package"), then Rahat issuing its two documents with the office's side (L8b), then the family's side (L8c), with no database change | yes | In order, after L7; Mac |
| L10 | What a family keeps for 90 days, and the two days' "Your time at the school" page for staff (Parts 8 and 9, answer C; #453). The family's 90 days are built (migration `20261202200000`), and so is erasing the family's diary and Rahat's records of them seven days after (migration `20261202210000`), both described in `docs/leaving.md`, "What a family keeps". The staff's last days are built in the database (migration `20261202230000`, `docs/leaving.md`, "A member of staff's last days"), and so are the "Your time at the school" page and School set-up's box for the days (L10b part 2) | yes; a sensitive change (signing in, children's data), reviewed on Opus 5.5 at high | In order, after L8; Mac |
| L11 | The relieving letter, Rahat's first document about a member of staff (Part 9). Built in the database (migration `20261203090000`) and on the screens (L11b, with no database change), described in `docs/leaving.md`, "The relieving letter" | yes | In order, after L10; Mac |
| L14 | The day-after card in the admin's "Waiting for you", moving up the line if ignored (Part 6). Built: migration `20261203120000` and the card, the leaver's page and the principal's "Ask admin", described in `docs/leaving.md`, "The day-after card"; the open links it does not count are #1192 | yes | In order, after L11 and L2; Mac |
| L16 | The staff handover package: a part for each piece handed over, her handover note from "Before your last day", the page and the PDF, each part opening to its new holder (Part 10). In four pull requests: the database first (L16a, migration `20261211230000`, described in `docs/leaving.md`, "The staff handover package"), then the note boxes and the page (L16b), what each part holds (L16c, with two read-only migrations, `20261213130000`, so the admin sees every test of a class she hands over, and `20261213150000`, so whoever holds a Class teacher part reads how many tests each of its classes has, Harsh's answers of 13 December 2026) and the PDF (L16d). L16b, L16c and L16d are built (the note boxes, the page and the home line; what each part holds, a class part, a Class teacher part and a department part; the PDF; all described there too) | yes (where her handover notes are kept) | In order, after L7, L12 and L15; Mac |

**Screens with no database change, each as soon as what it needs has merged**

| # | Pull request | Database change | Mark |
|---|---|---|---|
| L9 | "Send to the new school" for the office (Part 7, answer B). Built: `sendTransferPackage()`, described in `docs/leaving.md`, "The school transfer package" | no | In order, after L8 and L4; Mac browser check |
| L12 | "After Mrs Gupta leaves" in School set-up: share, swaps to approve, hire text, Apply, "Give remaining" (Part 3). Built: `NoticePlan.tsx`, described in `docs/leaving.md`, "The plan for the notice period" | no | In order, after L6 and L7 (both change the leaver's page in School set-up); Mac browser check |
| L13 | Later payslips and the relieving letter emailed to the leaver (Part 9). Built: `lib/leaving/after-days.ts`, described in `docs/leaving.md`, "Later payslips and the relieving letter by email" | no | In order, after L10, L11 and L4 |
| L15 | "Before your last day" on the leaver's home page (Part 5). Built: `lib/leaving/before-last-day.ts`, described in `docs/leaving.md`, "Before your last day"; her handover notes are in L16b | no | In order, after L7; Mac browser check |

**The working files follow her parts (Part 11; Harsh, 12 December 2026)**

| # | Pull request | Database change | Mark |
|---|---|---|---|
| L17a | Where Rahat's sort of each working file is kept (its part, reason, not sure, the admin's change) with each passage and who dropped it; the files and passages passing to each part's current holder, moving again when a part moves; the passage as its own Rahat document | yes; a sensitive change (children's data) | In order, after L16a (#1200), database slot; Mac |
| L17b | The sorting call: one direct call to Claude Sonnet 5.5 for each file, the checks on its answer, the bank of made-up files and the paid run against them (`lib/leaving/file-sort.ts`); then reading each kind of working file into it | no | Parallel |
| L17c | The admin's "Working files" card on the leaver's page (Rahat's part and reason, the passages, not-sure files first, Change and Drop) and the leaver's read-only view | no | In order, after L17a, L17b and L16b to L16d (the same page); Mac browser check |

That is 17 pull requests, 9 of them with a database change. Numbers follow the order in which each can start.

## 7. Decided by the owner on 29 November 2026

- **1 (a)** plus the school transfer package: a family reads Aarav's pages and documents and messages the office for 90 days after his last day, with the Rahat bar off, and Rahat prepares the package.
- **The notice period** is a setting for each school, for staff and for families.
- **2:** Rahat helps the school adapt during the notice period: share among colleagues, or hire.
- **3 (a):** signatures, notices and files go to whoever holds the post next, else the admin.
- **4 (a):** a last day is never refused for coming at short notice; anything left becomes one card the day after. A sudden leaver keeps access for a couple of days.
- **5 (a):** the leaver sees "Before your last day".
- **A (a)** (the owner's answer 7): free periods, plus one- or two-lesson swaps the admin approves; the timetable maker stays for later.
- **B (a)** (the owner's answer 8): when the family asks, the office sends the package straight to the new school by email; the family has it in Documents too.
- **C (a)** (the owner's answer 9): the two days show only the leaver's own things; later payslips and the relieving letter are emailed.
- **The staff handover package** (the owner, later on 29 November 2026): whenever a member of staff leaves a post, Rahat prepares a package so the work carries over to a colleague or a new hire; its contents were left to the plan (Part 10).
- **A notice is never turned away** (the owner, answering section 7.1's question 4), and **a family that has left can still message the office and the principal** for the 90 days (question 5).

One reading was the plan's, not the owner's, until Harsh confirmed it on 5 December 2026 (audit F-064): everyone on the staff gets the two days, not only a sudden leaver (Part 9).

### 7.1 Readings found while writing the plan into the repository

Writing the plan down against the code on 29 November 2026 turned up five
places where two parts, or the plan and Rahat as built, could be read two
ways. Each has the plan's reading, which builders follow until the owner says
otherwise. The last three went to the owner as questions, answered the same
night.

1. **Check 8's two days.** "Until Wednesday 18 November" means the two days after Mr Khan's last day, Tuesday 17 and Wednesday 18 November. On Monday 16 November itself he is still staff, as every leaver is on their last day.
2. **Short notice, and the refusals that stay.** Decision 4 is about short notice. Rahat's two existing refusals of a last day, a department left with nobody in it and a child's mark in a test after his last day, stay as they are. Harsh said on 5 Dec 2026 (audit F-120) that the last teacher of a subject leaving, such as a school's last Hindi or maths teacher, is not a case to consider at all, so nothing new is built for it. The department refusal never covers a subject department that Rahat works out from who teaches, which has no places in it.
3. **Working files during the two days** (answered: the owner added the staff handover package, Part 10). Part 4 hands the leaver's working files to the post's next holder, and Part 9 shows the leaver their own files for two days. The plan's reading: the files pass to Mr Rao on Friday 1 January, the day after her last day, like every other hand-over (checks 5 and 10), and for Friday 1 and Saturday 2 January Mrs Gupta can still open the files that were hers, to read only.
4. **A family's notice more than 60 days ahead** (answered: "we don't ever want to turn away a notice"). The office can record a leaving at most 60 days ahead. So a family may name any last day; Rahat keeps the notice and fills in the office's "Record leaving" once the day is within 60 days, and the transfer package starts from the notice.
5. **The principal, for a family that has left** (answered: as recommended). Today a family can message the office and the principal (`request_people()`). Part 8 and check 7 name only the office. So for the 90 days the family can still message both, as today.

## 8. The plan's checks, from the owner's answers

1. Greenfield School asks for 30 days' notice. Mrs Gupta gives notice on Monday 2 November for a last day of Thursday 31 December, and the admin confirms it.
2. From Monday 2 November, the admin sees which of Mrs Gupta's five Hindi Sections Mr Verma and Mrs Iyer can take in their free periods, any one- or two-lesson swap that would let them take more, and how many periods are left for a new Hindi teacher. No lesson of theirs moves unless the admin approves that swap.
3. From Friday 1 January 2027, Mrs Gupta teaches none of her lessons: each was handed over by the plan the admin applied, or shows on the Substitution page as needing a substitute.
4. Aarav's transfer certificate, waiting for Mrs Sharma's signature as Class teacher, is signed by 3-A's next Class teacher, Mr Rao, and the office is told.
5. Before the admin saves Mrs Gupta's last day, her page lists every link she has and where each goes. From then on her home page shows "Before your last day", with only the things she alone can finish. On Friday 1 January, if anything still points at her, the admin has one card in "Waiting for you"; otherwise there is none.
6. Aarav's parents tell the school on Tuesday 10 November that his last day is Tuesday 15 December. By 15 December his school transfer package (signed TC, report cards, this session's attendance and marks so far, and the cover page with his APAAR ID and PEN) is in his family's Documents, and the office is reminded to release him in UDISE+. When his parents give the new school's email address and ask, the office presses "Email school", and the new school receives every document by email, each with its check line.
7. Aarav's parents can read his pages and documents, and message the office, until Monday 15 March 2027. From Tuesday 16 March they no longer see the school, and the school still has all of Aarav's records. His sister Diya stays in 1-B, so their parents keep everything for her.
8. Mr Khan resigns with immediate effect, and the admin records Monday 16 November as his last day that same day. The page says it is less than the school's 30 days' notice and still saves it. Until Wednesday 18 November he signs in only to "Your time at the school", with his payslips, his own files, his relieving letter and messages to the office, and sees no child. His November payslip, saved on Tuesday 1 December, reaches him by email with the payslip attached.
9. A new table that names a member of staff, a child or a family cannot merge until it says what happens on a last day.
10. Moving Mrs Gupta's last day to Sunday 31 January 2027 gives January back to her: the handovers start on Monday 1 February instead.
11. Mrs Gupta's last day is Thursday 31 December. On Friday 1 January Mr Verma, who takes Hindi in 6-A and 6-C, opens Rahat's handover package for those two Sections: their periods, the tests held and still to come with the marks entered so far, what is still open about them, her working files for them and her handover note. When the new Hindi teacher joins and the admin presses "Give remaining", she gets the parts for 6-B and 7-B and for the Class teacher post of 6-B. Neither of them sees Mrs Gupta's diary or her chats with Rahat.

12. When Mrs Gupta's last day is saved, Rahat puts each of her working files under one of her parts: "6-A Hindi worksheets, Term 2" under Hindi, 6-A, and "6-B PTM notes" under Class teacher of 6-B, each with a one-line reason the admin sees.
13. "Hindi plan, 6-B" holds a paragraph about Aarav's inhaler. The file goes under Hindi, 6-B, and the paragraph alone goes under Class teacher of 6-B.
14. On Friday 1 January, the day after her last day, Mr Verma, who took Hindi 6-A, receives "6-A Hindi worksheets, Term 2" and nothing about 6-B. Ms Kapoor, Class teacher of 6-B from that day, receives the inhaler paragraph as its own Rahat document, titled "From Sunita Gupta's 'Hindi plan, 6-B'" and tagged Rahat with the reason; the rest of the plan is not in it.
15. A line in the 7-B Hindi plan that only says "7-A is one chapter ahead" goes to nobody else.
16. A file Rahat is not sure of goes as today: the admin's pick, else the Class teacher post's next holder, else the admin. The admin sees it listed first.
17. Before her last day, the admin moves "Unit Test 2 marks draft" from Hindi, 6-C to Hindi, 6-A, and it goes to Mr Verma.
18. Before her last day, the admin drops the inhaler passage, and Ms Kapoor receives nothing from that file.
19. Mrs Gupta sees where each file will go but cannot change it.
20. Mr Verma takes Hindi 6-A and 6-C, and Mrs Iyer is Class teacher of 6-B from Friday 1 January. On Monday 11 January Ms Kapoor joins and becomes Class teacher of 6-B. From that day the 6-B Class teacher files and passages are Ms Kapoor's, not Mrs Iyer's, and Mr Verma keeps the Hindi files.
21. Nobody receives Mrs Gupta's diary, her chats with Rahat, her leave or her pay.

## 9. Issues

The umbrella issue is #1096, with the whole map as a comment. The four staff gaps are filed as their own issues: #1106 (timetable lessons), #1107 (signatures that get stuck), #1108 (no screen to hand over documents) and #1109 (notices still collecting answers). The family gaps stay under #1096 and #453.
