-- Reverse of migration 20261106210000_rahat_reminders.sql: takes reminders
-- out again, leaving the schema as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every reminder anyone set, with when it shows next. A diary
-- promise is not touched.
--
-- HOW TO USE IT, only if reminders have to come out: deploy application code
-- that no longer reads rahat_reminders or calls its functions first; then
-- copy this file to a new timestamped migration and promote it like any
-- other.

set lock_timeout = '10s';

drop function if exists public.rahat_reminders_upkeep();
drop function if exists public.rahat_take_back_reminder(uuid);
drop function if exists public.rahat_stop_reminder(uuid);
drop function if exists public.rahat_reminder_later(uuid, timestamptz);
drop function if exists public.rahat_reminder_done(uuid);
drop function if exists public.rahat_set_reminder(uuid, uuid, text, timestamptz, text, uuid, uuid);
drop function if exists public.rahat_reminder_next(timestamptz, text, timestamptz);
drop table if exists public.rahat_reminders;
