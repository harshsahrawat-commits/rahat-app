-- A test is deleted before it was ever published, and published with gaps.
--
-- WHY THIS EXISTS. Harsh answered three questions about marks on 22 December
-- 2026 (audit F-268):
--   - Delete a test (pick c): "any time before it's published", its marks
--     going with it. A test that was ever published, even if unpublished
--     later to correct a mark, is kept for good: Class teachers, the
--     principal and perhaps parents saw it, and the release history
--     (assessment_releases) already holds on to it. Whoever can change the
--     test today (its group's teachers who enter marks) can delete it.
--   - Publish with gaps (pick b): yes, after a warning on the screen
--     ("3 children have no mark. Publish anyway?"). Those children stay
--     blank: never a zero, and left out of averages and totals. Until now
--     Publish waited for every child of the group to have a mark or absent
--     (assessments_publish_complete, 20261030120000).
--   - A blank stays out of what parents read: a child whose row holds only
--     the teacher's note (no number, not absent) has no mark, so the parent
--     gets no line for that test, as for a child with no row at all.
--
-- WHAT IT DOES.
--   §1 delete_test(test): for the test's own teacher, deletes a test that
--      was never published (no "published" step in its release history, and
--      not published now) with every mark row of it, and says how many marks
--      (a number or absent) went. Refuses anyone else (42501) and a test that
--      was ever published (hint test_was_published). The tables keep no
--      delete policy: this is the one way to delete a test.
--   §2 assessments_publish_complete no longer refuses a Publish while a
--      child has no mark; it still keeps a published test's due day
--      (hint test_published). The screen warns first.
--   §3 marks.mark_first_given_at (a new column): when this child's mark (a
--      number or absent) was first given, kept through later changes, so §4
--      can tell a correction (the parent saw an earlier mark) from a first
--      mark given after a share. Stamped by marks_note_change, never from the
--      request. Empty for a mark given before this change: such a mark counts
--      as given before every share, as §4 read all marks until now.
--   §4 parent_child_results(child) leaves out a row with neither a number
--      nor absent, and dates a child's mark from the first share after it
--      was given: a blank filled in after the test went out with gaps reaches
--      the parent as a first mark, on the day it was shared, never as "mark
--      was corrected" (part 55's review of #1740).
--   §5 blank_marks_i_see(children): the published tests each child was in
--      the group of on the test's day and has no mark or absent in, only
--      where the person reads that child's marks of that test (marks_read).
--      Staff screens show these as "No mark yet": the Section's results and
--      the child's page, so a Class teacher looking at Aarav alone does not
--      miss a test he was left blank on. A missing row alone cannot say
--      whether a child was left blank or is out of the person's reach.
--   §6 test_blanks(test): how many children of the test's group, on its
--      day, have neither a mark nor absent, for whoever may publish it. The
--      Publish action asks this just before it publishes, so a blank the
--      open page does not know about (a save that failed, a colleague who
--      cleared a mark, a child who joined) still brings "Publish anyway?"
--      with the right number.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. §1 is a new function nothing calls
-- yet. §2 only lets through a Publish the deployed screen never sends (its
-- Publish button waits for every mark), and the deployed action's words for
-- the old refusal are simply never used. §4 returns the same columns; the
-- rows it leaves out are ones the deployed parent page showed as a dash and
-- the Rahat bar as "Absent", which was wrong. §5 and §6 are new functions
-- nothing calls yet. §3 adds a column the deployed app never names, and the
-- trigger keeps mark_changed_at exactly as before.
--
-- Its reverse is supabase/reverse/20261223045000_delete_unpublished_test_and_publish_with_gaps.sql.

set lock_timeout = '10s';

-- ─── §1 delete a test that was never published ──────────────────────────────

create or replace function public.delete_test(p_test uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school uuid;
  v_published timestamptz;
  v_marks integer;
begin
  select a.school_id, a.published_at into v_school, v_published
    from public.assessments a
   where a.id = p_test
     and a.id in (select public.tests_i_mark())
     for update;
  if v_school is null then
    raise exception 'only the test''s own teacher deletes it'
      using errcode = '42501';
  end if;
  if v_published is not null
     or exists (select 1 from public.assessment_releases r
                 where r.assessment_id = p_test and r.school_id = v_school and r.step = 'published') then
    raise exception 'test % was published, so it is kept', p_test
      using errcode = 'check_violation', hint = 'test_was_published';
  end if;
  select count(*) into v_marks
    from public.marks mk
   where mk.assessment_id = p_test and mk.school_id = v_school
     and (mk.status = 'absent' or mk.obtained_marks is not null);
  delete from public.marks mk where mk.assessment_id = p_test and mk.school_id = v_school;
  delete from public.assessments a where a.id = p_test and a.school_id = v_school;
  return v_marks;
end;
$$;

comment on function public.delete_test(uuid) is
  'Deletes a test that was never published, with its marks, for the test''s own teacher (tests_i_mark), and returns how many marks (a number or absent) went (Harsh, 22 December 2026, audit F-268, pick c). Refuses anyone else (42501) and a test that was ever published, even if unpublished since (hint test_was_published).';
revoke execute on function public.delete_test(uuid) from public, anon;
grant execute on function public.delete_test(uuid) to authenticated;

-- ─── §2 Publish no longer waits for every mark ──────────────────────────────

create or replace function public.assessments_publish_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Published, the due day is frozen with the rest of the test
  -- (assessments_guard): unpublish to change it.
  if old.published_at is not null and new.published_at is not null
     and new.marks_due_on is distinct from old.marks_due_on then
    raise exception 'a published test does not change; unpublish it first (test %)', old.id
      using errcode = 'check_violation', hint = 'test_published';
  end if;
  -- A Publish with children still unmarked goes ahead: the screen warns
  -- first, and those children stay blank (Harsh, 22 December 2026, F-268 b).
  return new;
end;
$$;

comment on function public.assessments_publish_complete() is
  'Keeps a published test''s marks_due_on (hint test_published). A Publish while children have no mark goes ahead after the screen''s warning; they stay blank (Harsh, 22 December 2026, audit F-268, pick b). Trigger only.';

-- ─── §3 when this child's mark was first given ──────────────────────────────

alter table public.marks add column mark_first_given_at timestamptz;

comment on column public.marks.mark_first_given_at is
  'When this child''s mark (a number, or absent) was first given, kept through later changes and through a clear the parent already saw; empty while the child has no mark, and for a mark given before 23 December 2026 (counted as given before every share). Lets parent_child_results tell a corrected mark from a first mark filled in after the test was shared with gaps (Harsh, 22 December 2026, audit F-268). Stamped by marks_note_change, never from the request.';

-- As 20261030210000 left it for mark_changed_at, and now also stamps
-- mark_first_given_at.
create or replace function public.marks_note_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has boolean := new.status = 'absent' or new.obtained_marks is not null;
  v_had boolean;
begin
  -- mark_changed_at: with nobody signed in (the school loader), a given
  -- moment is kept; otherwise now, when the number or absence changes.
  if not ((select auth.uid()) is null
          and new.mark_changed_at is not null
          and (tg_op = 'INSERT' or new.mark_changed_at is distinct from old.mark_changed_at)) then
    if tg_op = 'INSERT'
       or new.obtained_marks is distinct from old.obtained_marks
       or new.status is distinct from old.status then
      new.mark_changed_at := now();
    else
      new.mark_changed_at := old.mark_changed_at;
    end if;
  end if;

  -- mark_first_given_at: never from the request.
  if tg_op = 'INSERT' then
    new.mark_first_given_at := case when v_has then coalesce(new.mark_changed_at, now()) end;
    return new;
  end if;
  v_had := old.status = 'absent' or old.obtained_marks is not null;
  new.mark_first_given_at := old.mark_first_given_at;
  if v_has and not v_had and old.mark_first_given_at is null then
    -- The child's first mark: a blank, or a mark cleared before any parent saw it.
    new.mark_first_given_at := coalesce(new.mark_changed_at, now());
  elsif v_had and not v_has then
    -- Cleared. If parents were shown the test while this mark stood, the next
    -- mark corrects it, so the moment is kept (a mark from before this change
    -- keeps "before every share"); if not, the next mark is the first.
    if exists (
      select 1 from public.assessment_releases r
      where r.assessment_id = old.assessment_id and r.school_id = old.school_id
        and r.step = 'shared'
        and r.at >= coalesce(old.mark_first_given_at, '-infinity'::timestamptz)
    ) then
      new.mark_first_given_at := coalesce(old.mark_first_given_at, '-infinity'::timestamptz);
    else
      new.mark_first_given_at := null;
    end if;
  end if;
  return new;
end;
$$;

comment on function public.marks_note_change() is
  'Stamps marks.mark_changed_at when a mark is given, or its number or absence changes, and marks.mark_first_given_at when the child''s first mark is given (kept through later changes, and through a clear once parents saw the mark); never from the request. With nobody signed in (the school loader), a given mark_changed_at is kept. Trigger only.';
revoke execute on function public.marks_note_change() from public, anon, authenticated, service_role;

-- ─── §4 a parent's results leave out a blank ────────────────────────────────

create or replace function public.parent_child_results(stu uuid)
returns table (
  test_id uuid,
  test_name text,
  subject text,
  component text,
  conducted_on date,
  max_marks numeric,
  obtained_marks numeric,
  status text,
  class_average numeric,
  first_shared_at timestamptz,
  corrected_at timestamptz,
  session_name text,
  term_name text
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select a.id, a.school_id, a.name, sub.name as subject, a.component, a.conducted_on, a.max_marks,
           a.shared_with_parents_at, mk.obtained_marks, mk.status, mk.mark_changed_at,
           mk.mark_first_given_at,
           ses.name as session_name, t.name as term_name
    from public.marks mk
    join public.assessments a on a.id = mk.assessment_id and a.school_id = mk.school_id
    join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
    join public.subjects sub on sub.id = g.subject_id and sub.school_id = g.school_id
    -- Every join carries school_id, so a row never borrows another school's names.
    join public.academic_sessions ses on ses.id = a.session_id and ses.school_id = a.school_id
    left join public.session_terms t on t.id = a.term_id and t.school_id = a.school_id
    where mk.student_id = stu
      and public.is_guardian_of(mk.school_id, stu)
      and a.published_at is not null
      and a.shared_with_parents_at is not null
      and a.archived_at is null
      -- A blank (only the teacher's note beside it) is no mark: no line.
      and (mk.status = 'absent' or mk.obtained_marks is not null)
  ),
  -- The first share after this child's mark was first given: when the
  -- parent first saw it. A mark given before 23 December 2026 has no first
  -- moment and counts from the test's first share, as before.
  firsts as (
    select m.id as assessment_id, min(r.at) as first_shared
    from mine m
    join public.assessment_releases r
      on r.assessment_id = m.id and r.school_id = m.school_id and r.step = 'shared'
     and r.at >= coalesce(m.mark_first_given_at, '-infinity'::timestamptz)
    group by m.id
  )
  select m.id, m.name, m.subject,
         -- The part of assessment in the school's words: its own label for
         -- the code, else Rahat's, as the teacher's form lists them.
         coalesce(
           (select v.label from public.vocab v
             where v.domain = 'assessment_component' and v.code = m.component
               and (v.school_id = m.school_id or v.school_id is null)
             order by v.school_id is null
             limit 1),
           m.component),
         m.conducted_on, m.max_marks,
         m.obtained_marks, m.status,
         (select case when count(*) >= 5 then round(avg(o.obtained_marks), 1) end
            from public.marks o
           where o.assessment_id = m.id and o.status = 'submitted' and o.obtained_marks is not null),
         coalesce(f.first_shared, m.shared_with_parents_at),
         -- Shared again after this child's mark changed, the parent having
         -- seen an earlier one: the day the corrected mark reached the parent.
         -- A first mark filled in after a share with gaps is no correction.
         case when f.first_shared is not null and m.mark_changed_at > f.first_shared
              then m.shared_with_parents_at end,
         m.session_name, m.term_name
  from mine m
  left join firsts f on f.assessment_id = m.id
  order by m.conducted_on desc nulls last, m.subject, m.name;
$$;

comment on function public.parent_child_results(uuid) is
  'A confirmed parent''s view of one child''s results: only tests the teacher published and shared with parents, never archived ones, never notes, and no line where the child has no mark (a blank, Harsh, 22 December 2026, audit F-268); with the part of assessment in the school''s words, the class average (empty below five marks, absent children not counted), when the parent first saw this child''s mark (the first share after it was first given, marks.mark_first_given_at), when it was corrected after that and the correction was shared, and the session and term the test belongs to.';

-- ─── §5 the blanks a person sees ─────────────────────────────────────────────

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

-- ─── §6 the blanks Publish asks about ───────────────────────────────────────

create or replace function public.test_blanks(p_test uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.assessments a
  join public.subject_enrollments se
    on se.teaching_group_id = a.teaching_group_id
   and se.school_id = a.school_id
   and se.status = 'active'
   and a.conducted_on between se.valid_from and coalesce(se.valid_to, a.conducted_on)
  where a.id = p_test
    -- Only whoever may publish it (the group's teachers who enter marks; the
    -- admin enters none, audit F-028): anyone else is told nothing, as if the
    -- test had no blank.
    and a.id in (select public.tests_i_mark())
    and not exists (
      select 1 from public.marks mk
      where mk.assessment_id = a.id
        and mk.school_id = a.school_id
        and mk.student_id = se.student_id
        and (mk.status = 'absent' or mk.obtained_marks is not null)
    );
$$;

comment on function public.test_blanks(uuid) is
  'How many children of the test''s group, on the test''s day, have neither a mark nor absent (the same children blank_marks_i_see shows once it is published), for whoever may publish the test (tests_i_mark); 0 for anyone else. The Publish action asks it just before publishing, so "N children have no mark. Publish anyway?" carries the database''s number (Harsh, 22 December 2026, audit F-268, pick b).';

revoke execute on function public.test_blanks(uuid) from public, anon;
grant execute on function public.test_blanks(uuid) to authenticated;
