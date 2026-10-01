-- ════════════════════════════════════════════════════════════════════════════
-- Private "documents" bucket + storage.objects RLS — Rahat's per-school blob wall
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHY THIS IS NOT A MIGRATION
--   storage.objects is owned by the platform role `supabase_storage_admin`; the
--   `postgres`/migration role can't own policies on it, so `supabase db push`
--   cannot carry this. It is applied OUT-OF-BAND (Supabase dashboard SQL editor,
--   or the Storage → Policies UI / Management API) — a production write under
--   AGENTS.md, "How a change moves", with a backup taken FIRST (see
--   docs/operations.md, "The documents bucket"). This file is the single
--   source of truth: the RLS integration suite replays it VERBATIM against a
--   shimmed storage schema to prove cross-school isolation red-first
--   (supabase/rls.integration.test.ts), and supabase/storage.policy.test.ts
--   guards its shape on every CI run.
--
-- CORRECTION, 19 September 2026 — the premise above is wrong, at least locally.
--   storage.objects IS owned by supabase_storage_admin, but the `postgres` role
--   can still manage policies on it: Supabase's supautils.policy_grants setting
--   lists storage.objects and storage.buckets under "postgres". Verified on the
--   local stack (postgres image 17.6.1.167) by replaying this file verbatim as
--   the non-superuser `postgres` role. Hosted was verified read-only on
--   22 September 2026 (#14): the same grant, and exactly these two policy names.
--   So this file CAN be a migration. Promoting it is a PENDING, SUPERVISED
--   change (the next `db push` would run it against production) and has not
--   been done. Until then: hosted = still applied by hand, as described above;
--   local = replayed on every `supabase start` / `db reset` through
--   [db.seed].sql_paths in supabase/config.toml. See docs/operations.md,
--   "The documents bucket".
--
-- PATH CONVENTION
--   every object lives at   {school_id}/{document_id}/original.<ext>
--   so the FIRST folder segment IS the owning school. Isolation rule: "you may
--   touch an object only if its top folder is a school you belong to"
--   (public.is_member, the same helper that guards every table).
--
-- IMMUTABLE EVIDENCE
--   only SELECT + INSERT policies exist — no UPDATE/DELETE — so a stored blob can
--   never be altered or removed through the API (write-once evidence). Erasure
--   (DPDP) is a deliberate service-role/admin operation, not a teacher action.

-- 1) The private bucket. Private (public = false) is load-bearing: a PUBLIC bucket
--    serves files over an unauthenticated URL, bypassing the policies below.
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do update set public = false;

-- 2) Read: a member of the owning school may read its objects; nobody else can
--    list or download them.
drop policy if exists "documents read own school" on storage.objects;
create policy "documents read own school"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and public.is_member(((storage.foldername(name))[1])::uuid)
  );

-- 3) Write: a member may upload only INTO its own school's folder. The WITH CHECK
--    makes a forged path into another school's folder fail at write time.
drop policy if exists "documents insert own school" on storage.objects;
create policy "documents insert own school"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and public.is_member(((storage.foldername(name))[1])::uuid)
  );
