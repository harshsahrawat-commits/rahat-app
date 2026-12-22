-- Reverse of migration 20261222190000_every_test_has_its_day.sql: a test may
-- be undated again, as before.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. The days §1 gave the tests that had none stay:
-- nothing recorded which tests they were. Production held no tests when the
-- migration was written, so none there.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

alter table public.assessments alter column conducted_on drop not null;

comment on column public.assessments.conducted_on is null;
