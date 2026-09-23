# 0008 — Division derived from grade; division is the teacher access unit

- Status: accepted
- Date: 2026-06-27
- Builds on: [0004](0004-four-layer-tenancy-model.md) (the isolation model this deliberately widens), [0006](0006-knowledge-base-architecture.md) (the provenance-first record that makes read-side logging meaningful), [0007](0007-school-selection-web-address.md) (school is selected above division in the path)

## Context

Today a teacher who needs a student's full record from another teacher's class asks over WhatsApp — slow, unlogged, and on an unsecured channel where a whole roster can be forwarded in one tap. We want to replace that ask with a built-in view, which means deciding how wide a teacher's reach is and how it's scoped. Two forces pull against each other: teachers genuinely need each other's students' records to do their jobs, and minors' data must not sprawl freely. The grouping that schools already reason in is the **division** — primary (classes 1–5) and secondary (6–12) — and grade labels in Indian schools are messy (LKG, UKG, Nursery, pre-primary) so division can't be a naive number range.

## Decision

Every class has a **division derived from its grade** via a controlled-vocabulary mapping (so LKG/UKG/Nursery map to primary; 1–5 primary; 6–12 secondary). Division is **denormalized onto student, marks, and attendance rows** so RLS can scope on it without joins. Division is the **teacher access unit**: a teacher sees the **full record** of every student in her division — marks, identity, contact, health — deliberately *not* isolated per class. This non-isolation is made defensible by **read-side audit logging** (every record view recorded against the viewer, building on ADR 0006's provenance log), with a **deferred per-school tightening** option that defaults off.

## Consequences

- **Easier:** the cross-teacher record need is met in-product instead of over WhatsApp; division scoping is a join-free predicate in RLS; the controlled vocabulary absorbs messy grade labels in one place; reads are attributable, so access is reviewable.
- **Harder:** this is a deliberate widening of ADR 0004's per-owner isolation — the defense now leans on logging plus the school boundary rather than row-level ownership, so the read-audit path becomes load-bearing; the denormalized `division` must stay correct as a class's grade changes.
- **Reopen this ADR if:** a school (or regulator) requires tighter-than-division isolation as a default rather than an opt-in (flip the deferred per-school tightening on), or if division turns out to be too coarse or too wide an access unit in practice.
