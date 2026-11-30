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
-- A substitution called off for the plan reads "changed" afterwards, or
-- "lesson_ended" when nobody in particular called it off.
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
-- A substitution called off for the plan keeps its reason as the closest the
-- older list has: the class's lesson changed hands.
update public.substitutions set cancelled_why = 'lesson_ended' where cancelled_why = 'notice_plan' and cancelled_by is null;
update public.substitutions set cancelled_why = 'changed' where cancelled_why = 'notice_plan';
alter table public.substitutions drop constraint substitutions_cancelled_check;
alter table public.substitutions add constraint substitutions_cancelled_check check (
  (cancelled_at is null) = (cancelled_why is null)
  and (cancelled_at is not null or cancelled_by is null)
  and (cancelled_at is null or cancelled_by is not null or cancelled_why = 'lesson_ended')
);
alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed', 'plan_applied', 'plan_ended'));
