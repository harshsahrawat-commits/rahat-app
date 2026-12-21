-- Reverse of 20261221200000_only_the_rahat_team_signs_in_with_a_password.sql:
-- check_sign_in() gets back its body from 20261209100000, so the Rahat team
-- still signs in with its password only, and anyone else who gave their own
-- account a password through Supabase's API can sign in with it again (#1022),
-- and the team's authenticator code typed after its password is refused
-- again (#1003): switch the authenticator app off first if it is on.
-- Nothing is lost: the migration stored nothing. The hook stays switched on;
-- the function it names is still there.

set lock_timeout = '10s';

create or replace function public.check_sign_in(event jsonb) returns jsonb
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
comment on function public.check_sign_in(jsonb) is
  'Supabase''s custom access token hook: asked by the sign-in service before it hands out any sign-in pass. An account on the Rahat team today gets one only for a sign-in made with its password or a renewal of one (audit F-106, Harsh, 5 December 2026); any other way answers 403 "Token has expired or is invalid", the status and message a wrong code gets. Everyone else is let through unchanged. Only supabase_auth_admin may run it; it reads rahat_team_members as its owner.';
