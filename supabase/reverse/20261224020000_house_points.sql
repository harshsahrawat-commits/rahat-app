-- The way back from 20261224020000_house_points.sql: drops the four functions
-- the screens call, the sum behind them, and house_points with what the admin
-- wrote in it (made-up data: production has no schools). Revert the app's
-- House points page first (app/[school]/admin/clubs/points), or it shows an
-- error.

set lock_timeout = '10s';

drop function public.parent_child_house_points(uuid);
drop function public.house_points_totals(uuid);
drop function public.take_back_house_points(uuid);
drop function public.give_house_points(uuid, jsonb, uuid, text, date);
drop function public.house_points_this_year(uuid);
drop table public.house_points;
