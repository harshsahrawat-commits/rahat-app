-- Reverse of migration 20261227130000_uploads_that_were_never_recorded_are_found.sql:
-- an upload that was never recorded stays in the store for good again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES: nothing kept in the database. Files the clock already took
-- out do not come back; none of them could be opened by anyone.
--
-- HOW TO USE IT, only if the change has to come out: take the clock's step out
-- first (lib/documents/clock.ts), or each hour counts one failed call; then
-- copy this file to a new timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop function public.documents_unrecorded_uploads(integer);
