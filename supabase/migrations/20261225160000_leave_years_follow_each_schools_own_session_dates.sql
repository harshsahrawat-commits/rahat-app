-- A leave year outside any academic session follows the school's own session
-- dates, not April to March.
--
-- WHY THIS EXISTS. A day inside no session (the break between two of them, or
-- before the next one is recorded) was counted in a leave year from 1 April to
-- 31 March. Schools differ (the owner, 22 December 2026): at a school whose
-- session starts on 10 June, Mrs Sharma's (teacher; Class teacher of 3-A)
-- leave days would start again on 1 April in the middle of her year.
--
-- WHAT IT DOES. A leave year by the sessions now runs from a session's first
-- day to the day before the next session's first day, so a break belongs to
-- the year before it. With no next session recorded (or none for 18 months),
-- the session's year lasts a year, or to its last day if that is later, and
-- the years after it, like the years before the first session, begin on the
-- same day of the year. Only a school with no session at all, which has no
-- dates to follow, keeps April to March. A month the admin chose for the leave
-- year (leave_year_rules) is untouched.
--
-- leave_session_year_start() and leave_session_year_end() keep their shapes,
-- so everything that counts leave follows with no other change.
--
-- Its reverse is supabase/reverse/20261225160000_leave_years_follow_each_schools_own_session_dates.sql.

-- The first and last day of the leave year a day falls in, by the sessions.
create function public.leave_session_year(p_school uuid, p_day date, out starts date, out ends date)
language plpgsql stable security definer set search_path = '' as $$
declare
  s record;
  v_next date;
  v_first date;
  v_after date;
  k integer;
begin
  select a.starts_on, a.ends_on into s from public.academic_sessions a
   where a.school_id = p_school and a.starts_on <= p_day
   order by a.starts_on desc, a.ends_on limit 1;

  if found then
    select min(a.starts_on) into v_next from public.academic_sessions a
     where a.school_id = p_school and a.starts_on > s.starts_on;
    if v_next < s.starts_on + interval '18 months' then
      starts := s.starts_on;
      ends := v_next - 1;
      return;
    end if;
    -- The first day after the session's own year.
    v_after := greatest(s.ends_on + 1, (s.starts_on + interval '1 year')::date);
    if p_day < v_after then
      starts := s.starts_on;
      ends := least(v_after - 1, v_next - 1);
      return;
    end if;
    k := extract(year from age(p_day::timestamp, v_after::timestamp))::int;
    starts := (v_after + make_interval(years => k))::date;
    ends := least((v_after + make_interval(years => k + 1))::date - 1, v_next - 1);
    return;
  end if;

  select min(a.starts_on) into v_first from public.academic_sessions a where a.school_id = p_school;
  if v_first is null then
    starts := make_date(extract(year from p_day)::int - case when extract(month from p_day) < 4 then 1 else 0 end, 4, 1);
    ends := (starts + interval '1 year')::date - 1;
    return;
  end if;
  k := 1;
  while (v_first - make_interval(years => k))::date > p_day loop
    k := k + 1;
  end loop;
  starts := (v_first - make_interval(years => k))::date;
  ends := (v_first - make_interval(years => k - 1))::date - 1;
end;
$$;
revoke execute on function public.leave_session_year(uuid, date) from public, anon, authenticated, service_role;

create or replace function public.leave_session_year_start(p_school uuid, p_day date) returns date
language sql stable security definer set search_path = '' as $$
  select y.starts from public.leave_session_year(p_school, p_day) y;
$$;
revoke execute on function public.leave_session_year_start(uuid, date) from public, anon, authenticated, service_role;

create or replace function public.leave_session_year_end(p_school uuid, p_starts date) returns date
language sql stable security definer set search_path = '' as $$
  select y.ends from public.leave_session_year(p_school, p_starts) y;
$$;
revoke execute on function public.leave_session_year_end(uuid, date) from public, anon, authenticated, service_role;
