-- "Bus 4 is 20 minutes late": the driver or the marshal says it once, and it
-- reaches the families still waiting for that bus and the Transport in-charge
-- (docs/transport.md, "Late, early, stopped, emergency"; the owner, 22 December
-- 2026: "the bus driver as well as the marshal having the capability to let the
-- parents know and the school know that their bus is running late, or if their
-- bus might come before time").
--
-- WHY THIS EXISTS. Since 20261224030000 the school knows which child is on
-- which bus, and nobody on the road could tell it anything else. So when Bus 4
-- stands in the traffic at 6:50, Diya's grandmother waits at the stop not
-- knowing, and every family rings the school. Now Ramesh (driver of Bus 4),
-- standing at a stop, or Kavita (its marshal) taps "Running late", 20 minutes:
-- Diya's family reads "about 7:25 at Sector 21 market", and Aarav's, whose
-- child is on the bus already, is left alone. When a child is hurt, one tap on
-- "Emergency" reaches Mr Khan (Transport in-charge), the principal and the
-- admin at the same moment, with the phones of the two people on that bus.
--
--   §1 the setting bus_phone: the school's transport number, which a family
--      calls. Families read the names of the driver and the marshal, and
--      never their phones.
--   §2 the tables: bus_messages (each thing said), bus_message_children
--      (whose families it was told to, with their stop and its time) and
--      bus_messages_not_saved (what a phone that sends again is answered).
--   §3 bus_say(), reached through record_bus_taps() so that a phone with no
--      signal keeps a message as it keeps a tap; and answer_bus_message().
--   §4 what each person reads.
--
-- THE RULES.
--   The driver or the marshal of that bus that day says it, or whoever keeps
--     transport.
--   Late, early, stopped and on time are for today and until the bus is
--     empty. They are told to the families of the children still expected and
--     not yet on board on the way to school, and not yet off on the way home.
--   The newest one said stands. One that was held up on a phone with no
--     signal, and is older than what was said since, is not told any more;
--     and one sent again after a lost reply gets the answer it had.
--   An emergency is never refused for a detail: what cannot be read of the
--     child or the time is left out, and a note too long is cut. It is taken
--     the day after too, and when the bus is empty already. About a child who
--     was not listed it comes with the name the marshal wrote down. No family
--     is told by itself: the school calls them.
--   When Mr Khan gives the route to another bus on the way, each message
--     names the bus of whoever said it, and what Mr Khan says the bus that
--     runs the route now. The phones beside it are those of the two people who
--     were on that bus when it was said.
--   What a family reads is worked out when they open it: the newest thing
--     said about the bus the child waits for now, also when the child was moved
--     to that bus, or is waiting again, only after it was said. Once the wait
--     is over it stays what they read last.
--   What Mr Khan writes back about a bus that stopped ("Bus 9 is on its way")
--     is read by those families; about an emergency, by the school only.
--   Nothing is changed or deleted.
--
-- HINTS raised here, put into words by the screens: bus_say_minutes,
-- bus_message_words, bus_message_answer; and those of 20261224030000.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and new functions that
-- nobody calls yet; record_bus_taps() answers every tap as it did and only
-- takes five words more; the settings check only widens.
--
-- REVERSE: supabase/reverse/20261224040000_a_bus_is_late_early_stopped_or_needs_help.sql.

set lock_timeout = '10s';

-- ─── §1 the setting ─────────────────────────────────────────────────────────

-- school_setting_is_valid() as 20261224030000 left it, one key more:
-- bus_phone, digits only as staff.phone holds them.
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
    when 'bus_handover_class' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 12 and value::numeric = trunc(value::numeric)
      end
    when 'bus_phone' then jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{10,15}$'
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, and by 20261224040000 with bus_phone.';

-- ─── §2 the tables ──────────────────────────────────────────────────────────

create table public.bus_messages (
  -- Made by the phone, so that a message sent twice is saved once.
  id uuid primary key,
  seq bigint generated always as identity,
  school_id uuid not null references public.schools(id) on delete cascade,
  -- One route, one way, on one day. Not a journey: a bus can be late before
  -- it has started.
  route_id uuid not null,
  bus_id uuid not null,
  trip text not null,
  on_day date not null,
  -- The bus's name as it stood that day.
  bus text not null,
  what text not null,
  minutes smallint,
  note text,
  -- The child an emergency is about, when the marshal opened it from the name;
  -- or the name and Class she wrote down, while nobody has said who it is.
  student_id uuid,
  child_name text,
  -- For an answer: the message it answers.
  answers_id uuid,
  at timestamptz not null,
  saved_at timestamptz not null default clock_timestamp(),
  by_staff_id uuid,
  by_name text not null,
  by_job text not null,
  -- Who was on the bus when it was said: the people to call, also once
  -- somebody else has the bus.
  driver_staff_id uuid,
  marshal_staff_id uuid,
  unique (id, school_id),
  foreign key (route_id, school_id) references public.bus_routes(id, school_id) on delete cascade,
  foreign key (bus_id, school_id) references public.buses(id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete set null (student_id),
  foreign key (answers_id, school_id) references public.bus_messages(id, school_id) on delete cascade,
  foreign key (by_staff_id, school_id) references public.staff(id, school_id) on delete set null (by_staff_id),
  foreign key (driver_staff_id, school_id) references public.staff(id, school_id) on delete set null (driver_staff_id),
  foreign key (marshal_staff_id, school_id) references public.staff(id, school_id) on delete set null (marshal_staff_id),
  constraint bus_messages_trip_check check (trip in ('to_school', 'to_home')),
  constraint bus_messages_what_check check (what in ('late', 'early', 'stopped', 'on_time', 'emergency', 'answer')),
  constraint bus_messages_by_check check (by_job in ('driver', 'marshal', 'transport')),
  constraint bus_messages_minutes_check check (
    (minutes is null or minutes between 1 and 180)
    and (what in ('late', 'early')) <= (minutes is not null)
    and (minutes is not null) <= (what in ('late', 'early', 'stopped'))),
  constraint bus_messages_note_check check (
    (note is null or (note = btrim(note) and char_length(note) between 1 and 300))
    and (what <> 'answer' or note is not null)),
  constraint bus_messages_child_check check ((student_id is null and child_name is null) or (what = 'emergency' and (student_id is null or child_name is null))),
  constraint bus_messages_answers_check check ((what = 'answer') = (answers_id is not null))
);
create index bus_messages_school_idx on public.bus_messages (school_id, on_day);
create index bus_messages_route_idx on public.bus_messages (route_id, school_id, on_day);
create index bus_messages_bus_idx on public.bus_messages (bus_id, school_id);
create index bus_messages_student_idx on public.bus_messages (student_id, school_id);
create index bus_messages_answers_idx on public.bus_messages (answers_id, school_id);
create index bus_messages_by_idx on public.bus_messages (by_staff_id, school_id);
create index bus_messages_driver_idx on public.bus_messages (driver_staff_id, school_id);
create index bus_messages_marshal_idx on public.bus_messages (marshal_staff_id, school_id);
comment on table public.bus_messages is
  'What the driver, the marshal or whoever keeps transport said about a bus on one route, one way, on one day (docs/transport.md, "Late, early, stopped, emergency"): late or early by how many minutes, stopped, on time again, an emergency, and what whoever keeps transport answered. Never changed or deleted. Read and written only through functions. 20261224040000.';
alter table public.bus_messages enable row level security;
revoke all on public.bus_messages from anon, authenticated, service_role;

create table public.bus_message_children (
  message_id uuid not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The child's stop and its time that day, so that the family reads
  -- "about 7:25 at Sector 21 market". Empty for a child with no place.
  stop text,
  stop_at time,
  primary key (message_id, student_id),
  foreign key (message_id, school_id) references public.bus_messages(id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);
create index bus_message_children_student_idx on public.bus_message_children (student_id, school_id);
create index bus_message_children_school_idx on public.bus_message_children (school_id);
create index bus_message_children_message_idx on public.bus_message_children (message_id, school_id);
comment on table public.bus_message_children is
  'Whose families a message about a bus was told to: the children still waiting for it when it was saved, each with the stop and its time that day. Read and written only through functions. 20261224040000.';
alter table public.bus_message_children enable row level security;
revoke all on public.bus_message_children from anon, authenticated, service_role;

create table public.bus_messages_not_saved (
  -- As the phone made it.
  id uuid primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  route_id uuid not null,
  answer text not null,
  answered_at timestamptz not null default now(),
  foreign key (route_id, school_id) references public.bus_routes(id, school_id) on delete cascade
);
create index bus_messages_not_saved_route_idx on public.bus_messages_not_saved (route_id, school_id);
create index bus_messages_not_saved_school_idx on public.bus_messages_not_saved (school_id);
comment on table public.bus_messages_not_saved is
  'What was answered to a message about a bus that was not saved, because the same thing stood already or it was not needed any more: sent again after a lost reply, it gets the same answer, and is not taken for something new. Read and written only through functions. 20261224040000.';
alter table public.bus_messages_not_saved enable row level security;
revoke all on public.bus_messages_not_saved from anon, authenticated, service_role;

-- ─── §3 saying it ───────────────────────────────────────────────────────────

-- One message. Answers saved, already (the same thing stands) or not_needed
-- (the day or the journey is over, something newer was said, or "On time"
-- when nothing else was), or refuses with a hint; a message sent again gets
-- the answer it had. Called only by record_bus_taps(). p_said is
--   {id, route, trip, day, what, ago, minutes, note, who}.
create function public.bus_say(p_school uuid, p_said jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p_said ->> 'id')::uuid;
  v_what text := p_said ->> 'what';
  v_route uuid := (p_said ->> 'route')::uuid;
  v_trip text := p_said ->> 'trip';
  v_day date := (p_said ->> 'day')::date;
  v_ago numeric := 0;
  v_minutes integer;
  v_note text := nullif(btrim(regexp_replace(coalesce(p_said ->> 'note', ''), '\s+', ' ', 'g')), '');
  v_now timestamptz := clock_timestamp();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_at timestamptz;
  -- As bus_tap() has it: made on a phone with no signal.
  v_late boolean;
  v_before text;
  v_me record;
  v_bus uuid;
  v_bus_then uuid;
  v_mine uuid;
  v_job text;
  v_journey public.bus_journeys;
  v_last public.bus_messages;
  v_student uuid;
  v_child text;
begin
  if v_id is null or v_route is null or v_day is null or v_trip is null or v_trip not in ('to_school', 'to_home')
     or v_what is null or v_what not in ('late', 'early', 'stopped', 'on_time', 'emergency')
     or (char_length(v_note) > 200 and v_what <> 'emergency') then
    raise exception 'not a message about a bus' using errcode = 'check_violation', hint = 'bus_tap_unreadable';
  end if;
  if v_what = 'emergency' then
    v_note := btrim(left(v_note, 200));
    if p_said ->> 'ago' ~ '^[0-9]{1,9}([.][0-9]+)?$' then v_ago := (p_said ->> 'ago')::numeric; end if;
  else
    v_ago := greatest(coalesce((p_said ->> 'ago')::numeric, 0), 0);
    if v_what <> 'on_time' then v_minutes := (p_said ->> 'minutes')::integer; end if;
  end if;
  if v_day not in (v_today, v_today - 1) then
    raise exception 'a message is taken that day or the next' using errcode = 'check_violation', hint = 'bus_tap_day';
  end if;
  -- As bus_tap() works it out.
  v_late := v_ago > 60;
  v_at := greatest(v_now - make_interval(secs => least(v_ago, 172800)::double precision), v_day::timestamp at time zone 'Asia/Kolkata');
  v_at := least(v_at, v_now, (v_day + 1)::timestamp at time zone 'Asia/Kolkata' - interval '1 second');

  -- The driver and the marshal saying the same thing at the same moment wait
  -- for each other here, and for a "Bus empty": first the journey's row, as
  -- bus_tap() holds it, then the route's own lock, because before Start there
  -- is no row.
  select j.* into v_journey from public.bus_journeys j
   where j.route_id = v_route and j.school_id = p_school and j.trip = v_trip and j.on_day = v_day for update;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(' ', 'bus_say', v_route, v_trip, v_day), 0));
  if v_journey.id is null then
    select j.* into v_journey from public.bus_journeys j
     where j.route_id = v_route and j.school_id = p_school and j.trip = v_trip and j.on_day = v_day;
  end if;
  v_bus := public.bus_on_route(p_school, v_route, v_day);
  if v_late then v_bus_then := public.bus_on_route(p_school, v_route, v_day, v_at); end if;

  select me.staff_id, me.name into v_me from public.bus_me(p_school) me;
  -- The crew of the bus that started, of the bus that runs the route and, in
  -- an emergency, of one that spoke of this journey before the route was given
  -- to another bus: as it stands now and, for a message that waited for a
  -- signal, as it stood at its minute.
  select c.job, c.bus_id into v_job, v_mine
    from (select x.* from public.bus_crew_on(p_school, v_day) x
          union all
          select x.* from public.bus_crew_on(p_school, v_day, v_at) x where v_late) c
   where c.staff_id = v_me.staff_id
     and (c.bus_id in (v_bus_then, v_bus, v_journey.bus_id)
          or (v_what = 'emergency' and exists (
                select 1 from public.bus_messages m
                 where m.bus_id = c.bus_id and m.route_id = v_route and m.school_id = p_school and m.trip = v_trip and m.on_day = v_day)))
     and exists (
       select 1 from public.school_modules m
        where m.school_id = p_school and m.module_key = 'transport' and m.switched_off_at is null)
   order by c.job desc, array_position(array[v_bus_then, v_bus, v_journey.bus_id], c.bus_id) limit 1;
  if v_job is null and p_school in (select public.schools_i_keep_transport()) then v_job := 'transport'; end if;
  if v_me.staff_id is null or v_job is null then
    raise exception 'only the bus''s driver or marshal that day, or whoever keeps transport'
      using errcode = 'insufficient_privilege', hint = 'bus_tap_not_yours';
  end if;
  if exists (select 1 from public.bus_messages m where m.id = v_id and m.route_id = v_route) then return 'already'; end if;
  select a.answer into v_before from public.bus_messages_not_saved a where a.id = v_id and a.route_id = v_route;
  if v_before is not null then return v_before; end if;
  -- Theirs; for whoever keeps transport the bus the families look for now, or
  -- the one that drove a journey which is over.
  v_bus := coalesce(v_mine, case when v_journey.finished_at is null then v_bus end, v_journey.bus_id, v_bus);
  if v_bus is null then
    raise exception 'no bus runs that route that day' using errcode = 'check_violation', hint = 'bus_route_no_bus';
  end if;

  if v_what = 'emergency' then
    -- Which child, if the marshal said and it can be read. Never a reason to
    -- refuse: whoever comes to help asks her.
    if p_said ->> 'who' ~ '^[0-9a-fA-F-]{36}$' then
      select r.student_id, case when r.student_id is null then r.child end into v_student, v_child
        from public.bus_day_rows(p_school, v_route, v_trip, v_day) r
       where lower(p_said ->> 'who') in (r.passenger_id::text, r.student_id::text) limit 1;
    end if;
  else
    if v_what in ('late', 'early') and (v_minutes between 1 and 180) is not true
       or v_what = 'stopped' and v_minutes not between 1 and 180 then
      raise exception 'by how many minutes, from 1 to 180?' using errcode = 'check_violation', hint = 'bus_say_minutes';
    end if;
    if v_day <> v_today or v_journey.finished_at is not null then return 'not_needed'; end if;
    select m.* into v_last from public.bus_messages m
     where m.route_id = v_route and m.school_id = p_school and m.on_day = v_day and m.trip = v_trip
       and m.what in ('late', 'early', 'stopped', 'on_time')
     order by m.at desc, m.seq desc limit 1;
    -- One phone sends in the order it was pressed. A slow connection makes its
    -- first message look newer than the correction made a moment later.
    if v_last.by_staff_id = v_me.staff_id then v_at := greatest(v_at, v_last.at); end if;
    if v_last.at > v_at or (v_what = 'on_time' and coalesce(v_last.what, 'on_time') = 'on_time') then return 'not_needed'; end if;
    if (v_last.what, v_last.minutes, v_last.note) is not distinct from (v_what, v_minutes::smallint, v_note) then return 'already'; end if;
  end if;

  insert into public.bus_messages
    (id, school_id, route_id, bus_id, trip, on_day, bus, what, minutes, note, student_id, child_name, at, by_staff_id, by_name, by_job, driver_staff_id, marshal_staff_id)
  select v_id, p_school, v_route, v_bus, v_trip, v_day, case when v_bus = v_journey.bus_id then v_journey.bus else b.name end,
         v_what, v_minutes, v_note, v_student, v_child, v_at, v_me.staff_id, v_me.name, v_job, crew.driver, crew.marshal
    from public.buses b
   cross join (select (array_agg(c.staff_id) filter (where c.job = 'driver'))[1] as driver, (array_agg(c.staff_id) filter (where c.job = 'marshal'))[1] as marshal
                 from public.bus_crew_on(p_school, v_day, case when v_late then v_at end) c where c.bus_id = v_bus) crew
   where b.id = v_bus;

  if v_what <> 'emergency' then
    insert into public.bus_message_children (message_id, school_id, student_id, stop, stop_at)
    with waiting as (
      -- Without a tap a child who is expected; with one, a child who is on the
      -- bus home, also one who has no place on it.
      select coalesce(l.student_id, s.student_id) as student_id, l.stop_id
        from public.bus_day_list(p_school, v_route, v_trip, v_day) l
        full join public.bus_standing(v_journey.id) s on s.student_id = l.student_id
       where coalesce(l.student_id, s.student_id) is not null
         and case when s.id is null then l.why_not is null
                  else v_trip = 'to_home' and s.what in ('on', 'not_listed', 'nobody_came') end
    )
    select v_id, p_school, w.student_id, st.name, t.at
      from waiting w
      left join public.bus_stops st on st.id = w.stop_id
      left join public.bus_stop_times t on t.stop_id = w.stop_id and t.trip = v_trip and daterange(t.valid_from, t.valid_to, '[]') @> v_day;
  end if;
  return 'saved';
end;
$$;
revoke execute on function public.bus_say(uuid, jsonb) from public, anon, authenticated, service_role;

-- As 20261224030000 left it, and a message goes to bus_say().
-- The taps of one phone, in the order they were made, each on its own: one
-- that is refused does not hold up the rest. p_taps is a list of
--   {id, route, trip, day, what, ago}, and with a child
--   {who, stop, guardian or person, with, note}, for an undo {mark}, and for
--   a message what bus_say() takes.
-- For each it answers its id, whether the phone can forget it (done) and what
-- happened: saved, already, not_needed, or why it was refused.
create or replace function public.record_bus_taps(p_school uuid, p_taps jsonb)
returns table (tap text, done boolean, answer text)
language plpgsql security definer set search_path = '' as $$
declare
  c_messages constant text[] := array['late', 'early', 'stopped', 'on_time', 'emergency'];
  v_tap jsonb;
  v_says boolean;
  v_hint text;
begin
  if jsonb_typeof(p_taps) is distinct from 'array' or jsonb_array_length(p_taps) > 500 then
    raise exception 'a list of at most 500 taps' using errcode = 'check_violation', hint = 'bus_tap_unreadable';
  end if;
  for v_tap in select t.value from jsonb_array_elements(p_taps) with ordinality as t(value, place) order by t.place loop
    tap := v_tap ->> 'id';
    v_says := coalesce(v_tap ->> 'what' = any (c_messages), false);
    begin
      if v_says then answer := public.bus_say(p_school, v_tap); else answer := public.bus_tap(p_school, v_tap); end if;
    exception when integrity_constraint_violation or insufficient_privilege or data_exception then
      get stacked diagnostics v_hint = pg_exception_hint;
      answer := case when v_hint like 'bus\_%' then v_hint else 'bus_tap_unreadable' end;
    end;
    done := answer not like 'bus\_%';
    -- Kept here and not in bus_tap(), whose refusal takes back what it wrote.
    -- A tap that cannot be read, or that is not theirs to make, leaves nothing;
    -- nor does one that another phone's Start or "Bus has left" can put right.
    -- A message without this would be news again when its answer got lost: the
    -- 20 minutes said before, over the 40 said since.
    if v_says and done and answer <> 'saved' then
      insert into public.bus_messages_not_saved (id, school_id, route_id, answer)
      select (v_tap ->> 'id')::uuid, r.school_id, r.id, answer from public.bus_routes r
       where r.id = (v_tap ->> 'route')::uuid and r.school_id = p_school
         and not exists (select 1 from public.bus_messages m where m.id = (v_tap ->> 'id')::uuid)
      on conflict (id) do nothing;
    elsif not v_says and answer not in ('bus_tap_unreadable', 'bus_tap_day', 'bus_tap_not_yours', 'bus_tap_not_started', 'bus_tap_not_left', 'saved') then
      update public.bus_journeys j
         set answered = j.answered || jsonb_build_object(((v_tap ->> 'id')::uuid)::text, answer)
       where j.school_id = p_school and j.route_id = (v_tap ->> 'route')::uuid and j.trip = v_tap ->> 'trip' and j.on_day = (v_tap ->> 'day')::date
         and not j.answered ? ((v_tap ->> 'id')::uuid)::text
         and not exists (select 1 from public.bus_marks m where m.id = (v_tap ->> 'id')::uuid);
    end if;
    return next;
  end loop;
end;
$$;
revoke execute on function public.record_bus_taps(uuid, jsonb) from public, anon, service_role;
grant execute on function public.record_bus_taps(uuid, jsonb) to authenticated;
comment on function public.record_bus_taps(uuid, jsonb) is
  'Saves the marshal''s taps on today''s or yesterday''s journeys (docs/transport.md, "The boarding record"): by the bus''s marshal of that day or whoever keeps transport, each tap on its own, the same tap once; and what the bus''s driver, its marshal or whoever keeps transport says of it: late, early, stopped, on time, emergency. Answers each tap''s id, whether it is dealt with, and saved, already, not_needed or the hint of its refusal; 20261224030000, 20261224040000.';

create function public.answer_bus_message(p_message uuid, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_answer text := nullif(btrim(regexp_replace(coalesce(p_answer, ''), '\s+', ' ', 'g')), '');
  v_message public.bus_messages;
  v_me record;
begin
  select m.* into v_message from public.bus_messages m where m.id = p_message;
  if v_message.id is null or v_message.school_id not in (select public.schools_i_keep_transport()) then
    raise exception 'only whoever keeps transport' using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  if v_message.what not in ('stopped', 'emergency') then
    raise exception 'only a bus that stopped, or an emergency, is answered' using errcode = 'check_violation', hint = 'bus_message_answer';
  end if;
  if v_answer is null or char_length(v_answer) > 300 then
    raise exception 'write what is being done, in at most 300 characters' using errcode = 'check_violation', hint = 'bus_message_words';
  end if;
  select me.staff_id, me.name into v_me from public.bus_me(v_message.school_id) me;
  insert into public.bus_messages (id, school_id, route_id, bus_id, trip, on_day, bus, what, note, answers_id, at, by_staff_id, by_name, by_job)
  values (gen_random_uuid(), v_message.school_id, v_message.route_id, v_message.bus_id, v_message.trip, v_message.on_day, v_message.bus,
          'answer', v_answer, v_message.id, clock_timestamp(), v_me.staff_id, v_me.name, 'transport');
end;
$$;
revoke execute on function public.answer_bus_message(uuid, text) from public, anon, service_role;
grant execute on function public.answer_bus_message(uuid, text) to authenticated;
comment on function public.answer_bus_message(uuid, text) is
  'Whoever keeps transport writes what is being done about a bus that stopped, which the families still waiting for it read, or about an emergency, which only the school and that bus read; 20261224040000.';

-- ─── §4 what each person reads ──────────────────────────────────────────────

-- What was answered to a message, oldest first.
create function public.bus_message_answers(p_message uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('answer', a.note, 'by', a.by_name, 'at', a.at) order by a.seq), '[]')
    from public.bus_messages a where a.answers_id = p_message;
$$;
revoke execute on function public.bus_message_answers(uuid) from public, anon, authenticated, service_role;

-- The bus the signed-in person drives, or is marshal of, today, as
-- my_buses_today() has it, and also one that was removed since: its two people
-- may still stand on the road with it.
create function public.bus_mine_today(p_school uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.bus_id
    from public.bus_me(p_school) me
    join public.bus_crew_on(p_school, (now() at time zone 'Asia/Kolkata')::date) c on c.staff_id = me.staff_id
   where exists (
     select 1 from public.school_modules m
      where m.school_id = p_school and m.module_key = 'transport' and m.switched_off_at is null);
$$;
revoke execute on function public.bus_mine_today(uuid) from public, anon, authenticated, service_role;

create function public.my_bus_messages(p_school uuid)
returns table (message_id uuid, route_id uuid, trip text, what text, minutes smallint, note text, at timestamptz, by_name text, by_job text, finished_at timestamptz, child text, children integer, answers jsonb)
language sql stable security definer set search_path = '' as $$
  select m.id, m.route_id, m.trip, m.what, m.minutes, m.note, m.at, m.by_name, m.by_job,
         -- my_bus_journeys() has no journey of a route that was given to another bus.
         (select j.finished_at from public.bus_journeys j where j.route_id = m.route_id and j.school_id = m.school_id and j.trip = m.trip and j.on_day = m.on_day),
         coalesce((select st.full_name from public.students st where st.id = m.student_id and st.school_id = m.school_id), m.child_name),
         (select count(*)::int from public.bus_message_children c where c.message_id = m.id), public.bus_message_answers(m.id)
    from public.bus_messages m
   where m.school_id = p_school and m.on_day = (now() at time zone 'Asia/Kolkata')::date and m.what <> 'answer'
     and ((m.route_id, m.trip) in (select r.route_id, r.trip from public.my_bus_routes_today() r where r.school_id = p_school)
          -- Said by their own bus before the route was given to another one,
          -- also when the bus was removed since.
          or m.bus_id in (select public.bus_mine_today(p_school)))
   order by m.at desc, m.seq desc;
$$;
revoke execute on function public.my_bus_messages(uuid) from public, anon, service_role;
grant execute on function public.my_bus_messages(uuid) to authenticated;
comment on function public.my_bus_messages(uuid) is
  'What was said today about the signed-in driver''s or marshal''s own bus, newest first: late, early, stopped, on time or an emergency, by whom, when that journey finished, about which child, how many children''s families were told, and what was answered; 20261224040000.';

-- stands: the newest thing said of late, early, stopped and on time on that
-- journey; an emergency always stands. The two people who were on the bus when
-- it was said, with their phones, only where somebody has to call them.
create function public.bus_messages_to_school(p_school uuid, p_from date)
returns table (
  message_id uuid, on_day date, trip text, route_id uuid, bus text, what text, minutes smallint, note text, at timestamptz,
  by_name text, by_job text, student_id uuid, child text, section text, children integer, stands boolean, finished_at timestamptz,
  driver text, driver_phone text, marshal text, marshal_phone text, answers jsonb
)
language sql stable security definer set search_path = '' as $$
  with me as materialized (
    select p_school in (select public.schools_i_keep_transport()) as keeper,
           p_school in (select public.schools_i_principal()) and public.transport_on(p_school) as principal
  )
  select m.id, m.on_day, m.trip, m.route_id, m.bus, m.what, m.minutes, m.note, m.at, m.by_name, m.by_job,
         m.student_id, coalesce(child.full_name, m.child_name), public.bus_child_section(m.student_id, m.on_day),
         (select count(*)::int from public.bus_message_children c where c.message_id = m.id),
         m.what = 'emergency' or not exists (
           select 1 from public.bus_messages n
            where n.route_id = m.route_id and n.school_id = m.school_id and n.on_day = m.on_day and n.trip = m.trip
              and n.what in ('late', 'early', 'stopped', 'on_time') and (n.at, n.seq) > (m.at, m.seq)),
         j.finished_at,
         driver.full_name, driver.phone, marshal.full_name, marshal.phone, public.bus_message_answers(m.id)
    from public.bus_messages m
    left join public.bus_journeys j on j.route_id = m.route_id and j.trip = m.trip and j.on_day = m.on_day
    left join public.students child on child.id = m.student_id
    left join public.staff driver on driver.id = m.driver_staff_id and m.what in ('stopped', 'emergency')
    left join public.staff marshal on marshal.id = m.marshal_staff_id and m.what in ('stopped', 'emergency')
   where m.school_id = p_school and m.what <> 'answer'
     and m.on_day >= p_from and m.on_day <= (now() at time zone 'Asia/Kolkata')::date
     and ((select me.keeper from me) or (m.what = 'emergency' and (select me.principal from me)))
   order by m.at desc, m.seq desc
   limit 1000;
$$;
revoke execute on function public.bus_messages_to_school(uuid, date) from public, anon, service_role;
grant execute on function public.bus_messages_to_school(uuid, date) to authenticated;
comment on function public.bus_messages_to_school(uuid, date) is
  'What was said about the school''s buses from a day on: whoever keeps transport reads late, early, stopped, on time and emergencies, the principal emergencies only; with the names and phones of who drove and who was marshal when a bus stopped or called for help, and what was answered; 20261224040000.';

-- Today's newest message for each of the signed-in person's own children,
-- each way, about the bus the child waits for. Worked out when it is read, so
-- it follows a child who was moved to another bus, or whose tap was undone,
-- after it was said. is_over: the child is on board (off, on the way home),
-- not riding, on another bus, or the bus is empty; then it is what that family
-- read last: of the bus it waited for last, the newest thing said up to the
-- minute the child got on (off, on the way home). The answers only about a bus
-- that stopped.
create function public.bus_messages_to_family(p_school uuid)
returns table (
  message_id uuid, student_id uuid, child text, trip text, bus text, what text, minutes smallint, note text, at timestamptz,
  stop text, stop_at time, is_over boolean, answers jsonb
)
language sql stable security definer set search_path = '' as $$
  with mine as materialized (
    select distinct sg.student_id, (now() at time zone 'Asia/Kolkata')::date as day
      from public.guardians g
      join public.student_guardians sg on sg.guardian_id = g.id and sg.school_id = g.school_id
     where g.school_id = p_school and g.user_id = (select auth.uid())
       and public.is_guardian_of(p_school, sg.student_id) and (select public.transport_on(p_school))
  ), told as materialized (
    select distinct on (c.student_id, m.route_id, m.trip) c.student_id, m.route_id, m.trip, m.id, c.stop, c.stop_at
      from mine x
      join public.bus_message_children c on c.student_id = x.student_id and c.school_id = p_school
      join public.bus_messages m on m.id = c.message_id and m.on_day = x.day
     order by c.student_id, m.route_id, m.trip, m.at desc, m.seq desc
  ), tapped as materialized (
    select x.student_id, j.route_id, j.trip, s.what, s.passenger_id,
           -- The minute the wait ended.
           case when j.trip = 'to_school' and s.what <> 'not_here' then (
                  select min(b.at) from public.bus_marks b
                   where b.journey_id = j.id and b.passenger_id = s.passenger_id and b.undone_at is null and b.what in ('on', 'not_listed'))
                else s.at end as ended_at
      from mine x
     cross join lateral public.bus_standing_on(p_school, x.day, x.student_id) s
      join public.bus_journeys j on j.id = s.journey_id
  ), listed as materialized (
    select l.student_id, l.route_id, l.trip, l.why_not, st.name as stop, t.at as stop_at
      from mine x
     cross join lateral public.bus_day_list(p_school, null, null, x.day, x.student_id) l
      join public.bus_stops st on st.id = l.stop_id
      left join public.bus_stop_times t on t.stop_id = l.stop_id and t.trip = l.trip and daterange(t.valid_from, t.valid_to, '[]') @> x.day
  ), buses as (
    select told.student_id, told.route_id, told.trip from told
     union select tapped.student_id, tapped.route_id, tapped.trip from tapped
     union select listed.student_id, listed.route_id, listed.trip from listed
  ), waits as materialized (
    select b.student_id, x.day, b.route_id, b.trip, told.id as told_id, tapped.ended_at,
           coalesce(listed.stop, told.stop) as stop, case when listed.stop is null then told.stop_at else listed.stop_at end as stop_at,
           exists (
             select 1 from public.bus_journeys j
              where j.route_id = b.route_id and j.trip = b.trip and j.on_day = x.day and j.finished_at is not null)
           -- The child's own tap on that bus, and with none, whether the child is expected on it.
           or case when tapped.what is not null then b.trip = 'to_school' or tapped.what not in ('on', 'not_listed', 'nobody_came')
                   else listed.student_id is null or listed.why_not is not null end as is_over
      from buses b
      join mine x on x.student_id = b.student_id
      left join told on (told.student_id, told.route_id, told.trip) = (b.student_id, b.route_id, b.trip)
      left join tapped on (tapped.student_id, tapped.route_id, tapped.trip) = (b.student_id, b.route_id, b.trip)
      left join listed on (listed.student_id, listed.route_id, listed.trip) = (b.student_id, b.route_id, b.trip)
     -- Not a bus to school the child got on without waiting for it.
     where b.trip = 'to_home' or told.id is not null or tapped.passenger_id is not distinct from tapped.student_id
  ), newest as (
    select distinct on (w.student_id, w.trip) w.student_id, w.trip, w.stop, w.stop_at, w.is_over,
           m.id, m.bus, m.what, m.minutes, m.note, m.at, m.seq
      from waits w
     cross join lateral (
       select n.* from public.bus_messages n
        where n.route_id = w.route_id and n.school_id = p_school and n.trip = w.trip and n.on_day = w.day
          and n.what in ('late', 'early', 'stopped', 'on_time')
          -- told_id: no tap says when the wait ended, or nothing was said until
          -- then, because the tap waited for a signal and the message did not.
          and (not w.is_over or n.at <= w.ended_at or n.id = w.told_id)
        order by (w.is_over and n.at <= w.ended_at) desc nulls last, n.at desc, n.seq desc limit 1
     ) m
     -- "On time" means nothing to a family that was told nothing else.
     where w.told_id is not null or m.what <> 'on_time'
     -- The bus the child waits for; once no bus is waited for, the one whose wait
     -- ended last. A wait that no tap ended lasted at least until its message.
     order by w.student_id, w.trip, w.is_over, coalesce(w.ended_at, m.at) desc, m.seq desc
  )
  select n.id, n.student_id, child.full_name, n.trip, n.bus, n.what, n.minutes, n.note, n.at, n.stop, n.stop_at, n.is_over,
         case when n.what = 'stopped' then public.bus_message_answers(n.id) else '[]'::jsonb end
    from newest n
    join public.students child on child.id = n.student_id
   order by n.at desc, n.seq desc;
$$;
revoke execute on function public.bus_messages_to_family(uuid) from public, anon, service_role;
grant execute on function public.bus_messages_to_family(uuid) to authenticated;
comment on function public.bus_messages_to_family(uuid) is
  'What a family is told today about the bus their own child is waiting for, the newest thing said each way: late or early by how many minutes, stopped, or on time again, with the child''s stop and its time, whether the wait is over, and what the school answered about a bus that stopped; 20261224040000.';

create function public.child_bus_crew(p_school uuid, p_student uuid)
returns table (trip text, driver text, marshal text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  -- The people of child_bus().
  if (
    exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school)
    and (
      p_school in (select public.schools_i_keep_transport())
      or (public.transport_on(p_school) and (
           public.is_guardian_of(p_school, p_student)
           or p_school in (select public.schools_i_principal())
           or p_student in (select public.children_i_class_teach()))))
  ) is not true then
    raise exception 'not yours to see' using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  return query
    select r.trip,
           (select st.full_name from public.bus_crew_dated(p_school) c join public.staff st on st.id = c.staff_id
             where c.bus_id = r.bus_id and c.job = 'driver' and daterange(c.valid_from, c.valid_to, '[]') @> v_today limit 1),
           (select st.full_name from public.bus_crew_dated(p_school) c join public.staff st on st.id = c.staff_id
             where c.bus_id = r.bus_id and c.job = 'marshal' and daterange(c.valid_from, c.valid_to, '[]') @> v_today limit 1)
      from public.bus_rides_of(array[p_student]) r
     where daterange(r.valid_from, r.valid_to, '[]') @> v_today
     order by r.trip desc;
end;
$$;
revoke execute on function public.child_bus_crew(uuid, uuid) from public, anon, service_role;
grant execute on function public.child_bus_crew(uuid, uuid) to authenticated;
comment on function public.child_bus_crew(uuid, uuid) is
  'The names of today''s driver and marshal of a child''s bus, each way, a substitute for the day included, and never a phone; for the people child_bus() answers; 20261224040000.';

create function public.bus_phone(p_school uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.value #>> '{}' from public.school_settings s
   where s.school_id = p_school and s.key = 'bus_phone'
     and (public.transport_on(p_school) or exists (select 1 from public.bus_mine_today(p_school)));
$$;
revoke execute on function public.bus_phone(uuid) from public, anon, service_role;
grant execute on function public.bus_phone(uuid) to authenticated;
comment on function public.bus_phone(uuid) is
  'The school''s transport number (setting bus_phone), for its families, its staff and its drivers and marshals while the module is on; empty while the school has set none; 20261224040000.';
