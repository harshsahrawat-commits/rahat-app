-- "Change my last day": she reports back through Rahat ahead of time
-- (staff leave, docs/leave.md, "Coming back early"; the owner, 21 November
-- 2026).
--
-- WHY THIS EXISTS. Mrs Sharma's maternity leave runs to 31 March, and in
-- January she knows she will be back on Monday 15 February. Until now Rahat
-- had no way to hear that before the day itself: "Back today" works only on
-- the morning she walks in, so her colleagues kept her classes on their
-- timetables until then and the Arrangement in-charge kept arranging
-- substitutions for weeks she would be at school. The owner decided: "she
-- has to report back through rahat (add an option to edit one's leave and
-- hence making the school and rahat aware about it)". So she, or whoever
-- approves her leave for her, names an earlier last day, and that one change
-- does the rest. The first half (20261122010000) made an early ending give
-- back what Apply handed over; this is the second half.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes shape.
--   1 staff_absences records that its last day was brought forward: the last
--     day it had, when, and by whom, so whoever arranges her substitutions
--     (who reads absences, never her leave) can be told.
--   2 change_leave_last_day(leave, last day): by her or whoever approves her
--     leave, for an approved leave that is not an emergency, an earlier last
--     day from today on. The leave is back the day after (staff_leaves.back_on,
--     which every count and list already reads, also for a day still to
--     come); its absence ends that day; substitutions arranged for her
--     lessons after it are called off; and what Apply handed over comes back
--     from the day after (leave_plan_end()). Said ahead, it is never refused
--     because substitutions are arranged: they are for days she will be at
--     school, and each substitute is told. A longer leave is a new
--     application, not this.
--   3 cancel_leave(), leave_back_today() and the trigger that ends a leave
--     when its absence is taken back accept a leave whose day back is still
--     to come: she may still cancel it before it starts, or be back sooner.
--   4 The notes on staff_leaves, staff_absences and substitutions, which
--     name every function that writes them, name change_leave_last_day().
--     It is also the second caller of leave_plan_end(), beside the trigger.
--
-- Its reverse is supabase/reverse/20261122020000_change_leave_last_day.sql.

-- ─── 1 an absence whose last day was brought forward ────────────────────────

alter table public.staff_absences
  -- The last day it had before it was first brought forward, when it was last
  -- brought forward and by whom. All null for an absence nobody shortened.
  add column ends_on_was date,
  add column shortened_at timestamptz,
  add column shortened_by uuid,
  add constraint staff_absences_shortened_by_fkey foreign key (shortened_by, school_id) references public.staff (id, school_id),
  add constraint staff_absences_shortened_check check (
    (ends_on_was is null) = (shortened_at is null) and (shortened_at is null) = (shortened_by is null)
    and (ends_on_was is null or ends_on_was > ends_on)
  );
create index staff_absences_shortened_by_idx on public.staff_absences (shortened_by, school_id);

-- ─── 2 she names an earlier last day ────────────────────────────────────────

-- An approved leave's last day is brought forward to p_last_on, by her or
-- whoever approves her leave today: a day from today on, on or after its
-- first day and before the last day it counts now. A second press for the
-- same day changes nothing. An emergency ends when she says she is back
-- (withdraw_absence()), and a leave not yet approved is taken back and
-- applied for again.
create or replace function public.change_leave_last_day(p_leave uuid, p_last_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l public.staff_leaves;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_last date;
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  if v_l.staff_id <> v_me and v_me not in (select public.leave_approvers(v_l.school_id, v_l.staff_id, v_today)) then
    raise exception 'only she or whoever approves her leave changes it'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if v_l.source = 'emergency' then
    raise exception 'a sick day ends when she says she is back'
      using errcode = 'check_violation', hint = 'leave_sick_day';
  end if;
  if v_l.state <> 'approved' then
    raise exception 'only an approved leave has its last day changed'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  if p_last_on is not null and v_l.back_on = p_last_on + 1 then
    return;
  end if;
  v_last := least(v_l.ends_on, coalesce(v_l.back_on - 1, v_l.ends_on));
  if p_last_on is null or p_last_on >= v_last then
    raise exception 'the new last day is before the leave''s last day; a longer leave is a new application'
      using errcode = 'check_violation', hint = 'leave_last_day';
  end if;
  if p_last_on < v_l.starts_on or p_last_on < v_today then
    raise exception 'the new last day is today or later, and on or after the leave''s first day'
      using errcode = 'check_violation', hint = 'leave_last_day_past';
  end if;

  update public.staff_leaves
     set back_on = p_last_on + 1, ended_at = now(), ended_by = v_me
   where id = v_l.id;

  if v_l.absence_id is not null then
    perform 1 from public.staff_absences a where a.id = v_l.absence_id for update;
    -- She is at school those days: the substitutions arranged for them go,
    -- and each substitute is told she is back.
    update public.substitutions s
       set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'absence_withdrawn'
     where s.absence_id = v_l.absence_id and s.school_id = v_l.school_id and s.cancelled_at is null
       and s.on_date > p_last_on;
    update public.staff_absences a
       set ends_on = p_last_on, ends_on_was = coalesce(a.ends_on_was, a.ends_on), shortened_at = now(), shortened_by = v_me
     where a.id = v_l.absence_id and a.withdrawn_at is null and a.ends_on > p_last_on;
    -- What Apply handed over is hers again from the day after.
    perform public.leave_plan_end(v_l.absence_id, p_last_on + 1, v_me);
  end if;
end;
$$;
revoke execute on function public.change_leave_last_day(uuid, date) from public, anon;
grant execute on function public.change_leave_last_day(uuid, date) to authenticated;

-- ─── 3 a leave whose day back is still to come still ends as before ─────────

-- As 20261117060000 made it, but for one thing: a leave cancelled before it
-- starts drops the day she was to be back, which only an approved leave
-- carries (staff_leaves_back_check).
create or replace function public.cancel_leave(p_leave uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  perform public.leave_end_check(v_l.id, v_me);
  if v_l.state = 'cancelled' then
    return;
  end if;
  if v_l.state <> 'approved' then
    raise exception 'only an approved leave is cancelled'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  if v_l.starts_on <= v_today then
    raise exception 'it has started; say she is back instead'
      using errcode = 'check_violation', hint = 'leave_started';
  end if;
  update public.staff_leaves
     set state = 'cancelled', back_on = null, ended_at = now(), ended_by = v_me
   where id = v_l.id;
  perform public.leave_end_absence(v_l.absence_id, v_me);
end;
$$;

revoke execute on function public.cancel_leave(uuid) from public, anon;
grant execute on function public.cancel_leave(uuid) to authenticated;

-- As 20261117060000 made it, but for one thing: a leave whose day back is
-- still to come is still running, so she may be back today, sooner than she
-- said; its last day is then the day before the day she had named.
create or replace function public.leave_back_today(p_leave uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_back date;
  v_last date;
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  perform public.leave_end_check(v_l.id, v_me);
  -- A day she is back that is still to come (change_leave_last_day()) leaves
  -- the leave running until then.
  if v_l.state <> 'approved' or (v_l.back_on is not null and v_l.back_on <= v_today) then
    raise exception 'only an approved leave still running ends early'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  v_last := least(v_l.ends_on, coalesce(v_l.back_on - 1, v_l.ends_on));
  if v_l.starts_on > v_today then
    raise exception 'it has not started; cancel it instead'
      using errcode = 'check_violation', hint = 'leave_not_started';
  end if;
  if v_last < v_today then
    raise exception 'that leave is over'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  v_back := v_today + case when public.school_day_begun(v_l.school_id, now()) then 1 else 0 end;
  if v_l.starts_on >= v_back then
    update public.staff_leaves
       set state = 'cancelled', back_on = null, ended_at = now(), ended_by = v_me
     where id = v_l.id;
  elsif v_last >= v_back then
    update public.staff_leaves
       set back_on = v_back, ended_at = now(), ended_by = v_me
     where id = v_l.id;
  end if;
  perform public.leave_end_absence(v_l.absence_id, v_me);
end;
$$;

revoke execute on function public.leave_back_today(uuid) from public, anon;
grant execute on function public.leave_back_today(uuid) to authenticated;

-- As 20261122010000 made it, but for one thing: an absence taken back ends
-- its leave also when the leave's day back was still to come.
create or replace function public.staff_absences_end_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date;
  v_back date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date
    + case when public.school_day_begun(new.school_id, new.withdrawn_at) then 1 else 0 end;
begin
  update public.staff_leaves
     set state = 'cancelled', back_on = null, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and (back_on is null or back_on > v_back) and starts_on >= v_back;
  update public.staff_leaves
     set back_on = v_back, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and (back_on is null or back_on > v_back) and starts_on < v_back and ends_on >= v_back;

  update public.staff_leaves
     set state = 'cancelled', ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source = 'emergency'
     and state = 'approved' and back_on is null and starts_on < ends_on and starts_on >= v_day;
  update public.staff_leaves
     set back_on = v_day, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source = 'emergency'
     and state = 'approved' and back_on is null and starts_on < v_day and ends_on >= v_day;
  if v_day <= new.ends_on
     and (new.source = 'leave'
          or (new.source in ('self', 'in_charge') and coalesce(new.reason, '') not in ('training', 'school_duty')
              and new.starts_on <= (new.created_at at time zone 'Asia/Kolkata')::date)) then
    perform public.leave_settle_sick_days(new.id, greatest(new.starts_on, v_day), new.ends_on);
  end if;
  -- What Apply handed over for her leave is hers again from the day she is
  -- back (leave_plan_end()).
  if new.source = 'leave' then
    perform public.leave_plan_end(new.id, v_back, coalesce(new.withdrawn_by, new.reported_by));
  end if;
  return null;
end;
$$;

revoke execute on function public.staff_absences_end_leave() from public, anon, authenticated, service_role;

-- ─── 4 the tables' own notes name the new writer ────────────────────────────

comment on table public.staff_leaves is
  'One leave of one member of staff (docs/leave.md; the owner, 17 November 2026): applied for and approved or declined by whoever approves her leave, made by a sick day by itself, or recorded by an approver. Read by herself, her approvers, the principal and the admin; colleagues read names and dates through staff_on_leave(). Written only through apply_leave(), withdraw_leave(), decide_leave(), cancel_leave(), leave_back_today(), change_leave_last_day() and the triggers on staff_absences. Its last day stays as approved: back_on, her first day back, also for a day still to come, ends what it counts. Nothing is deleted.';
comment on table public.staff_absences is
  'A member of staff away for a day, a run of days or some periods of one day, as she said, as whoever arranges her cover marked it, or as her approved leave made it (docs/timetable.md, docs/leave.md; decision 4a). Read by herself, those who arrange cover in the school, the principal and the admin; written only by report_absence(), withdraw_absence() and the leave functions (apply_leave(), decide_leave(), cancel_leave(), leave_back_today(), change_leave_last_day()). Its last day moves only when her leave''s last day is brought forward, which keeps the last day it first had, when and by whom (ends_on_was, shortened_at, shortened_by).';
comment on table public.substitutions is
  'A cover confirmed for one lesson on one date: a substitute, or supervision (docs/timetable.md; decisions 3a and 7a). The staffroom board: every member of staff reads it. Written only by confirm_cover(), cancel_cover(), withdraw_absence(), apply_long_leave_plan(), leave_plan_end() and change_leave_last_day(); a change cancels the row and adds another, so every cover taught stays on record and counts (decision 8a).';
