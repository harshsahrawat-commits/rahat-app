-- A leave year outside any academic session follows the school's own session
-- dates, not April to March.
--
-- WHY THIS EXISTS. A day inside no session (the break between two of them, or
-- before the next one is recorded) was counted in a leave year from 1 April to
-- 31 March. Schools differ (the owner, 22 December 2026): at a school whose
-- session starts on 10 June, Mrs Sharma's (teacher; Class teacher of 3-A)
-- leave days would start again on 1 April in the middle of her year.
--
-- WHAT IT DOES. A leave year by the sessions begins on a session's first day.
-- It lasts a year, or to the session's last day if that is later, and the
-- years after it, like the years before the first session, begin on the same
-- day of the year. The next recorded session cuts it off: whatever stretch is
-- shorter than six months before that session joins the year before it, so a
-- break belongs to the year it follows and no year is a few days long. Only a
-- school with no session at all, which has no dates to follow, keeps April to
-- March. A month the admin chose for the leave year (leave_year_rules) is
-- untouched. It also ends the overlap of #875.
--
-- A leave year month changed while leave is counted waits for a day
-- (leave_year_rules.from_day), worked out from the sessions recorded then. A
-- session recorded or re-dated afterwards can leave less than six months
-- between the start of the sessions' own year and that day, a stretch of a
-- few days with a full year's days in it. The change then holds from that
-- year's first day: one short year, with days in proportion, and the days
-- already saved stay with the leave year that holds the day that waited. A
-- year that had already begun when the change was made is never moved, and
-- saving a session without moving its dates moves nothing.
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
  v_base date;
  v_after date;
  k integer := 0;
begin
  select a.starts_on, a.ends_on into s from public.academic_sessions a
   where a.school_id = p_school and a.starts_on <= p_day
   order by a.starts_on desc, a.ends_on limit 1;

  if found then
    select min(a.starts_on) into v_next from public.academic_sessions a
     where a.school_id = p_school and a.starts_on > s.starts_on;
    -- The first day after the session's own year.
    v_base := greatest(s.ends_on + 1, (s.starts_on + interval '1 year')::date);
    starts := s.starts_on;
    v_after := v_base;
    -- A later year begins only when at least six months of it fit before the next session.
    while v_after <= p_day and (v_next is null or (v_after + interval '6 months')::date <= v_next) loop
      starts := v_after;
      k := k + 1;
      v_after := (v_base + make_interval(years => k))::date;
    end loop;
    ends := v_after - 1;
    if v_next < (v_after + interval '6 months')::date then
      ends := v_next - 1;
    end if;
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

-- A waiting change of the leave year's month follows a session saved so that
-- its own year begins shortly before it. Only while the years before it are
-- counted by the sessions.
create function public.leave_year_change_follows_session() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  w record;
  v_before record;
  v_start date;
begin
  if tg_op = 'UPDATE' then
    if new.starts_on = old.starts_on and new.ends_on = old.ends_on then
      return null;
    end if;
  end if;
  select y.id, y.from_day, (y.set_at at time zone 'Asia/Kolkata')::date as made into w from public.leave_year_rules y
   where y.school_id = new.school_id and y.starts_month is not null
     and y.from_day > (now() at time zone 'Asia/Kolkata')::date
   order by y.from_day limit 1;
  if not found then
    return null;
  end if;
  -- The sessions' year the day before falls in: the change waits at its end.
  v_start := public.leave_session_year_start(new.school_id, w.from_day - 1);
  if w.from_day >= (v_start + interval '6 months')::date or v_start <= w.made then
    return null;
  end if;
  -- Only when that year is one the saved session's dates give.
  if new.id is distinct from (select a.id from public.academic_sessions a
                               where a.school_id = new.school_id and a.starts_on <= v_start
                               order by a.starts_on desc, a.ends_on limit 1) then
    return null;
  end if;
  select y.from_day, y.starts_month into v_before from public.leave_year_rules y
   where y.school_id = new.school_id and y.from_day < w.from_day
   order by y.from_day desc limit 1;
  if v_before.starts_month is not null or v_before.from_day >= v_start then
    return null;
  end if;
  update public.leave_year_rules set from_day = v_start where id = w.id;
  update public.leave_staff_days d set year_starts_on = public.leave_year_start(new.school_id, w.from_day)
   where d.school_id = new.school_id and d.year_starts_on = w.from_day
     and not exists (select 1 from public.leave_staff_days o
                      where o.staff_id = d.staff_id and o.leave_type_id = d.leave_type_id
                        and o.year_starts_on = public.leave_year_start(new.school_id, w.from_day));
  return null;
end;
$$;
revoke execute on function public.leave_year_change_follows_session() from public, anon, authenticated, service_role;

create trigger leave_year_change_follows_session
  after insert or update of starts_on, ends_on on public.academic_sessions
  for each row execute function public.leave_year_change_follows_session();
