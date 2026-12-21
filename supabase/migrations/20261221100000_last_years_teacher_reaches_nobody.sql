-- Last year's teacher of a group reaches none of its children (#1454).
--
-- WHY THIS EXISTS. A teacher's assignment to a group, and a child's place in
-- it, may have no end day of their own: each runs to the last day of its
-- school year, and nothing writes that day down. #991 made a group of a year
-- that is over reach nobody with a notice or a meeting (20261216200000), but
-- the reads of whom a teacher reaches still took such an assignment or place
-- as open after the year was over. So on 10 April 2027, once 2026-27 had
-- ended, the teacher of 2026-27's Maths Olympiad group still had Aarav in
-- reach: she could read his records and write remarks on him, his group's
-- Sections stayed hers, and a parent's request about Aarav still went to her
-- as his subject teacher.
--
-- WHAT IT DOES. The same rule as #991, in the two places it is decided:
--   * groups_i_teach() reads an assignment with no end day as ending on its
--     group's year's last day. Everything that asks which groups a person
--     teaches today follows from it: children_in_scope() and
--     sections_in_scope() (their "taught" part), the remark checks and the
--     "About the child" results, groups_i_mark(), the group notices a teacher
--     may send, and a child's leave in a teacher's tests. A child's place in a
--     group has the group's year, so a group of a year that is over brings
--     none of its children into reach once its teacher is gone from it.
--   * request_child_staff(), which reads a child's subject teachers straight
--     from the assignments and places, counts both only up to the group's
--     year's last day. The rest of it is as 20261110150000_requests.sql made it.
-- Nothing is written, so the year's dates stay the one answer: a year whose
-- last day moves later keeps its teachers to the new day.
--
-- WHO READS AND WRITES. Nobody new: no table, no column, no grant changes.
-- groups_i_teach() stays the signed-in person's; request_child_staff() stays
-- the request functions' alone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The same signatures and the same
-- answers for every group of a year not yet over. Production holds no school,
-- and no school has crossed a year in Rahat yet.
--
-- The reverse is supabase/reverse/20261221100000_last_years_teacher_reaches_nobody.sql.

set lock_timeout = '10s';

create or replace function public.groups_i_teach() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ta.teaching_group_id
  from public.teaching_assignments ta
  join public.my_staffing() me on me.staff_id = ta.staff_id and me.school_id = ta.school_id
  -- An assignment with no end day runs to its group's year's last day, never past it (#1454).
  join public.teaching_groups tg on tg.id = ta.teaching_group_id and tg.school_id = ta.school_id
  join public.academic_sessions ses on ses.id = tg.session_id and ses.school_id = tg.school_id
  where ta.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (ta.valid_to is null or ta.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
    and (now() at time zone 'Asia/Kolkata')::date <= ses.ends_on;
$$;
comment on function public.groups_i_teach() is
  'The teaching groups the signed-in person teaches today (a member of staff who has not left), never past the last day of the group''s year (#1454). #64.';


-- request_child_staff() of 20261110150000, with a group's year's last day
-- (#1454). A child's Class teachers (and co-Class teachers) and subject teachers today,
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
    -- A place or an assignment with no end day runs to its group's year's last day, never past it (#1454).
    join public.teaching_groups tg on tg.id = se.teaching_group_id and tg.school_id = se.school_id
    join public.academic_sessions ses on ses.id = tg.session_id and ses.school_id = tg.school_id
    cross join today
    where se.school_id = s and se.student_id = p_student and se.status = 'active'
      and se.valid_from <= today.d and (se.valid_to is null or se.valid_to >= today.d)
      and ta.valid_from <= today.d and (ta.valid_to is null or ta.valid_to >= today.d)
      and today.d <= ses.ends_on
  )
  select distinct on (f.staff_id) f.staff_id, f.via, f.via_section_id, f.via_teaching_group_id, f.label, f.sort_order
  from held f
  where f.staff_id in (select t.staff_id from public.request_staff_today(s) t)
  order by f.staff_id, f.sort_order, f.label;
$$;
revoke execute on function public.request_child_staff(uuid, uuid) from public, anon, authenticated, service_role;
