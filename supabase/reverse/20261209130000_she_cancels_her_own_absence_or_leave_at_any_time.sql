-- Reverse of the migration of the same name: withdraw_absence() as
-- 20261117060000 made it and leave_end_check() as 20261121090000 made it,
-- with the refusals absence_has_cover and leave_has_cover back. An absence
-- or leave already ended while this migration stood stays ended, and its
-- substitutions stay called off.

set lock_timeout = '10s';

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
  v_leave uuid;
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

  if v_a.source = 'leave' then
    select l.id into v_leave from public.staff_leaves l
    where l.absence_id = v_a.id and l.school_id = v_a.school_id
    limit 1;
    if v_leave is null then
      raise exception 'you do not arrange this teacher''s cover'
        using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
    end if;
    perform public.leave_end_check(v_leave, v_me);
  else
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
  'She is back from now: by herself while no cover of a later period is arranged, or by whoever arranges her cover at any time, cancelling the covers still to come. Covers already taught stay and count. An absence her approved leave made is withdrawn only by herself or whoever approves her leave, as ending the leave (leave_end_check()).';

create or replace function public.leave_end_check(p_id uuid, p_me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_l public.staff_leaves;
  v_approver boolean;
  v_nobody boolean;
begin
  select l.* into v_l from public.staff_leaves l where l.id = p_id;
  v_approver := p_me in (select public.leave_approvers(v_l.school_id, v_l.staff_id, v_today));
  -- Nobody approves her leave (the principal, while nobody holds Leave
  -- approver over her): she ends it herself at any time (#895).
  v_nobody := not exists (select 1 from public.leave_approvers(v_l.school_id, v_l.staff_id, v_today));
  if v_l.staff_id <> p_me and not v_approver then
    raise exception 'only she or whoever approves her leave ends it'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.source = 'emergency' then
    raise exception 'a sick day ends when she says she is back'
      using errcode = 'check_violation', hint = 'leave_sick_day';
  end if;
  if not v_approver and not v_nobody and v_l.absence_id is not null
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
