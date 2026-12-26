-- Whoever holds Section allotment for a Class sees the published marks of the
-- children coming up into it while they arrange its list for next year
-- (should-have c46 + b52, audit F-172 a; plan version 2 of 22 December 2026,
-- piece M).
--
-- WHY THIS EXISTS. Mrs Rao holds Section allotment for Class IV. In March
-- she arranges Class IV's list for next year: which of this year's Class III
-- children go into 4-A and which into 4-B (20261224230000). To mix the
-- Sections well she needs to see how each child is doing, and today she sees
-- no Class III child's marks unless she teaches them. The owner decided she
-- may (22 December 2026, 14:54Z: "the Section allotment holder may look at
-- the marks of the children in detail"). The limits are the coordinator's,
-- not the owner's words (22 December 2026, 14:54Z): published marks only, of
-- the children coming up only, only while she holds the responsibility, and
-- never drafts, remarks or another Class's children. The coordinator kept
-- three more things shut after the first reading of this change (26 December
-- 2026, 20:22Z): the progress cards (a Class I list's UKG children's cards
-- too, for now), homework, and the other subjects' marks beside a remark.
--
-- WHAT IT CHANGES.
--   §1 next_year_incoming_children(), an inner helper no signed-in person
--      runs: for every list of next year not yet carried out (open or saved),
--      in a Class the signed-in person holds Section allotment for
--      (my_responsibilities(), so the responsibility's own days and the
--      person's own place decide it; one for the whole school names no
--      Class) and still arranges (putting children into at least one of that
--      Class's Sections next year is not taken away from them, as
--      next_year_list_arranger() asks), the children on it
--      (next_year_list_members()) who come up to it from another Class, with
--      their Section and Class this year. A child starts on the list of the
--      first Class after theirs that has a Section next year
--      (20261224230000), so that is the Class just before it, or an earlier
--      one when the school adds a Class between.
--      A child marked as repeating leaves the list for their own Class's,
--      and a child whose leaving is recorded leaves every list, so their
--      marks close again; a repeater handed to a list is of the list's own
--      Class, so their marks stay closed: the page says so (plan v2). The
--      school's last Class, which lists its own children as leaving, opens
--      nothing either.
--   §2 incoming_children_i_see_published(), those children, unless seeing
--      published marks is taken away from the person for the child's
--      Section, Class or the whole school; and
--      incoming_groups_i_see_published(), the classes (teaching groups)
--      those children study in.
--   §3 three readers as they last stood, each with one more way in, for
--      them alone: the marks table's rule (marks_read, 20261003180000) opens
--      those children's published marks; the tests table's rule
--      (assessments_read, 20261125000000) opens the published tests of
--      those classes; and blank_marks_i_see() (20261223045000) shows those
--      children's blanks as "No mark yet". A test not yet published stays
--      its teachers' alone.
--
-- WHAT IT DOES NOT CHANGE. children_in_scope() and sections_in_scope(), so
-- nothing else that asks who sees a child's published marks opens: progress
-- cards (progress_cards_read), homework (homework_staff_read,
-- homework_file(), child_homework()), every subject's marks beside a remark
-- (remark_child_results()), Rahat's published-results tool
-- (result_sections_i_see(), whose Section averages would leave out the
-- children not coming up), a class's average (test_average()) and what a
-- child's record shows (codes_for_child()).
--
-- A list is made the first time its holder opens it, so the marks open then,
-- and close when the first day has carried the list out (done), when the
-- responsibility ends, or when the child is no longer on the list.
--
-- WHO READS AND WRITES. Nobody writes anything new. The inner helper is
-- called only by incoming_children_i_see_published(); the two §2 functions,
-- by the rules and the function of §3, and by Next year's Sections page to
-- say whose marks are open.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It only widens who reads published
-- marks and tests, for people who hold Section allotment while a list of
-- next year is open; the app deployed before it opens no list.
--
-- The reverse is supabase/reverse/20261225003000_section_allotment_holder_sees_incoming_childrens_published_marks.sql.

set lock_timeout = '10s';

-- ─── §1 the children coming up, for the person arranging their list ─────────

create or replace function public.next_year_incoming_children()
returns table (school_id uuid, student_id uuid, section_id uuid, class_level_id uuid)
language sql stable security definer set search_path = '' as $$
  -- The Sections the person puts children into, worked out once and only when
  -- they hold Section allotment with a list not yet carried out.
  with places as materialized (
    select x.id from unnest(public.sections_in_scope_list('pupils.place')) as x(id)
  )
  select distinct l.school_id, m.student_id, m.this_year_section_id, m.this_year_class_level_id
    from public.my_responsibilities() r
    join public.next_year_lists l
      on l.school_id = r.school_id and l.status <> 'done'
     and (r.class_level_ids is null or l.class_level_id = any(r.class_level_ids))
   cross join lateral public.next_year_list_members(l.id) m
   where r.code = 'section_allotment'
     -- Coming up from another Class: not a child handed back to the list's
     -- own Class as repeating, nor the last Class's own leavers.
     and m.this_year_class_level_id <> l.class_level_id
     -- While they still arrange it, as next_year_list_arranger() asks: they
     -- put children into at least one of the Class's Sections next year.
     and exists (
       select 1 from public.sections ns
        where ns.school_id = l.school_id and ns.class_level_id = l.class_level_id and ns.session_id = l.session_id
          and ns.id in (select p.id from places p)
     );
$$;
revoke execute on function public.next_year_incoming_children() from public, anon, authenticated, service_role;
comment on function public.next_year_incoming_children() is
  'Internal: the children on each list of next year, not yet done, that the signed-in person arranges as its Section allotment holder, who are coming up to it from another Class, with this year''s Section and Class (next_year_list_members()). For incoming_children_i_see_published(). Lane 2 (c46 + b52, piece M).';

-- ─── §2 what the rules on marks and tests ask ───────────────────────────────

create or replace function public.incoming_children_i_see_published() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with taken as (
    select a.* from public.my_abilities('marks.see_published') a where not a.given
  )
  select distinct inc.student_id
    from public.next_year_incoming_children() inc
   where not exists (
     select 1 from taken a
      where a.school_id = inc.school_id
        and (a.scope = 'school' or inc.class_level_id = any(a.class_level_ids) or a.section_id = inc.section_id)
   );
$$;
revoke execute on function public.incoming_children_i_see_published() from public, anon, service_role;
grant execute on function public.incoming_children_i_see_published() to authenticated;
comment on function public.incoming_children_i_see_published() is
  'The children whose published marks the signed-in person reads as the Section allotment holder arranging the list of next year they are coming up to (next_year_incoming_children()), unless seeing published marks is taken away from them for the child''s Section, Class or the whole school. Asked by marks_read and blank_marks_i_see() only, never by children_in_scope(), so progress cards, homework, the marks beside a remark and the results tool stay shut. Lane 2 (c46 + b52, piece M).';

create or replace function public.incoming_groups_i_see_published() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct se.teaching_group_id
    from public.subject_enrollments se
   where se.status = 'active'
     and se.student_id in (select public.incoming_children_i_see_published());
$$;
revoke execute on function public.incoming_groups_i_see_published() from public, anon, service_role;
grant execute on function public.incoming_groups_i_see_published() to authenticated;
comment on function public.incoming_groups_i_see_published() is
  'The classes (teaching groups) the children of incoming_children_i_see_published() study in, whose published tests the signed-in person reads. Asked by assessments_read and blank_marks_i_see() only, never by groups_i_see_published(), so homework and the results tool stay shut. Lane 2 (c46 + b52, piece M).';

-- ─── §3 the marks, the tests and the blanks, with the children coming up ────

-- marks_read of 20261003180000, unchanged, with one more way in: the
-- published marks of the children coming up.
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
    or (
      student_id in (select public.incoming_children_i_see_published())
      and assessment_id in (select public.tests_published())
    )
  );

-- assessments_read of 20261125000000, unchanged, with one more way in: the
-- published tests of the classes the children coming up study in.
drop policy assessments_read on public.assessments;
create policy assessments_read on public.assessments for select to authenticated
  using (
    teaching_group_id in (select public.groups_i_may_mark())
    or (published_at is not null and teaching_group_id in (select public.groups_i_see_published()))
    or (published_at is not null and teaching_group_id in (select public.incoming_groups_i_see_published()))
  );

-- blank_marks_i_see() of 20261223045000, unchanged, with the same two ways in,
-- so a blank of a child coming up shows where the two rules above let the
-- person read that test and that child's mark in it.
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
      or a.teaching_group_id in (select public.incoming_groups_i_see_published())
    )
    -- ... and this child's mark in it (marks_read), so a blank is never told
    -- apart from a mark the person may not see.
    and (
      a.id in (select public.tests_i_mark())
      or a.id in (select public.published_tests_i_see_whole())
      or se.student_id in (select public.children_in_scope('marks.see_published'))
      or se.student_id in (select public.incoming_children_i_see_published())
    );
$$;

comment on function public.blank_marks_i_see(uuid[]) is
  'The published tests each named child was in the group of on the test''s day and has neither a mark nor absent in (a blank, Harsh, 22 December 2026, audit F-268), only where the person reads the test and that child''s mark in it, the children coming up to the list a Section allotment holder arranges included (lane 2, piece M); staff screens show them as "No mark yet".';

revoke execute on function public.blank_marks_i_see(uuid[]) from public, anon;
grant execute on function public.blank_marks_i_see(uuid[]) to authenticated;
