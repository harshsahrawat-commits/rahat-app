-- A move to another Section from a later day is planned, and the database
-- makes it on that day; before Confirm, the form shows which of the child's
-- groups end and which begin (the office release, A4, approved by Harsh on 2
-- December 2026: "Mrs Gupta picks 6-A and the day; Rahat shows which of
-- Rohan's groups end and which begin").
--
-- WHY THIS EXISTS. A move recorded ahead as two places (the old one ending
-- the day before, the new one starting later) showed the family the new
-- Section at once, and a child who left before that day could not be given
-- the real last day (the sensitive review of #1541, 22 December 2026). So
-- since #1541 a move starts today. This migration brings a later day back
-- without changing what a place means: the move waits as a plan, nothing
-- about the child's place changes until its day, and on that day the database
-- makes it with move_student(), the same function and triggers as a move
-- from today (the coordinator's design of 22 December 2026).
--
-- WHAT IT ADDS.
--   §1 move_preview(place, Section, first day): makes the move with
--      move_student() inside a block it then rolls back, and answers the
--      groups that end, the groups that begin with the day each begins, and
--      the subjects left with no group. What a move does to groups is the
--      database's alone (sync_student_subjects(),
--      enrollments_move_leaves_other_groups(), move_follows_into_new_section(),
--      #1001), so a screen never works it out again. A refusal the move
--      would meet comes back as it is. Nothing it does is kept.
--   §2 section_move_plans: one row per planned move, readable by the school's
--      staff (as places are) and never by a family; written only by the
--      functions below. A plan waits, is done, is called off with its reason,
--      or is replaced by the next plan for the same child. Removing the
--      Section a plan waits for calls the plan off at once (section_gone),
--      so the child is never held by a plan nobody can call off.
--   §3 plan_section_move(place, Section, first day, roll number): saves a
--      plan for a day after today. It checks what move_student() would check
--      by making the move and putting it back, so a plan the database would
--      refuse is refused now, with the same hint. A second plan for the same
--      child replaces the first, but only for someone who could call the
--      first off. call_off_section_move(plan) calls a waiting plan off
--      (reason cancelled), for the same people.
--   §4 move_student() refuses a later day to a person: a later day is a plan.
--      Nor does it move a child whose move is planned: the plan is called
--      off first, so nobody ends another's plan by moving the child.
--      Rahat's own functions (the preview, the plan's check, the job) still
--      make one inside themselves. The same two rules hold where places are
--      written, so ending a place and adding one does not go round them:
--      a person adds no place in a school year from a later day once the
--      child has had one under that admission that year, and none while a
--      move for the child waits that year (enrollments_keep_planned_moves; a
--      write the table rules refuse is left to them); and a person's save
--      that ends the place a plan starts from is refused, at its end, unless
--      they could call the plan off or the plan is gone by then
--      (enrollments_place_ended_under_a_plan). Recording that the child
--      leaves calls their waiting move off at once (left;
--      student_admissions_leaving_calls_off_moves), so the office's leaving
--      goes through, the office ending the place alone does not, and a child
--      who comes back before the plan's day is not held by it. A person's
--      write to a place takes the child's turn (an advisory lock on the
--      child; enrollments_child_turn) before the child's row, as move_student(),
--      the plan and the job take it, so a move and a plan made at the same
--      moment wait for each other and the second sees the first. Ending a
--      place by hand (end_enrollment(), withdraw_student()) holds the place
--      before it takes the turn; if that meets a move of the same child at
--      the same instant, the database stops one of the two, which is pressed
--      again, and nothing of it is kept.
--   §5 carry_out_section_moves(): makes every waiting move whose day has
--      come in India, from that day or, after a missed night, from today. At
--      the moment of the move it checks again that the child is still at the
--      school, still in the place the plan started from, that the new Section
--      still exists and the school year has not ended; otherwise it calls the
--      plan off and says why. A move the database refuses (attendance already
--      taken in the old Section that day, a mark after it) is not lost: the
--      plan keeps waiting, with the refusal and the number of tries, for its
--      planner to see, and the next run tries again.
--   §6 the pg_cron job rahat-section-moves, every hour at 35 minutes past.
--      pg_cron reads a schedule in UTC unless cron.timezone says otherwise
--      (the local stack's is GMT), and 35 past a UTC hour is five past an
--      hour in India: the first run of an India day is at five past
--      midnight, before any attendance is taken, and the runs after it catch
--      up a missed or failed one. Whatever zone pg_cron reads it in, the job
--      runs every hour and works out the India day itself, so no move is
--      made on the wrong day. pg_cron is already on in every Rahat database
--      (migration 20261031200000); where it is not (the tenant-isolation
--      suite's plain Postgres) the job is left out.
--
-- WHO MAY PLAN. Whoever may make the move: the person whose reach for
-- pupils.place (sections_in_scope_list) holds both the child's Section and
-- the one they move to, which is the Section allotment teacher of the Class
-- and the admin (Harsh's access rule of 3 October 2026 and F-172). The plan
-- and the preview run as their owner, because the Section allotment teacher
-- may place a child without reading their group places
-- (subject_enrollments_read), so each checks that reach first and answers
-- 42501 to anyone else, saying nothing of the child; calling a plan off is
-- theirs too. Execute: authenticated for the three; the job's function to
-- nobody but its owner.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The app on main makes a move from
-- today only (#1541), which move_student() still takes from a person (no
-- plan exists to stop it until a screen plans one). The new check on places
-- leaves alone what else the app writes: the first place of a year, from any
-- day, when a child is admitted and placed, and the office's record of a
-- leaving, which ends a place (withdraw_student()), and every refusal the
-- guard on places already gives keeps its words. A new table, nine new
-- functions, five triggers and a job; no column, policy or grant on
-- existing data changes. Production holds no school.
--
-- The reverse is supabase/reverse/20261222215000_a_move_for_a_later_day_is_planned_and_made_on_its_day.sql.

set lock_timeout = '10s';

-- ─── §1 what a move does to the child's groups ──────────────────────────────

create or replace function public.move_preview(p_enrollment_id uuid, p_to_section_id uuid, p_on date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_place public.enrollments%rowtype;
  v_reach uuid[];
  v_before uuid[];
  v_after jsonb;
  v_loose_before uuid[];
  v_loose_after uuid[];
begin
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  v_reach := public.sections_in_scope_list('pupils.place');
  if v_place.id is null or p_to_section_id is null
     or not (v_place.section_id = any(v_reach)) or not (p_to_section_id = any(v_reach)) then
    raise exception 'only whoever places children in both Sections sees what a move does'
      using errcode = 'insufficient_privilege';
  end if;

  -- The child's groups from the first day on, as things stand: a place that
  -- covers it, and one that starts later (a group the admin ticked them into
  -- from next month, which the move removes or follows); and the subjects
  -- recorded with no group.
  select coalesce(array_agg(distinct se.teaching_group_id) filter (where se.teaching_group_id is not null), '{}'),
         coalesce(array_agg(distinct se.subject_id) filter (where se.teaching_group_id is null), '{}')
    into v_before, v_loose_before
    from public.subject_enrollments se
   where se.student_id = v_place.student_id and se.session_id = v_place.session_id
     and se.status = 'active'
     and (se.valid_to is null or se.valid_to >= p_on);

  begin
    perform public.move_student(p_enrollment_id, p_to_section_id, p_on);
    -- After the move: each group from the first day on, with the day the child is in it from.
    select coalesce(jsonb_object_agg(g.id, g.from_day), '{}'::jsonb)
      into v_after
      from (select se.teaching_group_id as id, min(greatest(se.valid_from, p_on)) as from_day
              from public.subject_enrollments se
             where se.student_id = v_place.student_id and se.session_id = v_place.session_id
               and se.status = 'active' and se.teaching_group_id is not null
               and (se.valid_to is null or se.valid_to >= p_on)
             group by se.teaching_group_id) g;
    select coalesce(array_agg(distinct se.subject_id), '{}')
      into v_loose_after
      from public.subject_enrollments se
     where se.student_id = v_place.student_id and se.session_id = v_place.session_id
       and se.status = 'active' and se.teaching_group_id is null
       and (se.valid_to is null or se.valid_to >= p_on);
    -- Put the move back: the block's changes are undone, its answers kept.
    raise exception 'move_preview puts the move back' using errcode = 'RHMV1';
  exception
    when sqlstate 'RHMV1' then null;
  end;

  return jsonb_build_object(
    'ends', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from unnest(v_before) g where not v_after ? g::text),
    'begins', (select coalesce(jsonb_agg(jsonb_build_object('group', a.key, 'from', a.value) order by a.key), '[]'::jsonb)
                 from jsonb_each_text(v_after) a where not (a.key::uuid = any(v_before))),
    'without_group', (select coalesce(jsonb_agg(sj order by sj), '[]'::jsonb) from unnest(v_loose_after) sj where not (sj = any(v_loose_before)))
  );
end;
$$;
revoke execute on function public.move_preview(uuid, uuid, date) from public, anon, service_role;
grant execute on function public.move_preview(uuid, uuid, date) to authenticated;
comment on function public.move_preview(uuid, uuid, date) is
  'What moving a child to another Section from a day would do to their groups, made by move_student() and put back: the groups that end, those that begin, and the subjects left with no group; a refusal comes back as the move would give it. For whoever holds pupils.place for both Sections. Lane 2, PR 2.';

-- ─── §2 the planned moves ────────────────────────────────────────────────────

create table public.section_move_plans (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The place the move ends, and its Section when the plan was made.
  place_id uuid not null,
  from_section_id uuid not null,
  -- Empty only once the Section was removed, which calls the plan off.
  to_section_id uuid,
  first_day date not null,
  roll_no text,
  planned_by uuid,
  planned_at timestamptz not null default now(),
  -- waiting, done, called_off (with its reason: cancelled by a person, or one the job found) or replaced (by the next plan for the child).
  status text not null default 'waiting',
  reason text,
  settled_at timestamptz,
  -- Once done: the day the move was made from (the first day, or a later one after a missed night) and the new place.
  moved_from date,
  new_place_id uuid,
  -- Each run that tried and was refused: how many, when last, and the database's hint, for the planner to see.
  tries integer not null default 0,
  last_tried_at timestamptz,
  last_refusal text,
  unique (id, school_id),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (place_id, school_id) references public.enrollments (id, school_id) on delete restrict,
  foreign key (from_section_id, school_id) references public.sections (id, school_id) on delete restrict,
  foreign key (to_section_id, school_id) references public.sections (id, school_id) on delete set null (to_section_id),
  foreign key (planned_by, school_id) references public.staff (id, school_id) on delete set null (planned_by),
  foreign key (new_place_id, school_id) references public.enrollments (id, school_id) on delete restrict,
  constraint section_move_plans_status_check check (status in ('waiting', 'done', 'called_off', 'replaced')),
  constraint section_move_plans_reason_check check (
    (status = 'called_off') = (reason is not null)
    and (reason is null or reason in ('cancelled', 'left', 'place_changed', 'section_gone', 'year_ended'))
  ),
  constraint section_move_plans_settled_check check ((status = 'waiting') = (settled_at is null)),
  constraint section_move_plans_done_check check ((status = 'done') = (new_place_id is not null and moved_from is not null)),
  constraint section_move_plans_roll_no_check check (
    roll_no is null or (roll_no = btrim(roll_no) and roll_no <> '' and char_length(roll_no) <= 16)
  ),
  constraint section_move_plans_tries_check check (tries >= 0)
);
comment on table public.section_move_plans is
  'A move to another Section planned for a later day (lane 2, after the review of #1541): nothing about the child''s place changes until the day, when carry_out_section_moves() makes it with move_student(). Read by the school''s staff, as places are, never by a family; written only through plan_section_move() and carry_out_section_moves().';
-- One waiting plan for a child: a second replaces the first.
create unique index section_move_plans_one_waiting_idx on public.section_move_plans (student_id) where status = 'waiting';
create index section_move_plans_due_idx on public.section_move_plans (first_day) where status = 'waiting';
create index section_move_plans_to_idx on public.section_move_plans (to_section_id) where status = 'waiting';

alter table public.section_move_plans enable row level security;
grant select on public.section_move_plans to authenticated;
create policy section_move_plans_read on public.section_move_plans for select to authenticated
  using (public.is_school_staff(school_id));

-- Removing the Section a plan waits for empties the plan's link to it (the
-- foreign key's set null), and that calls the plan off at once: the child is
-- never held by a plan whose Section is gone, which nobody could call off.
create or replace function public.section_move_plans_section_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'waiting' and old.to_section_id is not null and new.to_section_id is null then
    new.status := 'called_off';
    new.reason := 'section_gone';
    new.settled_at := now();
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (new.school_id, public.my_staff_id(new.school_id), 'student', new.student_id, 'student.move_called_off',
            jsonb_build_object('plan_id', new.id, 'reason', 'section_gone'));
  end if;
  return new;
end;
$$;
revoke execute on function public.section_move_plans_section_gone() from public, anon, authenticated, service_role;
comment on function public.section_move_plans_section_gone() is
  'Trigger only: when the Section a waiting planned move goes to is removed, the plan is called off at once (section_gone), the remover named in the ledger. Lane 2.';
create trigger section_move_plans_section_gone
  before update of to_section_id on public.section_move_plans
  for each row execute function public.section_move_plans_section_gone();

-- ─── §3 planning a move ──────────────────────────────────────────────────────

create or replace function public.plan_section_move(
  p_enrollment_id uuid,
  p_to_section_id uuid,
  p_on date,
  p_roll_no text default null
) returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_place public.enrollments%rowtype;
  v_reach uuid[];
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_roll text := nullif(btrim(p_roll_no), '');
  v_from_class uuid;
  v_to record;
  v_staff uuid;
  v_replaced uuid;
  v_plan uuid;
begin
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  v_reach := public.sections_in_scope_list('pupils.place');
  if v_place.id is null or p_to_section_id is null
     or not (v_place.section_id = any(v_reach)) or not (p_to_section_id = any(v_reach)) then
    raise exception 'only whoever places children in both Sections plans a move'
      using errcode = 'insufficient_privilege';
  end if;
  -- The child's turn, as every move, plan and place for them takes it (the
  -- advisory lock, then the child's row): a move or plan being made at this
  -- moment finishes first, and is seen below.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || v_place.student_id::text, 0));
  perform 1 from public.students where id = v_place.student_id for no key update;
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  -- A plan already waiting is replaced only by someone who could call it off.
  if exists (
    select 1 from public.section_move_plans p
     where p.student_id = v_place.student_id and p.status = 'waiting'
       and not (p.from_section_id = any(v_reach) and (p.to_section_id is null or p.to_section_id = any(v_reach)))
  ) then
    raise exception 'only whoever could call the waiting move off plans another'
      using errcode = 'insufficient_privilege';
  end if;

  if v_place.valid_to is not null then
    raise exception 'only a current place can be moved' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;
  if not exists (
    select 1 from public.student_admissions a join public.students s on s.id = a.student_id
    where a.id = v_place.admission_id and a.left_on is null and s.archived_at is null
  ) then
    raise exception 'this child is not at the school' using errcode = 'check_violation', hint = 'not_admitted';
  end if;
  select sec.class_level_id into v_from_class from public.sections sec where sec.id = v_place.section_id;
  select sec.class_level_id, sec.session_id into v_to
    from public.sections sec where sec.id = p_to_section_id and sec.school_id = v_place.school_id;
  if v_to.class_level_id is null or v_to.class_level_id <> v_from_class
     or v_to.session_id <> v_place.session_id or p_to_section_id = v_place.section_id then
    raise exception 'a move is to another Section of the same Class this school year'
      using errcode = 'check_violation', hint = 'move_same_class';
  end if;
  if p_on is null or p_on <= v_today then
    raise exception 'a move from today is made at once; only a later day is planned'
      using errcode = 'check_violation', hint = 'move_plan_day';
  end if;
  if v_roll is not null and char_length(v_roll) > 16 then
    raise exception 'a roll number is at most 16 characters' using errcode = 'check_violation', hint = 'roll_no_too_long';
  end if;

  -- Everything the move would meet as things stand (the day the place began,
  -- the school year, attendance or marks left behind): made and put back.
  begin
    perform public.move_student(p_enrollment_id, p_to_section_id, p_on, v_roll);
    raise exception 'plan_section_move puts the move back' using errcode = 'RHMV1';
  exception
    when sqlstate 'RHMV1' then null;
  end;

  v_staff := public.my_staff_id(v_place.school_id);
  update public.section_move_plans
     set status = 'replaced', settled_at = now()
   where student_id = v_place.student_id and status = 'waiting'
  returning id into v_replaced;
  insert into public.section_move_plans
    (school_id, student_id, place_id, from_section_id, to_section_id, first_day, roll_no, planned_by)
  values
    (v_place.school_id, v_place.student_id, v_place.id, v_place.section_id, p_to_section_id, p_on, v_roll, v_staff)
  returning id into v_plan;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_place.school_id, v_staff, 'student', v_place.student_id, 'student.move_planned',
          jsonb_build_object('plan_id', v_plan, 'enrollment_id', v_place.id, 'to_section_id', p_to_section_id,
                             'first_day', p_on, 'replaces', v_replaced));
  return v_plan;
end;
$$;
revoke execute on function public.plan_section_move(uuid, uuid, date, text) from public, anon, service_role;
grant execute on function public.plan_section_move(uuid, uuid, date, text) to authenticated;
comment on function public.plan_section_move(uuid, uuid, date, text) is
  'Plans a child''s move to another Section of the same Class from a day after today, for whoever holds pupils.place for both Sections: checked by making the move and putting it back, saved in section_move_plans, made on its day by carry_out_section_moves(). A second plan for the child replaces the first, for whoever could call the first off. Lane 2.';

-- Calling a plan off before its day: whoever may plan it, while it waits.
create or replace function public.call_off_section_move(p_plan_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_plan public.section_move_plans%rowtype;
  v_reach uuid[];
begin
  select p.* into v_plan from public.section_move_plans p where p.id = p_plan_id for update;
  v_reach := public.sections_in_scope_list('pupils.place');
  -- A plan whose Section was removed is already called off; were one left,
  -- whoever places in the child's Section could call it off.
  if v_plan.id is null or not (v_plan.from_section_id = any(v_reach))
     or (v_plan.to_section_id is not null and not (v_plan.to_section_id = any(v_reach))) then
    raise exception 'only whoever places children in both Sections calls a move off'
      using errcode = 'insufficient_privilege';
  end if;
  if v_plan.status <> 'waiting' then
    raise exception 'this move is no longer waiting' using errcode = 'check_violation', hint = 'move_plan_settled';
  end if;
  update public.section_move_plans set status = 'called_off', reason = 'cancelled', settled_at = now()
   where id = v_plan.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_plan.school_id, public.my_staff_id(v_plan.school_id), 'student', v_plan.student_id, 'student.move_called_off',
          jsonb_build_object('plan_id', v_plan.id, 'reason', 'cancelled'));
end;
$$;
revoke execute on function public.call_off_section_move(uuid) from public, anon, service_role;
grant execute on function public.call_off_section_move(uuid) to authenticated;
comment on function public.call_off_section_move(uuid) is
  'Calls a waiting planned move off (reason cancelled), for whoever holds pupils.place for both its Sections; the child stays where they are. Lane 2.';

-- ─── §4 a later day is a plan ────────────────────────────────────────────────
-- move_student(), re-poured from 20261001120000_records_on_sections.sql with
-- the child's turn taken first and two checks added: a person's move starts
-- today or earlier, and waits while a move for the child is planned. A
-- function that runs as its owner (the preview, the plan's check, the job) is
-- not a person.

create or replace function public.move_student(
  p_enrollment_id uuid,
  p_to_section_id uuid,
  p_on date,
  p_roll_no text default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_place record;
  v_to_session uuid;
  v_new uuid;
  v_actor uuid;
begin
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  if found then
    -- The child's turn first, as plan_section_move() takes it: a plan being
    -- saved at this moment is saved before the checks below look for it.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || v_place.student_id::text, 0));
    select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  end if;
  if not found or v_place.valid_to is not null then
    raise exception 'only a current place can be moved' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;
  select sec.session_id into v_to_session
  from public.sections sec where sec.id = p_to_section_id and sec.school_id = v_place.school_id;
  if v_to_session is null or v_to_session <> v_place.session_id or p_to_section_id = v_place.section_id then
    raise exception 'a move is to another Section of the same session' using errcode = 'check_violation', hint = 'move_same_session';
  end if;
  if p_on is null or p_on <= v_place.valid_from then
    raise exception 'a move starts after the place it ends began' using errcode = 'check_violation', hint = 'move_date';
  end if;
  if p_on > (now() at time zone 'Asia/Kolkata')::date and current_user in ('authenticated', 'anon', 'service_role') then
    raise exception 'a move from a later day is planned (plan_section_move), and made on that day'
      using errcode = 'check_violation', hint = 'move_ahead_is_planned';
  end if;
  if current_user in ('authenticated', 'anon', 'service_role') and exists (
    select 1 from public.section_move_plans p where p.student_id = v_place.student_id and p.status = 'waiting'
  ) then
    raise exception 'this child''s move is planned: call it off before moving them'
      using errcode = 'check_violation', hint = 'move_is_planned';
  end if;

  update public.enrollments set valid_to = p_on - 1, status = 'section_changed' where id = p_enrollment_id;
  insert into public.enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from, roll_no)
  values (v_place.school_id, v_place.student_id, v_place.admission_id, p_to_section_id, v_to_session, p_on,
          nullif(btrim(p_roll_no), ''))
  returning id into v_new;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_place.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_place.school_id, v_actor, 'enrollment', v_new, 'enrollment.moved',
          jsonb_build_object('student_id', v_place.student_id, 'from_enrollment_id', p_enrollment_id,
                             'to_section_id', p_to_section_id, 'on', p_on));
  return v_new;
end;
$$;
comment on function public.move_student(uuid, uuid, date, text) is
  'Moves a child to another Section of the same session from a date: the old place ends the day before, marked section_changed, and a new place begins. Runs as the caller, after the child''s turn (the advisory lock plan_section_move() takes). A person''s move starts today or earlier, and none is made while a move for the child is planned (call it off first); a later day is planned with plan_section_move() (lane 2). Step 5a.';
revoke execute on function public.move_student(uuid, uuid, date, text) from public, anon;
grant execute on function public.move_student(uuid, uuid, date, text) to authenticated;

-- The same two rules where places are written, so ending a place and adding
-- one by hand (end_enrollment(), place_student(), a direct insert) does not
-- go round them. Only a person's write is checked, as move_student() checks
-- it; Rahat's own functions run as their owner. Triggers of one kind run in
-- the order of their names: enrollments_child_turn, named to sort before
-- enrollments_guard, takes the child's turn before the guard takes the
-- child's row (the order every other path takes them in);
-- enrollments_keep_planned_moves, named to sort after it, checks a new place
-- once the guard has said what is wrong with the place itself (outside the
-- year, overlapping, before the admission), so those keep their own words.
-- A place ended is checked at the end of the save
-- (enrollments_place_ended_under_a_plan, below).
create or replace function public.enrollments_child_turn()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon', 'service_role') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || new.student_id::text, 0));
  end if;
  return new;
end;
$$;
revoke execute on function public.enrollments_child_turn() from public, anon, authenticated, service_role;
comment on function public.enrollments_child_turn() is
  'Trigger only: a person''s write to a place takes the child''s turn (the advisory lock plan_section_move() takes) before enrollments_guard takes the child''s row. Lane 2.';
create trigger enrollments_child_turn
  before insert or update on public.enrollments
  for each row execute function public.enrollments_child_turn();

create or replace function public.enrollments_keep_planned_moves()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon', 'service_role') then
    return new;
  end if;
  -- A write the table rules refuse is left to them, as enrollments_guard
  -- leaves it, so the refusal says "not allowed" and tells nobody that a
  -- child's move is planned. The test mirrors enrollments_insert.
  if (select auth.uid()) is not null and pg_trigger_depth() = 1
     and not (
       new.section_id in (select public.sections_in_scope('pupils.place'))
       or (public.has_ability(new.school_id, 'pupils.admit') and public.child_never_placed(new.student_id))
     ) then
    return new;
  end if;

  -- enrollments_guard has set the place's session from its Section. A move
  -- waiting this year holds no place in another year (next year's Section).
  if exists (
    select 1 from public.section_move_plans p join public.sections fs on fs.id = p.from_section_id
     where p.student_id = new.student_id and p.status = 'waiting' and fs.session_id = new.session_id
  ) then
    raise exception 'this child''s move is planned: call it off before placing them'
      using errcode = 'check_violation', hint = 'move_is_planned';
  end if;
  -- The first place of a year may start on any day (a child admitted from
  -- next month, or admitted again after leaving); a later place under the
  -- same admission that year is a move, and a move from a later day is planned.
  if new.valid_from > (now() at time zone 'Asia/Kolkata')::date and exists (
    select 1 from public.enrollments e
     where e.admission_id = new.admission_id and e.session_id = new.session_id and e.id <> new.id
  ) then
    raise exception 'a move from a later day is planned (plan_section_move), and made on that day'
      using errcode = 'check_violation', hint = 'move_ahead_is_planned';
  end if;
  return new;
end;
$$;
revoke execute on function public.enrollments_keep_planned_moves() from public, anon, authenticated, service_role;
comment on function public.enrollments_keep_planned_moves() is
  'Trigger only, for a person''s new place that the table rules allow, after enrollments_guard: none in a year while a move for the child waits that year, and none from a later day once the child had a place under the same admission that year (a later day is planned). Lane 2.';
create trigger enrollments_keep_planned_moves
  before insert on public.enrollments
  for each row execute function public.enrollments_keep_planned_moves();

-- A person's save that ends the place a waiting plan starts from is refused,
-- at its end, unless they could call the plan off (it then waits for its day,
-- when the job calls it off as place_changed) or the plan is gone by then.
-- Recording that the child leaves is such a save: withdraw_student() ends
-- the place first and writes the leaving after, and the leaving calls the
-- plan off (student_admissions_leaving_calls_off_moves, below); that order is
-- why the check waits for the end of the save. Whether a write is a person's
-- is read as it is made (the WHEN below), since a check at the end of the
-- save runs outside any of Rahat's own functions; the check then reads the
-- plan as its owner, whatever the person may read, and their reach from who
-- is signed in. The server's own key is nobody's reach.
create or replace function public.enrollments_place_ended_under_a_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reach uuid[];
begin
  if not exists (select 1 from public.section_move_plans p where p.place_id = new.id and p.status = 'waiting') then
    return null;
  end if;
  if (select auth.uid()) is not null then
    v_reach := public.sections_in_scope_list('pupils.place');
    if exists (
      select 1 from public.section_move_plans p
       where p.place_id = new.id and p.status = 'waiting'
         and p.from_section_id = any(v_reach) and (p.to_section_id is null or p.to_section_id = any(v_reach))
    ) then
      return null;
    end if;
  end if;
  raise exception 'this child''s move is planned: call it off before ending their place'
    using errcode = 'check_violation', hint = 'move_is_planned';
end;
$$;
revoke execute on function public.enrollments_place_ended_under_a_plan() from public, anon, authenticated, service_role;
comment on function public.enrollments_place_ended_under_a_plan() is
  'Trigger only, at the end of the save: a person who ends the place a waiting planned move starts from must be able to call the plan off, unless the plan is gone by then (a leaving recorded in the same save calls it off). Lane 2.';
create constraint trigger enrollments_place_ended_under_a_plan
  after update on public.enrollments
  deferrable initially deferred
  for each row
  when (old.valid_to is null and new.valid_to is not null and current_user in ('authenticated', 'anon', 'service_role'))
  execute function public.enrollments_place_ended_under_a_plan();

-- Recording that a child leaves calls their waiting move off at once (left),
-- in the name of whoever recorded it, rather than on its day: a child who
-- comes back before that day is not held by a plan from before the leaving,
-- which whoever places them may not be able to call off (the second review
-- of #1588). The job still calls off, on its day, the plan of a child whose
-- record was archived.
create or replace function public.student_admissions_leaving_calls_off_moves()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The child's turn first, as every move, plan and place takes it, so a plan
  -- being saved at this moment is seen.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || new.student_id::text, 0));
  with off as (
    update public.section_move_plans p
       set status = 'called_off', reason = 'left', settled_at = now()
     where p.student_id = new.student_id and p.status = 'waiting'
       and p.place_id in (select e.id from public.enrollments e where e.admission_id = new.id)
    returning p.id, p.school_id, p.student_id
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select off.school_id, public.my_staff_id(off.school_id), 'student', off.student_id, 'student.move_called_off',
         jsonb_build_object('plan_id', off.id, 'reason', 'left')
    from off;
  return null;
end;
$$;
revoke execute on function public.student_admissions_leaving_calls_off_moves() from public, anon, authenticated, service_role;
comment on function public.student_admissions_leaving_calls_off_moves() is
  'Trigger only: when a child''s leaving is recorded, their waiting planned move is called off at once (left), whoever recorded it named in the ledger. Lane 2.';
create trigger student_admissions_leaving_calls_off_moves
  after update of left_on on public.student_admissions
  for each row
  when (old.left_on is null and new.left_on is not null)
  execute function public.student_admissions_leaving_calls_off_moves();

-- ─── §5 making planned moves on their day ────────────────────────────────────

create or replace function public.carry_out_section_moves(p_now timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := (p_now at time zone 'Asia/Kolkata')::date;
  v_due record;
  v_plan public.section_move_plans%rowtype;
  v_place public.enrollments%rowtype;
  v_gone boolean;
  v_to record;
  v_on date;
  v_reason text;
  v_new uuid;
  v_hint text;
  v_state text;
  v_done integer := 0;
  v_off integer := 0;
  v_kept integer := 0;
begin
  for v_due in
    select p.id, p.student_id from public.section_move_plans p
     where p.status = 'waiting' and p.first_day <= v_today
     order by p.first_day, p.planned_at
  loop
    -- The child's turn first, as every move, plan and place takes it, then the
    -- plan as it is now: replaced, called off or made since the list was read,
    -- it is passed by.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || v_due.student_id::text, 0));
    select p.* into v_plan from public.section_move_plans p where p.id = v_due.id and p.status = 'waiting' for update;
    if not found then
      continue;
    end if;
    v_reason := null;
    v_on := greatest(v_plan.first_day, v_today);
    select e.* into v_place from public.enrollments e where e.id = v_plan.place_id;
    select (a.left_on is not null or s.archived_at is not null) into v_gone
      from public.student_admissions a join public.students s on s.id = a.student_id
     where a.id = v_place.admission_id;
    select sec.id, ses.ends_on into v_to
      from public.sections sec join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
     where sec.id = v_plan.to_section_id;
    if v_gone then
      v_reason := 'left';
    elsif v_place.valid_to is not null or v_place.section_id <> v_plan.from_section_id then
      v_reason := 'place_changed';
    elsif v_to.id is null then
      v_reason := 'section_gone';
    elsif v_on > v_to.ends_on then
      v_reason := 'year_ended';
    end if;

    if v_reason is not null then
      update public.section_move_plans set status = 'called_off', reason = v_reason, settled_at = p_now
       where id = v_plan.id;
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_plan.school_id, null, 'student', v_plan.student_id, 'student.move_called_off',
              jsonb_build_object('plan_id', v_plan.id, 'reason', v_reason));
      v_off := v_off + 1;
      continue;
    end if;

    begin
      v_new := public.move_student(v_plan.place_id, v_plan.to_section_id, v_on, v_plan.roll_no);
      update public.section_move_plans
         set status = 'done', settled_at = p_now, moved_from = v_on, new_place_id = v_new,
             tries = tries + 1, last_tried_at = p_now
       where id = v_plan.id;
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_plan.school_id, v_plan.planned_by, 'student', v_plan.student_id, 'student.move_carried_out',
              jsonb_build_object('plan_id', v_plan.id, 'enrollment_id', v_new, 'on', v_on));
      v_done := v_done + 1;
    exception
      when others then
        -- The move is undone with this block; the plan keeps waiting and says why, and the next run tries again.
        get stacked diagnostics v_hint = pg_exception_hint, v_state = returned_sqlstate;
        update public.section_move_plans
           set tries = tries + 1, last_tried_at = p_now, last_refusal = coalesce(nullif(v_hint, ''), v_state)
         where id = v_plan.id;
        v_kept := v_kept + 1;
    end;
  end loop;
  return jsonb_build_object('done', v_done, 'called_off', v_off, 'kept', v_kept);
end;
$$;
revoke execute on function public.carry_out_section_moves(timestamptz) from public, anon, authenticated, service_role;
comment on function public.carry_out_section_moves(timestamptz) is
  'Makes every waiting planned move whose day has come in India, from that day or, after a missed night, from today; calls off a plan whose child left, whose place changed, whose new Section was removed or whose school year ended; keeps a refused one waiting with its hint and tries. Run hourly by the pg_cron job rahat-section-moves; p_now is for tests. Lane 2.';

-- ─── §6 the job ──────────────────────────────────────────────────────────────

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rahat-section-moves', '35 * * * *', 'select public.carry_out_section_moves()');
  end if;
end;
$$;
