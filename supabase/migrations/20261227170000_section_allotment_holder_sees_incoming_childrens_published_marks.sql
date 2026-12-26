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
-- WHAT IT CHANGES. Only new functions; no table's rule and no function
-- already there.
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
--      Section, Class or the whole school, as children_closed_to_me()
--      (20261225130000) judges it for every other way to a mark: the page
--      asks it to say whose marks are open.
--   §3 incoming_published_marks_i_see(), what the page shows of those
--      children: for each published test (not set aside) a mark or an
--      absent of theirs is in, the test's name, class, subject, year, term,
--      date and full marks, and the mark's status and marks; and each blank
--      of theirs (in the test's class on its day, with neither), shown as
--      "No mark yet", as blank_marks_i_see() finds it. Nothing else of the
--      mark's row: the marking teacher's private note stays theirs.
--
-- WHAT IT DOES NOT CHANGE. The coordinator kept the limit after the second
-- reading (26 December 2026, 21:29Z): the published mark, its test and its
-- date, nothing else of the row. So no table's rule opens: the marks and
-- tests tables (marks_read, assessments_read) and everything that asks
-- whether a person reads a mark or a test stay as they were, among them
-- the mark's private note, Rahat's own lines about a child's marks
-- (child_patterns_read, pattern_tellings_read), who published or took back
-- a test (assessment_releases_read), the Marks part of the child's page and
-- the marks page's blanks (blank_marks_i_see()). Neither do
-- children_in_scope() and sections_in_scope(), so progress cards, homework
-- (homework_staff_read, homework_file(), child_homework()), every subject's
-- marks beside a remark (remark_child_results()), Rahat's published-results
-- tool (result_sections_i_see()), a class's average (test_average()) and
-- what a child's record shows (codes_for_child()) stay shut to the holder.
--
-- A list is made the first time its holder opens it, so the marks open then,
-- and close when the first day has carried the list out (done), when the
-- responsibility ends, or when the child is no longer on the list.
--
-- WHO READS AND WRITES. Nobody writes anything new. The inner helper is
-- called only by incoming_children_i_see_published(), and that one by
-- incoming_published_marks_i_see() and Next year's Sections page; the page
-- asks incoming_published_marks_i_see() for the marks.
--
-- ITS NUMBER. Built as 20261225003000 (the number 20261224230000's header
-- still names) and moved after the changes already live (the coordinator, 26
-- December 2026, 21:56Z), so a database built by number ends as the live one.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It only adds functions, which the
-- app deployed before it never asks.
--
-- The reverse is supabase/reverse/20261227170000_section_allotment_holder_sees_incoming_childrens_published_marks.sql.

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

-- ─── §2 whose published marks the person reads ─────────────────────────────

create or replace function public.incoming_children_i_see_published() returns setof uuid
language sql stable security definer set search_path = '' as $$
  -- What was taken away is judged here as everywhere else, in one place
  -- (children_closed_to_me(), 20261225130000): for the child's Section today,
  -- for its Class or for the whole school, and never for the school's admin
  -- in what the admin always holds.
  select distinct inc.student_id
    from public.next_year_incoming_children() inc
   where inc.student_id not in (select public.children_closed_to_me('marks.see_published'));
$$;
revoke execute on function public.incoming_children_i_see_published() from public, anon, service_role;
grant execute on function public.incoming_children_i_see_published() to authenticated;
comment on function public.incoming_children_i_see_published() is
  'The children whose published marks the signed-in person reads as the Section allotment holder arranging the list of next year they are coming up to (next_year_incoming_children()), unless seeing published marks is taken away from them for the child (children_closed_to_me()). Asked by incoming_published_marks_i_see() and Next year''s Sections page only, never by a table''s rule or children_in_scope(). Lane 2 (c46 + b52, piece M).';

-- ─── §3 their published marks, tests and blanks, and nothing else ──────────

create or replace function public.incoming_published_marks_i_see(p_students uuid[] default null)
returns table (
  student_id uuid,
  test_id uuid,
  test_name text,
  teaching_group_id uuid,
  subject_id uuid,
  session_id uuid,
  term_id uuid,
  conducted_on date,
  max_marks numeric,
  mark_id uuid,
  status text,
  obtained_marks numeric
)
language sql stable security definer set search_path = '' as $$
  -- The children, worked out once; p_students narrows them to one page's.
  with kids as materialized (
    select k.id from public.incoming_children_i_see_published() as k(id)
     where p_students is null or k.id = any(p_students)
  ),
  tests as (
    select a.id, a.school_id, a.name, a.teaching_group_id, a.session_id, a.term_id, a.conducted_on, a.max_marks
      from public.assessments a
     where a.published_at is not null
       and a.archived_at is null
  ),
  shown as (
    -- A mark or an absent of theirs, in any published test (as marks_read
    -- gives a child's published marks to those who see them).
    select mk.student_id, mk.assessment_id as test_id, mk.id as mark_id, mk.status, mk.obtained_marks
      from public.marks mk
     where mk.student_id in (select k.id from kids k)
       and (mk.status = 'absent' or mk.obtained_marks is not null)
    union all
    -- A blank, as blank_marks_i_see() finds one: in the test's class on its
    -- day, with neither a mark nor absent.
    select se.student_id, t.id, null::uuid, null::text, null::numeric
      from tests t
      join public.subject_enrollments se
        on se.teaching_group_id = t.teaching_group_id
       and se.school_id = t.school_id
       and se.status = 'active'
       and t.conducted_on between se.valid_from and coalesce(se.valid_to, t.conducted_on)
     where se.student_id in (select k.id from kids k)
       and not exists (
         select 1 from public.marks mk
          where mk.assessment_id = t.id
            and mk.student_id = se.student_id
            and (mk.status = 'absent' or mk.obtained_marks is not null)
       )
  )
  select sh.student_id, t.id, t.name, t.teaching_group_id, g.subject_id, t.session_id, t.term_id, t.conducted_on, t.max_marks,
         sh.mark_id, sh.status, sh.obtained_marks
    from shown sh
    join tests t on t.id = sh.test_id
    join public.teaching_groups g on g.id = t.teaching_group_id;
$$;
revoke execute on function public.incoming_published_marks_i_see(uuid[]) from public, anon, service_role;
grant execute on function public.incoming_published_marks_i_see(uuid[]) to authenticated;
comment on function public.incoming_published_marks_i_see(uuid[]) is
  'For the Section allotment holder arranging a list of next year: the published marks of the children coming up to it (incoming_children_i_see_published(), narrowed to p_students when given), with each test''s name, class, subject, year, term, date and full marks, and their blanks (status and marks null, shown as "No mark yet"). Never the mark''s private note, and no table''s rule opens with it (the coordinator, 26 December 2026, 21:29Z). For Next year''s Sections page. Lane 2 (c46 + b52, piece M).';
