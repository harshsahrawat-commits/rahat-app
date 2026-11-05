-- "Let Rahat work while I'm gone" (the Rahat bar, database change 2 of 3;
-- docs/agent-plan.md, build order 17): what Rahat's clock needs to run a
-- member of staff's scheduled task on time while they are away, as them,
-- for reads and drafts only.
--
-- WHY THIS EXISTS. Since step 16 a scheduled task runs when its person next
-- opens Rahat ("prepare on arrival", decision 5). Mr Gupta wants "every
-- weekday at 7:30 am, tell me who in 7-B was absent yesterday" waiting when
-- he opens his laptop at 8:05, not started then. With his switch on, the
-- clock runs it at 7:30 under a one-minute pass in his name, so the database
-- answers exactly as for his own screens (the owner chose Rahat's own signing
-- key for the pass, question 1a, 5 November 2026). The pass is made only
-- while he has a live remembered sign-in: a device where he ticked "Remember
-- this device", within its 90 days and not signed out. That keeps the rule
-- the sign-in page already states: Rahat acts for a person only as long as
-- they stay signed in.
--
-- WHAT IT DOES.
--   §1 rahat_remembered_sign_ins: one row per person and remembered
--      session, recorded on the person's next visit after signing in (the
--      sign-in itself happens in the browser, where Rahat's server does not
--      see it). It is live while its 90 days last and its auth.sessions row
--      exists: signing out, and the admin's "sign out everywhere"
--      (auth_end_sessions), delete that row, so no hook is needed.
--   §2 rahat_away_switches: the switch, one per person and school, off by
--      default. It turns itself off when the person's last remembered
--      sign-in ends: the clock skips them at once, and the switch reads off
--      from then on, even after a new sign-in.
--   §3 The person's own: recording this device (rahat_note_remembered_
--      sign_in), reading the switch (rahat_away_state) and setting it
--      (rahat_set_away). Turning it on needs this device to be a live
--      remembered sign-in.
--   §4 The clock's own, for the service role only: the due tasks of people
--      whose switch is on, with a live remembered sign-in, who are still on
--      the school's staff (rahat_away_due).
--   §5 rahat_away_call() and a pg_cron job every five minutes. It posts to
--      /api/clock/tasks only when rahat_away_due finds work, so a 7:30 task
--      runs at about 7:30, and a quiet school costs one cheap query.
--
-- HINTS raised here: rahat_away_staff, rahat_away_device.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two new tables and new functions,
-- which nothing deployed uses. The five-minute job posts only when a switch
-- is on, and no screen turns one on until step 18, so until then it posts
-- nothing (and the deployed app would answer 404, changing nothing).
--
-- REVERSE: supabase/reverse/20261105200000_rahat_while_away.sql.

set lock_timeout = '10s';

-- ─── §1 rahat_remembered_sign_ins ───────────────────────────────────────────

create table public.rahat_remembered_sign_ins (
  user_id uuid not null references auth.users(id) on delete cascade,
  -- The Supabase Auth session (auth.sessions.id): the session_id claim of
  -- the person's access token. Not a foreign key: auth.sessions belongs to
  -- Supabase Auth, and a row whose session is gone is simply not live.
  session_id uuid not null,
  -- When the session began (auth.sessions.created_at), and when its 90
  -- days end (lib/supabase/session-cookies.ts, REMEMBER_DAYS).
  signed_in_at timestamptz not null,
  ends_at timestamptz not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, session_id),
  constraint rahat_remembered_sign_ins_ends_check
    check (ends_at > signed_in_at and ends_at <= signed_in_at + interval '90 days')
);

comment on table public.rahat_remembered_sign_ins is
  'The devices where a person ticked "Remember this device", recorded on their next visit: Rahat''s clock acts for a person while they are away only while one of these is live (within its 90 days, and its Supabase Auth session not signed out). Reached only through the functions of migration 20261105200000.';

alter table public.rahat_remembered_sign_ins enable row level security;
revoke all on public.rahat_remembered_sign_ins from anon, authenticated, service_role;

-- A live remembered sign-in of the person: the one given, or any. Within its
-- 90 days, its auth.sessions row still there and not past its own end.
create or replace function public.rahat_remembered_live(p_user uuid, p_session uuid, p_now timestamptz)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.rahat_remembered_sign_ins r
      join auth.sessions s on s.id = r.session_id and s.user_id = r.user_id
     where r.user_id = p_user
       and (p_session is null or r.session_id = p_session)
       and r.ends_at > p_now
       and (s.not_after is null or s.not_after > p_now)
  );
$$;
revoke execute on function public.rahat_remembered_live(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function public.rahat_remembered_live(uuid, uuid, timestamptz) is
  'Whether a person has a live remembered sign-in (the session given, or any when it is null) at a moment. For the functions of migration 20261105200000 only.';

-- ─── §2 rahat_away_switches ─────────────────────────────────────────────────

create table public.rahat_away_switches (
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- When the person switched "Let Rahat work while I'm gone" on; empty
  -- while it is off.
  on_since timestamptz,
  changed_at timestamptz not null default now(),
  primary key (school_id, user_id)
);

comment on table public.rahat_away_switches is
  'A member of staff''s "Let Rahat work while I''m gone", one per school, off by default: with it on and a live remembered sign-in, Rahat''s clock runs their scheduled tasks on time, for reads and drafts only. Set through rahat_set_away() and read through rahat_away_state().';

alter table public.rahat_away_switches enable row level security;
revoke all on public.rahat_away_switches from anon, authenticated, service_role;

create index rahat_away_switches_user_idx on public.rahat_away_switches (user_id);

-- ─── §3 the person's own ────────────────────────────────────────────────────

-- Records the signed-in person's current session as a remembered sign-in.
-- Rahat's server calls it under the person's own sign-in on a visit from a
-- device whose marker says "remembered" (the step 16 ping), so the session
-- is the one their token names and its start is Supabase Auth's: nothing
-- here is taken from the caller. Their sign-ins that have ended go, and when
-- none was left, the switch went off with the last one. Answers whether this
-- session is recorded (false past its 90 days, or without a session).
create or replace function public.rahat_note_remembered_sign_in() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_session uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  v_started timestamptz;
begin
  if v_user is null or v_session is null then
    return false;
  end if;
  select s.created_at into v_started from auth.sessions s where s.id = v_session and s.user_id = v_user;
  if not found or now() >= v_started + interval '90 days' then
    return false;
  end if;
  delete from public.rahat_remembered_sign_ins r
   where r.user_id = v_user and r.session_id <> v_session
     and not public.rahat_remembered_live(v_user, r.session_id, now());
  if not exists (select 1 from public.rahat_remembered_sign_ins r where r.user_id = v_user) then
    update public.rahat_away_switches w set on_since = null, changed_at = now()
     where w.user_id = v_user and w.on_since is not null;
  end if;
  insert into public.rahat_remembered_sign_ins (user_id, session_id, signed_in_at, ends_at)
  values (v_user, v_session, v_started, v_started + interval '90 days')
  on conflict (user_id, session_id) do update set seen_at = now();
  return true;
end;
$$;
revoke execute on function public.rahat_note_remembered_sign_in() from public, anon;
grant execute on function public.rahat_note_remembered_sign_in() to authenticated;
comment on function public.rahat_note_remembered_sign_in() is
  'Records the signed-in person''s current session as a remembered sign-in (called on a visit from a remembered device), clearing their ended ones; when none was left, their "while I''m gone" switches go off. Answers whether it was recorded.';

-- The signed-in person's switch at one school where they are on the staff:
-- when it went on (empty while off, or while no remembered sign-in of theirs
-- is live), and whether this device is a live remembered sign-in, which
-- turning it on needs. No row for anyone not on the school's staff.
create or replace function public.rahat_away_state(s uuid)
returns table (on_since timestamptz, this_device boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_session uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  if v_user is null or not public.memory_side_open(s, 'staff') then
    return;
  end if;
  return query
    select
      case when public.rahat_remembered_live(v_user, null, now())
        then (select w.on_since from public.rahat_away_switches w where w.school_id = s and w.user_id = v_user)
      end,
      v_session is not null and public.rahat_remembered_live(v_user, v_session, now());
end;
$$;
revoke execute on function public.rahat_away_state(uuid) from public, anon;
grant execute on function public.rahat_away_state(uuid) to authenticated;
comment on function public.rahat_away_state(uuid) is
  'The signed-in member of staff''s "Let Rahat work while I''m gone" at one school: since when it is on (empty while off or without a live remembered sign-in), and whether this device is a live remembered sign-in.';

-- Turns the signed-in person's switch at one school on or off, and answers
-- since when it is on (empty when off). On needs this device to be a live
-- remembered sign-in; turning on a switch that is on keeps its moment.
create or replace function public.rahat_set_away(s uuid, p_on boolean) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_session uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  v_since timestamptz;
begin
  if v_user is null or not public.memory_side_open(s, 'staff') then
    raise exception 'only the school''s staff can let Rahat work while they are gone'
      using errcode = 'insufficient_privilege', hint = 'rahat_away_staff';
  end if;
  if p_on is null then
    raise exception 'say whether to turn it on or off'
      using errcode = 'null_value_not_allowed', hint = 'rahat_away_staff';
  end if;
  if p_on and (v_session is null or not public.rahat_remembered_live(v_user, v_session, now())) then
    raise exception 'Rahat can work while you are gone only from a device where you ticked "Remember this device"'
      using errcode = 'check_violation', hint = 'rahat_away_device';
  end if;
  insert into public.rahat_away_switches as w (school_id, user_id, on_since)
  values (s, v_user, case when p_on then now() end)
  on conflict (school_id, user_id) do update
    set on_since = case when p_on then coalesce(w.on_since, now()) end,
        changed_at = now()
  returning w.on_since into v_since;
  return v_since;
end;
$$;
revoke execute on function public.rahat_set_away(uuid, boolean) from public, anon;
grant execute on function public.rahat_set_away(uuid, boolean) to authenticated;
comment on function public.rahat_set_away(uuid, boolean) is
  'Turns the signed-in member of staff''s "Let Rahat work while I''m gone" on or off at one school; on needs this device to be a live remembered sign-in. Answers since when it is on, or null.';

-- ─── §4 the clock's own ─────────────────────────────────────────────────────

-- The staff-side scheduled tasks due by a moment whose person has the switch
-- on at that school, a live remembered sign-in, and is still on its staff
-- (the rule of is_school_staff, for a person other than the caller), the
-- earliest first. Rahat's server claims each one before it runs it
-- (lib/agent/due.ts), so an arrival and the clock never run one twice.
create or replace function public.rahat_away_due(p_now timestamptz, p_limit integer)
returns table (
  task_id uuid, school_id uuid, user_id uuid, title text, words text,
  weekdays smallint[], on_date date, at_time time, next_run_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.school_id, t.user_id, t.title, t.words, t.weekdays, t.on_date, t.at_time, t.next_run_at
    from public.rahat_scheduled_tasks t
    join public.rahat_away_switches w
      on w.school_id = t.school_id and w.user_id = t.user_id and w.on_since is not null
   where t.side = 'staff'
     and t.stopped_at is null
     and t.next_run_at <= p_now
     and public.rahat_remembered_live(t.user_id, null, p_now)
     and exists (
       select 1 from public.staff st
        where st.user_id = t.user_id and st.school_id = t.school_id
          and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
          and (st.left_on is null or st.left_on >= (p_now at time zone 'Asia/Kolkata')::date)
     )
   order by t.next_run_at, t.id
   limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;
revoke execute on function public.rahat_away_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.rahat_away_due(timestamptz, integer) to service_role;
comment on function public.rahat_away_due(timestamptz, integer) is
  'For Rahat''s clock only: the staff scheduled tasks due by a moment whose person has "Let Rahat work while I''m gone" on at that school, a live remembered sign-in, and is still on its staff; the earliest first, at most p_limit (1 to 20).';

-- ─── §5 the five-minute call ────────────────────────────────────────────────

-- pg_cron runs this as the role that scheduled it. It asks rahat_away_due
-- first, so with nothing due it sends nothing. The address is Vault's
-- rahat_clock_url (the hourly clock's, /api/clock) with /tasks after it, and
-- the bearer secret is the clock's own. It waits up to four and a half
-- minutes for the answer, longer than /api/clock/tasks may run (four).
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

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rahat-away', '*/5 * * * *', 'select public.rahat_away_call()');
  end if;
end;
$$;
