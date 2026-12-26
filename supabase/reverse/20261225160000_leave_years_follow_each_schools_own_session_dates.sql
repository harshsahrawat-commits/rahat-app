-- Reverse of 20261225160000_leave_years_follow_each_schools_own_session_dates.sql:
-- the two functions as 20261209183000 left them (April to March outside any
-- session), the helper gone, and the trigger on academic_sessions with it. A
-- leave year rule or saved day already moved to a session's first day stays.

create or replace function public.leave_session_year_start(p_school uuid, p_day date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.starts_on from public.academic_sessions s
      where s.school_id = p_school and p_day between s.starts_on and s.ends_on
      order by s.starts_on limit 1),
    make_date(extract(year from p_day)::int - case when extract(month from p_day) < 4 then 1 else 0 end, 4, 1)
  );
$$;
revoke execute on function public.leave_session_year_start(uuid, date) from public, anon, authenticated, service_role;

create or replace function public.leave_session_year_end(p_school uuid, p_starts date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.ends_on from public.academic_sessions s
      where s.school_id = p_school and s.starts_on = p_starts
      order by s.ends_on limit 1),
    (p_starts + interval '1 year' - interval '1 day')::date
  );
$$;
revoke execute on function public.leave_session_year_end(uuid, date) from public, anon, authenticated, service_role;

drop function public.leave_session_year(uuid, date);

drop trigger leave_year_change_follows_session on public.academic_sessions;
drop function public.leave_year_change_follows_session();
