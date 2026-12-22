-- Every test has the day it was held.
--
-- WHY THIS EXISTS. Harsh decided on 5 December 2026 (audit F-164, pick a):
-- "A test always has the day it was held: Mrs Rao cannot save Unit Test 1
-- without a date; old undated tests are fixed once." The marks form already
-- asks for the day (app/actions/marks.ts), and the school loader always gives
-- one (scripts/school-import/package.mjs, held_on), but the table still took a
-- test without one, so a write that went round the form could leave a test
-- undated. A mark belongs to a day: Rahat ties it to where the child was that
-- day (the child's place in the group, the Section they sat it from), and an
-- undated test left those rules guessing (#1021, #1063).
--
-- WHAT IT DOES.
--   §1 Each test with no day takes, once, the day it was made in Rahat, in
--      India time, kept inside its group's session and no later than the day
--      its marks are due. Where a child with a mark in it was not in the
--      group that day, it takes instead the nearest day on which every child
--      with a mark was, as assessments_guard asks of any test's day (#87);
--      where no such day exists, the migration stops and names the test. No
--      day can then be given by hand, because assessments_guard refuses
--      every day that leaves a mark's child outside the group: instead
--      unpublish the test if it is published, remove the mark of the child
--      who was not in its group when it was held, and run this again. A day
--      the marks were due that falls before the session began fits no day of
--      it, and is cleared: the screens then count a week after the test, as
--      for a test given none. The marks stay as they are. The two triggers
--      that would refuse a published test's new day or due day
--      (assessments_guard, assessments_publish_complete) are switched off for
--      this one pass, which writes nothing but those two columns (and
--      updated_at).
--   §2 conducted_on is never empty from now on, for everyone, the owner
--      connection included.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. No deployed writer sends a test
-- without a day: addTest() and changeTest() refuse an empty date before they
-- write (words.noDate), the school loader requires held_on, and no Rahat bar
-- tool adds a test. The build plan records that production holds no tests
-- (/mnt/project-files/audit/phase-4/build-plan-second-set.md, note 10), so
-- §1 is there for practice data on local stacks.

set lock_timeout = '10s';

-- ─── §1 an undated test takes the day it was made, once ─────────────────────

alter table public.assessments disable trigger assessments_guard;
alter table public.assessments disable trigger assessments_publish_complete;
do $$
declare
  t record;
  v_hi date;
  v_made date;
  v_day date;
begin
  for t in
    select a.id, a.name, a.teaching_group_id, a.marks_due_on,
           (a.created_at at time zone 'Asia/Kolkata')::date as made_on,
           ses.starts_on, ses.ends_on
      from public.assessments a
      join public.academic_sessions ses on ses.id = a.session_id and ses.school_id = a.school_id
     where a.conducted_on is null
     for update of a
  loop
    -- Never after its marks were due, when that day is inside the session.
    v_hi := case when t.marks_due_on between t.starts_on and t.ends_on then t.marks_due_on else t.ends_on end;
    v_made := least(greatest(t.made_on, t.starts_on), v_hi);
    -- The day nearest the one it was made on, on which every child with a
    -- mark in it was in its group. The days where that changes are the days a
    -- membership of the group begins or ends, so the nearest is the made-on
    -- day itself or one of those.
    select c.d into v_day
      from (
        select v_made as d
        union select t.starts_on
        union select v_hi
        union select se.valid_from
          from public.subject_enrollments se
         where se.teaching_group_id = t.teaching_group_id and se.status = 'active'
           and se.student_id in (select mk.student_id from public.marks mk where mk.assessment_id = t.id)
        union select se.valid_to
          from public.subject_enrollments se
         where se.teaching_group_id = t.teaching_group_id and se.status = 'active' and se.valid_to is not null
           and se.student_id in (select mk.student_id from public.marks mk where mk.assessment_id = t.id)
      ) c
     where c.d between t.starts_on and v_hi
       and not exists (
         select 1 from public.marks mk
          where mk.assessment_id = t.id
            and not exists (
              select 1 from public.subject_enrollments se
               where se.student_id = mk.student_id and se.teaching_group_id = t.teaching_group_id
                 and se.status = 'active'
                 and c.d between se.valid_from and coalesce(se.valid_to, c.d)
            )
       )
     order by abs(c.d - v_made), c.d
     limit 1;
    if v_day is null then
      raise exception 'test % (%) has marks of children who were never in its group on one same day: unpublish it if it is published and remove the mark of the child who was not in its group when it was held, then run this migration again', t.id, t.name
        using errcode = 'check_violation', hint = 'test_date_strands_marks';
    end if;
    update public.assessments
       set conducted_on = v_day,
           marks_due_on = case when t.marks_due_on < v_day then null else t.marks_due_on end
     where id = t.id;
  end loop;
end;
$$;
alter table public.assessments enable trigger assessments_publish_complete;
alter table public.assessments enable trigger assessments_guard;

-- ─── §2 a test is never undated ─────────────────────────────────────────────

alter table public.assessments alter column conducted_on set not null;

comment on column public.assessments.conducted_on is
  'The day the test was held, always given (Harsh, 5 December 2026, audit F-164): inside the group''s session, and the day each mark''s child must have been in the group. Frozen once published.';
