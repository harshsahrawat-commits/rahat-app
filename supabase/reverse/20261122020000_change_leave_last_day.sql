-- Reverse of migration 20261122020000_change_leave_last_day.sql: a leave's
-- last day can no longer be brought forward ahead of time, and an absence no
-- longer records that it was.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. For each absence that was shortened: the last day it had
-- before, when it was shortened and by whom. The leaves and absences
-- themselves stay as they are, shortened or not. A leave whose day back is
-- still to come stays so, and counts and lists as before; but until that
-- day "Back today" and cancelling refuse it again, as they did before this
-- migration.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after the code that calls change_leave_last_day() or
-- reads the new columns of staff_absences is gone from the deployed app.

set lock_timeout = '10s';

-- ─── 4: the tables' own notes as they were ──────────────────────────────────

comment on table public.staff_leaves is
  'One leave of one member of staff (docs/leave.md; the owner, 17 November 2026): applied for and approved or declined by whoever approves her leave, made by a sick day by itself, or recorded by an approver. Read by herself, her approvers, the principal and the admin; colleagues read names and dates through staff_on_leave(). Written only through apply_leave(), withdraw_leave(), decide_leave(), cancel_leave(), leave_back_today() and the triggers on staff_absences. Nothing is deleted.';
comment on table public.staff_absences is
  'A member of staff away for a day, a run of days or some periods of one day, as she said, as whoever arranges her cover marked it, or as her approved leave made it (docs/timetable.md, docs/leave.md; decision 4a). Read by herself, those who arrange cover in the school, the principal and the admin; written only by report_absence(), withdraw_absence() and the leave functions (apply_leave(), decide_leave(), cancel_leave(), leave_back_today()).';
comment on table public.substitutions is
  'A cover confirmed for one lesson on one date: a substitute, or supervision (docs/timetable.md; decisions 3a and 7a). The staffroom board: every member of staff reads it. Written only by confirm_cover(), cancel_cover(), withdraw_absence(), apply_long_leave_plan() and leave_plan_end(); a change cancels the row and adds another, so every cover taught stays on record and counts (decision 8a).';

-- ─── 3: the three functions as they were ────────────────────────────────────

-- As 20261122010000 made it.
create or replace function public.staff_absences_end_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date;
  v_back date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date
    + case when public.school_day_begun(new.school_id, new.withdrawn_at) then 1 else 0 end;
begin
  update public.staff_leaves
     set state = 'cancelled', ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and back_on is null and starts_on >= v_back;
  update public.staff_leaves
     set back_on = v_back, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and back_on is null and starts_on < v_back and ends_on >= v_back;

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

-- As 20261117060000 made it.
create or replace function public.leave_back_today(p_leave uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_back date;
begin
  select public.my_staff_id(l.school_id) into v_me from public.staff_leaves l where l.id = p_leave;
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'leave_unknown';
  end if;
  select l.* into v_l from public.staff_leaves l where l.id = p_leave for update;
  perform public.leave_end_check(v_l.id, v_me);
  if v_l.state <> 'approved' or v_l.back_on is not null then
    raise exception 'only an approved leave still running ends early'
      using errcode = 'check_violation', hint = 'leave_decided';
  end if;
  if v_l.starts_on > v_today then
    raise exception 'it has not started; cancel it instead'
      using errcode = 'check_violation', hint = 'leave_not_started';
  end if;
  if v_l.ends_on < v_today then
    raise exception 'that leave is over'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  v_back := v_today + case when public.school_day_begun(v_l.school_id, now()) then 1 else 0 end;
  if v_l.starts_on >= v_back then
    update public.staff_leaves
       set state = 'cancelled', ended_at = now(), ended_by = v_me
     where id = v_l.id;
  elsif v_l.ends_on >= v_back then
    update public.staff_leaves
       set back_on = v_back, ended_at = now(), ended_by = v_me
     where id = v_l.id;
  end if;
  perform public.leave_end_absence(v_l.absence_id, v_me);
end;
$$;

revoke execute on function public.leave_back_today(uuid) from public, anon;
grant execute on function public.leave_back_today(uuid) to authenticated;

-- As 20261117060000 made it.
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
     set state = 'cancelled', ended_at = now(), ended_by = v_me
   where id = v_l.id;
  perform public.leave_end_absence(v_l.absence_id, v_me);
end;
$$;

revoke execute on function public.cancel_leave(uuid) from public, anon;
grant execute on function public.cancel_leave(uuid) to authenticated;

-- ─── 2: no changing the last day ────────────────────────────────────────────

drop function public.change_leave_last_day(uuid, date);

-- ─── 1: the absence no longer records it ────────────────────────────────────

drop index public.staff_absences_shortened_by_idx;
alter table public.staff_absences
  drop constraint staff_absences_shortened_check,
  drop constraint staff_absences_shortened_by_fkey,
  drop column shortened_by,
  drop column shortened_at,
  drop column ends_on_was;
