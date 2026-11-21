-- Reverse of migration 20261121150000_recheck_covers_on_closed_days.sql:
-- Rahat stops raising cards for covers on days the calendar closes, and a
-- cover's reasons are the five of 20261115060000_timetable_and_cover.sql
-- again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every card and what became of it. A cover called off
-- because the school was closed stays called off, with the reason
-- "cancelled" (called off by whoever arranges cover), which is what it was
-- before this migration gave it its own.
--
-- HOW TO USE IT: deploy application code that no longer reads recheck_cards,
-- calls answer_recheck() or recheck_all(), or writes school_closed first;
-- then copy this file to a new timestamped migration and promote it like any
-- other.

set lock_timeout = '10s';

drop trigger calendar_weeks_recheck_covers on public.calendar_weeks;
drop trigger calendar_day_classes_recheck_covers on public.calendar_day_classes;
drop trigger calendar_days_recheck_covers on public.calendar_days;
drop trigger calendar_weeks_recheck_mark on public.calendar_weeks;
drop trigger calendar_day_classes_recheck_mark on public.calendar_day_classes;
drop trigger calendar_days_recheck_mark on public.calendar_days;

drop function public.recheck_all();
drop function public.answer_recheck(uuid, text);
drop function public.calendar_recheck_covers();
drop function public.recheck_covers(uuid);

drop table public.recheck_cards;
drop function public.arranges_for_cover(uuid);

drop function public.calendar_closes_lesson(uuid, date);
drop function public.class_open_on(uuid, uuid, date);

update public.substitutions set cancelled_why = 'cancelled' where cancelled_why = 'school_closed';
alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled'));
