-- Reverse of migration 20261117060000_staff_leave.sql: drops the two
-- triggers on staff_absences, every function and the three tables the
-- migration added; puts back staff_absences' two checks and its comment,
-- withdraw_absence() and seed_default_responsibilities() as 20261115060000
-- made them and schools_seed_staff_kinds() as 20261003120000 made it; and
-- removes the Leave approver preset from every school's list with everyone's
-- assignments of it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every leave type a school set, every person's days, every
-- leave applied for, approved, declined or made by a sick day, every Leave
-- approver given, and the absences approved leave made with the covers
-- arranged for them (the narrower checks put back cannot hold those rows).
-- Absences reported as "I can't come today" stay. Only the daily backup
-- brings rows back.

set lock_timeout = '10s';

drop trigger staff_absences_end_leave on public.staff_absences;
drop function public.staff_absences_end_leave();
drop trigger staff_absences_make_leave on public.staff_absences;
drop function public.staff_absences_make_leave();
drop function public.leave_settle_sick_days(uuid, date, date);
drop function public.leave_sick_day_target(uuid, uuid, date);

-- As 20261115060000 made it, so nothing calls leave_end_check(), dropped below.
create or replace function public.withdraw_absence(p_absence uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_arranges boolean;
  v_covered boolean;
begin
  -- The caller is on the absence's school's staff before its row is locked.
  select public.my_staff_id(a.school_id) into v_me from public.staff_absences a where a.id = p_absence;
  if v_me is null then
    raise exception 'no such absence'
      using errcode = 'check_violation', hint = 'absence_unknown';
  end if;
  select a.* into v_a from public.staff_absences a where a.id = p_absence for update;
  if v_a.withdrawn_at is not null then
    return;
  end if;
  if v_a.ends_on < v_today then
    raise exception 'that absence is over'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;

  v_arranges := public.arranges_for_staff(v_a.school_id, v_a.staff_id, greatest(v_a.starts_on, v_today), v_a.ends_on);
  select exists (
    select 1 from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    where s.absence_id = v_a.id and s.cancelled_at is null
      and s.on_date + tp.starts_at > v_now
  ) into v_covered;

  if v_a.staff_id = v_me and not v_arranges then
    if v_covered then
      raise exception 'cover is already arranged; ask whoever arranged it'
        using errcode = 'check_violation', hint = 'absence_has_cover';
    end if;
  elsif not v_arranges then
    raise exception 'you do not arrange this teacher''s cover'
      using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
  end if;

  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'absence_withdrawn'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.absence_id = v_a.id and s.cancelled_at is null
     and s.on_date + tp.starts_at > v_now;

  update public.staff_absences
     set withdrawn_at = now(), withdrawn_by = v_me
   where id = v_a.id;
end;
$$;
revoke execute on function public.withdraw_absence(uuid) from public, anon;
grant execute on function public.withdraw_absence(uuid) to authenticated;
comment on function public.withdraw_absence(uuid) is
  'She is back from now: by herself while no cover of a later period is arranged, or by whoever arranges her cover at any time, cancelling the covers still to come. Covers already taught stay and count.';

drop function public.set_leave_staff_days(uuid, uuid, uuid, date, numeric, numeric);
drop function public.leave_back_today(uuid);
drop function public.cancel_leave(uuid);
drop function public.leave_end_check(uuid, uuid);
drop function public.decide_leave(uuid, boolean, text);
drop function public.withdraw_leave(uuid);
drop function public.apply_leave(uuid, uuid, uuid, date, date, text, text, uuid);
drop function public.leave_end_absence(uuid, uuid);
drop function public.leave_make_absence(uuid, uuid);
drop function public.staff_on_leave(uuid, date, date);
drop function public.leave_without_pay_days(uuid, date);
drop function public.leave_balances(uuid, uuid, date);
drop function public.leave_days(uuid, text, date, date, text);
drop function public.leave_counted_days(uuid, uuid, date, date);

-- The leave rows go before the absences they point at.
drop table public.staff_leaves;
drop function public.staff_i_approve_leave();
drop function public.leave_approvers(uuid, uuid, date);
drop function public.leave_staff_classes(uuid, uuid, date);

-- As 20261115060000 made them, once the rows only leave could write are gone.
delete from public.substitutions s
 using public.staff_absences a
 where a.id = s.absence_id and a.school_id = s.school_id and a.source = 'leave';
delete from public.staff_absences where source = 'leave';
alter table public.staff_absences drop constraint staff_absences_source_check;
alter table public.staff_absences add constraint staff_absences_source_check
  check (source in ('self', 'in_charge'));
alter table public.staff_absences drop constraint staff_absences_dates_check;
alter table public.staff_absences add constraint staff_absences_dates_check
  check (ends_on >= starts_on and ends_on <= starts_on + 30);
comment on table public.staff_absences is
  'A member of staff away for a day, a run of days or some periods of one day, as she said or as whoever arranges her cover marked it (docs/timetable.md; decision 4a). Read by herself, those who arrange cover in the school, the principal and the admin; written only by report_absence() and withdraw_absence(). Leave will feed it later.';

-- As 20261003120000 made it, before the seeding function it calls goes.
create or replace function public.schools_seed_staff_kinds() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_default_staff_kinds(new.id);
  perform public.seed_default_staff_designations(new.id);
  perform public.seed_default_responsibilities(new.id);
  return new;
end;
$$;
revoke execute on function public.schools_seed_staff_kinds() from public, anon, authenticated;

drop table public.leave_staff_days;
drop function public.seed_default_leave_types(uuid);
drop table public.leave_types;

drop function public.school_day_begun(uuid, timestamptz);
drop function public.leave_year_end(uuid, date);
drop function public.leave_year_start(uuid, date);
drop function public.school_open_on(uuid, date);

-- As 20261115060000 made it, and the preset gone from every school.
create or replace function public.seed_default_responsibilities(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.vocab (school_id, domain, code, label, sort_order, meta)
  select s, 'responsibility', r.code, r.label, r.sort_order,
         jsonb_build_object('built_in_key', r.code, 'kind', r.kind_key, 'scope', r.scope)
  from (values
    ('in_charge', 'In charge of a part of the school', 10, 'principal', 'classes'),
    ('examination_in_charge', 'Examination in-charge', 11, 'principal', 'none'),
    ('admissions_in_charge', 'Admissions in-charge', 12, 'principal', 'none'),
    ('discipline_in_charge', 'Discipline in-charge', 13, 'principal', 'none'),
    ('arrangement_in_charge', 'Arrangement in-charge', 14, 'principal', 'classes'),
    ('head_of_department', 'Head of department', 20, 'teacher', 'subject'),
    ('subject_coordinator', 'Subject coordinator', 21, 'teacher', 'subject'),
    ('house_master', 'House master or mistress', 22, 'teacher', 'none'),
    ('club_in_charge', 'Club or activity in-charge', 23, 'teacher', 'none'),
    ('examination_duty', 'Examination duty', 24, 'teacher', 'none'),
    ('section_allotment', 'Section allotment', 25, 'teacher', 'classes')
  ) as r(code, label, sort_order, kind_key, scope)
  on conflict (school_id, domain, code) where school_id is not null do nothing;
$$;
revoke execute on function public.seed_default_responsibilities(uuid) from public, anon, authenticated, service_role;

delete from public.responsibility_assignments where code = 'leave_approver';
delete from public.vocab
 where domain = 'responsibility' and code = 'leave_approver' and school_id is not null
   and meta ->> 'built_in_key' = 'leave_approver';
