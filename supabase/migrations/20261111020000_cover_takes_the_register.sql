-- Whoever takes on a cover request can take that register, on that day only
-- (#718; requests, R8; docs/communication-plan.md, "Cover, as built").
--
-- WHY THIS EXISTS. A teacher stuck in a meeting presses "Ask a colleague to
-- take it" on today's register and sends the request to any colleague. Until
-- now only the staff who already take that Section's register could open it
-- (attendance.mark, sections_in_scope). In the browser check of 10 November
-- 2026, 4-A's teacher asked the principal, the principal pressed "I'll do it",
-- and the register refused her. The request then sat accepted, the register
-- untaken, and both believed it was handled. The owner decided on 10 November
-- 2026: whoever accepts a cover request can open that attendance register for
-- that day only.
--
-- WHAT IT DOES.
--   §1 registers_i_cover(): the Sections and days the signed-in person covers
--      today. A cover request (closes_by = 'register') reaches them as its
--      current recipient, they pressed "I'll do it" on it, it is about today
--      in India, and it is still open or was done (so a mark can still be
--      put right that day once Rahat closed it). A request declined,
--      withdrawn or expired, one for another day, or one taken on by someone
--      else gives nothing. It needs no new table: the request is the
--      permission, and it ends with the day.
--   §2 The attendance policies, re-made: whoever covers a Section's register
--      today also reads, records and changes that Section's marks for today,
--      and only today's.
--   §3 attendance_guard, re-poured from 20261004120000 with one change: it
--      holds a person covering the register to the same checks as anyone who
--      takes it (the day, the child's place that day, the marker), where it
--      used to stand aside for anyone without the ability.
--   §4 take_back_attendance_mark, re-poured from 20261104210000 with one
--      change: someone covering the register may take back a mark they have
--      just made there that day, as anyone who takes it may.
--
-- SAFE FOR THE DEPLOYED APP. Nothing is taken away from anyone: the policies
-- and the two functions only let one more person in, for one register on one
-- day, and keep their names and signatures. The deployed register page still
-- refuses a covering colleague until the code that reads §1 is deployed, so
-- the page and the database agree from the moment both are live. Its
-- reverse, supabase/reverse/20261111020000_cover_takes_the_register.sql, puts
-- the policies and the two functions back as they were and drops §1.

set lock_timeout = '5s';

-- ─── §1 the registers the person covers today ────────────────────────────────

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
    and rr.staff_id = public.my_staff_id(r.school_id);
$$;
comment on function public.registers_i_cover() is
  'The Sections whose register the signed-in person covers today, and the day: a cover request (closes_by = register) about today, still open or done, that reached them and that they took on ("I''ll do it"). Whoever covers a register reads, records and changes its marks for that day only (#718).';
revoke execute on function public.registers_i_cover() from public, anon;
grant execute on function public.registers_i_cover() to authenticated;

-- ─── §2 the attendance policies ──────────────────────────────────────────────
-- 20261003180000's three policies, each with the cover added.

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

-- ─── §3 the guard holds a covering colleague to the same checks ─────────────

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

-- ─── §4 taking back a mark just made, while covering ────────────────────────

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

reset lock_timeout;
