-- Only the Rahat team signs in with a password (#1022), and the team's
-- authenticator step after its password gets through (#1003).
--
-- WHY THIS EXISTS. Staff and parents sign in with the six-digit emailed code
-- and have no password: no screen or tool of Rahat's gives them one, and
-- `npm run team:password` refuses any account that is not on the Rahat team
-- (the owner, 24 November 2026). But Supabase's sign-in service lets anyone
-- already signed in give their own account a password through its public API
-- (`secure_password_change` is off, supabase/config.toml), with no check from
-- Rahat. A teacher who knew how could set one on their own account and sign
-- in with it from then on, without the emailed code; so could someone who
-- left the Rahat team, after `team:end` took the team's password away. That
-- opens nobody else's account and nothing the person could not read already,
-- but it breaks the rule that only the team has a password, and a password a
-- person chose can be weaker than a code that lives ten minutes.
--
-- WHAT IT DOES. check_sign_in() (migration 20261209100000) is Supabase's
-- "custom access token" hook: the sign-in service asks it before it hands out
-- any sign-in pass, at the first sign-in and at every renewal. For an account
-- on the Rahat team today nothing changes: only its password opens it. Anyone
-- else now gets no pass for a sign-in made with a password, nor a renewal of
-- one (Supabase keeps "password" in the pass's amr list for the sign-in's
-- whole life), with the status and message Supabase gives a wrong password,
-- 400 "Invalid login credentials", so the team's password page shows its
-- usual "That email and password don't match" and never tells a stranger that
-- an address has an account. The emailed code, its link and everything else
-- reach everyone but the team exactly as before.
--
-- AND THE TEAM'S SECOND STEP. Harsh chose on 21 December 2026 (#1003, option
-- a) that the team types a code from an authenticator app after its password.
-- Supabase hands out a new pass when that code is checked, with the
-- authentication method "totp" and "password" still in its amr list; until
-- now this check refused it to a team member, as anything but the password.
-- It now lets it through when the sign-in began with the password, and so
-- refuses it when it began any other way, for the team and for anyone else.
-- Nothing asks for that code yet (the authenticator app is switched off in
-- supabase/config.toml until #1003's screens), so today it changes nothing.
--
-- A password set through the API is still stored; it just opens nothing. That
-- is the smallest change that keeps the rule, and it needs no trigger on
-- Supabase's own auth.users table.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It replaces the body of one function
-- the sign-in service calls; no table changes, and no screen of Rahat's ever
-- signs a staff member or parent in with a password.
--
-- The reverse is supabase/reverse/20261221230000_only_the_rahat_team_signs_in_with_a_password.sql.

set lock_timeout = '10s';

create or replace function public.check_sign_in(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  -- A sign-in made with a password, a renewal of one, or the authenticator
  -- app's code typed after one (Supabase keeps "password" in the pass's amr
  -- list through both).
  by_password boolean :=
    event ->> 'authentication_method' = 'password'
    or (event ->> 'authentication_method' in ('token_refresh', 'totp')
        and jsonb_path_exists(event, '$.claims.amr[*] ? (@.method == "password")'));
begin
  if exists (
    select 1 from public.rahat_team_members m
     where m.user_id = (event ->> 'user_id')::uuid and m.ended_at is null
  ) then
    -- A Rahat team member: the password only (audit F-106, Harsh, 5 December
    -- 2026), with the answer a wrong or used code gets, as before.
    if by_password then
      return event;
    end if;
    return jsonb_build_object(
      'error', jsonb_build_object('http_code', 403, 'message', 'Token has expired or is invalid')
    );
  end if;
  -- Everyone else: never a password (#1022), with the answer a wrong one gets.
  if by_password then
    return jsonb_build_object(
      'error', jsonb_build_object('http_code', 400, 'message', 'Invalid login credentials')
    );
  end if;
  return event;
end;
$$;
-- create or replace keeps the function's rights (execute for
-- supabase_auth_admin alone, from 20261209100000); said again so the file
-- reads whole.
revoke execute on function public.check_sign_in(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.check_sign_in(jsonb) to supabase_auth_admin;
comment on function public.check_sign_in(jsonb) is
  'Supabase''s custom access token hook: asked by the sign-in service before it hands out any sign-in pass. An account on the Rahat team today gets one only for a sign-in made with its password, a renewal of one or the authenticator app''s code typed after it (audit F-106, Harsh, 5 December 2026; #1003, 21 December 2026); any other way answers 403 "Token has expired or is invalid", the status and message a wrong code gets. Anyone else gets none for a sign-in made with a password, its renewal or a code typed after it (#1022: only the team has a password), answered 400 "Invalid login credentials", as a wrong password is; every other way is let through unchanged. Only supabase_auth_admin may run it; it reads rahat_team_members as its owner.';
