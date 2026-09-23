# 0009 — Defer the student golden-record / enrollments split out of the first vertical slice

> **About this copy.** Copied word for word from the old repository on 23
> September 2026 ([the index](README.md) says where from and why). Every claim
> was checked against this repository's code and local database that day. Where
> one no longer holds, a **Today** note follows it; everything without a note
> was found true. PR numbers and milestones are the old repository's. The code
> wins over this note.

- Status: accepted
- Date: 2026-06-27
- Builds on: [0006](0006-knowledge-base-architecture.md) (the golden-record + provenance model whose full shape this sequences), [0004](0004-four-layer-tenancy-model.md) (the school-as-tenant re-pour this keeps contained)

> **Today (23 September 2026):** note 0004 is not in this repository.

## Context

ADR 0006's target model includes a durable student "golden record" with a separate **enrollments** spine — one permanent student profile, many year/class enrollments over time. That split is correct long-term, but it is also the highest-blast-radius part of the schema: it reshapes how every student row is identified and joined. The first ingestion slice exists to **prove the pipeline** — document in, structured provenance-tracked record out. Bundling the durable-student/enrollments split into that first slice (or into the M1 re-pour) would widen the most dangerous migration's surface area at exactly the moment we most want it contained, for no gain the slice needs.

> **Today (23 September 2026):** `enrollments` has the columns for a history
> (`status`, `valid_from`, `valid_to`), but nothing ever ends a place or sets
> those dates; the code only asks for places with no end date. And a place
> points at an old one-subject class, not a Section. Placing, moving and
> withdrawing children in Sections is step 5 of `docs/school-architecture.md`.

## Decision

The first ingestion slice commits to a **school-scoped `student` plus `identity_claim` directly** — enough to prove the pipeline end to end. The **durable-student + enrollments spine lands as its own migration in milestone M2** — *not* inside the M1 re-pour and *not* inside the first slice. We keep the highest-blast-radius schema change isolated in its own step.

## Consequences

- **Easier:** the first slice and the M1 re-pour stay small and reversible; the enrollments split gets its own focused migration with the pipeline already proven; less coupled risk in any single step.
- **Harder:** the first-slice `student` shape is known-interim, so M2 carries a real student-identity migration (anticipated, not free); some code written against the interim shape will be revisited.
- **Reopen this ADR if:** a near-term feature actually needs multi-year enrollment history before M2 (pull the split forward), or the interim `student`/`identity_claim` shape proves more expensive to migrate later than splitting up front would have been.

## Status note — 2026-06-29

The deferral played out as planned. The durable-student + enrollments split was implemented in **M2** as its own focused expand/contract migration pair — **PR #134** (expand: `enrollments`, `guardians`/`student_guardians`, `identity_claims`, and provenance columns on `students`) and **PR #135** (contract: dropped `students.class_id`/`roll_no`/`position`, added the `class_roster` view, rewired reads). It landed **outside the M3 ingestion first slice**, exactly as this ADR intended — `students` is now a durable, class-less golden record, and a student carries her marks across section moves.

> **Today (23 September 2026):**
> - The old repository's PR #134 and #135 are not this repository's #134 (the
>   school's details and the order of Classes) or #135 (the first-school
>   checklist).
> - The split holds as described: `20260629140000_golden_record_tables.sql`
>   (expand) and `20260629150000_golden_record_cutover.sql` (contract);
>   `students` has no `class_id`, `roll_no` or `position`; rosters are read from
>   the `class_roster` view.
> - **Class-less** is partly true. `students` still carries a primary or
>   secondary `division` copied from the class the child was added to, and keeps
>   the father's and mother's names and the admission number, which the expand
>   migration had planned to move out. Adding a child by hand always makes a new
>   row, so the same child can exist twice (step 5, #76).
> - **Carries her marks across section moves:** a mark belongs to the child and
>   the test, so the design would keep it. But Rahat has no way to move a child
>   yet, each test belongs to an old one-subject class, and a child in two old
>   classes is two rows. Moving children arrives in step 5.
