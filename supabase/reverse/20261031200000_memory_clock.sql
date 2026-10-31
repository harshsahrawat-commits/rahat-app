-- Reverse of migration 20261031200000_memory_clock.sql: stops Rahat's hourly
-- call and takes the clock's table and functions out again, leaving the schema
-- as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The clock's run history. Nothing of memory: unsent copies
-- wait for their writer's next save again, and a leaver's diary stays hidden
-- but is no longer removed.
--
-- THE EXTENSIONS. The migration enabled pg_cron and pg_net, which nothing
-- before it used, so this drops them. If a later migration comes to use
-- either, its own reverse must stop this one dropping them. The secrets in
-- Vault (rahat_clock_url, rahat_clock_secret) are not schema and stay; delete
-- them by hand if the clock is gone for good.
--
-- HOW TO USE IT, only if the clock has to come out: deploy application code
-- that no longer serves /api/clock first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- §5: the schedule, then the call.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'rahat-clock') then
      perform cron.unschedule('rahat-clock');
    end if;
  end if;
end;
$$;
drop function public.clock_call();

-- §4 and §3.
drop function public.clock_last_run(uuid);
drop function public.memory_remove_leaver(uuid, uuid);
drop function public.memory_leavers_due();
drop function public.memory_leaver_due(uuid, uuid);
drop function public.memory_copy_recorded(text, uuid, text, text);
drop function public.memory_unsent_copies(integer);

-- §2.
drop table public.clock_runs;

-- §1.
drop extension if exists pg_net;
drop extension if exists pg_cron;
