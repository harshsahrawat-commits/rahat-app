-- Speech uses (Rahat's voice, V2b): one row for each piece of a person's
-- speech that Rahat sent to its speech service, with its seconds and what it
-- cost. Numbers only: never the words and never the sound.
--
-- WHY THIS EXISTS. Voice adds a vendor that bills by the second (Sarvam's
-- Saaras v4, ₹0.49 a minute before GST; the owner's choice of 14 November
-- 2026, docs/voice.md). The voice plan (V2) asks that speech is counted the
-- way decision 11 counts every question Rahat answers (rahat_runs): by school
-- and by person, so the school's cost and the later economics session read it
-- like any other cost. A teacher's speech reaches Sarvam a piece at a time,
-- cut at her pauses in the browser and sent through Rahat's server
-- (app/api/speech/route.ts), so each piece is one row.
--
-- WHO WRITES WHAT. Rahat's server writes a row with the service role, after
-- it has checked who is speaking and that they belong to the school on that
-- side (memory_side_open), and only for a piece Sarvam bills: one it wrote
-- down, or one it answered unreadably or too late (lib/speech/hear.ts), so
-- the count is never below Sarvam's bill. The service role may only add
-- rows. A person reads their
-- own rows while they belong to the school on that side, as with rahat_runs;
-- nobody else reads them, the principal and the admin included, until the
-- economics session decides who sees a school's totals. Nobody changes or
-- removes a row: a school's rows go with the school, and a removed sign-in
-- leaves its numbers with no person attached.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One new table, which nothing deployed
-- uses.
--
-- REVERSE: supabase/reverse/20261114170000_speech_uses.sql.

set lock_timeout = '10s';

create table public.speech_uses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Emptied, and the numbers kept for the school's cost, if the person's
  -- sign-in is ever removed.
  user_id uuid references auth.users(id) on delete set null,
  -- A person who is both staff and a parent speaks on either side.
  side text not null,
  -- The page spoken on, as the browser names it (a path), so cost can be read
  -- by screen; empty when the page did not say.
  place text,
  -- The company and its model. The ids themselves live in lib/ai-models.ts.
  provider text not null,
  model text not null,
  -- The length of the piece sent, which is what Sarvam bills. Rahat sends at
  -- most 25 seconds at once (lib/speech/pieces.ts) and Sarvam takes under 30.
  seconds numeric(6, 2) not null,
  -- Rupees before GST, at the price the server knew when it sent the piece.
  cost_inr numeric(10, 4) not null,
  heard_at timestamptz not null default now(),
  constraint speech_uses_side_check check (side in ('staff', 'parent')),
  constraint speech_uses_place_check check (place is null or (char_length(place) <= 300 and left(place, 1) = '/')),
  constraint speech_uses_provider_check check (provider in ('sarvam')),
  constraint speech_uses_model_check check (model ~ '^[a-z0-9][a-z0-9.:\-]{0,79}$'),
  constraint speech_uses_seconds_check check (seconds > 0 and seconds <= 30),
  constraint speech_uses_cost_check check (cost_inr >= 0)
);

comment on table public.speech_uses is
  'One row for each piece of a person''s speech Rahat sent to its speech service (Rahat''s voice; docs/voice.md): the seconds and the cost, by school, person and page. Numbers only, never the words or the sound. Read only by the person while they belong to the school on that side. Added by Rahat''s server; never changed.';

alter table public.speech_uses enable row level security;
revoke all on public.speech_uses from anon, authenticated, service_role;
grant select on public.speech_uses to authenticated;
grant insert on public.speech_uses to service_role;

create policy speech_uses_own on public.speech_uses
  for select to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, side));

create index speech_uses_owner_idx on public.speech_uses (user_id, school_id, heard_at desc);
create index speech_uses_school_idx on public.speech_uses (school_id, heard_at desc);
