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
--     classes, once it is approved; never herself.
--   3 long_leave_tests(staff, first day): the names and dates of her classes'
--     tests during that leave, for the same people. Never a mark. Most of
--     them could not read a test before its marks are published, and a plan
--     that cannot see the 3-B test on 15 February is no plan.
--   4 long_leave_plan_begin() and long_leave_plan_save(), for Rahat's server
--     alone, so nobody can write a plan in Rahat's name: one writing at a
--     time, at most six a day for a leave, and a plan written from facts that
--     have changed since is not kept.
--
-- The kind of leave and her note are nowhere here (follow-up A, 17 November
-- 2026).
--
-- Reverse: supabase/reverse/20261224150000_rahat_keeps_its_plan_for_a_long_leave.sql.

-- ─── §1 the plan ────────────────────────────────────────────────────────────

create table public.long_leave_plans (
  leave_id uuid primary key references public.staff_leaves (id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  leave_staff_id uuid not null,
  -- The plan as lib/leave/rahat-plan.ts reads it, the model that wrote it, and
  -- the fingerprint of the facts it was made from. Null until the first one.
  plan jsonb,
  model text,
  made_from text,
  made_at timestamptz,
  -- Rahat is writing one now, from these facts.
  writing_from text,
  writing_since timestamptz,
  -- How many writings began on that day (India).
  tries_on date not null,
  tries integer not null default 1,
  foreign key (leave_staff_id, school_id) references public.staff (id, school_id),
  constraint long_leave_plans_whole_check check (
    (plan is null) = (made_at is null) and (plan is null) = (made_from is null) and (plan is null) = (model is null)
  ),
  constraint long_leave_plans_writing_check check ((writing_from is null) = (writing_since is null)),
  constraint long_leave_plans_plan_check check (plan is null or (jsonb_typeof(plan) = 'object' and octet_length(plan::text) <= 100000))
);
comment on table public.long_leave_plans is
  'Rahat''s plan for a long leave (docs/leave.md, "The plan for a long leave"), one for each leave: a suggestion, never a change. Read by those long_leaves_i_plan() names; written only by long_leave_plan_begin() and long_leave_plan_save(), for Rahat''s server.';
create index long_leave_plans_school_idx on public.long_leave_plans (school_id);
create index long_leave_plans_staff_idx on public.long_leave_plans (leave_staff_id, school_id);

alter table public.long_leave_plans enable row level security;
revoke all on public.long_leave_plans from anon, authenticated, service_role;
grant select on public.long_leave_plans to authenticated;

-- ─── §2 whose plan the person sees ──────────────────────────────────────────

create function public.long_leaves_i_plan() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select l.id
  from public.staff_leaves l
  where l.state in ('applied', 'approved')
    and l.staff_id is distinct from public.my_staff_id(l.school_id)
    and (
      l.staff_id in (select public.staff_i_approve_leave())
      or public.is_admin(l.school_id)
      or (
        l.state = 'approved'
        and l.school_id in (select public.schools_i_arrange())
        and (
          public.arranges_for_staff(l.school_id, l.staff_id, l.starts_on, l.ends_on)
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
  'The leaves, waiting or approved, whose plan the signed-in person may see: the admin and whoever approves her leave, and once it is approved whoever arranges substitutions for one of her classes. Never her own.';

create policy long_leave_plans_read on public.long_leave_plans for select to authenticated
  using (leave_id in (select public.long_leaves_i_plan()));

-- ─── §3 her classes' tests during the leave ─────────────────────────────────

create function public.long_leave_tests(p_staff uuid, p_starts_on date)
returns table (teaching_group_id uuid, name text, held_on date, marks_due_on date)
language sql stable security definer set search_path = '' as $$
  with leave as (
    select l.id, l.school_id, l.staff_id, l.absence_id, l.starts_on,
           least(l.ends_on, coalesce(l.back_on - 1, l.ends_on)) as ends_on
    from public.staff_leaves l
    where l.staff_id = p_staff and l.starts_on = p_starts_on
      and l.id in (select public.long_leaves_i_plan())
  ), hers as (
    select ls.teaching_group_id
    from leave
    join public.lessons ls on ls.school_id = leave.school_id and ls.staff_id = leave.staff_id
      and ls.valid_from <= leave.ends_on and (ls.valid_to is null or ls.valid_to >= leave.starts_on)
    union
    select c.teaching_group_id
    from leave
    join public.leave_plan_changes c on c.absence_id = leave.absence_id and c.school_id = leave.school_id
    where c.teaching_group_id is not null
  )
  select a.teaching_group_id, a.name, a.conducted_on, a.marks_due_on
  from leave
  join public.assessments a on a.school_id = leave.school_id
  where a.teaching_group_id in (select h.teaching_group_id from hers h)
    and a.archived_at is null
    and (a.conducted_on between leave.starts_on and leave.ends_on
         or a.marks_due_on between leave.starts_on and leave.ends_on)
  order by coalesce(a.conducted_on, a.marks_due_on), a.name, a.id;
$$;
revoke execute on function public.long_leave_tests(uuid, date) from public, anon;
grant execute on function public.long_leave_tests(uuid, date) to authenticated;
comment on function public.long_leave_tests(uuid, date) is
  'The names and dates of the tests of her classes that are held, or whose marks are due, during one leave, for those who see its plan (long_leaves_i_plan()). Never a mark.';

-- ─── §4 written by Rahat's server alone ─────────────────────────────────────

-- Says Rahat begins a plan from these facts. False when another writing began
-- in the last five minutes, when six began today, or when there is no such
-- leave waiting or approved: the caller then writes nothing.
create function public.long_leave_plan_begin(p_school uuid, p_staff uuid, p_starts_on date, p_from text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_leave uuid;
begin
  if coalesce(btrim(p_from), '') = '' then
    raise exception 'a plan is made from named facts' using errcode = 'check_violation', hint = 'leave_plan_facts';
  end if;
  select l.id into v_leave
  from public.staff_leaves l
  where l.school_id = p_school and l.staff_id = p_staff and l.starts_on = p_starts_on
    and l.state in ('applied', 'approved');
  if v_leave is null then
    return false;
  end if;
  insert into public.long_leave_plans as p (leave_id, school_id, leave_staff_id, writing_from, writing_since, tries_on, tries)
  values (v_leave, p_school, p_staff, p_from, now(), v_today, 1)
  on conflict (leave_id) do update
    set writing_from = excluded.writing_from,
        writing_since = excluded.writing_since,
        tries = case when p.tries_on = v_today then p.tries + 1 else 1 end,
        tries_on = v_today
    where (p.writing_since is null or p.writing_since < now() - interval '5 minutes')
      and (p.tries_on <> v_today or p.tries < 6);
  return found;
end;
$$;
revoke execute on function public.long_leave_plan_begin(uuid, uuid, date, text) from public, anon, authenticated;
grant execute on function public.long_leave_plan_begin(uuid, uuid, date, text) to service_role;

-- Keeps the plan the writing made, or with no plan says it failed, which
-- leaves the plan before it. False when that writing is no longer the one
-- running, or her leave was declined or taken back meanwhile.
create function public.long_leave_plan_save(p_school uuid, p_staff uuid, p_starts_on date, p_from text, p_plan jsonb, p_model text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.long_leave_plans p
     set plan = coalesce(p_plan, p.plan),
         model = case when p_plan is null then p.model else p_model end,
         made_from = case when p_plan is null then p.made_from else p_from end,
         made_at = case when p_plan is null then p.made_at else now() end,
         writing_from = null,
         writing_since = null
    from public.staff_leaves l
   where l.id = p.leave_id and l.school_id = p_school and l.staff_id = p_staff and l.starts_on = p_starts_on
     and l.state in ('applied', 'approved')
     and p.writing_from = p_from;
  return found;
end;
$$;
revoke execute on function public.long_leave_plan_save(uuid, uuid, date, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.long_leave_plan_save(uuid, uuid, date, text, jsonb, text) to service_role;
