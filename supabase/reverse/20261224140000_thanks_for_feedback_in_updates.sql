-- Reverse of 20261224140000_thanks_for_feedback_in_updates.sql: takes out the
-- thank-you on an update in Rahat, with every link the Rahat team made so far.
-- The updates themselves, and the feedback, stay.
drop function if exists public.my_rahat_update_thanks(uuid, text);
drop function if exists public.team_update_feedback(uuid);
drop function if exists public.team_thank_for_update(uuid, uuid);
drop function if exists public.rahat_update_thanks_whom(uuid, uuid);
drop trigger if exists rahat_update_thanks_stay on public.rahat_update_thanks;
drop function if exists public.rahat_thanks_stay();
drop table if exists public.rahat_update_thanks;
