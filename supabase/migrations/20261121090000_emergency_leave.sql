-- Same-day emergency leave, and ending the leave of someone nobody approves
-- (staff leave, docs/leave.md, "Same-day emergency leave"; the owner's
-- decisions of 20 November 2026; issues #897 and #895).
--
-- WHY THIS EXISTS. Leave is asked for and approved beforehand. The one
-- exception is an emergency on the day itself: Mrs Sharma wakes up unwell, or
-- there is a family emergency. Until now "I can't come today" took a reason
-- that could be left empty (or "Personal"), and the day became paid leave by
-- itself with nobody deciding anything (decision 3 of 17 November). The owner
-- decided on 20 November 2026 (project chat, 21:23 to 21:29 and 22:56 UTC):
--   - A same-day absence needs a credible emergency reason: a pick (Unwell or
--     medical, Family emergency, Other emergency) and a line of her own words.
--     Nobody is waited for: she is away at once and cover starts at once.
--   - Whoever approves her leave then reads the reason and decides one thing,
--     once: paid leave or leave without pay. Until then the day counts as paid
--     leave (as today), and it stays paid if nobody ever decides. The answer
--     cannot be changed later; a mistake is put right by the admin's days
--     taken before Rahat.
--   - Her words are read only by whoever approves her leave, the principal and
--     the admin (reading a); the pick stays on the absence, which whoever
--     arranges her cover reads too.
--   - All of it already without pay (no paid days left) leaves nothing to
--     decide (reading b); the Arrangement in-charge marking her absent sends
--     the same decision, without words of hers (reading c); the decision is
--     taken within 14 days of the absence's last day.
--   - A person nobody approves leave for (the principal, while nobody holds
--     Leave approver over her) ends her own leave at any time, also once
--     someone else has arranged her cover (#895, "a"); her covers are called
--     off and whoever covered is told, as when an approver ends a leave.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses is tightened,
-- so the app of #905 keeps working before its own change is deployed.
--   1 staff_absences takes the reason family_emergency.
--   2 leave_emergencies: one row for each same-day absence that is leave, with
--     its days, the reason picked, her words, and the decision. Read by
--     herself, her approvers of today, the principal and the admin; written
--     only by report_absence() and decide_emergency_pay().
--   3 report_absence() takes p_note (her words, at most 300 characters) and
--     writes that row. The 7-argument function is dropped and the 8-argument
--     one created; p_note has a default, so a call by name without it (the
--     deployed app) still resolves. The reason and the words stay optional
--     here: the screens require them, and making them required in the
--     database waits for a later contract step (issue to follow), once no
--     deployed app sends an absence without them.
--   4 decide_emergency_pay(): whoever approves her leave today says paid or
--     without pay, once, within 14 days; without pay moves the absence's
--     paid emergency days to Leave without pay, which gives the paid days
--     back.
--   5 leave_settle_sick_days() keeps a without-pay answer when the days are
--     settled again (she said she was back, or a second report).
--   6 leave_end_check() lets a person nobody approves end her own leave once
--     cover is arranged.
--
-- Its reverse is supabase/reverse/20261121090000_emergency_leave.sql.

-- ─── 1 the reason family_emergency ──────────────────────────────────────────

alter table public.staff_absences drop constraint staff_absences_reason_check;
alter table public.staff_absences add constraint staff_absences_reason_check
  check (reason is null or reason in ('unwell', 'family_emergency', 'personal', 'training', 'school_duty', 'other'));

-- ─── 2 leave_emergencies ────────────────────────────────────────────────────

create table public.leave_emergencies (
  absence_id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  -- The absence's days, for her approvers, who do not read staff_absences.
  starts_on date not null,
  ends_on date not null,
  -- The pick, as on the absence: never training or school duty, which are not leave.
  reason text,
  -- Her words, for her approvers, the principal and the admin. None when the
  -- Arrangement in-charge marked her absent, or from the app before #897.
  note text,
  -- Whoever approves her leave decides once: paid leave, or leave without pay.
  pay text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (absence_id, school_id),
  foreign key (absence_id, school_id) references public.staff_absences (id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (decided_by, school_id) references public.staff (id, school_id),
  constraint leave_emergencies_dates_check check (ends_on >= starts_on),
  constraint leave_emergencies_reason_check
    check (reason is null or reason in ('unwell', 'family_emergency', 'personal', 'other')),
  constraint leave_emergencies_note_check check (note is null or (note = btrim(note) and char_length(note) between 1 and 300)),
  constraint leave_emergencies_pay_check check (pay is null or pay in ('paid', 'unpaid')),
  constraint leave_emergencies_decided_check
    check ((pay is null) = (decided_at is null) and (decided_at is null) = (decided_by is null))
);
comment on table public.leave_emergencies is
  'A same-day absence that is leave (docs/leave.md, "Same-day emergency leave"; the owner, 20 November 2026): its days, the reason picked, her own words, and whoever approves her leave deciding once, within 14 days, paid leave or leave without pay. Read by herself, her approvers of today, the principal and the admin; written only by report_absence() and decide_emergency_pay(). Nothing is deleted.';

alter table public.leave_emergencies enable row level security;
create index leave_emergencies_staff_idx on public.leave_emergencies (staff_id, school_id);
create index leave_emergencies_school_idx on public.leave_emergencies (school_id, ends_on);
create index leave_emergencies_decided_by_idx on public.leave_emergencies (decided_by, school_id);

revoke all on public.leave_emergencies from anon, authenticated, service_role;
grant select on public.leave_emergencies to authenticated;
create policy leave_emergencies_read on public.leave_emergencies for select to authenticated
  using (
    staff_id = public.my_staff_id(school_id)
    or public.is_admin(school_id)
    or school_id in (select public.schools_i_principal())
    or staff_id in (select public.staff_i_approve_leave())
  );

-- ─── 3 report_absence() with her words ──────────────────────────────────────

-- A member of staff says she can't come, or whoever arranges her cover marks
-- her absent: today up to 14 days ahead, for a run of up to 31 days, or some
-- periods of one day, with a reason from a short list and, for a same-day
-- emergency, her own words. A second press of the same form returns the
-- same row. The same as 20261115060000's but for p_note, family_emergency
-- and the leave_emergencies row.
drop function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid);
create or replace function public.report_absence(
  p_school uuid,
  p_staff uuid,
  p_starts date,
  p_ends date,
  p_periods uuid[],
  p_reason text,
  p_key uuid,
  p_note text default null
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
  v_note text := nullif(btrim(p_note), '');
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

  if p_reason is not null and p_reason not in ('unwell', 'family_emergency', 'personal', 'training', 'school_duty', 'other') then
    raise exception 'not a reason Rahat knows'
      using errcode = 'check_violation', hint = 'absence_reason';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'what happened is at most 300 characters'
      using errcode = 'check_violation', hint = 'absence_note';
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

  -- A same-day absence that is leave (the trigger staff_absences_make_leave
  -- has just settled its days) waits for whoever approves her leave to say
  -- paid or without pay, with her reason and her words (#897). A day ahead,
  -- training and school duty are not leave.
  if p_starts <= v_today and coalesce(p_reason, '') not in ('training', 'school_duty') then
    insert into public.leave_emergencies (absence_id, school_id, staff_id, starts_on, ends_on, reason, note)
    values (v_id, p_school, p_staff, p_starts, p_ends, p_reason, v_note);
  end if;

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
revoke execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid, text) from public, anon;
grant execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid, text) to authenticated;
comment on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid, text) is
  'Records that a member of staff is away: she herself, or whoever arranges cover for her lessons (decision 4a). Today up to 14 days ahead, up to 31 days, or some periods of one day; a reason from a short list. A same-day absence that is leave also records her words for whoever approves her leave, who decides paid or without pay (decide_emergency_pay(); the owner, 20 November 2026). A second press with the same key returns the same absence.';

-- ─── 4 paid leave, or leave without pay ─────────────────────────────────────

-- Whoever approves her leave today reads the reason and her words, and says
-- once whether the emergency is paid leave or leave without pay, within 14
-- days of its last day. The same answer pressed again returns quietly; a
-- different one is refused. Nothing to decide when none of it counts as paid
-- leave (it is all without pay already, or she came back before it counted).
-- Without pay moves its paid days to Leave without pay, which gives them back.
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

-- ─── 5 settling the days again keeps the answer ─────────────────────────────

-- As 20261117060000 made it, but for a without-pay answer: every day it
-- settles for that absence is then leave without pay.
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
  v_unpaid_only boolean;
begin
  select a.* into v_a from public.staff_absences a where a.id = p_absence;
  select t.id into v_unpaid from public.leave_types t
  where t.school_id = v_a.school_id and t.built_in_key = 'without_pay';
  -- Whoever approves her leave made this emergency leave without pay: every
  -- day settled again keeps that answer (decide_emergency_pay()).
  select coalesce(bool_or(e.pay = 'unpaid'), false) into v_unpaid_only
  from public.leave_emergencies e where e.absence_id = p_absence;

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
      if v_need > 0 and v_unpaid_only then
        v_type := v_unpaid;
      elsif v_need > 0 then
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

-- ─── 6 ending the leave of someone nobody approves ──────────────────────────

-- Who may end an approved leave before its time, and when: she herself or
-- whoever approves her leave. A sick day's leave ends only when its absence
-- does ("I'm back", through withdraw_absence()), since one absence may have
-- made several. Once cover is arranged for days still to come, she ends it
-- herself only if she arranges her own cover, or if nobody approves her
-- leave (#895); her approver may at any time. As 20261117060000 made it but
-- for that last case. Called only by cancel_leave(), leave_back_today() and
-- withdraw_absence().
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
