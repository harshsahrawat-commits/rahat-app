---
purpose: What the user journeys are, which journeys exist, how they run, and how they stay true to the product
read_when: Changing a screen a journey walks, adding a flow, or running, adding or fixing a user journey
kind: living
verified: 2026-12-26 at 27476cc
---
# The user journeys

The user journeys are Rahat's standing end-to-end tests: Claude walks the key
journeys of a school's day in a real browser, the way a person uses Rahat,
with the made-up people of Dev School (`supabase/seed.sql`). Unit tests and
the tenant-isolation suite check pieces; a journey checks that the pieces
still add up for a person, so a change that quietly breaks an older journey
shows up before it merges.

The owner chose them on 9 December 2026 ("go as recommended" on the plan's
three questions): the fourteen journeys below as the first set; a check on
GitHub's machines that warns for a trial week and then stops merges; at
night, while the repository is private, pull requests skip it and one run
each morning checks `main`. "On GitHub" below says how that runs.

## The journeys

Each journey is one test whose title is its scene. Every step is a plain
sentence, and a failure names the step that broke ("Step 4: Tarun marks
Aarav on approved leave, Kabir absent and Diya present: ..."). What a journey
expects comes from a decision already recorded, never from what the code
happens to do; changing an expected answer needs that decision named in the
pull request. Each journey names the screens it walks by their routes in
the product map (`walks()` in `journeys/kit.ts`).

| # | Journey | File | Built |
| --- | --- | --- | --- |
| 1 | A child's sick day reaches the attendance register: Pooja (parent; mother of Aarav in 4-A) tells the school Aarav is unwell, Tarun (teacher; Class teacher of 4-A) saves 4-A's attendance register with Aarav on approved leave, Priya (principal) sees it taken, Pooja sees Aarav on leave | `journeys/teachers.journey.ts` | Yes |
| 2 | Leave and its substitution: Tarun applies for a day of Casual leave on the next school day, Priya (principal; approves leave while nobody is Leave approver) approves it, and on the Substitution page confirms Sunita (teacher; Class teacher of 8-A), whom Rahat suggests for period 4, when she is free; Tarun's days left go down by one and Sunita sees the substitution on her calendar, where on a zoomed laptop page no word of the week is cut and today's day stands on one line | `journeys/leave.journey.ts` | Yes |
| 3 | Naming a teacher for a day: Sunita names Tarun to take 8-A's attendance register today (Arun, Accounts, is not offered: only teachers may be named); Tarun finds it under Waiting for you and saves it; Anita (admin) sees what he saved | `journeys/leave.journey.ts` | Yes |
| 4 | A test's marks reach families only when shared: Tarun adds "Unit test 3" out of 25 for 4-A Mathematics; Pooja sees no mark until Publish and Share, then presses See results on a slow connection and is brought to Aarav's results, with his mark; Priya sees the test on 4-A's page | `journeys/teachers.journey.ts` | Yes |
| 5 | A notice reaches the right families: Tarun sends 4-A's parents a notice with a deadline, and his notice offers no Close while that deadline is ahead, since its sender closes it only once it is overdue (decision 11, should-have a46); Pooja finds it under Waiting for you and opens it; then he sends an urgent one with no deadline, whose page has nothing for her to press and which stays under Waiting for you until she clears it (Harsh, 22 December 2026); 8-A's notices under Classes do not show the first. Closing a notice after its deadline is not walked, because a run cannot wait for a deadline to pass; `supabase/rls.integration.test.ts` ("Mrs Rao closes the trip consent the day after its deadline: ...") covers it | `journeys/families.journey.ts` | Yes |
| 6 | A parent's message and the teacher's reply: Pooja asks Tarun for another worksheet; Tarun replies under Messages; Pooja sees the reply; Sunita does not see the conversation. A member of staff who is also a parent is not walked, because the sample school has none: their own family's question stays off their staff lists, with no Decline when opened by its link, and Rahat prepares no reply to it (#934, the coordinator's choice of 22 December 2026); `lib/requests/staff-lists.test.ts`, `app/[school]/requests-reads.test.ts`, `lib/agent/tools/requests-real-reads.test.ts`, `lib/agent/prepare-deps.test.ts` and `lib/requests/staff-reader.test.ts` cover it | `journeys/families.journey.ts` | Yes |
| 7 | A new family applies and the office admits the child: Omkar (office; admits children) opens this session's admission form to parents; the Guptas apply on the public form for Vihaan, Class IV, and get a reference and a private code; Omkar admits him into 4-A from Applications; the Guptas' application page says Admitted; Vihaan is on 4-A's class attendance page for Tarun | `journeys/welcome.journey.ts` | Yes |
| 8 | Salaries reach each person's own payslip: Sunita's My pay says last month is not paid yet; Arun (Accounts; looks after salaries) ticks her paid; her My pay says paid and her payslip opens; Anita (admin) gives Priya (principal) See salaries on her Staff page, and Priya reads last month's salaries and Sunita's payslip with no box to tick, no Upload sheet and no Tick paid (b22, audit F-017); Tarun cannot open hers | `journeys/accounts.journey.ts` | Yes |
| 9 | An issued document can be checked by anyone: Anita (admin) sets the number prefix; Priya writes a bonafide certificate for Aarav (child in 4-A) in her Workspace and issues it; the PDF carries its check code; a visitor types the code on Check a school document and reads that it is genuine, issued by Dev School today, with nothing about the child | `journeys/principal.journey.ts` | Yes |
| 10 | A term's report cards reach the family: Anita sets the number prefix and gives Classes 3 to 5's cards the school's own grades, calling 61 to 70% Well done in place of CBSE's B2 (#512); Tarun (Class teacher of 4-A) sends 4-A's cards to the principal; Priya sees Well done for Aarav's Mathematics (70%) and issues his card; Pooja (parent of Aarav) does not see it yet; after the meeting Tarun shares the remarks and cards; Pooja finds the card under Documents on Aarav's page | `journeys/principal.journey.ts` | Yes |
| 11 | A new teacher joins and signs in: Anita opens Staff, whose six tiles each open their own page (Harsh, 13 December 2026), and from Add person adds Ravi Kumar as a TGT who teaches Science in 8-A; Ravi signs in with the six-digit code sent to his email and lands on Dev School's home; under Marks he finds Science, 8-A; School set-up tells him it is for the school's admin | `journeys/welcome.journey.ts` | Yes |
| 12 | An attendance rule finds a child below it: Anita sets the school's own rule for Class IV at 98% in School set-up, whose row in her side menu is in view on the 1440 x 900 window (#1383), and School set-up shows its areas under five headings, Leave as step 7 under Your staff (audit F-254), and says how Rahat's clock is doing, with Tell Rahat unless it is running (should-have a13); she opens Substitution from her side menu to the days she arranges, since the admin arranges substitutions too (Harsh, 13 December 2026), then sees the principal's tiles under Your school at a glance on her Home, Find child first, and opens Substitutions this month from By teacher (Harsh, 13 December 2026), and opens Fit my school from its own row in her side menu to the box where she asks Rahat for a change in her own words, while Priya has no such row and its address tells her it is for the school's admin (decision card D-0010, the owner, 8 December 2026); Priya finds Aarav with Find child on her Home and opens his page (audit F-160, Harsh's choice (a) of 22 December 2026); Priya's Attendance rules list shows Aarav (never above 95.5% once 10 days are marked) below it, and the journey stands aside before 14 April, when Rahat gives no verdict yet; from Your Class, Tarun opens the letter to Aarav's family | `journeys/admin.journey.ts` | Yes |
| 13 | Feedback reaches the Rahat team: Tarun sends an idea under Feedback and ideas; Anita (admin) asks under Fit my school that Tarun mark 4-B's attendance register on Fridays, and the request shows Sent with "With the Rahat team. You'll have an answer by 8 AM on …" (the test stack has no model key, so Rahat's reading cannot run and the request goes to the team, as a reading that fails does; decision card D-0011, docs/fit-my-school.md); Tara (Rahat team; on no school's staff) signs in with her password and her authenticator app's code, finds the idea in Dev School's case file, finds Anita's request in the team's Fit my school requests and asks her a Question; Anita reads it on Fit my school and answers, and the request is Sent again; Tara reads her answer with the request back With the team; and Tara cannot open Dev School's Students page. Rahat's reading itself (Ready with cards, Not possible) is not walked, because the test stack has no model key; `supabase/rls.integration.test.ts` and `app/actions/fit.test.ts` cover it | `journeys/team.journey.ts` | Yes |
| 14 | The doors stay shut: Omar (principal at Other School) on Dev School's Students page, Pooja on Diya's page, a visitor not signed in on Dev School's home | `journeys/doors.journey.ts` | Yes |
| 15 | A staff member's page: Tarun opens his page from Your page on My details and sees Class teacher of 4-A in the school's records with his substitutions and leave, beside what Rahat has learned, still empty because no work records of his show a pattern; he asks the admin to change it with Request change; Anita (admin) finds "My page" under Messages; Sunita finds him under People in her side menu (Harsh's answer (a), 14 December 2026) and reads his Class and what Rahat has learned on his page, nothing of his pay, and no Request change or Delete, which are his alone (every employee reads it, Harsh, 14 December 2026; the memory page plan, P2, P5, P6 and P8). A Part B line and its Delete are not walked, because the test stack's sample school has no past work records and runs no nightly checks; `lib/staff-page/staff-page.integration.test.ts` and `app/actions/staff-page.test.ts` cover them | `journeys/teachers.journey.ts` | Yes |
| 16 | A child's page: Sunita (teacher; Class teacher of 8-A), who is given none of Aarav's subjects (child in 4-A; the sample timetable has her teach 4-A's Hindi, but reading a child's details follows teaching assignments, not the timetable), finds him under Students and reads his "In an emergency" box (blood group, conditions, allergies, and Pooja, his mother, as main contact), but not his health notes or what Rahat has learned about him; Arun (Accounts; looks after salaries) reads the same box; Tarun (Class teacher of 4-A) reads the box, the health notes, "What colleagues know" and "What the numbers show"; Arun opens Aarav's attendance page and is told there are no days he can see, and Tarun reads Aarav's marked days there, month by month (the page an attendance line opens, Harsh, 16 December 2026; every employee sees the box, Harsh, 14 December 2026, in place of audit F-003's readers for these facts; the memory page plan, check 4, P1 and P8). Omkar (office; admits children) then types Aarav's APAAR ID on his page; Tarun does not read it there, and Pooja reads it under Details on her page with no box or button to change it (the families-own-details plan, check 8; teachers do not read it, the coordinator's reading of 21 December 2026). That it prints on his transfer cover page is covered in `supabase/rls.integration.test.ts`, because the cover page is printed only after a last day. A line in either part, its Wrong or Not useful, and what the family was told are not walked, because the test stack writes no note lines (`MEMORY_NOTE_LINES` is off) and runs no nightly checks; `supabase/rls.integration.test.ts`, `lib/memory/child-page-lines.test.ts` and `app/actions/memory-page.test.ts` cover them | `journeys/teachers.journey.ts` | Yes |
| 17 | A leaver's notes reach whoever takes her work (#1337): Anita (admin) adds Neha Kapoor as a TGT teacher, saves today as the last day of Sunita (teacher; Class teacher of 8-A, teaches 8-A and 4-A's Hindi), and under "After Sunita leaves" gives everything nobody has taken to Neha from tomorrow; Sunita finds Handover notes under Before your last day and saves a note for Hindi, 4-A; Anita opens Sunita's handover from her page and reads that Hindi, 4-A is taken by Neha from tomorrow, with the note, and the PDF she downloads holds it too; Neha, signed in today, has no Handed over to you and reads "There is nothing here for you." on the handover, because each part opens to whoever took it only from the day after the last day (Harsh, 3 December 2026). A run cannot wait for tomorrow, so Neha's view from the day after is checked on a real database instead ("check 2: on Thursday 31 December Mr Verma sees nothing of her package; on Friday 1 January he sees two parts ...", `supabase/rls.integration.test.ts`) | `journeys/welcome.journey.ts` | Yes |
| 18 | Rahat stops telling families on its own: Priya (principal) finds Rahat to families On under Your school at a glance on her Home, turns it off, is asked first, and the tile says Off since today, by her, as the principal may switch direct sending off for the school (audit F-044, Harsh's answer (a) of 5 December 2026); Anita (admin) sees it Off on her Home and turns it back on, since it works both ways and the admin has it too (21 December 2026), and the tile says On again, by her | `journeys/principal.journey.ts` | Yes |
| 19 | A family keeps a child's details right and confirms them, and the office reads them: Pooja (parent; mother of Aarav in 4-A), who holds the family's only sign-in and so is not asked "Who is this?", changes the family's address under Details on Aarav's page and adds his Aadhaar, which she left blank at admission; each applies when she saves it, with nobody approving it (while the address is still being saved on a slow connection, no other detail opens, #1592), and Changes shows each with "Updated by Pooja Parent Test (mother)" and the day; the admission number, which the school keeps, has no Change (a change applies on save and the page keeps who changed what, Harsh, 23 September and 2 December 2026, audit F-004, F-007, F-008, F-010; the families-own-details plan, P2); she taps Confirm under Confirmation, and it reads "Confirmed by Pooja Parent Test (mother)" with the day (the plan's check 6 and reading 4, P5); then Omkar (office; admits children) opens Aarav's record and reads the address and Aadhaar under Personal details, Pooja's two changes under Changes by the family, with nothing there to change (the database refuses the office and the admin, audit F-001 c; P2b), and the same confirmation line under Confirmation (P5). Asking a family to check one detail or a Section's families to confirm is covered by `app/actions/family-confirm.test.ts` and `supabase/rls.integration.test.ts`. "Who is this?" with two parents, a parent who signs in separately and the refusals are not walked, because the sample school has one parent per child; `app/api/parent/children/[studentId]/details/route.test.ts`, `lib/parent/details.test.ts` and `supabase/rls.integration.test.ts` cover them | `journeys/families.journey.ts` | Yes |
| 20 | A family pays its fees by UPI: Anita sets the number prefix; Pooja (parent; mother of Aarav in 4-A) opens Fees, presses Pay for Aarav's fees due so far, sees what they come to head by head (What you pay; Harsh, 22 December 2026), sees the school's UPI QR, types her bank reference and presses I've paid; Arun (Accounts; keeps fees) finds it under To confirm and confirms it, and Rahat makes receipt DEV/FR/…; Pooja's Fees says Tuition is not marked for income tax yet, Arun marks it Counts on the Fee plan page, and Pooja gets fee certificate DEV/FT/…, downloads it and finds it in Aarav's Documents; Arun's Fees not paid lists Kabir (4-A, nothing paid) but not Aarav, except on 1 April, when nothing has fallen due late; on Online payments Arun sees the school's UPI ID devschool@okaxis with no Save, because only the admin sets or changes it (Harsh, 22 December 2026); Priya (principal) sees only her Fees tile, what is paid of what has fallen due and how many families are late; Tarun (Class teacher of 4-A) cannot open Fees not paid (the fees plan's checks 6 and 9, Harsh, 21 December 2026, and the fee certificate's checks 1 and 4, 22 December 2026). Not received, the bank transfer and Record payment at the counter are not walked; `supabase/rls.integration.test.ts` and `lib/fees/*.test.ts` cover them | `journeys/accounts.journey.ts` | Yes |
| 21 | A family keeps a child's health right, and a teacher adds a dated note: Pooja (parent; mother of Aarav in 4-A) changes Aarav's regular medicines under Health on his page (medicines, because journey 16 reads his allergies as the sample school has them), and Changes shows it; Tarun (teacher; Class teacher of 4-A) then reads under For your information on his home page that Pooja changed Aarav's regular medicines, with the new medicines and "Your class", opens Aarav's page from that line, reads the new medicines under Health with no Change for him, and adds a dated note that shows under Dated notes with his name (the family keeps a child's standing health facts, with the medical room, Harsh, 5 December 2026, audit F-002 b, F-003; a health change is told to the child's Class teacher and the medical room, a name or date-of-birth change to the office, and a phone, address or email change to nobody, Harsh, 21 December 2026, the families-own-details plan, Q1 a; whoever reads a child's full health but the admin adds dated notes, and only the family and the medical room change the facts, reading 1 of that plan). The medical room's line, the office's and the people told nothing are not walked, because the sample school has no nurse; `supabase/rls.integration.test.ts` covers them | `journeys/families.journey.ts` | Yes |
| 22 | A Leave approver for a department: Anita (admin) gives Arun (Accounts; looks after salaries) "Leave approver" for the Office on his page by ticking Office; Omkar (office; admits children; in the Office) applies for a day of Casual leave on the next school day; Priya (principal) is not asked to decide it; Arun finds it under Waiting for you and approves it (approving leave is an add-on responsibility any employee can hold, one approver for the teachers and another for a department, Harsh, 5 December 2026, audit F-059). A switched-off department, an ended place in it and the guard's refusals are not walked; `supabase/rls.integration.test.ts` covers them | `journeys/leave.journey.ts` | Yes |
| 23 | A family keeps its own contact email: Pooja (parent; mother of Aarav in 4-A) adds her work email as her contact email under Parents on Aarav's page; Rahat emails a six-digit code to the new address, and the address is hers only once she types it back; the email she signs in with is told before that code goes out, and again of the change, and what to do if it wasn't her; Changes shows "Pooja Parent Test's contact email" updated by her; My details shows the email she signs in with and no Change email, because the school's office changes it; she signs in again and the code reaches the email she signs in with; then she removes the contact email, which Rahat first asks about, "You are about to delete the contact email … Do you still want to delete it?", and both addresses are told (every delete asks first, Harsh, 22 December 2026; the office keeps the email a parent signs in with and the parent keeps her own contact email, Harsh, 5 December 2026, audit F-011 b; a new contact email gets a one-time code first, and everything else Rahat emails the family goes there, the families-own-details plan, reading 5 and check 5, P4). The office changing a sign-in email on the child's record, wrong and expired codes and the pace are not walked; `app/api/parent/children/[studentId]/details/email/route.test.ts`, `app/actions/my-details.test.ts` and `supabase/rls.integration.test.ts` cover them | `journeys/families.journey.ts` | Yes |
| 24 | A lesson plan reaches a colleague only when its owner shares it: Tarun (teacher; Class teacher of 4-A) writes a plan in his Workspace, types "@Sun" and picks Sunita (teacher; Class teacher of 8-A) from the colleagues Rahat offers, and her name goes on the page; Rahat asks "Share with Sunita Teacher Test?" and shares nothing by itself, so Sunita cannot open the plan; he keeps typing and his words, spaces included, go on the page while the question waits, and Tab reaches it; naming Priya (principal) before he answers brings a fresh question about her, at Can view, which he leaves with Not now; Tarun presses Share, to view; he types one more line, presses Calendar before the page has saved, comes back by the Workspace and the line is there (#1633); he presses Messages and then Back before Messages has loaded, and the plan stays on screen (#1657); Sunita finds the plan under Shared with me and reads her name in it ("@" picks the person, then a share step confirms, Harsh, 5 December 2026, audit F-272) | `journeys/teachers.journey.ts` | Yes |
| 25 | A school's houses, clubs and teams: Anita (admin) opens Clubs, houses and teams from School set-up, makes the house Udaigiri in green, is refused a second Udaigiri, makes the Chess Club that meets "Fridays, last period", puts Sunita (teacher; Class teacher of 8-A) in charge of it, closes a team made by mistake, asked first, which then waits under Closed (ending Sunita's time in charge of that team first loses nothing typed in its open form), and gives 8-A its houses: "Share evenly" puts Meera and Rohan in a house each, she moves Meera by hand, and only Save keeps it; then Sunita, whom Anita has put in charge of Udaigiri too, opens it from Your responsibilities on her home page, names Meera its captain and takes the post away again, asked first, while Tarun (teacher; Class teacher of 4-A) reads who the captain is and has nothing to press (Harsh, 22 December 2026: build them now; `docs/school-architecture.md`, "Houses, clubs and teams"). The children of a club and the family join it as their screens are built | `journeys/clubs.journey.ts` | Yes |
| 28 | A consent slip signed in ink counts: Anita sets the number prefix; Priya (principal) issues a science centre trip consent form as a circular; Tarun (teacher; Class teacher of 4-A) sends 4-A's parents a notice carrying it, each family signing once by the deadline; Aarav's family returns the printed slip signed in ink, so beside Aarav under Families who haven't done it Tarun presses Signed on paper, chooses a photo and cancels, and opened again the photo box is empty, so Save asks for a photo; he chooses the slip's photo and Gave consent, and saves; Aarav leaves the list, the form's Answers say 1 family has signed with "I give consent · Signed on paper" and the photo downloads; Aarav's page lists the form under Signed forms, signed on paper, with Download photo and, for Tarun who recorded it, Mistake; Pooja (parent; mother of Aarav in 4-A) opens the notice, which says it was signed on paper with her answer and asks her to sign nothing, and Aarav's Documents on her page list it with the photo; Tarun then presses Mistake and Mark mistake, the form leaves Aarav's Signed forms, Aarav is back under Families who haven't done it, and Pooja's notice asks her to sign again with nothing signed on paper in Aarav's Documents (Harsh, 22 December 2026, should-have a80, option a; the mistake mark is the coordinator's choice of 22 December 2026, for Harsh to overrule) | `journeys/forms.journey.ts` | Yes |
| 29 | A family asks the school for a certificate: Anita sets the number prefix; Pooja (parent; mother of Aarav in 4-A) asks under Ask for a certificate for Aarav's bonafide certificate, for his passport; Omkar (office; admits children) finds it under Waiting for you, makes it from Aarav's page and sends it with Request issue, whose note already says who asked and what for; Priya (principal) issues it from her Waiting for you; Pooja finds it under Aarav's Documents, her request says it is issued with its number, and Omkar's list no longer asks for it (the office plan's A3) | `journeys/principal.journey.ts` | Yes |
| 30 | Homework: Tarun (teacher; teaches Mathematics in 4-A) sets homework for the next school day, and two more pieces; they stand under their day, as set by him; he corrects a page number and the piece says it was changed; he deletes it once Rahat has asked (the homework plan's checks 1 and 5, 22 December 2026) | `journeys/homework.journey.ts` | Yes |
| 32 | A PDF becomes a document: Tarun (teacher; Class teacher of 4-A) uploads the Sports Day circular, a PDF whose second page is a scan, and presses Make document; Rahat has said fonts and colours don't come across, and names page 2 as a picture before the document opens; the document has the circular's heading, whole paragraphs, bold words, list, table and logo, he edits it, and Open original goes to the PDF, still as it was; Sunita (teacher; Class teacher of 8-A), whom he only shared the PDF with, has no Make document | `journeys/teachers.journey.ts` | Yes |
| 35 | A child's move to another Section is planned: Anita (admin) adds Section B to Class IV under School set-up's Classes, opens Diya's record (child in 4-A), presses Move, chooses 4-B and keeps tomorrow, the first day the form offers; before Plan move the form lists the four groups Diya leaves in 4-A and the four she joins in 4-B from tomorrow (Rahat shows which groups end and which begin, the office release's A4, Harsh, 2 December 2026; a whole Section's subjects follow the child, #1001, Harsh, 18 December 2026); after Plan move her record says "Moves to 4-B from" tomorrow, with Call off; Tarun (teacher; Class teacher of 4-A) is told nothing yet on his home, and Diya is still on today's 4-A class attendance page (a move for a later day is a plan that Rahat makes at five past midnight in India on its day, and Class teachers hear of it on that day while the line on the child's record shows it until then, the coordinator, 22 December 2026). The move made on its day, a refused run and Call off are not walked, because a run cannot wait for tomorrow; `supabase/rls.integration.test.ts` and `app/actions/section-move.test.ts` cover them | `journeys/welcome.journey.ts` | Yes |
| 36 | Several dated remarks through the term (Harsh, 5 December 2026, audit F-267): Tarun (teacher; Class teacher of 4-A) writes a remark about Aarav's Mathematics, then adds a second; both stay, each with its day, and Change opens the first in the box; words he starts in a new box and leaves unsaved to look at the second are back when he returns to New remark (review of #1614); he starts changing the second, leaves it unsaved, and shares 4-A's remarks after the meeting by links alone; back on Aarav's page the new remark's unsaved words are still there, the change to the shared one is not in a box but shown above it with a line saying why, and Save goes back to the list (review of #1614, second reading; #1647); he sees both shared remarks under What you wrote before, each with the day written, in the order he wrote them, and Pooja (parent; mother of Aarav in 4-A) reads both on Aarav's page, each "Written by Tarun Teacher Test on" its day, in the order he wrote them; he leaves unsaved words about Aarav, writes and saves a remark about Diya, and the words are still there when he opens Aarav again (#1637); then, while he changes a remark and writes another, 4-A's remarks are shared from another tab, and Save keeps the new remark and stays on Aarav's page to show him the change that could not go in, until he presses Done (#1647); the answer to his next Save is lost on the way back, Try again brings his words back, he cuts them and pastes them back, and the remark is written once (#1638); the answer to the Save after is lost too, he improves that remark with Change, and Save on his first words, still waiting in the new box, leaves the improved remark as it is, says the earlier Save wrote it, and Save again keeps them as a new remark (part 56's review of #1763) | `journeys/teachers.journey.ts` | Yes |
| 37 | A test before and after Publish (Harsh, 22 December 2026, audit F-268): Tarun (teacher; Class teacher of 4-A, teaches its Mathematics) adds Unit test 6, gives Aarav 15 and deletes it, after the box every delete opens says its 1 mark goes with it and asks "Do you still want to delete it?", and lands on 4-A Mathematics's tests with Unit test 6 gone (deleted any time before it is published, its marks with it, pick c); he adds Unit test 7, gives only Aarav a mark and presses Publish, Rahat asks "2 children have no mark. Publish anyway?"; while it asks he gives Diya 14 and the question now says "1 child has no mark. Publish anyway?" (its number follows the sheet, part 55's review of #1740); once published Kabir reads "No mark yet", never 0, Diya has her 14, and Unit test 7 has no Delete (published with gaps after a warning, pick b); he unpublishes it, presses Publish, types Kabir's 9 and presses the button from inside the box, and that one press publishes (#1757); a 25 typed there first, out of 20, is not published and Rahat says whose mark to correct (#1782) | `journeys/teachers.journey.ts` | Yes |
| 39 | A child collected early reaches his Class teacher and his family: Anita (admin) chooses Family list under Early collection in School set-up, where every school starts at Off (audit F-100 c); Pooja (parent; mother of Aarav in 4-A) adds Ramesh Test, Aarav's grandfather, under Early collection on Aarav's page, and the list shows she added him (audit F-012 c); Omkar (office; admits children) opens Aarav's record, presses Collect early, picks Ramesh and Photo ID and records it; Tarun (teacher; Class teacher of 4-A) reads under For your information on his home page that Aarav left early, collected by Ramesh (grandfather), and "Left early at" beside Aarav on 4-A's class attendance page; Anita picks Office list and presses Save, and Rahat asks first, "You are about to remove everyone the families have listed to collect a child early.", because that would take Ramesh off Aarav's list; she presses Cancel and Family list stays (every delete asks first, Harsh, 22 December 2026); Pooja reads under For your information that Ramesh collected Aarav, with the ID the office checked and who recorded it (docs/early-collection.md). Parents only, the office's list, Wrong entry and the refusals are not walked; `supabase/rls.integration.test.ts`, `app/actions/early-collection.test.ts` and `app/api/parent/children/[studentId]/early-collection/route.test.ts` cover them | `journeys/families.journey.ts` | Yes |
| 47 | Families come to the parent-teacher meeting at their child's time: Anita (admin) adds a PTM for Class IV on the next school day in School set-up's Calendar and, on Settings, sets the first slot at 9 am with 2 roll numbers a slot, 30 minutes each; Tarun (teacher; Class teacher of 4-A) sees on Your Class the meeting's day, Aarav (roll number 1) and Diya (2) at 9 am to 9:30 am and Kabir (3) at 9:30 am to 10 am; Pooja (parent; mother of Aarav in 4-A) sees on her School calendar "Aarav Test: 9 am to 9:30 am (roll numbers 1 to 2)" (each school sets the times by roll number at onboarding, such as roll numbers 1 to 15 in the first hour, Harsh, 5 December 2026, audit F-286). A child with no whole roll number, whom Tarun sees under No time and whose family is told to ask the Class teacher, is not walked, because every child of the sample school has one; `app/[school]/your-class/ptm.test.ts` and `lib/calendar/parent.test.ts` cover it | `journeys/welcome.journey.ts` | Yes |

The 14 journeys of the plan are in place; journey 15 joined with the staff page and journey 16 with the child's page (14 December 2026), journey 17 with the staff handover package (22 December 2026, #1337), journey 18 with the principal's switch for Rahat's messages to families (22 December 2026), journey 19 with a family keeping its child's details (22 December 2026), journey 20 with fees paid by UPI (22 December 2026), journey 21 with a family keeping its child's health (22 December 2026), journey 22 with a Leave approver for a department (22 December 2026, audit F-059), journey 23 with a family keeping its own contact email (22 December 2026), journey 24 with sharing a document by "@" (22 December 2026), journey 25 with houses, clubs and teams (22 December 2026), journey 28 with a consent slip signed on paper (22 December 2026), journey 29 with a family asking for a certificate (23 December 2026), journey 30 with homework (22 December 2026), journey 32 with a PDF made into a document (22 December 2026, audit F-271), journey 35 with planning a child's move to another Section (22 December 2026), journey 36 with several dated remarks (22 December 2026), journey 37 with deleting a test before Publish and publishing with gaps (22 December 2026), journey 39 with early collection at reception (22 December 2026), and journey 47 with parent-teacher meeting times by roll number (23 December 2026).

Journeys that add people to the school (7, 11 and 17), and journey 35,
which adds 4-B and plans a child's move into it, live in
`journeys/welcome.journey.ts`, which runs last: Playwright takes the files in
the order of their names, and the journeys before it count the children of
4-A and the teachers free for a substitution as the sample school has them.
A new journey that adds people goes there too. Journey 47 lives there as
well, because the remarks and report cards of journey 10 would otherwise see
its parent-teacher meeting. Journey 17 also ends Sunita's
work at the end of today, so it stays the last journey of that file, and of
the run.

## The kit

`journeys/kit.ts` is the one way every journey, and any walk-through of a
single change, uses the running app: `cast.as("tarun")` opens a browser at
1440 px with that person signed in by the six-digit code from the test
mailbox, behind a stand-in for Cloudflare's robot check; `cast.asTeam("tara")`
signs in a member of the Rahat team by password and then the authenticator app's code, worked out from the seed's made-up key; `cast.asNewcomer(name, email)`
signs in someone the journey itself added, such as a new teacher, by the
code sent to their email; `cast.visitor()` opens one
with nobody signed in; `step()` names each step. Every run keeps a picture of
each person's last screen, and a failed journey keeps a short video of each
person's screen too.

Every press, choice and keystroke waits until React has taken over the box
or button it lands on. A page that arrives by a full load (an address, a
reload, or a plain link) is drawn by the server first, and text typed before
React takes over is wiped when it does; a person is slower than that, a
script is not. The kit waits in one place, so no journey has to.

Every address a journey opens starts from a quiet page: the kit first waits
(at most 3 seconds) until the page before has no request in flight, because
opening an address while that page is still working can make Chrome cancel
it (`net::ERR_ABORTED`, #1359, journey 11's last step). If an address still
fails to open, the error lists the requests still open and the page's last
moves, so the cause is on the check's result.

A family's pages are opened at a family's pace. Each family page reads the
parent's children and waiting confirmations when it opens, and the server
allows one sign-in 30 of each a minute; one opening of `/parent` makes up to
six. Journeys 19 and 21 open Pooja's pages in the same minute, and three
checks of #1518 failed when the server answered "Too many at once" and her
home showed "Couldn't load" (#1524). So before a person opens an address, the
kit waits while their last minute already holds 20 of either read, and says
so in the check's log (`journeys/family-pace.ts`).

A failed journey is never run again to look for a pass (`retries: 0` in
`journeys/playwright.config.ts`, the owner's rule of 8 December 2026): one
that fails only sometimes is a bug to find. The first run of journeys 3 and
4 found two: Next.js 15.5's stuck redraw (#252) on the naming box's list and
on Add test's move to the new test, fixed in #1309.

## Today is a school day

The check never walks across midnight in India: Rahat's "today" comes from
the real clock of its server and database, so each of the check's two halves
runs `journeys/wait-for-new-day.ts` before it makes the test stack, and waits
for the new day when less than 25 minutes of it are left. A run by hand on
your own machine does not wait.

Journeys take the attendance register today, so a run on a Sunday, a
Saturday the school takes off or a holiday would fail for the wrong reason.
Before they start, `journeys/school-day.ts` asks Rahat's own calendar rule
(`schoolDay()` in `lib/calendar/days.ts`) whether today is open for each
Class of Dev School, and when it is not, adds what an admin would: the
school's week ("every Saturday open", the old rule's own week) when the
session has none, as the seed has none; a working day for today for the
whole school; and one for any Class a holiday of its own still closes. It
writes only to the local test stack's database and refuses any other
address (`journeys/school-day-rule.ts`, tested in `school-day-rule.test.ts`).

A journey that needs a later day (leave applied for a day ahead, a notice's
deadline) takes `nextSchoolDay()` from the kit: the first day after today
open for every Class, which the setup works out by the same rule and hands
over in `JOURNEY_NEXT_SCHOOL_DAY` (`nextOpenDay` in `school-day-rule.ts`).
On the session's last school day there is none, and those journeys say so.

## On GitHub

A workflow runs them on GitHub's machines, on a test stack made for the run
and thrown away with it (`.github/actions/test-stack`: the local
Supabase stack with the sample school, a production build pointed at it,
Playwright's Chromium). Nothing reaches production.

- **"User journeys"** (`.github/workflows/journeys.yml`) walks every journey
  on each pull request to `main` while the repository is public, in two jobs
  side by side. While it is private (at night, when the Mac runs the other
  two required checks and cannot run the journeys) pull requests skip it, and
  GitHub counts a skipped check as passed. Every morning at 6:30 AM IST it
  walks them all on `main` whatever the visibility; that run's summary lists
  the commits merged since the last morning run that passed, so a journey
  that fails that morning points at the night's merges, and the thread that
  merged one fixes it or reverts it first. Each person's last screen, and on
  a failure their video, stay in the run's artifacts for 14 days.
- **"Every door"** (`.github/workflows/every-door.yml`) runs the product
  map's photo run (`scripts/product-map/capture.mjs`: every screen, as every
  kind of person, compared with who `docs/product-map/screens.json` says may
  get in) every Saturday at 7:30 AM IST on `main`, by hand from the Actions
  tab, and on a pull request that changes the run itself while the
  repository is public. Its summary lists each visit that differs, and its
  artifacts keep `results.json` and the picture of each differing visit for
  14 days. It is not a required check.

"User journeys" is one of `main`'s required checks
(`.github/rulesets/main.json`), so a red check stops the merge. It warned
only, for a trial week from 12 to 21 December 2026, in which it never
failed; then its last job, "User journeys", joined the ruleset, as the
owner chose on 9 December 2026 (answer 1b). It passes only when every
journey passed and is skipped exactly when the journeys are; GitHub counts
a skipped check as passed, so a pull request pushed at night can merge,
and "Promote migration" judges a skipped run the same way. `journeys/when-the-check-runs.test.ts`, part of `npm test`,
holds the workflow to that: it works out each job's condition for a public
and a private pull request, the rules robot's copies, the morning run and a
run started by hand, and runs the verdict's own script for each result.

## Running them

On the local stack and a production build on port 3000. The kit stands in
for Cloudflare's robot check on the sign-in page; Auth accepts the stand-in's
token through the always-pass test secret in `supabase/config.toml`, which
needs the internet. In a Claude cloud thread,
`.claude/skills/verify/start-in-the-cloud.sh` starts the stack and the app; on
any other machine that cannot reach Cloudflare, start the stack from a copy of
`supabase/` whose `[auth.captcha]` has `enabled = false`, as that script does,
never by changing the repository's own file (the runs on GitHub switch it off
in their throwaway checkout, so a run never waits on Cloudflare).

```sh
supabase db reset          # a fresh Dev School: journeys change it as they go
npm run build && npm start
npm run journeys           # all of them, one at a time
npm run journeys -- -g "sick day"   # one journey, by words of its title
```

`JOURNEY_BASE_URL`, `JOURNEY_DATABASE_URL` and `JOURNEY_MAILBOX_URL` point a
run elsewhere on the same machine. Results and pictures go to
`journeys/results/`, which Git ignores. No journey calls Claude, JEV or
Sarvam, so a run spends nothing on models.
