-- Reverse of migration 20261121210000_emergency_freed_days_and_reports.sql:
-- puts decide_emergency_pay() back as 20261121090000 made it, and removes
-- leave_give_freed_sick_days() and leave_emergency_reports().
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. No rows. Emergency leave that took a freed paid day keeps
-- the kind it has now, and one of a kind that counts every day also keeps
-- the last day it was shortened to, no longer naming the day she came back
-- (its count is the same). A later without-pay answer again leaves a later
-- emergency that was without pay only for want of days as it is, and the
-- approver's card again reads one report of a day (#919, items 2 and 4).
--
-- WHEN TO RUN IT. Only once the code that calls leave_emergency_reports()
-- (app/[school]/leave/emergency-read.ts) is gone from the deployed app: with
-- that code live, the Leave page of anyone with a day reported more than
-- once would fail to open, since a failed read is shown as an error.

set lock_timeout = '10s';

-- ─── 3: the read of each report goes ────────────────────────────────────────

drop function public.leave_emergency_reports(uuid[]);

-- ─── 2: decide_emergency_pay() as 20261121090000 made it ────────────────────

create or replace function public.decide_emergency_pay(p_absence uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_e public.leave_emergencies;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_pay text := case when p_paid then 'paid' when not p_paid then 'unpaid' end;
  v_unpaid uuid;
begin
  -- The caller is on the emergency's school's staff before its rows are locked.
  select public.my_staff_id(e.school_id) into v_me from public.leave_emergencies e where e.absence_id = p_absence;
  if v_me is null or v_pay is null then
    raise exception 'no such emergency'
      using errcode = 'check_violation', hint = 'emergency_unknown';
  end if;
  -- Its absence first, as withdraw_absence() locks it: "I'm back" settling its
  -- days again and this answer wait for each other, so no day escapes it.
  perform 1 from public.staff_absences a where a.id = p_absence for update;
  select e.* into v_e from public.leave_emergencies e where e.absence_id = p_absence for update;
  if v_me not in (select public.leave_approvers(v_e.school_id, v_e.staff_id, v_today)) then
    raise exception 'only whoever approves her leave decides it'
      using errcode = 'insufficient_privilege', hint = 'emergency_not_yours';
  end if;
  if v_e.pay is not null then
    if v_e.pay = v_pay then
      return;
    end if;
    raise exception 'it has already been decided'
      using errcode = 'check_violation', hint = 'emergency_decided';
  end if;
  if v_today > v_e.ends_on + 14 then
    raise exception 'an emergency is decided within 14 days of its last day'
      using errcode = 'check_violation', hint = 'emergency_when';
  end if;
  if not exists (
    select 1 from public.staff_leaves l
    join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
    where l.absence_id = v_e.absence_id and l.school_id = v_e.school_id
      and l.source = 'emergency' and l.state = 'approved' and t.paid
  ) then
    raise exception 'none of it counts as paid leave, so there is nothing to decide'
      using errcode = 'check_violation', hint = 'emergency_nothing';
  end if;

  update public.leave_emergencies
     set pay = v_pay, decided_by = v_me, decided_at = now()
   where absence_id = v_e.absence_id;
  if v_pay = 'unpaid' then
    select t.id into v_unpaid from public.leave_types t
    where t.school_id = v_e.school_id and t.built_in_key = 'without_pay';
    update public.staff_leaves l
       set leave_type_id = v_unpaid
      from public.leave_types t
     where t.id = l.leave_type_id and t.school_id = l.school_id and t.paid
       and l.absence_id = v_e.absence_id and l.school_id = v_e.school_id
       and l.source = 'emergency' and l.state = 'approved';
  end if;
end;
$$;
revoke execute on function public.decide_emergency_pay(uuid, boolean) from public, anon;
grant execute on function public.decide_emergency_pay(uuid, boolean) to authenticated;
comment on function public.decide_emergency_pay(uuid, boolean) is
  'Whoever approves her leave today decides, once and within 14 days of its last day, whether a same-day emergency is paid leave or leave without pay (the owner, 20 November 2026). Without pay moves its paid days to Leave without pay.';
-- ─── 1: the internal function goes ──────────────────────────────────────────

drop function public.leave_give_freed_sick_days(uuid, uuid, date, uuid);
