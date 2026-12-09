-- The Rahat team signs in with its password only (audit F-106, decided by
-- Harsh on 5 December 2026: "Password only: a team member who forgets the
-- password is locked out until Rahat resets it with the team command").
--
-- WHY THIS EXISTS. A team account reads every school's onboarding case file
-- (20261124010000). Until now it could sign in with its password or with
-- the six-digit code emailed to it, like everyone else. The code is asked
-- for and checked by Supabase's sign-in service straight from the browser
-- (components/auth/AuthForm.tsx), so Rahat's own pages cannot refuse it:
-- someone who got into a team member's email could ask Supabase for a code,
-- read it there and be signed in as the team, and with that sign-in even set
-- a new password on the account (#1022). Only Supabase's sign-in service
-- itself can turn such a sign-in away.
--
-- WHAT IT DOES. check_sign_in() is Supabase's "custom access token" hook
-- (supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook): the
-- sign-in service calls it, as its own role supabase_auth_admin, just before
-- it hands out any sign-in pass, at the first sign-in and at every renewal
-- (every 15 minutes, jwt_expiry). For an account on the Rahat team today it
-- lets a pass out only when the sign-in was made with the password, or is a
-- renewal of one that was (Supabase keeps "password" in the pass's amr list
-- for the sign-in's whole life). The emailed code, the link in that email,
-- the reset-password link, a change of address or any other way is refused
-- with the status and message Supabase gives a wrong or used code, 403
-- "Token has expired or is invalid", so the page shows its usual sentence
-- and nothing on it tells the person the address belongs to the team. (The
-- raw answer's error_code reads "unknown", not "otp_expired": a hook can set
-- only the status and the message.) Everyone else,
-- including someone who has left the team (who may later work at a school,
-- rahat_team_account_guard()), gets their pass exactly as Supabase made it.
--
-- SWITCHING IT ON. Locally supabase/config.toml does
-- ([auth.hook.custom_access_token]). Hosted does not read that file: the
-- owner switches the hook on in the dashboard AFTER this migration is live,
-- never before, because a hook that names a function which does not exist
-- fails every sign-in (docs/operations.md, "The Rahat team's accounts").
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds one function that nothing
-- calls until the hook is switched on, and changes no table.
--
-- The reverse is supabase/reverse/20261209100000_the_rahat_team_signs_in_with_a_password_only.sql.

set lock_timeout = '10s';

create function public.check_sign_in(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  -- Anyone not on the Rahat team today: the pass as Supabase made it.
  if not exists (
    select 1 from public.rahat_team_members m
     where m.user_id = (event ->> 'user_id')::uuid and m.ended_at is null
  ) then
    return event;
  end if;
  -- A team member: a sign-in made with the password, or its renewal.
  if event ->> 'authentication_method' = 'password'
     or (event ->> 'authentication_method' = 'token_refresh'
         and jsonb_path_exists(event, '$.claims.amr[*] ? (@.method == "password")')) then
    return event;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'Token has expired or is invalid')
  );
end;
$$;
revoke execute on function public.check_sign_in(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.check_sign_in(jsonb) to supabase_auth_admin;
-- The sign-in service must be able to reach the function's schema. Everyone
-- may use public on the local stack (Postgres's own default, which hosted
-- shares as far as anyone has read), so this grants nothing there and the
-- reverse stays exact; it is here in case a project lacks it, as Supabase's
-- hook guide warns some do.
do $$
begin
  if not has_schema_privilege('supabase_auth_admin', 'public', 'usage') then
    grant usage on schema public to supabase_auth_admin;
  end if;
end
$$;
comment on function public.check_sign_in(jsonb) is
  'Supabase''s custom access token hook: asked by the sign-in service before it hands out any sign-in pass. An account on the Rahat team today gets one only for a sign-in made with its password or a renewal of one (audit F-106, Harsh, 5 December 2026); any other way answers 403 "Token has expired or is invalid", the status and message a wrong code gets. Everyone else is let through unchanged. Only supabase_auth_admin may run it; it reads rahat_team_members as its owner.';
