-- Reverse of 20261223230000_club_choices.sql.
--
-- Takes away the families' choice of clubs with what they chose, and what a
-- club says of itself. The places children were given stay: they are ordinary
-- places in student_group_members.

set lock_timeout = '10s';

drop function if exists public.parent_club_places(uuid);
drop function if exists public.parent_club_choices(uuid);
drop function if exists public.club_round_children(uuid);
drop function if exists public.choose_clubs(uuid, uuid, uuid[]);
drop function if exists public.place_club_children(uuid, jsonb);
drop function if exists public.draw_club_round(uuid);
drop function if exists public.stop_club_round(uuid);
drop function if exists public.move_club_round(uuid, date);
drop function if exists public.club_round_for_admin(uuid);
drop function if exists public.ask_club_choices(uuid, uuid[], date, text, boolean);
drop function if exists public.club_round_turns(uuid);
drop function if exists public.club_round_offers(uuid, uuid);
drop function if exists public.club_round_answers(uuid, uuid);
drop function if exists public.save_club_details(uuid, text, text, integer, uuid[]);

drop table if exists public.club_choice_places;
drop table if exists public.club_choice_answers;
drop table if exists public.club_choice_round_clubs;
drop table if exists public.club_choice_rounds;
drop table if exists public.student_group_classes;

alter table public.student_groups
  drop column if exists all_classes,
  drop column if exists places,
  drop column if exists learns,
  drop column if exists about;
