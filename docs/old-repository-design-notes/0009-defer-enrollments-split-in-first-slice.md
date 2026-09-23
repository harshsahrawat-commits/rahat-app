# 0009 — Defer the student golden-record / enrollments split out of the first vertical slice

- Status: accepted
- Date: 2026-06-27
- Builds on: [0006](0006-knowledge-base-architecture.md) (the golden-record + provenance model whose full shape this sequences), [0004](0004-four-layer-tenancy-model.md) (the school-as-tenant re-pour this keeps contained)

## Context

ADR 0006's target model includes a durable student "golden record" with a separate **enrollments** spine — one permanent student profile, many year/class enrollments over time. That split is correct long-term, but it is also the highest-blast-radius part of the schema: it reshapes how every student row is identified and joined. The first ingestion slice exists to **prove the pipeline** — document in, structured provenance-tracked record out. Bundling the durable-student/enrollments split into that first slice (or into the M1 re-pour) would widen the most dangerous migration's surface area at exactly the moment we most want it contained, for no gain the slice needs.

## Decision

The first ingestion slice commits to a **school-scoped `student` plus `identity_claim` directly** — enough to prove the pipeline end to end. The **durable-student + enrollments spine lands as its own migration in milestone M2** — *not* inside the M1 re-pour and *not* inside the first slice. We keep the highest-blast-radius schema change isolated in its own step.

## Consequences

- **Easier:** the first slice and the M1 re-pour stay small and reversible; the enrollments split gets its own focused migration with the pipeline already proven; less coupled risk in any single step.
- **Harder:** the first-slice `student` shape is known-interim, so M2 carries a real student-identity migration (anticipated, not free); some code written against the interim shape will be revisited.
- **Reopen this ADR if:** a near-term feature actually needs multi-year enrollment history before M2 (pull the split forward), or the interim `student`/`identity_claim` shape proves more expensive to migrate later than splitting up front would have been.

## Status note — 2026-06-29

The deferral played out as planned. The durable-student + enrollments split was implemented in **M2** as its own focused expand/contract migration pair — **PR #134** (expand: `enrollments`, `guardians`/`student_guardians`, `identity_claims`, and provenance columns on `students`) and **PR #135** (contract: dropped `students.class_id`/`roll_no`/`position`, added the `class_roster` view, rewired reads). It landed **outside the M3 ingestion first slice**, exactly as this ADR intended — `students` is now a durable, class-less golden record, and a student carries her marks across section moves.
