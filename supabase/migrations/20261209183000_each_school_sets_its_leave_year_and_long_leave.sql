-- Each school sets its leave year and how long a leave needs a plan (audit
-- F-278, part 1; build plan D-4; the owner's pick D2 and the coordinator's
-- readings of 9 December 2026).
--
-- WHY THIS EXISTS. Every school's leave year was its academic session (or
-- April to March when a day fell in none), and a leave needed a plan for her
-- classes when it ran longer than two weeks. Schools differ: some count leave
-- from January to December, and some want a plan from 10 days. So:
--   * Mrs Rao (admin) chooses the month the leave year begins, or keeps the
--     academic session. Set before any leave is counted, the new year holds
--     at once: chosen in December 2026 with nothing counted, Mrs Sharma's
--     (teacher; Class teacher of 3-A) Casual days start again on Friday
--     1 January 2027. Set once leave is counted, the current leave year
--     stays as it is, so no day already counted moves: the stretch from its
--     end to the new rule's first start is one short leave year, with each
--     kind's days a year in proportion, rounded to the half day (1 April to
--     31 December 2027 is 9 of Casual's 12).
--   * Mrs Rao chooses from how many days a leave gets a plan (15 by
--     default, today's "longer than two weeks"). It holds at once: with 10,
--     Mrs Sharma's 12-day leave gets a plan.
--   * A school that sets nothing keeps today's rules exactly.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes shape.
--   1 leave_year_rules: from which day a school's leave years begin on the
--     first of a month (or follow the academic sessions again), written only
--     by set_leave_year(). Every member of the school's staff reads it.
--   2 leave_session_year_start() and leave_session_year_end(): the old count
--     by the academic sessions, kept word for word. leave_year_start() and
--     leave_year_end() follow the rule in force on a day, and with no rule
--     are the old count exactly. leave_year_allowance(): a kind's days a
--     year in a leave year, in proportion for a short year.
--   3 leave_year_of(): the leave year of a day and its share of a full year,
--     for the screens, which no longer work it out themselves.
--   4 set_leave_year(): the admin's choice, at once or from the next leave
--     year as above; a change that waits replaces any change still waiting.
--   5 The setting long_leave_plan_days (2 to 90 days, 15 by default) joins
--     school_setting_is_valid(); long_leave_plan_days() reads it.
--   6 leave_balances(), leave_without_pay_days(), leave_settle_sick_days()
--     and leave_give_freed_sick_days() count a short year's days through
--     leave_year_allowance(); apply_long_leave_plan() takes a leave of the
--     school's length or more. Each is a copy of its latest version with only
--     that changed.
--
-- Its reverse is supabase/reverse/20261209183000_each_school_sets_its_leave_year_and_long_leave.sql.

-- ─── 1 the school's leave year rules ────────────────────────────────────────

create table public.leave_year_rules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The first day this rule counts leave years from.
  from_day date not null,
  -- The month each leave year begins on its first day; empty follows the
  -- academic sessions, as before any rule.
  starts_month smallint check (starts_month between 1 and 12),
  set_at timestamptz not null default now(),
  set_by uuid not null,
  unique (school_id, from_day),
  foreign key (set_by, school_id) references public.staff (id, school_id)
);
alter table public.leave_year_rules enable row level security;
revoke all on public.leave_year_rules from anon, authenticated;
grant select on public.leave_year_rules to authenticated;
create policy leave_year_rules_read on public.leave_year_rules
  for select to authenticated using (public.is_school_staff(school_id));
comment on table public.leave_year_rules is
  'From which day a school''s leave years begin on the first of a month, or follow its academic sessions again (audit F-278, 9 December 2026). Written only by set_leave_year(); every member of the school''s staff reads it.';

-- ─── 2 the leave year a day falls in ────────────────────────────────────────

-- The old count, word for word: the academic session a day falls in, or
-- April to March when it falls in none.
create function public.leave_session_year_start(p_school uuid, p_day date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.starts_on from public.academic_sessions s
      where s.school_id = p_school and p_day between s.starts_on and s.ends_on
      order by s.starts_on limit 1),
    make_date(extract(year from p_day)::int - case when extract(month from p_day) < 4 then 1 else 0 end, 4, 1)
  );
$$;
revoke execute on function public.leave_session_year_start(uuid, date) from public, anon, authenticated, service_role;

create function public.leave_session_year_end(p_school uuid, p_starts date) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.ends_on from public.academic_sessions s
      where s.school_id = p_school and s.starts_on = p_starts
      order by s.ends_on limit 1),
    (p_starts + interval '1 year' - interval '1 day')::date
  );
$$;
revoke execute on function public.leave_session_year_end(uuid, date) from public, anon, authenticated, service_role;

-- The first day of the leave year a day falls in: by the rule in force that
-- day, never before the rule's own first day; with no rule, the old count.
create or replace function public.leave_year_start(p_school uuid, p_day date) returns date
language sql stable security definer set search_path = '' as $$
  select case
    when r.from_day is null then public.leave_session_year_start(p_school, p_day)
    when r.starts_month is null then greatest(r.from_day, public.leave_session_year_start(p_school, p_day))
    else greatest(r.from_day, make_date(
      extract(year from p_day)::int - case when extract(month from p_day) < r.starts_month then 1 else 0 end,
      r.starts_month, 1))
  end
  from (select 1) one
  left join lateral (
    select y.from_day, y.starts_month from public.leave_year_rules y
    where y.school_id = p_school and y.from_day <= p_day
    order by y.from_day desc limit 1
  ) r on true;
$$;
revoke execute on function public.leave_year_start(uuid, date) from public, anon, authenticated, service_role;

-- The leave year's last day, for the year that starts on a day: by the rule
-- in force then, and never past the day before a later rule's first day.
create or replace function public.leave_year_end(p_school uuid, p_starts date) returns date
language sql stable security definer set search_path = '' as $$
  select least(
    case
      when r.from_day is null then public.leave_session_year_end(p_school, p_starts)
      when r.starts_month is null then public.leave_session_year_end(p_school, public.leave_session_year_start(p_school, p_starts))
      else make_date(
        extract(year from p_starts)::int + case when extract(month from p_starts) >= r.starts_month then 1 else 0 end,
        r.starts_month, 1) - 1
    end,
    (select min(y.from_day) - 1 from public.leave_year_rules y where y.school_id = p_school and y.from_day > p_starts)
  )
  from (select 1) one
  left join lateral (
    select y.from_day, y.starts_month from public.leave_year_rules y
    where y.school_id = p_school and y.from_day <= p_starts
    order by y.from_day desc limit 1
  ) r on true;
$$;
revoke execute on function public.leave_year_end(uuid, date) from public, anon, authenticated, service_role;

-- A kind's days a year in the leave year that starts on a day. A short year,
-- the first of a rule that begins between its own years' starts, has the
-- days in proportion to a full year of that rule, rounded to the half day;
-- every other year has them all. Kinds with days each time, or none, keep
-- theirs.
create function public.leave_year_allowance(p_school uuid, p_starts date, p_allowance text, p_days numeric)
returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month smallint;
  v_natural date;
  v_full_end date;
begin
  if p_days is null or p_allowance is distinct from 'year' then
    return p_days;
  end if;
  select y.starts_month into v_month from public.leave_year_rules y
  where y.school_id = p_school and y.from_day = p_starts;
  if not found then
    return p_days;
  end if;
  if v_month is null then
    v_natural := public.leave_session_year_start(p_school, p_starts);
    v_full_end := public.leave_session_year_end(p_school, v_natural);
  else
    v_natural := make_date(
      extract(year from p_starts)::int - case when extract(month from p_starts) < v_month then 1 else 0 end,
      v_month, 1);
    v_full_end := (v_natural + interval '1 year')::date - 1;
  end if;
  if v_natural = p_starts then
    return p_days;
  end if;
  return round(p_days * (public.leave_year_end(p_school, p_starts) - p_starts + 1)
               / (v_full_end - v_natural + 1) * 2) / 2;
end;
$$;
revoke execute on function public.leave_year_allowance(uuid, date, text, numeric) from public, anon, authenticated, service_role;

-- ─── 3 the leave year, for the screens ──────────────────────────────────────

-- The leave year a day falls in, its share of a full year (1 for a full
-- year), the month the school's rule in force that day begins leave years in
-- (null for the academic sessions), and the next rule waiting after that day
-- (its first day and month): School set-up › Leave reads it rather than work
-- any of it out again. Only the school's staff ask.
create function public.leave_year_of(p_school uuid, p_day date)
returns table (starts_on date, ends_on date, share numeric, starts_month smallint, next_from date, next_month smallint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date;
  v_now record;
  v_next record;
begin
  if p_day is null or not public.is_school_staff(p_school) then
    raise exception 'only the school''s staff read its leave year'
      using errcode = 'insufficient_privilege', hint = 'leave_not_staff';
  end if;
  v_start := public.leave_year_start(p_school, p_day);
  select y.starts_month into v_now from public.leave_year_rules y
  where y.school_id = p_school and y.from_day <= p_day
  order by y.from_day desc limit 1;
  select y.from_day, y.starts_month into v_next from public.leave_year_rules y
  where y.school_id = p_school and y.from_day > p_day
  order by y.from_day limit 1;
  return query select v_start, public.leave_year_end(p_school, v_start),
                      public.leave_year_allowance(p_school, v_start, 'year', 120) / 120,
                      v_now.starts_month, v_next.from_day, v_next.starts_month;
end;
$$;
revoke execute on function public.leave_year_of(uuid, date) from public, anon;
grant execute on function public.leave_year_of(uuid, date) to authenticated;
comment on function public.leave_year_of(uuid, date) is
  'The leave year a day falls in, by the school''s rule (leave_year_rules), its share of a full year (1, or less for a short year), the month of the rule in force that day (null for the academic sessions) and the next rule waiting. Read by the school''s staff.';

-- ─── 4 the admin chooses ────────────────────────────────────────────────────

-- Mrs Rao chooses the month the leave year begins (1 to 12), or the academic
-- sessions (null). With no leave counted from the earlier of the current
-- leave year's start and the new rule's, it holds from the new rule's year
-- that today falls in. Otherwise it holds from the day after the later of
-- the current leave year and the leave year of the last leave already
-- applied for (or of anyone's own days set ahead), so no day already counted
-- moves: Mrs Sharma's Casual leave applied for May 2027 keeps the year it
-- was counted in, a change already waiting included. Asking for the rule in
-- force before that day calls off every change waiting after it. Returns the
-- day the new rule holds from, or null when nothing new was needed.
create function public.set_leave_year(p_school uuid, p_month integer) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_start date;
  v_end date;
  v_new date;
  v_last date;
  v_from date;
  v_prev record;
begin
  if v_me is null or not public.is_admin(p_school) then
    raise exception 'only the admin sets the leave year'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  if p_month is not null and p_month not between 1 and 12 then
    raise exception 'a leave year begins in a month from 1 to 12'
      using errcode = 'check_violation', hint = 'leave_year_month';
  end if;
  -- One change at a time for a school.
  perform 1 from public.schools s where s.id = p_school for update;

  v_start := public.leave_year_start(p_school, v_today);
  v_end := public.leave_year_end(p_school, v_start);
  v_new := case
    when p_month is null then public.leave_session_year_start(p_school, v_today)
    else make_date(extract(year from v_today)::int - case when extract(month from v_today) < p_month then 1 else 0 end, p_month, 1)
  end;
  -- The last day already counted: leave applied for (not withdrawn,
  -- declined or cancelled, which count no day) up to its last day, or the
  -- day before she came back from one ended early; or anyone's own days
  -- set for a leave year.
  select greatest(
    (select max(coalesce(l.back_on - 1, l.ends_on)) from public.staff_leaves l
      where l.school_id = p_school and l.state not in ('withdrawn', 'declined', 'cancelled')
        and coalesce(l.back_on - 1, l.ends_on) >= least(v_start, v_new)),
    (select max(sd.year_starts_on) from public.leave_staff_days sd
      where sd.school_id = p_school and sd.year_starts_on >= least(v_start, v_new))
  ) into v_last;
  if v_last is null then
    v_from := v_new;
  else
    v_from := greatest(v_end, public.leave_year_end(p_school, public.leave_year_start(p_school, v_last))) + 1;
  end if;

  -- Every change from that day goes; the rule then in force before it stays.
  delete from public.leave_year_rules y where y.school_id = p_school and y.from_day >= v_from;
  select y.starts_month into v_prev from public.leave_year_rules y
  where y.school_id = p_school and y.from_day < v_from
  order by y.from_day desc limit 1;
  if p_month is not distinct from v_prev.starts_month then
    v_from := null;
  else
    insert into public.leave_year_rules (school_id, from_day, starts_month, set_by)
    values (p_school, v_from, p_month, v_me);
  end if;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, v_me, 'school', p_school, 'leave_year.set',
          jsonb_build_object('starts_month', p_month, 'from_day', v_from));
  return v_from;
end;
$$;
revoke execute on function public.set_leave_year(uuid, integer) from public, anon;
grant execute on function public.set_leave_year(uuid, integer) to authenticated;
comment on function public.set_leave_year(uuid, integer) is
  'The admin chooses the month the leave year begins, or the academic sessions (null): at once when no leave is counted, otherwise from the leave year after the current one and the one of the last leave already applied for, the stretch to the new rule''s first start being a short year with days in proportion (audit F-278, 9 December 2026). Returns the day it holds from.';

-- ─── 5 from how many days a leave gets a plan ───────────────────────────────
-- As 20261130120000 left it, with long_leave_plan_days.

create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, and by 20261209183000 with long_leave_plan_days.';

-- From how many days a leave gets a plan for her classes: the school's
-- setting, or 15 (today's "longer than two weeks").
create function public.long_leave_plan_days(p_school uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    -- Through numeric: a whole number stored as 10.0 passes
    -- school_setting_is_valid() but is no integer literal.
    (select (ss.value #>> '{}')::numeric::integer from public.school_settings ss
      where ss.school_id = p_school and ss.key = 'long_leave_plan_days'),
    15);
$$;
revoke execute on function public.long_leave_plan_days(uuid) from public, anon, authenticated, service_role;

-- ─── 6 counting a short year, and the plan's length ─────────────────────────

-- As 20261117060000 made it, but a short leave year's days a year are in
-- proportion (leave_year_allowance()).
-- One person's days of each leave type in the leave year a day falls in:
-- what they have (the type's, or their own), what they took (before Rahat
-- and since), what is waiting for a decision, and what is left. Left can go
-- below nothing: those days are leave without pay (decision 3). A type with
-- days each time shows its days and what was taken this year; one counting
-- against nothing shows only what was taken. Read by the person, whoever
-- approves her leave today, the principal and the admin.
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
revoke execute on function public.leave_balances(uuid, uuid, date) from public, anon;
grant execute on function public.leave_balances(uuid, uuid, date) to authenticated;
comment on function public.leave_balances(uuid, uuid, date) is
  'One person''s days of each leave type in the leave year of a day: allowed, taken, waiting and left; below nothing means leave without pay (the owner, 17 November 2026, decisions 2 and 3). Read by the person, her approvers, the principal and the admin.';

-- As 20261117060000 made it, but a short leave year's days a year are in
-- proportion (leave_year_allowance()).
-- Each person's days of leave without pay in a month, for whoever looks
-- after salaries (decision A): the days of an unpaid type, and the days of a
-- paid type beyond what the person has, counted in the order they fall (a
-- yearly type over its leave year, a type with days each time over that one
-- leave). Duty leave never counts. One number per person: no type, no note.
create or replace function public.leave_without_pay_days(p_school uuid, p_month date)
returns table (staff_id uuid, days numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_first date := date_trunc('month', p_month)::date;
  v_last date := (date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date;
  v_from date;
begin
  if p_school is null or p_month is null or p_school not in (select public.schools_i_pay()) then
    raise exception 'only whoever looks after salaries reads days without pay'
      using errcode = 'insufficient_privilege', hint = 'leave_not_yours';
  end if;
  -- Counting starts at the leave year of the month's first day; a leave with
  -- days each time that began earlier is counted from its own start.
  v_from := least(
    public.leave_year_start(p_school, v_first),
    coalesce((
      select min(l.starts_on) from public.staff_leaves l
      join public.leave_types t on t.id = l.leave_type_id and t.school_id = l.school_id
      where l.school_id = p_school and l.state = 'approved' and t.allowance = 'each_time'
        and l.starts_on < v_first and l.ends_on >= v_first
    ), v_first)
  );
  return query
  with c as (
    select c.leave_id, c.staff_id, c.leave_type_id, c.day, c.amount,
           t.paid, t.allowance, t.days as type_days,
           public.leave_year_start(p_school, c.day) as yr
    from public.leave_counted_days(p_school, null, v_from, v_last) c
    join public.leave_types t on t.id = c.leave_type_id and t.school_id = p_school
  ),
  run as (
    select c.*,
           coalesce(sd.days, public.leave_year_allowance(p_school, c.yr, c.allowance, c.type_days)) as allowed,
           case when c.allowance = 'year' then coalesce(sd.taken_before, 0) else 0 end
             + sum(c.amount) over (
                 partition by c.staff_id, c.leave_type_id,
                   case when c.allowance = 'year' then c.yr::text else c.leave_id::text end
                 order by c.day, c.leave_id
                 rows unbounded preceding
               ) as upto
    from c
    left join public.leave_staff_days sd
      on c.allowance = 'year' and sd.staff_id = c.staff_id and sd.leave_type_id = c.leave_type_id and sd.year_starts_on = c.yr
  )
  select r.staff_id,
         sum(case
               when not r.paid then r.amount
               when r.allowance = 'none' then 0
               else greatest(0, least(r.amount, r.upto - r.allowed))
             end)::numeric
  from run r
  where r.day between v_first and v_last
  group by r.staff_id
  having sum(case
               when not r.paid then r.amount
               when r.allowance = 'none' then 0
               else greatest(0, least(r.amount, r.upto - r.allowed))
             end) > 0;
end;
$$;
revoke execute on function public.leave_without_pay_days(uuid, date) from public, anon;
grant execute on function public.leave_without_pay_days(uuid, date) to authenticated;
comment on function public.leave_without_pay_days(uuid, date) is
  'Each person''s days of leave without pay in a month, for whoever looks after salaries: unpaid leave, and paid leave beyond the days a person has (the owner, 17 November 2026, decisions 3 and A). Numbers only.';

-- As 20261121090000 made it, but a short leave year's days a year are in
-- proportion (leave_year_allowance()).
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
          select t.id, coalesce(sd.days, public.leave_year_allowance(v_a.school_id, v_yr, t.allowance, t.days)) as allowed, coalesce(sd.taken_before, 0) as before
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

-- As 20261121210000 made it, but a short leave year's days a year are in
-- proportion (leave_year_allowance()). Called only by decide_emergency_pay()
-- and correct_emergency_pay(), which hold the person's lock.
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
        select t.id, coalesce(sd.days, public.leave_year_allowance(p_school, v_yr, t.allowance, t.days)) as allowed, coalesce(sd.taken_before, 0) as before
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

-- As 20261122010000 made it, but a plan is for a leave of the school's
-- long_leave_plan_days or more (15 by default, as before).
create or replace function public.apply_long_leave_plan(p_absence uuid, p_groups jsonb, p_class_teachers jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_groups jsonb := case when jsonb_typeof(p_groups) = 'array' then p_groups when p_groups is null then '[]'::jsonb end;
  v_posts jsonb := case when jsonb_typeof(p_class_teachers) = 'array' then p_class_teachers when p_class_teachers is null then '[]'::jsonb end;
  v_a record;
  v_me uuid;
  v_admin boolean;
  v_from date;
  v_item jsonb;
  v_group uuid;
  v_section uuid;
  v_staff uuid;
  v_who record;
  v_l record;
  v_r record;
  v_start date;
  v_end date;
  v_last date;
  v_gap record;
  v_her_left date;
  v_new uuid;
  v_lessons uuid[];
  v_assignments uuid[];
  v_count integer := 0;
begin
  select a.id, a.school_id, a.staff_id, a.starts_on, a.ends_on into v_a
    from public.staff_absences a
   where a.id = p_absence and a.source = 'leave' and a.withdrawn_at is null
   for update;
  if not found then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'plan_unknown';
  end if;
  -- Her last day at the school, when one is set: nothing is given back to
  -- her after it. lessons_guard() refuses a lesson for someone who has left
  -- by then, and setting the day already ended her posts and teaching on it
  -- (staff_left_ends_assignments(), 20261110120000), so a post handed over
  -- here ends on that day too.
  select st.left_on into v_her_left from public.staff st where st.id = v_a.staff_id and st.school_id = v_a.school_id;
  v_me := public.my_staff_id(v_a.school_id);
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'plan_unknown';
  end if;
  if v_me = v_a.staff_id then
    raise exception 'nobody applies the plan for their own leave'
      using errcode = 'insufficient_privilege', hint = 'plan_own';
  end if;
  v_admin := public.is_admin(v_a.school_id);
  -- Who may: whoever arranges cover for some Section, each group and post
  -- then checked against their own Sections below (her lessons in the leave
  -- are a colleague's once applied, so arranges_for_staff() would no longer
  -- find them); or the admin.
  if not v_admin and not exists (
    select 1 from public.sections sec
    where sec.school_id = v_a.school_id and sec.id in (select public.sections_i_arrange())
  ) then
    raise exception 'you do not arrange cover for her classes'
      using errcode = 'insufficient_privilege', hint = 'plan_not_yours';
  end if;
  if v_a.ends_on - v_a.starts_on + 1 < public.long_leave_plan_days(v_a.school_id) then
    raise exception 'a plan is for a leave of the school''s long-leave length or more'
      using errcode = 'check_violation', hint = 'plan_not_long';
  end if;
  -- Days already under way keep their teacher: from tomorrow at the earliest.
  v_from := greatest(v_a.starts_on, v_today + 1);
  if v_from > v_a.ends_on then
    raise exception 'her leave ends today or has ended'
      using errcode = 'check_violation', hint = 'plan_leave_over';
  end if;
  if v_groups is null or v_posts is null
     or jsonb_array_length(v_groups) + jsonb_array_length(v_posts) = 0
     or jsonb_array_length(v_groups) > 60 or jsonb_array_length(v_posts) > 20 then
    raise exception 'say which groups and posts the plan hands over, at least one'
      using errcode = 'check_violation', hint = 'plan_items';
  end if;

  -- Every check the guards make for the admin, for this caller too.
  perform set_config('rahat.checked_writer', 'apply_plan', true);

  for v_item in select e from jsonb_array_elements(v_groups) as e loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'group', '') !~ c_uuid or coalesce(v_item ->> 'staff', '') !~ c_uuid then
      raise exception 'each group names the group and the colleague'
        using errcode = 'check_violation', hint = 'plan_items';
    end if;
    v_group := (v_item ->> 'group')::uuid;
    v_staff := (v_item ->> 'staff')::uuid;
    if not v_admin and not exists (
      select 1 from public.teaching_group_sections gs
      where gs.teaching_group_id = v_group and gs.school_id = v_a.school_id
        and gs.section_id in (select public.sections_i_arrange())
    ) then
      raise exception 'you do not arrange cover for this group''s Sections (group %)', v_group
        using errcode = 'insufficient_privilege', hint = 'plan_not_yours';
    end if;
    if exists (
      select 1 from public.leave_plan_changes c
      where c.absence_id = v_a.id and c.kind = 'group' and c.teaching_group_id = v_group
    ) then
      raise exception 'this group is already handed over for her leave (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_applied_already';
    end if;
    select st.role, st.left_on into v_who
      from public.staff st where st.id = v_staff and st.school_id = v_a.school_id;
    if not found or v_staff = v_a.staff_id or v_who.role = 'admin' then
      raise exception 'a colleague on the school''s staff takes it (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_colleague';
    end if;
    if v_who.left_on is not null and v_who.left_on < v_a.ends_on then
      raise exception 'the colleague leaves the school before her leave ends (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_colleague_leaving';
    end if;

    v_last := null;
    v_lessons := '{}';
    v_assignments := '{}';
    for v_l in
      select l.id, l.school_id, l.session_id, l.period_id, l.weekday, l.teaching_group_id, l.room_id,
             l.valid_from, l.valid_to, coalesce(l.valid_to, s.ends_on) as runs_to
        from public.lessons l
        join public.academic_sessions s on s.id = l.session_id and s.school_id = l.school_id
       where l.school_id = v_a.school_id and l.teaching_group_id = v_group and l.staff_id = v_a.staff_id
         and l.valid_from <= v_a.ends_on and coalesce(l.valid_to, s.ends_on) >= v_from
       order by l.weekday, l.period_id, l.valid_from
       for update of l
    loop
      v_start := greatest(v_from, v_l.valid_from);
      v_end := least(v_a.ends_on, v_l.runs_to);
      -- The class has a teacher of its own those days, so a cover of it is called off.
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'plan_applied'
       where s.lesson_id = v_l.id and s.school_id = v_a.school_id and s.cancelled_at is null
         and s.on_date between v_start and v_end;
      if v_l.valid_from < v_start then
        update public.lessons set valid_to = v_start - 1 where id = v_l.id;
        insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
        values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_staff, v_l.room_id, v_start, v_end)
        returning id into v_new;
        v_lessons := v_lessons || v_new;
      else
        -- Not taught yet: the lesson itself goes to the colleague for those days.
        update public.lessons set staff_id = v_staff, valid_to = v_end where id = v_l.id;
        v_lessons := v_lessons || v_l.id;
      end if;
      if v_end < v_l.runs_to and (v_her_left is null or v_her_left > v_end) then
        insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
        values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_a.staff_id, v_l.room_id, v_end + 1, v_l.valid_to);
      end if;
      v_last := greatest(coalesce(v_last, v_end), v_end);
    end loop;
    if v_last is null then
      raise exception 'she teaches this group no lesson during her leave (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_not_hers';
    end if;
    -- Their teaching assignment for the days of those that no assignment of
    -- theirs to the group covers already, so they reach its children all
    -- through her leave.
    for v_gap in
      select lower(r) as from_on, upper(r) - 1 as to_on
        from unnest(
          datemultirange(daterange(v_from, v_last, '[]'))
          - coalesce((
              select range_agg(daterange(ta.valid_from, ta.valid_to, '[]'))
                from public.teaching_assignments ta
               where ta.staff_id = v_staff and ta.teaching_group_id = v_group and ta.school_id = v_a.school_id
            ), '{}'::datemultirange)
        ) as r
    loop
      insert into public.teaching_assignments (school_id, staff_id, teaching_group_id, valid_from, valid_to)
      values (v_a.school_id, v_staff, v_group, v_gap.from_on, v_gap.to_on)
      returning id into v_new;
      v_assignments := v_assignments || v_new;
    end loop;
    insert into public.leave_plan_changes
      (school_id, absence_id, leave_staff_id, kind, teaching_group_id, staff_id, from_on, to_on, applied_by, lesson_ids, assignment_ids)
    values (v_a.school_id, v_a.id, v_a.staff_id, 'group', v_group, v_staff, v_from, v_last, v_me, v_lessons, v_assignments);
    v_count := v_count + 1;
  end loop;

  for v_item in select e from jsonb_array_elements(v_posts) as e loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'section', '') !~ c_uuid or coalesce(v_item ->> 'staff', '') !~ c_uuid then
      raise exception 'each post names the Section and the stand-in'
        using errcode = 'check_violation', hint = 'plan_items';
    end if;
    v_section := (v_item ->> 'section')::uuid;
    v_staff := (v_item ->> 'staff')::uuid;
    if not v_admin and v_section not in (select public.sections_i_arrange()) then
      raise exception 'you do not arrange cover for this Section (section %)', v_section
        using errcode = 'insufficient_privilege', hint = 'plan_not_yours';
    end if;
    if exists (
      select 1 from public.leave_plan_changes c
      where c.absence_id = v_a.id and c.kind = 'class_teacher' and c.section_id = v_section
    ) then
      raise exception 'this Section''s Class teacher post is already handed over for her leave (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_applied_already';
    end if;
    select st.role, st.left_on into v_who
      from public.staff st where st.id = v_staff and st.school_id = v_a.school_id;
    if not found or v_staff = v_a.staff_id or v_who.role = 'admin' then
      raise exception 'a colleague on the school''s staff stands in (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_colleague';
    end if;
    if v_who.left_on is not null and v_who.left_on < v_a.ends_on then
      raise exception 'the stand-in leaves the school before her leave ends (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_colleague_leaving';
    end if;
    select ra.id, ra.valid_from, ra.valid_to into v_r
      from public.responsibility_assignments ra
     where ra.school_id = v_a.school_id and ra.section_id = v_section and ra.code = 'class_teacher'
       and ra.staff_id = v_a.staff_id
       and ra.valid_from <= v_from and (ra.valid_to is null or ra.valid_to >= v_from)
     for update;
    if not found then
      raise exception 'she is not this Section''s Class teacher then (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_not_hers';
    end if;
    -- A post that begins on the plan's first day has no day before it to end
    -- on; School set-up hands it over instead, as it does any other.
    if v_r.valid_from >= v_from then
      raise exception 'her post begins on the first day of the plan (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_post_starts';
    end if;
    v_end := least(v_a.ends_on, coalesce(v_r.valid_to, v_a.ends_on));
    update public.responsibility_assignments set valid_to = v_from - 1 where id = v_r.id;
    insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from, valid_to)
    values (v_a.school_id, v_staff, 'class_teacher', v_section, v_from, v_end)
    returning id into v_new;
    if (v_r.valid_to is null or v_r.valid_to > v_a.ends_on) and (v_her_left is null or v_her_left > v_a.ends_on) then
      insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from, valid_to)
      values (v_a.school_id, v_a.staff_id, 'class_teacher', v_section, v_a.ends_on + 1, v_r.valid_to);
    end if;
    insert into public.leave_plan_changes (school_id, absence_id, leave_staff_id, kind, section_id, staff_id, from_on, to_on, applied_by, post_id)
    values (v_a.school_id, v_a.id, v_a.staff_id, 'class_teacher', v_section, v_staff, v_from, v_end, v_me, v_new);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke execute on function public.apply_long_leave_plan(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.apply_long_leave_plan(uuid, jsonb, jsonb) to authenticated;
comment on function public.apply_long_leave_plan(uuid, jsonb, jsonb) is
  'Apply on the plan for a long leave, all or nothing: hands her teaching groups ([{group, staff}]) and Class teacher posts ([{section, staff}]) to colleagues from her first day (tomorrow once it has begun) to her last, calling off covers of those lessons then, with every guard''s check made. By whoever arranges cover for a Section of each, or the admin; never herself; each once.';
