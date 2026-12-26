-- Reverse of migration 20261226030000_a_persons_own_leave_days_follow_the_session_dates.sql:
-- a person's own leave days no longer follow the session's dates.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES TO PEOPLE. Days saved for a leave year whose first day changes
-- later are ignored again. Days already moved stay where they are: they count
-- there, and would count nowhere on the old day.

set lock_timeout = '10s';

drop trigger academic_sessions_added_leave_days_follow on public.academic_sessions;
drop trigger academic_sessions_changed_leave_days_follow on public.academic_sessions;
drop trigger academic_sessions_removed_leave_days_follow on public.academic_sessions;
drop function public.academic_sessions_leave_days_follow();
drop function public.leave_staff_days_follow_years(uuid);
drop function public.leave_year_standing_for(uuid, date);

create or replace function public.set_leave_staff_days(
  p_school uuid,
  p_staff uuid,
  p_type uuid,
  p_year_starts_on date,
  p_days numeric,
  p_taken_before numeric
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
begin
  if v_me is null or not public.is_admin(p_school) then
    raise exception 'only the admin sets a person''s days'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school and st.role <> 'admin') then
    raise exception 'not a member of this school''s staff'
      using errcode = 'check_violation', hint = 'leave_not_staff';
  end if;
  if not exists (select 1 from public.leave_types t where t.id = p_type and t.school_id = p_school and t.allowance = 'year') then
    raise exception 'not one of the school''s leave types with days a year'
      using errcode = 'check_violation', hint = 'leave_type';
  end if;
  if p_year_starts_on is null or p_year_starts_on <> public.leave_year_start(p_school, p_year_starts_on) then
    raise exception 'a leave year starts on its first day'
      using errcode = 'check_violation', hint = 'leave_year';
  end if;
  if (p_days is not null and (p_days < 0 or p_days > 366 or p_days * 2 <> trunc(p_days * 2)))
     or p_taken_before is null or p_taken_before < 0 or p_taken_before > 366
     or p_taken_before * 2 <> trunc(p_taken_before * 2) then
    raise exception 'days are whole or half, from 0 to 366'
      using errcode = 'check_violation', hint = 'leave_days';
  end if;
  insert into public.leave_staff_days (school_id, staff_id, leave_type_id, year_starts_on, days, taken_before, updated_by)
  values (p_school, p_staff, p_type, p_year_starts_on, p_days, p_taken_before, v_me)
  on conflict (staff_id, leave_type_id, year_starts_on)
  do update set days = excluded.days, taken_before = excluded.taken_before,
                updated_at = now(), updated_by = excluded.updated_by;
end;
$$;
comment on function public.set_leave_staff_days(uuid, uuid, uuid, date, numeric, numeric) is null;

alter table public.leave_staff_days drop column saved_for;
