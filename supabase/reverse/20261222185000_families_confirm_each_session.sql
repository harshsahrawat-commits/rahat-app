-- Reverse of 20261222185000_families_confirm_each_session.sql: drops the
-- family's confirmations, the school's asks and checks, and their functions.
-- Nothing older reads them.

set lock_timeout = '10s';

drop function public.families_not_confirmed(uuid);
drop function public.child_detail_checks(uuid);
drop function public.child_details_confirmation(uuid);
drop function public.family_confirm_reader(uuid);
drop function public.ask_family_to_check(uuid, text, text);
drop function public.ask_families_to_confirm(uuid[], text);
drop function public.family_ask_name(uuid);
drop function public.family_confirm_details(uuid, uuid, timestamptz);
drop function public.family_detail_check_open(uuid, text, timestamptz);
drop function public.family_confirm_state(uuid);
drop function public.family_last_asked(uuid);
drop function public.family_word_counts(uuid, uuid);
drop function public.family_session_since(uuid);
drop table public.family_detail_checks;
drop table public.family_confirm_asks;
drop table public.family_confirmations;
