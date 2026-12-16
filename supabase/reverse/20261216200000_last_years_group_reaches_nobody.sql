-- Reverse of 20261216200000_last_years_group_reaches_nobody.sql: puts back
-- audience_children() as 20261029180000_notices.sql made it, reading a
-- group's memberships open today whatever its year, and takes away the
-- comment that migration added.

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
    cross join today
   where p_audience = 'group' and se.school_id = s and se.teaching_group_id = any(p_targets)
     and se.status = 'active'
     and se.valid_from <= today.d and (se.valid_to is null or se.valid_to >= today.d)
  union
  select stu.id from public.students stu
   where p_audience = 'child' and stu.school_id = s and stu.id = any(p_targets) and stu.archived_at is null;
$$;

revoke execute on function public.audience_children(uuid, text, uuid[]) from public, anon, authenticated, service_role;
comment on function public.audience_children(uuid, text, uuid[]) is null;
