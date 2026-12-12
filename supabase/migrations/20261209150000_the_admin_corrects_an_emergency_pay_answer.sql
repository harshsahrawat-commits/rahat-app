-- The admin corrects a mistaken paid-or-unpaid answer on a same-day
-- emergency (staff leave, docs/leave.md, "Same-day emergency leave"; audit
-- F-058, the owner's decision of 8 December 2026).
--
-- WHY THIS EXISTS. Mrs Sharma (teacher) is away at short notice on Monday 14
-- December. Mrs Kapoor (principal; her Leave approver) means to keep the day
-- paid but presses "Unpaid leave" by mistake. Until now decide_emergency_pay()
-- took one answer and refused every later one, so nobody could put the
-- mistake right, and December's salary showed an unpaid day she never took.
-- The owner decided that the admin can correct a genuine mistake, in either
-- direction, at any time; the leave days and the month's unpaid days follow
-- the correction, and if that month's salary was already ticked paid,
-- whoever looks after salaries is told (the coordinator's reading 3 of the
-- second build set, 8 December 2026).
--
-- WHAT IT DOES. One expand step: nothing the deployed app reads changes shape.
--   1 leave_emergencies gains corrected_by and corrected_at: the admin who
--     last corrected the answer, and when. decided_by and decided_at keep
--     the approver's own answer, so the record shows both.
--   2 correct_emergency_pay(): the school's admin only, for an emergency
--     already decided (an undecided one is still its approver's to decide).
--     Unpaid leave moves its paid days to Leave without pay and hands the
--     days that frees to her later emergencies, as decide_emergency_pay()
--     does. Paid leave first takes back the paid days her short-notice
--     absences from its first day on were given (those a mistaken Unpaid
--     answer handed to a later absence among them), then hands them out
--     again, the soonest day first, as leave_give_freed_sick_days() chooses
--     them; a day with none left stays leave without pay, as when she
--     reported it, and
--     with no paid day left at all the correction is refused
--     (emergency_no_days), as the approver's answer is when nothing counts
--     as paid. The approver still cannot change her answer:
--     decide_emergency_pay() is unchanged and still refuses a second answer.
--     Each correction is written to the events ledger with the months whose
--     leave it changed: its own, and those of her later emergencies that
--     took the paid days it freed.
--     Only the database writes that line: a guard refuses it from the API's
--     roles, so nobody can write a correction in the admin's name.
--   3 leave_corrections_after_pay(): for whoever looks after salaries
--     (pay.manage) here, each correction made since a moment, one row for
--     each month it changed whose payslip, as it stood at the correction,
--     was ticked paid, with her name, the admin's name and the answer. The
--     admin who made the correction, who also holds pay.manage, is not told
--     of their own.
--
-- Its reverse is supabase/reverse/20261209150000_the_admin_corrects_an_emergency_pay_answer.sql.

set lock_timeout = '10s';

-- ─── 1 who corrected the answer, and when ───────────────────────────────────

alter table public.leave_emergencies
  add column corrected_by uuid,
  add column corrected_at timestamptz,
  add constraint leave_emergencies_corrected_by_fkey foreign key (corrected_by, school_id) references public.staff (id, school_id),
  add constraint leave_emergencies_corrected_check
    check ((corrected_by is null) = (corrected_at is null) and (corrected_at is null or pay is not null));
create index leave_emergencies_corrected_by_idx on public.leave_emergencies (corrected_by, school_id);
comment on table public.leave_emergencies is
  'A same-day absence that is leave (docs/leave.md, "Same-day emergency leave"; the owner, 20 November 2026): its days, the reason picked, her own words, and whoever approves her leave deciding once, within 14 days, paid leave or leave without pay; the admin may correct that answer at any time (audit F-058, 8 December 2026). Read by herself, her approvers of today, the principal and the admin; written only by report_absence(), decide_emergency_pay() and correct_emergency_pay(). Nothing is deleted.';

-- ─── 2 the admin corrects the answer ────────────────────────────────────────

create or replace function public.correct_emergency_pay(p_absence uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_staff uuid;
  v_e public.leave_emergencies;
  v_pay text := case when p_paid then 'paid' when not p_paid then 'unpaid' end;
  v_unpaid uuid;
  v_at timestamptz := clock_timestamp();
  v_before jsonb;
  v_months date[];
begin
  -- The caller is on the emergency's school's staff before its rows are locked.
  select public.my_staff_id(e.school_id), e.staff_id into v_me, v_staff
  from public.leave_emergencies e where e.absence_id = p_absence;
  if v_me is null or v_pay is null then
    raise exception 'no such emergency'
      using errcode = 'check_violation', hint = 'emergency_unknown';
  end if;
  -- The person first, then the absence, then the row, as decide_emergency_pay()
  -- and withdraw_absence() lock them, so a correction, an answer and "I'm
  -- back" for one person wait for each other.
  perform 1 from public.staff st where st.id = v_staff for no key update;
  perform 1 from public.staff_absences a where a.id = p_absence for update;
  select e.* into v_e from public.leave_emergencies e where e.absence_id = p_absence for update;
  if not public.is_admin(v_e.school_id) then
    raise exception 'only the admin corrects an answer'
      using errcode = 'insufficient_privilege', hint = 'emergency_not_admin';
  end if;
  if v_e.pay is null then
    raise exception 'nobody has decided it yet'
      using errcode = 'check_violation', hint = 'emergency_undecided';
  end if;
  if v_e.pay = v_pay then
    return;
  end if;

  -- Her emergency leave from its first day on, as it stands before: the
  -- months whose leave the correction changes are told to whoever looks
  -- after salaries once a month is paid (leave_corrections_after_pay()).
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v_before
  from (
    select l.id, l.leave_type_id, l.starts_on, l.ends_on
    from public.staff_leaves l
    where l.school_id = v_e.school_id and l.staff_id = v_e.staff_id
      and l.source = 'emergency' and l.state = 'approved' and l.ends_on >= v_e.starts_on
  ) x;

  update public.leave_emergencies
     set pay = v_pay, corrected_by = v_me, corrected_at = v_at
   where absence_id = v_e.absence_id;
  select t.id into v_unpaid from public.leave_types t
  where t.school_id = v_e.school_id and t.built_in_key = 'without_pay';
  if v_pay = 'unpaid' then
    update public.staff_leaves l
       set leave_type_id = v_unpaid
      from public.leave_types t
     where t.id = l.leave_type_id and t.school_id = l.school_id and t.paid
       and l.absence_id = v_e.absence_id and l.school_id = v_e.school_id
       and l.source = 'emergency' and l.state = 'approved';
    -- The paid days this gave back go to her emergencies from that day on
    -- that were without pay only because none was left (#919).
    perform public.leave_give_freed_sick_days(v_e.school_id, v_e.staff_id, v_e.starts_on, v_e.absence_id);
  else
    -- No longer decided unpaid, its days take paid days again, the soonest
    -- first, as when she reported them. The days its unpaid answer had
    -- handed on to her later emergencies come back first: every paid day of
    -- her emergencies from its first day on returns to the pool, and the
    -- pool is handed out again in day order, so this absence, being the
    -- earlier, takes its days back and a later one is without pay again
    -- only for want of days (review of #1350). Only the kinds an emergency
    -- takes today go back, the very kinds leave_give_freed_sick_days()
    -- hands out, so no day changes to a kind it could not have had.
    update public.staff_leaves l
       set leave_type_id = v_unpaid
      from public.leave_types t
     where t.id = l.leave_type_id and t.school_id = l.school_id and t.paid
       and t.emergency_order is not null and t.retired_at is null
       and l.school_id = v_e.school_id and l.staff_id = v_e.staff_id
       and l.source = 'emergency' and l.state = 'approved'
       and l.starts_on >= v_e.starts_on;
    perform public.leave_give_freed_sick_days(v_e.school_id, v_e.staff_id, v_e.starts_on, null);
    -- With no paid day left to take, it would stay unpaid leave in all but
    -- name, so it is refused, as the approver's answer is (emergency_nothing).
    if not exists (
      select 1 from public.staff_leaves l
      join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
      where l.absence_id = v_e.absence_id and l.school_id = v_e.school_id
        and l.source = 'emergency' and l.state = 'approved' and t.paid
    ) then
      raise exception 'no paid leave day is left for it'
        using errcode = 'check_violation', hint = 'emergency_no_days';
    end if;
  end if;

  -- The months of every leave row that changed, split or appeared.
  with b as (
    select * from jsonb_to_recordset(v_before) as b(id uuid, leave_type_id uuid, starts_on date, ends_on date)
  ), a as (
    select l.id, l.leave_type_id, l.starts_on, l.ends_on
    from public.staff_leaves l
    where l.school_id = v_e.school_id and l.staff_id = v_e.staff_id
      and l.source = 'emergency' and l.state = 'approved' and l.ends_on >= v_e.starts_on
  ), changed as (
    (select * from a except select * from b)
    union
    (select * from b except select * from a)
  )
  select coalesce(array_agg(distinct m::date order by m::date), '{}') into v_months
  from changed c
  cross join lateral generate_series(date_trunc('month', c.starts_on), date_trunc('month', c.ends_on), interval '1 month') m;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload, created_at)
  values (v_e.school_id, v_me, 'staff_absence', v_e.absence_id, 'leave_emergency.corrected',
          jsonb_build_object('pay', v_pay, 'was', v_e.pay, 'staff_id', v_e.staff_id, 'months', to_jsonb(v_months)),
          v_at);
end;
$$;
revoke execute on function public.correct_emergency_pay(uuid, boolean) from public, anon;
grant execute on function public.correct_emergency_pay(uuid, boolean) to authenticated;
comment on function public.correct_emergency_pay(uuid, boolean) is
  'The school''s admin corrects whoever approves her leave''s paid-or-unpaid answer on a same-day emergency, in either direction and at any time (audit F-058; the owner, 8 December 2026). Unpaid moves its paid days to Leave without pay and hands the freed days on, as decide_emergency_pay() does; paid first takes back the paid days her short-notice absences from its first day on were given, then hands them out again, the soonest day first. Written to the events ledger.';

-- Only the database writes a correction's line. events_member_insert lets
-- any member of staff add a line to the ledger through the API, and a line
-- of this kind written there would reach whoever looks after salaries as the
-- admin's correction (review of #1350). correct_emergency_pay() is security
-- definer, so its insert runs as the function's owner, not as one of the
-- API's roles, as department_member_removed_line_guard() (20261122040000)
-- does for its line. Callable by no one: a trigger.
create function public.leave_emergency_corrected_line_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.action = 'leave_emergency.corrected'
     and current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'only the database records that an answer was corrected'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.leave_emergency_corrected_line_guard() from public, anon, authenticated, service_role;
create trigger leave_emergency_corrected_line_guard
  before insert on public.events
  for each row when (new.action = 'leave_emergency.corrected')
  execute function public.leave_emergency_corrected_line_guard();

-- ─── 3 whoever looks after salaries hears of a correction after the tick ────

-- Each correction since p_since (its events row, one for each correction),
-- one row for each month whose leave it changed and whose payslip of hers,
-- the latest version as it stood at the correction, was ticked paid. The
-- days named are those the corrected absence counts as its answer now: its
-- paid days when it is paid leave, else all of them, each to the day before
-- she came back.
create or replace function public.leave_corrections_after_pay(p_school uuid, p_since timestamptz)
returns table (absence_id uuid, staff_id uuid, staff_name text, month date, starts_on date, ends_on date, pay text, corrected_at timestamptz, corrector_name text)
language sql stable security definer set search_path = '' as $$
  select ev.entity_id, st.id, st.full_name, m.d,
         coalesce(span.starts_on, e.starts_on), coalesce(span.ends_on, e.ends_on),
         ev.payload ->> 'pay', ev.created_at, cb.full_name
  from public.events ev
  join public.leave_emergencies e on e.absence_id = ev.entity_id and e.school_id = ev.school_id
  join public.staff st on st.id = e.staff_id and st.school_id = e.school_id
  left join public.staff cb on cb.id = ev.actor_id and cb.school_id = ev.school_id
  cross join lateral (
    select min(l.starts_on) as starts_on,
           max(case when l.back_on is not null and l.back_on - 1 < l.ends_on then l.back_on - 1 else l.ends_on end) as ends_on
    from public.staff_leaves l
    join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
    where l.absence_id = e.absence_id and l.school_id = e.school_id
      and l.source = 'emergency' and l.state = 'approved'
      and (l.back_on is null or l.back_on > l.starts_on)
      and (ev.payload ->> 'pay' = 'unpaid' or t.paid)
  ) span
  cross join lateral jsonb_array_elements_text(coalesce(ev.payload -> 'months', '[]')) m0(v)
  cross join lateral (select m0.v::date as d) m
  where ev.school_id = p_school
    and p_school in (select public.schools_i_pay())
    and ev.entity_type = 'staff_absence'
    and ev.action = 'leave_emergency.corrected'
    and ev.created_at >= p_since
    -- The admin who made it knows already (the admin holds every ability).
    and ev.actor_id is distinct from public.my_staff_id(p_school)
    and (
      select p.paid_on from public.payslips p
      where p.school_id = e.school_id and p.staff_id = e.staff_id and p.month = m.d
        and p.created_at <= ev.created_at
      order by p.version desc
      limit 1
    ) is not null
  order by ev.created_at desc, ev.id, m.d;
$$;
revoke execute on function public.leave_corrections_after_pay(uuid, timestamptz) from public, anon;
grant execute on function public.leave_corrections_after_pay(uuid, timestamptz) to authenticated;
comment on function public.leave_corrections_after_pay(uuid, timestamptz) is
  'For whoever looks after salaries (pay.manage) here: each admin''s correction of an emergency''s paid-or-unpaid answer made since p_since, one row for each month whose leave it changed and whose payslip was already ticked paid when the correction was made (audit F-058; 8 December 2026). Anyone else, and the admin who made it, is answered nothing.';
