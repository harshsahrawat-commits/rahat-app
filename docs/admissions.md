---
purpose: How a child comes into a school through Rahat, from the parent's first visit to the child's first day, with the owner's decisions, the rules it follows, the design and what is built
read_when: Building or changing anything about applying, admitting, waiting lists, entry-level admissions, a parent's first sign-in or a teacher hearing of a new child
kind: living
verified: 2026-10-05 at 6527f65
---
# Admissions

Parents usually visit a school, take a tour, and fill in a paper admission form, or a waiting-list form when the school has no seats. Rahat replaces that paper with one journey: the parent scans the school's QR code and applies on their phone, the office reviews and admits, the parent gets their Rahat sign-in and a welcome guide to the school, and the child's teachers are told so they can help the child settle in.

The owner asked for this on 4 October 2026 and approved the plan on 5 October 2026. **Only what the table at the end marks built exists.** The office's "Admit a child" page (step 1) is the first part: it admits a child directly and is the engine every later step reuses. The admissions settings page (step 2) is where the office or the admin chooses which Classes take applications, and the public form (steps 3 and 4) is where parents apply or join the waiting list, with their documents; the office's list (step 6) shows what parents send.

## 1. The journey

1. **The QR code.** Each school has one QR code, printed on a poster at the school. It opens `app.userahat.com/apply/<school>`, a public page that needs no sign-in.
2. **Seats or the waiting list.** The parent first picks the Class the child is applying for. If that Class has seats, the admission form opens. If it is full, or the school has switched it to "waiting list only", the waiting-list form opens and says plainly that the Class is at capacity right now. If no Class is taking applications, the waiting list opens directly.
3. **The form.** The child's details, the parents' details, the previous school (or "first time in school"), the latest academic record and a few documents (section 3). The parents choose whose email (or, once text-message codes exist, phone number) the school uses for their Rahat sign-in. On submitting, the parent sees a reference number and gets a confirmation email.
4. **The office decides.** The office sees every application and waiting-list entry, reviews it, and accepts, declines (a plain email to the parent, with an optional reason) or puts it on the waiting list. From the waiting list the office can offer a seat later; the parent is emailed and the office accepts when the family confirms.
5. **Accepting.** The school gives the admission number (Rahat suggests the next one in sequence), then the Class and Section: Rahat suggests the Section with the most free seats (8-B with 32 of 35 before a full 8-A) and shows how full each is. A school may still put a child in a full Section; Rahat says so plainly and lets the office decide. A school that never goes over its seats simply would not have accepted the application.
6. **The parent's sign-in.** One Rahat sign-in per child, created ready to use, with a plain welcome email that carries no link (the same as staff, #3). The parent signs in with a six-digit code, confirms that the child is theirs (the existing step that protects against a mistyped email), and then sees the school's welcome guide: where to buy the uniform, the books for the child's Class, timings, the first day and who to contact. The guide stays in the parent's menu afterwards.
7. **The teachers.** The child's Class teacher and subject teachers see the child under "New in your classes" on their Rahat home, with the joining date and "joined mid-session" when it applies, so they can help the child catch up. The Class teacher also gets a short email.
8. **The direct path.** The office can also admit a child without an application: a child allotted by the Directorate of Education under the 25% EWS/DG/CWSN seats, a walk-in, or a child already at the school when it starts using Rahat. It is the same engine as accepting an application, and it is built first.

**Nursery, KG and Class I** follow the Delhi Directorate of Education's own process instead of steps 4 and 5 (section 4).

## 2. The owner's decisions (4–5 October 2026)

| Question | Decision |
|---|---|
| Which Classes | Every Class from the start, entry level included. |
| Household income, parents' occupation and education | Not asked. Delhi abolished them as admission criteria; seats for poorer families come from the government's own portal. |
| When a Class is full | When its Sections' seats (each Section's capacity in School set-up) are taken. The office or the admin can also switch a Class to "waiting list only" and back. |
| Documents | A few uploads: the child's photo, birth certificate, latest report card, and the Transfer Certificate if it has been issued (it may come later). |
| Draw of lots (entry level) | Both kinds: the office records the order from a physical draw, or Rahat runs the draw on screen. |
| Who gives the final yes | The office: whoever holds "admit children" (`pupils.admit`), the Office kind by default. |
| Who sets admissions up | The office and the admin both (which Classes take applications, the switch, age rules, entry-level criteria and points). |
| A child outside the Class's age rule | The form warns the parent and still submits; the office sees a flag and decides. |
| Parent sign-ins | One per child; the parents choose whose email or phone the school uses. |
| Telling teachers | Their Rahat home page and an email. |
| Fees | None in Rahat for now; a school that charges collects at the school. |
| Language | English first, built so Hindi can be added. |
| Next session's Classes before children are promoted (5 October) | "Waiting list until seats are set": a Class of a later session opens only when the school types the new seats it offers, or its Sections have their seats recorded. |
| When no session takes applications (5 October) | The QR form still takes waiting-list names. |

Decisions from earlier that this follows: admitting a child is the office's work and the admin writes no child record (3 October 2026); a Section's capacity is advisory, "Rahat never turns a child away because a Section is full"; a parent's sign-in is created ready to use with a plain welcome email (#3).

**Defaults applied without asking**, changeable: a decline email with an optional reason; "offer a seat" by email, then the office accepts; Aadhaar, APAAR ID and PEN optional, each with "the parent declines"; gender in the Directorate of Education's words; Rahat records how a child came in (an application, a Directorate allotment, or the direct path); a status page for parents comes with the entry-level lists, and until then parents hear by email.

**Asked at the step that needs them:** how long a child counts as "new" and whether a move between Sections counts (before the teachers' panel); the entry-level category rules (before the entry-level steps).

## 3. What the form asks

From the owner's list and the forms of well-known Delhi schools (2026-27: DPS R.K. Puram, Modern School Vasant Vihar, Sanskriti, Springdales Pusa Road, Ramjas, DPS Mathura Road, DL DAV Pitampura):

- **The child:** first name and last name exactly as on the birth certificate (a child with one name leaves the last name empty), date of birth (Rahat shows the age on the session's reference date, 31 March in Delhi), gender, the Class and session applied for, a photo.
- **The parents:** the father's and the mother's names, or a guardian's with the relation; each one's phone and email; which one is the main contact; whose contact is used for the Rahat sign-in.
- **Where the family lives:** address, locality and pincode.
- **Schooling so far:** the current or last school (name, board, last Class, result, whether the Transfer Certificate is issued or will come later), or "first time in school" for a child starting at Balvatika or Nursery; the latest academic record.
- **Optional identifiers:** APAAR ID, PEN and Aadhaar, each with "the parent declines".
- **Class XI:** the Class X board and roll number, marks, and the stream wanted. **Classes X and XII:** only when a parent has been transferred (the reason and the transfer letter).
- **Declaration:** that the information is true.
- **Not asked:** household income, parents' occupation or education, anything that screens the child or the parents.

## 4. The rules it follows

Checked on 4 October 2026 against the primary documents named here.

- **CBSE Examination Bye-Laws, admission chapter** ([cbse.gov.in](https://www.cbse.gov.in/cbsenew/Exambylaws_archive/ADMISSION%20OF%20STUDENTS%20TO%20A%20SCHOOL.pdf)): admissions up to Class VIII follow the state's rules (7.1); a child needs a Transfer Certificate, proof of the qualifying class and a birth certificate (6.1); no admission to Class IX and above after 31 August without permission (6.5); Class X and XII take outside children only when a parent is transferred (7.3, 7.4); admission numbers are given in sequence and a returning child keeps their old number (8(ii)).
- **CBSE Affiliation Bye-Laws 2018** ([cbse.gov.in](https://www.cbse.gov.in/cbsenew/aff-bye-laws.html)): an admission and withdrawal register is a required record (14.19(a)); no capitation fee (7.1); no discrimination by gender, disability, religion, caste or place of birth (8.4.2).
- **Right to Education Act:** no screening of the child or the parents (section 13); no child refused for lack of age proof (14(2)) or a late Transfer Certificate (5(3)).
- **Delhi Directorate of Education, circular F.DE.15(172)/PSB/2016/9179-9188 of 22 November 2025** ([edudel.nic.in](https://www.edudel.nic.in/upload/upload_2025_26/9179_88_dt_22112025.pdf)), entry level in private unaided schools, 2026-27: forms 4 to 27 December 2025; each school's criteria and points published; a first list with a waiting list and every applicant's points on 23 January 2026, a query window, a second list on 9 February, later lists, closing on 19 March; registration fee at most Rs 25 and a prospectus optional; ties broken by a draw of lots on video, parents told two days before; ages as on 31 March (Nursery 3+ to under 4, KG 4+ to under 5, Class I 5+ to under 6); 25% of seats (EWS/DG and children with disabilities) allotted by the Directorate's own computerised draw. The circular of 24 October 2025 ([edudel.nic.in](https://www.edudel.nic.in/upload/upload_2025_26/976_dt_24102025.pdf)) phases in Balvatika 2 and 3 from 2027-28 and Class I at 6+ from 2028-29, so **age rules are set per session**, never fixed in code.
- **Criteria Delhi abolished** (62, in 2016; the High Court stayed 11 of them, including first born and girl child): parents' education, occupation and economic condition, interviews and "interaction", transport, lifestyle. **Criteria schools use:** neighbourhood distance (bands, by locality), sibling in the school, alumni parent, staff ward, girl child and first born, twins treated together; a minority school may prefer its own community.
- **Aadhaar and APAAR** cannot be made compulsory (Supreme Court 2018; Delhi High Court 22 September 2023; Supreme Court 25 July 2026 on APAAR consent).

Still to read from the circular before the entry-level steps: whether points must total 100, the management quota's limit, age relaxation, and the exact schedule steps.

## 5. The design

**Who may do what.** The admissions tables are read by the school's admin and by whoever holds "admit children" (`pupils.admit`); set-up is written by both; applications, decisions and admitting by `pupils.admit` only. A visitor who is not signed in reaches nothing directly: the public page and the form go through two functions that only Rahat's server may run.

**The tables** (each with row-level security, explicit grants and its cases in the tenant-isolation suite; nothing is deleted, history is kept): admission settings per session and per Class (the waiting-list switch, transfer-only for X and XII, streams for XI, optional seats offered), age rules per session and Class, the applications with their people, their history of decisions and their documents, the school's welcome guide and book lists per Class, and when a parent last saw the guide. Entry level adds the session's scheme and dated steps, the Classes and seat categories, the criteria, localities and distance bands, each application's claims and points, the lists and their entries, parents' queries and the draws.

**Admitting** is one database step: the child, the admission, the place in a Section (or "not placed yet") and the family's records together, built on `admit_and_place_student`. Accepting an application does the same and marks the application accepted. Creating the parent's sign-in is a second step (it uses Supabase's account service); if it fails, the child stays admitted and the office sees "Try again".

**The child's name.** The application keeps the first and last name as typed; on admitting they are joined into the child's one recorded name (`students.full_name`), which the office can correct before saving.

**The public form** (`/apply/<school>`, built in step 3) is the one part of Rahat used mostly on phones, so it follows the public website's rule (`docs/marketing-website.md`), checked at 360 and 390 pixels as well as on a laptop, not the web app's desktop rule. It has six short steps (the Class, the child, the parents, home, schooling so far, then identity numbers, a check and the declaration); each says what is missing before moving on, and what the parent types is kept on the phone until it is sent. The page reads only `admission_public_page` (the school's name and words, the sessions offered, each offered Class with the form it opens and its age rule, never a seat count), and sending goes to `POST /api/apply/<school>`, then `submit_admission_application`; only Rahat's server may run either function, and they touch no table for anyone else. The server decides again, at the moment the form arrives, whether it is an application or a waiting-list entry, and the same child, Class and session sent again within an hour returns the first reference. Abuse is kept down with a hidden trap field, limits per network address (five forms in ten minutes) and per school (200 an hour), and a size limit; documents go straight from the phone to a private storage bucket that limits file size and type (below). Each application has a reference number (ADM-XXXX-XXXX), shown to the parent and emailed to the family's sign-in address. The private access code for following an application comes with the status page (entry level), because until then it would open nothing. A session or Class that parents have applied for cannot be removed in School set-up, so no application is ever lost.

**Documents** (built in step 4): the form's sixth step offers the child's photo and birth certificate (up to two pages) and, for a child who has been to school, the latest report card (up to three pages) and the Transfer Certificate (up to two, "it can come later"). All are optional, because no child may be refused for lack of age proof or a late Transfer Certificate (RTE 14(2) and 5(3)), and a family can bring papers to the school instead. JPEG, PNG or PDF up to 10 MB each; HEIC is left out because most browsers cannot show it to the office, and a phone turns its photos into JPEG for a form that asks for JPEG. After the form is saved, the server gives the phone a one-time upload link for each file, in the application's folder of the private bucket `admission-documents` (`docs/operations.md`, "The admission documents bucket"); the phone uploads straight to it, then asks Rahat to record what arrived (`record_application_documents`). If a file fails, the confirmation says so and offers to try again; if the links can't be made, it asks the family to bring the papers. Chosen files are not kept on the phone like the typed answers.

**The office's list** (`/<school>/admissions`, built in step 6, what "Admissions" in the header opens; for the admin and whoever holds "admit children") shows every application and waiting-list entry, newest first: the child, the Class and session, when it came in (India's time), its status, the main contact, how many documents arrived and the reference. It flags "Possible duplicate" when another application has the same name and date of birth (among applications only, not children already admitted) and "Outside the age rule" when the form warned. Filters for session and Class, and status buttons with counts (New and Waiting list always; the others once an application has one), live in the address. The child's name opens the application's page.

**An application's page** (`/<school>/admissions/<application>`, built in step 7) shows everything the family entered, the possible duplicates and the age warning, the documents and the history of every decision, with who made it and when. Aadhaar shows only its last four digits. Each document opens through a link that works for ten minutes, made on the server only after the person's own read has found the file; nobody reads the private bucket directly. Whoever holds "admit children" decides; the admin sees the same page and changes nothing (the owner, 5 October 2026). The steps open from each status: New to under review, the waiting list, declined or withdrawn; under review to the waiting list, declined or withdrawn; the waiting list to under review, a seat offered, declined or withdrawn; a seat offered back to the waiting list (the family didn't take it) or withdrawn; declined or withdrawn to under review (reopened). Accepting is step 8. Declining and offering a seat are asked once more, because each emails the family's sign-in address once the decision is saved: a decline says the school can't offer a place, with the office's note if it writes one; an offer says a seat has opened and asks the family to contact the office with their reference, and the office admits the child when they do. The office is told if the email couldn't be sent. Withdrawing sends no email. A decision is saved only from the status the page showed, so two people can't decide at once (`decide_admission_application`); each one is kept in `admission_application_steps`, and the ledger records the change without the note. For Classes IX and XI, where a school may hold an admission test, the office records the result as free text, such as "62/100" (`record_application_test_result`). The plan expected no database change for this step, but recording decisions needed one, because until then staff could only read applications.

**The QR poster** (`/<school>/admissions/poster`, built in step 5, for the same people as the settings) is an A4 sheet: the school's name, "Apply for admission", the QR code, the address typed out for anyone without a scanner, and a line that no sign-in is needed and a full Class has a waiting list. The code encodes `app.userahat.com/apply/<school>` (`NEXT_PUBLIC_SITE_URL` when it is set, `lib/app-url.ts`), drawn on the server as one SVG path with error correction Q, so a scuffed or folded poster still scans; printing leaves only the sheet, black on white. A printed poster fixes the school's web address for good, which Rahat already guarantees: nobody signed in can change it (`schools_address_fixed`, #131), so the Rahat team must not change a school's address once its poster is up.

**Admissions settings** (`/<school>/admissions/settings`, for the admin and whoever holds "admit children"). Per session: whether it takes applications, and a short note for parents. Per Class: offered or not, "waiting list only", "transfer only" (Rahat starts Classes X and XII this way, CBSE 7.3 and 7.4), the new seats it offers (optional), streams for Class XI, and an age rule (in months, counted on a day, 31 March by default, with the days the head may relax it; a button fills in Delhi's 2026-27 entry ages). Rahat works out each Class's state in the database (`admission_seats`), in this order: the session not taking applications ("not taking applications": the QR form takes waiting-list names only); not offered; "waiting list only"; when new seats are typed, open until that many children have been admitted into the Class in that session, then full; a later session with no new seats typed and no seats recorded for every Section, or a Class with no Sections, "waiting list until seats are set"; a Class whose Sections do not all have seats recorded, open (Rahat cannot count it full); otherwise open while its Sections have free seats, then full. Only "open" gives a parent the admission form.

**Teachers' "New in your classes"** is worked out from the children's places in their Sections; nothing new is stored. Emailing every subject teacher waits for a daily summary, which needs scheduled jobs Rahat does not have yet.

**Email volume.** Each application sends a confirmation, and each admission a welcome and a teacher's email. Resend's free plan allows 100 emails a day, so it must be upgraded before a school opens its QR form (#135).

## 6. Build status

One page per pull request, in this order. A step with a migration goes to production only with the owner's approval of that exact commit.

| Step | What | Database change | Status |
|---|---|---|---|
| 0 | This document; the screens proposed on the product map | — | Done 5 October 2026 (16 screens, 2 changes and 18 arrows proposed on the map for the owner's review) |
| 1 | The office's "Admit a child" page (the engine) | Yes (`20261005120000_admit_a_child.sql`) | Built 5 October 2026: `/<school>/students/admit`, `app/actions/admit.ts`, `admit_child_with_family` and `possible_same_child` |
| 2 | Admissions settings for the office and the admin | Yes (`20261005140000_admissions_settings.sql`) | Built 5 October 2026: `/<school>/admissions/settings`, `app/actions/admissions-settings.ts`, three settings tables and `admission_seats`; "Admissions" in the header |
| 3 | The public form (details) | Yes (`20261005160000_public_admission_form.sql`) | Built 5 October 2026: `/apply/<school>`, `POST /api/apply/<school>`, `admission_applications` and their people, `admission_public_page` and `submit_admission_application`; `apply` reserved as a school address |
| 4 | Documents on the form | Yes (`20261005180000_admission_documents.sql`, a storage bucket) | Built 5 October 2026: the form's Documents step, the private bucket `admission-documents`, `admission_application_documents`, `POST /api/apply/<school>/documents` |
| 5 | The QR poster | — | Built 5 October 2026: `/<school>/admissions/poster` (linked from Admissions settings), the code drawn on the server (`lib/admissions/poster.ts`) |
| 6 | The office's list of applications | — | Built 5 October 2026: `/<school>/admissions` (what "Admissions" in the header opens), filters by session, Class and status, possible duplicates and the age flag |
| 7 | An application's page: review, decline, waiting list | Yes (`20261005200000_application_decisions.sql`; the plan expected none) | Built 5 October 2026: `/<school>/admissions/<application>` (opened from the list), `app/actions/admission-decisions.ts`, `decide_admission_application`, `record_application_test_result` and `admission_application_steps`; decline and seat-offered emails |
| 8 | Accepting an application | Yes | Not started |
| 9 | The parent's sign-in and welcome email (and #239's sign-in rules) | Yes | Not started |
| 10 | The school's welcome guide, written by the admin | Yes | Not started |
| 11 | The parent's welcome after first sign-in | Yes | Not started |
| 12 | "New in your classes" for teachers | — | Not started |
| 13–21 | Entry level: the scheme, the form's claims, verification and points, lists, public lists, status and queries, the physical draw, the on-screen draw, accepting from lists | Yes | Not started |
