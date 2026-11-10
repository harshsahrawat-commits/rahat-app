-- Reverse of migration 20261111020000_cover_takes_the_register.sql: puts back
-- attendance_guard() as 20261004120000 made it, take_back_attendance_mark()
-- as 20261104210000 made it and the attendance policies as 20261003180000
-- made them, and drops registers_i_cover().
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing that is kept: a mark a covering colleague made stays
-- with them as its marker, and the cover requests stay as they are. Only the
-- covering colleague's way into that day's register goes.

set lock_timeout = '10s';

-- As 20261004120000 made it.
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
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'attendance.mark') then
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

-- As 20261104210000 made it.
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

  -- Whoever may take this Section's register, as the register's own writes.
  if not exists (
    select 1 from public.sections_in_scope('attendance.mark') s(section_id) where s.section_id = v_mark.section_id
  ) then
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
  'Removes a mark the signed-in person made where none existed, unchanged since, in the last 31 minutes, on a day the register can still change; otherwise answers changed_since or gone. Rahat''s Undo of a register card (the Rahat bar, pull request 9).';
revoke execute on function public.take_back_attendance_mark(uuid) from public, anon;
grant execute on function public.take_back_attendance_mark(uuid) to authenticated;

-- As 20261003180000 made them.
drop policy if exists attendance_read on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
create policy attendance_read on public.attendance
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or section_id in (select public.sections_in_scope('attendance.see'))
    or section_id in (select public.sections_in_scope('attendance.mark'))
  );
create policy attendance_insert on public.attendance
  for insert to authenticated
  with check (section_id in (select public.sections_in_scope('attendance.mark')));
create policy attendance_update on public.attendance
  for update to authenticated
  using (section_id in (select public.sections_in_scope('attendance.mark')))
  with check (section_id in (select public.sections_in_scope('attendance.mark')));

drop function public.registers_i_cover();

reset lock_timeout;
