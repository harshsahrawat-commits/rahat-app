-- Local development seed — the minimum needed to sign in and reach the staff app.
--
-- Runs after the migrations on `supabase start` (first boot) and on
-- `supabase db reset`, against the LOCAL Docker stack only. `supabase db push`
-- ignores seeds unless --include-seed is passed. NEVER pass it: everything here
-- is fake, and the tripwire below aborts if it ever meets a database with data.
--
-- WHY A SEED IS NEEDED AT ALL. Rahat is invite-only
-- (20260806130000_retire_self_provisioning): signing up provisions nothing, so
-- on a fresh local database a new sign-in has no school and lands on /parent.
-- Reaching the staff app takes three things, all created here:
--   1. an auth user (+ its email identity) for the magic link to resolve to
--   2. a school
--   3. a staff row joining the two — lib/supabase/access.ts finds the school by
--      staff.user_id = auth.uid()
--
-- HOW TO SIGN IN LOCALLY
--   1. `npm run dev`, open http://localhost:3000/sign-in
--   2. enter   principal@dev-school.test
--   3. open Mailpit at http://127.0.0.1:54324 and click the link in the email
--   4. you land on http://localhost:3000/dev-school
--
-- The user has NO password on purpose: the app signs in by magic link only. And
-- `.test` is a reserved TLD that can never receive mail, so outside this stack
-- (where Mailpit catches everything) nobody could sign in as this account.
--
-- What never belongs in this file: schema (that is a migration) or real data
-- about a real school, teacher, parent or child.

-- One DO block, so the tripwire and the inserts succeed or fail as a unit.
do $$
declare
  dev_user_id   constant uuid := 'de000000-0000-4000-8000-000000000001';
  dev_school_id constant uuid := 'de000000-0000-4000-8000-0000000000a1';
  dev_email     constant text := 'principal@dev-school.test';
begin
  -- TRIPWIRE. A freshly reset local database has no schools and no users. Any
  -- other database — above all the hosted project — is not ours to seed.
  if exists (select 1 from public.schools) or exists (select 1 from auth.users) then
    raise exception
      'seed.sql refuses to run: this database already has schools or users. '
      'It is only for a freshly reset LOCAL stack (supabase db reset).';
  end if;

  -- 1. The auth user. The four token columns must be '' rather than NULL:
  --    GoTrue scans them into Go strings and errors on NULL.
  insert into auth.users (
    instance_id, id, aud, role, email, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', dev_user_id,
    'authenticated', 'authenticated', dev_email, now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (
    id, user_id, provider, provider_id, identity_data,
    last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), dev_user_id, 'email', dev_user_id::text,
    jsonb_build_object(
      'sub', dev_user_id::text,
      'email', dev_email,
      'email_verified', true,
      'phone_verified', false
    ),
    now(), now(), now()
  );

  -- 2. The school. The slug is the first URL segment: /dev-school
  insert into public.schools (id, slug, name)
  values (dev_school_id, 'dev-school', 'Dev School (local only)');

  -- 3. The membership. Principal, so every surface is reachable. onboarded_at is
  --    left NULL so the first visit shows the onboarding tour, as a new user sees it.
  insert into public.staff (school_id, user_id, role, full_name, email)
  values (dev_school_id, dev_user_id, 'principal', 'Dev Principal', dev_email);
end
$$;
