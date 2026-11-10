-- Replies Rahat prepares while a member of staff is away (capability 3,
-- R12's second part; the owner's answer 18 of 9 November 2026;
-- docs/communication-plan.md, "Replies prepared while away").
--
-- WHY THIS EXISTS. Since R12's first part, a question that waits for a
-- member of staff's reply gets Rahat's draft of it when they next open
-- Rahat (POST /api/rahat/due, lib/agent/prepare.ts). With "Let Rahat work
-- while I'm gone" on, it should be ready before they come: Sunita Mehta asks
-- about Friday's Hindi test at 7:40, Ritu Sharma opens Rahat at 8:05, and
-- her reply is already drafted. The clock's five-minute job wakes only for
-- scheduled tasks today (rahat_away_due, migration 20261105200000), so it
-- needs a second finder: people with a question waiting on them.
--
-- WHAT IT DOES.
--   §1 rahat_prepared_reply_key(): the request key of a prepared reply, the
--      same uuid lib/agent/prepare.ts makes (preparedReplyKey), so the
--      finder knows which replies were already started. A run keeps its key
--      in rahat_runs.request_key, which is unique.
--   §2 rahat_quiet_at(): whether a moment falls in the school's quiet hours
--      (the setting quiet_hours, 9 pm to 6 am unless the admin changed it),
--      by the rule of lib/agent/schedule.ts, insideQuiet. The clock keeps the
--      quiet hours while people are away, as for their scheduled tasks.
--   §3 rahat_away_prepare_due(): for the clock only, the people with the
--      switch on, a live remembered sign-in and still on the school's staff,
--      outside its quiet hours, who have an open question whose turn is
--      theirs (the asker wrote last; an office question only for the clerk
--      who took it, as lib/requests/prepared.ts picks), whose reply was not
--      started yet and has no waiting reply card of theirs made since its
--      last message. One row per person and school, the newest message first.
--   §4 rahat_away_call() now wakes for either finder.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Three new functions, which nothing
-- deployed calls, and rahat_away_call(), whose only change is the second
-- reason to post. The deployed /api/clock/tasks runs due tasks only: woken
-- for a reply alone it finds no task and runs nothing, so the five-minute
-- job would post again until the new code deploys, a few minutes later.
-- Production has no switch on and no signing key yet (the Rahat bar's step
-- 18b), so there it posts nothing at all.
--
-- REVERSE: supabase/reverse/20261110200000_rahat_prepares_while_away.sql.

set lock_timeout = '10s';

-- ─── §1 the key of a prepared reply ─────────────────────────────────────────

-- keyFrom (lib/agent/due.ts) of "rahat-prepared-reply:<request>:<person>:<the
-- last message's moment as JavaScript writes it>": SHA-256, laid out as a
-- uuid of version 5 and the RFC 4122 variant. JavaScript keeps a moment to
-- the millisecond, and to_char's MS truncates as it does. The tenant suite
-- checks this against the TypeScript (supabase/rls.integration.test.ts).
create or replace function public.rahat_prepared_reply_key(p_request uuid, p_user uuid, p_at timestamptz)
returns uuid
language sql immutable set search_path = '' as $$
  with h as (
    select encode(
      sha256(convert_to(
        'rahat-prepared-reply:' || p_request::text || ':' || p_user::text || ':'
          || to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'UTF8')),
      'hex') as x
  )
  select (
    substr(h.x, 1, 8) || '-' || substr(h.x, 9, 4) || '-5' || substr(h.x, 14, 3) || '-'
      || to_hex((('x' || substr(h.x, 17, 1))::bit(4)::int & 3) | 8) || substr(h.x, 18, 3) || '-'
      || substr(h.x, 21, 12)
  )::uuid
    from h;
$$;
revoke execute on function public.rahat_prepared_reply_key(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function public.rahat_prepared_reply_key(uuid, uuid, timestamptz) is
  'The request key of the reply Rahat prepares on a conversation for a person and its last message: the uuid lib/agent/prepare.ts makes (preparedReplyKey). For rahat_away_prepare_due() only.';

-- ─── §2 the school's quiet hours ────────────────────────────────────────────

create or replace function public.rahat_quiet_at(s uuid, p_now timestamptz)
returns boolean
language sql stable security definer set search_path = '' as $$
  with q as (
    select coalesce(
      (select ss.value from public.school_settings ss where ss.school_id = s and ss.key = 'quiet_hours'),
      '{"from": "21:00", "to": "06:00"}'::jsonb
    ) as v
  ), t as (
    select (q.v ->> 'from')::time as f, (q.v ->> 'to')::time as u,
           date_trunc('minute', (p_now at time zone 'Asia/Kolkata'))::time as at
      from q
  )
  select case when t.f < t.u then t.at >= t.f and t.at < t.u else t.at >= t.f or t.at < t.u end
    from t;
$$;
revoke execute on function public.rahat_quiet_at(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function public.rahat_quiet_at(uuid, timestamptz) is
  'Whether a moment falls in a school''s quiet hours (the setting quiet_hours, 21:00 to 06:00 Indian time unless changed), as lib/agent/schedule.ts reads them. For rahat_away_prepare_due() only.';

-- ─── §3 the clock's second finder ───────────────────────────────────────────

-- The people Rahat may prepare replies for now, one row per person and
-- school, with their newest waiting message, the newest first. Rahat's
-- server prepares a few of each person's under their one-minute pass
-- (lib/agent/away.ts), by the rule of an arrival (lib/agent/prepare.ts),
-- and each run records its key, so the next call finds them no more.
create or replace function public.rahat_away_prepare_due(p_now timestamptz, p_limit integer)
returns table (school_id uuid, user_id uuid, last_message_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select st.school_id, st.user_id, max(r.last_message_at)
    from public.rahat_away_switches w
    join public.staff st on st.user_id = w.user_id and st.school_id = w.school_id
    join public.request_recipients rr
      on rr.school_id = st.school_id and rr.current
     and ((rr.kind = 'staff' and rr.staff_id = st.id) or (rr.kind = 'office' and rr.claimed_by = st.id))
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
   where w.on_since is not null
     and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
     and (st.left_on is null or st.left_on >= (p_now at time zone 'Asia/Kolkata')::date)
     and r.state = 'open'
     and r.kind = 'question'
     and r.last_message_side = 'asker'
     and public.rahat_remembered_live(w.user_id, null, p_now)
     and not public.rahat_quiet_at(st.school_id, p_now)
     and not exists (
       select 1 from public.rahat_runs ru
        where ru.request_key = public.rahat_prepared_reply_key(r.id, w.user_id, r.last_message_at)
     )
     and not exists (
       select 1 from public.rahat_cards c
        where c.school_id = r.school_id and c.user_id = w.user_id and c.side = 'staff'
          and c.tool = 'draft_reply' and c.status = 'waiting' and c.expires_at > p_now
          and c.proposal ->> 'requestId' = r.id::text
          and c.created_at >= r.last_message_at
     )
   group by st.school_id, st.user_id
   order by max(r.last_message_at) desc, st.user_id
   limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;
revoke execute on function public.rahat_away_prepare_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.rahat_away_prepare_due(timestamptz, integer) to service_role;
comment on function public.rahat_away_prepare_due(timestamptz, integer) is
  'For Rahat''s clock only: the members of staff with "Let Rahat work while I''m gone" on, a live remembered sign-in and still on the staff, outside the school''s quiet hours, who have an open question waiting for their reply that Rahat has not prepared yet; one row per person and school, the newest message first, at most p_limit (1 to 20).';

-- ─── §4 the five-minute call wakes for either ───────────────────────────────

create or replace function public.rahat_away_call() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.rahat_away_due(now(), 1))
     and not exists (select 1 from public.rahat_away_prepare_due(now(), 1)) then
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
  'Rahat''s clock for "while I''m gone": when rahat_away_due finds a task due, or rahat_away_prepare_due a reply to prepare, posts to Vault''s rahat_clock_url followed by /tasks, with Vault''s rahat_clock_secret as its bearer token. Called every five minutes by the pg_cron job rahat-away.';
