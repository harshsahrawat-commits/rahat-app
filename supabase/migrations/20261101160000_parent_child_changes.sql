-- What changed in a child's class, for the parent: the child moved to another
-- Section, or the Section has a new Class teacher (the memory plan's Q2,
-- option (a), the owner, 30 October 2026). "For your information" became the
-- parent's "What changed", and these were the two changes parents still did
-- not hear about. Items of the parent's list (lib/waiting/child-changes.ts),
-- read by GET /api/parent/waiting.
--
-- WHY A FUNCTION. A parent reads no places, Sections, responsibilities or
-- staff rows directly; every parent read is a security definer function that
-- carries the confirmation gate (is_guardian_of), as parent_child_calendar_news
-- does (migration 20261030140000). The Class teacher's name is already the
-- parent's to read: parent_welcome_guides() names it (20261006160000).
--
-- WHAT IT ANSWERS, for one child the caller has confirmed, the 30 days to
-- today in India:
--   moved          a place of the child's that began in the 30 days, after a
--                  place of the same admission that ended as a Section change
--                  (move_student): the Section now, the Section before, and
--                  the Class teacher of the new Section today;
--   class_teacher  a Class teacher of the Section the child is in today whose
--                  responsibility began in the 30 days, on or after the
--                  child's place there began (a child who moved in hears it
--                  in the move instead), and who has not left. The first
--                  Class teacher of a new session counts: it is the child's
--                  new Class teacher for the year.
-- Each row says when it reached the family (arrived_at): when it was
-- recorded, or the start of its first day in India when it was recorded
-- ahead of it, as the staff side counts a new child (arrivalOf).
--
-- Safe for the app deployed before it: one new function, nothing changed.
-- Its reverse is supabase/reverse/20261101160000_parent_child_changes.sql.

set lock_timeout = '5s';

create or replace function public.parent_child_changes(stu uuid)
returns table (
  kind text,
  ref_id uuid,
  on_day date,
  section_label text,
  from_label text,
  class_teacher text,
  arrived_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with child as (
    select s.id, s.school_id
    from public.students s
    where s.id = stu
      and s.archived_at is null
      and public.is_guardian_of(s.school_id, s.id)
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  -- The child's school's Sections by their labels, and the Class teacher of
  -- each today who has not left: the child's school only, so neither reads
  -- another school's rows.
  labelled as (
    select sec.id, sec.school_id, public.section_label(cl.name, cl.short_name, sec.name) as label
    from child c
    join public.sections sec on sec.school_id = c.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
  ),
  teachers as (
    select r.id, r.school_id, r.section_id, r.valid_from, r.created_at, st.full_name
    from child c
    cross join today t
    join public.responsibility_assignments r on r.school_id = c.school_id
    join public.staff st on st.id = r.staff_id and st.school_id = r.school_id
    where r.code = 'class_teacher'
      and r.valid_from <= t.d and (r.valid_to is null or r.valid_to >= t.d)
      and (st.left_on is null or st.left_on >= t.d)
  ),
  moves as (
    select 'moved'::text as kind, e.id as ref_id, e.valid_from as on_day,
           now_l.label as section_label, before_l.label as from_label, ct.full_name as class_teacher,
           greatest(e.created_at, e.valid_from::timestamp at time zone 'Asia/Kolkata') as arrived_at
    from child c
    cross join today t
    join public.enrollments e on e.student_id = c.id and e.school_id = c.school_id
    join lateral (
      select p.section_id, p.status
      from public.enrollments p
      where p.admission_id = e.admission_id and p.school_id = e.school_id and p.valid_from < e.valid_from
      order by p.valid_from desc
      limit 1
    ) before on before.status = 'section_changed'
    left join labelled now_l on now_l.id = e.section_id and now_l.school_id = e.school_id
    left join labelled before_l on before_l.id = before.section_id and before_l.school_id = e.school_id
    left join lateral (
      select tc.full_name from teachers tc
      where tc.school_id = e.school_id and tc.section_id = e.section_id
      order by tc.valid_from desc
      limit 1
    ) ct on true
    where e.valid_from > t.d - 30 and e.valid_from <= t.d
  ),
  new_teachers as (
    select 'class_teacher'::text as kind, tc.id as ref_id, tc.valid_from as on_day,
           l.label as section_label, null::text as from_label, tc.full_name as class_teacher,
           greatest(tc.created_at, tc.valid_from::timestamp at time zone 'Asia/Kolkata') as arrived_at
    from child c
    cross join today t
    join public.enrollments e
      on e.student_id = c.id and e.school_id = c.school_id
     and e.valid_from <= t.d and (e.valid_to is null or e.valid_to >= t.d)
    join teachers tc on tc.school_id = e.school_id and tc.section_id = e.section_id
    left join labelled l on l.id = e.section_id and l.school_id = e.school_id
    where tc.valid_from > t.d - 30
      and tc.valid_from >= e.valid_from
  )
  select * from moves
  union all
  select * from new_teachers
  order by arrived_at desc, ref_id;
$$;
revoke execute on function public.parent_child_changes(uuid) from public, anon;
grant execute on function public.parent_child_changes(uuid) to authenticated;
comment on function public.parent_child_changes(uuid) is
  'A confirmed parent''s read of the changes in one child''s class in the last 30 days: the child moved to another Section, or the Section has a new Class teacher (the memory plan, Q2). Carries the confirmation gate (is_guardian_of).';

reset lock_timeout;
