-- Reverse of migration 20261114170000_speech_uses.sql: Rahat no longer keeps
-- a record of the speech it sent to its speech service.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT TAKES AWAY. The speech_uses table and its rows: the seconds and the
-- cost of each piece of speech, by school, person and page. No words or sound
-- were ever kept, so nothing a person said is lost; the cost history is.
--
-- HOW TO USE IT, only if the table has to come out: deploy application code
-- that no longer writes it first (app/api/speech/route.ts, through
-- lib/speech/hear.ts); then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '5s';

drop table public.speech_uses;
