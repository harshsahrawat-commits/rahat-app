-- Each school chooses whether the holidays inside one leave count as leave
-- days (audit F-278, part 2; build plan D-5; Harsh's option (a) of
-- 9 December 2026 and the coordinator's reading 2 of the same day).
--
-- WHY THIS EXISTS. A kind of leave counted on school days never counts a day
-- the school is closed. Some schools count the holidays a leave runs through,
-- so a long weekend is not made cheaply out of two days of leave. So:
--   * With the rule on, Mrs Sharma's (teacher; Class teacher of 3-A) one
--     leave from Friday 11 to Monday 14 December counts 4 days: the Saturday
--     and Sunday inside it count. With it off, the usual setting, 2.
--   * Only a holiday INSIDE one leave counts: a closed day with a day of that
--     same leave the school is open on before it and another after it. A
--     leave from Saturday to Monday counts the Monday alone, and holidays
--     between two separate leaves never count (Harsh: the real sandwich rule
--     is settled with each school when it starts on Rahat).
--   * Only kinds counted on school days follow it; a kind counted on every
--     day counts every day already. A half day is one day and has no inside.
--   * Mrs Rao (admin) turns it on or off. Before any leave is counted in the
--     current leave year it holds at once, from that year's first day; once
--     leave is counted, from the next leave year (after the one of the last
--     leave already applied for), so no day already counted changes.
--   * A school that sets nothing keeps today's count exactly.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes shape.
--   1 leave_holiday_rules: from which day a school counts the holidays
--     inside a leave, or stops, written only by set_leave_holidays(). Every
--     member of the school's staff reads it.
--   2 leave_holidays_count_on(): whether the rule is on for a day (off with
--     no rule). leave_day_counts(): whether one day of a leave counts.
--   3 leave_counted_days() and leave_days() count through leave_day_counts();
--     each is its version of 20261117060000 with only that changed, so every
--     count built on them (days taken, days without pay) follows. A sick
--     day's leave counts what she missed and never takes in a holiday.
--     leave_balances() counts what is waiting over each leave's own days.
--   4 leave_holidays_of(): the rule on a day and the change waiting, for
--     School set-up › Leave. set_leave_holidays(): the admin's choice.
--
-- Its reverse is supabase/reverse/20261221160000_holidays_inside_a_leave.sql.

set lock_timeout = '10s';

-- ─── 1 the school's rule ────────────────────────────────────────────────────

create table public.leave_holiday_rules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The first day this rule holds from.
  from_day date not null,
  -- Whether a holiday inside one leave counts as a day of it.
  counts boolean not null,
  set_at timestamptz not null default now(),
  set_by uuid not null,
  unique (school_id, from_day),
  foreign key (set_by, school_id) references public.staff (id, school_id)
);
alter table public.leave_holiday_rules enable row level security;
revoke all on public.leave_holiday_rules from anon, authenticated;
grant select on public.leave_holiday_rules to authenticated;
create policy leave_holiday_rules_read on public.leave_holiday_rules
  for select to authenticated using (public.is_school_staff(school_id));
comment on table public.leave_holiday_rules is
  'From which day a school counts the holidays inside one leave as days of it, or stops (audit F-278 part 2, 9 December 2026). Written only by set_leave_holidays(); every member of the school''s staff reads it.';

-- ─── 2 whether a day counts ─────────────────────────────────────────────────

-- Whether the school counts the holidays inside a leave on a day: the rule
-- in force then, off with none.
create function public.leave_holidays_count_on(p_school uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select r.counts from public.leave_holiday_rules r
      where r.school_id = p_school and r.from_day <= p_day
      order by r.from_day desc limit 1),
    false
  );
$$;
revoke execute on function public.leave_holidays_count_on(uuid, date) from public, anon, authenticated, service_role;

-- Whether one day of a leave from p_first to p_last counts: every day for a
-- kind counted on every day; otherwise a day the school is open, or, while
-- the school counts the holidays inside a leave, a closed day with a day of
-- the same leave the school is open on before it and another after it. A
-- half day is one day, so nothing is inside it. 'open_days' asks for the
-- days the school was open and never a holiday inside: the Staff page's
-- "leave taken", which counts the school days she was away whatever the
-- kind (lib/staff-page/read.ts).
create function public.leave_day_counts(p_school uuid, p_counts text, p_half text, p_first date, p_last date, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_counts = 'all_days'
      or public.school_open_on(p_school, p_day)
      or (p_half is null and p_counts = 'school_days'
          and p_day > p_first and p_day < p_last
          and public.leave_holidays_count_on(p_school, p_day)
          and exists (select 1 from generate_series(p_first, p_day - 1, interval '1 day') b(day)
                       where public.school_open_on(p_school, b.day::date))
          and exists (select 1 from generate_series(p_day + 1, p_last, interval '1 day') a(day)
                       where public.school_open_on(p_school, a.day::date)));
$$;
revoke execute on function public.leave_day_counts(uuid, text, text, date, date, date) from public, anon, authenticated, service_role;

-- ─── 3 the counts ───────────────────────────────────────────────────────────

-- As 20261117060000 made it, each day asked of leave_day_counts() over the
-- leave's own days (to the day before she came back), not only the stretch
-- asked about, so a holiday inside a leave counts the same in any count. A
-- sick day's leave (source 'emergency') counts what she missed, as it always
-- has, so it never takes in a holiday: Mrs Sharma off sick from Friday to
-- Monday is charged the Friday and the Monday. Its days are chosen one open
-- day at a time (leave_settle_sick_days()), and a holiday counted between
-- them would take days nobody chose.
create or replace function public.leave_counted_days(p_school uuid, p_staff uuid, p_from date, p_to date)
returns table (leave_id uuid, staff_id uuid, leave_type_id uuid, day date, amount numeric)
language sql stable security definer set search_path = '' as $$
  select l.id, l.staff_id, l.leave_type_id, d.day::date,
         case when l.half is null then 1.0 else 0.5 end
  from public.staff_leaves l
  join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
  cross join lateral generate_series(
    greatest(l.starts_on, p_from),
    least(l.ends_on, coalesce(l.back_on - 1, l.ends_on), p_to),
    interval '1 day'
  ) as d(day)
  where l.school_id = p_school and l.state = 'approved'
    and (p_staff is null or l.staff_id = p_staff)
    and l.starts_on <= p_to and l.ends_on >= p_from
    and case when l.source = 'emergency'
             then t.counts = 'all_days' or public.school_open_on(p_school, d.day::date)
             else public.leave_day_counts(p_school, t.counts, l.half, l.starts_on,
                                          least(l.ends_on, coalesce(l.back_on - 1, l.ends_on)), d.day::date)
        end;
$$;
revoke execute on function public.leave_counted_days(uuid, uuid, date, date) from public, anon, authenticated, service_role;

-- As 20261117060000 made it, each day asked of leave_day_counts() over the
-- days asked about, which are the leave's own when the form asks.
create or replace function public.leave_days(p_school uuid, p_counts text, p_from date, p_to date, p_half text) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_school_staff(p_school) then
    raise exception 'only the school''s staff count its days'
      using errcode = 'insufficient_privilege', hint = 'leave_not_staff';
  end if;
  if p_from is null or p_to is null or p_to > p_from + 366 then
    raise exception 'count at most a year'
      using errcode = 'check_violation', hint = 'leave_when';
  end if;
  return case
    when p_to < p_from then 0::numeric
    when p_half is not null then case when p_counts = 'all_days' or public.school_open_on(p_school, p_from) then 0.5 else 0 end
    when p_counts = 'all_days' then (p_to - p_from + 1)::numeric
    else (select count(*) from generate_series(p_from, p_to, interval '1 day') as d(day)
          where public.leave_day_counts(p_school, p_counts, p_half, p_from, p_to, d.day::date))::numeric
  end;
end;
$$;
revoke execute on function public.leave_days(uuid, text, date, date, text) from public, anon;
grant execute on function public.leave_days(uuid, text, date, date, text) to authenticated;
comment on function public.leave_days(uuid, text, date, date, text) is
  'How many days a leave between two days would count: school days or every day, half a day for a half, and the holidays inside it while the school counts them (leave_holiday_rules). The apply form shows it before Apply. ''open_days'' counts the days the school was open and no holiday inside, for the Staff page.';

-- As 20261209183000 made it, but what is waiting counts each day as
-- leave_counted_days() will once the leave is approved, over the leave's own
-- days and not only the part of it in this leave year (leave_days() alone
-- would miss a holiday on the year's first day inside a leave that began
-- before it). Read by the person, whoever approves her leave today, the
-- principal and the admin.
create or replace function public.leave_balances(p_school uuid, p_staff uuid, p_day date)
returns table (
  leave_type_id uuid, name text, paid boolean, allowance text, retired boolean,
  days_allowed numeric, days_taken numeric, days_waiting numeric, days_left numeric,
  year_starts_on date, year_ends_on date
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date;
  v_end date;
begin
  if p_day is null or not exists (select 1 from public.staff st where st.id = p_staff and st.school_id = p_school) then
    raise exception 'no such member of staff'
      using errcode = 'check_violation', hint = 'leave_not_staff';
  end if;
  -- coalesce: for someone not on this school's staff my_staff_id() is null,
  -- and a null here would let them through.
  if not (
    coalesce(p_staff = public.my_staff_id(p_school), false)
    or public.is_admin(p_school)
    or p_school in (select public.schools_i_principal())
    or p_staff in (select public.staff_i_approve_leave())
  ) then
    raise exception 'only she, whoever approves her leave, the principal and the admin read her days'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  v_start := public.leave_year_start(p_school, p_day);
  v_end := public.leave_year_end(p_school, v_start);
  return query
  with counted as (
    select c.leave_type_id, sum(c.amount) as taken
    from public.leave_counted_days(p_school, p_staff, v_start, v_end) c
    group by c.leave_type_id
  ),
  waiting as (
    -- Each day of the leave in this leave year, asked of leave_day_counts()
    -- over the leave's own days, as leave_counted_days() will count it once
    -- approved: a holiday inside it that falls on this year's first day
    -- counts here too.
    select l.leave_type_id,
           sum(case when l.half is not null then 0.5 else 1.0 end) as w
    from public.staff_leaves l
    join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
    cross join lateral generate_series(greatest(l.starts_on, v_start), least(l.ends_on, v_end), interval '1 day') as d(day)
    where l.school_id = p_school and l.staff_id = p_staff and l.state = 'applied'
      and l.starts_on <= v_end and l.ends_on >= v_start
      and public.leave_day_counts(p_school, t.counts, l.half, l.starts_on, l.ends_on, d.day::date)
    group by l.leave_type_id
  )
  select t.id, t.name, t.paid, t.allowance, t.retired_at is not null,
         case when t.allowance = 'none' then null else coalesce(sd.days, public.leave_year_allowance(p_school, v_start, t.allowance, t.days)) end,
         coalesce(sd.taken_before, 0) + coalesce(c.taken, 0),
         coalesce(w.w, 0),
         case when t.allowance = 'year'
              then coalesce(sd.days, public.leave_year_allowance(p_school, v_start, t.allowance, t.days)) - coalesce(sd.taken_before, 0) - coalesce(c.taken, 0) end,
         v_start, v_end
  from public.leave_types t
  -- A person's own days and days before Rahat are for yearly types only, as
  -- leave_without_pay_days() and the sick day read them.
  left join public.leave_staff_days sd
    on t.allowance = 'year' and sd.leave_type_id = t.id and sd.staff_id = p_staff and sd.year_starts_on = v_start
  left join counted c on c.leave_type_id = t.id
  left join waiting w on w.leave_type_id = t.id
  where t.school_id = p_school
    and (t.retired_at is null or c.taken is not null or sd.taken_before > 0)
  order by t.sort_order, t.name;
end;
$$;
revoke execute on function public.leave_balances(uuid, uuid, date) from public, anon;
grant execute on function public.leave_balances(uuid, uuid, date) to authenticated;

-- ─── 4 what School set-up › Leave reads, and the admin's choice ─────────────

-- The rule on a day (off with none) and each change waiting after it, the
-- soonest first, one row each; one row with no change when none waits. Two
-- can wait: a change made once leave was counted in the next leave year too
-- holds from the year after it, and the one before it stays for that year.
create function public.leave_holidays_of(p_school uuid, p_day date)
returns table (counts boolean, next_from date, next_counts boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_now boolean;
begin
  if p_day is null or not public.is_school_staff(p_school) then
    raise exception 'only the school''s staff read its leave rules'
      using errcode = 'insufficient_privilege', hint = 'leave_not_staff';
  end if;
  v_now := public.leave_holidays_count_on(p_school, p_day);
  return query
    select v_now, r.from_day, r.counts from public.leave_holiday_rules r
    where r.school_id = p_school and r.from_day > p_day
    order by r.from_day;
  if not found then
    return query select v_now, null::date, null::boolean;
  end if;
end;
$$;
revoke execute on function public.leave_holidays_of(uuid, date) from public, anon;
grant execute on function public.leave_holidays_of(uuid, date) to authenticated;
comment on function public.leave_holidays_of(uuid, date) is
  'Whether the school counts the holidays inside one leave on a day, and each change waiting (its first day and its choice), the soonest first. Read by the school''s staff.';

-- Mrs Rao turns counting the holidays inside a leave on or off. With no
-- leave counted from the current leave year's first day, it holds from that
-- day. Otherwise it holds from the day after the later of the current leave
-- year and the leave year of the last leave already applied for (or of
-- anyone's own days set ahead), so no day already counted changes. Asking
-- for the rule in force before that day calls off every change waiting
-- after it. Returns the day the choice holds from, or null when nothing new
-- was needed.
create function public.set_leave_holidays(p_school uuid, p_counts boolean) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_start date;
  v_end date;
  v_last date;
  v_from date;
begin
  if v_me is null or not public.is_admin(p_school) then
    raise exception 'only the admin chooses how leave is counted'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if p_counts is null then
    raise exception 'say whether the holidays inside a leave count'
      using errcode = 'check_violation', hint = 'leave_holidays_choice';
  end if;
  -- One change at a time for a school, and none beside a change of the leave year.
  perform 1 from public.schools s where s.id = p_school for update;

  v_start := public.leave_year_start(p_school, v_today);
  v_end := public.leave_year_end(p_school, v_start);
  -- The last day already counted, as set_leave_year() reads it
  -- (20261209183000): leave applied for (not withdrawn, declined or
  -- cancelled, which count no day) up to its last day, or the day before
  -- she came back from one ended early; or anyone's own days set for a
  -- leave year.
  select greatest(
    (select max(coalesce(l.back_on - 1, l.ends_on)) from public.staff_leaves l
      where l.school_id = p_school and l.state not in ('withdrawn', 'declined', 'cancelled')
        and coalesce(l.back_on - 1, l.ends_on) >= v_start),
    (select max(sd.year_starts_on) from public.leave_staff_days sd
      where sd.school_id = p_school and sd.year_starts_on >= v_start)
  ) into v_last;
  if v_last is null then
    v_from := v_start;
  else
    v_from := greatest(v_end, public.leave_year_end(p_school, public.leave_year_start(p_school, v_last))) + 1;
  end if;

  -- Every change from that day goes; the rule then in force before it stays.
  delete from public.leave_holiday_rules r where r.school_id = p_school and r.from_day >= v_from;
  if p_counts = public.leave_holidays_count_on(p_school, v_from - 1) then
    v_from := null;
  else
    insert into public.leave_holiday_rules (school_id, from_day, counts, set_by)
    values (p_school, v_from, p_counts, v_me);
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, v_me, 'school', p_school, 'leave_holidays.set',
          jsonb_build_object('counts', p_counts, 'from_day', v_from));
  return v_from;
end;
$$;
revoke execute on function public.set_leave_holidays(uuid, boolean) from public, anon;
grant execute on function public.set_leave_holidays(uuid, boolean) to authenticated;
comment on function public.set_leave_holidays(uuid, boolean) is
  'The admin chooses whether the holidays inside one leave count as days of it (audit F-278 part 2): at once when no leave is counted in the current leave year, otherwise from the leave year after the current one and the one of the last leave already applied for. Returns the day it holds from, or null when nothing new was needed.';
