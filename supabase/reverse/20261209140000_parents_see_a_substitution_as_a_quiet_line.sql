-- Reverse of migration 20261209140000_parents_see_a_substitution_as_a_quiet_line.sql:
-- takes out the parent's read of today's substitutions in a child's Section,
-- leaving the schema as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the function only reads. Parents stop
-- reading a substitution in their child's class as a quiet line.
--
-- HOW TO USE IT, only if the read has to come out: deploy application code
-- that no longer calls parent_child_substitutions() first (GET
-- /api/parent/waiting would answer 502 without it); then copy this file to a
-- new timestamped migration and promote it like any other.

set lock_timeout = '5s';

drop function public.parent_child_substitutions(uuid);

reset lock_timeout;
