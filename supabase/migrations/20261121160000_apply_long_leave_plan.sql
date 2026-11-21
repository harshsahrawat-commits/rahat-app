-- Apply on the plan for a long leave (staff leave, docs/leave.md, "The plan
-- for a long leave"; the owner's answer "1. a" of 20 November 2026).
--
-- WHY THIS EXISTS. When a teacher is away for longer than two weeks, Rahat's
-- plan suggests who takes each of her teaching groups and who stands in as
-- Class teacher of her Section (lib/leave/long-leave-plan.ts, pull request
-- #916). Until now it only suggested. The owner decided that whoever arranges
-- cover for her classes (the Arrangement in-charge) presses Apply; her
-- approver sees the plan and what was applied but does not apply it; and
-- Apply gives each colleague her teaching group, and someone her Class
-- teacher post, for exactly her leave dates, and each is told. Picture Mrs
-- Sharma's maternity leave, 1 December to 31 March: Mr Verma presses Apply,
-- and from 1 December Mrs Rao's timetable shows English 3-B and 3-A's
-- children appear under Mrs Gupta's Your Class; on 1 April everything is
-- back with Mrs Sharma by itself, because every change carries her dates.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes.
--   1 A cover called off because a colleague takes the class for her leave
--     says so: substitutions.cancelled_why takes 'plan_applied'.
--   2 The three guards on lessons, teaching assignments and responsibilities
--     begin "a signed-in caller who is not the admin: return the row
--     unchecked", because the table's own rules refuse that caller anyway.
--     A security definer function run by the in-charge passes those rules,
--     so every check would be skipped. Each guard now skips only while the
--     transaction-local setting rahat.checked_writer is unset; Apply sets it.
--     It can only turn checks on, never off, so nothing else is loosened.
--   3 leave_plan_changes: one row for each teaching group or Class teacher
--     post Apply handed over, with the colleague, the days, and who applied
--     it. Read by the admin, those who arrange cover in the school, herself,
--     whoever approves her leave today, and the colleague named; written
--     only by apply_long_leave_plan().
--   4 apply_long_leave_plan(absence, groups, class_teachers), all or
--     nothing, from her first day (or tomorrow once her leave has begun) to
--     her last:
--       - each of her lessons of a group given to a colleague is split: hers
--         ends the day before, the colleague's runs those days with the same
--         period, day and room, and hers starts again the day after when it
--         ran on past her leave; live covers of those lessons on those days
--         are called off first (plan_applied); the colleague gets a teaching
--         assignment for whichever of those days no assignment of theirs to
--         the group covers, so they reach its children as its teacher does;
--       - her Class teacher post ends the day before, the stand-in's runs
--         those days, and hers starts again the day after, as School set-up's
--         hand-over does;
--       - nothing is given back to her after a last day at the school that
--         falls during her leave;
--       - the colleague is anyone on the school's staff but her and the
--         admin account, the same people the plan may suggest;
--       - every check the guards make for the admin is made: a clash for the
--         colleague (another lesson or a cover then), a room or a Section
--         taken, someone who has left. If anything is refused, nothing is
--         applied.
--     Whoever arranges cover for a Section of the group (or that Section,
--     for a Class teacher post) presses it, never she herself; the admin
--     may too. Each group and post is applied once.
--
-- Ending what was applied when she comes back early is not here: it is its
-- own pull request (the design's reading 2, which the owner confirmed on
-- 21 November 2026).
--
-- Reverse: supabase/reverse/20261121160000_apply_long_leave_plan.sql.

-- ─── §1 a cover called off because the plan was applied ────────────────────

-- The list keeps 'school_closed', which the departments migration
-- 20261121150000 (C1) adds just before this one.
alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed', 'plan_applied'));
comment on table public.substitutions is
  'A cover confirmed for one lesson on one date: a substitute, or supervision (docs/timetable.md; decisions 3a and 7a). The staffroom board: every member of staff reads it. Written only by confirm_cover(), cancel_cover(), withdraw_absence() and apply_long_leave_plan(); a change cancels the row and adds another, so every cover taught stays on record and counts (decision 8a).';

-- ─── §2 the guards check a writer that asks for every check ────────────────

create or replace function public.lessons_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_session record;
  v_group record;
  v_staff record;
begin
  -- A signed-in caller who is not the admin is refused by the table's own
  -- rules, with a clearer error, so the checks are skipped for them; but not
  -- inside a function that writes for such a caller and asks for every check
  -- (rahat.checked_writer, set by apply_long_leave_plan()), since the table's
  -- rules do not stop that function.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id)
     and coalesce(current_setting('rahat.checked_writer', true), '') = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.school_id is distinct from old.school_id
       or new.session_id is distinct from old.session_id
       or new.period_id is distinct from old.period_id
       or new.weekday is distinct from old.weekday
       or new.teaching_group_id is distinct from old.teaching_group_id then
      raise exception 'a lesson keeps its group, period and day (lesson %)', old.id
        using errcode = 'check_violation', hint = 'lesson_moves';
    end if;
    -- Once a lesson has been taught, only its last day changes: a new
    -- teacher or room is a new lesson from the day of the change.
    if old.valid_from < v_today and (
      new.staff_id is distinct from old.staff_id
      or new.room_id is distinct from old.room_id
      or new.valid_from is distinct from old.valid_from
    ) then
      raise exception 'a lesson already taught keeps its teacher, room and first day; end it and start another (lesson %)', old.id
        using errcode = 'check_violation', hint = 'lesson_started';
    end if;
    -- Days already taught stay on record: a lesson ends yesterday at the
    -- earliest, one that ended before then stays ended, and a first day not
    -- reached yet moves no earlier than today.
    if (new.valid_to is distinct from old.valid_to and (
          (old.valid_to is not null and old.valid_to < v_today - 1)
          or (new.valid_to is not null and new.valid_to < v_today - 1)))
       or (new.valid_from is distinct from old.valid_from and new.valid_from < v_today) then
      raise exception 'days already taught stay on record: a lesson ends yesterday at the earliest (lesson %)', old.id
        using errcode = 'check_violation', hint = 'lesson_dates';
    end if;
    -- A cover still arranged holds its lesson as it was confirmed: no
    -- other teacher, and no first or last day that leaves the cover's day
    -- outside the lesson. The in-charge calls the cover off first.
    if exists (
      select 1 from public.substitutions s
      where s.lesson_id = new.id and s.cancelled_at is null
        and (new.staff_id is distinct from old.staff_id
             or s.on_date < new.valid_from
             or (new.valid_to is not null and s.on_date > new.valid_to))
    ) then
      raise exception 'a cover is arranged for this lesson as it stands (lesson %)', new.id
        using errcode = 'check_violation', hint = 'lesson_has_cover';
    end if;
  end if;

  select s.starts_on, s.ends_on into v_session
  from public.academic_sessions s where s.id = new.session_id and s.school_id = new.school_id;
  if new.valid_from < v_session.starts_on or new.valid_from > v_session.ends_on
     or (new.valid_to is not null and new.valid_to > v_session.ends_on) then
    raise exception 'a lesson falls inside its session (lesson %)', new.id
      using errcode = 'check_violation', hint = 'lesson_outside_session';
  end if;

  select g.kind, g.closed_on into v_group
  from public.teaching_groups g where g.id = new.teaching_group_id and g.school_id = new.school_id;
  if v_group.closed_on is not null and v_group.closed_on <= new.valid_from then
    raise exception 'the teaching group is closed (lesson %)', new.id
      using errcode = 'check_violation', hint = 'lesson_group_closed';
  end if;

  select st.role, st.left_on into v_staff
  from public.staff st where st.id = new.staff_id and st.school_id = new.school_id;
  if v_staff.role = 'admin' then
    raise exception 'the admin account teaches no lesson (lesson %)', new.id
      using errcode = 'check_violation', hint = 'lesson_teacher_admin';
  end if;
  if tg_op = 'INSERT' or new.staff_id is distinct from old.staff_id or new.valid_from is distinct from old.valid_from then
    if v_staff.left_on is not null and v_staff.left_on < new.valid_from then
      raise exception 'the teacher has left the school by then (lesson %)', new.id
        using errcode = 'check_violation', hint = 'lesson_teacher_left';
    end if;
  end if;

  -- Two changes at once to one teacher's, room's or Section's week wait for
  -- each other, so two clashing lessons cannot both pass.
  perform 1 from public.staff st where st.id = new.staff_id for no key update;
  if new.room_id is not null then
    perform 1 from public.rooms r where r.id = new.room_id for no key update;
  end if;
  perform 1 from public.sections sec
  where sec.id in (
    select gs.section_id from public.teaching_group_sections gs
    where gs.teaching_group_id = new.teaching_group_id
  )
  for no key update;

  -- Busy means teaching another lesson then, or covering another class on
  -- one of the lesson's days.
  if exists (
    select 1 from public.lessons l
    where l.staff_id = new.staff_id and l.id <> new.id
      and l.weekday = new.weekday and l.period_id = new.period_id
      and daterange(l.valid_from, l.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
  ) or exists (
    select 1 from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    where s.staff_id = new.staff_id and s.school_id = new.school_id and s.cancelled_at is null
      and s.lesson_id <> new.id
      and l.period_id = new.period_id and extract(isodow from s.on_date) = new.weekday
      and s.on_date >= new.valid_from and (new.valid_to is null or s.on_date <= new.valid_to)
  ) then
    raise exception 'the teacher already teaches or covers another class then (lesson %)', new.id
      using errcode = 'check_violation', hint = 'lesson_teacher_busy';
  end if;

  -- One group's two teachers may share its room; two groups may not.
  if new.room_id is not null and exists (
    select 1 from public.lessons l
    where l.room_id = new.room_id and l.id <> new.id
      and l.teaching_group_id <> new.teaching_group_id
      and l.weekday = new.weekday and l.period_id = new.period_id
      and daterange(l.valid_from, l.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
  ) then
    raise exception 'the room is taken then (lesson %)', new.id
      using errcode = 'check_violation', hint = 'lesson_room_busy';
  end if;

  -- A whole-Section group holds every child of its Section, so nothing else
  -- drawing on that Section runs beside it. Two groups a school made (the
  -- Hindi and Sanskrit groups of 9-A) may share a period.
  if exists (
    select 1 from public.lessons l
    join public.teaching_groups g on g.id = l.teaching_group_id
    join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id
    where l.id <> new.id
      and l.teaching_group_id <> new.teaching_group_id
      and l.weekday = new.weekday and l.period_id = new.period_id
      and daterange(l.valid_from, l.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
      and (g.kind = 'whole_section' or v_group.kind = 'whole_section')
      and gs.section_id in (
        select gs2.section_id from public.teaching_group_sections gs2
        where gs2.teaching_group_id = new.teaching_group_id
      )
  ) then
    raise exception 'the Section already has a lesson then (lesson %)', new.id
      using errcode = 'check_violation', hint = 'lesson_section_busy';
  end if;

  return new;
end;
$$;

create or replace function public.teaching_assignments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A signed-in caller who is not the admin is refused by the table's own
  -- rules, with a clearer error, so the checks are skipped for them; but not
  -- inside a function that writes for such a caller and asks for every check
  -- (rahat.checked_writer, set by apply_long_leave_plan()), since the table's
  -- rules do not stop that function.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id)
     and coalesce(current_setting('rahat.checked_writer', true), '') = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.staff_id is distinct from old.staff_id
    or new.teaching_group_id is distinct from old.teaching_group_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a teaching assignment keeps its teacher and its group (assignment %)', old.id
      using errcode = 'check_violation', hint = 'assignment_moves';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.teaching_groups g
    where g.id = new.teaching_group_id and g.school_id = new.school_id and g.closed_on is not null
  ) then
    raise exception 'a closed teaching group cannot be given a teacher (group %)', new.teaching_group_id
      using errcode = 'check_violation', hint = 'group_closed';
  end if;
  return new;
end;
$$;

create or replace function public.responsibility_assignments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A signed-in caller who is not the admin is refused by the table's own
  -- rules, with a clearer error, so the checks are skipped for them; but not
  -- inside a function that writes for such a caller and asks for every check
  -- (rahat.checked_writer, set by apply_long_leave_plan()), since the table's
  -- rules do not stop that function.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id)
     and coalesce(current_setting('rahat.checked_writer', true), '') = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.staff_id is distinct from old.staff_id
    or new.code is distinct from old.code
    or new.section_id is distinct from old.section_id
    or new.school_id is distinct from old.school_id
    or new.class_level_ids is distinct from old.class_level_ids
  ) then
    raise exception 'a responsibility keeps its person, its kind, its Section and its Classes (assignment %)', old.id
      using errcode = 'check_violation', hint = 'responsibility_moves';
  end if;
  if not exists (
    select 1 from public.vocab v
    where v.domain = 'responsibility' and v.code = new.code
      and (v.school_id is null or v.school_id = new.school_id)
  ) then
    raise exception 'not a responsibility Rahat or this school knows (code %)', new.code
      using errcode = 'check_violation', hint = 'responsibility_unknown';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.vocab v
    where v.domain = 'responsibility' and v.code = new.code
      and v.school_id = new.school_id and v.archived_at is not null
  ) then
    raise exception 'the school has stopped using this responsibility (code %)', new.code
      using errcode = 'check_violation', hint = 'responsibility_retired';
  end if;
  if new.code = 'class_teacher' and new.section_id is null then
    raise exception 'a Class teacher is Class teacher of a Section (assignment %)', new.id
      using errcode = 'check_violation', hint = 'class_teacher_needs_section';
  end if;
  -- One Class teacher per Section at a time (the owner, 3 October 2026): a
  -- handover ends the old one the day before the new one starts. The Section
  -- is locked so two handovers at once cannot both pass.
  if new.code = 'class_teacher' then
    perform 1 from public.sections sec where sec.id = new.section_id for no key update;
    if exists (
      select 1 from public.responsibility_assignments ra
      where ra.section_id = new.section_id and ra.code = 'class_teacher' and ra.id <> new.id
        and daterange(ra.valid_from, ra.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
    ) then
      raise exception 'the Section already has a Class teacher on those dates (assignment %)', new.id
        using errcode = 'check_violation', hint = 'class_teacher_taken';
    end if;
  end if;
  -- One Class given the old way counts as the in-charge's Classes.
  if new.code = 'in_charge' and new.class_level_ids is null and new.class_level_id is not null then
    new.class_level_ids := array[new.class_level_id];
  end if;
  if new.class_level_ids is not null and (
    cardinality(new.class_level_ids) = 0
    or cardinality(new.class_level_ids) <> (select count(distinct x) from unnest(new.class_level_ids) as x)
    or exists (
      select 1 from unnest(new.class_level_ids) as x
      where not exists (
        select 1 from public.class_levels cl where cl.id = x and cl.school_id = new.school_id
      )
    )
  ) then
    raise exception 'the Classes must be this school''s, each once (assignment %)', new.id
      using errcode = 'check_violation', hint = 'responsibility_class_unknown';
  end if;
  return new;
end;
$$;

-- ─── §3 what Apply handed over ──────────────────────────────────────────────

create table public.leave_plan_changes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Her approved leave, by the absence it made, and her.
  absence_id uuid not null,
  leave_staff_id uuid not null,
  -- A teaching group handed to a colleague, or a Section's Class teacher post
  -- to a stand-in.
  kind text not null,
  teaching_group_id uuid,
  section_id uuid,
  -- The colleague who takes it, and the days.
  staff_id uuid not null,
  from_on date not null,
  to_on date not null,
  applied_by uuid not null,
  applied_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (absence_id, school_id) references public.staff_absences (id, school_id),
  foreign key (leave_staff_id, school_id) references public.staff (id, school_id),
  foreign key (teaching_group_id, school_id) references public.teaching_groups (id, school_id),
  foreign key (section_id, school_id) references public.sections (id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (applied_by, school_id) references public.staff (id, school_id),
  constraint leave_plan_changes_kind_check check (
    (kind = 'group' and teaching_group_id is not null and section_id is null)
    or (kind = 'class_teacher' and section_id is not null and teaching_group_id is null)
  ),
  constraint leave_plan_changes_dates_check check (to_on >= from_on)
);
comment on table public.leave_plan_changes is
  'What Apply on the plan for a long leave handed over (docs/leave.md, "The plan for a long leave"): a teaching group to a colleague, or a Section''s Class teacher post to a stand-in, for her leave''s days. Read by the admin, those who arrange cover in the school, herself, whoever approves her leave today and the colleague named; written only by apply_long_leave_plan().';

alter table public.leave_plan_changes enable row level security;
-- Each group and each post is handed over once for a leave.
create unique index leave_plan_changes_group_uq on public.leave_plan_changes (absence_id, teaching_group_id) where kind = 'group';
create unique index leave_plan_changes_section_uq on public.leave_plan_changes (absence_id, section_id) where kind = 'class_teacher';
create index leave_plan_changes_school_idx on public.leave_plan_changes (school_id, applied_at);
create index leave_plan_changes_leave_staff_idx on public.leave_plan_changes (leave_staff_id, school_id);
create index leave_plan_changes_staff_idx on public.leave_plan_changes (staff_id, school_id);
create index leave_plan_changes_applied_by_idx on public.leave_plan_changes (applied_by, school_id);
create index leave_plan_changes_group_idx on public.leave_plan_changes (teaching_group_id, school_id);
create index leave_plan_changes_section_idx on public.leave_plan_changes (section_id, school_id);

revoke all on public.leave_plan_changes from anon, authenticated, service_role;
grant select on public.leave_plan_changes to authenticated;

create policy leave_plan_changes_read on public.leave_plan_changes for select to authenticated
  using (
    public.is_admin(school_id)
    or school_id in (select public.schools_i_arrange())
    or leave_staff_id = public.my_staff_id(school_id)
    or staff_id = public.my_staff_id(school_id)
    or leave_staff_id in (select public.staff_i_approve_leave())
  );

-- ─── §4 Apply ───────────────────────────────────────────────────────────────

-- Hands over the teaching groups and Class teacher posts of the plan for her
-- long leave, all or nothing. p_groups: [{group, staff}]; p_class_teachers:
-- [{section, staff}]. Returns how many it handed over.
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
  if v_a.ends_on - v_a.starts_on + 1 <= 14 then
    raise exception 'a plan is for a leave longer than two weeks'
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
        values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_staff, v_l.room_id, v_start, v_end);
      else
        -- Not taught yet: the lesson itself goes to the colleague for those days.
        update public.lessons set staff_id = v_staff, valid_to = v_end where id = v_l.id;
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
      values (v_a.school_id, v_staff, v_group, v_gap.from_on, v_gap.to_on);
    end loop;
    insert into public.leave_plan_changes (school_id, absence_id, leave_staff_id, kind, teaching_group_id, staff_id, from_on, to_on, applied_by)
    values (v_a.school_id, v_a.id, v_a.staff_id, 'group', v_group, v_staff, v_from, v_last, v_me);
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
    values (v_a.school_id, v_staff, 'class_teacher', v_section, v_from, v_end);
    if (v_r.valid_to is null or v_r.valid_to > v_a.ends_on) and (v_her_left is null or v_her_left > v_a.ends_on) then
      insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from, valid_to)
      values (v_a.school_id, v_a.staff_id, 'class_teacher', v_section, v_a.ends_on + 1, v_r.valid_to);
    end if;
    insert into public.leave_plan_changes (school_id, absence_id, leave_staff_id, kind, section_id, staff_id, from_on, to_on, applied_by)
    values (v_a.school_id, v_a.id, v_a.staff_id, 'class_teacher', v_section, v_staff, v_from, v_end, v_me);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke execute on function public.apply_long_leave_plan(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.apply_long_leave_plan(uuid, jsonb, jsonb) to authenticated;
comment on function public.apply_long_leave_plan(uuid, jsonb, jsonb) is
  'Apply on the plan for a long leave, all or nothing: hands her teaching groups ([{group, staff}]) and Class teacher posts ([{section, staff}]) to colleagues from her first day (tomorrow once it has begun) to her last, calling off covers of those lessons then, with every guard''s check made. By whoever arranges cover for a Section of each, or the admin; never herself; each once.';
