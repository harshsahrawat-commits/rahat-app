-- Reverse of 20261203120000_leaver_day_after_card.sql: the day-after card's
-- four read functions are dropped. It stores nothing, so nothing is lost: the
-- admin and the principal simply stop seeing the cards, and a leaver's page
-- in School set-up no longer lists what still points at them.

set lock_timeout = '10s';

drop function public.leaver_loose_ends(uuid, uuid);
drop function public.leaver_cards(uuid);
drop function public.leaver_cards_on(uuid, date, uuid);
drop function public.leaver_loose_ends_on(uuid, uuid, date);

reset lock_timeout;
