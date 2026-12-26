-- Reverse of 20261224030000_each_child_who_gets_on_and_off_the_bus.sql.
--
-- What it loses: every journey, tap, answer and "Not riding" on record, and
-- each school's own choice of the last Class handed over at the stop. Nothing
-- else reads them. stops_i_ride() and my_bus_stops() go back to what
-- 20261223130000 left, and the settings check to what 20261222210000 left.
-- Run it only while no app that calls these functions is deployed.

set lock_timeout = '10s';

create or replace function public.stops_i_ride() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.id
    from public.my_buses_today() m
    join public.bus_route_buses rb on rb.bus_id = m.bus_id and rb.school_id = m.school_id
    join public.bus_stops st on st.route_id = rb.route_id and st.removed_at is null
   where daterange(rb.valid_from, rb.valid_to, '[]') @> (now() at time zone 'Asia/Kolkata')::date;
$$;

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
drop function if exists public.bus_may_collect(uuid, uuid);
drop function if exists public.bus_tap(uuid, jsonb);
drop function if exists public.bus_me(uuid);
drop function if exists public.bus_day_rows(uuid, uuid, text, date);
drop function if exists public.bus_needs_person(uuid, uuid, date);
drop function if exists public.bus_day_list(uuid, uuid, text, date, uuid);
drop function if exists public.bus_standing_on(uuid, date, uuid);
drop function if exists public.bus_standing(uuid);
drop function if exists public.my_bus_routes_today();

drop table if exists public.bus_not_riding;
drop table if exists public.bus_answers;
drop table if exists public.bus_marks;
drop table if exists public.bus_journeys;

delete from public.school_settings where key = 'bus_handover_class';
create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'family_leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 365 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'private_visits_from_age' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 10 and 18 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, and by 20261223200000 with private_visits_from_age.';
