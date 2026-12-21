---
purpose: Where Rahat's build stands and what comes next, so a fresh Claude Code project can carry on without the old project's memory
read_when: Starting a new Claude Code project or session on Rahat, or choosing what to build next
kind: plan
delete_when: Every must-have below is built, or the owner moves what is left into docs/build-plan.md
verified: 2026-12-21 at c05f76b
---

# Hand-over

Written on 21 December 2026, at `main` c05f76b, when the owner asked that the work be able to move to a fresh Claude Code project at any time. The rules stay where they are: `CLAUDE.md`, `docs/working-rules.md` and `docs/code-review.md`. This file holds only what a new project would otherwise have to ask the owner again.

## Where things stand

- The five capabilities and the school work under them are built for the staff and the admin: attendance, leave and substitution, the timetable, marks and tests, report cards, notices, requests, the calendar, documents, the Rahat bar, memory, habits, leaving, admissions and the first step of the office (the office box). `docs/build-plan.md` is the plan of record.
- Production (Supabase `rahat-v1`) holds no accounts, only schema; all data anywhere is made up. NextGen, the made-up school, lives on the owner's Mac on the local stack.
- Migrations reach production through the GitHub job "Promote migration" (`CLAUDE.md`, "Claude Code projects").
- The owner's goal for 31 December 2026: a launch video, a demo video and a few feature videos. His order (21 December): be sure everything planned is built; load NextGen and run it as a school with agents acting as its users, fixing what they find; then the videos.
- On 21 December every plan was checked against the code: 250 items, 136 built. The check found 114 others; one of them, the Rahat bar answering from the school's rules, merged afterwards (#1471), and the School rules page merged too, all but its side-menu row (#1468). The 113 left were sorted into what a school needs on its first day (below); the rows still in progress at that check were read again at c05f76b.

## What a school needs first

Sorted on 21 December 2026 from the owner's recorded decisions. Must-have: a real school cannot start safely or correctly without it, or what is built goes against the owner's decision. Should-have: a school can start, but would miss it in its first term. Later: the owner parked it, or it needs something that does not exist yet (phone apps, fees, real use). One database change goes in at a time.

### Must-have (38)

| Area | Item | Needs first | Simulation | Videos |
|---|---|---|---|---|
| Families | Plan the parents' round with Harsh |  |  |  |
| Families | Family's page to change and confirm a child's details | Plan the parents' round with Harsh | yes |  |
| Families | Only the family changes a child's name, birth date, address, health | Family's page to change and confirm a child's details | yes |  |
| Families | Two emails: sign-in kept by office, contact by parent | Family's page to change and confirm a child's details |  |  |
| Families | Family address once; APAAR ID and PEN on the record |  | yes |  |
| Families | Office types APAAR and PEN, sends 'Ask the family to check' | Family address once; APAAR ID and PEN on the record | yes |  |
| Families | Parents record health conditions, staff add dated notes | Family's page to change and confirm a child's details | yes |  |
| Privacy | Admin no longer records health |  |  |  |
| Privacy | 'See only' health ability for teachers | Admin no longer records health |  |  |
| Privacy | Check full health notes reach only the decided list | 'See only' health ability for teachers |  |  |
| Privacy | Stop the parents' 'last looked' mark |  |  |  |
| Privacy | Delete a data upload once read in |  |  |  |
| Privacy | Salary questions reach only Finance with payslip access |  |  |  |
| Privacy | Admin adds each Office clerk; nobody joins alone |  |  |  |
| Privacy | Each school picks who issues each kind of document |  |  |  |
| Rahat itself | Rahat judges which notes reach parents (switched on) |  | yes | yes |
| Rahat itself | Principal's switch to stop Rahat's direct sends | Rahat judges which notes reach parents (switched on) | yes |  |
| Rahat itself | Warning before Supermemory credits run out |  |  |  |
| First school | Stronger Rahat team sign-in (#1003, #1022) |  |  |  |
| First school | Second copy of uploaded files |  |  |  |
| First school | Onboarding-week questions for each school |  |  |  |
| First school | A real school on the live system | Stronger Rahat team sign-in (#1003, #1022); Second copy of uploaded files; Onboarding-week questions for each school |  |  |
| First school | Check Supermemory search works live | A real school on the live system |  |  |
| Finishing | Holidays inside a leave, school's choice |  | yes |  |
| Finishing | School rules page's side-menu row |  | yes | yes |
| Finishing | Button words: 53 long labels left |  | yes | yes |
| Finishing | Leaver's handover journey (#1337) |  | yes |  |
| Testing | NextGen loader second half |  | yes | yes |
| Testing | NextGen records added each day | NextGen loader second half | yes |  |
| Testing | NextGen runs as a school for several days | NextGen records added each day | yes | yes |
| Testing | Documents checked on NextGen at full size | NextGen loader second half | yes |  |
| Testing | Whole-school user journeys |  | yes |  |
| Testing | Launch, demo and feature videos | NextGen runs as a school for several days |  | yes |
| School work | School's own grade bands on report cards (#512) |  | yes | yes |
| Fees | School's fee plan, what each child owes, concessions |  |  |  |
| Fees | Record a payment with a receipt | School's fee plan, what each child owes, concessions |  |  |
| Fees | Fees not paid, principal's tile, tax certificate | Record a payment with a receipt |  |  |
| Fees | Parents see fees; UPI QR payment ready to test | Record a payment with a receipt |  |  |

The families' items (the owner's lane E) overlap the office plan's step A2, "Your child's details", and start with a short planning session with the owner on the parents' side.

Fees became a must-have on 21 December 2026 (the owner): the core (a fee plan by head, a payment recorded with a receipt, who has not paid and the principal's tile), plus the UPI QR payment built and ready to test with the owner's own QR, so a school only adds its own QR when it joins.

### Should-have (40)

Parents confirm details each session, Admin sees Rahat's clock is running, Duty and training leave questions at onboarding, Every test has the day it was held, Several dated remarks per subject, Section allotment screen, Next year's Sections placed by the chosen teacher, Move a child to another Section mid-year, Long-leave plan by an AI model (F-279), Long-leave plan by an AI model, Leave approver for a department, Principal's home part 2: staff, a Class, wellbeing, Principal's home: staff under her, Class picture, Principal sees pay names per school, Admin account handed on when the admin leaves, Check the last leaving items one by one, Leaver access days set per school, Admin invites families to a meeting like a notice, Late payslip question climbs to the principal, Close an overdue family deadline without withdrawing, Parents' quiet hours follow the school (#707), Upload a paper consent signed in ink, Share by typing @name, Who may collect a child early, ID check, Ask the office for a certificate, Clubs, houses and teams, Medical room, Sports, Library, Transport departments, Board circulars each morning, Turn on the daily circulars check, Marks and tests defaults (F-268), Voice trial verdict (Sarvam), First run of the spoken request bank, Speak to the bar, switched on for schools, Ctrl+K opens the bar, checked on laptops, Fit my school: admin asks for changes in her words, Apply the school's plan, the rest, Week-two plan document, rest, Rehearsal on NextGen's contradicting papers, Gap list, as-built document, Mac walkthrough, Transport, homework and trips in version one.

### Later (35)

Everything the owner parked (Hindi, phone apps and what needs them, payroll, the visitor book and guard sign-in, the public website changes, voice notes between teachers; Rahat answering aloud he will never build), plus what needs fees, homework or real use first.

## Where else to look

- The owner's product decisions: the decision cards in the Supermemory space `rahat_product_decisions`, through the decision-cards plugin (`CLAUDE.md`).
- The history of every session: the Supermemory container `repo_rahat_app__2bb7fd7e7273f096`.
- Questions held for the owner when building resumes: the marks and tests defaults (audit F-268, one at a time) and the daily Board circulars check, which stays off until he turns it on.
- Open GitHub issues: most are rare corner cases found in review; after four reviews of one pull request, a further rare corner case becomes an issue (`CLAUDE.md`).
