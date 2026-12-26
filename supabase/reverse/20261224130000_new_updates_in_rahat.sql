-- Reverse of 20261224130000_new_updates_in_rahat.sql: takes out the Rahat
-- team's updates for a school, with every update released so far.
drop function if exists public.my_rahat_updates(uuid, text);
drop function if exists public.team_rahat_updates(uuid);
drop function if exists public.team_release_update(uuid, text, text, text, text, uuid);
drop trigger if exists rahat_updates_stay on public.rahat_updates;
drop function if exists public.rahat_update_stays();
drop table if exists public.rahat_updates;
