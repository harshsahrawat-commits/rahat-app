-- Reverse of migration 20261101120000_habits_nightly.sql: takes habits'
-- nightly summary out again and leaves the schema as habits' first migration
-- (20261101090000) left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations, so going back from a
-- change is a change someone writes. While Rahat holds no real school's data
-- the owner lets the agents write to the hosted database themselves (29
-- October 2026), and each migration comes with a tested way back. This is
-- that way back for habits' second migration. It is not a migration: it lives
-- outside supabase/migrations, so neither db reset nor db push runs it, and
-- it has no checksum entry.
--
-- WHAT IT LOSES. Each summary's steadiness (habit_summaries.steady). The
-- summaries themselves, the visits and the no-names counts stay, as the first
-- migration's tables. The suggested Quick links, the pre-fill by habit and
-- the tie-break in force are put back (ended by Rahat), since nothing would
-- end them any more; their rows stay as history, as the first migration keeps
-- every change.
--
-- HOW TO USE IT, only if the nightly summary has to come out: deploy
-- application code that no longer calls habits_nightly() first (Rahat's
-- clock, app/api/clock/route.ts); then copy this file to a new timestamped
-- migration and promote it like any other (docs/operations.md, "The reverse
-- of a migration"). It comes out before habits' first migration does.

set lock_timeout = '10s';

update public.habit_arrangement
   set ended_at = now(), ended_by = 'rahat', value = value || '{"ended": "gone"}'::jsonb
 where kind = 'change' and ended_at is null and value ->> 'slot' in ('link', 'prefill', 'order');

drop function public.habits_nightly(date, integer, timestamptz);
drop function public.habits_summarise(uuid, uuid, date);
drop function public.habits_switch_guesses(uuid, uuid, date, jsonb, jsonb);
drop function public.habits_passes(jsonb, boolean);
drop function public.habits_suggest_links(uuid, uuid, date, jsonb, jsonb);
drop function public.habits_guess_scores(uuid, uuid, date, jsonb, jsonb);
drop function public.habits_tally(jsonb, date, integer, integer, integer);
drop function public.habits_link_scores(uuid, uuid, date, jsonb);
drop function public.habits_found(uuid, uuid, date[]);
drop function public.habits_window(uuid, uuid, date);
drop function public.habits_away_day(uuid, date);

alter table public.habit_summaries
  drop constraint habit_summaries_steady_check,
  drop column steady;

reset lock_timeout;
