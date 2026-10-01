-- Any teacher takes any Section's attendance, Rahat records who marked each
-- one, and only the last seven days can be changed.
--
-- WHY THIS EXISTS. The owner decided on 1 October 2026, for the first page of
-- step 5b (the attendance register):
--   - attendance is not private and needs no authority over it: any teacher
--     may mark any Section's attendance. When 8-B's Class teacher is away, the
--     teacher who has 8-B in the first period marks it. Rahat keeps who
--     marked each child, and when;
--   - the principal, the office, the counsellor and the admin do not mark or
--     change attendance;
--   - attendance can be changed for the last seven days only (today and the
--     six days before, by the date in India); any day before that is never
--     changed.
-- Until now (20261001120000, §18) staff who see every child, and every teacher
-- in the Section's half of the hidden split, could write any day's attendance,
-- and a teacher read only the attendance of their own half. The screens
-- follow the owner's rule; this makes the database hold it too, so a direct
-- request cannot get round it.
--
-- WHAT IT DOES.
--   §1 attendance.marked_by and marked_at: who last set each child's mark for
--      the day, and when. The ledger keeps every earlier mark with its own
--      marker (attendance_history).
--   §2 is_teacher_in(): the signed-in person is on the Teacher kind in a
--      school. Exactly that kind: has_role() would admit the admin too.
--   §3 attendance_guard, re-poured: a signed-in person changes only today and
--      the six days before it, never a day still to come, and is recorded as
--      the marker. Rahat's own housekeeping (a Section's hidden split
--      following its Class) still reaches every day and marks nobody.
--   §4 The attendance policies: every original kind reads attendance; only a
--      teacher records or changes it.
--
-- HINTS raised here (the attendance page puts them into words):
-- attendance_locked, attendance_future.
--
-- The Rahat team, working on the database with no sign-in, can still correct
-- any day: the window steps aside when nobody is signed in.

set lock_timeout = '5s';

-- ─── §1 who marked it ────────────────────────────────────────────────────────

alter table public.attendance
  add column marked_by uuid references public.staff(id) on delete set null,
  add column marked_at timestamptz;
comment on column public.attendance.marked_by is
  'The member of staff who last set this mark, filled by attendance_guard from the signed-in person; empty for a mark the Rahat team or the sample data wrote. Earlier marks and their markers are in the events ledger. Step 5b.';
comment on column public.attendance.marked_at is
  'When marked_by set this mark. Step 5b.';
create index attendance_marked_by_idx on public.attendance (marked_by);

-- ─── §2 the Teacher kind ─────────────────────────────────────────────────────

create or replace function public.is_teacher_in(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s and st.role = 'teacher'
  );
$$;
comment on function public.is_teacher_in(uuid) is
  'True when the signed-in person is on the Teacher kind at school s. Not has_role(), which admits the admin to every list. Step 5b.';
revoke execute on function public.is_teacher_in(uuid) from public, anon;
grant execute on function public.is_teacher_in(uuid) to authenticated;

-- ─── §3 the last seven days, and the marker ──────────────────────────────────
-- 20261001120000's guard, with the window and the marker added. Both bind a
-- signed-in person recording a mark or changing it or its note. A row Rahat
-- rewrites for its own housekeeping (sections_division_follows_records copies
-- a Section's new half onto every day) changes neither, and passes on any day.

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
  if (select auth.uid()) is not null and not public.has_original_kind(new.school_id) then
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
      select st.id into new.marked_by
      from public.staff st
      where st.user_id = (select auth.uid()) and st.school_id = new.school_id;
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
    select sec.division into new.division from public.sections sec where sec.id = new.section_id;
    return new;
  end if;

  select sec.session_id, sec.division into v_sec
  from public.sections sec where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    return new;
  end if;
  new.session_id := v_sec.session_id;
  new.division := v_sec.division;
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

-- ─── §4 access ───────────────────────────────────────────────────────────────

drop policy attendance_read on public.attendance;
drop policy attendance_insert on public.attendance;
drop policy attendance_update on public.attendance;

-- Attendance is not private (the owner, 1 October 2026): every original kind
-- reads it. The school's own kinds still reach no records (#187).
create policy attendance_read on public.attendance for select to authenticated
  using (public.has_original_kind(school_id));
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.is_teacher_in(school_id));
create policy attendance_update on public.attendance for update to authenticated
  using (public.is_teacher_in(school_id))
  with check (public.is_teacher_in(school_id));

reset lock_timeout;
