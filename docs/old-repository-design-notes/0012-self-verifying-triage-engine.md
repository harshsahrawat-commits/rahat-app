# 0012 — The self-verifying triage engine

> **About this copy.** Copied word for word from the old repository on 23
> September 2026 ([the index](README.md) says where from and why). Every claim
> was checked against this repository's code and local database that day. Where
> one no longer holds, a **Today** note follows it; everything without a note
> was found true. "Phase 1" to "Phase 4" are stages of the old repository's
> "parent program" plan, M3 its milestone, and "red-team" and "locked decision"
> numbers refer to its review lists, none of which are in this repository. The
> code wins over this note.

Date: 2026-07-06
Status: accepted (Phase 1 of the parent program; supersedes the always-human
review gate that M3's PR5/PR6 design carried)
Amends: red-team rule #3 ("identity is never auto-merged") — see Decision 2.
Related: ADR 0006 (provenance + ledger floor), ADR 0009 (no auto-placement),
ADR 0011 (read wide / write narrow).

> **Today (23 September 2026):** the "no auto-placement" rule is real (a new
> child from a form gets no class place, and the office chooses the group), but
> note 0009 does not say it; 0009 is about when the enrollments split was built.

## Context

M3's original design put a human review screen between every photographed form
and the student record it becomes: nothing committed until someone tapped
"commit". That gate does not scale past the demo — a school onboarding on paper
photographs hundreds of forms, and a clerk who must approve every clean form is
a bottleneck doing work the evidence already did. The product direction locked
on 2026-07-04 replaces the gate with a **self-verifying system**: clean cases
commit themselves, every doubt becomes a routed task, and only exceptions reach
a person — the right person, automatically.

Removing the gate is safe only if what replaced it is stronger than what it
replaced. The gate's real guarantees were (a) no fabricated value silently
becomes a child's record, and (b) no two children are silently merged. Both are
kept, as invariants rather than a screen.

## Decision

### The two invariants (replace the always-human gate; un-bypassable, tested)

- **7a — nothing displays as verified unless a human verified it.** Auto-committed
  values are stored and SHOWN, but always with a visible "unconfirmed" mark
  (show-with-mark, locked decision 1). `students.verified_by/verified_at` and
  claim confirm-states are set only by a person's explicit act — the pipeline
  can never mint a "verified".

  > **Today (23 September 2026):** partly. The "unconfirmed" tag appears only
  > on a child's school-level page, beside each detail that came from a form
  > and has not been confirmed. The tag beside the child's name is hidden on
  > the Students list, the child's page and the class list (#106; it returns
  > when parents confirm details, #112), and the class-level child page shows
  > the same values with no tag. The pipeline never sets
  > `students.verified_by`/`verified_at`, and nothing else does either. No
  > database rule stops a staff member from setting them through a direct
  > request; only `student_claims` has such a floor (below).
- **7b — a contradiction is never resolved silently.** Any doubt becomes a
  `verification_tasks` row routed to a person. The triage policy module is pure
  and takes no options: no parameter, role, or flag skips exception routing,
  and its tests enumerate every doubt class.

  > **Today (23 September 2026):** true (`lib/ingestion/triage.ts`, tested in
  > `triage.test.ts`), with one addition: a parent's name or mobile that cannot
  > be traced to the scan does not block the form. The child is added without
  > that value, and a task for it is routed to the office.

### Corroboration merges, contradiction asks (amends red-team #3)

A grounded admission-number match alone never attaches a document to an
existing student — admission numbers are sequential, so one misread digit
collides with a real classmate. Auto-attach requires the form's own story to
corroborate: **name agreement at minimum** (fuzzy compare tolerant of exactly
case, spacing, and initials — nothing looser; different token counts disagree).
DOB agreement strengthens silently; DOB contradiction, name contradiction, a
parent-name conflict, or a shaky key read each force an exception. A duplicate
admission number in the register ('multiple') is a data-quality alarm, always
routed, and the same alarm is enforced at commit time by the
`identity_claims(school_id, claim_type, value)` uniqueness — the registry is
the backstop for races the resolver can't see.

> **Today (23 September 2026):** stricter than written. A match on initials
> alone (for example "R. Sharma" against "Rohan Sharma") attaches only when
> the date of birth also matches on both sides; otherwise it is routed as a
> weak name match. Devanagari vowel signs count, so कमल and कमला disagree. The
> registry covers only admission numbers that came in through a form: numbers
> typed in by hand are not in it, and nothing in the database stops two
> children sharing one (step 5, #86).

### The capturer-authority rule (locked, 2026-07-04)

A commit always runs **as a real person, under their own RLS session** — there
is no system superpower and no ghost writer; the ledger attributes every record
to a person whose own authority allowed the write, and the DB walls stay the
final safety net. Triage asks: *could the capturer have written this record
themselves?*

- **Privileged roles (principal, office, counselor) — always.** These are
  exactly the roles whose student writes are school-wide under RLS; the rule's
  own test is the RLS predicate. (The 2026-07-04 lock named office/principal;
  counselor is included because the rule IS "could they write it themselves",
  and counselor writes are school-wide — recorded here as the deliberate
  reading.)

  > **Today (23 September 2026):** the admin account also counts as
  > privileged, in triage and in the database's rules.
- **A teacher — only within her own divisions**, derived as a SET from her
  `class_assignments` (staff carry no division column). Attaching to an
  existing student requires the student's division to be in her set.
- **A new student additionally needs a concrete division** to stamp
  (`students.division` is NOT NULL). Unambiguous — the capturer's set has
  exactly one division — use it. Ambiguous or empty: a one-tap clerk task picks
  (ADR 0009's no-auto-placement, kept). This applies to privileged capturers
  too: they may write ANY division, but WHICH division is a placement decision,
  and the pipeline never guesses placements.

  > **Today (23 September 2026):** the office chooses Primary or Secondary on
  > the Tasks screen, then presses "Add as a new student": two taps, not one.
  > Step 5 replaces the choice with the Class the child joins (#84).
- Everything clean but outside the capturer's authority becomes a **one-tap
  clerk task** — the office role commits school-wide with its own authority.

  > **Today (23 September 2026):** true. The Tasks screen is open to the
  > principal, the office and the admin. A counsellor's own forms can commit by
  > themselves, but a counsellor cannot use the Tasks screen.

### Routing

Phase 1 routes every doubt to the **clerk** (= the existing `office` role;
principal sees the queue too). The `verification_tasks.route_target`
vocabulary is fixed at `parent | clerk | teacher` now so the schema doesn't
churn: parents activate as targets in Phase 2 (with the 4-day-silence clerk
digest), subject teachers in Phase 4's routing generalization. The doubt-class
vocabulary lives in one place (`DOUBT_REASONS`, lib/ingestion/triage.ts) and is
shared by triage-time, commit-time (`stale_resolution`, `register_conflict`),
and post-commit (`crop_mismatch`) checks.

> **Today (23 September 2026):** the admin also sees the queue. Parents and
> subject teachers are still not task targets, and nothing sends the 4-day
> digest: the tasks table has `due_at` and `notified_at`, but nothing writes
> them and Rahat has no scheduled jobs. A teacher cannot update a task, so a
> teacher-captured form's tasks are not linked to the new child (step 5, #110).

### What commit writes (contract summary; the migration carries the details)

One transaction, SECURITY INVOKER under the capturer's RLS, idempotent:
student INSERT (new) or attach (corroborated) with provenance columns and
`verified_by/verified_at` NULL; an `identity_claims` row for the admission
number (the external-ID registry — its uniqueness is the register alarm);
per-field value claims (confirm-state `unconfirmed`, source_region provenance)
in the value-claims store; a `document_links` edge (first and only writer);
the `staged → committed` flip as the concurrency/idempotency gate; and the
ledger events inside the same transaction. `identity_claims` stays an
external-ID registry — general facts (names, DOB, mobiles) live in the
separate value-claims store, because the registry's school-wide
`unique(claim_type, value)` is exactly right for admission numbers and exactly
wrong for facts two children can share.

> **Today (23 September 2026):** true (`20260706140000_ingestion_commit.sql`,
> unchanged since). Two refinements: the commit function also accepts a
> "confirmed" value when the office commits a detail it has just reviewed, and
> it names that person as the one who confirmed it; and "first and only writer"
> of `document_links` holds only because no other code writes it, since the
> database lets any staff member add a link through a direct request (#146).

## Consequences

- The old always-human artifacts are amended deliberately across the Phase 1
  PRs (docstrings in resolve-document.ts/resolution.ts/extract-fields.ts, state
  docs, capture copy, CLAUDE.md's pipeline line; the orphaned 'reviewed'
  extraction_status is documented dead) — they encoded the superseded
  philosophy and would otherwise be re-asserted by future sessions.

  > **Today (23 September 2026):** the three docstrings were amended. There is
  > no "pipeline line" in this repository's `CLAUDE.md`. The `'reviewed'`
  > status is no longer dead: since #107 the office's "Keep it on file" sets it
  > on a document Rahat judged not to be a form.
- The clerk exceptions queue (office/principal) replaces the review screen;
  it lists doubts, not documents.

  > **Today (23 September 2026):** the Tasks screen groups open doubts by
  > document, and also lists documents with no doubt: forms whose check never
  > finished, documents Rahat couldn't read or didn't recognise as a form, and
  > committed forms to double-check.
- The ledger keeps the split PII rule: ingestion events non-PII; domain events
  (e.g. student.created) carry what the audit genuinely needs.
- Invariant 7a gets a database FLOOR, not just pipeline discipline: the
  `student_claims` confirm-floor trigger (raises for every role) requires a
  confirming write to name the caller's own staff row as verifier, freezes a
  confirmed claim except supersession, and rejects verification state on fresh
  unconfirmed rows; both verifier columns are school-pinned composite FKs.
- Phase 2 seams anticipated now: route_target 'parent' in the tasks schema, a
  guardian-capable verifier on value claims (staff-only FK would make a parent
  confirmation unrepresentable; the floor rejects it until the parent model
  exists). KNOWN AND DEFERRED to the Phase-2 membership ADR: a parent-as-staff
  membership would read every `is_member`-scoped surface — documents
  extraction JSON, the events ledger (including `student.created` names), the
  storage bucket — none of which are role-gated today. No parent staff rows
  exist before Phase 2; that ADR must role-gate those surfaces (or choose a
  non-staff parent model) BEFORE the first parent signs up.

  > **Today (23 September 2026):** resolved by choosing the non-staff parent
  > model. A parent is never a staff row (`20260801220000` removed `parent`
  > from the staff roles, and a trigger enforces it), so a parent fails
  > `is_member` and reads no documents, tasks or claims; nobody signed in reads
  > the ledger. Parents sign in and confirm their link to a child
  > (`20260805120000`, `20260806120000`), but the value-claims floor still
  > refuses a parent as the one confirming a detail, so parents confirming
  > their child's details is not built (#112).
