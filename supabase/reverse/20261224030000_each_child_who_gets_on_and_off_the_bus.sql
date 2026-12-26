-- Reverse of 20261224030000_each_child_who_gets_on_and_off_the_bus.sql.
--
-- What it loses: every journey, tap, answer and "Not riding" on record, and
-- each school's own choice of the last Class handed over at the stop. Nothing
-- else reads them. my_bus_stops() goes back to what 20261223130000 left. The
-- list of allowed settings keeps bus_handover_class: it is 20261224080000's.
-- Run it only while no app that calls these functions is deployed.

set lock_timeout = '10s';

create or replace function public.my_bus_stops(p_school uuid)
returns table (bus_id uuid, route_id uuid, route text, stop_id uuid, stop text, to_school time, to_home time)
language sql stable security definer set search_path = '' as $$
  select m.bus_id, r.id, r.name, st.id, st.name, times.to_school, times.to_home
    from public.my_buses_today() m
   cross join (select (now() at time zone 'Asia/Kolkata')::date as today) d
    join public.bus_route_buses rb on rb.bus_id = m.bus_id and rb.school_id = m.school_id
     and daterange(rb.valid_from, rb.valid_to, '[]') @> d.today
    join public.bus_routes r on r.id = rb.route_id and r.removed_at is null
    join public.bus_stops st on st.route_id = r.id and st.removed_at is null
   cross join lateral (
     select max(t.at) filter (where t.trip = 'to_school') as to_school, max(t.at) filter (where t.trip = 'to_home') as to_home
       from public.bus_stop_times t
      where t.stop_id = st.id and daterange(t.valid_from, t.valid_to, '[]') @> d.today
   ) times
   where m.school_id = p_school and (times.to_school is not null or times.to_home is not null)
   order by r.name, times.to_school, times.to_home desc, st.name;
$$;

drop function if exists public.bus_news(uuid, date);
drop function if exists public.child_not_riding(uuid, uuid);
drop function if exists public.child_bus_record(uuid, uuid, date, date);
drop function if exists public.bus_answers_to(uuid);
drop function if exists public.bus_day_children(uuid, date, uuid, text);
drop function if exists public.bus_day(uuid, date);
drop function if exists public.bus_safety(uuid, uuid, text);
drop function if exists public.my_bus_day(uuid);
drop function if exists public.my_bus_journeys(uuid);
drop function if exists public.answer_bus_mark(uuid, text, uuid, boolean, text);
drop function if exists public.take_back_not_riding(uuid, uuid, date, text);
drop function if exists public.say_not_riding(uuid, uuid, date, text[]);
drop function if exists public.bus_ride_begun(uuid, uuid, date, text);
drop function if exists public.bus_not_riding_teller(uuid, uuid);
drop function if exists public.record_bus_taps(uuid, jsonb);
drop function if exists public.bus_may_collect(uuid, uuid, timestamptz);
drop function if exists public.bus_tap(uuid, jsonb);
drop function if exists public.bus_was_not_on(uuid, uuid, uuid, text, boolean);
drop function if exists public.bus_no_tap(uuid, timestamptz, uuid, text, uuid);
drop function if exists public.bus_me(uuid);
drop function if exists public.bus_day_rows(uuid, uuid, text, date);
drop function if exists public.bus_needs_person(uuid, uuid, date);
drop function if exists public.bus_day_list(uuid, uuid, text, date, uuid);
drop function if exists public.bus_standing_on(uuid, date, uuid);
drop function if exists public.bus_standing(uuid);
drop function if exists public.my_bus_routes_today();
drop function if exists public.bus_on_route(uuid, uuid, date, timestamptz);
drop function if exists public.bus_crew_on(uuid, date, timestamptz);

drop table if exists public.bus_not_riding;
drop table if exists public.bus_answers;
drop table if exists public.bus_marks;
drop table if exists public.bus_journeys;

delete from public.school_settings where key = 'bus_handover_class';
