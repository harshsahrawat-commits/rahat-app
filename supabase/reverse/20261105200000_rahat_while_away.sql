-- Reverse of migration 20261105200000_rahat_while_away.sql: stops the
-- five-minute call and takes "while I'm gone" out again, leaving the schema
-- as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every person's switch and the record of their remembered
-- sign-ins. Scheduled tasks stay, and run on their person's next visit
-- again (step 16). pg_cron and pg_net stay: the hourly clock
-- (20261031200000) still uses them.
--
-- HOW TO USE IT, only if "while I'm gone" has to come out: deploy
-- application code that no longer calls these functions first; then copy
-- this file to a new timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- §5: the schedule, then the call.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'rahat-away') then
      perform cron.unschedule('rahat-away');
    end if;
  end if;
end;
$$;
drop function public.rahat_away_call();

-- §4 and §3.
drop function public.rahat_away_due(timestamptz, integer);
drop function public.rahat_set_away(uuid, boolean);
drop function public.rahat_away_state(uuid);
drop function public.rahat_note_remembered_sign_in();

-- §2.
drop table public.rahat_away_switches;

-- §1.
drop function public.rahat_remembered_live(uuid, uuid, timestamptz);
drop table public.rahat_remembered_sign_ins;
