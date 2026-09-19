-- ── EDITED AFTER BEING APPLIED: a one-off, recorded exception — NOT a precedent ──
-- Applied migrations are immutable (supabase/migrations.test.ts + the checksum
-- manifest). This file was edited once, on 19 September 2026, and its checksum
-- deliberately re-recorded. The only change: the bare REVOKE on
-- public.rls_auto_enable() at the bottom became a conditional one.
--
-- Why an edit and not a new migration: rls_auto_enable() is created by the
-- dashboard, never by a migration, so this file failed on any database the
-- dashboard had never touched (first hit: `supabase start` on a local stack).
-- The failure was INSIDE this file, so no later migration could run to repair it.
--
-- Why it was safe: (1) hosted already records this version and `supabase db
-- push` never re-runs a recorded version, so the edited body never executes
-- against production; (2) where the function exists the guard is true and the
-- identical REVOKE runs — the same end state the original produced; (3) where
-- it does not exist there is no RPC surface to remove.
--
-- None of that holds for an ordinary fix. If an applied migration "needs a small
-- change", the rule stands: add a new timestamped migration.

-- Fix mutable search_path on set_updated_at: lock it to an empty path so it
-- can't be tricked into resolving names against a malicious schema. (The
-- function only references built-ins like now(), so an empty path is safe.)
create or replace function public.set_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Both of our SECURITY DEFINER functions (handle_new_user) and the system one
-- created by "Enable automatic RLS" (rls_auto_enable) are flagged because they
-- are callable via /rest/v1/rpc/* by anon and authenticated. Triggers and
-- event triggers don't need the EXECUTE grant — Postgres invokes trigger
-- functions through the trigger system, not the role's EXECUTE permission.
-- So revoking EXECUTE here removes the RPC surface without breaking triggers.

revoke execute on function public.handle_new_user()  from public, anon, authenticated;
revoke execute on function public.set_updated_at()   from public, anon, authenticated;

-- rls_auto_enable() is created by the dashboard's "Enable automatic RLS"
-- feature, not by any migration, so it may not exist (e.g. a local stack).
-- Revoke only when present: with no function there is no RPC surface to remove.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;
