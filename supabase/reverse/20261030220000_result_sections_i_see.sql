-- Reverse of migration 20261030220000_result_sections_i_see.sql: drops
-- result_sections_i_see(uuid).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the function only reads. An app that calls
-- it (the Marks page's list of Sections) must be put back first, or the
-- Marks page fails.

set lock_timeout = '10s';

drop function public.result_sections_i_see(uuid);
