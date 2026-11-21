-- Reverse of migration 20261121090000_emergency_leave.sql: puts back
-- report_absence(), leave_settle_sick_days() and leave_end_check() as
-- 20261115060000 and 20261117060000 made them, and removes
-- decide_emergency_pay(), the table leave_emergencies and the reason
-- family_emergency.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every same-day emergency's words and every paid or
-- without-pay answer (the rows of leave_emergencies). Days an approver made
-- leave without pay stay leave without pay. An absence with the reason
-- family_emergency becomes other. The principal can again not end her own
-- leave once someone else has arranged her cover (#895).

set lock_timeout = '10s';

-- ─── 6 and 5: the leave functions as 20261117060000 made them ───────────────

create or replace function public.leave_end_check(p_id uuid, p_me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_l public.staff_leaves;
  v_approver boolean;
begin
  select l.* into v_l from public.staff_leaves l where l.id = p_id;
  v_approver := p_me in (select public.leave_approvers(v_l.school_id, v_l.staff_id, v_today));
  if v_l.staff_id <> p_me and not v_approver then
    raise exception 'only she or whoever approves her leave ends it'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.source = 'emergency' then
    raise exception 'a sick day ends when she says she is back'
      using errcode = 'check_violation', hint = 'leave_sick_day';
  end if;
  if not v_approver and v_l.absence_id is not null
     and exists (
       select 1 from public.substitutions s
       join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
       join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
       where s.absence_id = v_l.absence_id and s.cancelled_at is null
         and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata')
     )
     and not public.arranges_for_staff(v_l.school_id, v_l.staff_id, greatest(v_l.starts_on, v_today), v_l.ends_on) then
    raise exception 'cover is already arranged; ask whoever approves your leave'
      using errcode = 'check_violation', hint = 'leave_has_cover';
  end if;
end;
$$;
revoke execute on function public.leave_end_check(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.leave_settle_sick_days(p_absence uuid, p_from date, p_to date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_a record;
  v_day date;
  v_target numeric;
  v_counted numeric;
  v_need numeric;
  v_half text;
  v_type uuid;
  v_unpaid uuid;
  v_run_type uuid;
  v_run_half text;
  v_run_start date;
  v_run_end date;
  v_left_of jsonb := '{}';
  v_key text;
  v_yr date;
  v_left numeric;
  v_t record;
  v_r record;
begin
  select a.* into v_a from public.staff_absences a where a.id = p_absence;
  select t.id into v_unpaid from public.leave_types t
  where t.school_id = v_a.school_id and t.built_in_key = 'without_pay';

  -- Too much first, so what is left of each type below counts it.
  v_day := p_from;
  while v_day <= p_to loop
    if public.school_open_on(v_a.school_id, v_day) then
      v_target := public.leave_sick_day_target(v_a.school_id, v_a.staff_id, v_day);
      select coalesce(sum(c.amount), 0.0) into v_counted
      from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_day, v_day) c
      join public.staff_leaves l on l.id = c.leave_id
      where l.source = 'emergency';
      for v_r in
        select l.id, c.amount
        from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_day, v_day) c
        join public.staff_leaves l on l.id = c.leave_id
        where l.source = 'emergency' and l.starts_on = l.ends_on
        order by (l.absence_id is not distinct from p_absence) desc, l.applied_at desc, l.id desc
      loop
        exit when v_counted <= v_target;
        update public.staff_leaves
           set state = 'cancelled', ended_at = now(), ended_by = coalesce(v_a.withdrawn_by, v_a.reported_by)
         where id = v_r.id;
        v_counted := v_counted - v_r.amount;
      end loop;
    end if;
    v_day := v_day + 1;
  end loop;

  v_day := p_from;
  while v_day <= p_to loop
    if public.school_open_on(v_a.school_id, v_day) then
      v_type := null;
      select greatest(0.0, public.leave_sick_day_target(v_a.school_id, v_a.staff_id, v_day) - coalesce(sum(c.amount), 0.0))
        into v_need
      from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_day, v_day) c
      join public.staff_leaves l on l.id = c.leave_id
      where l.source = 'emergency';
      v_half := case when v_need < 1.0 then 'periods' end;
      if v_need > 0 then
        v_yr := public.leave_year_start(v_a.school_id, v_day);
        for v_t in
          select t.id, coalesce(sd.days, t.days) as allowed, coalesce(sd.taken_before, 0) as before
          from public.leave_types t
          left join public.leave_staff_days sd
            on sd.leave_type_id = t.id and sd.staff_id = v_a.staff_id and sd.year_starts_on = v_yr
          where t.school_id = v_a.school_id and t.emergency_order is not null and t.retired_at is null
          order by t.emergency_order
        loop
          -- What is left of a type in a leave year, counted once and then kept
          -- as these days are taken from it.
          v_key := v_t.id::text || ':' || v_yr::text;
          if not v_left_of ? v_key then
            select v_t.allowed - v_t.before - coalesce(sum(c.amount), 0) into v_left
            from public.leave_counted_days(v_a.school_id, v_a.staff_id, v_yr, public.leave_year_end(v_a.school_id, v_yr)) c
            where c.leave_type_id = v_t.id;
            v_left_of := v_left_of || jsonb_build_object(v_key, v_left);
          end if;
          v_left := (v_left_of ->> v_key)::numeric;
          if v_left >= v_need then
            v_type := v_t.id;
            v_left_of := v_left_of || jsonb_build_object(v_key, v_left - v_need);
            exit;
          end if;
        end loop;
        v_type := coalesce(v_type, v_unpaid);
      end if;
      -- Whole days in a row from one type make one leave; half a day is a
      -- leave of its own, and a day that needs nothing ends the run.
      if v_type is not null and v_run_start is not null and v_run_type = v_type
         and v_half is null and v_run_half is null then
        v_run_end := v_day;
      else
        if v_run_start is not null then
          insert into public.staff_leaves
            (school_id, staff_id, leave_type_id, starts_on, ends_on, half, source, state,
             applied_by, decided_at, absence_id, request_key)
          values
            (v_a.school_id, v_a.staff_id, v_run_type, v_run_start, v_run_end,
             v_run_half, 'emergency', 'approved',
             v_a.reported_by, now(), v_a.id, gen_random_uuid());
        end if;
        v_run_type := v_type;
        v_run_half := v_half;
        v_run_start := case when v_type is null then null else v_day end;
        v_run_end := v_run_start;
      end if;
    end if;
    v_day := v_day + 1;
  end loop;
  if v_run_start is not null then
    insert into public.staff_leaves
      (school_id, staff_id, leave_type_id, starts_on, ends_on, half, source, state,
       applied_by, decided_at, absence_id, request_key)
    values
      (v_a.school_id, v_a.staff_id, v_run_type, v_run_start, v_run_end,
       v_run_half, 'emergency', 'approved',
       v_a.reported_by, now(), v_a.id, gen_random_uuid());
  end if;
end;
$$;
revoke execute on function public.leave_settle_sick_days(uuid, date, date) from public, anon, authenticated, service_role;

-- ─── 4 ──────────────────────────────────────────────────────────────────────

drop function public.decide_emergency_pay(uuid, boolean);

-- ─── 3 report_absence() as 20261115060000 made it ───────────────────────────

drop function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid, text);

-- A member of staff says she can't come, or whoever arranges her cover marks
-- her absent: today up to 14 days ahead, for a run of up to 31 days, or some
-- periods of one day. A second press of the same form returns the same row.
create or replace function public.report_absence(
  p_school uuid,
  p_staff uuid,
  p_starts date,
  p_ends date,
  p_periods uuid[],
  p_reason text,
  p_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_id uuid;
  v_source text;
  v_staff record;
  v_periods uuid[];
begin
  if v_me is null then
    raise exception 'only the school''s staff say who is away'
      using errcode = 'insufficient_privilege', hint = 'absence_not_staff';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;
  select a.id into v_id from public.staff_absences a
  where a.school_id = p_school and a.request_key = p_key;
  if found then
    return v_id;
  end if;

  if p_starts is null or p_ends is null
     or p_starts < v_today or p_starts > v_today + 14
     or p_ends < p_starts or p_ends > p_starts + 30 then
    raise exception 'an absence starts today or within 14 days, and lasts at most 31 days'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;

  select st.id, st.role, st.left_on into v_staff
  from public.staff st where st.id = p_staff and st.school_id = p_school;
  if not found or v_staff.role = 'admin' then
    raise exception 'not a member of this school''s staff'
      using errcode = 'check_violation', hint = 'absence_not_staff';
  end if;

  if p_staff = v_me then
    v_source := 'self';
  elsif public.arranges_for_staff(p_school, p_staff, p_starts, p_ends) then
    v_source := 'in_charge';
  else
    raise exception 'you do not arrange this teacher''s cover'
      using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
  end if;

  if v_staff.left_on is not null and v_staff.left_on < p_ends then
    raise exception 'the teacher has left the school by then'
      using errcode = 'check_violation', hint = 'absence_after_leaving';
  end if;

  if p_periods is not null then
    v_periods := array(select distinct x from unnest(p_periods) as x where x is not null order by 1);
    if p_starts <> p_ends
       or cardinality(v_periods) = 0
       or cardinality(v_periods) <> cardinality(p_periods)
       or exists (
         select 1 from unnest(v_periods) as x
         where not exists (
           select 1 from public.timetable_periods tp
           join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
           where tp.id = x and tp.school_id = p_school
             and p_starts between s.starts_on and s.ends_on
         )
       ) then
      raise exception 'some periods are chosen for one day only, each once, from that day''s bell times'
        using errcode = 'check_violation', hint = 'absence_periods';
    end if;
  end if;

  if p_reason is not null and p_reason not in ('unwell', 'personal', 'training', 'school_duty', 'other') then
    raise exception 'not a reason Rahat knows'
      using errcode = 'check_violation', hint = 'absence_reason';
  end if;

  -- Two reports at once for one person wait for each other; a second press
  -- that waited finds the first one's row.
  perform 1 from public.staff st where st.id = p_staff for no key update;
  select a.id into v_id from public.staff_absences a
  where a.school_id = p_school and a.request_key = p_key;
  if found then
    return v_id;
  end if;
  if exists (
    select 1 from public.staff_absences a
    where a.staff_id = p_staff and a.school_id = p_school and a.withdrawn_at is null
      and daterange(a.starts_on, a.ends_on, '[]') && daterange(p_starts, p_ends, '[]')
      and (a.period_ids is null or v_periods is null or a.period_ids && v_periods)
  ) then
    raise exception 'already away on some of those days or periods'
      using errcode = 'check_violation', hint = 'absence_already';
  end if;

  insert into public.staff_absences
    (school_id, staff_id, starts_on, ends_on, period_ids, reason, source, reported_by, request_key)
  values
    (p_school, p_staff, p_starts, p_ends, v_periods, p_reason, v_source, v_me, p_key)
  returning id into v_id;

  -- Whoever is away covers nothing then: their covers still to come in the
  -- absence are called off, and those classes need cover again.
  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'substitute_away'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.school_id = p_school and s.staff_id = p_staff and s.cancelled_at is null
     and s.on_date between p_starts and p_ends
     and (v_periods is null or l.period_id = any (v_periods))
     and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata');
  return v_id;
end;
$$;
revoke execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid) from public, anon;
grant execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid) to authenticated;
comment on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid) is
  'Records that a member of staff is away: she herself, or whoever arranges cover for her lessons (decision 4a). Today up to 14 days ahead, up to 31 days, or some periods of one day; a reason from a short list. A second press with the same key returns the same absence.';

-- ─── 2 ──────────────────────────────────────────────────────────────────────

drop table public.leave_emergencies;

-- ─── 1 ──────────────────────────────────────────────────────────────────────

update public.staff_absences set reason = 'other' where reason = 'family_emergency';
alter table public.staff_absences drop constraint staff_absences_reason_check;
alter table public.staff_absences add constraint staff_absences_reason_check
  check (reason is null or reason in ('unwell', 'personal', 'training', 'school_duty', 'other'));
