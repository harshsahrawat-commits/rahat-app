-- An emergency report taken back on a school day's morning stood to the
-- school's last open day before, never to the closed day in between (#1040).
--
-- WHY THIS EXISTS. Mrs Rao reports an emergency on Saturday that covers
-- Monday too, comes back on Monday before her first lesson and takes the
-- report back for that day. Her approver's card should say the report stood
-- for Saturday only. leave_emergency_reports() (20261121210000, #919) said it
-- stood "to Sunday", a day the school was closed: for a report taken back
-- before that day's first period it named the calendar day before. The
-- tenant test of #919 caught it whenever its last three school days had a
-- Sunday between them, which is every Wednesday in India, so the required
-- RLS check failed on every pull request for that day.
--
-- WHAT IT DOES. leave_emergency_reports() works out how far a report
-- reaches as before (to its last day, to the day she came back once that
-- day's first period had begun, or else to the day before), and then gives
-- the school's last open day up to there (school_open_on(), 20261117060000),
-- from the report's first day on: so also a report she took back on a
-- closed day, or one whose last day is closed, never stands to a closed day.
-- When none of the days it reaches was open, it no longer stands, as one
-- taken back before its first day.
--
-- WHO READS AND WRITES. Nobody new: the same function, the same readers
-- (herself, whoever approves her leave today, the principal and the admin),
-- the same grant to authenticated. No table, column or grant changes.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The function keeps its name,
-- arguments and result; only the last_on it gives for a report that would
-- have stood to a closed day changes, to the school's open day before it. Nothing stored changes: production holds no school.
--
-- The reverse is supabase/reverse/20261124190000_emergency_report_stands_to_open_day.sql.

set lock_timeout = '10s';

-- As 20261121210000 made it, but the last day a report stands for is always
-- a day the school was open.
create or replace function public.leave_emergency_reports(p_absences uuid[])
returns table (absence_id uuid, period_ids uuid[], stands boolean, last_on date, came_back boolean)
language sql stable security definer set search_path = '' as $$
  select a.id, a.period_ids, x.last_on is not null, x.last_on, a.withdrawn_at is not null
  from public.leave_emergencies e
  join public.staff_absences a on a.id = e.absence_id and a.school_id = e.school_id
  cross join lateral (select (a.withdrawn_at at time zone 'Asia/Kolkata') as back_at) w
  -- The last calendar day the report reaches, as 20261121210000 worked it out.
  cross join lateral (
    select case
      when a.withdrawn_at is null or w.back_at::date > a.ends_on then a.ends_on
      when w.back_at::date < a.starts_on then null
      when case
             when exists (
               select 1 from public.timetable_periods tp
               join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
               where tp.school_id = a.school_id and w.back_at::date between s.starts_on and s.ends_on
             ) then exists (
               select 1 from public.timetable_periods tp
               join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
               where tp.school_id = a.school_id and w.back_at::date between s.starts_on and s.ends_on
                 and (a.period_ids is null or tp.id = any (a.period_ids))
                 and w.back_at::date + tp.starts_at <= w.back_at
             )
             else w.back_at::date + time '08:00' <= w.back_at
           end then w.back_at::date
      when w.back_at::date > a.starts_on then w.back_at::date - 1
    end as through
  ) r
  -- The last day it stands for is the school's last open day up to then,
  -- never a closed one; none, and it no longer stands (#1040).
  cross join lateral (
    select max(g::date) as last_on
    from generate_series(a.starts_on::timestamp, r.through::timestamp, interval '1 day') g
    where public.school_open_on(a.school_id, g::date)
  ) x
  where e.absence_id = any (p_absences)
    and (
      e.staff_id = public.my_staff_id(e.school_id)
      or public.is_admin(e.school_id)
      or e.school_id in (select public.schools_i_principal())
      or e.staff_id in (select public.staff_i_approve_leave())
    );
$$;
revoke execute on function public.leave_emergency_reports(uuid[]) from public, anon;
grant execute on function public.leave_emergency_reports(uuid[]) to authenticated;
comment on function public.leave_emergency_reports(uuid[]) is
  'For same-day emergencies the caller may read (herself, whoever approves her leave today, the principal, the admin): the periods each report was for, the last day it still stands for and whether she came back from it, so whoever decides a day reads every report of it (#919). The last day is always one the school was open (#1040).';
