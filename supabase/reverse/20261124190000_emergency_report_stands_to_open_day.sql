-- Reverse of migration 20261124190000_emergency_report_stands_to_open_day.sql:
-- a report taken back before a day's first period again stands to the
-- calendar day before, as 20261121210000 left it (#1040).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the function only reads. A report taken
-- back the morning after a closed day again says it stood to the closed day.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other.

set lock_timeout = '10s';

-- leave_emergency_reports() as 20261121210000 left it.
create or replace function public.leave_emergency_reports(p_absences uuid[])
returns table (absence_id uuid, period_ids uuid[], stands boolean, last_on date, came_back boolean)
language sql stable security definer set search_path = '' as $$
  select a.id, a.period_ids, x.last_on is not null, x.last_on, a.withdrawn_at is not null
  from public.leave_emergencies e
  join public.staff_absences a on a.id = e.absence_id and a.school_id = e.school_id
  cross join lateral (select (a.withdrawn_at at time zone 'Asia/Kolkata') as back_at) w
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
    end as last_on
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
  'For same-day emergencies the caller may read (herself, whoever approves her leave today, the principal, the admin): the periods each report was for, the last day it still stands for and whether she came back from it, so whoever decides a day reads every report of it (#919).';
