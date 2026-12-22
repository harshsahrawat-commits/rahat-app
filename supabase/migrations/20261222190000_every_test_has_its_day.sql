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
--      its marks are due. Its marks stay as they are: the guard, which would
--      refuse a published test's new day or a day a marked child was not in
--      the group, is switched off for this one update, which writes nothing
--      but the day (and updated_at).
--   §2 conducted_on is never empty from now on, for everyone, the owner
--      connection included.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. No deployed writer sends a test
-- without a day: addTest() and changeTest() refuse an empty date before they
-- write (words.noDate), the school loader requires held_on, and no Rahat bar
-- tool adds a test. Production held no tests on 22 December 2026, so §1
-- changes no row there; it fixes practice data on local stacks.

set lock_timeout = '10s';

-- ─── §1 an undated test takes the day it was made, once ─────────────────────

alter table public.assessments disable trigger assessments_guard;
update public.assessments a
   set conducted_on = least(
         greatest((a.created_at at time zone 'Asia/Kolkata')::date, ses.starts_on),
         ses.ends_on,
         coalesce(a.marks_due_on, ses.ends_on))
  from public.academic_sessions ses
 where a.conducted_on is null
   and ses.id = a.session_id and ses.school_id = a.school_id;
alter table public.assessments enable trigger assessments_guard;

-- ─── §2 a test is never undated ─────────────────────────────────────────────

alter table public.assessments alter column conducted_on set not null;

comment on column public.assessments.conducted_on is
  'The day the test was held, always given (Harsh, 5 December 2026, audit F-164): inside the group''s session, and the day each mark''s child must have been in the group. Frozen once published.';
