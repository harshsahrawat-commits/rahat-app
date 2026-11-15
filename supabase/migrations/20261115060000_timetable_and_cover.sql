-- The timetable and cover: the school's bell times, each Section's week of
-- lessons, a teacher's absence and the cover arranged for it (group 2's first
-- flow; the owner's eight answers of 15 November 2026; docs/timetable.md).
--
-- WHY THIS EXISTS. At 7:05 on a Tuesday Mrs Sharma, Class teacher of 3-A,
-- has a fever and four periods to teach. Today a vice principal reads a
-- printed timetable, phones around and writes the "arrangement" on the
-- staffroom board. With Rahat she says "I can't come today", Rahat lists her
-- periods with a suggested teacher for each, the person who arranges cover
-- for Class 3 confirms once, and each substitute sees "Period 1, 3-A,
-- English, room 12". Rahat held Sections, teaching groups and who teaches
-- them, but no bell times, no week of lessons and no absences.
-- docs/school-architecture.md sketched these shapes ("Designed later"); this
-- is them.
--
-- The owner decided (15 November 2026, "I agree with all the recommendations
-- for the eight questions"):
--   2a  The school enters the week it already has, on a grid or from Excel;
--       Rahat does not build a timetable from rules.
--   3a  An "Arrangement in-charge" responsibility the admin gives to several
--       people, each for their own Classes (or the whole school); the
--       principal arranges for any Class nobody holds. Rahat suggests, the
--       in-charge confirms, and nothing is a cover until confirmed.
--   4a  A teacher says she can't come, or an in-charge marks her absent, for
--       a whole day or some periods.
--   5a  Rahat's order of suggestion lives in the app (lib/timetable/), with
--       three school settings (§5). The database holds only what may never be
--       broken: whoever covers is on the staff, present and free when the
--       cover is confirmed, a later absence of theirs calls it off, and the
--       admin cannot give them a lesson in that period.
--   6a  The substitute, the absent teacher and the Section's Class teacher
--       are told, by the screens reading these rows; parents are not.
--   7a  A cover is a substitute, or supervision (someone sits with the class).
--   8a  Covers per teacher per month are counted from substitutions.
-- And, carried in from requests' cover (#718): the substitute for a Section's
-- first period takes its register that day while its Class teacher is away,
-- unless she already asked someone to (§6).
--
-- WHAT IT DOES.
--   §1 timetable_periods (bell times, one set per school per session), rooms,
--      and lessons (a teaching group, a teacher and maybe a room in one period
--      of one weekday, with dates). Every member of staff reads them; the
--      admin writes them, held by their guards: no teacher or room in two
--      places at once, and no Section's whole class in two lessons at once.
--   §2 The preset responsibility arrangement_in_charge (Classes, or the whole
--      school), and whom the signed-in person arranges cover for:
--      sections_i_arrange(), schools_i_arrange().
--   §3 staff_absences and substitutions. Read by those who need them; written
--      only through the functions in §4.
--   §4 report_absence(), withdraw_absence(), confirm_cover(), cancel_cover(),
--      and a trigger on teaching_groups that calls off the covers of a group
--      that closes.
--   §5 Three school settings for Rahat's suggestions: cover_max_a_day,
--      cover_principal and cover_order.
--   §6 registers_i_cover() also lists the register a first period's
--      substitute takes.
--
-- WHO SEES WHAT. The week of lessons and the covers are the staffroom
-- board: every member of staff reads them. An absence, with its reason, is
-- read by the person herself, whoever arranges cover anywhere in the school
-- (they must know who is away to know who is free), the principal and the
-- admin. No parent reads any of it.
--
-- HINTS raised here, put into words by the screens: period_moves,
-- period_overlap, lesson_moves, lesson_started, lesson_outside_session,
-- lesson_group_closed, lesson_teacher_left, lesson_teacher_admin,
-- lesson_teacher_busy, lesson_room_busy, lesson_section_busy,
-- lesson_has_cover, lesson_dates, absence_not_staff, absence_not_yours, absence_when,
-- absence_after_leaving, absence_periods, absence_reason, absence_already,
-- absence_unknown, absence_has_cover, cover_not_staff, cover_items,
-- cover_lesson_unknown, cover_when, cover_lesson_not_that_day, cover_past,
-- cover_not_yours, cover_teacher_present, cover_kind, cover_staff_unknown,
-- cover_staff_left, cover_staff_away, cover_staff_busy, cover_unknown.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Five new tables and new functions; a
-- trigger on teaching_groups that only touches covers, of which there are
-- none until confirm_cover() is called; a
-- new preset in every school's list of responsibilities, which the deployed
-- Staff page offers like any other; three more settings the deployed pages
-- never write; and registers_i_cover() answering one more case, which no row
-- can raise until a cover is confirmed through confirm_cover(), and no
-- deployed screen calls it. Nothing existing is taken away.
--
-- REVERSE: supabase/reverse/20261115060000_timetable_and_cover.sql.

set lock_timeout = '10s';

-- ─── §1 bell times, rooms and the week of lessons ───────────────────────────

create table public.timetable_periods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  -- "Period 1", "Zero period". Periods are ordered by when they start.
  name text not null,
  -- In India's time. Summer and winter timings change these in place.
  starts_at time not null,
  ends_at time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  unique (id, session_id, school_id),
  foreign key (session_id, school_id)
    references public.academic_sessions (id, school_id),
  constraint timetable_periods_name_check
    check (name = btrim(name) and char_length(name) between 1 and 30),
  constraint timetable_periods_times_check check (ends_at > starts_at)
);
comment on table public.timetable_periods is
  'The school day''s periods, one set per school per session, in India''s time (docs/timetable.md). Every member of staff reads them; the admin writes them. A period no lesson uses may be removed.';

alter table public.timetable_periods enable row level security;
create unique index timetable_periods_name_uq on public.timetable_periods (session_id, lower(name));
create index timetable_periods_session_idx on public.timetable_periods (session_id, school_id);
create index timetable_periods_school_idx on public.timetable_periods (school_id);
create trigger timetable_periods_updated_at before update on public.timetable_periods
  for each row execute function public.set_updated_at();

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- "Room 12", "Physics lab".
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint rooms_name_check check (name = btrim(name) and char_length(name) between 1 and 40)
);
comment on table public.rooms is
  'The school''s rooms and labs, named once so a lesson can say where it happens (docs/timetable.md). Every member of staff reads them; the admin writes them. A room no lesson uses may be removed.';

alter table public.rooms enable row level security;
create unique index rooms_name_uq on public.rooms (school_id, lower(name));
create trigger rooms_updated_at before update on public.rooms
  for each row execute function public.set_updated_at();

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  session_id uuid not null,
  period_id uuid not null,
  -- 1 Monday to 6 Saturday. A Saturday lesson happens only on the Saturdays
  -- the school calendar opens for the Class.
  weekday smallint not null,
  -- Always a teaching group: a whole-Section subject has a group of its own.
  teaching_group_id uuid not null,
  -- Who teaches it in this period; usually one of the group's teachers.
  staff_id uuid not null,
  room_id uuid,
  -- A change of timetable ends a lesson and starts another, so last term's
  -- week stays on record.
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (period_id, session_id, school_id)
    references public.timetable_periods (id, session_id, school_id),
  foreign key (teaching_group_id, session_id, school_id)
    references public.teaching_groups (id, session_id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (room_id, school_id) references public.rooms (id, school_id),
  constraint lessons_weekday_check check (weekday between 1 and 6),
  constraint lessons_dates_check check (valid_to is null or valid_to >= valid_from)
);
comment on table public.lessons is
  'One lesson in the school''s week: a teaching group, its teacher and maybe a room, in one period of one weekday, with dates (docs/timetable.md). Every member of staff reads them; the admin writes them. No teacher or room is in two places at once, and no Section''s whole class is in two lessons at once (lessons_guard).';

alter table public.lessons enable row level security;
create index lessons_slot_idx on public.lessons (school_id, weekday, period_id);
create index lessons_staff_idx on public.lessons (staff_id, school_id);
create index lessons_group_idx on public.lessons (teaching_group_id, school_id);
create index lessons_room_idx on public.lessons (room_id, school_id);
create index lessons_period_idx on public.lessons (period_id, session_id, school_id);
create index lessons_session_idx on public.lessons (session_id, school_id);
create trigger lessons_updated_at before update on public.lessons
  for each row execute function public.set_updated_at();

-- A period stays in its school and session, and no two periods of a session
-- overlap in time. Steps aside for a signed-in caller who is not the admin:
-- the policy refuses them.
create or replace function public.timetable_periods_guard()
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
    new.school_id is distinct from old.school_id
    or new.session_id is distinct from old.session_id
  ) then
    raise exception 'a period keeps its school and session (period %)', old.id
      using errcode = 'check_violation', hint = 'period_moves';
  end if;
  -- Two changes at once to one session's bell times wait for each other.
  perform 1 from public.academic_sessions s where s.id = new.session_id for no key update;
  if exists (
    select 1 from public.timetable_periods p
    where p.session_id = new.session_id and p.id <> new.id
      and p.starts_at < new.ends_at and new.starts_at < p.ends_at
  ) then
    raise exception 'two periods of a day cannot overlap (period %)', new.id
      using errcode = 'check_violation', hint = 'period_overlap';
  end if;
  return new;
end;
$$;
comment on function public.timetable_periods_guard() is
  'A period keeps its school and session; no two periods of one session overlap in time.';
revoke execute on function public.timetable_periods_guard() from public, anon, authenticated, service_role;
create trigger timetable_periods_guard
  before insert or update on public.timetable_periods
  for each row execute function public.timetable_periods_guard();

-- The rules of one lesson. Steps aside for a signed-in caller who is not the
-- admin: the policy refuses them.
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
comment on function public.lessons_guard() is
  'A lesson keeps its group, period and day; once taught only its last day changes, to yesterday at the earliest; it falls inside its session, its group is open and its teacher has not left; no teacher is in two lessons or a lesson and a cover at once, no room holds two groups, and nothing runs beside a whole-Section group''s lesson. Never ends before a cover arranged for it.';
revoke execute on function public.lessons_guard() from public, anon, authenticated, service_role;
create trigger lessons_guard
  before insert or update on public.lessons
  for each row execute function public.lessons_guard();

-- A lesson entered by mistake may be removed until it is first taught; after
-- that it is ended. A cover arranged for it keeps it (its key).
create or replace function public.lessons_remove_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and public.is_admin(old.school_id)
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
comment on function public.lessons_remove_guard() is
  'A lesson is removed only before its first day and while no cover names it; after that the admin ends it, so the week as it was stays on record.';
revoke execute on function public.lessons_remove_guard() from public, anon, authenticated, service_role;
create trigger lessons_remove_guard
  before delete on public.lessons
  for each row execute function public.lessons_remove_guard();

revoke all on public.timetable_periods, public.rooms, public.lessons
  from anon, authenticated, service_role;
grant select, insert, update, delete on public.timetable_periods, public.rooms, public.lessons
  to authenticated;

create policy timetable_periods_staff_read on public.timetable_periods for select to authenticated
  using (public.is_school_staff(school_id));
create policy timetable_periods_admin_insert on public.timetable_periods for insert to authenticated
  with check (public.is_admin(school_id));
create policy timetable_periods_admin_update on public.timetable_periods for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy timetable_periods_admin_delete on public.timetable_periods for delete to authenticated
  using (public.is_admin(school_id));

create policy rooms_staff_read on public.rooms for select to authenticated
  using (public.is_school_staff(school_id));
create policy rooms_admin_insert on public.rooms for insert to authenticated
  with check (public.is_admin(school_id));
create policy rooms_admin_update on public.rooms for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy rooms_admin_delete on public.rooms for delete to authenticated
  using (public.is_admin(school_id));

create policy lessons_staff_read on public.lessons for select to authenticated
  using (public.is_school_staff(school_id));
create policy lessons_admin_insert on public.lessons for insert to authenticated
  with check (public.is_admin(school_id));
create policy lessons_admin_update on public.lessons for update to authenticated
  using (public.is_admin(school_id)) with check (public.is_admin(school_id));
create policy lessons_admin_delete on public.lessons for delete to authenticated
  using (public.is_admin(school_id));

-- ─── §2 the Arrangement in-charge, and whom a person arranges cover for ─────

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
    ('arrangement_in_charge', 'Arrangement in-charge', 14, 'principal', 'classes'),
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

-- The Sections whose cover the signed-in person arranges today: those of the
-- Classes their Arrangement in-charge names (all of them when it names
-- none), and, for the principal, those of every Class nobody arranges for
-- (decision 3a). A Principal-kind in-charge of only some Classes is not "the
-- principal" here, as for notices (schools_i_principal()).
create or replace function public.sections_i_arrange() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select r.school_id, r.class_level_ids
    from public.my_responsibilities() r
    where r.code = 'arrangement_in_charge'
  ),
  held as (
    select ra.school_id, ra.class_level_ids
    from public.responsibility_assignments ra
    join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    cross join today
    where ra.code = 'arrangement_in_charge'
      and ra.school_id in (select public.schools_i_principal())
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
      and (st.left_on is null or st.left_on >= today.d)
  )
  select sec.id from public.sections sec
  where exists (
    select 1 from mine m
    where m.school_id = sec.school_id
      and (m.class_level_ids is null or sec.class_level_id = any (m.class_level_ids))
  )
  union
  select sec.id from public.sections sec
  where sec.school_id in (select public.schools_i_principal())
    and not exists (
      select 1 from held h
      where h.school_id = sec.school_id
        and (h.class_level_ids is null or sec.class_level_id = any (h.class_level_ids))
    );
$$;
revoke execute on function public.sections_i_arrange() from public, anon;
grant execute on function public.sections_i_arrange() to authenticated;
comment on function public.sections_i_arrange() is
  'The Sections whose cover the signed-in person arranges today: by their Arrangement in-charge (its Classes, or the whole school), and for the principal every Class nobody holds it for (the owner, 15 November 2026, decision 3a).';

-- The schools where the signed-in person arranges cover for some Section,
-- or leads as the principal: they read the school's absences.
create or replace function public.schools_i_arrange() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select sec.school_id from public.sections sec
  where sec.id in (select public.sections_i_arrange())
  union
  select public.schools_i_principal();
$$;
revoke execute on function public.schools_i_arrange() from public, anon;
grant execute on function public.schools_i_arrange() to authenticated;
comment on function public.schools_i_arrange() is
  'The schools where the signed-in person arranges cover for some Section, or is the principal. They read every absence of the school, since knowing who is free means knowing who is away.';

-- Whether the signed-in person arranges cover for a teacher's lessons
-- between two days: some lesson of theirs in force then is taught to one of
-- the person's Sections. Called only by the functions below.
create or replace function public.arranges_for_staff(p_school uuid, p_staff uuid, p_from date, p_to date)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lessons l
    join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
    where l.school_id = p_school and l.staff_id = p_staff
      and daterange(l.valid_from, l.valid_to, '[]') && daterange(p_from, p_to, '[]')
      and gs.section_id in (select public.sections_i_arrange())
  );
$$;
revoke execute on function public.arranges_for_staff(uuid, uuid, date, date) from public, anon, authenticated, service_role;

-- Whether the signed-in person arranges cover for one lesson.
create or replace function public.arranges_for_lesson(p_lesson uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lessons l
    join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
    where l.id = p_lesson
      and gs.section_id in (select public.sections_i_arrange())
  );
$$;
revoke execute on function public.arranges_for_lesson(uuid) from public, anon, authenticated, service_role;

-- ─── §3 absences and covers ─────────────────────────────────────────────────

create table public.staff_absences (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_id uuid not null,
  -- One day, or a run of days.
  starts_on date not null,
  ends_on date not null,
  -- Null for the whole day; otherwise the periods she is away, on one day.
  period_ids uuid[],
  -- A word from a short list, never free text, so no illness is written down.
  reason text,
  -- Who said so: the person herself, or whoever arranges her cover.
  source text not null,
  reported_by uuid not null,
  -- The form's own id for one press: a second press finds this row.
  request_key uuid not null,
  created_at timestamptz not null default now(),
  -- She is back from this moment: covers of later periods are cancelled,
  -- and those already taught stay on record.
  withdrawn_at timestamptz,
  withdrawn_by uuid,
  unique (id, school_id),
  unique (school_id, request_key),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (reported_by, school_id) references public.staff (id, school_id),
  foreign key (withdrawn_by, school_id) references public.staff (id, school_id),
  constraint staff_absences_dates_check check (ends_on >= starts_on and ends_on <= starts_on + 30),
  constraint staff_absences_periods_check check (
    period_ids is null
    or (starts_on = ends_on and cardinality(period_ids) between 1 and 16 and array_position(period_ids, null) is null)
  ),
  constraint staff_absences_reason_check
    check (reason is null or reason in ('unwell', 'personal', 'training', 'school_duty', 'other')),
  constraint staff_absences_source_check check (source in ('self', 'in_charge')),
  constraint staff_absences_withdrawn_check check ((withdrawn_at is null) = (withdrawn_by is null))
);
comment on table public.staff_absences is
  'A member of staff away for a day, a run of days or some periods of one day, as she said or as whoever arranges her cover marked it (docs/timetable.md; decision 4a). Read by herself, those who arrange cover in the school, the principal and the admin; written only by report_absence() and withdraw_absence(). Leave will feed it later.';

alter table public.staff_absences enable row level security;
create index staff_absences_staff_idx on public.staff_absences (staff_id, starts_on);
create index staff_absences_school_idx on public.staff_absences (school_id, starts_on);
create index staff_absences_reported_by_idx on public.staff_absences (reported_by, school_id);
create index staff_absences_withdrawn_by_idx on public.staff_absences (withdrawn_by, school_id);

create table public.substitutions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  lesson_id uuid not null,
  on_date date not null,
  -- The absence it covers.
  absence_id uuid not null,
  -- A substitute teaches; supervision means someone sits with the class.
  kind text not null,
  staff_id uuid not null,
  confirmed_by uuid not null,
  confirmed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid,
  -- Why: another person was chosen, the teacher came back, the one covering
  -- is now away themselves, the lesson's group closed, or the in-charge
  -- called it off.
  cancelled_why text,
  unique (id, school_id),
  foreign key (lesson_id, school_id) references public.lessons (id, school_id),
  foreign key (absence_id, school_id) references public.staff_absences (id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (confirmed_by, school_id) references public.staff (id, school_id),
  foreign key (cancelled_by, school_id) references public.staff (id, school_id),
  constraint substitutions_kind_check check (kind in ('substitute', 'supervision')),
  -- Called off by a person, or by Rahat when the lesson's group closed
  -- (then by whoever closed it, when that was a member of staff).
  constraint substitutions_cancelled_check check (
    (cancelled_at is null) = (cancelled_why is null)
    and (cancelled_at is not null or cancelled_by is null)
    and (cancelled_at is null or cancelled_by is not null or cancelled_why = 'lesson_ended')
  ),
  constraint substitutions_cancelled_why_check
    check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled'))
);
comment on table public.substitutions is
  'A cover confirmed for one lesson on one date: a substitute, or supervision (docs/timetable.md; decisions 3a and 7a). The staffroom board: every member of staff reads it. Written only by confirm_cover(), cancel_cover() and withdraw_absence(); a change cancels the row and adds another, so every cover taught stays on record and counts (decision 8a).';

alter table public.substitutions enable row level security;
-- One cover in force per lesson per date.
create unique index substitutions_live_uq on public.substitutions (lesson_id, on_date) where cancelled_at is null;
create index substitutions_staff_idx on public.substitutions (staff_id, on_date);
create index substitutions_school_idx on public.substitutions (school_id, on_date);
create index substitutions_absence_idx on public.substitutions (absence_id, school_id);
create index substitutions_lesson_idx on public.substitutions (lesson_id, school_id);
create index substitutions_confirmed_by_idx on public.substitutions (confirmed_by, school_id);
create index substitutions_cancelled_by_idx on public.substitutions (cancelled_by, school_id);

revoke all on public.staff_absences, public.substitutions from anon, authenticated, service_role;
grant select on public.staff_absences, public.substitutions to authenticated;

create policy staff_absences_read on public.staff_absences for select to authenticated
  using (
    staff_id = public.my_staff_id(school_id)
    or public.is_admin(school_id)
    or school_id in (select public.schools_i_arrange())
  );
create policy substitutions_staff_read on public.substitutions for select to authenticated
  using (public.is_school_staff(school_id));

-- ─── §4 saying she is away, and arranging the cover ─────────────────────────

-- A member of staff says she can't come, or whoever arranges her cover marks
-- her absent: today up to 14 days ahead, for a run of up to 31 days, or some
-- periods of one day. A second press of the same form returns the same row.
create or replace function public.report_absence(
  p_school uuid,
  p_staff uuid,
  p_starts date,
  p_ends date,
  p_periods uuid[],
  p_reason text,
  p_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_id uuid;
  v_source text;
  v_staff record;
  v_periods uuid[];
begin
  if v_me is null then
    raise exception 'only the school''s staff say who is away'
      using errcode = 'insufficient_privilege', hint = 'absence_not_staff';
  end if;
  if p_key is null then
    raise exception 'each press carries its own key'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;
  select a.id into v_id from public.staff_absences a
  where a.school_id = p_school and a.request_key = p_key;
  if found then
    return v_id;
  end if;

  if p_starts is null or p_ends is null
     or p_starts < v_today or p_starts > v_today + 14
     or p_ends < p_starts or p_ends > p_starts + 30 then
    raise exception 'an absence starts today or within 14 days, and lasts at most 31 days'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;

  select st.id, st.role, st.left_on into v_staff
  from public.staff st where st.id = p_staff and st.school_id = p_school;
  if not found or v_staff.role = 'admin' then
    raise exception 'not a member of this school''s staff'
      using errcode = 'check_violation', hint = 'absence_not_staff';
  end if;

  if p_staff = v_me then
    v_source := 'self';
  elsif public.arranges_for_staff(p_school, p_staff, p_starts, p_ends) then
    v_source := 'in_charge';
  else
    raise exception 'you do not arrange this teacher''s cover'
      using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
  end if;

  if v_staff.left_on is not null and v_staff.left_on < p_ends then
    raise exception 'the teacher has left the school by then'
      using errcode = 'check_violation', hint = 'absence_after_leaving';
  end if;

  if p_periods is not null then
    v_periods := array(select distinct x from unnest(p_periods) as x where x is not null order by 1);
    if p_starts <> p_ends
       or cardinality(v_periods) = 0
       or cardinality(v_periods) <> cardinality(p_periods)
       or exists (
         select 1 from unnest(v_periods) as x
         where not exists (
           select 1 from public.timetable_periods tp
           join public.academic_sessions s on s.id = tp.session_id and s.school_id = tp.school_id
           where tp.id = x and tp.school_id = p_school
             and p_starts between s.starts_on and s.ends_on
         )
       ) then
      raise exception 'some periods are chosen for one day only, each once, from that day''s bell times'
        using errcode = 'check_violation', hint = 'absence_periods';
    end if;
  end if;

  if p_reason is not null and p_reason not in ('unwell', 'personal', 'training', 'school_duty', 'other') then
    raise exception 'not a reason Rahat knows'
      using errcode = 'check_violation', hint = 'absence_reason';
  end if;

  -- Two reports at once for one person wait for each other; a second press
  -- that waited finds the first one's row.
  perform 1 from public.staff st where st.id = p_staff for no key update;
  select a.id into v_id from public.staff_absences a
  where a.school_id = p_school and a.request_key = p_key;
  if found then
    return v_id;
  end if;
  if exists (
    select 1 from public.staff_absences a
    where a.staff_id = p_staff and a.school_id = p_school and a.withdrawn_at is null
      and daterange(a.starts_on, a.ends_on, '[]') && daterange(p_starts, p_ends, '[]')
      and (a.period_ids is null or v_periods is null or a.period_ids && v_periods)
  ) then
    raise exception 'already away on some of those days or periods'
      using errcode = 'check_violation', hint = 'absence_already';
  end if;

  insert into public.staff_absences
    (school_id, staff_id, starts_on, ends_on, period_ids, reason, source, reported_by, request_key)
  values
    (p_school, p_staff, p_starts, p_ends, v_periods, p_reason, v_source, v_me, p_key)
  returning id into v_id;

  -- Whoever is away covers nothing then: their covers still to come in the
  -- absence are called off, and those classes need cover again.
  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'substitute_away'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.school_id = p_school and s.staff_id = p_staff and s.cancelled_at is null
     and s.on_date between p_starts and p_ends
     and (v_periods is null or l.period_id = any (v_periods))
     and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata');
  return v_id;
end;
$$;
revoke execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid) from public, anon;
grant execute on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid) to authenticated;
comment on function public.report_absence(uuid, uuid, date, date, uuid[], text, uuid) is
  'Records that a member of staff is away: she herself, or whoever arranges cover for her lessons (decision 4a). Today up to 14 days ahead, up to 31 days, or some periods of one day; a reason from a short list. A second press with the same key returns the same absence.';

-- She is back. The person herself may say so while no cover of a period
-- still to come is arranged; whoever arranges her cover may say so at any
-- time, which cancels the covers of periods still to come. Covers already
-- taught stay on record.
create or replace function public.withdraw_absence(p_absence uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a record;
  v_me uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_arranges boolean;
  v_covered boolean;
begin
  -- The caller is on the absence's school's staff before its row is locked.
  select public.my_staff_id(a.school_id) into v_me from public.staff_absences a where a.id = p_absence;
  if v_me is null then
    raise exception 'no such absence'
      using errcode = 'check_violation', hint = 'absence_unknown';
  end if;
  select a.* into v_a from public.staff_absences a where a.id = p_absence for update;
  if v_a.withdrawn_at is not null then
    return;
  end if;
  if v_a.ends_on < v_today then
    raise exception 'that absence is over'
      using errcode = 'check_violation', hint = 'absence_when';
  end if;

  v_arranges := public.arranges_for_staff(v_a.school_id, v_a.staff_id, greatest(v_a.starts_on, v_today), v_a.ends_on);
  select exists (
    select 1 from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    where s.absence_id = v_a.id and s.cancelled_at is null
      and s.on_date + tp.starts_at > v_now
  ) into v_covered;

  if v_a.staff_id = v_me and not v_arranges then
    if v_covered then
      raise exception 'cover is already arranged; ask whoever arranged it'
        using errcode = 'check_violation', hint = 'absence_has_cover';
    end if;
  elsif not v_arranges then
    raise exception 'you do not arrange this teacher''s cover'
      using errcode = 'insufficient_privilege', hint = 'absence_not_yours';
  end if;

  update public.substitutions s
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'absence_withdrawn'
    from public.lessons l
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where l.id = s.lesson_id and l.school_id = s.school_id
     and s.absence_id = v_a.id and s.cancelled_at is null
     and s.on_date + tp.starts_at > v_now;

  update public.staff_absences
     set withdrawn_at = now(), withdrawn_by = v_me
   where id = v_a.id;
end;
$$;
revoke execute on function public.withdraw_absence(uuid) from public, anon;
grant execute on function public.withdraw_absence(uuid) to authenticated;
comment on function public.withdraw_absence(uuid) is
  'She is back from now: by herself while no cover of a later period is arranged, or by whoever arranges her cover at any time, cancelling the covers still to come. Covers already taught stay and count.';

-- Confirms a day's covers in one call, all or nothing (decision 3a): each
-- item is a lesson, a date, a kind and who covers it. The caller arranges the
-- lesson's Section; the lesson's teacher is away then; whoever covers is on
-- the staff, has not left, is not away then and is free: no lesson of their
-- own and no other cover in that period. A lesson's cover already confirmed
-- for the same person and kind is kept; another is replaced. Rahat's
-- suggestions (decision 5a) are the app's; nothing here limits covers a day.
create or replace function public.confirm_cover(p_school uuid, p_items jsonb)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_item record;
  v_l record;
  v_who record;
  v_absence uuid;
  v_old record;
  v_new uuid;
begin
  if v_me is null then
    raise exception 'only the school''s staff arrange cover'
      using errcode = 'insufficient_privilege', hint = 'cover_not_staff';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object')
     or (select count(*) from jsonb_array_elements(p_items) e)
        <> (select count(distinct (x.lesson, x.on_date))
              from jsonb_to_recordset(p_items) as x(lesson uuid, on_date date)) then
    raise exception 'between 1 and 200 covers, each lesson and date once'
      using errcode = 'check_violation', hint = 'cover_items';
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(lesson uuid, on_date date, kind text, staff uuid)
  loop
    select l.id, l.staff_id, l.period_id, l.weekday, l.valid_from, l.valid_to, l.teaching_group_id,
           tp.starts_at, tp.ends_at, g.closed_on
      into v_l
      from public.lessons l
      join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
      join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
     where l.id = v_item.lesson and l.school_id = p_school
     -- The admin changing this lesson's teacher or closing its group at this
     -- moment is waited for (and then refused, or calls this cover off), so
     -- the cover is checked against the lesson as it stands.
     for share of l, g;
    if not found then
      raise exception 'no such lesson'
        using errcode = 'check_violation', hint = 'cover_lesson_unknown';
    end if;
    if not public.arranges_for_lesson(v_l.id) then
      raise exception 'you do not arrange cover for this lesson''s Section'
        using errcode = 'insufficient_privilege', hint = 'cover_not_yours';
    end if;
    if v_item.on_date is null or v_item.on_date < v_today or v_item.on_date > v_today + 14 then
      raise exception 'cover is arranged for today up to 14 days ahead'
        using errcode = 'check_violation', hint = 'cover_when';
    end if;
    if extract(isodow from v_item.on_date) <> v_l.weekday
       or v_item.on_date < v_l.valid_from
       or (v_l.valid_to is not null and v_item.on_date > v_l.valid_to)
       or (v_l.closed_on is not null and v_item.on_date >= v_l.closed_on) then
      raise exception 'the lesson is not taught that day'
        using errcode = 'check_violation', hint = 'cover_lesson_not_that_day';
    end if;
    if v_item.on_date + v_l.ends_at <= v_now then
      raise exception 'that period is over'
        using errcode = 'check_violation', hint = 'cover_past';
    end if;

    select a.id into v_absence
      from public.staff_absences a
     where a.school_id = p_school and a.staff_id = v_l.staff_id
       and v_item.on_date between a.starts_on and a.ends_on
       and (a.period_ids is null or v_l.period_id = any (a.period_ids))
       and (a.withdrawn_at is null
            or (a.withdrawn_at at time zone 'Asia/Kolkata') > v_item.on_date + v_l.starts_at)
     order by a.created_at
     limit 1
     -- "I'm back" pressed at this moment is waited for, and the absence read
     -- again after it, so no cover is saved for a teacher who is in school.
     for share;
    if v_absence is null then
      raise exception 'the lesson''s teacher is not away then'
        using errcode = 'check_violation', hint = 'cover_teacher_present';
    end if;

    if v_item.kind is null or v_item.kind not in ('substitute', 'supervision') then
      raise exception 'a cover is a substitute or supervision'
        using errcode = 'check_violation', hint = 'cover_kind';
    end if;

    select st.id, st.role, st.left_on into v_who
      from public.staff st where st.id = v_item.staff and st.school_id = p_school;
    if not found or v_who.role = 'admin' then
      raise exception 'not a member of this school''s staff'
        using errcode = 'check_violation', hint = 'cover_staff_unknown';
    end if;
    if v_who.left_on is not null and v_who.left_on < v_item.on_date then
      raise exception 'they have left the school by then'
        using errcode = 'check_violation', hint = 'cover_staff_left';
    end if;
    -- Two confirmations at once for one person wait for each other.
    perform 1 from public.staff st where st.id = v_who.id for no key update;
    if v_who.id = v_l.staff_id or exists (
      select 1 from public.staff_absences a
      where a.school_id = p_school and a.staff_id = v_who.id
        and v_item.on_date between a.starts_on and a.ends_on
        and (a.period_ids is null or v_l.period_id = any (a.period_ids))
        and (a.withdrawn_at is null
             or (a.withdrawn_at at time zone 'Asia/Kolkata') > v_item.on_date + v_l.starts_at)
    ) then
      raise exception 'they are away then'
        using errcode = 'check_violation', hint = 'cover_staff_away';
    end if;
    if exists (
      select 1 from public.lessons l2
      join public.teaching_groups g2 on g2.id = l2.teaching_group_id and g2.school_id = l2.school_id
      where l2.school_id = p_school and l2.staff_id = v_who.id
        and l2.weekday = v_l.weekday and l2.period_id = v_l.period_id
        and v_item.on_date >= l2.valid_from and (l2.valid_to is null or v_item.on_date <= l2.valid_to)
        and (g2.closed_on is null or v_item.on_date < g2.closed_on)
    ) or exists (
      select 1 from public.substitutions s2
      join public.lessons l3 on l3.id = s2.lesson_id and l3.school_id = s2.school_id
      where s2.school_id = p_school and s2.staff_id = v_who.id and s2.on_date = v_item.on_date
        and s2.cancelled_at is null and l3.period_id = v_l.period_id and s2.lesson_id <> v_l.id
    ) then
      raise exception 'they teach or cover another class then'
        using errcode = 'check_violation', hint = 'cover_staff_busy';
    end if;

    select s.id, s.staff_id, s.kind into v_old
      from public.substitutions s
     where s.lesson_id = v_l.id and s.on_date = v_item.on_date and s.cancelled_at is null
     for update;
    if found and v_old.staff_id = v_who.id and v_old.kind = v_item.kind then
      return next v_old.id;
      continue;
    end if;
    if found then
      update public.substitutions
         set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'changed'
       where id = v_old.id;
    end if;
    insert into public.substitutions
      (school_id, lesson_id, on_date, absence_id, kind, staff_id, confirmed_by)
    values
      (p_school, v_l.id, v_item.on_date, v_absence, v_item.kind, v_who.id, v_me)
    returning id into v_new;
    return next v_new;
  end loop;
  return;
end;
$$;
revoke execute on function public.confirm_cover(uuid, jsonb) from public, anon;
grant execute on function public.confirm_cover(uuid, jsonb) to authenticated;
comment on function public.confirm_cover(uuid, jsonb) is
  'Confirms covers in one call, all or nothing (decision 3a): [{lesson, on_date, kind, staff}]. The caller arranges each lesson''s Section; its teacher is away then; whoever covers is on the staff, present and free in that period. Returns each cover''s id, keeping one already confirmed for the same person and kind.';

-- Calls off one cover still to come; the class is then not covered.
create or replace function public.cancel_cover(p_substitution uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_me uuid;
begin
  select s.id, s.school_id, s.lesson_id, s.on_date, s.cancelled_at, tp.ends_at
    into v_s
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
   where s.id = p_substitution
   for update of s;
  if not found then
    raise exception 'no such cover'
      using errcode = 'check_violation', hint = 'cover_unknown';
  end if;
  v_me := public.my_staff_id(v_s.school_id);
  if v_me is null then
    raise exception 'no such cover'
      using errcode = 'check_violation', hint = 'cover_unknown';
  end if;
  if v_s.cancelled_at is not null then
    return;
  end if;
  if not public.arranges_for_lesson(v_s.lesson_id) then
    raise exception 'you do not arrange cover for this lesson''s Section'
      using errcode = 'insufficient_privilege', hint = 'cover_not_yours';
  end if;
  if v_s.on_date + v_s.ends_at <= (now() at time zone 'Asia/Kolkata') then
    raise exception 'that period is over'
      using errcode = 'check_violation', hint = 'cover_past';
  end if;
  update public.substitutions
     set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'cancelled'
   where id = v_s.id;
end;
$$;
revoke execute on function public.cancel_cover(uuid) from public, anon;
grant execute on function public.cancel_cover(uuid) to authenticated;
comment on function public.cancel_cover(uuid) is
  'Calls off one cover whose period has not ended, by whoever arranges cover for its lesson''s Section. The row stays, marked cancelled.';

-- A group that closes is taught no more, so its covers still to come from
-- its closing day are called off (lesson_ended); covers already taught stay.
-- Fires however the group is closed: School set-up's Close group, the Rahat
-- bar, or a subject no longer taught to the whole Section.
create or replace function public.teaching_groups_close_covers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.closed_on is not null and (old.closed_on is null or new.closed_on < old.closed_on) then
    update public.substitutions s
       set cancelled_at = now(), cancelled_by = public.my_staff_id(new.school_id), cancelled_why = 'lesson_ended'
      from public.lessons l
      join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
     where l.id = s.lesson_id and l.school_id = s.school_id
       and l.teaching_group_id = new.id and s.cancelled_at is null
       and s.on_date >= new.closed_on
       and s.on_date + tp.starts_at > (now() at time zone 'Asia/Kolkata');
  end if;
  return new;
end;
$$;
comment on function public.teaching_groups_close_covers() is
  'When a teaching group closes, calls off its lessons'' covers still to come from that day (lesson_ended); covers already taught stay on record.';
revoke execute on function public.teaching_groups_close_covers() from public, anon, authenticated, service_role;
create trigger teaching_groups_close_covers
  after update of closed_on on public.teaching_groups
  for each row execute function public.teaching_groups_close_covers();

-- ─── §5 the school's settings for Rahat's suggestions ───────────────────────
-- As 20261110150000 left it, with three more (decision 5a, "the school can
-- change these"): at most how many covers Rahat suggests for one person in a
-- day (2 by default), whether it suggests the principal never or only when
-- nobody else is free ("never" by default), and whether it puts first those
-- who already teach the class or those who covered least this month
-- ("knows_the_class" by default).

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
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, and by 20261115060000 with cover_max_a_day, cover_principal and cover_order.';

-- ─── §6 the first period's substitute takes the register ────────────────────
-- As 20261111020000 made it, with one more way in: whoever covers a
-- Section's first lesson of the day, taught by its Class teacher who is away,
-- takes that Section's register that day, unless a cover request for that
-- register was already sent (she named someone herself; requests' R8).

create or replace function public.registers_i_cover()
returns table (section_id uuid, day date)
language sql stable security definer set search_path = '' as $$
  select distinct r.about_section_id, r.about_on
  from public.requests r
  join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
  where r.closes_by = 'register'
    and r.kind = 'task'
    and r.state in ('open', 'done')
    and r.about_section_id is not null
    and r.about_on = (now() at time zone 'Asia/Kolkata')::date
    and rr.kind = 'staff'
    and rr.accepted_at is not null
    and rr.accepted_by = (select auth.uid())
    and rr.staff_id = public.my_staff_id(r.school_id)
  union
  select gs.section_id, s.on_date
  from public.substitutions s
  join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
  join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
  join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
  where s.cancelled_at is null
    and s.on_date = (now() at time zone 'Asia/Kolkata')::date
    and s.staff_id = public.my_staff_id(s.school_id)
    -- While she is still away: once back, she takes it herself.
    and exists (
      select 1 from public.staff_absences a
      where a.id = s.absence_id and a.school_id = s.school_id and a.withdrawn_at is null
    )
    and exists (
      select 1 from public.responsibility_assignments ra
      where ra.school_id = s.school_id and ra.section_id = gs.section_id
        and ra.code = 'class_teacher' and ra.staff_id = l.staff_id
        and ra.valid_from <= s.on_date and (ra.valid_to is null or ra.valid_to >= s.on_date)
    )
    and not exists (
      select 1 from public.lessons l2
      join public.teaching_group_sections gs2 on gs2.teaching_group_id = l2.teaching_group_id and gs2.school_id = l2.school_id
      join public.timetable_periods tp2 on tp2.id = l2.period_id and tp2.school_id = l2.school_id
      where gs2.section_id = gs.section_id and l2.weekday = l.weekday
        and s.on_date >= l2.valid_from and (l2.valid_to is null or s.on_date <= l2.valid_to)
        and tp2.starts_at < tp.starts_at
    )
    and not exists (
      select 1 from public.requests r
      where r.school_id = s.school_id and r.closes_by = 'register' and r.kind = 'task'
        and r.state in ('open', 'done')
        and r.about_section_id = gs.section_id and r.about_on = s.on_date
    );
$$;
comment on function public.registers_i_cover() is
  'The Sections whose register the signed-in person covers today, and the day: a cover request (closes_by = register) about today, still open or done, that reached them and that they took on ("I''ll do it") (#718); or a confirmed cover of the Section''s first lesson today, taught by its Class teacher who is away, unless a cover request for that register was already sent (docs/timetable.md). Whoever covers a register reads, records and changes its marks for that day only.';
revoke execute on function public.registers_i_cover() from public, anon;
grant execute on function public.registers_i_cover() to authenticated;

reset lock_timeout;
