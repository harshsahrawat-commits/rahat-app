-- Reverse of migration 20261225110000_families_see_earlier_years_fees.sql:
-- the lists of a child's and a school's earlier years with fees (issue #1606)
-- come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- The migration only added two functions, so nothing else changes back.
--
-- HOW TO USE IT: deploy application code that no longer asks for a child's
-- earlier years first; then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '10s';

drop function if exists public.fees_earlier_sessions(uuid);
drop function if exists public.fees_child_earlier_sessions(uuid, uuid);
