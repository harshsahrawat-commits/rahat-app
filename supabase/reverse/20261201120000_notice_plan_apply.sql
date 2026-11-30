-- Reverse of migration 20261201120000_notice_plan_apply.sql: the admin can
-- no longer apply the plan for a leaver's classes, and a moved last day no
-- longer moves what was applied.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every row of notice_plan_changes: the record of which
-- classes, posts and swapped lessons Apply handed over, and what it made.
-- The lessons, teaching assignments and Class teacher posts themselves stay
-- as Apply left them, so nobody's timetable changes; a last day moved after
-- this no longer moves them, and the admin changes them in the timetable.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after reverting the app change.

set lock_timeout = '10s';

drop trigger staff_left_notice_plan_comes_sooner on public.staff;
drop trigger staff_left_a_notice_plan_waits on public.staff;
drop function public.notice_plan_follows_last_day();
drop function public.notice_plan_change_moves(uuid, date, uuid);
drop function public.apply_notice_plan(uuid, jsonb, jsonb);
drop table public.notice_plan_changes;
