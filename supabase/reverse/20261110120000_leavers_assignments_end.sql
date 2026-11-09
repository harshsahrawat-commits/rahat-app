-- Reverse of migration 20261110120000_leavers_assignments_end.sql: recording
-- a member of staff's last day goes back to writing staff.left_on only, and
-- their responsibilities and teaching stay as they are (#323 reopens).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. The last days the migration brought forward,
-- once for staff who had already left and then on each leaving date recorded
-- while it was in force, stay as they are: the old ones come back only from
-- the daily backup. No application code needs the trigger to work, so this
-- can run before or after any deploy; but the code of the same pull request
-- says a last day ends a person's teaching (the Staff page's line under "Left
-- on", the bar's card) and keeps the bar's Undo from a leaving date, so revert
-- that code too, or it promises an end that no longer happens.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop trigger if exists staff_left_ends_assignments on public.staff;
drop function if exists public.staff_left_ends_assignments();
