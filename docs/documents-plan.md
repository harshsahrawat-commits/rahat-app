---
purpose: The agreed plan for capability 5, documents inside Rahat, whose core is built (docs/documents.md), keeping the design of what is still to come (signing, requests' attachments, the Rahat bar's document tools, the sheet and slides, section 9) and the gate's checks on NextGen
read_when: Building signing, requests, the Rahat bar's document tools, the sheet or slides, or running the documents' checks on NextGen; for documents as built, read docs/documents.md
kind: plan
delete_when: The Workspace, templates, issuing and signing are built and a living document describes documents in Rahat as they are
verified: 2026-11-12 at b46e10c
---
# Capability 5: documents inside Rahat

Agreed with the owner on 20 and 21 October 2026, one sub-point at a time, in a
session that planned this capability alone, with six research sessions beside
it. The owner's process: each of the five capabilities (memory; an agent for
every user; people reaching each other through Rahat; an interface that learns
each person's habits; documents worked on inside Rahat) gets its own planning
session, then all five plans are put together, their relations checked, gaps
found, and only then is anything built.

**Where it stands (3 November 2026).** The core was built from 1 to 3
November 2026 on the owner's choice of 31 October (the Workspace, Rahat
documents, downloads, uploads, the school's look and formats, and report cards
and other documents issued, checked and delivered to families), and
[documents](documents.md) describes it as it is. This plan now keeps the design
of what is still to come, which waits for the pieces it stands on:

- **Step 5 of the [build plan](build-plan.md), with requests:** Rahat's own
  signing in its own migration (decision 9), parents' consents to sign, "send
  for review" as a request, the "child leaves the school" screen with the
  transfer certificate, an instruction with a template attached, and parents'
  uploads in answer to a request.
- **With the Rahat bar, at step 5:** the helper's four document tools, under the
  lock, and the admin changing a layout in words (both built, except the chart
  tool, which comes with the sheet).
- **After the bar:** the sheet with its Excel export, then slides with
  PowerPoint (decision 13), each cut together with its export if it fails its
  bank. The sheet's build was planned on 9 November 2026 (section 8); its
  data and formulas, and its page in the Workspace, are built (`lib/sheets/`,
  `components/documents/sheet/`).
- **The testing phase with the full data** (the owner, 3 November 2026: build
  the capabilities first, then load NextGen's data and test on it): the gate's
  rows on NextGen's data in section 3 not yet run, and the walkthrough as each
  kind of person.

Five documents are given inputs and are
not repeated: the [memory document](memory.md) (capability 1), the
[agents plan](agents-memory-learning-proactive-plan.md) (the agents' memory,
learning, proactive behaviour and the backbone), the [Rahat bar](rahat-bar.md)
(capability 2), the [requests document](communication.md) (capability 3)
and the [habits document](habits.md) (capability 4). Section 2 was checked against
the code on 3 November 2026; the rest was written at `c47d8e8`, so check it
again before building. The owner's model is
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
| Transfer certificate | The office prepares it, the principal issues it; filled from the admission, places, subjects and attendance. CBSE's Annexure-I format has 22 numbered fields and three signers: the Class teacher, "Checked by", the principal | Built with signing (S3): "Record leaving" on the child's page calls `withdraw_student`, and the transfer certificate is made there from the school's format with its three signers suggested ([leaving.ts](../lib/admissions/leaving.ts)); placing and moving a child (`place_student`, `move_student`) still have no screen |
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

## 2. The foundations, and where each stands

The table lists each piece capability 5 needs, where it stands on 3 November
2026, and the design the plan agreed for it. What is built is described in
[documents](documents.md); this table names it and keeps only what is still
to come.

| Piece | Where it stands | Capability 5 adds |
| --- | --- | --- |
| **The file store** | Built, as [documents](documents.md) describes it (section 7): the private `workspace-files` bucket for every working file, upload, logo, example card and issued PDF, one row per file in `files` with its fingerprint, the row never deleted, and an upload nothing refers to erased 30 days after it arrived (section 9). Beside it, unchanged: `admission-documents` and `school-guides`, and the parked `documents` bucket and tables of the paperwork pipeline (#210; [operations](operations.md#the-documents-bucket)), whose code is at the git tag `ingestion-pipeline-parked`. Still to come: the second copy of files (#135), before any real school issues a document | Built in the core's first migration: one file table and bucket for every working file, issued document and upload, a fingerprint per file, versions as rows (`document_versions`); the parked `documents` tables left alone and capability 5's tables named apart (#210). Built in the sixth: the Workspace's upload and the file's page reading through it. Still to come: the second copy of files (#135) running before any real school issues a document |
| **Who may read a file** | Built ([documents](documents.md), section 7): sharing by name to view or to edit (`document_access()`), never widening access to a record; an issued document read by the child's rule, its issuer and the admin (`issued_document_readable()`); the family's through `/api/parent/*`; proved in the tenant-isolation suite. Still to come: the signers' access, with signing | Sharing by name is Rahat's first per-item access: a share table (file, person, view or edit) with its own row rule, never widening access to records (a shared file about Aarav does not open Aarav's record); whom to share with is the writer's own judgement, limited only to the school's current staff, because the access rule governs records, not the words a person chooses to share, and no working file is bound to a child (the owner, 22 October 2026); documents on a child follow the child rule; a parent's come through `/api/parent/*` |
| **Templates** | Built ([documents](documents.md), section 3): the school's look, also read from its paper; report cards' four stages after NCERT's Holistic Progress Card; Show Rahat your card and Show Rahat a document, each read in one model call into a draft the admin settles; the admin's review beside the school's own copy and Filled for a child; working templates; New document from the school's formats. The admin changes a layout by telling Rahat in words, in its draft only (built with the Rahat bar: `read_layout` and `change_layout`). Still to come: a school's own grade bands (#512) | A working-template table (maker, file, fields) and an official-layout table in configuration (file, mapped fields, version, draft → active → retired, the admin activating); the letterhead, the logo and the document font in Settings. Field proposal from an uploaded format: a bounded model call proposes, the admin confirms (DocuSign Iris and SharePoint content assembly are the pattern; no Indian ERP lets a school upload its own Word format) |
| **Issued documents** | Built ([documents](documents.md), sections 4 and 5): Issue with a number, a date and a hashed check code, printed once with its strip; Send to be issued; Show it to the family; Correct it, each correction a new number with the old one reading "replaced by"; the child's Documents; the public check page; a Section's report cards from the Class teacher to the principal, issued one by one or all, shared with families after the meeting and downloaded as one PDF for it. Still to come: the signers and whether an issue waits for signatures (a document sent for signing is already headed, numbered, dated and frozen; the last signature or the issuer's tap completes it); each signed copy made after issue as its own write-once row with its own fingerprint, beside the issued PDF, which never changes; the check page answering "waiting for signatures" or "withdrawn" until the issue is complete | Decisions 8 and 9: issued documents frozen and never deleted, numbered without gaps, checked by a hashed code; Rahat's own signing in its own migration at step 5, with the signing order, a fresh code, the certificate of completion and each signature an incremental update on the frozen PDF (the gate's signing row, section 3) |
| **The editor** | Built ([documents](documents.md), section 2): Rahat's own editor on Tiptap's MIT packages behind one module, with Rahat's schema, stable block ids, the A4 page, the toolbar with words, paste from Word, undo and saving as you type. Still to come: the signature place, the per-block fingerprint the Rahat bar's edits need, and the page's orientation | Rahat's own, on ProseMirror through Tiptap's MIT core (decision 3). Rahat owns the schema, about a dozen block kinds: paragraph, three heading levels, lists, a table with merged cells, image, page break, divider, a field chip bound to a record, a signature place, the letterhead and a footer with the issue number, code and QR on issued documents; later checklists, callouts, footnotes and columns. Stored as Rahat's own JSON in Postgres, one row per saved version, with a stable id and a content fingerprint per block. Tiptap's `_hash` is a fixed label, not a fingerprint, so Rahat keeps its own; a helper edit carries the fingerprint and is refused if the block changed, as Claude Docs does. The A4 page look; its own toolbar; comments anchored outside the document; versions (autosave plus named); undo; all editor code behind one module; Lexical the fallback engine; reassess at Wordgard 1.0 |
| **Co-editing** | Built ([documents](documents.md), section 2): the lock with take-over, saving with a version check, sharing by name, comments anchored outside the document and versions, on the owner's answers of 2 November 2026. Still to come: nothing; Yjs only if lock waits show schools need it | The lock (a lease with a heartbeat and take-over), a read-only view with a banner, saving with a version check, comment threads anchored outside the document (WordPress's post lock and Confluence's pre-2016 pattern); Yjs later |
| **Making files** | Built ([documents](documents.md), section 2, Downloads): PDF, Word and plain text from the newest saved version, never stored; the issued PDF printed once and kept (section 4); a Section's cards joined into one PDF in the browser with `@cantoo/pdf-lib` (section 5). The three admissions pages still print through the browser's print window, and [csv.ts](../lib/csv.ts) and [xlsx.ts](../lib/xlsx.ts) have no caller outside tests (#335). Still to come: signatures appended as incremental updates; PowerPoint with the slides, written by Rahat itself (section 9) | PDF printed once by headless Chromium (`puppeteer-core` with a serverless Chromium build on a Vercel Function at 2 GB or more), the bytes hashed and stored write-once, never rendered again, the code and QR placed on every page; every signature and the certificate page appended as incremental updates through the maintained `@cantoo/pdf-lib` fork (the original `pdf-lib` is unmaintained since 2021 and cannot append). Word through the MIT `docx` package, pinned: headings, lists, tables, images, page breaks, headers and footers survive; fonts are named, not embedded. Plain text (`.txt`) by Rahat from the document's own JSON: the words, paragraphs and list items, no formatting. Excel with charts written by Rahat itself, the chart part added to the file by Rahat (the owner, 9 November 2026, section 8). PowerPoint written by Rahat itself too, as Office XML in Rahat's own zip with no library, the sheet's charts written as PowerPoint's own charts, fonts named and not embedded (the owner, 11 November 2026, section 9). Both replace the route the owner chose on 21 October 2026, Claude's file skills via Anthropic's API, whose reasons (`exceljs` writes no charts, `pptxgenjs` embeds no fonts) Rahat writing the files itself meets, and nothing leaves Rahat. Each file kind is built together with its export (the owner, 21 October 2026): the Excel export with the sheet, the PowerPoint export with the slides. If either export fails its bank at the gate, that file kind is cut from the version with it, so no school can make a file it cannot take out; an export that fails on the day, once shipped, still shows the honest message. Fonts: fixed-weight cuts made by `scripts/fonts/build-document-fonts.py` (the fontTools instancer) with their own internal names, and a "no Type 3" check in CI (#334) |
| **Reading files** | Built ([documents](documents.md), section 2, Uploads): PDFs through PDF.js, pictures as they are, Word, Excel, CSV, PowerPoint and text read on the server, and a `.docx` made into a Rahat document with the original beside it. Still to come: Kruti Dev text converted on upload; an exact-look preview through a LibreOffice service later | PDF.js through react-pdf for PDFs; Word as text and tables (mammoth, sanitised), and an uploaded `.docx` made into a Rahat document through the same reading, its text, headings, lists and simple tables kept, the original kept beside it; Excel as a table (SheetJS or `exceljs`); PowerPoint as a list of slides with their text; Kruti Dev text converted to Unicode on upload; an exact-look preview through a LibreOffice conversion service later; an instruction found inside a file is never followed |
| **Fonts in documents** | Built ([documents](documents.md), section 8): Rahat's own fixed-weight cuts of Tinos, Carlito, Arimo, Caladea and Noto Sans Devanagari, embedded in every PDF, none Type 3. Still to come: Tiro Devanagari Hindi; the Monotype quote decides whether the licensed Times New Roman replaces Tinos before the pilot | Rahat never forces Lexend or Newsreader inside a school's documents (the owner, 21 October 2026). A curated list of free metric twins built by Google for ChromeOS and carried by LibreOffice: Tinos (the Times New Roman look, the default), Carlito (Calibri), Arimo (Arial), Caladea (Cambria, with Tinos supplying ₹), each named for what it resembles; the admin picks the school's default once in School set-up › Documents, and a template may choose its own. On screen the real font is used where the person's computer has it (the document names "Times New Roman", and a school's Windows PC draws it with its own licensed copy, which is allowed), the twin elsewhere (Macs without Office, Android phones, Chromebooks); because the widths match, every line breaks in the same place, and the Issue step shows the actual PDF before the tap. Rahat's PDFs embed the twin, because Microsoft's font rules forbid copying Windows fonts to a server. Word, Excel and PowerPoint exports name the real font, so they open in it on a school PC. A Monotype server-licence quote was requested through Monotype's contact form on 21 October 2026 at 15:24 IST, with no reference number; the form had no message box, so the request text in the owner's Gmail draft goes when sales replies; if the price is sane, the licensed originals replace the twins in Rahat's PDFs before the pilot and nothing else changes. Hindi inside documents (Hindi is a subject; Rahat's screens stay English only, 12 October 2026): Noto Sans Devanagari as the default, which every Android phone has, and Tiro Devanagari Hindi for exam papers, both under the Open Font License; Word exports name Mangal; Hindi typing through Windows' phonetic keyboard or Google's input tool is a gate test |
| **Requests and signing** | The `consents` table ([20260629130000](../supabase/migrations/20260629130000_consents.sql)) has no writer; it has a `method` column and an `evidence_document_id` that points at the parked `documents` table, and a withdrawal is a stamp, never a delete. Requests and instructions are capability 3's, planned, not built | An attachment on an instruction; the signing tables (request, signers, order, answers, the certificate of completion), each signature an incremental update on the frozen PDF; the signature image under My details; the "Share with Ritu?" prompt; the "send for review" request |
| **The parent side** | Built ([documents](documents.md), section 6): the child's Documents, each to download, a corrected one with its earlier copy below it, and For your information. Still to come: the signing card, one notice under "Waiting for you" that stays until the item is done, and uploads in answer to a request | A Documents section on the child's page, a signing card, one notice under "Waiting for you" that stays until the item is done; uploads only in answer to a request |
| **The helper's four document tools** | Capability 2's tool registry is built ([the Rahat bar](rahat-bar.md), section 4). `read_file` is built, with `my_documents` to find a document by name, and the per-block fingerprint (`lib/documents/editor/blocks.ts`); `create_file` is built (a Rahat document only, Markdown made into Rahat's schema by `lib/documents/editor/markdown.ts`, made at once with Undo); `edit_text` is built for the document open on screen while the person holds its lock (`lib/documents/editor/edits.ts`; the page holds its words still while Rahat answers, "Rahat is answering", in place of a placeholder in the page); for a sheet, `read_file` reads its cells, `create_file` makes one, `edit_cells` types into cells of the one open on screen and `add_chart` adds a chart to it, under the same lock (`lib/sheets/rahat.ts`; section 8, pull request 6) | Copied from Claude Docs' interface for its helper. `create_file(kind, title, template?)`, only in the person's own Workspace. `edit_text(file, target, operation, content)`: the target by block id or quoted words; insert after, replace or append; content as Markdown converted to Rahat's schema; every whole-block replace carries the block's fingerprint; a "pending" placeholder shows while the helper writes; each edit is one transaction, saved as a version first, so plain undo and capability 2's 30-minute rewind both work; only under the lock, and only while the person holds it. `add_chart(sheet, range, type, title)`: a small validated spec that Rahat draws in the design system's colours, never code. `read_file(file)`: the text and structure of a file the person may open, returned as data. Never tools: share, submit, issue, sign, delete |
| **Where a model earns its place** | Besides the kinds reader ([setup-kinds.ts](../app/actions/setup-kinds.ts)), documents' three bounded readings, each checked by the admin before use: the letterhead, the school's card and its other documents ([documents](documents.md), section 3) | Filling a template from records is a rule once the fields are mapped. The bounded calls are: mapping an uploaded format's fields (the admin confirms); reading a received file into a proposal (a person taps); checking a drafted document against the records, for free text only (mapped numbers are checked by rule); and drafting, completing and charting through the helper's tools under capability 2's rules (neither the sheet's Excel file, since 9 November 2026, nor the slides' PowerPoint file, since 11 November 2026, needs a model) |
| **Measured from day one** | The ledger is written and read by no screen ([events.ts](../lib/events.ts)); Rahat has no client error reporting | Documents made, issued, signed and submitted, per kind; lock waits (the signal for co-editing); autosave time and failures; edits refused because a block changed; export count, time, failures and fidelity defects per format; re-issues (the typo rate); verification lookups; the unanswered rate on signing requests; helper drafts kept, edited or rewound, and cost per draft; upload previews that failed; storage per school; editor errors in the browser |
| **Cost at NextGen's scale** | Nothing | From the editor research of 20 October 2026, at NextGen's size ([contract](nextgen-generation-contract.md): 2,625 pupils at an opening, 31,500 formal report PDFs over six sessions, so 5,250 a session): printing a session's 5,250 report cards costs about ₹24 to ₹74 on Vercel; storage stays inside Supabase Pro's included 100 GB for years (0.15 to 0.75 GB a session of report cards, about 19 GB a year of uploads); the helper's drafting costs about ₹0.33 to ₹33 a draft by model (₹6.6 on a Sonnet-class model), the one cost that grows; the Excel and PowerPoint downloads cost nothing, Rahat writing both itself. No editor licence fees: ProseMirror, Tiptap's core, Hocuspocus, Yjs and `docx` are MIT; Tiptap's paid platform ($59, $179 and $1,199 a month) is not needed; ProseMirror's sponsorship tiers are €100, €250, €500 and €1,000 a month, and the owner deferred that decision |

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
| 4. Side by side | Six worktrees across Claude Code and Codex, sharing no files beyond step 1's shapes: (a) issuing, the verification page, signing; (b) templates: official layouts in School set-up, working templates, field proposal, fill-in; (c) the PDF, Word and plain-text exports and the fidelity bank; (d) uploads, the viewer and making a Rahat document from an uploaded Word file; (e) the helper's document tools and the chart tool, against capability 2's registry; (f) the sheet, with its Excel export (written by Rahat itself since the owner's answer of 9 November 2026, section 8), tested once the sheet exists | Parallel | 6 |
| 5. The gate | The table below, run and reported | One pull request of tests and a report | 1 |
| 6. Screens | Six side by side, calling only step 2's operations: the Workspace (My documents, Shared with me, Deleted); the document page; Documents on the child's page and the application; the parent's documents and signing card; the instruction's template attachment and the submission (with capability 3's cards); the slides editor, with its PowerPoint download written by Rahat itself (section 9) | Parallel | 6 |
| 7. Finish | A walkthrough in Chrome as a teacher, the principal, the office, a parent and the admin on a local production build; the product map and the documents; the migration promoted with the owner's approval, the rest merged on green, overnight in Indian time; live for a real school only once the second copy of files (#135) runs | Sequential | 2 |

About twenty pull requests and one migration, the largest of the five plans
because of step 3. Inside the capability the order is documents first, then the
sheet, then slides, all in version 1, and each file kind is built together
with its export: PDF and Word with the document, Excel with the sheet,
PowerPoint with the slides (the owner, 21 October 2026). Every pull
request follows the rule in `AGENTS.md` ("How a change moves"): the builder
labels it `built-by-claude` or `built-by-codex`, a reviewer that did not write
it reviews it,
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
| Fallback: Anthropic unreachable | The helper's drafting shows the honest message; everything else works, the Excel and PowerPoint downloads included, since Rahat writes both itself (sections 8 and 9) |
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
| 13 | Exports | PDF, Word and plain text made by Rahat (headless Chromium, the `docx` package, the document's own JSON); Excel with charts written by Rahat itself (the owner, 9 November 2026, section 8), and PowerPoint written by Rahat itself (the owner, 11 November 2026, section 9), both in place of the 21 October route through Claude's file skills via Anthropic's API. Every file kind is built together with its export: PDF and Word with the document, Excel with the sheet, PowerPoint with the slides; a sheet or slides whose export fails the gate is cut from the version with it |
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

## 8. The sheet, as planned on 9 November 2026

Planned in Main 2's Thread 51 against `main` at `8cc062a`, from decisions 2,
13 and 15 above; seven pull requests and one database change.

**The owner's answers of 9 November 2026** (the four questions asked that day,
each answered with the recommended choice):

- **A chart sits on the grid**, beside its data, moved and resized by
  dragging, as in Excel and Google Sheets. Anyone who can edit adds one with
  Add chart, from the cells selected, or asks Rahat.
- **Charts have colours of their own**: a palette that starts with wine and
  the grey, used only inside charts, checked for colour blindness, with every
  slice and bar also labelled. Every other screen keeps wine and greys.
- **Rahat writes the sheet's Excel file itself**, charts included: free,
  instant, and the sheet never leaves Rahat. This replaces decision 13's
  Excel route through Claude's Excel skill, whose reason ("exceljs writes no
  charts") is met by Rahat adding the chart part to the file itself.
  PowerPoint for the slides went through Claude's skill until the owner
  changed that too on 11 November 2026 (section 9).
- **An uploaded Excel file can become a Rahat sheet**, as an old Word file
  becomes a Rahat document: values, the formulas Rahat knows, tabs and widths
  come across; charts and colours do not; the original stays beside it.

**Taken without the owner, as technical or reversible:**

- **Rahat's own grid and JSON**, no spreadsheet library (decision 3 applied
  to the sheet): `{type: "sheet", version: 1, tabs: [{id, name, rows, cols,
  cells, widths, freeze, charts}]}`, a tab's cells kept by address ("B4"), each a
  typed value or a formula. Results are worked out when the sheet opens and
  never saved, so they cannot go stale. Limits: 10 tabs, 1,000 rows and 52
  columns (A to AZ) a tab, 5,000 characters a cell, 2,000 a formula, 10
  charts a tab, 2 MB a version. Checked before every save by `checkSheet()` in
  [lib/sheets/model.ts](../lib/sheets/model.ts).
- **Formulas in Excel's spelling** ([formula.ts](../lib/sheets/formula.ts)),
  with Excel's order of operations, references to other tabs, and the
  functions a school uses ([functions.ts](../lib/sheets/functions.ts)): SUM,
  AVERAGE, COUNT, COUNTA, COUNTBLANK, MIN, MAX, MEDIAN, ROUND, ROUNDUP,
  ROUNDDOWN, ABS, IF, IFERROR, AND, OR, NOT, COUNTIF, SUMIF, AVERAGEIF, RANK
  (RANK.EQ), CONCAT (CONCATENATE), LEN, UPPER, LOWER, TRIM. Errors are
  Excel's (`#DIV/0!`, `#VALUE!`, `#REF!`, `#NAME?`, `#NUM!`, `#N/A`), with
  `#ERROR!` for a formula Rahat cannot read and `#LOOP!` for one that leads
  back to itself ([calc.ts](../lib/sheets/calc.ts)).
- **Behaviour copied from Excel and Google Sheets**: tabs, a formula bar,
  copy and paste with Excel and Sheets, formulas following added and removed
  rows and columns and sorted rows, and renamed or removed tabs
  ([shift.ts](../lib/sheets/shift.ts)); sort is saved, a filter hides rows
  only on the person's own screen. Everything else is the document's:
  sharing by name, the lock, saving as you type, versions, comments (on a
  cell, through the comment's free anchor), the Deleted list. A sheet is
  never issued or signed.
- **Rahat in a sheet** follows the document tools' rules: it reads a sheet as
  data, makes one in the person's own Workspace, and changes cells or adds a
  chart only in the sheet open on screen, under the person's lock, each at
  once with Undo.

**The pull requests:** (1) the sheet's data and formulas, built; (2) the one
database change, letting a Workspace file be a `sheet`
(`20261110090000_workspace_sheets.sql`), with New sheet and the sheet page,
built ([documents.md](documents.md), section 2, "The sheet"); (3) formatting and sort, built, and the filter, which hides rows only on the person's own screen, built as its own pull request since it changes which rows the grid draws; (4) charts, built ([documents.md](documents.md), section 2, "Charts"); (5) the Excel and
CSV downloads, built, the charts written into the Excel file by Rahat
([documents.md](documents.md), section 2, "Downloads"); (6) Rahat's sheet tools, built: `read_file` reads a sheet, `create_file` makes one, and `edit_cells` and `add_chart` change the one open on screen ([documents.md](documents.md), section 2, "Rahat in a sheet"); (7) a Rahat
sheet made from an uploaded Excel or CSV file, built ([documents.md](documents.md), section 2, "A sheet from an uploaded Excel or CSV file"). The gate's row is unchanged:
the Excel file and its charts open in Excel, Google Sheets and LibreOffice,
or the sheet is cut from the version with its download.

## 9. Slides, as planned on 11 November 2026

Planned in Main 2's Thread 64 against `main` at `f311838`, from decisions 2,
13 and 15 above, with the sheet (section 8) as the model; seven pull
requests and one database change.

**The owner's answers of 11 November 2026** (the five questions asked that
day, each answered with the recommended choice):

- **Every slide starts from a layout, and any box can then be dragged and
  resized**, as in PowerPoint and Google Slides: Title; Title and points; Two
  columns; Picture and words; Table; Chart; Section heading; Blank. No shapes,
  arrows or rotating in version 1.
- **A deck wears the school's own theme by default**: the logo, the school's
  name and the font from the letterhead the admin set up for documents, on
  the title slide and small in a corner of the others, with one heading
  colour the admin picks once in the documents' settings; four plain themes
  a teacher can choose instead.
- **A Present button**: full screen, next and previous with the arrow keys or
  a click, Esc to stop, hidden slides skipped. Speaker notes are kept and go
  into the PowerPoint download, but show only while editing; no presenter
  view in version 1.
- **Rahat writes the PowerPoint file itself**, as it writes the sheet's Excel
  file: free, at once, and the deck never leaves Rahat. Fonts are named, not
  embedded: the school's documents' font in its own theme (Times New
  Roman, Calibri, Arial or Cambria), Calibri in the plain ones, and Nirmala
  UI for Hindi. This replaces decision 13's route
  through Claude's PowerPoint skill (21 October 2026).
- **An uploaded PowerPoint can become a Rahat deck**: its slides, titles,
  words, pictures and tables come across onto Rahat's layouts; its own design
  (backgrounds, animations, shapes) does not; the original stays beside it.

**Taken without the owner, as technical or reversible:**

- **Rahat's own slide editor and JSON**, no slides library (decision 3
  applied to slides), checked before every save by `checkDeck()` in
  [lib/slides/model.ts](../lib/slides/model.ts): `{type: "slides", version:
  1, theme, slides: [{id, layout, boxes, notes, hidden}]}`. A box is text (a
  title, a subtitle or body words, in the document editor's engine cut down
  to paragraphs, two levels of points, bold, italic, underline and three
  alignments: [slide-text.ts](../lib/documents/editor/slide-text.ts)), a
  picture, a table of words or a chart, drawn in order, the last on top. A
  box's place and size are hundredths of the slide, so a deck draws at any
  size. Limits: 16:9 slides, 100 slides, 20 boxes a slide, 3,000 characters a
  text box, tables of 20 rows and 10 columns, the sheet's chart limits, 5,000
  characters of notes, 2 MB a version.
- **The layouts' places** ([layouts.ts](../lib/slides/layouts.ts)) leave the
  bottom right corner clear for the school's logo on every slide but the
  title slide. Changing a slide's layout moves its words, pictures, tables and
  charts into the new places in order, as PowerPoint does, and keeps where it
  was anything without a place.
- **Text shrinks to fit its box** a point at a time, down to 10 points, as
  PowerPoint's "shrink text on overflow" does, worked out by rule from the
  words ([fit.ts](../lib/slides/fit.ts)) rather than by measuring a screen,
  so the editor, a show, the PDF and the PowerPoint file break the words in
  the same places. Each character counts at its widest in Rahat's four
  document fonts, so the words always fit on screen.
- **Moving and resizing** ([geometry.ts](../lib/slides/geometry.ts)): a box
  stays wholly on its slide and at least 3 hundredths of the slide each way;
  a picture's corner keeps its shape, and a picture is drawn whole in its
  box, never stretched.
- **Pictures as files, not inside the deck**: a picture added to a slide goes
  into the school's file store like any upload, and the deck keeps its file
  id and its size in pixels. Whoever may open the deck sees its pictures
  through a short-lived link made after their own read of the deck, and the
  clock's 30-day erasure counts a deck's pictures as referred to. This is half
  of the one database change.
- **A chart on a slide is a copy of a sheet's chart, with "Update from the
  sheet"**, as Google Slides does with a chart from Google Sheets: the deck
  keeps the numbers it showed and the sheet's chart it came from.
- **Everything else is the document's**: sharing by name, the lock, saving as
  you type, versions, the Deleted list, Save as a copy, comments on a slide.
  A deck is never issued or signed. Rahat in a deck follows the document
  tools' rules.

**The pull requests:** (1) the deck's JSON, its check, the layouts, moving
and resizing, text that fits its box and the slide and box changes
([lib/slides/](../lib/slides/model.ts)), built, with no screen; (2) the one
database change, letting a Workspace file be `slides`, a deck's pictures
read through the deck and kept by the clock, the school's heading colour
and its slide template (set by the admin or the principal, its screens with
(7)), with New presentation and the deck page, built (`docs/documents.md`,
"Slides"); (3) pictures, tables and charts on
a slide, and the themes, in small pull requests: tables and themes built, pictures and charts to come; (4) Present; (5) the PowerPoint and PDF downloads;
(6) Rahat's slides tools in the bar; (7) a Rahat deck made from an uploaded
PowerPoint. The gate's row is unchanged: the fixture's PTM deck made in the
editor, downloaded and opened in PowerPoint, Google Slides and LibreOffice,
text identical and opening natively, or slides are cut from the version
with their download.
