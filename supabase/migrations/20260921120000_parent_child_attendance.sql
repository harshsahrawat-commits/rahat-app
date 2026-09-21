-- Parents' dashboard, step 1: a parent reads their own child's attendance.
--
-- WHY THIS EXISTS. Teachers mark attendance every day and a parent can see none
-- of it: `attendance_school_scope` gates on is_member(), which a parent fails by
-- construction (a parent is never staff). The parents' dashboard opens with
-- attendance because it needs nothing new from the school — it shows the moment
-- it is marked.
--
-- A SCOPED READ FUNCTION, NOT A POLICY. Same ruling as parent_children_display
-- (20260805130000), and here a policy would also be wrong on its own terms:
--   * a row policy exposes every column, and `attendance.notes` is the teacher's
--     own note about the child — written for staff, never for the family. This
--     function does not select it, so it cannot leak.
--   * the class name, subject and year live on `classes`, which also gates on
--     is_member(); a policy on attendance would still return none of them.
--   * the RLS suite asserts a parent reads ZERO rows from `attendance`. That
--     stays true: the table is as closed to a parent as it was.
--
-- Same shape as every parent function before it: SECURITY DEFINER with
-- set search_path = '', self-scoped to auth.uid() (the caller is never a
-- parameter — `stu` only narrows within the caller's own children), EXECUTE
-- revoked from public/anon and granted to authenticated only.
--
-- THE GATE IS is_guardian_of(), not a copy of it. That one definition carries
-- the confirmation gate (20260806120000): a parent who has not said yes, or who
-- said no afterwards, gets nothing here for the same reason they get nothing
-- from `students`. An archived child is filtered for the same reason the two
-- children endpoints filter it: every parent read must agree about who exists.
--
-- WHY SO MANY COLUMNS. A function's return columns cannot be changed by
-- `create or replace`; widening it later means a drop, which would break the
-- deployed app between the migration and the merge. So section, subject, grade
-- and year are returned now, while only day and status are used today.
--
-- ONE ROW PER CLASS PER DAY, deliberately. A class here is one subject's class
-- ("Class 4 A, Mathematics"), each with its own attendance sheet, so a child can
-- hold several rows for one day. Folding them into one answer per day is a
-- product rule, and it lives in the endpoint (lib/parent/attendance.ts) where it
-- is unit-tested, not buried in SQL.
--
-- Classes are NOT filtered on archived_at: last year's class is archived, and
-- last year's attendance is still the child's record.
create or replace function public.parent_child_attendance(stu uuid)
  returns table (
    day date,
    status text,
    class_label text,
    section text,
    subject text,
    grade smallint,
    academic_year text
  )
  language sql stable security definer set search_path = '' as $$
  with child as (
    select s.id, s.school_id
    from public.students s
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  )
  select a.day, a.status, c.name, c.section, c.subject, c.grade, c.academic_year
  from child
  join public.attendance a
    on a.student_id = child.id and a.school_id = child.school_id
  -- The class join carries school_id so a row can never borrow another
  -- school's class name.
  join public.classes c
    on c.id = a.class_id and c.school_id = a.school_id
  order by a.day desc, c.name, c.subject;
$$;

comment on function public.parent_child_attendance(uuid) is
  'A parent''s read of ONE OF THEIR OWN children''s attendance: day, status and the class it was marked in. Gated by is_guardian_of(), so it carries the confirmation gate. Never returns attendance.notes, which is the teacher''s internal note. Definer because attendance and classes gate on is_member(), which a parent fails by design.';

revoke execute on function public.parent_child_attendance(uuid) from public, anon;
grant execute on function public.parent_child_attendance(uuid) to authenticated;
