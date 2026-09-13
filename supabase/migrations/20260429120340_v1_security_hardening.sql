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
revoke execute on function public.rls_auto_enable()  from public, anon, authenticated;
