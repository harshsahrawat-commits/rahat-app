-- The Sections in a person's reach, as one list, so the answer is never cut
-- at the API's 1,000 rows (#989).
--
-- WHY THIS EXISTS. Rahat asks sections_in_scope() which Sections' registers
-- a person reads, to decide whose attendance it counts under the attendance
-- rules (registersRead(), the Rahat bar's register and rules reads) and which
-- Sections' report cards they issue. sections_in_scope() returns a set of
-- rows, and the API hands back at most 1,000 rows per answer. Its answer
-- covers every school year the school has kept, so a large school with many
-- years (60 Sections a year for 17 years) would pass that, and the answer
-- would quietly stop partway: a Section left off the end would be treated as
-- "not yours to read", and its attendance rules box would vanish.
--
-- WHAT IT DOES. sections_in_scope_list(code) answers the same Sections as
-- sections_in_scope(code), in one array, which the API returns as a single
-- value whatever its length. It runs as the caller, so it reaches exactly
-- what sections_in_scope() gives them. The screens move to it in the same
-- pull request; sections_in_scope() stays, for the table rules and the
-- database functions that ask it.
--
-- WHO READS AND WRITES. Signed-in people, each for themselves, as
-- sections_in_scope(); not anon, not the service role.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a new function, nothing
-- changed or removed.
--
-- The reverse is supabase/reverse/20261216210000_sections_in_scope_as_one_list.sql.

set lock_timeout = '10s';

create or replace function public.sections_in_scope_list(p_code text) returns uuid[]
language sql stable security invoker set search_path = '' as $$
  select coalesce(array_agg(x.id order by x.id), '{}'::uuid[])
    from public.sections_in_scope(p_code) as x(id);
$$;
revoke execute on function public.sections_in_scope_list(text) from public, anon, service_role;
grant execute on function public.sections_in_scope_list(text) to authenticated;
comment on function public.sections_in_scope_list(text) is
  'The Sections of sections_in_scope(code), for the signed-in person, as one array, so the API never cuts the answer at its row limit (#989).';
