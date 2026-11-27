-- Reverse of migration 20261127200000_case_nightly_run.sql: the nightly run
-- of a school's onboarding (capability 6, A6 part 1) comes out. The pg_cron
-- job, the six functions, the run's own record and the question's "look
-- closely" go, and case_nights' comment is as A1 left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every row of case_night_runs (each night as it was sent,
-- where it stood and what it cost), and the "look closely" line of every
-- question the nights wrote (case_questions.unsure). What the nights saved
-- into the case stays: the nights' briefs, their findings and sorting, the
-- contradictions and the questions are ordinary rows of A1's tables. The
-- case page's "Last night" reads case_night_status() (A6 part 2): revert that
-- page first, or it fails to load for the team.
--
-- HOW TO USE IT: deploy application code that no longer serves
-- /api/clock/night first; then copy this file to a new timestamped migration
-- and promote it like any other.

set lock_timeout = '10s';

-- The schedule, then the call.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'rahat-night') then
      perform cron.unschedule('rahat-night');
    end if;
  end if;
end;
$$;
drop function public.case_night_call();

-- The team's view of the nights, the saver and its helper, the readers.
drop function public.case_night_status(uuid);
drop function public.case_night_save(uuid, jsonb, jsonb, text, integer, integer, boolean);
drop function public.case_night_ref(jsonb, uuid[], uuid);
drop function public.case_night_read(uuid);
drop function public.case_night_cases();

-- The question's "look closely", and case_nights' comment as A1 left it.
alter table public.case_questions drop column unsure;
comment on table public.case_nights is
  'Each night''s notes on a case (docs/adapting-plan.md, section 5.3): one row for a night, with the brief Rahat leaves the owner for the morning and what the night''s thinking used. The record of the run itself comes with the nightly run (A6). Read and written only through the Rahat team''s functions.';

-- The run's own record.
drop table public.case_night_runs;
