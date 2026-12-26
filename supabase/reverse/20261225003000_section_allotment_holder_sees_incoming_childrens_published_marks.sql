-- Reverse of 20261225003000_section_allotment_holder_sees_incoming_childrens_published_marks.sql:
-- puts the marks table's rule (marks_read, as 20261003180000 left it), the
-- tests table's rule (assessments_read, as 20261125000000 left it) and
-- blank_marks_i_see() (as 20261223045000 left it) back, so whoever holds
-- Section allotment sees no published mark of the children coming up to their
-- list unless they reach them another way, then drops the three functions it
-- added. Nothing was written by it.

set lock_timeout = '10s';

drop policy marks_read on public.marks;
create policy marks_read on public.marks
  for select to authenticated
  using (
    assessment_id in (select public.tests_i_mark())
    or assessment_id in (select public.published_tests_i_see_whole())
    or (
      student_id in (select public.children_in_scope('marks.see_published'))
      and assessment_id in (select public.tests_published())
    )
  );

drop policy assessments_read on public.assessments;
create policy assessments_read on public.assessments for select to authenticated
  using (
    teaching_group_id in (select public.groups_i_may_mark())
    or (published_at is not null and teaching_group_id in (select public.groups_i_see_published()))
  );

create or replace function public.blank_marks_i_see(p_students uuid[])
returns table (test_id uuid, student_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, se.student_id
  from public.assessments a
  join public.subject_enrollments se
    on se.teaching_group_id = a.teaching_group_id
   and se.school_id = a.school_id
   and se.status = 'active'
   and a.conducted_on between se.valid_from and coalesce(se.valid_to, a.conducted_on)
  where se.student_id = any(p_students)
    and a.published_at is not null
    and a.archived_at is null
    and not exists (
      select 1 from public.marks mk
      where mk.assessment_id = a.id
        and mk.student_id = se.student_id
        and (mk.status = 'absent' or mk.obtained_marks is not null)
    )
    -- A test the person reads (assessments_read) ...
    and (
      a.teaching_group_id in (select public.groups_i_may_mark())
      or a.teaching_group_id in (select public.groups_i_see_published())
    )
    -- ... and this child's mark in it (marks_read), so a blank is never told
    -- apart from a mark the person may not see.
    and (
      a.id in (select public.tests_i_mark())
      or a.id in (select public.published_tests_i_see_whole())
      or se.student_id in (select public.children_in_scope('marks.see_published'))
    );
$$;

comment on function public.blank_marks_i_see(uuid[]) is
  'The published tests each named child was in the group of on the test''s day and has neither a mark nor absent in (a blank, Harsh, 22 December 2026, audit F-268), only where the person reads the test and that child''s mark in it; staff screens show them as "No mark yet".';

revoke execute on function public.blank_marks_i_see(uuid[]) from public, anon;
grant execute on function public.blank_marks_i_see(uuid[]) to authenticated;

drop function public.incoming_groups_i_see_published();
drop function public.incoming_children_i_see_published();
drop function public.next_year_incoming_children();
