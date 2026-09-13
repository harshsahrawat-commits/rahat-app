-- Parent model, slice 1: a parent becomes a first-class actor.
--
-- Three things, one file:
--   §1  guardians.user_id      — the link between a guardian RECORD and a real login.
--   §2  is_guardian_of()       — the parenthood predicate, shaped exactly like is_member().
--   §3  three SELECT policies  — a parent reads their own children and nothing else.
--
-- The ruling this implements (founder, 2026-08-01/03/05): a parent is NOT staff.
-- 20260801220000 deleted 'parent' from the global staff role vocabulary and
-- installed staff_role_vocab_check, so a parent-as-staff row is no longer
-- representable. That is load-bearing here rather than incidental: every
-- existing policy in this schema gates on is_member()/has_role(), so a parent
-- fails all of them by construction. The three policies below are the ONLY way
-- a parent sees anything, which is why they are additive — not one existing
-- staff policy is touched, widened or rewritten by this migration.
--
-- Scope limit, deliberate and narrow: IDENTITY ONLY. students, student_guardians
-- and the parent's own guardians row. No marks, no attendance, no documents, no
-- events, no verification tasks, and no write path of any kind — the confirmation
-- flow arrives in its own slice with its own reasoning. A parent must not gain
-- read on any table this file does not name.

-- ─── §1 guardians.user_id: the guardian record meets the login ───────────────
-- ON DELETE SET NULL, never cascade: deleting an auth user must not take a
-- guardian record with it. That row carries provenance — who entered this
-- parent's name, from which document, verified by whom — and the school's
-- register does not lose a family because a login was removed.
alter table public.guardians
  add column user_id uuid references auth.users(id) on delete set null;

comment on column public.guardians.user_id is
  'The auth.users row this guardian signs in as, or null before the school creates their account. Multi-child is modelled by multiple student_guardians rows, never by duplicate guardians. A parent with children at two Rahat schools holds two guardian rows sharing one user_id.';

-- One auth user holds at most ONE guardian row per school. The partial index
-- leaves every pre-account guardian (user_id null) unconstrained — there are
-- many of those and they are not duplicates of each other — while forbidding
-- two linked rows for the same person at one school, which would split a
-- family's children across two identities. Across schools it stays permitted:
-- the same parent legitimately appears once per school they have a child in.
create unique index guardians_user_school_key
  on public.guardians (user_id, school_id)
  where user_id is not null;

-- The lookup every parent endpoint starts from: "which guardian rows are mine?"
-- Partial for the same reason — the null rows are never searched by user_id.
create index guardians_user_idx on public.guardians (user_id)
  where user_id is not null;

-- ─── §2 is_guardian_of(school, student): the parenthood predicate ────────────
-- The same shape as is_member/has_role/in_division (20260627120001,
-- 20260627120002), and for the same reasons:
--   * SECURITY DEFINER — a policy on students that queried student_guardians as
--     the caller would recurse through that table's own RLS.
--   * set search_path = '' — a definer function without it is a privilege-
--     escalation seam; every reference below is schema-qualified.
--   * self-scoped to auth.uid() — the caller is not a parameter. A caller can
--     only ever learn about their OWN parenthood, so the function leaks nothing
--     even if a future policy calls it carelessly.
--   * EXECUTE revoked from public/anon, granted to authenticated only.
--
-- The join is (guardian_id, school_id) rather than guardian_id alone: the same
-- composite the tenancy FKs use, so a link can never resolve to another school's
-- guardian even if one were somehow stamped with a foreign id.
create or replace function public.is_guardian_of(s uuid, stu uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g
      on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.school_id = s
      and sg.student_id = stu
  );
$$;

revoke execute on function public.is_guardian_of(uuid, uuid) from public, anon;
grant execute on function public.is_guardian_of(uuid, uuid) to authenticated;

-- ─── §3 the parent read surface (additive only) ──────────────────────────────
-- Permissive policies are OR'd, so each of these adds a leg for parents without
-- changing what any staff role sees. Every one is SELECT — there is no parent
-- INSERT, UPDATE or DELETE policy anywhere in this slice, so a parent's writes
-- keep matching zero rows exactly as they do today.

-- students: a parent reads the register entry of each child they are a guardian
-- of. The staff leg (students_select_school_staff, 20260704120000) is untouched
-- and still requires is_member + a staff role, which a parent can never satisfy.
create policy students_select_parent on public.students for select
  using (public.is_guardian_of(school_id, id));

-- student_guardians: a parent sees their OWN links — the rows that say which
-- children are theirs and in what relation. Written as an EXISTS over guardians
-- rather than through is_guardian_of() because the subject here is the guardian
-- side of the link, not the student side. The subquery resolves through the
-- guardians policy directly below, so it needs no definer helper of its own.
create policy student_guardians_select_parent on public.student_guardians for select
  using (
    exists (
      select 1 from public.guardians g
      where g.id = guardian_id
        and g.school_id = student_guardians.school_id
        and g.user_id = (select auth.uid())
    )
  );

-- guardians: a parent sees ONLY their own guardian row — never the school's
-- contact list, and never the other parent of the same child. The staff-wide
-- read (guardians_select_school_staff, 20260727120000) is a separate leg and is
-- untouched; this one is deliberately the narrowest predicate in the file.
create policy guardians_select_parent on public.guardians for select
  using (user_id = (select auth.uid()));

-- No new GRANTs: `authenticated` already holds table-level SELECT on all three
-- (20260429120234 / 20260629140000). RLS, not the grant, is what scopes the rows.
