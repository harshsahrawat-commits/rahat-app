-- The Sections whose published results the signed-in person sees today, in
-- one call (#442).
--
-- WHY THIS EXISTS. The Marks page found its list of Sections by asking for
-- every teaching group the person sees published tests of
-- (groups_i_see_published()) and then for those groups' Sections, naming
-- every group id in the second request's address. For the Principal at a
-- school with a few years of history (NextGen: about 4,800 groups over six
-- sessions) the address grew past what the API accepts, and the Marks page
-- failed with "URI too long". The first answer was cut at the API's
-- 1,000-row limit besides, so a smaller school past that size would have
-- lost Sections without a word.
--
-- WHAT IT DOES. result_sections_i_see(p_school_id) answers the whole
-- question in the database and returns only the Sections of the school's
-- session that includes today in India: a few dozen ids. It runs as the
-- person calling it (security invoker), reading teaching_group_sections and
-- academic_sessions under their own rules and the groups through
-- groups_i_see_published(), so it shows nobody anything they could not read
-- before.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Nothing in the deployed app calls it;
-- it only adds a function. Dated before 20261031120000 (#441, memory), which
-- is not live yet, so the hosted history stays in file order whichever
-- merges first.
--
-- REVERSE: supabase/reverse/20261030220000_result_sections_i_see.sql drops it.

set lock_timeout = '10s';

create function public.result_sections_i_see(p_school_id uuid)
returns setof uuid
language sql stable security invoker set search_path = '' as $$
  select distinct gs.section_id
  from public.teaching_group_sections gs
  join public.academic_sessions ses on ses.id = gs.session_id and ses.school_id = gs.school_id
  where gs.school_id = p_school_id
    and ses.starts_on <= (now() at time zone 'Asia/Kolkata')::date
    and ses.ends_on >= (now() at time zone 'Asia/Kolkata')::date
    and gs.teaching_group_id in (select public.groups_i_see_published());
$$;

revoke execute on function public.result_sections_i_see(uuid) from public, anon;
grant execute on function public.result_sections_i_see(uuid) to authenticated;
comment on function public.result_sections_i_see(uuid) is
  'The Sections of the school''s session that includes today whose published results the signed-in person sees: those that a group of groups_i_see_published() draws on. The Marks page''s list of Sections. #442.';
