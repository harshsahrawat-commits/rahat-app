-- Where each bus stop and the school gate are on the map (the owner, 22
-- December 2026; docs/transport.md, "Where a stop is").
--
-- WHY. A stop has a name and its times, and "Sector 21 market" does not say
-- which corner. The driver's route on a map, "Directions" to the next stop and
-- the routes Rahat suggests all start from a point for each stop and one for
-- the gate. This step holds those points. It asks no outside service for
-- anything, and it holds no child, no address and no home.
--
-- WHO PUTS A POINT THERE. Whoever keeps transport, for any stop and the gate.
-- And the marshal of the bus that runs the stop today, standing at it, but only
-- while the stop has no point yet: once it has one, a tap in the wrong place
-- never moves what the school already checked. The driver places none, because
-- the driver's hands are on the wheel.
--
-- WHO READS IT. Where children wait each morning is read by fewer people than
-- the list of stops: whoever keeps transport, the principal, and the driver
-- and marshal of the bus that runs the stop today, for their own stops alone
-- (the owner, 5 December 2026, audit F-042: only their own bus). The gate is
-- read by every colleague. No family, no other school, nobody signed out.
--
-- IT IS ITS OWN LOG. A point is never changed. Another one takes its place and
-- the old one stays with who put it there, who took it off and when. Moving a
-- point puts right where the stop is drawn, and tells no family. A stop that
-- really moves is another stop, and its children are placed there, which does.
--
-- HINTS raised here, put into words by the screens: transport_not_yours,
-- transport_removed, bus_map_point, bus_stop_on_map.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: one new table and three new functions
-- that app never uses. No existing table, function or rule changes.
--
-- REVERSE: supabase/reverse/20261224050000_where_each_stop_and_the_school_gate_are.sql.

set lock_timeout = '10s';

-- ─── §1 the points ──────────────────────────────────────────────────────────

create table public.bus_map_points (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  stop_id uuid,
  latitude numeric(8, 6) not null,
  longitude numeric(9, 6) not null,
  placed_by uuid,
  placed_at timestamptz not null default clock_timestamp(),
  taken_off_by uuid,
  taken_off_at timestamptz,
  foreign key (stop_id, school_id) references public.bus_stops(id, school_id) on delete cascade,
  foreign key (placed_by, school_id) references public.staff(id, school_id) on delete set null (placed_by),
  foreign key (taken_off_by, school_id) references public.staff(id, school_id) on delete set null (taken_off_by),
  constraint bus_map_points_latitude_check check (latitude between -90 and 90),
  constraint bus_map_points_longitude_check check (longitude between -180 and 180),
  constraint bus_map_points_taken_off_check check (
    case when taken_off_at is null then taken_off_by is null else taken_off_at >= placed_at end)
);
create index bus_map_points_school_idx on public.bus_map_points (school_id);
create index bus_map_points_stop_idx on public.bus_map_points (stop_id, school_id);
create index bus_map_points_placed_by_idx on public.bus_map_points (placed_by, school_id);
create index bus_map_points_taken_off_by_idx on public.bus_map_points (taken_off_by, school_id);
create unique index bus_map_points_one_for_a_stop on public.bus_map_points (stop_id)
  where taken_off_at is null and stop_id is not null;
create unique index bus_map_points_one_gate on public.bus_map_points (school_id)
  where taken_off_at is null and stop_id is null;
comment on table public.bus_map_points is
  'Where a bus stop is on the map, or the school gate when stop_id is empty (docs/transport.md). The point in use has no taken_off_at; the ones before it stay, with who placed and who took off each. Written only by put_bus_stop_on_map() and put_school_gate_on_map(), never changed or deleted.';

-- ─── §2 putting a stop or the gate on the map ───────────────────────────────

-- The point given takes the place of the one in use, or nothing does when both
-- numbers are empty. The point it already has, given again, writes nothing, so
-- the first to place it stays on record. Six decimals are about 10 cm. The
-- moments are the clock's, not the transaction's: one that began first may have
-- waited for its turn behind the other. The caller has checked access and
-- waited its turn. Callable by no one.
create or replace function public.bus_map_point_put(p_school uuid, p_stop uuid, p_latitude numeric, p_longitude numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_latitude numeric := round(p_latitude, 6);
  v_longitude numeric := round(p_longitude, 6);
begin
  if (p_latitude is null) <> (p_longitude is null)
     or v_latitude not between -90 and 90 or v_longitude not between -180 and 180 then
    raise exception 'that is not a point on the map'
      using errcode = 'check_violation', hint = 'bus_map_point';
  end if;
  update public.bus_map_points
     set taken_off_at = greatest(clock_timestamp(), placed_at), taken_off_by = v_me
   where school_id = p_school and stop_id is not distinct from p_stop and taken_off_at is null
     and (latitude, longitude) is distinct from (v_latitude, v_longitude);
  if v_latitude is not null and not exists (
    select 1 from public.bus_map_points
     where school_id = p_school and stop_id is not distinct from p_stop and taken_off_at is null
  ) then
    insert into public.bus_map_points (school_id, stop_id, latitude, longitude, placed_by)
    values (p_school, p_stop, v_latitude, v_longitude, v_me);
  end if;
end;
$$;
revoke execute on function public.bus_map_point_put(uuid, uuid, numeric, numeric) from public, anon, authenticated, service_role;

create or replace function public.put_bus_stop_on_map(p_stop uuid, p_latitude numeric, p_longitude numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_removed timestamptz;
  v_marshal boolean;
begin
  select st.school_id into v_school from public.bus_stops st where st.id = p_stop;
  -- One person has one job on one bus on any day, so a marshal today who rides
  -- the stop today is the marshal of the bus that runs it.
  v_marshal := p_stop in (select public.stops_i_ride()) and exists (
    select 1 from public.bus_crew_dated(v_school) c
     where c.staff_id = public.my_staff_id(v_school) and c.job = 'marshal'
       and c.valid_from <= v_today and (c.valid_to is null or c.valid_to >= v_today)
  ) and v_school not in (select public.schools_i_keep_transport());
  if v_marshal is not true then
    perform public.bus_keeper_check(v_school);
  end if;
  perform public.bus_one_at_a_time(v_school);
  select st.removed_at into v_removed from public.bus_stops st where st.id = p_stop;
  if v_removed is not null then
    raise exception 'this stop was removed (stop %)', p_stop
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if v_marshal and exists (select 1 from public.bus_map_points where stop_id = p_stop and taken_off_at is null) then
    raise exception 'this stop is on the map already (stop %)', p_stop
      using errcode = 'check_violation', hint = 'bus_stop_on_map';
  end if;
  perform public.bus_map_point_put(v_school, p_stop, p_latitude, p_longitude);
end;
$$;
revoke execute on function public.put_bus_stop_on_map(uuid, numeric, numeric) from public, anon, service_role;
grant execute on function public.put_bus_stop_on_map(uuid, numeric, numeric) to authenticated;
comment on function public.put_bus_stop_on_map(uuid, numeric, numeric) is
  'Puts a bus stop on the map, moves it there, or takes it off when both numbers are empty. For whoever keeps transport; and for the marshal of the bus that runs it today, while it has no point yet.';

create or replace function public.put_school_gate_on_map(p_school uuid, p_latitude numeric, p_longitude numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bus_keeper_check(p_school);
  perform public.bus_one_at_a_time(p_school);
  perform public.bus_map_point_put(p_school, null, p_latitude, p_longitude);
end;
$$;
revoke execute on function public.put_school_gate_on_map(uuid, numeric, numeric) from public, anon, service_role;
grant execute on function public.put_school_gate_on_map(uuid, numeric, numeric) to authenticated;
comment on function public.put_school_gate_on_map(uuid, numeric, numeric) is
  'Puts the gate the buses come to on the map, moves it there, or takes it off when both numbers are empty. For whoever keeps transport.';

-- ─── §3 who reads what ──────────────────────────────────────────────────────

alter table public.bus_map_points enable row level security;
revoke all on public.bus_map_points from anon, authenticated, service_role;
grant select on public.bus_map_points to authenticated;

-- The points taken off are the record of whoever keeps transport and the
-- principal; everyone else reads only the ones in use.
create policy bus_map_points_read on public.bus_map_points for select to authenticated
  using (
    school_id in (select public.schools_i_keep_transport())
    or (
      school_id in (select public.schools_whose_buses_i_see())
      and (
        school_id in (select public.schools_i_principal())
        or (taken_off_at is null and stop_id is null)
      )
    )
    or (taken_off_at is null and stop_id in (select public.stops_i_ride()))
  );
