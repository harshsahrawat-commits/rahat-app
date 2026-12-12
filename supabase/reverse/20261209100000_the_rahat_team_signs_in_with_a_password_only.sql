-- Reverse of 20261209100000_the_rahat_team_signs_in_with_a_password_only.sql:
-- check_sign_in() is dropped, so a team account can sign in with the emailed
-- code again, like everyone else. Nothing is lost: the migration stored
-- nothing.
--
-- FIRST switch the hook off: locally `enabled = false` under
-- [auth.hook.custom_access_token] in supabase/config.toml and restart the
-- stack; on hosted, Authentication → Hooks in the dashboard. A hook
-- left on that names a dropped function fails every sign-in.
--
-- If the migration had to let supabase_auth_admin use the schema public
-- (only where everyone could not already), that right stays: nothing tells
-- it apart from one the project had, and it reaches no table or function
-- by itself.

set lock_timeout = '10s';

drop function public.check_sign_in(jsonb);
