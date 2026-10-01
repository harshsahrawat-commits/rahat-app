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
--   touch an object only if its top folder is a school where you hold a kind of
--   account that uses forms".
--
-- WHO USES FORMS (step 5a, #187). Until 1 October 2026 these two rules asked
--   public.is_member(), which every staff row passes, so since step 4a the
--   school's own kinds (Accounts, Medical, Library and laboratory, Transport,
--   and kinds a school adds) could read every scan and upload into the folder.
--   They now ask public.has_original_kind() (migration
--   20261001120000_records_on_sections.sql): the admin, principal, teacher,
--   office and counsellor, the same kinds the `documents` and `document_links`
--   rules admit. That function must exist before this file is run, so on
--   hosted it is run after that migration is promoted.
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

-- 2) Read: the kinds that use forms in the owning school may read its objects;
--    nobody else can list or download them.
drop policy if exists "documents read own school" on storage.objects;
create policy "documents read own school"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and public.has_original_kind(((storage.foldername(name))[1])::uuid)
  );

-- 3) Write: those kinds may upload only INTO their own school's folder. The WITH
--    CHECK makes a forged path into another school's folder fail at write time.
drop policy if exists "documents insert own school" on storage.objects;
create policy "documents insert own school"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and public.has_original_kind(((storage.foldername(name))[1])::uuid)
  );
