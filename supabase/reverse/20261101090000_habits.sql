-- Reverse of migration 20261101090000_habits.sql: takes habits' four tables
-- and their functions out again, and leaves the schema as the migrations
-- before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations, so going back from a
-- change is a change someone writes. While Rahat holds no real school's data
-- the owner lets the agents write to the hosted database themselves (29
-- October 2026), and each migration comes with a tested way back. This is
-- that way back for habits' first migration. It is not a migration: it lives
-- outside supabase/migrations, so neither db reset nor db push runs it, and
-- it has no checksum entry.
--
-- WHAT IT LOSES. Every recorded visit, every nightly summary, every pin,
-- remembered choice and change with its history, and the no-names counts.
-- Nothing else refers to them.
--
-- HOW TO USE IT, only if habits has to come out: deploy application code that
-- no longer calls these functions or reads these tables first; then copy this
-- file to a new timestamped migration and promote it like any other
-- (docs/operations.md, "The reverse of a migration"). Habits' second
-- migration, once it exists, comes out first, with its own reverse.

set lock_timeout = '10s';

-- §6 and §5: the functions the screens call.
drop function public.start_arranging_again(uuid);
drop function public.forget_everything(uuid);
drop function public.stop_changing_my_screens(uuid);
drop function public.forget_habit(uuid, text);
drop function public.put_it_back(uuid);
drop function public.remove_from_recent(uuid, text, uuid);
drop function public.remember_choice(uuid, text, jsonb);
drop function public.unpin_page(uuid);
drop function public.habits_own_in_force(uuid, text[]);
drop function public.pin_page(uuid, text, text, uuid);
drop function public.record_visit(uuid, text, text, uuid, text);

-- The shared checks.
drop function public.habits_key_check(text);
drop function public.habits_subject_check(uuid, text, uuid);
drop function public.habits_screen_check(text);
drop function public.habits_staff_check(uuid);

-- §4 to §1: the tables, with their rules and indexes.
drop table public.habit_counts;
drop table public.habit_arrangement;
drop table public.habit_summaries;
drop table public.habit_visits;

reset lock_timeout;
