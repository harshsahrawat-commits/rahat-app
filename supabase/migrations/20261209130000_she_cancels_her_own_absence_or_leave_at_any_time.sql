-- She can always take back her own absence or end her own leave, also once a
-- substitute is confirmed (audit F-177; Harsh, 5 and 8 December 2026).
--
-- WHY THIS EXISTS. Mrs Sharma is marked absent for Monday, and Mr Arun is
-- confirmed to take 3-A's Maths in Period 2. On Sunday she feels better.
-- Until now Rahat refused her: "I can come after all" worked only while no
-- substitution was confirmed (absence_has_cover), and once one was she could
-- not end or cancel her own leave either (leave_has_cover); she had to find
-- whoever arranged it. Harsh decided she can always do it herself, and so can
-- whoever approves her leave; her lessons are hers again and each substitute
-- is told, as "Change last day" ahead of time already does.
--
-- WHAT IT DOES. Two functions, each as its last migration made it, without
-- the one refusal:
--   1 withdraw_absence() (20261117060000): her own absence, as she said it or
--     as whoever arranges her substitutions marked it, is hers to take back at
--     any time. Its substitutions of periods still to come are called off as
--     before ('absence_withdrawn'), which tells each substitute she is back.
--   2 leave_end_check() (20261121090000): she cancels or ends her own leave
--     at any time, as her approver could. Only she or whoever approves her
--     leave ends it (leave_not_yours), and a sick day still ends only when she
--     says she is back (leave_sick_day).
-- Nothing changes shape, and the deployed app still words both old hints, so
-- this is safe before its code.
--
-- Its reverse is supabase/reverse/20261209130000_she_cancels_her_own_absence_or_leave_at_any_time.sql.

set lock_timeout = '10s';

-- ─── 1 her own absence, taken back at any time ──────────────────────────────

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
  elsif v_a.staff_id <> v_me
     and not public.arranges_for_staff(v_a.school_id, v_a.staff_id, greatest(v_a.starts_on, v_today), v_a.ends_on) then
    raise exception 'you do not arrange this teacher''s cover'
      using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
  end if;

  -- Her lessons still to come are hers again: their substitutions go, and
  -- each substitute is told she is back (the Substitution page's news).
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
  'She is back from now: by herself, or by whoever arranges her cover, at any time, cancelling the covers still to come, whose substitutes are told (audit F-177). Covers already taught stay and count. An absence her approved leave made is withdrawn only by herself or whoever approves her leave, as ending the leave (leave_end_check()).';

-- ─── 2 her own leave, ended or cancelled at any time ────────────────────────

-- Whether p_me may cancel or end leave p_id: she herself, or whoever approves
-- her leave today. Called by cancel_leave(), leave_back_today() and
-- withdraw_absence(), which call off the substitutions still to come.
create or replace function public.leave_end_check(p_id uuid, p_me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_l public.staff_leaves;
begin
  select l.* into v_l from public.staff_leaves l where l.id = p_id;
  if v_l.staff_id <> p_me and p_me not in (select public.leave_approvers(v_l.school_id, v_l.staff_id, v_today)) then
    raise exception 'only she or whoever approves her leave ends it'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.source = 'emergency' then
    raise exception 'a sick day ends when she says she is back'
      using errcode = 'check_violation', hint = 'leave_sick_day';
  end if;
end;
$$;

revoke execute on function public.leave_end_check(uuid, uuid) from public, anon, authenticated, service_role;
