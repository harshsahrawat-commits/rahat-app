-- Rahat's own plan for a long leave is kept (staff leave, docs/leave.md, "The
-- plan for a long leave"; the owner's audit answer F-279 of 5 December 2026).
--
-- WHY THIS EXISTS. Until now the plan was matched from timetables by rules
-- each time the page opened. The owner decided a model writes it, because it
-- has to look at her responsibilities and at the exams, tests and events
-- during her leave, and then say who can take what or whether to hire. That
-- takes half a minute and costs a few cents, so it is written once and kept.
-- Picture Mrs Sharma, away from 4 January to 31 March: her approver opens the
-- plan while deciding, and Mr Verma, the Substitution in Charge, reads the
-- same plan once her leave is approved.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes.
--   1 long_leave_plans: one row for each leave with a plan, holding the plan,
--     a fingerprint of the facts it was made from, and whether Rahat is
--     writing it now.
--   2 long_leaves_i_plan(): the leaves whose plan the signed-in person sees,
--     as the page lists them: the admin and whoever approves her leave, from
--     her application on; whoever arranges substitutions for one of her
--     classes, once it is approved and was applied for (the page lists no
--     sickness reported the same day to them); never herself.
--     long_leave_i_plan_from(staff, first day) finds the one the page is on:
--     whoever arranges substitutions reads no leave, so knows only its days.
--   3 long_leave_tests(staff, first day): the names and dates of her classes'
--     tests during that leave, for the same people. Never a mark. Most of
--     them could not read a test before its marks are published, and a plan
--     that cannot see the 3-B test on 15 February is no plan.
--   4 long_leave_plan_begin() and long_leave_plan_save(), for Rahat's server
--     alone, so nobody can write a plan in Rahat's name: one writing at a
--     time, at most six a day for a leave, and only the writing that is
--     running keeps its plan.
--
-- A leave has a plan while it is as long as the school's long leave and not
-- over, her early return counted, as the page has it (isLongLeave(),
-- readLongLeavesIApprove()): long_leave_last_day() decides it here for all
-- four, so a one-day sick leave opens no test to anyone.
--
-- The kind of leave and her note are nowhere here (follow-up A, 17 November
-- 2026).
--
-- Reverse: supabase/reverse/20261224150000_rahat_keeps_its_plan_for_a_long_leave.sql.

-- ─── §1 the plan ────────────────────────────────────────────────────────────

create table public.long_leave_plans (
  leave_id uuid primary key references public.staff_leaves (id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The plan as lib/leave/rahat-plan.ts reads it, the model that wrote it, and
  -- the fingerprint of the facts it was made from. Null until the first one.
  plan jsonb,
  model text,
  made_from text,
  made_at timestamptz,
  -- Rahat is writing one now: which writing, from which facts, since when.
  writing_id uuid,
  writing_from text,
  writing_since timestamptz,
  -- How many writings began on that day (India).
  tries_on date not null,
  tries integer not null default 1,
  constraint long_leave_plans_whole_check check (
    (plan is null) = (made_at is null) and (plan is null) = (made_from is null) and (plan is null) = (model is null)
  ),
  constraint long_leave_plans_writing_check check (
    (writing_id is null) = (writing_since is null) and (writing_id is null) = (writing_from is null)
  ),
  constraint long_leave_plans_plan_check check (plan is null or (jsonb_typeof(plan) = 'object' and octet_length(plan::text) <= 100000))
);
comment on table public.long_leave_plans is
  'Rahat''s plan for a long leave (docs/leave.md, "The plan for a long leave"), one for each leave: a suggestion, never a change. Read by those long_leaves_i_plan() names; written only by long_leave_plan_begin() and long_leave_plan_save(), for Rahat''s server.';
create index long_leave_plans_school_idx on public.long_leave_plans (school_id);

alter table public.long_leave_plans enable row level security;
revoke all on public.long_leave_plans from anon, authenticated, service_role;
grant select on public.long_leave_plans to authenticated;

-- ─── §2 whose plan the person sees ──────────────────────────────────────────

-- The last day of a leave that has a plan, null when it has none: shorter than
-- the school's long leave, or over.
create function public.long_leave_last_day(p_school uuid, p_starts_on date, p_ends_on date, p_back_on date) returns date
language sql stable security definer set search_path = '' as $$
  select e.last_day
  from (select least(p_ends_on, p_back_on - 1) as last_day) e
  where e.last_day >= (now() at time zone 'Asia/Kolkata')::date
    and e.last_day - p_starts_on + 1 >= public.long_leave_plan_days(p_school);
$$;
revoke execute on function public.long_leave_last_day(uuid, date, date, date) from public, anon, authenticated, service_role;

create function public.long_leaves_i_plan() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select l.id
  from public.staff_leaves l
  cross join lateral (select public.long_leave_last_day(l.school_id, l.starts_on, l.ends_on, l.back_on) as last_day) d
  where l.state in ('applied', 'approved')
    and d.last_day is not null
    and l.staff_id is distinct from public.my_staff_id(l.school_id)
    and (
      l.staff_id in (select public.staff_i_approve_leave())
      or public.is_admin(l.school_id)
      or (
        l.state = 'approved'
        and l.source <> 'emergency'
        and l.school_id in (select public.schools_i_arrange())
        -- "Back today", pressed once school has begun, withdraws the absence
        -- at once, though her first day back is tomorrow.
        and exists (
          select 1 from public.staff_absences ab
          where ab.id = l.absence_id and ab.school_id = l.school_id and ab.withdrawn_at is null
        )
        and (
          -- A lesson of hers in one of those classes during it, today or
          -- later. One with no end day ends with its school year (#1454).
          exists (
            select 1 from public.lessons ls
            join public.academic_sessions ses on ses.id = ls.session_id and ses.school_id = ls.school_id
            join public.teaching_group_sections gs on gs.teaching_group_id = ls.teaching_group_id and gs.school_id = ls.school_id
            where ls.school_id = l.school_id and ls.staff_id = l.staff_id
              and ls.valid_from <= d.last_day and coalesce(ls.valid_to, ses.ends_on) >= greatest(l.starts_on, (now() at time zone 'Asia/Kolkata')::date)
              and gs.section_id in (select public.sections_i_arrange())
          )
          -- Apply handed her classes over: none of her own lessons runs then.
          or exists (
            select 1 from public.leave_plan_changes c
            left join public.teaching_group_sections gs on gs.teaching_group_id = c.teaching_group_id and gs.school_id = c.school_id
            where c.absence_id = l.absence_id and c.school_id = l.school_id
              and coalesce(c.section_id, gs.section_id) in (select public.sections_i_arrange())
          )
        )
      )
    );
$$;
revoke execute on function public.long_leaves_i_plan() from public, anon;
grant execute on function public.long_leaves_i_plan() to authenticated;
comment on function public.long_leaves_i_plan() is
  'The long leaves not yet over, waiting or approved, whose plan the signed-in person may see: the admin and whoever approves her leave, and once it is approved whoever arranges substitutions for one of her classes, a sickness reported the same day left out. Never her own.';

-- The leave of this person from this day whose plan the signed-in person sees.
-- Two long ones can begin on one day, a sickness reported beside a leave still
-- waiting: the one applied for has the plan, here and in long_leave_plan_begin().
create function public.long_leave_i_plan_from(p_staff uuid, p_starts_on date) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.id
  from public.staff_leaves l
  where l.staff_id = p_staff and l.starts_on = p_starts_on
    and l.id in (select public.long_leaves_i_plan())
  order by l.source = 'emergency', l.applied_at, l.id
  limit 1;
$$;
revoke execute on function public.long_leave_i_plan_from(uuid, date) from public, anon;
grant execute on function public.long_leave_i_plan_from(uuid, date) to authenticated;
comment on function public.long_leave_i_plan_from(uuid, date) is
  'The long leave of one person from one first day whose plan the signed-in person sees (long_leaves_i_plan()), null when there is none; the one applied for when a sickness begins the same day.';

create policy long_leave_plans_read on public.long_leave_plans for select to authenticated
  using (leave_id in (select public.long_leaves_i_plan()));

-- ─── §3 her classes' tests during the leave ─────────────────────────────────

create function public.long_leave_tests(p_staff uuid, p_starts_on date)
returns table (teaching_group_id uuid, name text, held_on date, marks_due_on date)
language sql stable security definer set search_path = '' as $$
  with leave as (
    select l.school_id, l.staff_id, l.absence_id, l.starts_on,
           public.long_leave_last_day(l.school_id, l.starts_on, l.ends_on, l.back_on) as ends_on
    from public.staff_leaves l
    where l.id = public.long_leave_i_plan_from(p_staff, p_starts_on)
  ), hers as (
    -- The days of the leave each class would be hers: by her own lessons, or
    -- handed to a colleague for it by Apply (the change itself begins with the
    -- leave), by the colleague's lessons of it, each on its own days until she
    -- is back. Apply's own count while they are still the colleague's. What the
    -- admin has made since, under an id Apply never knew, counts once one of
    -- Apply's is gone, given to someone else or cut short, so it may stand in
    -- for that one; while all of them stand, it is a lesson more and moves
    -- nothing. The timetable screen starts a new lesson on the day it is made,
    -- so it may begin before the leave; one from before Apply was never hers.
    select ls.teaching_group_id, greatest(ls.valid_from, leave.starts_on) as from_on,
           least(coalesce(ls.valid_to, ses.ends_on), leave.ends_on) as to_on
    from leave
    join public.lessons ls on ls.school_id = leave.school_id and ls.staff_id = leave.staff_id
    join public.academic_sessions ses on ses.id = ls.session_id and ses.school_id = ls.school_id
    union
    select c.teaching_group_id, greatest(ls.valid_from, c.from_on),
           least(coalesce(ls.valid_to, c.to_on), coalesce(c.ended_on - 1, c.to_on), leave.ends_on)
    from leave
    join public.leave_plan_changes c on c.absence_id = leave.absence_id and c.school_id = leave.school_id
    join public.lessons ls on ls.school_id = c.school_id
      and ls.teaching_group_id = c.teaching_group_id and ls.staff_id = c.staff_id
    where ls.id = any (c.lesson_ids)
       or (ls.valid_from >= (c.applied_at at time zone 'Asia/Kolkata')::date
           and (select count(*) from public.lessons o
                where o.id = any (c.lesson_ids) and o.school_id = c.school_id
                  and o.teaching_group_id = c.teaching_group_id and o.staff_id = c.staff_id
                  and (o.valid_to is null or o.valid_to >= c.to_on)) < cardinality(c.lesson_ids))
  )
  select a.teaching_group_id, a.name, a.conducted_on, a.marks_due_on
  from leave
  join public.assessments a on a.school_id = leave.school_id
  where a.archived_at is null
    and exists (
      select 1 from hers h
      where h.teaching_group_id = a.teaching_group_id
        and (a.conducted_on between h.from_on and h.to_on or a.marks_due_on between h.from_on and h.to_on)
    )
  order by coalesce(a.conducted_on, a.marks_due_on), a.name, a.id;
$$;
revoke execute on function public.long_leave_tests(uuid, date) from public, anon;
grant execute on function public.long_leave_tests(uuid, date) to authenticated;
comment on function public.long_leave_tests(uuid, date) is
  'The names and dates of the tests of her classes that are held, or whose marks are due, during one leave, for those who see its plan (long_leaves_i_plan()). Never a mark.';

-- ─── §4 written by Rahat's server alone ─────────────────────────────────────

-- Says Rahat begins a plan from these facts, and names the writing. Null when
-- another began in the last five minutes, when six began today, or when no
-- such leave has a plan: the caller then writes nothing.
create function public.long_leave_plan_begin(p_school uuid, p_staff uuid, p_starts_on date, p_from text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_leave uuid;
  v_writing uuid := gen_random_uuid();
begin
  if coalesce(btrim(p_from), '') = '' then
    raise exception 'a plan is made from named facts' using errcode = 'check_violation', hint = 'leave_plan_facts';
  end if;
  -- As long_leave_i_plan_from() chooses.
  select l.id into v_leave
  from public.staff_leaves l
  where l.school_id = p_school and l.staff_id = p_staff and l.starts_on = p_starts_on
    and l.state in ('applied', 'approved')
    and public.long_leave_last_day(l.school_id, l.starts_on, l.ends_on, l.back_on) is not null
  order by l.source = 'emergency', l.applied_at, l.id
  limit 1;
  if v_leave is null then
    return null;
  end if;
  insert into public.long_leave_plans as p (leave_id, school_id, writing_id, writing_from, writing_since, tries_on, tries)
  values (v_leave, p_school, v_writing, p_from, now(), v_today, 1)
  on conflict (leave_id) do update
    set writing_id = excluded.writing_id,
        writing_from = excluded.writing_from,
        writing_since = excluded.writing_since,
        tries = case when p.tries_on = v_today then p.tries + 1 else 1 end,
        tries_on = v_today
    where (p.writing_since is null or p.writing_since < now() - interval '5 minutes')
      and (p.tries_on <> v_today or p.tries < 6);
  return case when found then v_writing end;
end;
$$;
revoke execute on function public.long_leave_plan_begin(uuid, uuid, date, text) from public, anon, authenticated;
grant execute on function public.long_leave_plan_begin(uuid, uuid, date, text) to service_role;

-- Keeps the plan this writing made, or with no plan says it failed, which
-- leaves the plan before it. False when another writing has begun since, or
-- her leave was declined or taken back meanwhile.
create function public.long_leave_plan_save(p_writing uuid, p_plan jsonb, p_model text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.long_leave_plans p
     set plan = coalesce(p_plan, p.plan),
         model = case when p_plan is null then p.model else p_model end,
         made_from = case when p_plan is null then p.made_from else p.writing_from end,
         made_at = case when p_plan is null then p.made_at else now() end,
         writing_id = null,
         writing_from = null,
         writing_since = null
    from public.staff_leaves l
   where p.writing_id = p_writing and l.id = p.leave_id
     and l.state in ('applied', 'approved');
  return found;
end;
$$;
revoke execute on function public.long_leave_plan_save(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.long_leave_plan_save(uuid, jsonb, text) to service_role;
