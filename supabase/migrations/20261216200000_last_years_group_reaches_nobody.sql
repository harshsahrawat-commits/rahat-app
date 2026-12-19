-- A group of a school year that is over reaches nobody (#991).
--
-- WHY THIS EXISTS. A child's place in a group the admin ticked them into
-- (a club such as the Maths Olympiad batch) has no end day of its own: it
-- runs to the last day of its year, and nothing writes that day down.
-- audience_children(), which decides whom a notice or a meeting sent to a
-- group reaches, read the memberships open today with no check of the
-- group's year. So once 2026-27 was over, a notice or a repeating class
-- still addressed to 2026-27's Olympiad group still reached Aarav's family,
-- and the admin could not untick him, because set_group_children() refuses
-- a year that is over (group_session_over). A child promoted in April who
-- left in May also kept last year's ticked place open, since a leaving ends
-- the memberships of the year their last day falls in (#981); that place
-- now reaches nobody either.
--
-- WHAT IT DOES. audience_children() reads a membership with no end day as
-- ending on its year's last day, the furthest any membership may run
-- (subject_enrollments_guard(), membership_outside_session). Nothing is
-- written, so the year's dates stay the one answer: a year whose last day
-- moves later keeps its groups reaching to the new day, and a place ticked
-- or chosen at any time follows the same rule. The rest of the function is
-- as 20261029180000_notices.sql made it.
--
-- WHO READS AND WRITES. Nobody new: no table, no column, no grant. The
-- function stays the notice and meeting functions' alone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The same signature and the same
-- answer for every group of a year not yet over; a group of a year that is
-- over reaches nobody, which is what the deployed app already shows for a
-- Section of a year that is not current. Production holds no school.
--
-- The reverse is supabase/reverse/20261216200000_last_years_group_reaches_nobody.sql.

set lock_timeout = '10s';

create or replace function public.audience_children(
  s uuid, p_audience text, p_targets uuid[]
) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  placed as (
    select e.student_id, e.section_id, sec.class_level_id
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
    cross join today
    where e.school_id = s
      and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
  )
  select student_id from placed where p_audience = 'school'
  union
  select student_id from placed where p_audience = 'classes' and class_level_id = any(p_targets)
  union
  select student_id from placed where p_audience = 'section' and section_id = any(p_targets)
  union
  select se.student_id
    from public.subject_enrollments se
    join public.students stu on stu.id = se.student_id and stu.school_id = se.school_id and stu.archived_at is null
    -- A membership with no end day runs to its year's last day, never past it (#991).
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
    cross join today
   where p_audience = 'group' and se.school_id = s and se.teaching_group_id = any(p_targets)
     and se.status = 'active'
     and se.valid_from <= today.d and (se.valid_to is null or se.valid_to >= today.d)
     and today.d <= ses.ends_on
  union
  select stu.id from public.students stu
   where p_audience = 'child' and stu.school_id = s and stu.id = any(p_targets) and stu.archived_at is null;
$$;

revoke execute on function public.audience_children(uuid, text, uuid[]) from public, anon, authenticated, service_role;
comment on function public.audience_children(uuid, text, uuid[]) is
  'The children a notice or a meeting sent to an audience reaches today: the school, Classes or Sections of the current year, a group (a membership open today, never past its year''s last day; #991) or named children. For the notice and meeting functions alone.';
