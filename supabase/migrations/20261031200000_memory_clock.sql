-- Rahat's clock, first used by memory: one scheduled call each hour to one
-- Rahat address, which sends memory's unsent copies to Supermemory and, on
-- the seventh day after a member of staff's last day, removes their diary at
-- that school for good (docs/memory-plan.md, decision 3; docs/build-plan.md,
-- section 4.2, "The clock").
--
-- WHY THIS EXISTS. A copy is sent after the person has seen "Saved", and a
-- failed send is sent again only on that person's next write; someone who
-- never writes again would leave it unsent for ever. And a leaver's diary is
-- hidden from the day after their last day (memory_side_open), but nothing
-- removed it. Both need something that runs when nobody is using Rahat.
--
-- WHAT IT DOES.
--   §1 pg_cron and pg_net, where this Postgres has them: Supabase, hosted and
--      on the local stack. The plain Postgres the tenant-isolation suite runs
--      on has neither, so there the schedule (§5) is left out and everything
--      else is tested.
--   §2 clock_runs: one row per run, with counts only; the heartbeat.
--   §3 What the clock reads and writes for memory, for service_role only:
--      the unsent copies (memory_unsent_copies), recording what Supermemory
--      answered (memory_copy_recorded), the leavers whose diary is due
--      (memory_leavers_due) and removing one (memory_remove_leaver). Each
--      checks its own rule rather than trusting the caller.
--   §4 clock_last_run(): when the clock last ran, for a school's admin.
--   §5 clock_call() and the hourly schedule. The address and the secret are
--      read from Supabase Vault (rahat_clock_url, rahat_clock_secret) at call
--      time, never written in a file; while either is missing the call does
--      nothing (docs/operations.md, "Rahat's clock").
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It only adds; nothing deployed calls
-- these functions, and the hourly call reaches an address the deployed app
-- does not have until the route ships, which answers 404 and changes nothing.
--
-- REVERSE: supabase/reverse/20261031200000_memory_clock.sql.

set lock_timeout = '10s';

-- ─── §1 the extensions ──────────────────────────────────────────────────────

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
  end if;
end;
$$;

-- ─── §2 clock_runs: the heartbeat ───────────────────────────────────────────

create table public.clock_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text,
  -- Counts only: never a name, a word of a note or an id of a person.
  summary jsonb not null default '{}'::jsonb,
  constraint clock_runs_outcome_check check (outcome is null or outcome in ('ok', 'partial', 'failed')),
  constraint clock_runs_finished_check check ((finished_at is null) = (outcome is null)),
  constraint clock_runs_summary_check check (jsonb_typeof(summary) = 'object')
);
create index clock_runs_started_idx on public.clock_runs (started_at desc);
comment on table public.clock_runs is
  'One row per run of Rahat''s clock (/api/clock, called hourly by pg_cron): when it started and finished, how it went, and counts of what it did. The heartbeat the admin''s set-up gaps read through clock_last_run().';

alter table public.clock_runs enable row level security;
revoke all on public.clock_runs from anon, authenticated, service_role;
grant select, insert on public.clock_runs to service_role;
grant update (finished_at, outcome, summary) on public.clock_runs to service_role;

-- ─── §3 the clock's work for memory ─────────────────────────────────────────

-- Versions whose copy is waiting or failed, oldest first, from both tables,
-- noted at least five minutes ago so a send still running after a save is
-- left to finish. Each row as JSON, for the copy's documentFor().
create or replace function public.memory_unsent_copies(p_limit integer default 200)
returns table (rahat_table text, entry jsonb)
language sql stable security definer set search_path = '' as $$
  select u.rahat_table, u.entry
  from (
    select 'personal_memory'::text as rahat_table, to_jsonb(m) - 'request_key' as entry, m.noted_at
    from public.personal_memory m
    where m.copy_state in ('waiting', 'failed') and m.noted_at < now() - interval '5 minutes'
    union all
    select 'record_notes'::text, to_jsonb(n) - 'request_key', n.noted_at
    from public.record_notes n
    where n.copy_state in ('waiting', 'failed') and n.noted_at < now() - interval '5 minutes'
  ) u
  order by u.noted_at, u.entry ->> 'id'
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
revoke execute on function public.memory_unsent_copies(integer) from public, anon, authenticated;
grant execute on function public.memory_unsent_copies(integer) to service_role;
comment on function public.memory_unsent_copies(integer) is
  'For Rahat''s clock only: diary and on-record versions whose Supermemory copy is waiting or failed, noted at least five minutes ago, oldest first, at most 500.';

-- Records what Supermemory answered for one version. False when the version
-- is gone (deleted while it was being sent), so the clock removes the copy.
create or replace function public.memory_copy_recorded(
  p_table text, p_entry uuid, p_state text, p_document_id text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_state is null or p_state not in ('sent', 'failed')
     or (p_state = 'sent') <> (p_document_id is not null) then
    raise exception 'a copy is sent with its document, or failed'
      using errcode = 'check_violation', hint = 'memory_copy';
  end if;
  if p_table = 'personal_memory' then
    update public.personal_memory m
       set copy_state = p_state, copy_document_id = coalesce(p_document_id, m.copy_document_id), copy_at = now()
     where m.id = p_entry;
  elsif p_table = 'record_notes' then
    update public.record_notes n
       set copy_state = p_state, copy_document_id = coalesce(p_document_id, n.copy_document_id), copy_at = now()
     where n.id = p_entry;
  else
    raise exception 'memory has no table %', p_table using errcode = 'check_violation', hint = 'memory_copy';
  end if;
  return found;
end;
$$;
revoke execute on function public.memory_copy_recorded(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.memory_copy_recorded(text, uuid, text, text) to service_role;
comment on function public.memory_copy_recorded(text, uuid, text, text) is
  'For Rahat''s clock only: records a version''s copy as sent (with its document id) or failed. False when the version no longer exists.';

-- A member of staff's diary at a school is due for removal on the seventh
-- day after their last day there (decision 3): hidden from the day after,
-- removed from left_on + 7, in between kept so the admin can move a wrong
-- leaving date and bring it back. "Today" is India's.
create or replace function public.memory_leaver_due(s uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.school_id = s and st.user_id = p_user
      and st.left_on is not null
      and st.left_on + 7 <= (now() at time zone 'Asia/Kolkata')::date
  );
$$;
revoke execute on function public.memory_leaver_due(uuid, uuid) from public, anon, authenticated, service_role;
comment on function public.memory_leaver_due(uuid, uuid) is
  'Whether a member of staff''s diary at a school is due for removal: their last day there was seven or more days ago, in India.';

create or replace function public.memory_leavers_due()
returns table (school_id uuid, owner_user_id uuid, entries integer)
language sql stable security definer set search_path = '' as $$
  select m.school_id, m.owner_user_id, count(*)::integer
  from public.personal_memory m
  where m.side = 'staff' and public.memory_leaver_due(m.school_id, m.owner_user_id)
  group by m.school_id, m.owner_user_id
  order by m.school_id, m.owner_user_id;
$$;
revoke execute on function public.memory_leavers_due() from public, anon, authenticated;
grant execute on function public.memory_leavers_due() to service_role;
comment on function public.memory_leavers_due() is
  'For Rahat''s clock only: the members of staff whose diary at a school is due for removal (memory_leaver_due), with how many versions it holds.';

-- Removes one leaver's staff-side diary at one school, every version, after
-- checking again that it is due. Their notes on record stay: the shared file
-- belongs to the school.
create or replace function public.memory_remove_leaver(s uuid, p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_removed integer;
begin
  if not public.memory_leaver_due(s, p_user) then
    raise exception 'this diary is not due for removal'
      using errcode = 'insufficient_privilege', hint = 'memory_not_due';
  end if;
  delete from public.personal_memory m
   where m.school_id = s and m.owner_user_id = p_user and m.side = 'staff';
  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;
revoke execute on function public.memory_remove_leaver(uuid, uuid) from public, anon, authenticated;
grant execute on function public.memory_remove_leaver(uuid, uuid) to service_role;
comment on function public.memory_remove_leaver(uuid, uuid) is
  'For Rahat''s clock only: removes a leaver''s staff-side diary at one school for good, once memory_leaver_due says so, and answers how many versions went. Their copies are removed with their Supermemory namespace first.';

-- ─── §4 the heartbeat, for the admin ────────────────────────────────────────

create or replace function public.clock_last_run(s uuid)
returns table (last_ok_at timestamptz, last_run_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select
    (select max(r.finished_at) from public.clock_runs r where r.outcome = 'ok'),
    (select max(r.started_at) from public.clock_runs r)
  where public.is_admin(s);
$$;
revoke execute on function public.clock_last_run(uuid) from public, anon;
grant execute on function public.clock_last_run(uuid) to authenticated;
comment on function public.clock_last_run(uuid) is
  'For a school''s admin: when Rahat''s clock last finished a run without trouble, and when it last started one. No row for anyone else.';

-- ─── §5 the hourly call ─────────────────────────────────────────────────────

-- pg_cron runs this as the role that scheduled it. The address and the
-- secret come from Vault at call time; while either is missing it does
-- nothing. pg_net sends the request in the background and keeps the answer in
-- net._http_response for a few hours. It waits up to four minutes for the
-- answer, longer than /api/clock may run (three), so a slow run is still heard.
create or replace function public.clock_call() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select ds.decrypted_secret into v_url from vault.decrypted_secrets ds where ds.name = 'rahat_clock_url';
  select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'rahat_clock_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 240000
  );
end;
$$;
revoke execute on function public.clock_call() from public, anon, authenticated, service_role;
comment on function public.clock_call() is
  'Rahat''s clock: posts to the address in Vault''s rahat_clock_url with Vault''s rahat_clock_secret as its bearer token, when both are set. Called hourly by the pg_cron job rahat-clock.';

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rahat-clock', '7 * * * *', 'select public.clock_call()');
  end if;
end;
$$;
