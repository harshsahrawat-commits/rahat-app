-- Entering the timetable is a job the admin gives: "Timetable in Charge"
-- (audit phase 4, C-6; audit F-250, Harsh 5 December 2026, named by him on 8
-- December 2026 after his own "Substitution in Charge").
--
-- WHY THIS EXISTS. Only the admin could enter a Section's week or upload the
-- timetable. Harsh: making the timetable is a responsibility any employee can
-- hold. Now Mrs Rao (admin) gives Mr Dev (teacher; Maths, Class 6) "Timetable
-- in Charge" for Classes 9 to 12 from 10 December: he enters 9-A's week, on
-- the grid or by upload, and cannot change 3-A's. Ms Pillai (teacher; Class
-- teacher of 10-A), who does not hold it, enters no week. Mrs Rao still enters
-- every week, and only she sets the bell times and the rooms, which are the
-- whole school's.
--
-- WHAT IT DOES.
--   §1 The preset responsibility timetable_in_charge, "Timetable in Charge",
--      for some Classes or the whole school like Substitution in Charge:
--      seed_default_responsibilities() re-poured from 20261209000000 with it
--      added, and added to every school.
--   §2 sections_i_timetable(): the Sections whose week the signed-in person
--      enters by it today; writes_timetable_for_group(): whether they may
--      write a group's lessons (the admin, or the holder for a group drawn
--      only from those Sections, so a group shared with another Class stays
--      the admin's).
--   §3 lessons: the holder inserts, changes and removes those lessons under
--      the table's rules, and lessons_guard() (re-poured from
--      20261121160000) checks the holder's writes as it checks the admin's;
--      lessons_remove_guard() (re-poured from 20261115060000) keeps a lesson
--      already taught for the holder too.
--   §4 replace_timetable() (re-poured from 20261209040000): the holder
--      uploads the week of their own Classes; a row for another Class is
--      refused naming it (timetable_not_yours), and only their Classes'
--      lessons are kept or replaced, while a dated change of any Class
--      still holds its box.
--
-- Safe for the app deployed before it: a new preset nobody holds yet, new
-- functions and policies that only add a writer, and the same checks for
-- the admin. REVERSE: supabase/reverse/20261209160000_timetable_in_charge.sql.

set lock_timeout = '10s';

-- ─── §1 the preset ──────────────────────────────────────────────────────────

-- The same list as lib/school/presets.ts; a test keeps the two equal.
-- Callable by no one: it runs from the schools trigger and from this migration.
create or replace function public.seed_default_responsibilities(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.vocab (school_id, domain, code, label, sort_order, meta)
  select s, 'responsibility', r.code, r.label, r.sort_order,
         jsonb_build_object('built_in_key', r.code, 'kind', r.kind_key, 'scope', r.scope)
  from (values
    ('in_charge', 'In charge of a part of the school', 10, 'principal', 'classes'),
    ('examination_in_charge', 'Examination in-charge', 11, 'principal', 'none'),
    ('admissions_in_charge', 'Admissions in-charge', 12, 'principal', 'none'),
    ('discipline_in_charge', 'Discipline in-charge', 13, 'principal', 'none'),
    ('arrangement_in_charge', 'Substitution in Charge', 14, 'principal', 'classes'),
    ('leave_approver', 'Leave approver', 15, 'principal', 'classes'),
    ('timetable_in_charge', 'Timetable in Charge', 16, 'principal', 'classes'),
    ('head_of_department', 'Head of department', 20, 'teacher', 'subject'),
    ('subject_coordinator', 'Subject coordinator', 21, 'teacher', 'subject'),
    ('house_master', 'House master or mistress', 22, 'teacher', 'none'),
    ('club_in_charge', 'Club or activity in-charge', 23, 'teacher', 'none'),
    ('examination_duty', 'Examination duty', 24, 'teacher', 'none'),
    ('section_allotment', 'Section allotment', 25, 'teacher', 'classes')
  ) as r(code, label, sort_order, kind_key, scope)
  on conflict (school_id, domain, code) where school_id is not null do nothing;
$$;
revoke execute on function public.seed_default_responsibilities(uuid) from public, anon, authenticated, service_role;

select public.seed_default_responsibilities(s.id) from public.schools s;

-- ─── §2 whose week the holder enters ────────────────────────────────────────

-- The Sections whose week the signed-in person enters as Timetable in Charge
-- today: those of the Classes it names, or every Section when it names none.
-- The admin is not here: the admin enters every week by being the admin.
create or replace function public.sections_i_timetable() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select sec.id from public.sections sec
  where exists (
    select 1 from public.my_responsibilities() r
    where r.code = 'timetable_in_charge' and r.school_id = sec.school_id
      and (r.class_level_ids is null or sec.class_level_id = any (r.class_level_ids))
  );
$$;
revoke execute on function public.sections_i_timetable() from public, anon;
grant execute on function public.sections_i_timetable() to authenticated;
comment on function public.sections_i_timetable() is
  'The Sections whose week the signed-in person enters as Timetable in Charge today: its Classes, or the whole school (audit F-250).';

-- Whether the signed-in person writes a group's lessons: the admin, or the
-- Timetable in Charge when every Section the group draws from is theirs.
create or replace function public.writes_timetable_for_group(p_school uuid, p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin(p_school)
    or (
      exists (select 1 from public.teaching_group_sections gs
              where gs.teaching_group_id = p_group and gs.school_id = p_school)
      and not exists (select 1 from public.teaching_group_sections gs
                      where gs.teaching_group_id = p_group and gs.school_id = p_school
                        and gs.section_id not in (select public.sections_i_timetable()))
    );
$$;
revoke execute on function public.writes_timetable_for_group(uuid, uuid) from public, anon;
grant execute on function public.writes_timetable_for_group(uuid, uuid) to authenticated;
comment on function public.writes_timetable_for_group(uuid, uuid) is
  'Whether the signed-in person writes a teaching group''s lessons: the admin, or the Timetable in Charge when the group draws only from their Sections (audit F-250).';

-- ─── §3 the holder's writes to lessons ──────────────────────────────────────

create policy lessons_timetable_insert on public.lessons for insert to authenticated
  with check (public.writes_timetable_for_group(school_id, teaching_group_id));
create policy lessons_timetable_update on public.lessons for update to authenticated
  using (public.writes_timetable_for_group(school_id, teaching_group_id))
  with check (public.writes_timetable_for_group(school_id, teaching_group_id));
create policy lessons_timetable_delete on public.lessons for delete to authenticated
  using (public.writes_timetable_for_group(school_id, teaching_group_id));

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
  -- A signed-in caller who is neither the admin nor the Timetable in Charge
  -- of the lesson's Classes is refused by the table's own rules, with a
  -- clearer error, so the checks are skipped for them; but not inside a
  -- function that writes for such a caller and asks for every check
  -- (rahat.checked_writer, set by apply_long_leave_plan()), since the table's
  -- rules do not stop that function.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id)
     and not public.writes_timetable_for_group(new.school_id, new.teaching_group_id)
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

-- A lesson entered by mistake may be removed until it is first taught; after
-- that it is ended. A cover arranged for it keeps it (its key). The holder of
-- Timetable in Charge is held to it as the admin is.
create or replace function public.lessons_remove_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and (public.is_admin(old.school_id) or public.writes_timetable_for_group(old.school_id, old.teaching_group_id))
     and old.valid_from < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'a lesson already taught is ended, not removed (lesson %)', old.id
      using errcode = 'check_violation', hint = 'lesson_started';
  end if;
  -- A lesson with a cover on record, live or called off, stays.
  if exists (select 1 from public.substitutions s where s.lesson_id = old.id) then
    raise exception 'a lesson with a cover on record is ended, not removed (lesson %)', old.id
      using errcode = 'check_violation', hint = 'lesson_has_cover';
  end if;
  return old;
end;
$$;

comment on table public.lessons is
  'One lesson in the school''s week: a teaching group, its teacher and maybe a room, in one period of one weekday, with dates (docs/timetable.md). Every member of staff reads them; the admin writes them, and the Timetable in Charge writes those of their Classes'' groups (writes_timetable_for_group). No teacher or room is in two places at once, and no Section''s whole class is in two lessons at once (lessons_guard).';
comment on function public.lessons_remove_guard() is
  'A lesson is removed only before its first day and while no cover names it; after that the admin, or the Timetable in Charge of its Classes, ends it, so the week as it was stays on record.';

-- ─── §4 the upload, for the holder's Classes ────────────────────────────────

create or replace function public.replace_timetable(p_school uuid, p_session uuid, p_lessons jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_none constant uuid := '00000000-0000-0000-0000-000000000000';
  v_me uuid;
  v_session record;
  v_from date;
  v_old record;
  v_row record;
  v_hole record;
  v_start date;
  v_last date;
  v_any boolean;
  v_n int;
  -- The dated changes that stay: only these hold a box against the sheet's
  -- new rows, so two clashing rows of the sheet still meet lessons_guard().
  v_dated uuid[];
  v_kept int := 0;
  v_ended int := 0;
  v_removed int := 0;
  v_called_off int := 0;
  v_added int := 0;
  v_already int := 0;
  v_held int := 0;
  -- The groups this caller enters the week of: null for the admin (all);
  -- for the Timetable in Charge, those drawn only from the Sections of their Classes.
  v_groups uuid[];
  v_carried int := 0;
begin
  if not public.is_admin(p_school) then
    if not exists (select 1 from public.sections sec
                   where sec.school_id = p_school and sec.id in (select public.sections_i_timetable())) then
      raise exception 'only the admin or the Timetable in Charge replaces the timetable'
        using errcode = 'insufficient_privilege', hint = 'not_admin';
    end if;
    select coalesce(array_agg(g.id), '{}') into v_groups
    from public.teaching_groups g
    where g.school_id = p_school and g.session_id = p_session
      and public.writes_timetable_for_group(p_school, g.id);
  end if;
  -- lessons_guard() checks every lesson this writes, for the Timetable in
  -- Charge as for the admin.
  perform set_config('rahat.checked_writer', 'replace_timetable', true);
  v_me := public.my_staff_id(p_school);
  if p_lessons is null or jsonb_typeof(p_lessons) <> 'array' or jsonb_array_length(p_lessons) > 3000 then
    raise exception 'the sheet is a list of at most 3,000 lessons'
      using errcode = 'check_violation', hint = 'timetable_sheet';
  end if;

  -- Two uploads at once for one session wait for each other.
  select s.id, s.starts_on, s.ends_on into v_session
  from public.academic_sessions s
  where s.id = p_session and s.school_id = p_school
  for update;
  if not found then
    raise exception 'no such session in this school'
      using errcode = 'check_violation', hint = 'timetable_changed';
  end if;
  v_from := greatest(v_today, v_session.starts_on);
  if v_from > v_session.ends_on then
    raise exception 'the session has ended, so its week stays as it was'
      using errcode = 'check_violation', hint = 'timetable_session_ended';
  end if;

  -- The sheet, read once. Every row names its group, period, day and teacher.
  create temporary table if not exists replace_timetable_sheet (
    "row" int, group_id uuid, period_id uuid, weekday int, staff_id uuid, room_id uuid
  ) on commit drop;
  truncate pg_temp.replace_timetable_sheet;
  insert into pg_temp.replace_timetable_sheet
  select x."row", x.group_id, x.period_id, x.weekday, x.staff_id, x.room_id
  from jsonb_to_recordset(p_lessons) as x("row" int, group_id uuid, period_id uuid, weekday int, staff_id uuid, room_id uuid);
  if exists (select 1 from pg_temp.replace_timetable_sheet x
             where x."row" is null or x.group_id is null or x.period_id is null or x.weekday is null or x.staff_id is null) then
    raise exception 'every row of the sheet names its group, period, day and teacher'
      using errcode = 'check_violation', hint = 'timetable_sheet';
  end if;
  -- The Timetable in Charge enters only the weeks of their own Classes.
  if v_groups is not null then
    select min(x."row") into v_n from pg_temp.replace_timetable_sheet x where not (x.group_id = any (v_groups));
    if v_n is not null then
      raise exception 'that class is not one of yours (row %)', v_n
        using errcode = 'insufficient_privilege', hint = 'timetable_not_yours';
    end if;
  end if;
  create index if not exists replace_timetable_sheet_box
    on pg_temp.replace_timetable_sheet (group_id, period_id, weekday, staff_id);

  -- The lessons in force that day or later, each marked: as the sheet has it,
  -- a dated change, or to be replaced. A dated change is a lesson with a last
  -- day that the same lesson does not take up again after (an exam day, a
  -- colleague's lessons for a long leave, a leaver's last weeks), or one that
  -- starts after that day without taking up the same lesson that stopped
  -- before it (a leaver's class handed to a colleague from her last day).
  -- The same lesson stopped and taken up again is the week's own lesson,
  -- paused around a dated change, and is replaced like any other.
  create temporary table if not exists replace_timetable_week (
    id uuid primary key, valid_from date, valid_to date, as_sheet boolean, dated boolean, in_scope boolean
  ) on commit drop;
  truncate pg_temp.replace_timetable_week;
  insert into pg_temp.replace_timetable_week
  select l.id, l.valid_from, l.valid_to,
         exists (select 1 from pg_temp.replace_timetable_sheet x
                 where x.group_id = l.teaching_group_id and x.period_id = l.period_id and x.weekday = l.weekday
                   and x.staff_id = l.staff_id and coalesce(x.room_id, v_none) = coalesce(l.room_id, v_none)),
         (l.valid_to is not null and not exists (
            select 1 from public.lessons a
            where a.school_id = l.school_id and a.session_id = l.session_id
              and a.teaching_group_id = l.teaching_group_id and a.period_id = l.period_id and a.weekday = l.weekday
              and a.staff_id = l.staff_id and coalesce(a.room_id, v_none) = coalesce(l.room_id, v_none)
              and a.valid_from > l.valid_to))
         or (l.valid_from > v_from and not exists (
            select 1 from public.lessons a
            where a.school_id = l.school_id and a.session_id = l.session_id
              and a.teaching_group_id = l.teaching_group_id and a.period_id = l.period_id and a.weekday = l.weekday
              and a.staff_id = l.staff_id and coalesce(a.room_id, v_none) = coalesce(l.room_id, v_none)
              and a.valid_to < l.valid_from)),
         v_groups is null or l.teaching_group_id = any (v_groups)
  from public.lessons l
  where l.school_id = p_school and l.session_id = p_session
    and (l.valid_to is null or l.valid_to >= v_from);
  -- Every dated change holds its box, a Class's that is not the caller's too;
  -- only the caller's Classes' lessons are kept or replaced.
  select count(*) filter (where w.in_scope and (w.as_sheet or w.dated)),
         coalesce(array_agg(w.id) filter (where w.dated and not w.as_sheet), '{}')
    into v_kept, v_dated
  from pg_temp.replace_timetable_week w;

  -- Every other lesson is replaced.
  for v_old in
    select w.id, w.valid_from
    from pg_temp.replace_timetable_week w
    where w.in_scope and not w.as_sheet and not w.dated
    order by w.valid_from, w.id
  loop
    update public.substitutions s
       set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'timetable_replaced'
     where s.lesson_id = v_old.id and s.school_id = p_school
       and s.cancelled_at is null and s.on_date >= v_from;
    get diagnostics v_n = row_count;
    v_called_off := v_called_off + v_n;
    if v_old.valid_from < v_from then
      update public.lessons set valid_to = v_from - 1 where id = v_old.id;
      v_ended := v_ended + 1;
    elsif exists (select 1 from public.substitutions s where s.lesson_id = v_old.id and s.school_id = p_school) then
      raise exception 'a substitution was arranged for a lesson the new timetable drops, which has not started yet (lesson %)', v_old.id
        using errcode = 'check_violation', hint = 'timetable_cover_on_record';
    else
      delete from public.lessons where id = v_old.id;
      v_removed := v_removed + 1;
    end if;
  end loop;

  -- Each row: one the week has as it stands is already set, and goes on
  -- after that lesson only when every copy of it has a last day (the week
  -- carries it on, as the sheet says); any other row is added from that day.
  -- Either way around the days a dated change holds its box, and no later
  -- than its teacher's last day.
  for v_row in
    select x.*, st.left_on, m.matched, m.all_end
    from pg_temp.replace_timetable_sheet x
    left join public.staff st on st.id = x.staff_id and st.school_id = p_school
    cross join lateral (
      select count(*) > 0 as matched,
             case when bool_and(l.valid_to is not null) then max(l.valid_to) end as all_end
      from pg_temp.replace_timetable_week w join public.lessons l on l.id = w.id
      where w.as_sheet and x.group_id = l.teaching_group_id and x.period_id = l.period_id and x.weekday = l.weekday
        and x.staff_id = l.staff_id and coalesce(x.room_id, v_none) = coalesce(l.room_id, v_none)
    ) m
    order by x."row"
  loop
    if v_row.matched then
      v_already := v_already + 1;
      continue when v_row.all_end is null;
      v_start := v_row.all_end + 1;
    else
      v_start := v_from;
    end if;
    v_last := least(v_session.ends_on, v_row.left_on);
    v_any := false;
    for v_hole in
      select l.valid_from, l.valid_to
      from public.lessons l
      join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
      where l.id = any(v_dated)
        and l.weekday = v_row.weekday and l.period_id = v_row.period_id
        and (l.valid_to is null or l.valid_to >= v_start)
        and (
          l.staff_id = v_row.staff_id
          or l.teaching_group_id = v_row.group_id
          or (v_row.room_id is not null and l.room_id = v_row.room_id)
          or ((g.kind = 'whole_section'
               or exists (select 1 from public.teaching_groups g2
                          where g2.id = v_row.group_id and g2.school_id = p_school and g2.kind = 'whole_section'))
              and exists (select 1 from public.teaching_group_sections a
                          join public.teaching_group_sections b on b.section_id = a.section_id
                          where a.teaching_group_id = l.teaching_group_id and b.teaching_group_id = v_row.group_id))
        )
      order by l.valid_from
    loop
      exit when v_start is null or v_start > v_last;
      if v_hole.valid_from > v_start then
        perform public.replace_timetable_add(p_school, p_session, v_row."row", v_row.group_id, v_row.period_id,
                                             v_row.weekday, v_row.staff_id, v_row.room_id, v_start,
                                             least(v_hole.valid_from - 1, v_last));
        v_any := true;
      end if;
      v_start := case when v_hole.valid_to is null then null else greatest(v_start, v_hole.valid_to + 1) end;
    end loop;
    if v_start is not null and v_start <= v_last then
      perform public.replace_timetable_add(p_school, p_session, v_row."row", v_row.group_id, v_row.period_id,
                                           v_row.weekday, v_row.staff_id, v_row.room_id, v_start,
                                           -- Open to the session's end, as the Section's week adds a lesson; to her last day for a leaver.
                                           case when v_row.left_on is not null and v_row.left_on <= v_session.ends_on then v_row.left_on end);
      v_any := true;
    end if;
    if v_row.matched then
      if v_any then
        v_carried := v_carried + 1;
      end if;
    elsif v_any then
      v_added := v_added + 1;
    else
      v_held := v_held + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'from', v_from,
    'added', v_added,
    'already_set', v_already,
    'held', v_held,
    'carried_on', v_carried,
    'kept', v_kept,
    'ended', v_ended,
    'removed', v_removed,
    'called_off', v_called_off
  );
end;
$$;
revoke execute on function public.replace_timetable(uuid, uuid, jsonb) from public, anon;
grant execute on function public.replace_timetable(uuid, uuid, jsonb) to authenticated;
comment on function public.replace_timetable(uuid, uuid, jsonb) is
  'The timetable upload of the admin, or of the Timetable in Charge for their Classes (audit F-157, F-250): from the day a change starts, the session''s week becomes the sheet. Lessons the sheet has as they stand and dated changes (exam days, a long leave''s lessons, a leaver''s last weeks) stay; every other lesson ends or comes off, its substitutions from that day called off as timetable_replaced; each new row is added around the days a dated change holds its box, up to its teacher''s last day. All or nothing.';

reset lock_timeout;
