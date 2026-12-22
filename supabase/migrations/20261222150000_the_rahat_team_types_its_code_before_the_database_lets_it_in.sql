-- The Rahat team's authenticator code, in the database too (#1003, Harsh,
-- 21 December 2026, option a). Since the pull request before this one, the
-- team's pages, save buttons and downloads open only once a member has typed
-- the six-digit code from the authenticator app after the password: Supabase
-- then marks the sign-in aal2. The team's own functions (case_rows() and the
-- rest, the feedback review, the school rules' team view) still answered a
-- sign-in that stopped after the password, so someone who learned only a
-- member's password could reach a school's case file through Supabase's API.
--
-- is_rahat_team(), which each of those functions asks first, now also asks
-- for the code: it answers yes only when the sign-in's claims say aal2.
-- Nothing else changes: the same list of members, the same callers, the same
-- grants. Safe for the app already deployed: since the pull request before
-- this one, the app decides who is shown the code step from the sign-in's
-- own claims (teamCodeStepDue()) and, for a member whose sign-in began with
-- an emailed code, from the team's list (team_member_name(), unchanged here),
-- never from is_rahat_team(), and asks the code beside it everywhere else.

create or replace function public.is_rahat_team() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (
       select 1 from public.rahat_team_members m
        where m.user_id = (select auth.uid()) and m.ended_at is null
     );
$$;
revoke execute on function public.is_rahat_team() from public, anon;
grant execute on function public.is_rahat_team() to authenticated;
comment on function public.is_rahat_team() is
  'Whether the signed-in person is on the Rahat team today and has typed the authenticator app''s code after the password (the sign-in''s aal claim is aal2; #1003): a row in rahat_team_members that has not ended. Answers for the caller alone. Every function that reaches a case asks it first (docs/adapting-plan.md, section 5.1).';
