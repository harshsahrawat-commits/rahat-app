-- Reverse of 20261208100000_who_takes_the_attendance_register.sql: who
-- takes a Section's attendance register goes back to how it was. The
-- attendance policies, attendance_guard() and take_back_attendance_mark() are
-- put back as 20261111020000 made them, and registers_i_cover() as
-- 20261115060000 made it (two columns, the cover request from anyone and the
-- first period's substitute of an absent Class teacher), and
-- section_children_on_leave() as 20261122060000 made it; registers_i_keep(),
-- registers_open_on(), may_take_register(), name_register_teacher() and
-- register_named_teachers
-- are dropped. Any teacher then takes any Section's register again, with the
-- admin and the principal. The teachers named for a day are lost (the
-- ledger keeps each naming as register.named); nothing else is.

set lock_timeout = '10s';

drop policy if exists attendance_read on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
drop function public.name_register_teacher(uuid, date, uuid);
drop function public.may_take_register(uuid, date);
drop function public.registers_i_cover();
drop function public.registers_open_on(date, time);
drop function public.registers_i_keep();
drop table public.register_named_teachers;

create function public.registers_i_cover()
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

drop policy if exists attendance_read on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
create policy attendance_read on public.attendance
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or section_id in (select public.sections_in_scope('attendance.see'))
    or section_id in (select public.sections_in_scope('attendance.mark'))
    or (section_id, day) in (select c.section_id, c.day from public.registers_i_cover() c)
  );
create policy attendance_insert on public.attendance
  for insert to authenticated
  with check (
    section_id in (select public.sections_in_scope('attendance.mark'))
    or (section_id, day) in (select c.section_id, c.day from public.registers_i_cover() c)
  );
create policy attendance_update on public.attendance
  for update to authenticated
  using (
    section_id in (select public.sections_in_scope('attendance.mark'))
    or (section_id, day) in (select c.section_id, c.day from public.registers_i_cover() c)
  )
  with check (
    section_id in (select public.sections_in_scope('attendance.mark'))
    or (section_id, day) in (select c.section_id, c.day from public.registers_i_cover() c)
  );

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
  -- Someone who holds neither the ability nor a cover of this register on
  -- this day is refused by the table's policy; say nothing here first.
  if (select auth.uid()) is not null
     and not public.has_ability(new.school_id, 'attendance.mark')
     and not exists (
       select 1 from public.registers_i_cover() c where c.section_id = new.section_id and c.day = new.day
     ) then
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

  -- Whoever may take this Section's register, as the register's own writes:
  -- with the ability, or covering it on the mark's day.
  if not exists (
    select 1 from public.sections_in_scope('attendance.mark') s(section_id) where s.section_id = v_mark.section_id
  ) and not exists (
    select 1 from public.registers_i_cover() c where c.section_id = v_mark.section_id and c.day = v_mark.day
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
  'Removes a mark the signed-in person made where none existed, unchanged since, in the last 31 minutes, on a day the register can still change, for someone who takes that register or covers it that day; otherwise answers changed_since or gone. Rahat''s Undo of a register card (the Rahat bar, pull request 9).';
revoke execute on function public.take_back_attendance_mark(uuid) from public, anon;
grant execute on function public.take_back_attendance_mark(uuid) to authenticated;

-- section_children_on_leave() exactly as 20261122060000 made it.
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
      or (sec.id, p_day) in (select c.section_id, c.day from public.registers_i_cover() c)
    );
$$;
revoke execute on function public.section_children_on_leave(uuid, date) from public, anon;
grant execute on function public.section_children_on_leave(uuid, date) to authenticated;
comment on function public.section_children_on_leave(uuid, date) is
  'The children placed in a Section on a day whose family told the school they are away that day, for whoever may open that day''s register there (the rule of attendance_read), up to today. Only who, never why: the register offers "Approved leave" for them, for the teacher to save.';

reset lock_timeout;
