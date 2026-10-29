-- A parent's register read also says when each mark was made.
--
-- WHY THIS EXISTS. The parents' "Waiting for you", agreed with the owner on 29
-- October 2026, tells a parent on the day that their child was marked absent:
-- "Riya was marked absent today. Marked at 9:10 in 4-A's register." On a
-- present day the child's page says "Today: Present, marked at 9:10". The same
-- time tells a mark made since the parent's last visit, for the "New" tag. The
-- time is already kept: attendance.marked_at (20261001150000) is set by
-- attendance_guard when a signed-in teacher sets the status, kept when only the
-- note changes, and empty for a mark the Rahat team or the sample data wrote.
--
-- WHAT CHANGES. parent_child_attendance() returns one more column, marked_at,
-- after the others. Nothing else changes: the same gate (is_guardian_of(), with
-- its confirmation gate), the same rows and order, and still never
-- attendance.notes or who marked it.
--
-- WHY A DROP. A function's return columns cannot be changed by create or
-- replace. The drop and the new function are in this one file, which the
-- migration runner applies in one transaction, so the deployed app (which reads
-- day, status and academic_year by name) never finds the function missing, and
-- a column it does not ask for is ignored. Dropping it also drops its grants,
-- so they are given again below.

set lock_timeout = '5s';

drop function public.parent_child_attendance(uuid);

create function public.parent_child_attendance(stu uuid)
returns table (
  day date,
  status text,
  class_label text,
  section text,
  subject text,
  grade smallint,
  academic_year text,
  marked_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with child as (
    select s.id, s.school_id
    from public.students s
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  )
  select a.day, a.status, public.section_label(cl.name, cl.short_name, sec.name), sec.name,
         null::text, cl.standard_level, ses.name, a.marked_at
  from child
  join public.attendance a
    on a.student_id = child.id and a.school_id = child.school_id
  -- Every join carries school_id, so a row never borrows another school's names.
  join public.sections sec on sec.id = a.section_id and sec.school_id = a.school_id
  join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
  join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
  order by a.day desc;
$$;
comment on function public.parent_child_attendance(uuid) is
  'A parent''s read of ONE OF THEIR OWN children''s attendance: day, status, the Section it was marked in, and when it was marked (attendance.marked_at; empty when Rahat itself wrote the mark). Gated by is_guardian_of(), so it carries the confirmation gate. Never returns attendance.notes, which is the teacher''s internal note, or who marked it.';

revoke execute on function public.parent_child_attendance(uuid) from public, anon;
grant execute on function public.parent_child_attendance(uuid) to authenticated;
