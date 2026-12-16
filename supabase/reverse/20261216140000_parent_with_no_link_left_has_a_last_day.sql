-- Reverse of migration 20261216140000_parent_with_no_link_left_has_a_last_day.sql:
-- family_last_day() goes back to the body migration 20261202210000 wrote, and
-- the triggers, functions and table that migration added go, so a parent with
-- no counted link left at a school again has no last day there (#1182).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.

set lock_timeout = '10s';

create or replace function public.family_last_day(s uuid, p_user uuid) returns date
language sql stable security definer set search_path = '' as $$
  select case when count(*) > 0 and count(k.last_day) = count(*) then max(k.last_day) end
  from (
    select public.child_recorded_last_day(sg.school_id, sg.student_id) as last_day
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
     where g.user_id = p_user and sg.school_id = s
       and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  ) k;
$$;
revoke execute on function public.family_last_day(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.family_last_day(uuid, uuid) is
  'The newest recorded last day (child_recorded_last_day) among a person''s confirmed children at a school, while every one of them has one; empty otherwise. The leaving plan, L10a.';

drop trigger guardians_family_links_back on public.guardians;
drop trigger guardians_family_links_ended on public.guardians;
drop trigger student_guardians_family_links_ended_on_delete on public.student_guardians;
drop trigger student_guardians_family_links_ended_on_update on public.student_guardians;
drop trigger student_guardians_family_links_back on public.student_guardians;
drop function public.guardians_family_links_back();
drop function public.guardians_family_links_ended();
drop function public.student_guardians_family_links_ended();
drop function public.student_guardians_family_links_back();
drop function public.family_links_ended_stamp(uuid, uuid, date);
drop function public.family_links_ended_clear(uuid, uuid);
drop function public.family_counted_links(uuid, uuid);
drop table public.family_links_ended;
