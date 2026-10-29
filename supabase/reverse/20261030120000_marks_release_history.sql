-- The reverse of supabase/migrations/20261030120000_marks_release_history.sql:
-- it undoes exactly that migration and nothing else.
--
-- WHY THIS EXISTS. While production holds no real school data, a Claude Code
-- thread applies its own migration after testing its reverse locally
-- (CLAUDE.md, "Claude Code projects"; the owner, 29 October 2026). This file
-- is that reverse. It is not a migration and has no checksum entry, so
-- neither `supabase db reset` nor `supabase db push` runs it. To undo the
-- promoted migration, copy this file to a new migration with a fresh
-- timestamp and promote that (docs/operations.md, "The reverse of a
-- migration").
--
-- WHAT IS LOST. The release history itself, when each mark last changed and
-- the day each test's marks are due; the tests, their marks and their Publish
-- and Share columns stay as they are.

set lock_timeout = '10s';

drop function if exists public.parent_child_results(uuid);
drop function if exists public.test_average(uuid);

drop trigger if exists assessments_publish_complete on public.assessments;
drop function if exists public.assessments_publish_complete();
alter table public.assessments
  drop constraint if exists assessments_marks_due_after_test,
  drop column if exists marks_due_on;

drop trigger if exists marks_note_change on public.marks;
drop function if exists public.marks_note_change();
alter table public.marks drop column if exists mark_changed_at;

drop trigger if exists assessments_log_release on public.assessments;
drop function if exists public.assessments_log_release();
drop table if exists public.assessment_releases;
