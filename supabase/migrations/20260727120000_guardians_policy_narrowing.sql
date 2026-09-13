-- Narrow the guardians policy: a parent's name, phone and email stop being
-- writable — and deletable — by every member of the school.
--
-- guardians shipped (20260629140000) with a single blanket policy:
--   create policy guardians_school_member on public.guardians for all
--     using (public.is_member(school_id)) with check (public.is_member(school_id));
-- so ANY member of the school could read, insert, update AND delete every
-- guardian record. That is the same FOR-ALL bug class ADR 0011 caught on
-- students in July — one `for all` policy silently governing the destructive
-- commands with whatever predicate was written for the read. (The pre-0011
-- students policy was the division-scoped for-all, not this bare-member form;
-- guardians' is the weaker end of the same class.) On guardians the blast
-- radius is the school's parent contact list — the rows a family would least
-- expect a passing member to be able to overwrite or erase.
--
-- Safe to narrow now: no code path writes guardians today. No TypeScript file
-- touches the table, and commit_document_identity (20260706140000) never
-- inserts into it — parents still live on student_claims as father_name /
-- mother_name value-claims. So narrowing the writes cannot break a shipped flow;
-- the parent-model work that will write here arrives later and will be written
-- against this shape.
--
-- Atomic swap: the drop and the new policies are in this one file (the migration
-- runbook's RLS-swap rule — never a window with both policies, nor with neither;
-- same pattern as 20260720120000_events_division_scoped_read.sql).

drop policy guardians_school_member on public.guardians;

-- READ stays school-wide, but STAFF-wide rather than member-wide — the exact
-- mirror of students_select_school_staff (20260704120000) and
-- verification_tasks_select_staff (20260706120000). Any teacher may look up a
-- parent's name and phone number (the paper-world model: the contact register
-- sits in the staff room), while the role check keeps a future non-staff
-- membership kind — a parent, who is never staff — out of the school's whole
-- parent contact list. A parent's own household arrives via the parent-program
-- link design, never via this policy.
create policy guardians_select_school_staff on public.guardians for select
  using (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor', 'teacher'])
  );

-- WRITES are the privileged-commit roles — the same set that owns student
-- writes, consents, verification-task resolution and every other record-of-truth
-- commit. A guardian entity is school-wide (a parent can have children across
-- divisions), so there is no division to scope the write by; the role IS the
-- scope.
create policy guardians_insert_privileged on public.guardians for insert
  with check (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor'])
  );

create policy guardians_update_privileged on public.guardians for update
  using (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor'])
  )
  with check (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor'])
  );

-- No DELETE policy at all — matching consents (20260629130000) and
-- verification_tasks (20260706120000): a guardian record is corrected, never
-- erased, and a family must not vanish from the school's record because one
-- member ran a delete. RLS is deny-by-default per command, so with no permissive
-- DELETE policy every delete matches zero rows for anon and authenticated alike
-- (the table's older delete GRANT is left untouched — it grants the command, not
-- the rows). Pinned by "no role can delete a guardian" in
-- supabase/rls.integration.test.ts.
--
-- identity_claims is NOT part of that no-delete set, despite sitting in the same
-- golden-record migration: identity_claims_school_scope is still a FOR ALL
-- policy (20260629140000:167-179) with a live delete grant (line 135), so a
-- privileged or in-division member CAN delete an admission number today. Same
-- bug class as the one this migration closes — a follow-up candidate, out of
-- scope here.
