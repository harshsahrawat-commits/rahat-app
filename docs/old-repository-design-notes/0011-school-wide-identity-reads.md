# 0011 — School-wide student identity reads; assignment-based write model (target)

> **About this copy.** Copied word for word from the old repository on 23
> September 2026 ([the index](README.md) says where from and why). Every claim
> was checked against this repository's code and local database that day. Where
> one no longer holds, a **Today** note follows it; everything without a note
> was found true. Milestones (M3 to M6) are the old repository's; today's plan
> uses the steps of `docs/school-architecture.md` and the access-rule issue, #64.
> The code wins over this note.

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

   > **Today (23 September 2026):** the rule is narrower than `is_member`:
   > `students_select_school_staff` lets every staff account kind (principal,
   > office, counsellor, teacher, and the admin) read every child in the
   > school. A parent reads only their own confirmed children, through a
   > separate rule. Matching runs under the person's own session, as written.

2. **Marks and attendance reads stay division-scoped** until M4. Rationale
   includes the teacher-parent case: a teacher whose child attends the school
   must not see the child's unpublished marks. This yields a locked M4
   requirement — **marks lifecycle: draft → published; drafts visible only to
   the entering teacher and the principal** (the same gate later scopes
   parents).

   > **Today (23 September 2026):** marks and attendance are still read by
   > division. The draft → published lifecycle is not built: a mark is either
   > given or absent, and parents see attendance, not marks.

3. **Health (`student_health`) stays counselor/principal-only** now. Target:
   the class teacher reads her OWN class's full profile (health, blood group,
   medical notes, address) once the enrollment fabric and the read-audit land
   (M4/M5).

   > **Today (23 September 2026):** health is still principal and counsellor
   > only, and step 2 shut the admin out of it explicitly. The class teacher
   > reading her own class's health is the owner's decision of 22 September 2026,
   > still to be built (#64).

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

   > **Today (23 September 2026):** the interim rule holds: changing a child's
   > details still follows the division-or-privileged rule. The target is not
   > built. `class_assignments` exists but only links a teacher to an old
   > one-subject class, to give her a division, and no screen writes it. Class
   > teachers, subject teachers and teaching groups arrive in step 4, and the
   > rights that follow them with #64. Today any staff member may add or change
   > a test (#73), and marks are written by division.

5. **Accepted risk:** a compromised teacher login reads every student identity
   in its school (never across schools; never health/marks beyond its scope).
   Mitigations tracked for M4/M6: sensitive-read audit events, session
   visibility / sign-out-everywhere, and the per-school tightening flag.

   > **Today (23 September 2026):** the risk is wider than written: the same
   > sign-in also reads every parent's name, phone and email in the school, and
   > every uploaded form. Of the mitigations, only "Sign out of all my other
   > devices" is built (#61); there is no list of sessions, no record of who
   > viewed what, and no tightening flag.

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

  > **Today (23 September 2026):** `service_role` still cannot read any child's
  > record. Since `20260920120000_service_role_reads_guardian_links.sql` it may
  > read two columns of `guardians` (`id` and `user_id`, not names or phones),
  > and it holds Supabase's default `REFERENCES`, `TRIGGER` and `TRUNCATE` on
  > every table, which #46 plans to remove.
