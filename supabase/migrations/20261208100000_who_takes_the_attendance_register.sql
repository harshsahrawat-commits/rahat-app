-- Who takes a Section's attendance register (audit phase 4, B1; decisions
-- F-046, F-261 and F-266; docs/school-architecture.md, part 9).
--
-- WHY THIS EXISTS. Until now any teacher took any Section's attendance
-- register (the owner, 1 October 2026), and so did the admin (#1051) and the
-- principal (20261128000000), an in-charge in her own Classes. Harsh decided
-- in the audit (5 December 2026, with the admin's part on 8 December 2026)
-- that a Section's register is opened by its Class teacher; when she is out,
-- by a teacher she names for the day; and by the admin, who may also mark it
-- or name a teacher when nobody was named. If it is still not taken, the
-- first teacher to teach that Section that day, even in Period 2, takes it,
-- by Rahat's clock (F-266). Nobody else opens it, and a principal only as one
-- of these (F-261: she marks 9-C's where she teaches maths, on the same terms
-- as any teacher of 9-C).
--
-- WHAT IT DOES.
--   §1 register_named_teachers: the teacher a Class teacher (or, when she
--      named nobody, the admin) names to take her Section's register on one
--      day, today or in the next fourteen. Written only by
--      name_register_teacher(); read by the school's staff. The screen to
--      name one comes next (B2).
--   §2 registers_i_keep(): the Sections whose register the signed-in person
--      takes on any day the register can still change: every Section of the
--      school for the admin, and her own Section for a Class teacher today.
--   §3 registers_i_cover(), re-made with a third column, why, from
--      registers_open_on(day, time), which the tests call for a chosen
--      school day and time: the Sections
--      whose register is open to the person today only, and how:
--        named         a Class teacher or the admin named them for today (§1);
--        asked         they said "I'll do it" on a cover request about it
--                      that the Section's Class teacher or the admin sent
--                      (#718; a request from anyone else opens nothing now);
--        first_lesson  they teach the Section's first lesson today, or are
--                      the substitute in it, a teacher away without a
--                      substitute not counting; from the start of that
--                      lesson by Rahat's clock, and only while nobody else
--                      has marked a child there today and nobody else is
--                      named for it or took it on (F-266). This takes
--                      the place of 20261115060000's first-period branch,
--                      which opened it only to a substitute of an absent
--                      Class teacher's lesson.
--   §4 may_take_register(section, day): §2, or §3 on that day.
--   §5 The attendance policies: recording and changing a mark ask §4.
--      Reading adds §2 to the ways in, so a Class teacher whose kind of
--      account holds neither attendance tick still sees the marks she
--      records; everyone who read a register before still does.
--   §6 attendance_guard and take_back_attendance_mark, re-poured from
--      20261111020000 with §4 in place of the old ways in.
--   §7 name_register_teacher(): the one way to write §1, with the ledger.
--   §8 section_children_on_leave(), re-poured from 20261122060000 with §2
--      among its readers, as attendance_read now has it, so a Class teacher
--      whose kind holds neither attendance tick still sees who is on leave.
--
-- The tick "Take attendance" (attendance.mark) no longer opens any register
-- by itself; staff kinds keep it, and the screens read §2 and §3.
--
-- SAFE FOR THE DEPLOYED APP. The deployed register page still offers any
-- teacher every Section, and the database now refuses a mark from someone
-- this rule leaves out (42501, "row-level security"), which the page shows
-- as "couldn't save". The code that reads §2 and §3 is merged right after
-- this migration is applied, so the gap lasts minutes, and production holds
-- no school yet. The deployed code reads registers_i_cover()'s section_id and
-- day, which stay. Its reverse is
-- supabase/reverse/20261208100000_who_takes_the_attendance_register.sql.

set lock_timeout = '5s';

-- ─── §1 the teacher named for the day ──────────────────────────────────────

create table public.register_named_teachers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  section_id uuid not null,
  day date not null,
  staff_id uuid not null,
  named_by uuid not null,
  named_at timestamptz not null default now(),
  -- One named teacher per Section per day; naming another replaces her.
  unique (section_id, day),
  unique (id, school_id),
  foreign key (section_id, school_id) references public.sections (id, school_id) on delete cascade,
  foreign key (staff_id, school_id) references public.staff (id, school_id),
  foreign key (named_by, school_id) references public.staff (id, school_id)
);
comment on table public.register_named_teachers is
  'The teacher named to take a Section''s attendance register on one day: by its Class teacher, or by the admin when the Class teacher named nobody (audit F-046). Read by the school''s staff; written only by name_register_teacher().';
create index register_named_teachers_staff_idx on public.register_named_teachers (staff_id, day);

alter table public.register_named_teachers enable row level security;
grant select on public.register_named_teachers to authenticated;
create policy register_named_teachers_staff_read on public.register_named_teachers
  for select to authenticated
  using (public.is_school_staff(school_id));

-- ─── §2 the registers the person takes on any day ──────────────────────────

create or replace function public.registers_i_keep()
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select sec.id
  from public.sections sec
  join public.my_staffing() me on me.school_id = sec.school_id
  where me.is_admin
  union
  select r.section_id
  from public.my_responsibilities() r
  where r.code = 'class_teacher' and r.section_id is not null;
$$;
comment on function public.registers_i_keep() is
  'The Sections whose attendance register the signed-in person takes on any day it can still change: every Section of the school for the admin, and the Section she is Class teacher of today (audit F-046).';
revoke execute on function public.registers_i_keep() from public, anon;
grant execute on function public.registers_i_keep() to authenticated;

-- ─── §3 the registers open to the person today only ────────────────────────
-- The policies of 20261111020000 depend on the function, so they go first;
-- §5 makes them again.

drop policy if exists attendance_read on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
drop function if exists public.registers_i_cover();

-- The registers open to the person on a day at a time of that day, worked
-- out apart from the clock so the tenant-isolation suite can check each way
-- in on a school day of its choosing (a Sunday has no lessons). Called only
-- by registers_i_cover() below, with the date and time in India now.
create function public.registers_open_on(p_day date, p_clock time)
returns table (section_id uuid, day date, why text)
language sql stable security definer set search_path = '' as $$
  with now_in_india as (select p_day as today, p_clock as clock),
  me as (select m.staff_id, m.school_id from public.my_staffing() m),
  -- Each lesson a Section has today, with whoever is there to teach it: the
  -- substitute when one stands, else the lesson's teacher unless she is away.
  todays as (
    select gs.section_id, l.school_id, tp.starts_at,
           coalesce(sub.staff_id, l.staff_id) as teacher
    from public.lessons l
    cross join now_in_india n
    join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = l.teaching_group_id and gs.school_id = l.school_id
    join public.timetable_periods tp on tp.id = l.period_id and tp.school_id = l.school_id
    left join public.substitutions sub
      on sub.lesson_id = l.id and sub.school_id = l.school_id and sub.on_date = n.today and sub.cancelled_at is null
    where l.school_id in (select me.school_id from me)
      and l.weekday = extract(isodow from n.today)
      and n.today >= l.valid_from and (l.valid_to is null or n.today <= l.valid_to)
      and (g.closed_on is null or g.closed_on > n.today)
      and (
        sub.id is not null
        or not exists (
          select 1 from public.staff_absences a
          where a.school_id = l.school_id and a.staff_id = l.staff_id and a.withdrawn_at is null
            and n.today between a.starts_on and a.ends_on
            and (a.period_ids is null or l.period_id = any(a.period_ids))
        )
      )
  ),
  firsts as (
    select t.*, min(t.starts_at) over (partition by t.section_id) as first_at from todays t
  ),
  -- Whoever holds a Section's register today besides its keepers: a teacher
  -- named for the day (§1), and a colleague who took on ("I'll do it") a
  -- cover request about today's register that the Section's Class teacher or
  -- the school's admin sent (#718, F-046).
  held as (
    select n.section_id, n.school_id, n.staff_id, null::uuid as accepted_by, 'named'::text as why
    from public.register_named_teachers n
    cross join now_in_india t
    where n.day = t.today
    union all
    select r.about_section_id, r.school_id, rr.staff_id, rr.accepted_by, 'asked'::text
    from public.requests r
    join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
    cross join now_in_india t
    where r.closes_by = 'register'
      and r.kind = 'task'
      and r.state in ('open', 'done')
      and r.about_section_id is not null
      and r.about_on = t.today
      and rr.kind = 'staff'
      and rr.accepted_at is not null
      and r.asker_kind = 'staff'
      and (
        exists (
          select 1 from public.staff st
          where st.id = r.asker_staff_id and st.school_id = r.school_id and st.role = 'admin'
        )
        or exists (
          select 1 from public.responsibility_assignments ra
          where ra.school_id = r.school_id and ra.section_id = r.about_section_id
            and ra.code = 'class_teacher' and ra.staff_id = r.asker_staff_id
            and ra.valid_from <= r.about_on and (ra.valid_to is null or ra.valid_to >= r.about_on)
        )
      )
  )
  -- Named for today, or a cover request taken on, by the person.
  select h.section_id, t.today, h.why
  from held h
  join me on me.staff_id = h.staff_id and me.school_id = h.school_id
  cross join now_in_india t
  where h.why = 'named' or h.accepted_by = (select auth.uid())
  union
  -- The first teacher to teach the Section today, once her lesson has begun,
  -- while nobody else has marked a child there today and nobody else holds
  -- the register today: once someone is named or took it on, it is theirs
  -- (F-266: "once nobody was named and it is still not taken").
  select f.section_id, t.today, 'first_lesson'::text
  from firsts f
  join me on me.staff_id = f.teacher and me.school_id = f.school_id
  cross join now_in_india t
  where f.starts_at = f.first_at
    and t.clock >= f.starts_at
    and not exists (
      select 1 from public.attendance a
      where a.section_id = f.section_id and a.school_id = f.school_id and a.day = t.today
        and a.marked_by is distinct from me.staff_id
    )
    and not exists (
      select 1 from held h
      where h.section_id = f.section_id and h.school_id = f.school_id and h.staff_id is distinct from me.staff_id
    );
$$;
comment on function public.registers_open_on(date, time) is
  'For registers_i_cover() only: the Sections whose attendance register is open to the signed-in person on a day only, at a time of that day, and why (named, asked or first_lesson).';
revoke execute on function public.registers_open_on(date, time) from public, anon, authenticated;

create function public.registers_i_cover()
returns table (section_id uuid, day date, why text)
language sql stable security definer set search_path = '' as $$
  select o.section_id, o.day, o.why
  from public.registers_open_on(
    (now() at time zone 'Asia/Kolkata')::date,
    (now() at time zone 'Asia/Kolkata')::time
  ) o;
$$;
comment on function public.registers_i_cover() is
  'The Sections whose attendance register is open to the signed-in person today only, the day, and why: named (the Class teacher or the admin named them for today), asked (they took on a cover request about it sent by its Class teacher or the admin, #718), or first_lesson (they teach, or substitute in, the Section''s first lesson today, from its start by Rahat''s clock, while nobody else has marked a child there today and nobody else is named for it or took it on). Audit F-046, F-266.';
revoke execute on function public.registers_i_cover() from public, anon;
grant execute on function public.registers_i_cover() to authenticated;

-- ─── §4 whether the person may take a register on a day ────────────────────

create or replace function public.may_take_register(p_section uuid, p_day date)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registers_i_keep() k where k = p_section)
      or exists (select 1 from public.registers_i_cover() c where c.section_id = p_section and c.day = p_day);
$$;
comment on function public.may_take_register(uuid, date) is
  'Whether the signed-in person may record or change marks in a Section''s attendance register on a day: the admin and its Class teacher (registers_i_keep()), or on that day only whoever registers_i_cover() names. The guard still holds the day to the last seven.';
revoke execute on function public.may_take_register(uuid, date) from public, anon;
grant execute on function public.may_take_register(uuid, date) to authenticated;

-- ─── §5 the attendance policies ────────────────────────────────────────────

create policy attendance_read on public.attendance
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or section_id in (select public.sections_in_scope('attendance.see'))
    or section_id in (select public.sections_in_scope('attendance.mark'))
    or section_id in (select public.registers_i_keep())
    or (section_id, day) in (select c.section_id, c.day from public.registers_i_cover() c)
  );
create policy attendance_insert on public.attendance
  for insert to authenticated
  with check (public.may_take_register(section_id, day));
create policy attendance_update on public.attendance
  for update to authenticated
  using (public.may_take_register(section_id, day))
  with check (public.may_take_register(section_id, day));

-- ─── §6 the guard and Rahat's Undo ask §4 ───────────────────────────────────

create or replace function public.attendance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sec record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  -- Whether a person is recording a mark, or changing one or its note.
  v_marks boolean;
begin
  -- Someone who may not take this register on this day is refused by the
  -- table's policy; say nothing here first.
  if (select auth.uid()) is not null
     and not public.may_take_register(new.section_id, new.day) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.section_id is distinct from old.section_id
       or new.session_id is distinct from old.session_id
       or new.day is distinct from old.day
       or new.slot is distinct from old.slot
       or new.school_id is distinct from old.school_id then
      raise exception 'an attendance mark keeps its child, Section and day (mark %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
  end if;

  if tg_op = 'INSERT' then
    v_marks := (select auth.uid()) is not null;
  else
    v_marks := (select auth.uid()) is not null
      and (new.status is distinct from old.status or new.notes is distinct from old.notes);
  end if;
  if v_marks then
    if new.day > v_today then
      raise exception 'attendance is taken on the day, not before it'
        using errcode = 'check_violation', hint = 'attendance_future';
    end if;
    if new.day < v_today - 6 then
      raise exception 'attendance older than seven days is not changed'
        using errcode = 'check_violation', hint = 'attendance_locked';
    end if;
  end if;

  -- The marker is whoever set the status; a note alone leaves it, and so does
  -- Rahat's housekeeping. Never taken from the request.
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if (select auth.uid()) is not null then
      new.marked_by := public.my_staff_id(new.school_id);
      new.marked_at := now();
    elsif tg_op = 'UPDATE' then
      new.marked_by := null;
      new.marked_at := null;
    end if;
  else
    new.marked_by := old.marked_by;
    new.marked_at := old.marked_at;
  end if;

  if tg_op = 'UPDATE' then
    return new;
  end if;

  select sec.session_id into v_sec
  from public.sections sec where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    return new;
  end if;
  new.session_id := v_sec.session_id;
  -- The child held a place in this Section that day (#87).
  if not exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.section_id = new.section_id
      and new.day between e.valid_from and coalesce(e.valid_to, new.day)
  ) then
    raise exception 'the child was not in that Section on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'attendance_needs_place';
  end if;
  return new;
end;
$$;
revoke execute on function public.attendance_guard() from public, anon, authenticated;

create or replace function public.take_back_attendance_mark(p_mark uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mark public.attendance%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if (select auth.uid()) is null then
    raise exception 'sign in to take back a mark'
      using errcode = 'insufficient_privilege', hint = 'attendance_sign_in';
  end if;

  select a.* into v_mark from public.attendance a where a.id = p_mark for update;
  if not found then
    return jsonb_build_object('outcome', 'gone');
  end if;

  -- Whoever may take this Section's register on the mark's day, as the
  -- register's own writes.
  if not public.may_take_register(v_mark.section_id, v_mark.day) then
    raise exception 'only someone who takes this register takes back its marks (mark %)', p_mark
      using errcode = 'insufficient_privilege', hint = 'attendance_not_yours';
  end if;

  -- Not as the person made it: made by someone else, given a note, or ever
  -- changed at all (set again, by anyone, or a mark that replaced an earlier
  -- one). Left as it is.
  if v_mark.marked_by is distinct from public.my_staff_id(v_mark.school_id)
     or v_mark.marked_at is null
     or v_mark.notes is not null
     or exists (
       select 1 from public.events e
        where e.school_id = v_mark.school_id and e.entity_type = 'attendance'
          and e.entity_id = v_mark.id and e.action = 'attendance.superseded'
     ) then
    return jsonb_build_object('outcome', 'changed_since');
  end if;

  if v_mark.marked_at < now() - interval '31 minutes' then
    raise exception 'a mark is taken back only in the half hour after it was made (mark %)', p_mark
      using errcode = 'check_violation', hint = 'attendance_take_back_closed';
  end if;
  if v_mark.day < v_today - 6 or v_mark.day > v_today then
    raise exception 'attendance older than seven days is not changed'
      using errcode = 'check_violation', hint = 'attendance_locked';
  end if;

  delete from public.attendance a where a.id = v_mark.id;
  return jsonb_build_object(
    'outcome', 'taken_back',
    'section_id', v_mark.section_id,
    'student_id', v_mark.student_id,
    'day', v_mark.day
  );
end;
$$;
comment on function public.take_back_attendance_mark(uuid) is
  'Removes a mark the signed-in person made where none existed, unchanged since, in the last 31 minutes, on a day the register can still change, for someone who may take that register on the mark''s day (may_take_register()); otherwise answers changed_since or gone. Rahat''s Undo of a register card (the Rahat bar, pull request 9).';
revoke execute on function public.take_back_attendance_mark(uuid) from public, anon;
grant execute on function public.take_back_attendance_mark(uuid) to authenticated;

-- ─── §7 naming a teacher for the day ────────────────────────────────────────

create or replace function public.name_register_teacher(p_section uuid, p_day date, p_staff uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_sec record;
  v_me uuid;
  v_admin boolean;
  v_class_teacher boolean;
  v_named public.register_named_teachers%rowtype;
  v_by_admin boolean;
  v_had boolean;
  v_staff record;
begin
  if (select auth.uid()) is null then
    raise exception 'sign in to name a teacher' using errcode = 'insufficient_privilege', hint = 'register_name_sign_in';
  end if;
  select sec.id, sec.school_id, s.starts_on, s.ends_on into v_sec
  from public.sections sec
  join public.academic_sessions s on s.id = sec.session_id and s.school_id = sec.school_id
  where sec.id = p_section;
  v_me := case when found then public.my_staff_id(v_sec.school_id) end;
  if v_me is null then
    raise exception 'that Section is not within your reach' using errcode = 'insufficient_privilege', hint = 'register_name_not_yours';
  end if;
  v_admin := public.is_admin(v_sec.school_id);
  v_class_teacher := exists (
    select 1 from public.responsibility_assignments ra
    where ra.school_id = v_sec.school_id and ra.section_id = p_section and ra.code = 'class_teacher'
      and ra.staff_id = v_me
      and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
  );
  if not v_admin and not v_class_teacher then
    raise exception 'only the Class teacher or the admin names a teacher for the register'
      using errcode = 'insufficient_privilege', hint = 'register_name_not_yours';
  end if;
  if p_day is null or p_day < v_today or p_day > v_today + 14 or p_day < v_sec.starts_on or p_day > v_sec.ends_on then
    raise exception 'a teacher is named for today or one of the next fourteen days of the session'
      using errcode = 'check_violation', hint = 'register_name_day';
  end if;

  select n.* into v_named from public.register_named_teachers n
  where n.section_id = p_section and n.day = p_day for update;
  v_had := found;
  if v_had then
    v_by_admin := exists (
      select 1 from public.staff st where st.id = v_named.named_by and st.school_id = v_named.school_id and st.role = 'admin'
    );
    -- The admin names a teacher only when the Class teacher named nobody.
    if not v_class_teacher and not v_by_admin then
      raise exception 'the Class teacher already named a teacher for that day'
        using errcode = 'check_violation', hint = 'register_name_taken';
    end if;
  end if;

  if p_staff is null then
    if v_had then
      delete from public.register_named_teachers n where n.id = v_named.id;
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_sec.school_id, v_me, 'section', p_section, 'register.unnamed',
              jsonb_build_object('day', p_day, 'staff_id', v_named.staff_id));
    end if;
    return;
  end if;

  -- Someone who can sign in and open it: a member of staff with no sign-in never could.
  select st.id, st.role, st.left_on, st.user_id into v_staff
  from public.staff st where st.id = p_staff and st.school_id = v_sec.school_id;
  if not found or v_staff.role = 'admin' or v_staff.user_id is null
     or (v_staff.left_on is not null and v_staff.left_on < p_day) then
    raise exception 'name a teacher of the school who is still here that day'
      using errcode = 'check_violation', hint = 'register_name_staff';
  end if;
  if p_staff = v_me then
    raise exception 'name someone else' using errcode = 'check_violation', hint = 'register_name_self';
  end if;

  insert into public.register_named_teachers (school_id, section_id, day, staff_id, named_by)
  values (v_sec.school_id, p_section, p_day, p_staff, v_me)
  on conflict (section_id, day) do update
    set staff_id = excluded.staff_id, named_by = excluded.named_by, named_at = now();
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_sec.school_id, v_me, 'section', p_section, 'register.named',
          jsonb_build_object('day', p_day, 'staff_id', p_staff));
end;
$$;
comment on function public.name_register_teacher(uuid, date, uuid) is
  'Names a teacher to take a Section''s attendance register on one day (today or the next fourteen, inside its session), or with p_staff null takes the name away: its Class teacher that day, or the admin when the Class teacher named nobody that day (audit F-046). Recorded in the ledger.';
revoke execute on function public.name_register_teacher(uuid, date, uuid) from public, anon;
grant execute on function public.name_register_teacher(uuid, date, uuid) to authenticated;

-- ─── §8 who is on leave, for whoever reads the register ─────────────────────

create or replace function public.section_children_on_leave(p_section uuid, p_day date)
returns table (student_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct l.student_id
  from public.sections sec
  join public.enrollments e
    on e.section_id = sec.id and e.school_id = sec.school_id
   and e.valid_from <= p_day and (e.valid_to is null or e.valid_to >= p_day)
  join public.student_leaves l
    on l.student_id = e.student_id and l.school_id = e.school_id
   and l.withdrawn_at is null and l.starts_on <= p_day and l.ends_on >= p_day
  where sec.id = p_section
    and p_day <= (now() at time zone 'Asia/Kolkata')::date
    and (
      sec.school_id in (select public.schools_i_admin())
      or sec.id in (select public.sections_in_scope('attendance.see'))
      or sec.id in (select public.sections_in_scope('attendance.mark'))
      or sec.id in (select public.registers_i_keep())
      or (sec.id, p_day) in (select c.section_id, c.day from public.registers_i_cover() c)
    );
$$;
revoke execute on function public.section_children_on_leave(uuid, date) from public, anon;
grant execute on function public.section_children_on_leave(uuid, date) to authenticated;
comment on function public.section_children_on_leave(uuid, date) is
  'The children placed in a Section on a day whose family told the school they are away that day, for whoever may open that day''s register there (the rule of attendance_read), up to today. Only who, never why: the register offers "Approved leave" for them, for the teacher to save.';

reset lock_timeout;
