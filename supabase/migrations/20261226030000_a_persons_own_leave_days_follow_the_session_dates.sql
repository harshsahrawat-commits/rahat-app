-- A person's own leave days stay with their leave year when the session's
-- dates are recorded or changed (#1718).
--
-- WHY THIS EXISTS. leave_staff_days keeps one person's days, and the days they
-- took before Rahat, against the first day of a leave year. Before the next
-- session is recorded that day is worked out from the last one (20261225160000).
-- Mrs Rao (admin) saves 9 Casual days for Mrs Sharma (teacher) for the year
-- from 10 June 2027, then records 2027-28 from 14 June: no leave year begins
-- on 10 June any more, so the 9 days were ignored and Mrs Sharma had the
-- usual 12.
--
-- WHAT IT DOES.
--   1. leave_staff_days.saved_for keeps the first day a row was saved for once
--      the sessions have moved it; empty while it stands where it was saved.
--   2. leave_year_standing_for(school, day) is the leave year that stands for
--      the one that began on a day: the one beginning that day, or else the
--      one holding its middle, six months on. Not the one holding the day
--      itself: 10 June 2027 now belongs to 2026-27. When the admin's own
--      choice of leave year (leave_year_rules) begins before that middle, the
--      last day before the choice is asked instead, so last year's days never
--      land in the year the choice made.
--   3. leave_staff_days_follow_years(school) puts every row of the school on
--      the year standing for the day it was SAVED for, worked out afresh each
--      time, so a mistyped date that is corrected brings the days back. When
--      two rows' years have become one, the row saved nearest its first day
--      counts and the other waits on its own day, counted nowhere, until the
--      years part again. It runs whenever sessions are added, changed or
--      removed, and once now for every school.
--      Days saved for a changed leave year that still waits go with that change
--      first (leave_year_change_follows_session(), 20261225160000), and stay there.
--   4. set_leave_staff_days(): what the admin saves is saved for the year as
--      it stands, and the save takes the school's row first, so one made while
--      a session is being recorded can't miss it. Otherwise word for word what
--      it was (20261117060000).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Same function, same inputs, answers
-- and hints; the new column is only read here.
--
-- REVERSE: supabase/reverse/20261226030000_a_persons_own_leave_days_follow_the_session_dates.sql.

set lock_timeout = '10s';

alter table public.leave_staff_days add column saved_for date;
comment on column public.leave_staff_days.saved_for is
  'The leave year''s first day these days were saved for, once a change of the session''s dates has moved them; empty while they stand where they were saved (#1718).';

create function public.leave_year_standing_for(p_school uuid, p_starts date) returns date
language sql stable security definer set search_path = '' as $$
  select case when public.leave_year_start(p_school, p_starts) = p_starts then p_starts
              else public.leave_year_start(p_school, coalesce(
                (select min(r.from_day) - 1 from public.leave_year_rules r
                  where r.school_id = p_school and r.from_day > p_starts
                    and r.from_day <= (p_starts + interval '6 months')::date),
                (p_starts + interval '6 months')::date)) end;
$$;
revoke execute on function public.leave_year_standing_for(uuid, date) from public, anon, authenticated, service_role;
comment on function public.leave_year_standing_for(uuid, date) is
  'The first day of the leave year that stands now for the one that began on a day (#1718). Called only by leave_staff_days_follow_years().';

create function public.leave_staff_days_follow_years(p_school uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_moves jsonb;
begin
  with saved as (
    select sd.id, sd.staff_id, sd.leave_type_id, sd.year_starts_on, coalesce(sd.saved_for, sd.year_starts_on) as saved_for
      from public.leave_staff_days sd where sd.school_id = p_school
  ), standing as (
    select d.saved_for, public.leave_year_standing_for(p_school, d.saved_for) as starts
      from (select distinct s.saved_for from saved s) d
  ), placed as (
    select s.*, case when row_number() over (partition by s.staff_id, s.leave_type_id, y.starts
                                             order by abs(s.saved_for - y.starts), s.saved_for) = 1
                     then y.starts else s.saved_for end as goes_to
      from saved s join standing y on y.saved_for = s.saved_for
  )
  select jsonb_agg(jsonb_build_object('id', p.id, 'goes_to', p.goes_to, 'saved_for', p.saved_for)) into v_moves
    from placed p where p.goes_to <> p.year_starts_on;
  if v_moves is null then
    return;
  end if;
  -- Aside first, then to their year: one row's new day can be another's old one.
  update public.leave_staff_days sd set year_starts_on = (sd.year_starts_on - interval '1000 years')::date
   where sd.id in (select (m ->> 'id')::uuid from jsonb_array_elements(v_moves) m);
  update public.leave_staff_days sd
     set year_starts_on = (m ->> 'goes_to')::date,
         saved_for = nullif((m ->> 'saved_for')::date, (m ->> 'goes_to')::date)
    from jsonb_array_elements(v_moves) m
   where sd.id = (m ->> 'id')::uuid;
end;
$$;
revoke execute on function public.leave_staff_days_follow_years(uuid) from public, anon, authenticated, service_role;
comment on function public.leave_staff_days_follow_years(uuid) is
  'Puts every person''s own leave days on the leave year standing for the one they were saved for; of two on one year the nearest counts, the other waits (#1718). Called only by academic_sessions_leave_days_follow().';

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
  -- The school's row, as academic_sessions_guard() takes it (#1718): a session
  -- being recorded at this moment is in place before the year is checked.
  perform 1 from public.schools where id = p_school for no key update;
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
                updated_at = now(), updated_by = excluded.updated_by, saved_for = null;
end;
$$;
comment on function public.set_leave_staff_days(uuid, uuid, uuid, date, numeric, numeric) is
  'The admin sets one person''s days of one yearly type for a leave year, and the days they took before the school used Rahat, saved for the year as it stands now (#1718).';

create function public.academic_sessions_leave_days_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  -- A school being deleted takes its rows with it. The school's row is taken
  -- first, so a save under way (set_leave_staff_days()) is in place and seen.
  for v_school in
    select s.id from public.schools s where s.id in (select c.school_id from changed c) order by s.id for no key update
  loop
    perform public.leave_staff_days_follow_years(v_school);
  end loop;
  return null;
end;
$$;
revoke execute on function public.academic_sessions_leave_days_follow() from public, anon, authenticated, service_role;
comment on function public.academic_sessions_leave_days_follow() is
  'After sessions are added, changed or removed, the school''s saved leave days follow the leave years they now make (#1718).';

-- One for each kind of change: a trigger that sees the changed rows together
-- can have only one. Together, so two sessions changed at once are both in
-- place before any day is moved.
create trigger academic_sessions_added_leave_days_follow
  after insert on public.academic_sessions
  referencing new table as changed
  for each statement execute function public.academic_sessions_leave_days_follow();
create trigger academic_sessions_changed_leave_days_follow
  after update on public.academic_sessions
  referencing new table as changed
  for each statement execute function public.academic_sessions_leave_days_follow();
create trigger academic_sessions_removed_leave_days_follow
  after delete on public.academic_sessions
  referencing old table as changed
  for each statement execute function public.academic_sessions_leave_days_follow();

select public.leave_staff_days_follow_years(s.id) from public.schools s;
