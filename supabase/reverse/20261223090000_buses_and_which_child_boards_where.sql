-- Reverse of migration 20261223090000_buses_and_which_child_boards_where.sql:
-- the school's buses and which child boards where (transport, part 1) come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every school's buses, routes, stops, drivers, marshals and
-- children's places on a bus, and the transport module with every school's
-- switch for it. The ledger's lines about them stay.
--
-- HOW TO USE IT: deploy application code that no longer reads transport
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

drop trigger student_admissions_left_ends_bus on public.student_admissions;
drop function public.student_admissions_left_ends_bus();
drop function public.child_bus(uuid, uuid);
drop function public.take_child_off_bus(uuid, text[], date);
drop function public.place_child_on_bus(uuid, uuid, text[], date);
drop function public.set_bus_crew(uuid, text, uuid, date);
drop function public.bus_crew_of(uuid);
drop table public.bus_places;
drop table public.bus_crew;
drop table public.bus_stops;
drop table public.bus_routes;
drop table public.buses;
drop function public.bus_stops_guard();
drop function public.bus_routes_guard();
drop function public.buses_guard();
drop function public.bus_route_most(uuid, date);
drop function public.stops_i_ride();
drop function public.bus_crew_dated(uuid);
drop function public.children_in_my_section_today();
alter table public.staff_abilities drop constraint staff_abilities_transport_whole_school;
alter table public.staff_kinds drop constraint staff_kinds_transport_whole_school;
drop function public.schools_whose_buses_i_see();
drop function public.schools_i_keep_transport();
drop function public.transport_on(uuid);
delete from public.school_modules where module_key = 'transport';
delete from public.rahat_modules where key = 'transport';
