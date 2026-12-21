-- Reverse of 20261222150000_the_rahat_team_types_its_code_before_the_database_lets_it_in.sql:
-- is_rahat_team() gets back its body from 20261124010000, so the team's own
-- functions answer a member whose sign-in stopped after the password again;
-- the app still asks for the authenticator code on its pages, save buttons
-- and downloads. Nothing is lost: the migration stored nothing.

set lock_timeout = '10s';

create or replace function public.is_rahat_team() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rahat_team_members m
     where m.user_id = (select auth.uid()) and m.ended_at is null
  );
$$;
revoke execute on function public.is_rahat_team() from public, anon;
grant execute on function public.is_rahat_team() to authenticated;
comment on function public.is_rahat_team() is
  'Whether the signed-in person is on the Rahat team today: a row in rahat_team_members that has not ended. Answers for the caller alone. Every function that reaches a case asks it first (docs/adapting-plan.md, section 5.1).';
