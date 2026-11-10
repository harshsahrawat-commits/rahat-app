-- Reverse of migration 20261110200000_rahat_prepares_while_away.sql: puts
-- back rahat_away_call() as 20261105200000 made it, waking for due tasks
-- only, and drops rahat_away_prepare_due(), rahat_quiet_at() and
-- rahat_prepared_reply_key().
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing kept: the replies Rahat already prepared stay as
-- the person's cards and runs, and are prepared again only on their next
-- visit (R12's first part).
--
-- HOW TO USE IT, only if preparing while away has to come out: deploy
-- application code that no longer calls rahat_away_prepare_due first; then
-- copy this file to a new timestamped migration and promote it like any
-- other.

set lock_timeout = '10s';

-- As 20261105200000 made it.
create or replace function public.rahat_away_call() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.rahat_away_due(now(), 1)) then
    return null;
  end if;
  select ds.decrypted_secret into v_url from vault.decrypted_secrets ds where ds.name = 'rahat_clock_url';
  select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'rahat_clock_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/tasks',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 270000
  );
end;
$$;
revoke execute on function public.rahat_away_call() from public, anon, authenticated, service_role;
comment on function public.rahat_away_call() is
  'Rahat''s clock for "while I''m gone": when rahat_away_due finds a task due, posts to Vault''s rahat_clock_url followed by /tasks, with Vault''s rahat_clock_secret as its bearer token. Called every five minutes by the pg_cron job rahat-away.';

drop function public.rahat_away_prepare_due(timestamptz, integer);
drop function public.rahat_quiet_at(uuid, timestamptz);
drop function public.rahat_prepared_reply_key(uuid, uuid, timestamptz);
