-- Reverse of migration 20261221160000_holidays_inside_a_leave.sql: leave is
-- counted as 20261117060000 counted it, never a day the school is closed for
-- a kind counted on school days. The school's rules on the holidays inside a
-- leave and the new functions go; the events that recorded a choice stay, as
-- the ledger always does.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Each school's choice (leave_holiday_rules). A leave that
-- counted the holidays inside it counts only its school days again, so its
-- person's days taken and days without pay go back to that count.

set lock_timeout = '10s';

drop function public.set_leave_holidays(uuid, boolean);
drop function public.leave_holidays_of(uuid, date);

-- From 20261209183000: what is waiting counted by leave_days() over the part of
-- each leave in the leave year.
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
    select l.leave_type_id,
           sum(public.leave_days(p_school, t.counts, greatest(l.starts_on, v_start), least(l.ends_on, v_end), l.half)) as w
    from public.staff_leaves l
    join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
    where l.school_id = p_school and l.staff_id = p_staff and l.state = 'applied'
      and l.starts_on <= v_end and l.ends_on >= v_start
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

-- From 20261117060000.
-- Each day an approved leave counts between two days, for one person or the
-- whole school: its type's days (school days, or every day), up to the day
-- before she came back; half a day for a half or some periods.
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
    and (t.counts = 'all_days' or public.school_open_on(p_school, d.day::date));
$$;
revoke execute on function public.leave_counted_days(uuid, uuid, date, date) from public, anon, authenticated, service_role;

-- From 20261117060000.
-- How many days a leave between two days counts, before any approval: its
-- type's days (school days or every day), half a day for a half.
-- Only the school's own staff ask: the answer shows the school's calendar.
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
          where public.school_open_on(p_school, d.day::date))::numeric
  end;
end;
$$;
revoke execute on function public.leave_days(uuid, text, date, date, text) from public, anon;
grant execute on function public.leave_days(uuid, text, date, date, text) to authenticated;
comment on function public.leave_days(uuid, text, date, date, text) is
  'How many days a leave between two days would count: school days or every day, half a day for a half. The apply form shows it before Apply.';

drop function public.leave_day_counts(uuid, text, text, date, date, date);
drop function public.leave_holidays_count_on(uuid, date);
drop table public.leave_holiday_rules;
