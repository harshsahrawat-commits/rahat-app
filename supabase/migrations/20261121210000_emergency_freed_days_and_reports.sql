-- A paid day an approver frees goes to a later emergency, and every report of
-- one day reaches the approver's card (staff leave, docs/leave.md, "Same-day
-- emergency leave"; issue #919, items 2 and 4).
--
-- WHY THIS EXISTS. Two things the review of #918 noticed in same-day
-- emergency leave (migration 20261121090000):
--   - Mrs Sharma has one day of Casual leave left. She is away unwell on
--     Monday, which takes it, and away again on Thursday for a family
--     emergency, which is leave without pay only because no paid day is left.
--     Her approver then makes Monday leave without pay. Monday's paid day
--     came back to her, but Thursday stayed without pay: she was left with a
--     paid day unused and an unpaid day on record. This closes that case:
--     the day her approver's own answer frees. A paid day freed another way
--     (a planned leave cancelled, coming back early, the admin raising her
--     days) is not handed on yet (#937).
--   - She reports Periods 1 and 2 away, unwell, and later the same day
--     Periods 5 and 6 for a family emergency. Both together are half a day, so
--     the second report counts no leave of its own, and her approver read only
--     the first one's reason and words. If she took the first report back
--     before school, the approver read the reason of a report that no longer
--     stood, and never the one that did. Her approver does not read
--     staff_absences, so the database has to say which periods each report
--     was for and whether it still stands.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes shape.
--   1 leave_give_freed_sick_days() (internal): that person's emergency leave
--     from a day on that is leave without pay only for want of days takes the
--     paid days that are left, the soonest day first, in the school's order
--     of kinds. The leave row keeps its place and changes its kind; a run of
--     days only part of which fits is split. A day one of whose reports her
--     approver made leave without pay stays as it is: the card read every
--     report of that day, so the answer was for the day.
--   2 decide_emergency_pay() calls it once a without-pay answer has given
--     days back, and takes the person's own lock first, as report_absence()
--     does, so two answers for one person wait for each other.
--   3 leave_emergency_reports(): for the emergencies the caller may read,
--     the periods each report was for, whether it still stands, the last day
--     it stands for and whether she came back from it.
--
-- Its reverse is supabase/reverse/20261121210000_emergency_freed_days_and_reports.sql.

-- ─── 1 a freed paid day goes to a later emergency ───────────────────────────

-- Emergency leave of one person from p_from on, other than p_except's, that
-- is leave without pay only because no paid day was left when it was settled
-- (its emergency was not decided leave without pay): each day it counts, the
-- soonest first, takes the first paid kind in the school's order that still
-- has the day (or half day) left in that day's leave year, as
-- leave_settle_sick_days() chooses. A day stays leave without pay when a
-- report of that very day was made leave without pay by her approver (its
-- leave still counts the day): the approver's card read every report of the
-- day, so the answer was for the day, and a second report of it does not
-- come back to be decided again. The days are the school days the row
-- counts, whatever its own kind counts, since a sick day is only ever a
-- school day. The row keeps its id, its absence and when it arrived, so
-- nobody is told of a new absence: a row whose days all move to one kind
-- changes its kind; otherwise it is split where the kind changes, the row
-- itself keeping its last stretch (and the day she came back), each earlier
-- stretch becoming a row of its own. A stretch of a kind that counts every
-- day also ends at a closed day, and runs only from its first counted day
-- to its last, so that kind never counts a day nobody checked it had left:
-- the row itself then ends on its last counted day and no longer names the
-- day she came back, which her absence keeps (#938 is the same gap in
-- leave_settle_sick_days()).
-- Called only by decide_emergency_pay(), which holds the person's lock.
create or replace function public.leave_give_freed_sick_days(p_school uuid, p_staff uuid, p_from date, p_except uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_unpaid uuid;
  v_row record;
  v_l public.staff_leaves;
  v_d record;
  v_t record;
  v_left_of jsonb := '{}';
  v_key text;
  v_yr date;
  v_left numeric;
  v_type uuid;
  v_days date[];
  v_types uuid[];
  v_every_day uuid[];
  v_decided boolean;
  v_every boolean;
  v_n int;
  v_hi int;
  v_lo int;
begin
  select t.id into v_unpaid from public.leave_types t
  where t.school_id = p_school and t.built_in_key = 'without_pay';
  select coalesce(array_agg(t.id), '{}') into v_every_day from public.leave_types t
  where t.school_id = p_school and t.counts = 'all_days';

  for v_row in
    select l.id, l.absence_id
    from public.staff_leaves l
    where l.school_id = p_school and l.staff_id = p_staff
      and l.source = 'emergency' and l.state = 'approved' and l.leave_type_id = v_unpaid
      and l.starts_on >= p_from
      and l.absence_id is distinct from p_except
      and not exists (
        select 1 from public.leave_emergencies e
        where e.absence_id = l.absence_id and e.pay = 'unpaid'
      )
    order by l.starts_on, l.applied_at, l.id
  loop
    -- Its absence first, as withdraw_absence() locks it, so "I'm back"
    -- settling these days and this wait for each other; then the row as it
    -- stands now.
    if v_row.absence_id is not null then
      perform 1 from public.staff_absences a where a.id = v_row.absence_id for update;
    end if;
    select l.* into v_l from public.staff_leaves l
    where l.id = v_row.id and l.state = 'approved' and l.leave_type_id = v_unpaid
    for update;
    continue when not found;

    -- The kind each day it counts can take now, or none.
    v_days := '{}';
    v_types := '{}';
    for v_d in
      select c.day, c.amount
      from public.leave_counted_days(p_school, p_staff, v_l.starts_on, v_l.ends_on) c
      where c.leave_id = v_l.id and public.school_open_on(p_school, c.day)
      order by c.day
    loop
      v_type := null;
      v_yr := public.leave_year_start(p_school, v_d.day);
      -- A day her approver already made leave without pay, on another report
      -- of it, takes nothing.
      v_decided := exists (
        select 1 from public.staff_leaves o
        join public.leave_emergencies e on e.absence_id = o.absence_id and e.school_id = o.school_id
        where o.school_id = p_school and o.staff_id = p_staff
          and o.source = 'emergency' and o.state = 'approved' and e.pay = 'unpaid'
          and v_d.day between o.starts_on and least(o.ends_on, coalesce(o.back_on - 1, o.ends_on))
      );
      for v_t in
        select t.id, coalesce(sd.days, t.days) as allowed, coalesce(sd.taken_before, 0) as before
        from public.leave_types t
        left join public.leave_staff_days sd
          on sd.leave_type_id = t.id and sd.staff_id = p_staff and sd.year_starts_on = v_yr
        where t.school_id = p_school and t.emergency_order is not null and t.retired_at is null
          and not v_decided
        order by t.emergency_order
      loop
        -- What is left of a kind in a leave year, counted once and then kept
        -- as these days are taken from it.
        v_key := v_t.id::text || ':' || v_yr::text;
        if not v_left_of ? v_key then
          select v_t.allowed - v_t.before - coalesce(sum(c.amount), 0) into v_left
          from public.leave_counted_days(p_school, p_staff, v_yr, public.leave_year_end(p_school, v_yr)) c
          where c.leave_type_id = v_t.id;
          v_left_of := v_left_of || jsonb_build_object(v_key, v_left);
        end if;
        v_left := (v_left_of ->> v_key)::numeric;
        if v_left >= v_d.amount then
          v_type := v_t.id;
          v_left_of := v_left_of || jsonb_build_object(v_key, v_left - v_d.amount);
          exit;
        end if;
      end loop;
      v_days := array_append(v_days, v_d.day);
      v_types := array_append(v_types, v_type);
    end loop;
    v_n := coalesce(cardinality(v_days), 0);
    continue when v_n = 0 or not exists (select 1 from unnest(v_types) as x where x is not null);

    -- The stretches of days of one kind, from the last backwards; one of a
    -- kind that counts every day also ends where the days stop following one
    -- another. The row keeps the last one; a stretch begins on its first
    -- counted day, but the first of all keeps the row's own first day. A
    -- stretch of a kind that counts every day runs from its first counted
    -- day to its last and no further, at either end of the leave too, so a
    -- closed day before the first, or between the last and the leave's own
    -- last day or the day she came back, is never counted: the row then
    -- ends on its last counted day, as the earlier stretches do, and "back
    -- on" goes with it (the table allows that day only inside the leave's
    -- days; her absence keeps when she came back and who said so).
    v_hi := v_n;
    v_lo := v_hi;
    while v_lo > 1 and v_types[v_lo - 1] is not distinct from v_types[v_hi]
          and (v_types[v_hi] is null or v_types[v_hi] <> all (v_every_day) or v_days[v_lo - 1] = v_days[v_lo] - 1) loop
      v_lo := v_lo - 1;
    end loop;
    v_every := v_types[v_hi] is not null and v_types[v_hi] = any (v_every_day);
    if v_every and least(v_l.ends_on, coalesce(v_l.back_on - 1, v_l.ends_on)) > v_days[v_hi] then
      update public.staff_leaves
         set ends_on = v_days[v_hi], back_on = null, ended_at = null, ended_by = null
       where id = v_l.id;
    end if;
    update public.staff_leaves
       set leave_type_id = coalesce(v_types[v_hi], v_unpaid),
           starts_on = case when v_lo = 1 and not v_every then starts_on else v_days[v_lo] end
     where id = v_l.id;
    v_hi := v_lo - 1;
    while v_hi >= 1 loop
      v_lo := v_hi;
      while v_lo > 1 and v_types[v_lo - 1] is not distinct from v_types[v_hi]
            and (v_types[v_hi] is null or v_types[v_hi] <> all (v_every_day) or v_days[v_lo - 1] = v_days[v_lo] - 1) loop
        v_lo := v_lo - 1;
      end loop;
      v_every := v_types[v_hi] is not null and v_types[v_hi] = any (v_every_day);
      insert into public.staff_leaves
        (school_id, staff_id, leave_type_id, starts_on, ends_on, source, state,
         applied_by, applied_at, decided_at, absence_id, request_key)
      values
        (v_l.school_id, v_l.staff_id, coalesce(v_types[v_hi], v_unpaid),
         case when v_lo = 1 and not v_every then v_l.starts_on else v_days[v_lo] end, v_days[v_hi],
         'emergency', 'approved',
         v_l.applied_by, v_l.applied_at, v_l.decided_at, v_l.absence_id, gen_random_uuid());
      v_hi := v_lo - 1;
    end loop;
  end loop;
end;
$$;
revoke execute on function public.leave_give_freed_sick_days(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;

-- ─── 2 a without-pay answer hands the freed days on ─────────────────────────

-- As 20261121090000 made it, but for two things: the person's own lock is
-- taken first, as report_absence() takes it, so two answers for one person
-- (or an answer and a new report) wait for each other; and once a
-- without-pay answer has given paid days back, her emergency leave from that
-- day on that was without pay only for want of days takes them
-- (leave_give_freed_sick_days()).
create or replace function public.decide_emergency_pay(p_absence uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_staff uuid;
  v_e public.leave_emergencies;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_pay text := case when p_paid then 'paid' when not p_paid then 'unpaid' end;
  v_unpaid uuid;
begin
  -- The caller is on the emergency's school's staff before its rows are locked.
  select public.my_staff_id(e.school_id), e.staff_id into v_me, v_staff
  from public.leave_emergencies e where e.absence_id = p_absence;
  if v_me is null or v_pay is null then
    raise exception 'no such emergency'
      using errcode = 'check_violation', hint = 'emergency_unknown';
  end if;
  -- The person first, then the absence, as withdraw_absence() locks it: "I'm
  -- back" settling its days again and this answer wait for each other, so no
  -- day escapes it.
  perform 1 from public.staff st where st.id = v_staff for no key update;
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
    -- The paid days this gave back go to her emergencies from that day on
    -- that were without pay only because none was left (#919).
    perform public.leave_give_freed_sick_days(v_e.school_id, v_e.staff_id, v_e.starts_on, v_e.absence_id);
  end if;
end;
$$;
revoke execute on function public.decide_emergency_pay(uuid, boolean) from public, anon;
grant execute on function public.decide_emergency_pay(uuid, boolean) to authenticated;
comment on function public.decide_emergency_pay(uuid, boolean) is
  'Whoever approves her leave today decides, once and within 14 days of its last day, whether a same-day emergency is paid leave or leave without pay (the owner, 20 November 2026). Without pay moves its paid days to Leave without pay, and the days that gives back go to her later emergency leave that was without pay only for want of days (#919).';

-- ─── 3 every report of a day, for whoever decides it ────────────────────────

-- For the emergencies among p_absences that the caller may read
-- (leave_emergencies' own row rule: herself, whoever approves her leave
-- today, the principal and the admin): the periods each report was for (none
-- is whole days), the last day it stands for, and whether she came back from
-- it. A report nobody took back stands to its last day. One she took back
-- stands to the day she came back when one of its periods that day had begun
-- by then (after 08:00 on a day with no bell times), as
-- leave_sick_day_target() counts a period missed, else to the day before;
-- and it no longer stands at all when that is before its first day. Reports
-- of one day count that day between them, on whichever report the leave was
-- made for, so the approver's card reads every report that stands for a day
-- it counts (#919).
create or replace function public.leave_emergency_reports(p_absences uuid[])
returns table (absence_id uuid, period_ids uuid[], stands boolean, last_on date, came_back boolean)
language sql stable security definer set search_path = '' as $$
  select a.id, a.period_ids, x.last_on is not null, x.last_on, a.withdrawn_at is not null
  from public.leave_emergencies e
  join public.staff_absences a on a.id = e.absence_id and a.school_id = e.school_id
  cross join lateral (select (a.withdrawn_at at time zone 'Asia/Kolkata') as back_at) w
  cross join lateral (
    select case
      when a.withdrawn_at is null or w.back_at::date > a.ends_on then a.ends_on
      when w.back_at::date < a.starts_on then null
      when case
             when exists (
               select 1 from public.timetable_periods tp
               join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
               where tp.school_id = a.school_id and w.back_at::date between s.starts_on and s.ends_on
             ) then exists (
               select 1 from public.timetable_periods tp
               join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
               where tp.school_id = a.school_id and w.back_at::date between s.starts_on and s.ends_on
                 and (a.period_ids is null or tp.id = any (a.period_ids))
                 and w.back_at::date + tp.starts_at <= w.back_at
             )
             else w.back_at::date + time '08:00' <= w.back_at
           end then w.back_at::date
      when w.back_at::date > a.starts_on then w.back_at::date - 1
    end as last_on
  ) x
  where e.absence_id = any (p_absences)
    and (
      e.staff_id = public.my_staff_id(e.school_id)
      or public.is_admin(e.school_id)
      or e.school_id in (select public.schools_i_principal())
      or e.staff_id in (select public.staff_i_approve_leave())
    );
$$;
revoke execute on function public.leave_emergency_reports(uuid[]) from public, anon;
grant execute on function public.leave_emergency_reports(uuid[]) to authenticated;
comment on function public.leave_emergency_reports(uuid[]) is
  'For same-day emergencies the caller may read (herself, whoever approves her leave today, the principal, the admin): the periods each report was for, the last day it still stands for and whether she came back from it, so whoever decides a day reads every report of it (#919).';
