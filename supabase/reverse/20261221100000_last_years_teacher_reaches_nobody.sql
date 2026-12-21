-- Reverse of 20261221100000_last_years_teacher_reaches_nobody.sql: puts back
-- groups_i_teach() and its comment as 20261003180000_access_rule_in_force.sql
-- made them, and request_child_staff() as 20261110150000_requests.sql made
-- it, both reading an assignment or a place open today whatever its year.

create or replace function public.groups_i_teach() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ta.teaching_group_id
  from public.teaching_assignments ta
  join public.my_staffing() me on me.staff_id = ta.staff_id and me.school_id = ta.school_id
  where ta.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (ta.valid_to is null or ta.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
comment on function public.groups_i_teach() is
  'The teaching groups the signed-in person teaches today (a member of staff who has not left). #64.';


-- A child's Class teachers (and co-Class teachers) and subject teachers today,
-- on Rahat: one row per person, a Class teacher's row first. Called only by
-- the functions below.
create or replace function public.request_child_staff(s uuid, p_student uuid)
returns table (staff_id uuid, via text, via_section_id uuid, via_teaching_group_id uuid, label text, sort_order integer)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  place as (
    select e.section_id
    from public.enrollments e
    join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
    cross join today
    where e.school_id = s and e.student_id = p_student
      and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
  ),
  held as (
    select ra.staff_id, 'class_teacher'::text as via, place.section_id as via_section_id,
           null::uuid as via_teaching_group_id,
           case ra.code when 'class_teacher' then public.request_via_label(s, 'class_teacher', place.section_id, null)
                else 'Co-' || public.request_via_label(s, 'class_teacher', place.section_id, null) end as label,
           1 as sort_order
    from public.responsibility_assignments ra
    join place on place.section_id = ra.section_id
    cross join today
    where ra.school_id = s and ra.code in ('class_teacher', 'co_class_teacher')
      and ra.valid_from <= today.d and (ra.valid_to is null or ra.valid_to >= today.d)
    union all
    select ta.staff_id, 'subject_teacher', null, se.teaching_group_id,
           public.request_via_label(s, 'subject_teacher', null, se.teaching_group_id), 2
    from public.subject_enrollments se
    join public.teaching_assignments ta on ta.teaching_group_id = se.teaching_group_id and ta.school_id = se.school_id
    cross join today
    where se.school_id = s and se.student_id = p_student and se.status = 'active'
      and se.valid_from <= today.d and (se.valid_to is null or se.valid_to >= today.d)
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
  )
  select distinct on (f.staff_id) f.staff_id, f.via, f.via_section_id, f.via_teaching_group_id, f.label, f.sort_order
  from held f
  where f.staff_id in (select t.staff_id from public.request_staff_today(s) t)
  order by f.staff_id, f.sort_order, f.label;
$$;
revoke execute on function public.request_child_staff(uuid, uuid) from public, anon, authenticated, service_role;
