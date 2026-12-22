-- Reverse of migration 20261224050000_where_each_stop_and_the_school_gate_are.sql:
-- the points of the bus stops and the school gate on the map come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Where every stop and school gate is on the map, and the record
-- of who placed or took off each. The stops, their times and the children on
-- them stay as they are.
--
-- HOW TO USE IT: deploy application code that no longer reads the map first;
-- then copy this file to a new timestamped migration and promote it like any
-- other.

set lock_timeout = '10s';

drop function public.put_school_gate_on_map(uuid, numeric, numeric);
drop function public.put_bus_stop_on_map(uuid, numeric, numeric);
drop function public.bus_map_point_put(uuid, uuid, numeric, numeric);
drop table public.bus_map_points;
