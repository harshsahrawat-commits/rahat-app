-- Reverse of migration 20261121160000_apply_long_leave_plan.sql: Apply on the
-- plan for a long leave goes, with its record of what was handed over; the
-- three guards skip their checks again for any signed-in caller who is not
-- the admin; and a cover can no longer be called off as 'plan_applied'.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The record of what Apply handed over (leave_plan_changes).
-- The lessons, teaching assignments and Class teacher posts Apply made stay
-- as they are, each with its dates: they are ordinary rows of the timetable
-- and School set-up, which the admin can change. A cover called off as
-- 'plan_applied' is kept as called off, with the reason 'cancelled'.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after the code that calls apply_long_leave_plan() and
-- reads leave_plan_changes is gone from the deployed app.

set lock_timeout = '10s';

drop function public.apply_long_leave_plan(uuid, jsonb, jsonb);
drop table public.leave_plan_changes;

update public.substitutions set cancelled_why = 'cancelled' where cancelled_why = 'plan_applied';
alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed'));
comment on table public.substitutions is
  'A cover confirmed for one lesson on one date: a substitute, or supervision (docs/timetable.md; decisions 3a and 7a). The staffroom board: every member of staff reads it. Written only by confirm_cover(), cancel_cover() and withdraw_absence(); a change cancels the row and adds another, so every cover taught stays on record and counts (decision 8a).';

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
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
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
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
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
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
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
