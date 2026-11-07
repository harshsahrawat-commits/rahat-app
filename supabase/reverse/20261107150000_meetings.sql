-- Reverse of migration 20261107150000_meetings.sql: takes meetings and
-- classes out again, leaving the schema as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every meeting and class anyone set up, whom it invited, its
-- cancelled days and every "I can't come". Reminders, promises, scheduled
-- tasks and notices are not touched.
--
-- HOW TO USE IT, only if meetings have to come out: deploy application code
-- that no longer calls these functions first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop function if exists public.meeting_reach(uuid, jsonb);
drop function if exists public.meeting_audiences(uuid);
drop function if exists public.parent_meetings();
drop function if exists public.staff_meetings(uuid);
drop function if exists public.answer_meeting(uuid, date, boolean, uuid);
drop function if exists public.cancel_meeting_day(uuid, date);
drop function if exists public.cancel_meeting(uuid);
drop function if exists public.change_meeting(uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb);
drop function if exists public.add_meeting(uuid, uuid, text, date, time, integer, smallint[], date, text, text, text, jsonb, uuid);
drop function if exists public.meeting_of_mine(uuid);
drop function if exists public.meeting_fields_checked(text, date, time, integer, smallint[], date, text, text, text);
drop function if exists public.meeting_invites_checked(uuid, jsonb, uuid);
drop function if exists public.meeting_invite_label(uuid, text, uuid[], uuid);
drop function if exists public.meeting_reaches_child(uuid, uuid, uuid);
drop function if exists public.meeting_reaches_staff(uuid, uuid, uuid);
drop function if exists public.meeting_falls_on(date, smallint[], date, date);
drop table if exists public.meeting_cant_come;
drop table if exists public.meeting_days_off;
drop table if exists public.meeting_invites;
drop table if exists public.meetings;

reset lock_timeout;
