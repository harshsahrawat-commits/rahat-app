-- Reverse of migration 20261101210000_rahat_picks_up_promises.sql: takes out
-- Rahat's reads of notes for promises and the two functions, leaving the
-- schema as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The record of which notes Rahat read, and which promises
-- people said were not promises. The promises Rahat already added stay on
-- each person's list as ordinary promises (source 'rahat' was allowed before
-- this migration), and "Not a promise" no longer takes them off; Done and
-- deleting still work.
--
-- HOW TO USE IT, only if the change has to come out: deploy application code
-- that no longer calls rahat_promise() or not_a_promise() first (saving a
-- note would log a failed read, and "Not a promise" would answer "Couldn't
-- reach Rahat"); then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '5s';

drop function public.not_a_promise(uuid);
drop function public.rahat_promise(text, uuid, text, date, text);
drop table public.rahat_promise_reads;

reset lock_timeout;
