-- Reverse of migration 20261030140000_school_calendar.sql: takes the school
-- calendar out again and leaves the schema as the migrations before it left
-- it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations, so going back from a
-- change is a change someone writes. While Rahat holds no real school's data
-- the owner lets the agents write to the hosted database themselves (29
-- October 2026), and each migration comes with a tested way back. This is
-- that way back for the calendar. It is not a migration: it lives outside
-- supabase/migrations, so neither db reset nor db push runs it, and it has
-- no checksum entry.
--
-- WHAT IT LOSES. Every session's week, every calendar day and what the admin
-- told people about them, and the record of each uploaded planner page. The
-- pages themselves stay in the school-guides bucket, which the migration
-- did not create; an operator removes them with the secret key if they must
-- go. The ledger's calendar.* lines stay: the ledger is append-only by
-- design.
--
-- HOW TO USE IT, only if the calendar has to come out: deploy application
-- code that no longer reads the calendar first, since its screens need these
-- tables; then copy this file to a new timestamped migration and promote it
-- like any other (docs/operations.md, "The reverse of a migration").

set lock_timeout = '10s';

-- §7 and §6: the functions the migration added, readers first.
drop function public.parent_child_calendar_news(uuid);
drop function public.parent_child_calendar(uuid);
drop function public.announce_calendar_change(uuid, text);
drop function public.record_calendar_file(uuid, uuid);
drop function public.set_exam_marks_due(uuid, date);
drop function public.remove_calendar_day(uuid);
drop function public.save_calendar_days(uuid, jsonb, uuid);
drop function public.remove_calendar_week(uuid);
drop function public.save_calendar_week(uuid, uuid, text);
drop function public.calendar_started(uuid);
drop function public.calendar_session_for_admin(uuid);

-- §4 to §1: the tables, with their rules, guards and indexes, the ones that
-- point at others first; then the guard's function.
drop table public.calendar_announcements;
drop table public.calendar_files;
drop table public.calendar_day_classes;
drop table public.calendar_days;
drop table public.calendar_weeks;
drop function public.calendar_row_guard();

reset lock_timeout;
