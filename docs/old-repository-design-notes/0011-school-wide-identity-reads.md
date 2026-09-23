# 0011 — School-wide student identity reads; assignment-based write model (target)

Date: 2026-07-04
Status: accepted (read half implemented; write model is the recorded target for M4/M5)
Supersedes: the students-READ half of ADR 0008's everything-wide-per-division model.
ADR 0008 remains in force for marks and attendance (reads and writes) and for
student writes until the M4/M5 fabric lands.

## Context

Tier-1 identity resolution (M3 PR4) must match an extracted admission number
against the WHOLE school's students — admission numbers are unique per student
within a school, so a division-scoped search is the wrong universe and a false
"no match" manufactures duplicate children (the worst identity failure). The
shipped implementation reached across the division wall with the service-role
client and was blocked in production by the project's deny-by-default grants
posture (service_role holds no grants on domain tables — deliberate: a leaked
key reads zero child PII).

Three fixes were adversarially reviewed (5-lens workflow): a column-scoped
service_role grant, a SECURITY DEFINER matcher exposed to authenticated (killed:
an unthrottled browser-callable enumeration oracle), and a service_role-only
definer function ("Hybrid A", the panel's winner among door-shaped fixes).

The product owner then reframed the problem: the division wall on student
IDENTITY is itself the wrong model. In a real school (the grounding example: a
teacher who is class teacher of 4B and also teaches Hindi to 2A/3B/5C), anyone
on staff can look at any register; what is controlled is who MAINTAINS each
fact. Rahat digitizes the school's existing trust structure rather than
inventing one.

## Decision

**Read wide, write narrow, writes owned by accountability.**

1. **Student identity reads are school-wide** (`students` SELECT =
   `is_member(school_id)`). Implemented now. This makes resolution work under
   the caller's own session — no privileged client, no definer function.
2. **Marks and attendance reads stay division-scoped** until M4. Rationale
   includes the teacher-parent case: a teacher whose child attends the school
   must not see the child's unpublished marks. This yields a locked M4
   requirement — **marks lifecycle: draft → published; drafts visible only to
   the entering teacher and the principal** (the same gate later scopes
   parents).
3. **Health (`student_health`) stays counselor/principal-only** now. Target:
   the class teacher reads her OWN class's full profile (health, blood group,
   medical notes, address) once the enrollment fabric and the read-audit land
   (M4/M5).
4. **Write model (target, M4/M5, on the enrollment/assignment fabric):**
   - Class-teacher-ship is an office-managed assignment ROW; rights follow the
     current assignment; office/principal are permanent backstop editors
     (substitutes/transfers = reassignment).
   - The class teacher edits her class's student identity facts.
   - Subject teachers edit marks for their own subject; assignments are LISTS
     (theory teacher + lab teacher on one class-subject both write).
   - Interim (now): student writes keep ADR 0008's division+privileged rule
     unchanged — narrowing writes today would break the shipped teacher
     roster-import flow.
5. **Accepted risk:** a compromised teacher login reads every student identity
   in its school (never across schools; never health/marks beyond its scope).
   Mitigations tracked for M4/M6: sensitive-read audit events, session
   visibility / sign-out-everywhere, and the per-school tightening flag.

## Consequences

- One migration: split `students_school_scope` into a school-wide SELECT policy
  and write policies that reproduce the old predicate byte-for-byte.
- The RLS suite's "primary teacher CANNOT see a secondary-division student"
  assertion is deliberately inverted, and new pins prove the widening is
  surgical (marks/attendance/health/guardians/identity_claims teacher scoping
  unchanged; cross-school isolation unchanged).
- `resolve-document.ts` drops the admin client; the matcher stays a single
  TypeScript implementation.
- The deny-by-default grants posture stands untouched: service_role still holds
  zero grants on domain tables.
