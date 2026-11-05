-- Reverse of migration 20261105220000_rahat_runs_followed_skill.sql: takes
-- the run's "followed its skill" flag out again, leaving the schema as the
-- migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which runs followed their skill. "Your skills" would count
-- every run stamped with a skill's version again, as before issue #599.
--
-- HOW TO USE IT, only if the flag has to come out: deploy application code
-- that no longer reads or writes rahat_runs.followed_skill first; then copy
-- this file to a new timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- §2: the guard as migration 20261104120000 wrote it.
create or replace function public.rahat_runs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.ended_at is not null
     and (new.step_count, new.input_tokens, new.output_tokens, new.cache_read_tokens, new.cache_write_tokens,
          new.cost_usd, new.outcome, new.reason, new.first_text_at, new.ended_at)
         is distinct from
         (old.step_count, old.input_tokens, old.output_tokens, old.cache_read_tokens, old.cache_write_tokens,
          old.cost_usd, old.outcome, old.reason, old.first_text_at, old.ended_at) then
    raise exception 'a finished run is kept as it was (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_run_ended';
  end if;
  if new.step_count < old.step_count or new.input_tokens < old.input_tokens
     or new.output_tokens < old.output_tokens or new.cache_read_tokens < old.cache_read_tokens
     or new.cache_write_tokens < old.cache_write_tokens or new.cost_usd < old.cost_usd then
    raise exception 'a run''s counts only grow (%)', old.id
      using errcode = 'check_violation', hint = 'rahat_run_counts';
  end if;
  return new;
end;
$$;
revoke execute on function public.rahat_runs_guard() from public, anon, authenticated, service_role;

-- §1: the flag, and its grant with it.
alter table public.rahat_runs drop column followed_skill;
