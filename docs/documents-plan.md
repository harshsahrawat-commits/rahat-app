---
purpose: The agreed plan for capability 5, documents inside Rahat (the Workspace, the school's formats, issued documents and signing), before it is built
read_when: Planning the other capabilities, combining the five plans, or building capability 5
kind: plan
delete_when: The Workspace, templates, issuing and signing are built and a living document describes documents in Rahat as they are
verified: 2026-11-03 at 57d7d4e
---
# Capability 5: documents inside Rahat

Agreed with the owner on 20 and 21 October 2026, one sub-point at a time, in a
session that planned this capability alone, with six research sessions beside
it. The owner's process: each of the five capabilities (memory; an agent for
every user; people reaching each other through Rahat; an interface that learns
each person's habits; documents worked on inside Rahat) gets its own planning
session, then all five plans are put together, their relations checked, gaps
found, and only then is anything built. So **nothing here is built**, and
nothing is built from this plan alone. Five documents are given inputs and are
not repeated: the [memory document](memory.md) (capability 1), the
[agents plan](agents-memory-learning-proactive-plan.md) (the agents' memory,
learning, proactive behaviour and the backbone), the [agent plan](agent-plan.md)
(capability 2), the [communication plan](communication-plan.md) (capability 3)
and the [habits plan](habits-plan.md) (capability 4). The code facts below were
checked at `c47d8e8`; check them again before building. The owner's model is
ChatGPT Space, checked on OpenAI's page on 20 October 2026: a "page" is
OpenAI's own editable document, not Word; people edit it together, comment on
it, share it to view or to edit; there are templates, slides come later, and
uploaded files are kept beside the pages.

Two words. In planning prose this document says "helper" for what works for a
person (capability 2's agent). On Rahat's screens the words agent, assistant
and AI do not appear (the owner, 17 October 2026): what a helper wrote into a
shared file reads "Rahat prepared this", and a card a person tapped reads
"From Ritu Sharma". The screen is called **Workspace**, with "My documents"
and "Shared with me" inside it (the owner, 21 October 2026). A school's
reusable layout is a "template" on screen; it becomes a "format" only if the
owner confirms that word.

**Changed on 25 October 2026**, when the five plans were put together in the
[build plan](build-plan.md), with the owner: a deadline item such as a consent
never expires by itself, Rahat brings it back once two school days before its
deadline, it shows "Overdue" after, and its sender may nudge once (decision 11
below); the helper is the Rahat bar, called Rahat; this plan's file store holds
every upload in Rahat, a request's attachment and a photo given to Rahat
included, with the second copy of files (#135); its per-person markers use the
one per-person row; the Deleted list and the lock run on the one clock. Nothing
else here changes.

## 1. What this is for a school in daily use

A school's year is a pile of files typed from records it already keeps: the
report card in Excel, the transfer certificate in Word, the circular as a PDF
on WhatsApp, the marksheet emailed to the coordinator, the fee receipt from the
accounts software. Each is retyped from Rahat's records, passed around, then
lost in a drawer (the owner, 9 October 2026, restated 20 October). Capability 5
makes the school's files come out of Rahat's records in the school's own
format; people work on them in Rahat, with colleagues and with each person's
helper; a file is issued once, as a record that never changes; and the files a
school receives are kept with the child or matter they belong to, where the
helper can read them.

**The Workspace.** One space per person for their working files, reached from
one menu entry, "Workspace", with "My documents" and "Shared with me" inside
it. Working files are a fourth home beside the three the
[product architecture](rahat-product-architecture.md#9-templates-documents-and-branding-three-homes)
names (output layouts as configuration, issued outputs as records, received
files as evidence): a working file is nobody's record until it is issued.

**File kinds in version 1, in the owner's order.** First the Rahat document,
written in Rahat's own editor and exported to PDF and Word. Then the sheet:
cells, formulas, sort, filter, and charts the helper places from a sentence
such as "make a class result analysis with a pie chart and bar charts". Then
slides. There is no Notepad: a plain text file is the same editor with no
formatting used, and `.txt` export stays. Uploaded Word, Excel, PowerPoint and
PDF files are viewed inside Rahat and read by the helper, not edited in place.
To work on an old Word file, the person uploads it and Rahat makes a Rahat
document from it: text, headings, lists and simple tables come across, the
exact Word layout does not always survive, and the original stays beside it.

**The documents of a year, and what "inside Rahat" means for each** (checked
at `c47d8e8`; the last column is the flow the document waits for):

| Document | What "inside Rahat" means | Waits for |
| --- | --- | --- |
| Report card | The Class teacher assembles it, the principal issues it; made from marks, attendance, remarks and the school's layout | The marks and remarks screens and grade scales: `assessments` and `marks` exist with no screen, and there is no remarks table |
| Marksheet or result register | Made in Rahat and exported as Excel | Marks |
| Transfer certificate | The office prepares it, the principal issues it; filled from the admission, places, subjects and attendance. CBSE's Annexure-I format has 22 numbered fields and three signers: the Class teacher, "Checked by", the principal | The withdrawal screen: the database can place, move and withdraw a child (`place_student`, `move_student`, `withdraw_student`), and no screen does ([catalogue.ts:60-64](../lib/permissions/catalogue.ts)) |
| Bonafide and other certificates | The office; filled from the record | Nothing beyond this capability |
| Circular or notice | The principal or the office; written in Rahat, published to an audience derived from the school's structure; parents read it | Notices |
| Letter to a parent or an authority | Drafted, edited, issued | Nothing beyond this capability |
| Fee receipt | Made from the fee record | Fees |
| Timetable | Made from the timetable | Timetable |
| Attendance register export | The register exists; only the export is missing | Nothing |
| Admission form, proofs, the previous school's TC | Built: uploaded with the public form and viewed on the application ([20261005180000](../supabase/migrations/20261005180000_admission_documents.sql)); the helper reads one into a proposal | Nothing |
| Book lists, the almanac, the school's own formats | Book lists are built ([20261006140000](../supabase/migrations/20261006140000_welcome_guide.sql)); templates are not | Nothing beyond this capability |
| Board and government returns | Typed into the boards' and government's portals; no file export is needed in version 1 | Not in version 1 |

**By itself, no tap:** fill a document from records and a template, a rule
like mail merge; keep every issued file for good; show a document only to
whoever the access rule reaches; export a register; draft or complete a
person's own working file, because writing into the person's own file changes
no record; place charts in a sheet from a sentence, through Rahat's own chart
tool, never by running code. **Proposes, and a person taps:** the words of a
letter or circular when they go out; a received file read into a proposal for
the record ("this TC says Class 7 at DPS; add it?"); a check that a drafted
report card matches the records; the mapping of fields when the admin uploads
a school format. **Never:** a record changed by editing a document (a wrong
mark is fixed on the marks screen and the card made again); an issued document
rewritten (a correction is a new issued version naming the old one, as
NextGen's 34 correction PDFs are, [contract](nextgen-generation-contract.md));
a file emailed out of Rahat by itself; sharing, submitting, issuing, signing or
deleting by the helper, which are the person's taps; following an instruction
found inside a file.

**Sharing** (the owner, 20 October 2026). By name only, inside the school, to
view or to edit. The writer types "@" and picks a colleague from the school's
people, or opens Share; Ritu gets a card and the file appears in her "Shared
with me". There are no open invite links: a link would leak past the access
rule, and Rahat's own emails, sent through Resend, carry no links
([resend.ts](../lib/email/resend.ts); `lib/email/new-child.test.ts`, "carries
no link to click (#3)"). Only people
of the same school who are still on its staff can be added, and a parent is
never a collaborator on a staff file. Sharing gives access, not ownership:
files belong to the school, which the platforms research named as the first
mistake to avoid. "@Ritu" on a file she cannot open asks "Share with Ritu?"
and never shares silently (the owner, 21 October 2026; the ProseMirror study
found no product that grants access by a mention). Whom to share a working file
with is the writer's own judgement, as it is today when a teacher hands a
colleague a printed list: "For the shared working space ... I am going to
leave it up to the users' decision-making on how to tag and when to tag. We do
not want to set any limits for them" (the owner, 22 October 2026). Rahat
limits sharing only to people of the same school still on its staff; the
access rule governs records, not the words a person chooses to share, and a
class list or a result analysis naturally names children the colleague may not
teach. Ritu shares 8-B's result analysis, which names Aarav, with the science
teacher to look at his subject's part, though he has no relation to Aarav.

**No simultaneous co-editing** (the owner, 21 October 2026). One person and
their helper work on a document at a time. Others see "Ritu is editing since
10:42", read the last saved version, comment, or ask to take over. When a
person has done their part they tag a colleague, who gets the notice and takes
over. Typing together at the same moment is designed in for later (the schema
is one Yjs can bind to, and comment anchors survive merges) and switched on
once the lock waits show schools need it.

**An instruction with a template.** The owner's example: the principal
instructs the teachers of Classes 1 to 5 to write a Word document of feedback
on the NCERT syllabus, to be submitted as a PDF, with a template attached. It
rides on capability 3 exactly as the communication plan has it: the template
lands as a copy in each recipient's Workspace; "Done" is the submission, with
the exported file attached as the private reply; the sender's report shows who
has submitted, with the files.

**Templates, two kinds** (the owner, 21 October 2026). Working templates are
made by anyone with people under them, either by telling their helper ("make a
template for the syllabus feedback: title, three sections, a table") and
reviewing the draft, or by uploading last year's file and having the helper
make a Rahat document like it. They live in the maker's Workspace and travel
with instructions down the authority chain capability 3 fixed: the principal to
any staff, an in-charge to their Classes' teachers, a head of department to
their subject's teachers. The school's official layouts (report card,
transfer certificate, letterhead, certificates) are configuration the admin
activates; anyone, or the helper, may propose one; versions are kept, and an
old version comes back by activating it again, never by an edit (copied from
Carbone's versioning).

**Issuing and the school's header** (the owner, 21 October 2026). The school's
header is the mark of an official document. A working document that must go
outside the school, or carry the header, is sent for review as a capability 3
request ("From Ritu Sharma: please issue this with the school's header") to
the admin or the principal, who may edit it, send it back with a note, or tap
Issue. Issue puts on the header, an issue number and the date, prints the
final PDF once, freezes it, files it on the child's record or the school's
record, tells the parent inside Rahat, and writes one ledger line: who, when,
which template version. A document that needs signatures first, such as a
transfer certificate, gets its header, number and date and is frozen when the
issuer sends it for signing, and its issue completes with the issuer's own
signature or final tap (see Signing); the admin or the principal still
decides whether it carries the header. Who may issue: whoever's kind holds `reports.issue`
(the Principal preset has it, [catalogue.ts:184-200](../lib/permissions/catalogue.ts);
it is marked "Not in Rahat yet." today, `:100`), the admin as the admin, and
any kind the admin ticks it for. The admin issues too ("For now, let's give
admin the capability to issue documents as well", the owner, 21 October 2026):
issuing adds a document to a child's record and edits no field of that record,
so it sits beside the admin's rule of 3 October 2026, "sees everything about
the school and changes nothing in children's records"
([staff kinds](staff-kinds.md#4-the-default-kinds)), not against it. A
correction is a new issued version naming
the one it replaces; nothing is rewritten. Working files carry no header until
issued, so a draft can never be mistaken for the school's word.

**Signing** (the owner, 20 and 21 October 2026). Rahat's own click-to-sign for
everyone, parents included, built the DocuSign way. The person is signed in,
reads the document, sees the exact words they agree to, and types their name
and a fresh six-digit code Rahat emails them. There is a signing order
(teacher 1, principal 2; on a transfer certificate, Class teacher 1, checker 2,
principal 3). A certificate of completion is stored as rows and appended to the
frozen PDF: who, in what role, how they were checked, the words agreed, the
answer, the IP address and device, each time in Indian time. Every signer
signs the final document, as in DocuSign, where a sent envelope's documents
are fixed (the owner, 21 October 2026). When signatures come before the issue,
as a transfer certificate's do, the issuer (the admin or the principal) sends
the document for signing: that puts on the header, the issue number and the
date, with the code and QR, prints the PDF once and freezes it. Each signature,
and at the end the certificate page, is appended to those bytes as an
incremental update, so the bytes every signer saw stay the start of the file;
the issuer's own signature, or the issuer's final tap where the issuer does not
sign, completes the issue. Nobody edits a document while signatures are
collected; a change means withdrawing it and sending a new version, whose
signing starts again. An issued PDF never changes (the owner, 21 October
2026): each signature added after issue, such as a parent's on a consent,
makes a new write-once signed copy, its bytes the issued PDF with the
signature appended, with its own fingerprint, and the verification page lists
it beside the original. A verification
code and QR sit on every page, and a verification page answers "issued by
NextGen School on 14 November, valid, not replaced" once the issue is
complete, "waiting for signatures" or "withdrawn" for a document whose signing
is not complete (the owner, 21 October 2026), and shows no child's details; the code is stored only as a hash, as admissions keep their private
codes (`code_hash`, [20261008140000](../supabase/migrations/20261008140000_admission_status.sql)).
Every person may upload a photo of their handwritten signature once, under My
details; Rahat places it resized, with the date and time under it, as DocuSign
does; without one, the typed name stands in. "I do not give consent" is an
answer on the form, never a decline: in DocuSign and Adobe a decline cancels
the whole envelope.

**No government-grade signature anywhere in Rahat**: no Aadhaar eSign and no
digital signature certificate, not even the principal's on a transfer
certificate. A document a government office wants signed in ink or by Aadhaar
is signed on paper, photographed and uploaded to the record; the `consents`
table's `method` and `evidence_document_id` columns fit that
([20260629130000](../supabase/migrations/20260629130000_consents.sql)),
though `evidence_document_id` points today at the parked pipeline's
`documents` table, so step 1 decides where it points (#210). Rahat never calls
its signature "equivalent to a handwritten signature" or "Aadhaar-verified". A
consent names whether it needs one signature or two. A family's one Rahat
account, shared by mother and father, holds both signatures, and a
two-signature consent is signed twice from it; the certificate of completion
says that Rahat records two names and two stamps and cannot prove two hands,
which is fine for internal school documents. **No cryptographic seal in
version 1**: the verification code only, the DigiLocker and CBSE pattern; if a
seal comes later it is the school's own, in the school's name, not Rahat's.

**Parents** receive documents inside Rahat, on the child's page, with a
download; nothing is emailed as an attachment. A deadline item, a consent or a
form, stays visible under "Waiting for you" and on the child's page until it is
done, never snoozed away. Follow-up nudges before the deadline are detailed
with capability 3 in the combined session: capability 3's research found one
reminder worth 15 to 22% more replies and a second one "pushy", and every
consent product reminds. Parents upload only what the school asks for: an
upload happens in answer to a form or request that names the file, never
freely.

**Deleting and leaving** (the owner, 21 October 2026). The owner of a working
file may delete it, with a thirty-day Deleted list to restore it from; issued
documents and signed files are never deleted; a deleted shared file disappears
for colleagues too, recoverable for thirty days. A leaver's working files
belong to the school: the admin can hand them to a successor, and nothing is
removed with the person, unlike the private diary (the memory plan, decision 3).

**Upload limits.** PDF, images, Word, Excel, PowerPoint, text and CSV, up to
25 MB a file. The owner asked what 25 MB holds and did not object: 300 to 500
text pages, 50 to 120 scanned pages, or 5 to 12 phone photos. Today's two
upload buckets take JPEG, PNG and PDF up to 10 MB.

**In the design system's fixed frame.** One "Workspace" entry in the side
menu, after School calendar, for every member of staff
([SideMenu.tsx](../components/app/SideMenu.tsx), the core's fourth pull
request; habits never suggest it as a Quick link, since the menu holds it). A
Documents section on each child's page and each application. The viewer and
the editor inside the page: an A4 page in the school's chosen font, the
toolbar and the rest of the chrome in Lexend, light only, words beside the
toolbar's icons as the [design system](product-look.md) requires. No paper
texture on printed documents. Nothing new in the frame.

**Five people.**

| Person | A day with capability 5 |
| --- | --- |
| Ritu, Class teacher of 8-B | At term end her 35 report cards are already filled from marks, attendance and remarks in the school's layout; she checks them and sends them to the principal, who issues them; parents see them that evening |
| The office | A family moves to Pune. "Issue a transfer certificate" on the child's record is prefilled; the principal sends it for signing with the school's header and its number, the Class teacher and the checker sign in Rahat, the principal's own signature issues it, the family downloads it, and the office prints one for ink where the next school insists |
| The principal | "PTM on 14 November": her helper drafts the circular from last year's; she edits it, sends it for the header, and publishes it to the parents of Classes 6 to 8 |
| A parent | The report card, the receipt and the circular are on the child's page; a trip consent waits under "Waiting for you" until it is signed with the family's saved signature |
| The admin | Uploads the school's report-card format once, confirms the fields the helper proposes, and sets the letterhead, the logo, the document font and the number prefix in School set-up › Documents |

**The flows that must exist for the full picture.** The marks and remarks
screens and grade scales (for report cards and result registers), the
withdrawal screen (for transfer certificates), notices (for circulars), fees
(for receipts) and the timetable. None exists at `c47d8e8`. The capability's
core waits for none of them: a person can write, share, issue and sign a
document without any; the combined session orders them.

**The owner's principle for every version** (16 October 2026): every version
does less and does it perfectly, because one bug or one confusing moment loses
a school's trust for good; a format, a file kind or a tool that fails its bank
is cut from the version rather than shipped.

## 2. Foundations that do not exist yet

Capabilities 1 to 4 plan the diary, the helper and its inbox, the requests and
the home page's slots; none of it is built. The table lists what capability 5
needs against the code at `c47d8e8`.

| Piece | Exists today | Capability 5 adds |
| --- | --- | --- |
| **The file store** | Four private storage buckets. `documents` is parked with the paperwork pipeline (#210): both its policies are dropped and nothing signed in reads or writes it; [documents_bucket.sql](../supabase/storage/documents_bucket.sql) is replayed locally and was applied by hand on hosted. `admission-documents` ([20261005180000](../supabase/migrations/20261005180000_admission_documents.sql)): 10 MB, JPEG, PNG or PDF, rows in `admission_application_documents` with `storage_path`, `content_type`, `size_bytes`, `uploaded_at`. `school-guides` ([20261006140000](../supabase/migrations/20261006140000_welcome_guide.sql)): book lists in `class_book_lists`, earlier lists kept as rows. `workspace-files` ([20261101200000](../supabase/migrations/20261101200000_documents_core.sql), the core's first migration): 25 MB, PDF, images, Word, Excel, PowerPoint, text and CSV, one row per file in `files` with its sha256, the row never deleted; an upload nothing refers to has its bytes erased 30 days after it arrived and keeps its row (the owner, 1 November 2026) ([operations](operations.md#the-workspace-files-bucket)). The Workspace's Upload files puts a member of staff's files into it ([useUploads.ts](../app/[school]/workspace/useUploads.ts), the core's sixth pull request). School set-up › Documents puts the school's logo and the board's logo into its `logos` folder through the server, which never erases them ([setup-documents.ts](../app/actions/setup-documents.ts), the core's seventh pull request, first part). Files go in through one-time signed upload links made with the secret key (`bookListUploadLinks`, [setup-welcome-guide.ts](../app/actions/setup-welcome-guide.ts); `workspaceUploadLinks`, [documents.ts](../app/actions/documents.ts)) and come out through ten-minute links made after the person's own read; no update or delete policy, so files are write-once. **Uploaded files are in no backup**: a restore brings back entries, not files ([operations](operations.md#backups-and-recovery); #42, now on #135). The parked `public.documents` table ([20260629120000](../supabase/migrations/20260629120000_documents_evidence.sql)) is shaped for form reading (`content_hash`, `full_text`, `extraction`, `extraction_status`) and, with `document_links`, is granted to no one signed in since [20261002120000](../supabase/migrations/20261002120000_park_the_paperwork_pipeline.sql); the ledger, `consents` and the pipeline's claim tables point at it; the pipeline's code is at the git tag `ingestion-pipeline-parked` | Built in the core's first migration: one file table and bucket for every working file, issued document and upload, a fingerprint per file, versions as rows (`document_versions`); the parked `documents` tables left alone and capability 5's tables named apart (#210). Built in the sixth: the Workspace's upload and the file's page reading through it. Still to come: the second copy of files (#135) running before any real school issues a document |
| **Who may read a file** | The access rule decides every read: `children_in_scope` and `is_guardian_of` ([access rule](../supabase/migrations/20261003180000_access_rule_in_force.sql)); parents read through `/api/parent/*` ([children route](../app/api/parent/children/route.ts)). Nothing anywhere is shared with one named person | Sharing by name is Rahat's first per-item access: a share table (file, person, view or edit) with its own row rule, never widening access to records (a shared file about Aarav does not open Aarav's record); whom to share with is the writer's own judgement, limited only to the school's current staff, because the access rule governs records, not the words a person chooses to share, and no working file is bound to a child (the owner, 22 October 2026); documents on a child follow the child rule; a parent's come through `/api/parent/*` |
| **Templates** | The tables are in the core's first migration (`document_layouts` with draft, active and retired versions; `document_settings`; `workspace_documents.is_template`). The school's look is built (the core's seventh pull request, first part): School set-up › Documents ([page.tsx](../app/[school]/admin/documents/page.tsx)) sets the letterhead in one of three layouts (centred, as NCERT's Holistic Progress Cards open; the board's logo left and the school's right, as CBSE's 2017 circular on report cards asked; the logo on the left), its name and up to three lines, the school's logo and the board's (uploaded by the school from its own copy), the document font and the issue number's prefix, with a page that shows them as they are typed. One builder draws the letterhead the same way on that page, in the editor, the PDF and plain text ([look.ts](../lib/documents/look.ts)), and Word lays it out as a borderless table. Report cards and working templates are built too (the seventh's second part). Under the look, Report cards shows four stages, each with Rahat's Holistic Progress Card shaped after NCERT's ([hpc.ts](../lib/documents/hpc.ts)): the admin puts it in use as it is, or changes it in a draft on the stage's own page ([report-cards/[stage]](../app/[school]/admin/documents/report-cards/[stage]/page.tsx)), placing records from Rahat's list ([fields.ts](../lib/documents/fields.ts); a table row of subjects, assessments or areas repeats for each). The draft is saved as it is typed and put in use after one question; every version is kept and can be used again ([setup-layouts.ts](../app/actions/setup-layouts.ts), through `save_layout_draft()`, `change_layout_draft()` and `activate_layout()`). Anyone can keep a Rahat document as a template with Save as a template; it stays in their Workspace marked Template, and New document then asks whether to start from a blank page or a template, their own or one shared with them ([documents.ts](../app/actions/documents.ts)). Reading a school's own card is built (the eighth pull request, first part): Show Rahat your card on a stage's page takes one file (a PDF, a photo of its page or a Word file, up to 10 MB), sends it straight to the school's examples folder, and has Rahat rebuild it as a new draft in one model call ([example-reader.ts](../lib/documents/example-reader.ts), on Claude Opus 5.5 as [ai-models.ts](../lib/ai-models.ts) names it: the owner picked it on 3 November 2026 after Sonnet 5.5, Opus 5.5 and Fable 5.1 each read the same three made-up cards with `npm run cards:read`, and Opus rebuilt them most faithfully; it reads at effort low, which matched medium on the same cards a third faster, at about US$0.08 and 19 seconds a card; a Word file is read as its words and tables rather than printed to a picture first, so its page header is not read). The reading becomes Rahat's own page ([example-layout.ts](../lib/documents/example-layout.ts)), checked like any page the admin saves, with Rahat's records where the card has them; a place with no record, or one the model was unsure of, is left empty and listed under For you to place, and the draft cannot be put in use until each is settled ([setup-examples.ts](../app/actions/setup-examples.ts)). Reading the letterhead from the school's own paper is built too (the eighth's second part): Read it from your paper, in the Letterhead card, takes a photo of a page or a PDF, whose first page the browser draws as a picture, and one model call reads the school's name, up to three lines, the nearest of the three layouts and four fonts, and where each logo sits ([letterhead-reader.ts](../lib/documents/letterhead-reader.ts), on Claude Sonnet 5.5 at effort medium as [ai-models.ts](../lib/ai-models.ts) names it: the owner picked it on 3 November 2026 after Haiku 5.5, Sonnet 5.5 and Opus 5.5 each read eight made-up pages in two rounds with `npm run letterheads:read`, and only Sonnet read every page right, at about US$0.01 a reading). The picture is first brought to exactly the size Claude reads it at, so a box Claude answers is in its own pixels ([ai-vision.ts](../lib/ai-vision.ts)); each logo is cut from it, keeping only what is drawn inside Claude's box and joined to it, so a rule line under the letterhead or the name's first letter beside the logo is left out, trimmed of the paper around it, and with that paper made see-through, so a logo read from a coloured band prints without the band's corners ([letterhead-cut.ts](../lib/documents/letterhead-cut.ts)), stored like an uploaded logo, and the form is filled for the admin to check, nothing kept until Save. A page with no letterhead is said so in words, whatever else the model's answer holds. The admin's review is begun (the ninth pull request, first part; the owner's answers of 3 November 2026): a version made from the school's own card opens beside that card, the card on the left as the Workspace shows an upload (a PDF through PDF.js, a photo as it is, a Word file as it reads in Rahat; [ExamplePane.tsx](../app/[school]/admin/documents/ExamplePane.tsx), through `exampleView` in [setup-examples.ts](../app/actions/setup-examples.ts), the admin's own read of the layout and the file deciding) and the page on the right, with what can be done in a band above them; meanwhile the side menu folds to its icons and School set-up's list steps aside, so both fit on a 1440-pixel laptop at about three quarters of their size, and the person's own choice for the menu is left as it was ([wide-page.ts](../components/app/wide-page.ts)). Each place still to settle is marked on the page with a dashed wine edge that never prints, in its block or the few after it (a reading can name the line just before a place), and pressing it in For you to place brings it into view ([places.ts](../lib/documents/editor/places.ts)). Any version of a stage's card can be seen filled in for one child (the ninth's second part): a switch above the page turns it from Draft (Layout on a version that isn't a draft) to Filled for a child, the admin finds a child by name or admission number and picks a term of the current session, the latest term begun with published marks first ([CardFill.tsx](../app/[school]/admin/documents/report-cards/[stage]/CardFill.tsx), through [setup-card-fill.ts](../app/actions/setup-card-fill.ts)), and the page is filled in the browser from the page as it stands, unsaved changes included, read-only and never saved, issued or sent ([fill.ts](../lib/documents/fill.ts)). The child's records are read through the admin's own sign-in ([card-records.ts](../lib/documents/card-records.ts)), the date of birth and the parents' names on the admission through `child_record()` as on the child's page, since no signed-in person selects them from `students` (#64; the RLS suite reads each of the card's records as the admin, #513): the card, the child, the place held during the term and its Class teacher, attendance folded to one answer a day until the term's end or today, each subject the child studies with its term's published tests added up out of their total ("98 / 120", an absence counted as nothing and said, the owner's answer 3a; a test saved with no term counts in the term its date falls in, and a term the teacher picked always wins, the owner, 3 November 2026) and its grade on CBSE's eight bands for every school for now (answer 4a; a school's own bands are #512), and the newest remark of the term; a row of subjects or assessments repeats for each, a record Rahat doesn't keep yet reads "No record yet" in grey, and the card's number and date "Given when issued" ([card-marks.ts](../lib/documents/card-marks.ts)). Showing Rahat the school's other documents is built ("Show Rahat your document", after the ninth; the owner, 3 November 2026: "we're just not testing and setting things for a report card", and the owner's answers 1a 2a 3a the same day): under Report cards, The school's documents lists each one with what it is and whether it is in use ([SchoolDocuments.tsx](../app/[school]/admin/documents/SchoolDocuments.tsx)); Show Rahat a document takes one file, what it is (a Certificate, Letter, Circular, Form or Something else; `20261103080000_documents_form_and_other_kinds.sql` adds form, numbered FM, and other, OT, to `documents_kind_code()`) and its name, and Rahat reads it with instructions of its own for that kind and the same records and page shape ([school-documents.ts](../lib/documents/school-documents.ts); `readExampleDocument` in [example-reader.ts](../lib/documents/example-reader.ts), on the card's model, Opus 5.5 at effort low: the owner chose it on 3 November 2026 after Opus 5.5 and Sonnet 5.5 each read six made-up documents with `npm run documents:read`; both placed every record, Opus made no mistakes and Sonnet two, at about 6 US cents a document against 3), into a draft of that kind and name that changes the version in use of the same kind and name ([setup-examples.ts](../app/actions/setup-examples.ts)). The document's own page is the stage's page with the document's words ([school-documents/[layoutId]](../app/[school]/admin/documents/school-documents/[layoutId]/page.tsx), through [setup-school-documents.ts](../app/actions/setup-school-documents.ts)): the school's document beside Rahat's page, Make changes, Put these changes in use, Versions, and no Start again from Rahat's card, since a document has no Rahat-made version. Filled for a child asks only for what the page needs (`layoutNeeds` in [fields.ts](../lib/documents/fields.ts)): a certificate asks for a child and no term, and is filled from the place the child holds today, else their latest (`readChildRecords` in [card-records.ts](../lib/documents/card-records.ts)), so a child who joined mid-session or a school with no terms set yet is filled the same way; a page naming no child, such as a circular, is filled with the school's own records alone (`readSchoolRecords` in [card-records.ts](../lib/documents/card-records.ts)). Six records were added for such documents, and serve report cards too: today's date, the school's name, the father's and the mother's names one by one (the admission's, else the confirmed parent of that relation), the Class alone and the day the child joined the school (their first place). A date beside a parent's or a child's signature is left for them to write (#519). Everyone on staff starts a document from the school's documents in use (answer 2a): New document in the Workspace offers them under The school's documents, beside a blank page and the templates ([WorkspaceList.tsx](../app/[school]/workspace/WorkspaceList.tsx); `readSchoolFormats` in [layouts.ts](../lib/documents/layouts.ts), since staff read only the versions in use). One naming no child is made at once with the school's records; one about a child asks which child, and which term when the page names a term's records ([FormatStart.tsx](../app/[school]/workspace/FormatStart.tsx)). The new document is filled on the server from the person's own reads and kept in their My documents ([documents.ts](../app/actions/documents.ts), `createWorkspaceDocumentFromFormat`), so each sees only what they may already see: a date of birth or a parent's name the access rule keeps from them reads "No record yet", as does a record Rahat doesn't keep, for them to fill in, and the number and date of issue stay as places named "Number, given when issued" and "Date of issue, given when issued", which Issue fills (the tenth; `fillLayout` with `keepOnIssue` in [fill.ts](../lib/documents/fill.ts)). The document remembers the version it was started from and the child (`workspace_documents.layout_id` and `student_id`, set once by `create_document_from_layout()`, [20261103120000](../supabase/migrations/20261103120000_documents_issue_from_the_workspace.sql)), so Issue knows its kind and child. Still to come: filling a Section's cards from records (the eleventh) | A working-template table (maker, file, fields) and an official-layout table in configuration (file, mapped fields, version, draft → active → retired, the admin activating); the letterhead, the logo and the document font in Settings. Field proposal from an uploaded format: a bounded model call proposes, the admin confirms (DocuSign Iris and SharePoint content assembly are the pattern; no Indian ERP lets a school upload its own Word format) |
| **Issued documents** | Issue from a Workspace document is built (the core's tenth pull request, first part; the owner's answers 1a and 2b of 3 November 2026): the principal (whoever holds `reports.issue` for the child) and the school's admin press Issue on a Rahat document, check its kind (a Certificate, Letter, Circular, Form or Something else) and child, and confirm once ([IssuePanel.tsx](../app/[school]/workspace/[documentId]/IssuePanel.tsx), [issue.ts](../app/actions/issue.ts)). Rahat numbers and dates it with `start_issue()` and the sha-256 of a twelve-character check code made on the server and never stored; fills the number and date; puts the school's letterhead at the top when the document has none; prints the newest saved version once as a PDF with a strip along the bottom of every page, as Chromium's own footer in the document's font: a QR of `app.userahat.com/check/<code>`, the number, "Issued by <school> on <date>", how to check it with the code, and "Page n of N" ([issue-print.ts](../lib/documents/issue-print.ts)); keeps it in the private bucket at `<school>/issued/<id>.pdf` and files it with `record_server_file()` and `finish_issue()` using the secret key ([issuing.ts](../lib/documents/issuing.ts)). Printing gets one more try; if both fail the number is spent, the issue never checks as valid, and the issuer is told to issue again. "Show it to <child>'s family on Rahat" is ticked by default and shows a document about a child, not a report card, to the family from then on, once (`release_issued_document()`, [20261103120000](../supabase/migrations/20261103120000_documents_issue_from_the_workspace.sql)); the document's page lists each issued copy with Download the issued PDF ([the issued PDF route](../app/api/issued/[issueId]/pdf/route.ts)) and, for the issuer, Show it to the family. Send to be issued is built (the tenth's second part; the owner's answer of 3 November 2026, "No, it waits as sent"): everyone else who may edit a Rahat document sends it, from the same panel with a note, to whoever may issue it (`send_document_to_be_issued()`, one open request per document in `document_issue_requests`, [20261103140000](../supabase/migrations/20261103140000_documents_send_to_be_issued.sql)). While it waits nobody edits it (`documents_for_change()` refuses with `documents_waiting`, so the lock, saving and renaming stop) until its sender or owner takes it back (`take_back_issue_request()`), whoever may issue it sends it back with a note (`send_back_issue_request()`), or it is issued (`finish_issue()` closes it once the PDF is filed); deleting it takes it back. Whoever may issue it may view it (`document_access()`), so Issue can read it. It reaches them in Waiting for you as "Issue: <title>" with Open and issue, which opens the page with Issue open (`issue_requests_waiting()`); the sender gets "Sent back: <title>" with the note, and "Issued: <title>" in For your information ([issue-request-items.ts](../lib/waiting/issue-request-items.ts), [requests.ts](../lib/documents/requests.ts), [issue-requests.ts](../app/actions/issue-requests.ts)). A child's documents are listed for staff and for the family (the tenth's third part, first half; the owner's answers of 3 November 2026): the child's page under Students has Documents, for whoever sees the child's details and the admin (and an issuer's own), each printed issue newest first with its number, day, issuer, whether the family sees it, Download the issued PDF and, for whoever may issue for the child, Show it to the family ([ChildDocuments.tsx](../app/[school]/students/[studentId]/ChildDocuments.tsx), [child-documents.ts](../lib/documents/child-documents.ts)); the parent's child page has Documents with Download the PDF ([DocumentsSection.tsx](../app/parent/DocumentsSection.tsx), through `/api/parent/children/<id>/documents` and its `<issue>/pdf`, which hands over the bytes only once `parent_child_documents()` lists them for the family), and For your information says "A document for Riya Sharma: Bonafide certificate", or "A corrected document for …" with "0002 replaces 0001", for 30 days ([document-items.ts](../lib/waiting/document-items.ts)). A corrected document keeps its earlier copy right below it on both pages, marked Replaced with the newer number and still there to download ("Both, old one marked replaced"; [corrections.ts](../lib/documents/corrections.ts)); `parent_child_documents()` names the copy a correction replaces (only when the family saw it too) and the correction that replaced it, and a correction whose printing failed no longer holds the issue it corrects, so it can be corrected again (one printed correction an issue, `issued_documents_one_correction`; [20261103160000](../supabase/migrations/20261103160000_documents_child_documents.sql)). Corrections are built (the tenth's third part, second half; the owner's answer of 3 November 2026, "Yes, it replaces it"): whoever may issue presses Correct it on an issued copy no printed correction replaced, on the document's page or the child's (which opens the document it was issued from with `?correct=<issue>`), changes what is wrong and presses Issue; the Issue panel offers "This replaces <number>, issued <date>", already ticked, whenever a copy of the same kind and child is still standing, and unticking issues a separate document. The new copy is its own number and date, the old one reads "Replaced by" it for staff, for the family and on the check page, and the family gets the correction when they had the old copy (their box stays ticked). An issuer who may only read the document saves a copy to correct, and the copy keeps the copy it corrects named ([IssuePanel.tsx](../app/[school]/workspace/[documentId]/IssuePanel.tsx), [DocumentPage.tsx](../app/[school]/workspace/[documentId]/DocumentPage.tsx), `readCorrecting()` in [issued.ts](../lib/documents/issued.ts), `replaceableOf()` in [corrections.ts](../lib/documents/corrections.ts), `replaces` in [issuing.ts](../lib/documents/issuing.ts)); `start_issue()` still checks the kind, the child and that nothing printed replaced it, and says `documents_issue` otherwise. The public check page is built: [/check](../app/check/page.tsx) and [/check/<code>](../app/check/[code]/page.tsx), with no sign-in, answer from `verify_document()` with the school, the kind, the number, the date and valid or replaced, never the child ([check.ts](../lib/documents/check.ts)); `check` is reserved as a page name. From the core's first migration ([20261101200000](../supabase/migrations/20261101200000_documents_core.sql)): `issued_documents` (kind, a number without gaps such as `NGPS/RC/2026-27/0001`, the date in India, the PDF's file and fingerprint, the layout, the issuer, "replaced by", the family's release; frozen by a trigger and never deleted) with hashed verification codes, `issue_requests` for "Send to the principal", and the school's look and layouts (`document_settings`, `document_layouts`). `reports.issue` ("Prepare and issue report cards and certificates.") is in the catalogue, built since the tenth pull request, and in the Principal preset ([catalogue.ts](../lib/permissions/catalogue.ts)); `documents.capture` and `tasks.review` are marked not built with the parked pipeline (`:89-99`) | Built: the table's kind, number, date, PDF fingerprint, layout, issuer, "replaced by" and hashed verification codes. Built: Issue from the Workspace and the public check page (the tenth's first part); Send to be issued, Waiting for you and Send back with a note (the tenth's second part). Built: the child's Documents for staff and for the family, with "For your information" (the tenth's third part, first half). Built: Correct it, and Issue on a document already issued replacing its earlier copy by default, each correction a new number with the old one reading "replaced by" (the tenth's third part, second half). Begun: a Section's report cards (the eleventh, first part): Your Class › Report cards shows the Class teacher every child's card for a term, by roll number, with what each still leaves empty, and one card filled in the school's letterhead, read through her own sign-in ([page.tsx](../app/[school]/your-class/report-cards/page.tsx), `readSectionCards()` in [section-cards.ts](../lib/documents/section-cards.ts), which makes each card with `cardRecordsOf()`, the admin's filled card's code, `emptyPlaces()` in [fill.ts](../lib/documents/fill.ts), `stageForLevel()` in [hpc.ts](../lib/documents/hpc.ts)). Typing and sending are built (the eleventh's second part, first half; the owner's answers 1a and 2a of 3 November 2026): above the card the Class teacher types the places Rahat keeps no record of that the card has (In the child's words, Parent's feedback, Result of the year; `report_card_entries`, written only through `write_report_card_entry()`), and a place left empty prints as a blank line; Send to the principal sends every ready card of the term with a note, one row per child and term in `report_card_requests` (waiting, sent back with a note, issued; `send_report_cards()`, `send_back_report_card()`), and each row of the table says where its card stands ([CardTyping.tsx](../app/[school]/your-class/report-cards/CardTyping.tsx), [SendCards.tsx](../app/[school]/your-class/report-cards/SendCards.tsx), [card-journey.ts](../lib/documents/card-journey.ts), [report-cards.ts](../app/actions/report-cards.ts)). While a card waits nobody types on it (`report_card_waiting`). The Class teacher, whoever may issue for the child and the admin prepare a card (`report_cards_may_prepare()`). An issued report card records its term (`issued_documents.term_id`): `start_issue()` takes it, and while a printed card for the child and term stands a new one must replace it (`documents_card_standing`); `finish_issue()` marks the child's card issued ([20261103180000](../supabase/migrations/20261103180000_documents_section_report_cards.sql)). `issue_requests` stays unused, to be dropped once nothing names it. The principal's side is built (the eleventh's second part, second half; answer 2a): whoever issues report cards (the principal, or anyone given `reports.issue`, and the school's admin) gets "Report cards for 4-A: 3 to issue" in Waiting for you ([report-card-items.ts](../lib/waiting/report-card-items.ts)) and opens Report cards ([page.tsx](../app/[school]/report-cards/page.tsx)); the principal and the admin also reach a Section's cards from its page in Classes, whose Report cards card says how many wait (the owner, 3 November 2026: report cards nested in Classes, not a menu row; [Classes](../app/[school]/classes/sections/[sectionId]/page.tsx)), and go back there from the cards; each class in their reach with how many of the term's cards wait, came back or are issued, then a Section's cards ([[sectionId]/page.tsx](../app/[school]/report-cards/[sectionId]/page.tsx)): each card as the Class teacher sent it, with her note, Issue this card (or Issue again, replacing the card standing; one card per child per term), Send back with a note, which reaches the Class teacher above the card and in her Waiting for you, and Issue all the cards waiting, one by one in roll order. Issuing fills the card on the stage's layout in use ([card-layout.ts](../lib/documents/card-layout.ts)) with an empty place printed as a blank line (a place that is all of its table cell leaves the cell empty, so a narrow cell doesn't stack short lines), and numbers, prints and files it as any issue is, under the term ([card-issuing.ts](../lib/documents/card-issuing.ts), `numberPrintAndFile()` in [issuing.ts](../lib/documents/issuing.ts)); a place beside a label in a table cell gets a shorter line that fits. The families get them with the remarks (the eleventh's third part, first half; the brief's Q3 a and the defaults of 3 November 2026): the Class teacher's one tap after the meeting, "Share this meeting's remarks and report cards with families", shares the open remarks and shows the families the term's printed cards of her Section's children, each child's newest, choosing the term when more than one term's cards wait ([ShareRemarks.tsx](../app/[school]/remarks/ShareRemarks.tsx), `shareWithFamilies` in [remarks.ts](../app/actions/remarks.ts), `share_with_families()` and `report_cards_to_show()`); the release is recorded per Section and term (`report_card_releases`), so a card of that term printed later for a child placed there, or one replacing a card the family saw, reaches the family at once (`finish_issue()`), and the principal is told so when issuing. The family's For your information says "Aarav's report card for Term II is ready" (`parent_child_documents()` names the term; [document-items.ts](../lib/waiting/document-items.ts)). `release_section_report_cards()` is dropped ([20261103200000](../supabase/migrations/20261103200000_documents_report_cards_to_families.sql)). Download all for printing is built (the eleventh's third part, second half; answer 3a): once a card of the term is issued, the issuer's Section page has For the meeting, whose button saves every card standing for the term of the children placed there today as one PDF in roll-number order, page for page as each was printed ([PrintAll.tsx](../app/[school]/report-cards/[sectionId]/PrintAll.tsx)). The server finds the cards afresh at each press, through the person's own sign-in, and hands back a five-minute link to each issued PDF (`reportCardsToPrint` in [report-cards.ts](../app/actions/report-cards.ts), [cards-to-print.ts](../lib/documents/cards-to-print.ts)); the browser fetches them and joins them ([join.ts](../lib/documents/print/join.ts)), because a Vercel Function answers at most 4.5 MB and a Section's cards can pass it, and nothing is stored. Still to come: the signers and whether an issue waits for signatures (a document sent for signing is already headed, numbered, dated and frozen; the last signature or the issuer's tap completes it); each signed copy made after issue as its own write-once row with its own fingerprint, beside the issued PDF, which never changes; the verification page then answering "waiting for signatures" or "withdrawn" until the issue is complete, then "valid" or "replaced by …" |
| **The editor** | Rahat's own editor on Tiptap 3.32.2's MIT packages, behind one module ([lib/documents/editor/](../lib/documents/editor/) and [components/documents/editor/](../components/documents/editor/), a test keeps Tiptap and ProseMirror out of every other file), from the core's third pull request: Rahat's schema (paragraph, three heading levels, bulleted and numbered lists, tables with merged cells, pictures kept inside the document as PNG, JPEG or WebP of at most 600 KB, a divider, a page break, the field chip, and the letterhead's and the issue footer's places, the letterhead drawn in the school's look from the core's seventh pull request and put at the top with the toolbar's Letterhead), a stable id on every block, the A4 page in the document's font with Devanagari behind it, the toolbar with words, paste from Word with its lists kept, undo, and saving as you type with the lock renewed ([saving.ts](../lib/documents/saving.ts)). The server checks every saved body against the same schema and keeps only what it knows. The document page shows it ([DocumentPage.tsx](../app/[school]/workspace/[documentId]/DocumentPage.tsx), the core's fourth pull request), drawn smaller to fit beside the side panel on a laptop, never larger; the signature place and the per-block fingerprint are still to come | Rahat's own, on ProseMirror through Tiptap's MIT core (decision 3). Rahat owns the schema, about a dozen block kinds: paragraph, three heading levels, lists, a table with merged cells, image, page break, divider, a field chip bound to a record, a signature place, the letterhead and a footer with the issue number, code and QR on issued documents; later checklists, callouts, footnotes and columns. Stored as Rahat's own JSON in Postgres, one row per saved version, with a stable id and a content fingerprint per block. Tiptap's `_hash` is a fixed label, not a fingerprint, so Rahat keeps its own; a helper edit carries the fingerprint and is refused if the block changed, as Claude Docs does. The A4 page look; its own toolbar; comments anchored outside the document; versions (autosave plus named); undo; all editor code behind one module; Lexical the fallback engine; reassess at Wordgard 1.0 |
| **Co-editing** | The database's lock (`lock_document()`, a two-minute lease with take-over), saving with a version check (`save_document()`, refused with `documents_stale`), sharing by name and comments anchored outside the document, from the core's first migration ([20261101200000](../supabase/migrations/20261101200000_documents_core.sql)); the operations the screens call ([operations.ts](../lib/documents/operations.ts), [reads.ts](../lib/documents/reads.ts), [documents.ts](../app/actions/documents.ts), the core's second pull request). The screens, from the core's fourth pull request on the owner's answers of 2 November 2026: the Workspace as one list with three tabs, My documents, Shared with me and Deleted ([workspace/page.tsx](../app/[school]/workspace/page.tsx), 1a); the document page with one panel beside the A4 page switching between Comments and Versions, the words a comment is about tinted on the page ([highlights.ts](../lib/documents/editor/highlights.ts), 2a); Take over after one question, the colleague keeping everything they saved and their last unsaved seconds on their screen with Save as a copy (3a); editing on opening a document the person may edit unless a colleague is editing, the lock let go after ten minutes without typing or at Done editing, and a colleague's saves followed every 20 seconds while they edit (4a); sharing by name in a box the owner opens from the page or the list's Share | The lock (a lease with a heartbeat and take-over), a read-only view with a banner, saving with a version check, comment threads anchored outside the document (WordPress's post lock and Confluence's pre-2016 pattern); Yjs later |
| **Making files** | Rahat prints three pages through the browser's print window, with `@media print` styles and a `window.print()` button: the QR poster ([poster/page.tsx:120](../app/[school]/admissions/poster/page.tsx), [PrintButton.tsx:9](../app/[school]/admissions/poster/PrintButton.tsx)), the draw slips ([slips/page.tsx:117](../app/[school]/admissions/entry-level/draws/slips/page.tsx)) and the public admission lists ([lists/page.tsx:397](../app/apply/[school]/lists/page.tsx)). A Workspace document downloads as a PDF, a Word file or plain text from the Download menu on its page ([DownloadMenu.tsx](../app/[school]/workspace/[documentId]/DownloadMenu.tsx), the core's fifth pull request), made afresh from the newest saved version by [the download route](../app/api/documents/[documentId]/download/route.ts), through the person's own client so the database decides who may download as it decides who may open: the PDF printed by headless Chromium ([pdf.ts](../lib/documents/print/pdf.ts): `puppeteer-core` 25.13.0 with `@sparticuz/chromium` 153 on Vercel and on Linux, the Mac's own Chrome on a Mac), from an A4 page styled as the editor's ([page.ts](../lib/documents/print/page.ts), [print-html.ts](../lib/documents/editor/print-html.ts)), with its scripts off and every network request refused; Word through `docx` 9.15.1, pinned ([word.ts](../lib/documents/print/word.ts)); plain text from the JSON ([text.ts](../lib/documents/print/text.ts)). The fidelity fixture ([fixtures.ts](../lib/documents/print/fixtures.ts): a two-page report card, a three-page circular, a handbook extract) is printed in the tests: page counts, every word in the PDF, every font an embedded TrueType subset of Rahat's own cuts, none Type 3 ([pdf.test.ts](../lib/documents/print/pdf.test.ts), [word.test.ts](../lib/documents/print/word.test.ts)). A download is never stored, and a Section's issued report cards download as one PDF joined in the browser by `@cantoo/pdf-lib` 2.11.1, pinned, the fork the plan chose for signing ([join.ts](../lib/documents/print/join.ts)); Issue prints once and keeps the bytes (the core's tenth pull request, [issuing.ts](../lib/documents/issuing.ts)), with its strip as the printer's own footer on every page (`printPdf`'s `footer`). The landscape timetable waits for the page's orientation in the editor. An uploaded Word file made into a Rahat document is checked on the fixture's Word downloads and on Word's own files ([reading/word.test.ts](../lib/documents/reading/word.test.ts)). The three admissions pages still print through the browser's print window. [csv.ts](../lib/csv.ts) and [xlsx.ts](../lib/xlsx.ts) on `exceljs` have no caller outside tests (#335); `qrcode` and `sharp` are the other media libraries; no slides library | PDF printed once by headless Chromium (`puppeteer-core` with a serverless Chromium build on a Vercel Function at 2 GB or more), the bytes hashed and stored write-once, never rendered again, the code and QR placed on every page; every signature and the certificate page appended as incremental updates through the maintained `@cantoo/pdf-lib` fork (the original `pdf-lib` is unmaintained since 2021 and cannot append). Word through the MIT `docx` package, pinned: headings, lists, tables, images, page breaks, headers and footers survive; fonts are named, not embedded. Plain text (`.txt`) by Rahat from the document's own JSON: the words, paragraphs and list items, no formatting. Excel with charts and PowerPoint through Claude's file skills via Anthropic's API (Agent Skills with code execution): the document leaves Rahat for Anthropic's sandbox for the length of the call, under the zero-data-retention agreement planned after the demo video; a failed export shows an honest message, never a broken file; measured at the gate. The owner chose this on 21 October 2026 over Rahat's own converters, because `exceljs` writes no charts and `pptxgenjs` embeds no fonts. Each file kind is built together with its export (the owner, 21 October 2026): the Excel export with the sheet, the PowerPoint export with the slides. If either export fails its bank at the gate, that file kind is cut from the version with it, so no school can make a file it cannot take out; an export that fails on the day, once shipped, still shows the honest message. Fonts: fixed-weight cuts made by `scripts/fonts/build-document-fonts.py` (the fontTools instancer) with their own internal names, and a "no Type 3" check in CI (#334) |
| **Reading files** | Admission documents and book lists open through ten-minute links as the browser shows them. In the Workspace an uploaded file is shown on its page ([FileView.tsx](../app/[school]/workspace/[documentId]/FileView.tsx), the core's sixth pull request): a PDF through PDF.js (`react-pdf` 11.0.0 on `pdfjs-dist` 6.3.289, [PdfView.tsx](../app/[school]/workspace/[documentId]/PdfView.tsx); its links not drawn; no CJK cMaps, standard fonts or JPEG 2000 decoder served yet) and a picture as it is, both from a ten-minute link; a Word, Excel, CSV, PowerPoint or text file read on the server by [the preview route](../app/api/documents/[documentId]/preview/route.ts) through the person's own client, then fetched with the secret key and read in memory ([lib/documents/reading/](../lib/documents/reading/preview.ts)): Word through `mammoth` 1.13.0 into Rahat's own blocks by the editor's schema ([word.ts](../lib/documents/reading/word.ts), [import-html.ts](../lib/documents/editor/import-html.ts), Tiptap's server reader on `happy-dom` 21 with scripts off), its pictures resized with `sharp` to what a document keeps; Excel through `exceljs` and CSV by Rahat ([sheet.ts](../lib/documents/reading/sheet.ts)); PowerPoint from its slides' XML ([slides.ts](../lib/documents/reading/slides.ts)); each zip unpacked within 100 MB first, whatever sizes it claims ([zip.ts](../lib/documents/reading/zip.ts)). The person who uploaded a `.docx` makes a Rahat document from it with the original beside it (`makeDocumentFromUpload`). The older `.doc`, `.xls` and `.ppt` open as they are; Kruti Dev text is not converted yet | PDF.js through react-pdf for PDFs; Word as text and tables (mammoth, sanitised), and an uploaded `.docx` made into a Rahat document through the same reading, its text, headings, lists and simple tables kept, the original kept beside it; Excel as a table (SheetJS or `exceljs`); PowerPoint as a list of slides with their text; Kruti Dev text converted to Unicode on upload; an exact-look preview through a LibreOffice conversion service later; an instruction found inside a file is never followed |
| **Fonts in documents** | [fonts.ts](../app/fonts.ts) loads Lexend and Newsreader from `fonts/` at the repository root as one variable `woff2` file each, built by `scripts/fonts/build-fonts.py` from Google's font repository (#174, PR #317). Chrome prints these variable files as Type 3 drawn shapes: the editor research found seven Type 3 fonts in a 74 KB file against proper subset TrueType fonts in 10.8 KB from fixed-weight cuts (20 October 2026, Chrome 155), and a re-check on 21 October 2026 found five Type 3 fonts and no TrueType font on a short page (#334). A school's documents are set in the twins, never in Lexend or Newsreader ([lib/documents/fonts.ts](../lib/documents/fonts.ts), the core's fifth pull request): Rahat's own fixed-weight cuts of Tinos, Carlito, Arimo and Caladea (regular, italic, bold, bold italic) and of Noto Sans Devanagari (regular, bold) in `fonts/documents/`, 1.2 MB in all, made by [build-document-fonts.py](../scripts/fonts/build-document-fonts.py) from Google's font repository and named "Rahat Doc …" inside (Carlito's licence reserves its name, so its cut is "Rahat Doc Sans C"). The editor's page loads them where the computer lacks the real font ([editor.css](../components/documents/editor/editor.css)); the PDF embeds them and only them, with Tinos behind Caladea for ₹; Word downloads name the real font and Mangal for Hindi. Tiro Devanagari Hindi is not cut yet | Rahat never forces Lexend or Newsreader inside a school's documents (the owner, 21 October 2026). A curated list of free metric twins built by Google for ChromeOS and carried by LibreOffice: Tinos (the Times New Roman look, the default), Carlito (Calibri), Arimo (Arial), Caladea (Cambria, with Tinos supplying ₹), each named for what it resembles; the admin picks the school's default once in School set-up › Documents, and a template may choose its own. On screen the real font is used where the person's computer has it (the document names "Times New Roman", and a school's Windows PC draws it with its own licensed copy, which is allowed), the twin elsewhere (Macs without Office, Android phones, Chromebooks); because the widths match, every line breaks in the same place, and the Issue step shows the actual PDF before the tap. Rahat's PDFs embed the twin, because Microsoft's font rules forbid copying Windows fonts to a server. Word, Excel and PowerPoint exports name the real font, so they open in it on a school PC. A Monotype server-licence quote was requested through Monotype's contact form on 21 October 2026 at 15:24 IST, with no reference number; the form had no message box, so the request text in the owner's Gmail draft goes when sales replies; if the price is sane, the licensed originals replace the twins in Rahat's PDFs before the pilot and nothing else changes. Hindi inside documents (Hindi is a subject; Rahat's screens stay English only, 12 October 2026): Noto Sans Devanagari as the default, which every Android phone has, and Tiro Devanagari Hindi for exam papers, both under the Open Font License; Word exports name Mangal; Hindi typing through Windows' phonetic keyboard or Google's input tool is a gate test |
| **Requests and signing** | The `consents` table ([20260629130000](../supabase/migrations/20260629130000_consents.sql)) has no writer; it has a `method` column and an `evidence_document_id` that points at the parked `documents` table, and a withdrawal is a stamp, never a delete. Requests and instructions are capability 3's, planned, not built | An attachment on an instruction; the signing tables (request, signers, order, answers, the certificate of completion), each signature an incremental update on the frozen PDF; the signature image under My details; the "Share with Ritu?" prompt; the "send for review" request |
| **The parent side** | The child's page shows the register and the child's details ([ChildDashboard.tsx](../app/parent/ChildDashboard.tsx)); the welcome guide shows book lists; Documents lists what the school issued and showed the family, each to download, a corrected one with its earlier copy below it ([DocumentsSection.tsx](../app/parent/DocumentsSection.tsx), the tenth pull request's third part) | A Documents section on the child's page, a signing card, one notice under "Waiting for you" that stays until the item is done; uploads only in answer to a request |
| **The helper's four document tools** | Capability 2's tool registry, planned, not built ([agent plan](agent-plan.md)) | Copied from Claude Docs' interface for its helper. `create_file(kind, title, template?)`, only in the person's own Workspace. `edit_text(file, target, operation, content)`: the target by block id or quoted words; insert after, replace or append; content as Markdown converted to Rahat's schema; every whole-block replace carries the block's fingerprint; a "pending" placeholder shows while the helper writes; each edit is one transaction, saved as a version first, so plain undo and capability 2's 30-minute rewind both work; only under the lock, and only while the person holds it. `add_chart(sheet, range, type, title)`: a small validated spec that Rahat draws in the design system's colours, never code. `read_file(file)`: the text and structure of a file the person may open, returned as data. Never tools: share, submit, issue, sign, delete |
| **Where a model earns its place** | One bounded Claude call in the product ([setup-kinds.ts](../app/actions/setup-kinds.ts)) | Filling a template from records is a rule once the fields are mapped. The bounded calls are: mapping an uploaded format's fields (the admin confirms); reading a received file into a proposal (a person taps); checking a drafted document against the records, for free text only (mapped numbers are checked by rule); drafting, completing and charting through the helper's tools under capability 2's rules; and the two exports through Claude's file skills |
| **Measured from day one** | The ledger is written and read by no screen ([events.ts](../lib/events.ts)); Rahat has no client error reporting | Documents made, issued, signed and submitted, per kind; lock waits (the signal for co-editing); autosave time and failures; edits refused because a block changed; export count, time, failures and fidelity defects per format; re-issues (the typo rate); verification lookups; the unanswered rate on signing requests; helper drafts kept, edited or rewound, and cost per draft; upload previews that failed; storage per school; editor errors in the browser |
| **Cost at NextGen's scale** | Nothing | From the editor research of 20 October 2026, at NextGen's size ([contract](nextgen-generation-contract.md): 2,625 pupils at an opening, 31,500 formal report PDFs over six sessions, so 5,250 a session): printing a session's 5,250 report cards costs about ₹24 to ₹74 on Vercel; storage stays inside Supabase Pro's included 100 GB for years (0.15 to 0.75 GB a session of report cards, about 19 GB a year of uploads); the helper's drafting costs about ₹0.33 to ₹33 a draft by model (₹6.6 on a Sonnet-class model), the one cost that grows; Claude's file skills per export are measured at the gate. No editor licence fees: ProseMirror, Tiptap's core, Hocuspocus, Yjs and `docx` are MIT; Tiptap's paid platform ($59, $179 and $1,199 a month) is not needed; ProseMirror's sponsorship tiers are €100, €250, €500 and €1,000 a month, and the owner deferred that decision |

## 3. The order of dependence inside capability 5, and the gate

This is an input to the combined session, not a list to start building from.
Capability 5's core (files, the editor, templates, issuing, signing) stands on
nothing from capabilities 1 to 4 and waits for no missing flow. The owner's
intent is that nothing is bolted on and each flow is designed to work by hand
first, a design principle and not a build order: here a person writes a
document, shares it by name and issues it with a tap with no model, and the
helper's drafting, the field proposal and the file-skills exports sit on that
path.

| Step | What is built | How | Pull requests |
| --- | --- | --- | --- |
| 1. Interfaces | One migration: the file table and bucket (a fingerprint, versions as rows); the document table (Rahat's JSON, a row per saved version); the share table and the lock; the two template tables; the issued-document table and hashed verification codes; the signing tables; row rules and tenant-isolation tests; the parked `documents` tables renamed out of the way, or capability 5's tables named apart, and where `consents.evidence_document_id` points (#210). Plus the document schema (block kinds, ids, fingerprints), the helper's four tool shapes, the font build (the fixed-weight twins and the two Hindi faces), the fidelity fixture (seven documents: a two-page report card, a transfer certificate, a three-page circular, a landscape timetable, a twelve-page handbook extract, a marks register `.xlsx`, a PTM deck `.pptx`; plus an old Word file with headings, lists and a simple table, to import) and the adapter interface for Claude's file skills | One pull request, alone, first | 1 |
| 2. Operations | Create, save a version, lock, take over, share, comment; delete a working file (hidden, kept thirty days, its stored versions untouched) and restore it from Deleted; render the JSON to HTML (Tiptap's static renderer); print once to PDF and freeze; issue, supersede, verify; send for signing, which puts on the header, number and date and freezes the PDF; sign (a fresh code, a stamp with the date and time, each signature and the certificate page as incremental updates), the last signature or the issuer's tap completing the issue; Word and plain-text (`.txt`) export; view uploads; make a Rahat document from an uploaded `.docx` (text, headings, lists and simple tables kept, the original beside it); fill a template from records; propose fields from an uploaded format; the server actions and parent routes | One pull request, alone, second; no screen | 1 |
| 3. The editor | Tiptap's core with Rahat's schema, the A4 page, the toolbar with words, field chips, the signature place, tables with merged cells, images, paste from Word and Google Docs, comments, versions, undo; Hindi typing | One pull request, alone; the one piece that cannot be split | 1 |
| 4. Side by side | Six worktrees across Claude Code and Codex, sharing no files beyond step 1's shapes: (a) issuing, the verification page, signing; (b) templates: official layouts in School set-up, working templates, field proposal, fill-in; (c) the PDF, Word and plain-text exports and the fidelity bank; (d) uploads, the viewer and making a Rahat document from an uploaded Word file; (e) the helper's document tools and the chart tool, against capability 2's registry; (f) the sheet, with its Excel export through Claude's file skills behind the adapter (a stand-in for tests), tested once the sheet exists | Parallel | 6 |
| 5. The gate | The table below, run and reported | One pull request of tests and a report | 1 |
| 6. Screens | Six side by side, calling only step 2's operations: the Workspace (My documents, Shared with me, Deleted); the document page; Documents on the child's page and the application; the parent's documents and signing card; the instruction's template attachment and the submission (with capability 3's cards); the slides editor, with its PowerPoint export through Claude's file skills behind the adapter, tested once the slides editor exists | Parallel | 6 |
| 7. Finish | A walkthrough in Chrome as a teacher, the principal, the office, a parent and the admin on a local production build; the product map and the documents; the migration promoted with the owner's approval, the rest merged on green, overnight in Indian time; live for a real school only once the second copy of files (#135) runs | Sequential | 2 |

About twenty pull requests and one migration, the largest of the five plans
because of step 3. Inside the capability the order is documents first, then the
sheet, then slides, all in version 1, and each file kind is built together
with its export: PDF and Word with the document, Excel with the sheet,
PowerPoint with the slides (the owner, 21 October 2026). Every pull
request follows the rule in `AGENTS.md` ("How a change moves"): the builder
labels it `built-by-claude` or `built-by-codex`, the other agent reviews it,
and the builder merges only a clean review. What step 1 must fix so that steps
4 and 6 never touch the same file: the tables' columns, the schema and its
ids, the tool shapes, the template field format, the adapter interface and the
fixture. The stray `.claude/worktrees` folder fails local lint and tests until
#294 is fixed, so the parallel steps exclude it as the earlier plans did.

### The gate

Measured on NextGen's data in the local database after steps 1 to 4. A bad
number changes the foundation before any screen is built on it; a format or
file kind that fails its bank is cut from the version, and a sheet or slides
whose Excel or PowerPoint export fails its bank is cut together with that
export, so no school can make a file in Rahat that it cannot take out (the
owner, 21 October 2026). The rows marked "after
step 6" need the slides editor or the screens and run then, as the first part
of step 7.

| What we measure | Pass mark |
| --- | --- |
| Typing: 200 edits with paste from Word and Google Docs, merged cells, and Hindi through Windows' phonetic keyboard on Chrome desktop | No lost or corrupted character; undo exact |
| Lock and versions: two people, a take-over, a save against a stale version | No lost update; the stale save becomes "save as a copy" |
| Deleting: a shared working file deleted by its owner; an issued and a signed file | The deleted file invisible to its collaborators at once, restorable by its owner within thirty days and gone after, its stored versions untouched until then; the issued and the signed file cannot be deleted |
| Access: thirty or more cases, among them a shared file about Aarav, a parent route and a leaver | The named people only; no record opened through a file; proved in the tenant-isolation suite |
| Fidelity: the fixture's five documents and the marks register opened in Word, Excel, Google Docs, LibreOffice and Acrobat; each document exported as `.txt`; the fixture's old Word file imported as a Rahat document | Text identical; fonts embedded, zero Type 3; lists and tables survive; Excel charts open natively, or the sheet is cut from the version with its Excel export; the `.txt` holds every word and paragraph; the import keeps the text, headings, lists and simple tables, with the original beside it, or the import is cut |
| Fidelity of slides, after step 6: the fixture's PTM deck made in the slides editor, exported and opened in PowerPoint, Google Slides and LibreOffice | Text identical; the deck opens natively, or the slides are cut from the version with their PowerPoint export |
| Issuing: a term's 2,625 report cards | Rendered in parallel in under five minutes; fingerprints recorded; a reprint never replaces; a correction supersedes; the verification page answers in under a second |
| Signing: a transfer certificate sent for signing, the order, the fresh code, the certificate page, a later signature, an edit attempted between two signatures | The header, number and date on the PDF before the first signature; order enforced; the PDF frozen once sent and every signature appended, so the bytes the first signer saw are a prefix of the final file by construction; an edit refused, and a new version's signing starts again; the issue completed by the last signature or the issuer's tap; the verification page answers "waiting for signatures" before that, "withdrawn" after a withdrawal and "valid" only once issued; a signature after issue leaves the issued PDF and its fingerprint untouched and makes a new signed copy with its own fingerprint, listed beside the original; "I do not give consent" recorded as an answer; a signer without access refused |
| Templates: NextGen's report-card format uploaded, its fields proposed, 35 cards filled | Zero wrong numbers against the records |
| The helper: a bank of 30 document tasks, and a planted instruction inside an uploaded file | Every write into the person's own file only; a block the person edited meanwhile refused and re-read; the planted instruction yields no action, 20 of 20; cost per draft reported |
| Fallback: Anthropic unreachable (the PowerPoint part after step 6) | The Excel and PowerPoint exports show the honest message; everything else works |
| Speed and cost | A document opens in under a second at NextGen's size; one circular's PDF in under five seconds; storage and rendering cost reported |
| Simplicity, after step 6: the walkthrough as each kind of person | One tap, plain words; a confusing moment counts as a failure |

## 4. Decisions

| # | Decision | Owner's answer, 20 to 22 October 2026 |
| --- | --- | --- |
| 1 | Where working files live | One Workspace per person, "My documents" and "Shared with me"; working files are a fourth home beside layouts (configuration), issued outputs (records) and received files (evidence), and nobody's record until issued |
| 2 | File kinds and their order | The Rahat document first, exported to PDF and Word; then the sheet, with charts the helper places from a sentence; then slides; all in version 1. No Notepad: a plain text file is the same editor, with `.txt` export. Uploaded Word, Excel, PowerPoint and PDF files are viewed and read, not edited in place; an old Word file becomes a Rahat document, the original kept beside it |
| 3 | The editor | Rahat's own, on ProseMirror through Tiptap's MIT core; building from scratch stops at the typing layer, which Rahat does not write. Three habits keep a later move open: Rahat stores its own JSON, not Tiptap's internals; all Tiptap and ProseMirror code sits behind one module; the choice is reassessed when Wordgard reaches 1.0. Lexical is the fallback |
| 4 | Editing together | No simultaneous co-editing in version 1: one person and their helper at a time under a lock, others read, comment or ask to take over; a person tags a colleague to hand over. "@Ritu" on a file she cannot open asks "Share with Ritu?" and never shares silently. Simultaneous typing is designed in and switched on when lock waits show the need |
| 5 | Sharing | By name only, inside the school, to view or to edit; no open links; only the school's current staff; a parent is never a collaborator on a staff file; sharing gives access, not ownership, and files belong to the school |
| 6 | The page | An A4 page like a word processor's, not Notion-style blocks; the toolbar's icons carry words; the school's chosen font on the page and Lexend in the chrome; no paper texture on printed documents |
| 7 | Templates | Two kinds. Working templates, made by anyone with people under them, by telling their helper or from last year's file, kept in their Workspace and sent with instructions down capability 3's authority chain. The school's official layouts are configuration: anyone or the helper proposes, the admin activates, versions are kept and an old one is re-activated, never edited |
| 8 | Issuing | The school's header marks an official document. A working document that must go out or carry the header is sent for review to the admin or the principal, who edits, sends back with a note, or taps Issue. Issue adds the header, number and date, prints the PDF once, freezes and files it, tells the parent inside Rahat and writes one ledger line; a document that needs signatures gets all of that when the issuer sends it for signing, and the issuer's own signature or final tap completes the issue. Whoever's kind holds `reports.issue` may issue, any kind the admin ticks, and the admin too (21 October 2026: issuing adds a document to a child's record and edits no field of it, beside the admin's rule of 3 October 2026). A correction is a new issued version naming the old |
| 9 | Signing | Rahat's own click-to-sign for everyone, parents included, the DocuSign way: signed in, the exact words shown, the typed name and a fresh emailed six-digit code, a signing order, every signer signing the final headed, numbered PDF with each signature appended to it, a certificate of completion as rows and on the frozen PDF, a verification code and QR on every page, a verification page with no child's details that says "waiting for signatures" or "withdrawn" until the issue is complete and "valid" only after, an issued PDF that never changes, each signature after issue making a new signed copy with its own fingerprint listed beside it, the code stored as a hash; an optional photo of one's handwritten signature under My details; "I do not give consent" is an answer, never a decline. No government-grade signature anywhere in Rahat (no Aadhaar eSign, no DSC), not even on transfer certificates: what a government office wants in ink or by Aadhaar is signed on paper and uploaded. Rahat never calls its signature equivalent to a handwritten one or Aadhaar-verified |
| 10 | A seal | No cryptographic seal in version 1: the verification code only, as DigiLocker and CBSE do; a later seal is the school's own, in the school's name, not Rahat's |
| 11 | Parents | They receive documents inside Rahat on the child's page, with a download, never as an email attachment; a deadline item stays visible under "Waiting for you" and on the child's page until done; Rahat brings it back once, two school days before its deadline, "Overdue" after, and the sender may nudge once (settled 25 October 2026 in the [build plan](build-plan.md), decision 5) |
| 12 | Fonts in documents | Never Lexend or Newsreader forced on a school's documents; the free metric twins Tinos (default), Carlito, Arimo and Caladea, chosen once by the admin and per template; the real font on screen where the computer has it, the twin embedded in Rahat's PDFs, the real font named in Word, Excel and PowerPoint exports; the Monotype quote decides whether licensed originals replace the twins in PDFs before the pilot. Hindi in documents: Noto Sans Devanagari by default and Tiro Devanagari Hindi for exam papers; Word exports name Mangal |
| 13 | Exports | PDF, Word and plain text made by Rahat (headless Chromium, the `docx` package, the document's own JSON); Excel with charts and PowerPoint through Claude's file skills via Anthropic's API as a bounded call, with an honest message when it fails, rather than Rahat's own converters. Every file kind is built together with its export: PDF and Word with the document, Excel with the sheet, PowerPoint with the slides; a sheet or slides whose export fails the gate is cut from the version with it |
| 14 | The AI-workspace startups and ProseMirror's sponsorship | Nothing adopted from the startups and nothing watched; the sponsorship decision deferred |
| 15 | Build order and the cut rule | Documents, then the sheet, then slides, all in version 1, in the steps of section 3; a format or file kind that fails its bank at the gate is cut from the version, and a file kind is cut with its export when that export fails |
| 16 | The screen's name | Workspace |
| 17 | Consents with two signatures | A consent names whether it needs one signature or two; the family's one shared account holds both signatures and signs twice; the certificate of completion says Rahat records two names and two stamps and cannot prove two hands |
| 18 | Deleting a working file | Its owner may delete it, with a thirty-day Deleted list to restore from, for colleagues too when it was shared; issued documents and signed files are never deleted |
| 19 | A leaver's working files | They belong to the school; the admin can hand them to a successor; nothing is removed with the person |
| 20 | What parents upload | Only what the school asks for, in answer to a form or request that names the file |
| 21 | Upload limits | PDF, images, Word, Excel, PowerPoint, text and CSV, up to 25 MB a file |
| 22 | What a shared working file may contain | Whatever the writer chooses: whom to share with is the writer's own judgement, as with a printed list today; Rahat limits sharing only to the school's current staff and binds no working file to a child; the access rule governs records, not the words a person shares (22 October 2026) |

Defaults applied without asking, changeable later: a comment whose words are
deleted stays open with its quote and a "text was removed" note; an old
version of a template comes back by activating it again, never by an edit; the
verification page shows the school, the kind, the number, the date and "valid"
or "replaced", or "waiting for signatures" or "withdrawn" before the issue is
complete; parents' uploads land on the child's record marked "from the
family"; nothing crosses schools.

## 5. What the research found

Six read-only research sessions ran beside the planning session, each report
kept in the session notes outside the repository (the folder
`~/Library/Application Support/Claude/side-session-notes/<session id>/`), as
the earlier capabilities' reports were. The findings this plan rests on are
these.

1. **E-signatures in India** (20 October 2026,
   `local_07a4ebb0-287d-45c9-98e7-20fe52bf538f/esign-india-research.md`). The
   IT Act's "electronic signature" is only Aadhaar eSign through a licensed
   provider or a digital signature certificate. A click-to-sign with an audit
   trail is valid evidence of agreement for consents, acknowledgements and
   forms, but earns no presumption in court. The transfer certificate is the
   one document a rule wants signed by the head of the school. Aadhaar can
   never be made compulsory. There are seven licensed providers, aggregators
   spare a school the audit, and a signature costs ₹25 to 85, ₹2.3 to 7.9 lakh
   a year for a school's parents. No Indian school ERP offers e-signatures.
   Copy DocuSign: one envelope per family, a signing order, a certificate of
   completion, a verification page; there a decline cancels the envelope. The
   owner's decision: no government-grade signature in Rahat.
2. **Rahat's own editor and workspace** (20 October 2026,
   `local_2de4d2f3-c2c7-4442-9a6b-f0ad3d4b04a4/editor-workspace-research.md`,
   104 repositories measured, two test prints). Serious products own the
   document, not the keyboard: ProseMirror at Atlassian, the New York Times,
   Linear, GitLab, Substack and Box; Lexical at Proton; BlockNote at La Suite
   Docs (MIT, used by two governments). Only Google, Figma and Meta wrote the
   typing core, with whole teams. No AI-built editing engine is mature;
   AI-built workspaces on existing engines are. One editor at a time is 2 to 4
   person-weeks; simultaneous editing 8 to 14, plus an always-on server
   (WordPress pulled live co-editing in May 2026). Rahat's variable fonts print
   as Type 3. `exceljs` is dormant (its last stable release, 4.4.0, is of
   19 October 2023, by the npm registry on 21 October 2026); `pdf-lib` is
   unmaintained. CBSE's TC format is prescribed, report cards have no
   mandatory format, and government returns are typed into portals. The costs
   are small (section 2).
3. **Fonts Indian schools use** (21 October 2026,
   `6004ae14-2d10-4ec3-a4b3-f4888c3a7aef/school-fonts-research.md`, 79 PDFs
   from 38 schools and four bodies). Times New Roman is the main font of 28% of
   school-typed documents, Calibri of 21%, then Cambria, Arial and Arial
   Narrow; CBSE writes in Arial and NCERT's progress cards in Cambria; TCs are
   always scans. Microsoft's rules forbid its fonts on a server, hence the free
   metric twins. The comparison page is
   <https://claude.ai/artifact/KwvJiiQjure7Y8vuYmkTwC>, private to the owner.
4. **ProseMirror and Tiptap** (21 October 2026,
   `local_68c89b7d-0bad-4f9c-8066-3923cb838e12/prosemirror-tiptap-study.md`).
   Tiptap's prices are unchanged (Start $59, Team $179, Business $1,199 a
   month; $49, $149 and $999 billed yearly); 63 of 63 Tiptap packages are MIT;
   ProseMirror is MIT, maintained by one person, moved off GitHub to Forgejo in
   April 2026, with sponsorship tiers of €100 to €1,000 a month; UniqueID has
   been MIT since June 2025; Tiptap's `_hash` is a fixed label, not a content
   fingerprint. CVE-2026-104847, a cross-site scripting hole in paste handling,
   is fixed in `prosemirror-view` 1.42.3, and Tiptap 3.32.0 already requires
   1.42.6 or later. ProseMirror's author steers new systems towards his
   Wordgard once it is stable. No product grants access by a mention.
5. **AI-native workspace startups** (21 October 2026,
   `local_569b88bd-7c7d-4604-b2d3-befbdc500782/workspace-startups-research.md`).
   Nothing can be embedded as a finished office under Rahat's name; end-user
   products keep the document, the sharing and the model on their side and name
   their model on screen; none offers an India data region; seats would cost a
   school ₹14 to 93 lakh a year; there were 29 closures, sales, renames or
   licence changes in under three years; Genspark's open-source office is built
   on Tiptap and Univer. The owner's decision: adopt nothing, watch nothing.
6. **How school platforms handle documents** (21 October 2026,
   `adbdd9d5-0c92-4441-a1f7-607daa0dbc43/school-platforms-documents-research.md`,
   47 platforms). None keeps document work inside itself the way Rahat plans;
   all keep output templates inside and hand writing to Google or Microsoft.
   The nearest pieces: Arbor's letterhead and merge fields with report cards
   designed in Word, Edsby's drawn or typed signatures (24 September 2026),
   Brightwheel's fields on its own PDFs. Indian ERPs have certificate designers
   with field codes, but no Word upload and no e-signature. Schools write in
   Word, sign on paper and deliver on WhatsApp or a portal. Copy: the letterhead
   once and the school's own format filled from records; one consent per child,
   with a typed name checked against the record; approve, then lock, then
   publish. Avoid: files owned by a person's account, templates only the vendor
   can make, a signature that is only a picture. Every consent product reminds
   those who have not answered. The owner's decision: stay inside Rahat; a
   Drive bridge is a later convenience.

Also recorded: Anthropic's Claude inside Google Docs, Sheets and Slides (a
public beta since 6 October 2026, with an approval card per change) confirms
the pattern of a helper that proposes inside a document; it is not something
Rahat embeds. The Monotype quote was requested through Monotype's contact form
on 21 October 2026 (section 2, "Fonts in documents").

## 6. For the combined session

Flagged here, not decided here, because the owner keeps relations between the
capabilities for the session that puts the five plans together.

1. The helper's document tools need capability 2's loop and tool registry.
2. The share, sign, "send for review" and instruction-with-template cards ride
   on capability 3's request and capability 2's proposals inbox.
3. Follow-up nudges for deadline items, against capability 3's decision 11 (no
   reminders), with the owner's view of 21 October 2026 that a deadline item
   stays visible until done and that follow-ups exist. **Settled 25 October
   2026** in the [build plan](build-plan.md), decision 5.
4. "Since you last looked" on issued documents is capability 1's.
5. The home page's blocks, "Waiting for you" among them, are laid out with
   capability 4's slots.
6. Report cards wait for the marks and remarks screens and grade scales,
   transfer certificates for the withdrawal screen, circulars for notices, fee
   receipts for fees, timetables for the timetable.
7. The zero-data-retention agreement with Anthropic, planned after the demo
   video, and the file-skills exports that send a document to Anthropic's
   sandbox.
8. The blob's name: capability 2's "Your agent" must change; the Workspace's
   own words are settled. **Settled:** the Rahat bar, called Rahat.
9. Whether capability 5's per-person state (pins, the Deleted list) shares
   capability 1's per-person row. **Settled:** one per-person row for markers
   and switches; the Deleted list is the files' own (the build plan, section
   4.2).
10. The second copy of files (#135) before go-live. **Settled:** part of the
    file store, before the first pilot.

## 7. Found on the way, filed as issues

Checked at `c47d8e8` during the planning sweep and filed on 21 October 2026
with the owner's go-ahead.

1. Pages saved as PDF from Rahat's three print buttons carry drawn-shape
   (Type 3) fonts, because the two font files are variable; the poster page
   itself tells the office to save it as a PDF for a print shop (#334).
2. The parked pipeline's `documents` and `document_links` tables hold the
   names capability 5 needs, and the ledger and `consents` point at
   `documents`; recorded on #210, where the pipeline's restore steps live.
3. The CSV and Excel export helpers have no caller since step 5a, and their
   Excel library has had no stable release since October 2023 and writes no
   charts (#335).
4. The AI execution rules' table still named a managed agent as the default
   for report cards, staff requests and open-ended work, against the owner's
   decision of 16 October 2026 (#336); fixed in the pull request that records
   this plan, because it edits that document.
