---
purpose: The lasting database decisions that code and finished migrations cite as ADR 0006, 0008, 0011 and 0012
read_when: Following an ADR number from code or a migration, or changing tenancy, the events ledger, identity reads or document checking
kind: living
verified: 2026-12-26 at fd3d3d7
---

# Database decisions

## About the numbers

Finished migrations and code comments cite four decisions as "ADR 0006", "ADR
0008", "ADR 0011" and "ADR 0012". Each means the section with that number
below. They began as design notes (ADRs, "architecture decision records") in
Rahat's first repository, `harshsahrawat-commits/rahat`, under `docs/adr/` at
commit `95c203e`. The six notes this repository cited were copied here word for
word on 23 September 2026, with the owner's permission (#100). On 1 October 2026
the four still in force were checked against the code and merged into this
file. The other numbers are not carried. 0001 to 0005 and 0010 are cited
nowhere here. 0007 and 0009 were cited only by code comments: those that cited
0007 now state their reason directly, and those that cited 0009 now cite ADR
0012, because the "no auto-placement" rule they meant is ADR 0012's own. The
word-for-word copies, with the debates and rejected options, are kept at the
[last commit that has them](https://github.com/harshsahrawat-commits/rahat-app/blob/e8a220dd7f063320bd9daa5fbeb46c4c7e89a3d4/docs/old-repository-design-notes/README.md).

A finished migration is never edited (`CLAUDE.md`), so its ADR comments stay,
and this file keeps their numbers. Other numbers in migrations and code comments
belong to the old repository: its PRs and issues (code writes "old repository
PR #N"), its milestones M0 to M6, Phase 1 to Phase 4 of its "parent program"
(P1.2, P1.5 and so on are items of Phase 1, also written "plan 1.5"), the form
reader's build stages "Phase A" and "Phase B" (Phase B made an untraceable
parent's name or mobile number the one doubt that does not block, ADR 0012),
its review "finding" numbers (a migration's "finding #8" is not this
repository's #8), its "red-team" and "locked decision" numbers, and other
labels from its plans and reviews ("F28", "B6", "ADDENDUM 2", "Fork (d)"). None
of them match this repository's issues. Every #N in this file is this
repository's issue.

## ADR 0006: The school record is exact first, intelligent second

Decided on 27 June 2026. Think of a hospital's records system: one exact,
permanent file per patient, with a search layer on top. Rahat's school record
is built the same way. Exact rows in Postgres (Supabase) are the authority.
History goes into an append-only ledger, which can be added to but never
changed. Uploaded documents are write-once evidence. Any AI search layer comes
later, is built from the record, and is never the source of truth. The reason:
a school's records must be exact, auditable, never silently overwritten and
exportable before they are clever. A graph or vector database as the main
store, and a full event-stream stack, were rejected.

**What holds today**

- **The ledger is append-only for the app.** The triggers `events_no_update`
  and `events_no_delete` refuse every change and deletion, for every role
  (`20260628130000`). Signed-in people can add rows but not read them back
  (`20260801220000`), with one exception: a `department.member_removed` line,
  which only the database writes (`department_member_removed_line_guard`,
  `20261122040000`). The product reads the ledger only inside the database,
  in three rules: taking back a fresh mark (`20261104210000`) and taking the
  register on a substitution (`20261111020000`) look for an
  `attendance.superseded` line, and someone taken out of the Office stays out
  of its automatic joining while their removal's line stands
  (`20261122040000`). There is no
  hash chain over it; `20260628130000` cites this decision for leaving one out.
  The database owner's TRUNCATE is not blocked: the approved wipe of test-era
  data (`scripts/wipe-school-data.mjs`, #8) emptied production's ledger with it
  on 30 September 2026.
- **Only marks and attendance keep every old value.** The triggers
  `marks_history` and `attendance_history` copy the old row into the ledger on
  every change or deletion. Other changes write an app event on a best-effort
  basis (`lib/events.ts`), often without the old value. Since step 5a the
  triggers `students_history`, `student_admissions_history` and
  `enrollments_history` keep the old values of a child's details, admissions
  and places the same way (#98).
- **One permanent row per child.** `students` holds no Section; since step 5a
  a child has dated admissions (`student_admissions`), dated places in
  Sections (`enrollments`) and subject memberships (`subject_enrollments`),
  and a Section's roster is read from the `class_roster` view
  (`20261001120000`; `docs/school-architecture.md`). Two children of one
  school never share an admission number: it stays on the child, unique
  through `students_admission_no_uq`, compared as the form reader compares it
  (#86). An uploaded form looks for a child already on the register by that
  number (`lib/ingestion/resolve-document.ts`), and at commit both that index
  and the unique `identity_claims (school_id, claim_type, value)` refuse a
  number another child holds (ADR 0012); since `20261222170000` that rule
  counts only the claims still standing (no `valid_to`), so a corrected number
  stays in the record without holding the number. A child who comes back is admitted
  again (`admit_student`), never added twice. Before the office admits a
  child by hand, `possible_same_child` looks for the same admission number,
  or the same name and date of birth, without revealing any date of birth
  (#76; `docs/admissions.md`, step 1). Staff have no such record.
- **Where a fact came from.** The columns `source`, `entered_via`,
  `confidence`, `verified_by` and `verified_at` exist on `students`,
  `guardians`, `identity_claims` and `student_claims`. Only the last two name a
  source document, and `student_claims.source_region` marks the place on the
  scan. Nothing sets `students.verified_at`. Marks, attendance, places and
  tests carry no such columns.
- **Evidence.** A stored file is write-once for signed-in people: the
  `documents` bucket allows only reading and adding
  (`supabase/storage/documents_bucket.sql`). One exception is the
  Workspace's uploads, in the `workspace-files` bucket (the owner, 1 November
  2026; confirmed by Harsh on 5 Dec 2026, audit F-139): an upload nothing
  refers to has its bytes erased 30 days after it arrived, so a file in use
  that is deleted keeps its bytes until about 30 days after the deletion, once
  it has left the Deleted list; its record and fingerprint stay
  ([documents](documents.md), section 9). One that was never recorded, because
  the page was closed or the database could not be reached just then, goes 30
  days after it arrived too, with no record to keep (`20261227130000`; #1950).
  The other is the school's year
  planner, in the `school-guides` bucket (the owner, 5 December 2026, answer
  C2 (a); audit F-096): a data upload Rahat reads in, whose pages' bytes are
  erased once a day of the calendar is saved from it, or 30 days after it
  arrived if none ever is; each page's `calendar_files` row and fingerprint
  stay (`20261222070000`; [operations](operations.md), "The school guides
  bucket"). A `documents` row is not: its
  status and reading change by design. Since step 5a nobody signed in can
  delete a `documents` row or change or delete a `document_links` row (#146),
  and the rows, the links and the bucket admitted only the five original
  kinds of account, not the school's own kinds (#187). Since the paperwork was
  parked (#210) the tables are granted to no one signed in and the bucket has
  no rules; the access rule's tidy-up (`20261003230000`) dropped the tables'
  rules with `has_original_kind()`. The database cannot tell the
  form reader from a direct request by the same person, since the reader runs
  under that person's sign-in.

**Not built:** tapping a value to see the scan and who approved it; government
exports (UDISE, CBSE), where the only exports are one test's marks as CSV or
Excel (`app/actions/exports.ts`), an attendance rule's shortage list as CSV and
a Section's month attendance register as PDF or Excel
([attendance rules](attendance-rules.md)); and the derived search layer (the database has no
vector extension and the code makes no embeddings). How AI features use memory
and records today is in `docs/ai-execution-rules.md`.

**Recovery.** The hosted database is backed up once a day and the last seven
backups are kept. Point-in-time recovery is off (a paid add-on). Uploaded files
are in no backup (#42, parked on the first-school checklist, #135). A restore
into a new project was rehearsed on 30 September 2026 (#7): the database came
back complete, table by table, in about 6 to 10 minutes, and the uploaded files
did not. The steps, and what has to be redone by hand, are in
`docs/operations.md`, "Backups and recovery".

**Reopen this decision if** cross-school analysis becomes a near-term need, if
one Postgres database cannot keep up (move the derived views off it first, not
the record), or if a regulator requires tamper-proof history (add a hash chain
over the ledger).

## ADR 0008: The internal "division" (retired)

Decided on 27 June 2026, and **retired on 4 October 2026** (migration
`20261004120000_retire_the_hidden_split.sql`, #64). Every Section was primary or
secondary, and this "division" decided which children's records a teacher
could reach. It was a hidden split (many schools use "Division" to mean
Section), never shown on screen; since step 5a the Tasks screen asked for the
Class a new child joins instead of "Primary" or "Secondary" (ADR 0012 below,
#84). `docs/school-architecture.md`, part 14, tells the story.

- **How it worked.** `derive_division(grade)` (`20260627120001`) made Classes
  VI to XII secondary and everything else primary, including a blank and the
  pre-primary levels. Classes and Sections took it by trigger (step 3);
  places, attendance and marks took their Section's, and the child and the
  child's parent links and claims followed the child's current place
  (`student_division_follows`, step 5a), so the old row rules needed no joins.
- **What it controlled.** `in_division(school, division)` was true when the
  person, on one of the five original kinds of account, held that day a
  teaching assignment on an open group drawn from a Section of that division,
  or a Class-teacher or co-class-teacher responsibility for such a Section.
  That teacher could see and change the marks of every child in the division,
  and place, move and correct them and their parent links. The principal,
  office, counsellor and admin could for every child.
- **What decides instead.** The access rule (#64): every record follows a
  kind's ticks and reach, a person's abilities and their responsibilities
  ([staff-kinds.md](staff-kinds.md#6-enforcement)). Tests, marks, attendance
  and health since `20261003180000`; a child's details and family,
  admissions, places and subject choices since `20261003230000`, which also
  dropped `in_division()`. The app stopped reading the split in #241, and
  `20261004120000` dropped the columns, triggers and functions.

## ADR 0011: Read wide, write narrow

Decided on 4 July 2026. In a staff room anyone may look at the register, and
the Class teacher is the one who keeps it. So **every member of staff may read
every child's identity in their school, and what is controlled is who
maintains each fact.** This is also why the form reader can match an admission
number against the whole school under the capturer's own sign-in, with no
privileged connection (`lib/ingestion/resolve-document.ts`). The five parts
keep their original numbers, which migrations cite ("ADR 0011, decision 4").

1. **Reads are school-wide.** `students_select_school_staff` lets the
   principal, office, counsellor, teacher and admin (who passes every role list
   in `has_role`) read every child in the school. Since step 4a the school's
   own kinds read them too (`20260929120000`, §8), by the owner's rule that any
   member of staff sees every child's name (#64; the kinds are in
   `docs/staff-kinds.md`). Since the access rule's tidy-up (`20261003230000`)
   the policy is `students_select_staff`, and no one signed in reads a child's
   date of birth or parents' names from the table: they come through
   `child_record()`, by the access rule. Since step 5a every member of staff
   also reads which Section each child is in (`enrollments`; the catalogue's
   "every child's name and Section"). Since the tidy-up, admissions are read by
   the admin, whoever admits or places children and those the details rule
   reaches; subject memberships by the admin, the office, the group's teachers
   and those the details rule reaches. A parent reads only their own confirmed
   children, through a separate policy. Parents' contact details (`guardians`)
   and their links to children are read by the admin, whoever holds
   `pupils.admit`, and those the family rule reaches for one of the guardian's
   children. The paperwork tables (`student_claims`, `identity_claims`) are
   granted to no one signed in since they were parked (#210). The one way in
   since `20261222170000` is two functions for a child's APAAR ID and PEN:
   `child_ids()` reads the standing ones for the admin, whoever holds
   `pupils.admit` for that child (`i_admit_child()`, #1814) and the child's confirmed family, and `set_child_id()` lets
   the first two type one, correct it or take it off, closing the old claim
   (`valid_to`) and adding a new one when there is one, so nothing is
   rewritten (the families-own-details plan, P6).

   Making reads wide split the one `for all` policy on `students` into a read
   policy and separate write policies (`20260704120000`). Later migrations call
   the hazard this exposed "the FOR-ALL bug class ADR 0011 caught": a single
   `for all` policy written for reading also governs adding, changing and
   deleting. `guardians` (`20260727120000`) and `identity_claims`
   (`20260801220000`) were split the same way.
2. **Marks and attendance are read by the access rule** since #64
   (`20261003180000`). A test's marks are its group's teachers' until they
   publish it; then those within reach read them. Attendance is not private
   (the owner, 1 October 2026): whoever ticks seeing it reads every Section's,
   whoever ticks taking it records it for the last seven days, and the
   database records who marked each child. Parents see attendance, their
   child's details, and the marks a teacher shared with them
   (`parent_child_marks`).
3. **Health** is read by the admin and by whoever holds it within reach (the
   child's Class teacher and subject teachers, the counsellor, medical staff,
   the principal). Never deleted. Decided by Harsh on 5 Dec 2026 (audit
   F-003): a child's health (a blood group, an allergy, a past injury the
   parents want the school to know) is the family's personal information,
   recorded and changed only by the parents and by the medical-room staff (the
   nurse, the doctor or the teacher in the medical room); the admin sees it and
   never records it. Built (migration `20261221200000`): only the medical room records
   it (`schools_i_record_health()`); the admin and whoever else holds health
   within reach read it. Not built yet: no screen records it, and the parents
   cannot yet.
   Decided by Harsh on 14 Dec 2026: every member of staff of the school reads
   a child's blood group, conditions, allergies and the family's main contact
   in the "In an emergency" box on the child's page, so whoever reaches a
   hurt child can help; the health notes keep the readers above
   (`child_emergency_card()`, migration `20261214020000`). Since migration
   `20261222110000` the box also shows the child's regular medicines and the
   family's one or two emergency contacts (the families plan, readings 6 and
   7, 21 Dec 2026).
4. **Writes follow responsibility (the target).** Rights are to follow the
   current assignment: the Class teacher maintains her Section's children's
   details, subject teachers enter marks for the teaching groups they teach
   (several teachers can share one group), and the office and principal are
   permanent backstops. A substitute or a transfer is a change of assignment.
   Step 4b built the records for this (`responsibility_assignments` for Class
   teacher and, until the tidy-up retired it, co-class teacher,
   `teaching_assignments`, and `teaches_group()`, `20260930120000`), kept by
   the admin rather than the office as first planned. Since the access rebuild
   only a teacher of a test's group who enters marks adds or changes the test
   (#73, #64). Since its tidy-up (`20261003230000`), admitting a child,
   correcting their details, recording a leaving, the family's records and a
   child's first place need `pupils.admit` (the office by default); every
   other place and every move needs `pupils.place` for the Section (Section
   allotment); subject choices are the office's and the child's Class
   teacher's. The admin, who holds `pupils.admit` and `pupils.place` for the
   whole school (`admin_holds()`, #1025 and #1051), writes them too; the
   principal only if the admin gives those abilities to the Principal kind or
   to that person.
5. **Accepted risk.** A stolen staff sign-in reads every child's identity in
   its own school, never another school's. Since the access rule's tidy-up it
   reads parents' contact details only for the children the family rule
   reaches it for (every family, with `pupils.admit`), and a child's date of
   birth and parents' names only through the rule; no one reads uploaded forms
   since they were parked (#210). Built protections: "Other devices" under Sign out (#61)
   and, since step 4a, the admin's "Sign out" on the Staff
   screen. There is no list of sessions, no record of who viewed what, and no
   switch to tighten reads.

`service_role` (the role behind the server's secret key) reads no child's
record. Of the school's data it may read only two columns of `guardians` (`id`,
`user_id`; `20260920120000`). A table grants the three API roles nothing but
row rights, and a new one starts with none (`20261227090000`, #46).

## ADR 0012: The self-verifying form reader

**Parked on 2 October 2026 (#210).** The owner cut the paperwork pipeline off
from Rahat to focus on the main product: its code was removed from the app and
is kept at the git tag `ingestion-pipeline-parked`, which is where the
`lib/ingestion/` files named in this document now live. The database objects
below remain, but since migration `20261002120000` no one except their owner
holds any right on its five tables or its commit. This decision stands for when
the pipeline returns.

Decided on 6 July 2026. A good school clerk files a clean form at once and puts
a sticky note on anything doubtful for the right person. So **there is no human
review gate between a photographed form and a child's record.** Clean forms add
or update the child by themselves, every doubt becomes a task for a person, and
only the exceptions reach anyone. It replaced a design in which someone
approved every form, which cannot keep up with a school photographing hundreds.
Two invariants, rules that always hold, take the gate's place.

- **Invariant 7a: nothing shows as verified unless a person verified it.**
  Values read from a form are stored and shown with "unconfirmed" beside each
  detail on the child's page under Students. The child's page that was reached
  through an old class showed the same details with no tag (#190); it went with
  the old class pages in step 5a, and the rebuilt Section pages carry the tag
  (step 5b). The tag beside the child's name
  is hidden until parents can confirm details (#106, #112). Decided by Harsh
  on 5 Dec 2026 (audit F-009): a parent's confirmation holds for one session;
  at the start of each new session the child's tag reads "Unconfirmed" until a
  parent confirms again, and the school may also ask parents to confirm or
  update details before an event that needs them right, such as a trip or a
  competition. Not built yet: nothing in the parent screens records a
  confirmation. The pipeline never
  sets `students.verified_by` or `verified_at`, and nothing else does yet. The
  database floor is on `student_claims` only (`enforce_claim_confirm_floor`,
  `20260706130000`): a confirmation must name the caller's own staff row and
  carry a time, a confirmed detail is never rewritten, only replaced by a new
  one, and a parent's confirmation is refused until parents can confirm (#112).
- **Invariant 7b: no contradiction is resolved silently.** Every doubt becomes
  a `verification_tasks` row for a person. The triage policy
  (`lib/ingestion/triage.ts`) is pure and takes no options, so nothing can skip
  the routing. Its `DOUBT_REASONS` is the one list of doubts for triage, for
  the commit (`stale_resolution`, `register_conflict`) and for the check after
  the commit (`crop_mismatch`), and its tests cover every doubt. One doubt does
  not block: a parent's name or mobile number that cannot be traced to the
  scan. The child is added without that value, with a task for it.

**Corroboration merges, contradiction asks.** An admission-number match alone
never attaches a form to a child already on the register: the numbers run in
sequence, so one misread digit lands on a classmate. The name must agree too,
allowing only differences of case, spacing and initials. A match on initials
alone also needs the date of birth to agree, and Devanagari vowel signs count
(कमल and कमला disagree). A contradicting date of birth, name or parent's name, a
shaky read of the number, or a number several children already share sends the
form to a person. At commit, the unique `identity_claims (school_id,
claim_type, value)` is the backstop for numbers that came in through forms
(among standing claims since `20261222170000`: the parked commit's `on conflict`
still names the old rule and must name the partial index when the pipeline
returns, #1507), and
since step 5a the unique admission number on the child is the backstop for
every number (#86).

**The capturer-authority rule: Rahat never places a child by itself.** A commit
always runs as a real person, under their own database permissions
(`commit_document_identity`, security invoker, one transaction that is safe to
repeat, `20260706140000`, re-poured in `20261001120000`). There is no system
writer. Triage asks: could the person who photographed the form have written
this record themselves? The principal, office, counsellor and admin always
could. A teacher could only within the divisions they hold today: the teaching
groups they teach and the Sections they are Class teacher of (ADR 0008;
`staffDivisions` in `lib/ingestion/triage-engine.ts`). The school's own kinds
are neither privileged nor teachers, so triage marks their forms
`out_of_authority`, and since step 5a they cannot upload one (#187). **The
pipeline never guesses a placement:** a new child takes the capturer's
division only when the capturer holds exactly one, and is admitted into no
Class yet, listed "Not placed in a Section" for the office to place (#77);
otherwise the office chooses on the Tasks screen the Class the child joins,
then "Add as a new student" (#84, step 5a). (Parked since #210. The split was
retired on 4 October 2026: the parked commit keeps its signature and takes
`p_division` only as the mark of the automatic path, and the triage engine's
division check must be rebuilt on the access rule when the pipeline returns.)

**Routing.** Every doubt goes to the clerk's desk, the Tasks screen, which the
principal, office and admin see. The `route_target` list (`parent`, `clerk`,
`teacher`) was fixed early so the table would not have to change, and only
`clerk` is used. The planned reminder to the clerk after four days of silence
is not built: `due_at` and `notified_at` are never written, and Rahat has no
scheduled jobs. A form's open tasks are linked to the new child by the
database when the commit links the form to the child (`document_links_pin_tasks`,
step 5a), so a teacher's form links them too (#110).

**What a commit writes, in one transaction:** the child (new, or the matched
one) with where it came from and no verification, and for a new child an
admission (since step 5a); an `identity_claims` row for
the admission number; one `student_claims` row per detail, either unconfirmed
with the place on the scan it was read from (`source_region`), or confirmed in
the name of the office person who has just reviewed it; a `document_links` row
joining the form to the child; the form's switch from staged to committed,
which also stops a second commit; and the ledger events. General facts (names,
dates of birth, mobile numbers) stay out of `identity_claims`, because its
uniqueness is right for admission numbers and wrong for facts two children can
share. Ingestion events carry no personal details. The `reviewed` status is
what the office's "Keep it on file" sets on a document Rahat judged not to be a
form (#107).

### The Phase-2 membership blocker

The old plan made parents members of a school in "Phase 2". This decision
recorded a blocker: anything gated only on `is_member()` (the readings stored
on each form in `documents`, the events ledger, the storage bucket) would open
to anyone holding a staff row. Those surfaces had to be limited by role, or
parents kept out of staff, before the first parent signed up. On 1 August 2026
the founder chose the second: a parent is never a staff row (`20260801220000`
took `parent` out of the staff roles, and a trigger enforces it), so a parent
fails `is_member()` and reads no forms, tasks or claims, and nobody signed in
reads the ledger. Since step 4a the blocker applied again to the school's own
staff kinds: they are staff rows, so they pass `is_member()`, and `documents`,
`document_links`, the storage bucket, and the old `classes` and `assessments`
admitted them (#187). Step 5a closed it the first way: those surfaces asked
`has_original_kind()`, which only the admin, principal, teacher, office and
counsellor passed. Since the paperwork was parked (#210) they are granted to
no one signed in, and the access rule's tidy-up dropped their rules with
`has_original_kind()`. Adding to the ledger and reading the school, the staff
list and vocab asked only `is_member()` until 26 October 2026, when they moved
to `is_school_staff()` so that staff who have left are shut out too (#307,
migration `20261026120000`); no rule asks `is_member()` alone any more.
