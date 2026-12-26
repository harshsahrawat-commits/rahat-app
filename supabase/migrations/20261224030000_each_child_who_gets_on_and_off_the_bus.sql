-- The boarding record: the marshal taps each child who gets on the bus and
-- who gets off, and to whom a small child is handed (docs/transport.md, "The
-- boarding record"; the owner, 22 December 2026: "the marshal taps each child
-- as they board ... there's like a saved record of when each child boarded
-- each bus", and "each and every kind of detail which can help us avoid any
-- mishap").
--
-- WHY THIS EXISTS. Until now a school knew which bus a child should be on, and
-- not whether the child was on it. So on 4 January Kavita (marshal of Bus 4)
-- taps Aarav at 7:06 at "Sector 21 market", and his mother and the school can
-- look that up. When Diya was in school and is not on the bus home, her
-- family, Mr Khan (Transport in-charge) and her Class teacher are told at that
-- moment, and read what Mr Khan finds out.
--
--   §1 the setting bus_handover_class: up to which Class a child is only
--      handed to a named person. Class 5 while the school has not chosen.
--   §2 the tables: bus_journeys (one route, one way, one day), bus_marks (each
--      tap), bus_answers (what Mr Khan found out) and bus_not_riding (the
--      family says their child does not ride that day).
--   §3 who should be on the bus that day, and who is on it.
--   §4 record_bus_taps(): the one way a tap is saved.
--   §5 "Not riding", and answer_bus_mark().
--   §6 what each person reads.
--
-- THE RULES.
--   A tap comes from the bus's marshal of that day or whoever keeps
--     transport; the driver only reads. It is taken that day and the next, so
--     that a phone with no signal can still send its taps.
--   The phone makes each tap's id, so the same tap sent twice is saved once,
--     and says how many seconds ago it was, so a phone whose clock is wrong
--     still gives the right time.
--   A tap made with no signal is a thing that happened, and is not refused for
--     what changed before it arrived. More than a minute old, it is judged by
--     its own minute where the school's records keep what stood then: whose bus
--     it was, and who could collect the child. Where they do not, it is saved
--     and whoever keeps transport is told to check it (bus_marks.to_check).
--   Nothing is changed or deleted. A wrong tap is undone while the journey is
--     on, and both lines stay.
--   The bus home does not leave, and no journey finishes, while a child who
--     should be on it has no tap; and none finishes with a child on board.
--   A small child gets off only by being handed to a parent or to somebody on
--     the list of people who may collect the child (20261222210000), or goes
--     back to school. After "Nobody came" no child is tapped off at a stop.
--   Phones, blood group, allergies and who may collect open to the marshal
--     only while the journey is on.
--   A tap sends nobody a message. What a person is told about is bus_news().
--
-- HINTS raised here, put into words by the screens: bus_tap_unreadable,
-- bus_tap_day, bus_tap_not_yours, bus_tap_not_started, bus_tap_finished,
-- bus_tap_not_on_list, bus_tap_collected, bus_tap_stop, bus_tap_note,
-- bus_tap_not_left, bus_tap_on_board, bus_tap_not_on_board, bus_tap_rode,
-- bus_tap_needs_person, bus_tap_nobody_came, bus_tap_who, bus_tap_person,
-- bus_tap_not_known, bus_tap_unmarked, bus_tap_undo, bus_ride_begun, bus_not_riding_not_yours,
-- bus_answer_words, bus_answer_about, bus_answer_child; and those of 20261223090000.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and new functions that
-- nobody calls yet; my_bus_stops() keeps its columns and answers the same
-- until a journey is started; the settings check only widens.
--
-- REVERSE: supabase/reverse/20261224030000_each_child_who_gets_on_and_off_the_bus.sql.

set lock_timeout = '10s';

-- ─── §1 the setting ─────────────────────────────────────────────────────────

-- school_setting_is_valid() as 20261223200000 left it, one key more:
-- bus_handover_class, the last Class whose children are only handed to a named
-- person at the stop, from 0 (only the Classes before Class 1) to 12.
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
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, and by 20261224030000 with bus_handover_class.';

-- ─── §2 the tables ──────────────────────────────────────────────────────────

-- One route, one way, on one day: from the marshal's first tap until "Bus
-- empty". The bus is the one that ran the route when it started, and stays on
-- the record if another takes over on the road.
create table public.bus_journeys (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  route_id uuid not null,
  bus_id uuid not null,
  trip text not null,
  on_day date not null,
  -- The route's and the bus's names as they stood that day.
  route text not null,
  bus text not null,
  started_at timestamptz not null,
  started_by_staff_id uuid,
  started_by_name text not null,
  -- The bus home leaves the school.
  left_at timestamptz,
  finished_at timestamptz,
  finished_by_staff_id uuid,
  finished_by_name text,
  -- What each tap that was not saved was answered, by the tap's id. A phone
  -- that never heard the answer sends its taps again, and by then a later one
  -- may have made room for a tap that was refused or was already so. A tap
  -- that came before the bus had started or left is not kept: another phone's
  -- Start may be on its way.
  answered jsonb not null default '{}',
  unique (route_id, trip, on_day),
  unique (id, school_id),
  foreign key (route_id, school_id) references public.bus_routes(id, school_id) on delete cascade,
  foreign key (bus_id, school_id) references public.buses(id, school_id) on delete cascade,
  foreign key (started_by_staff_id, school_id) references public.staff(id, school_id) on delete set null (started_by_staff_id),
  foreign key (finished_by_staff_id, school_id) references public.staff(id, school_id) on delete set null (finished_by_staff_id),
  constraint bus_journeys_trip_check check (trip in ('to_school', 'to_home')),
  constraint bus_journeys_left_check check (left_at is null or trip = 'to_home'),
  constraint bus_journeys_finished_check check (
    (finished_at is null) = (finished_by_name is null)
    and (finished_at is null or trip = 'to_school' or left_at is not null)
    and (finished_at is not null or finished_by_staff_id is null)
  )
);
create index bus_journeys_school_idx on public.bus_journeys (school_id, on_day);
create index bus_journeys_route_idx on public.bus_journeys (route_id, school_id);
create index bus_journeys_bus_idx on public.bus_journeys (bus_id, school_id);
create index bus_journeys_started_by_idx on public.bus_journeys (started_by_staff_id, school_id);
create index bus_journeys_finished_by_idx on public.bus_journeys (finished_by_staff_id, school_id);
comment on table public.bus_journeys is
  'One bus route, one way, on one day (docs/transport.md, "The boarding record"): when it started, left the school and finished, on which bus and by whom. Written only by record_bus_taps(); read by whoever keeps transport and the principal. 20261224030000.';
alter table public.bus_journeys enable row level security;
revoke all on public.bus_journeys from anon, authenticated, service_role;
grant select on public.bus_journeys to authenticated;
create policy bus_journeys_read on public.bus_journeys for select to authenticated using (
  school_id in (select public.schools_i_keep_transport())
  or (school_id in (select public.schools_i_principal()) and public.transport_on(school_id))
);

-- Each tap on a child. seq is the order they were saved in; a child's last tap
-- that is not undone says where the child is.
create table public.bus_marks (
  -- Made by the phone, so that a tap sent twice is saved once.
  id uuid primary key,
  seq bigint generated always as identity,
  school_id uuid not null references public.schools(id) on delete cascade,
  journey_id uuid not null,
  -- The child's id; for a child who is not on the list, the id of the tap
  -- "Not listed", and student_id stays empty until Mr Khan says who it is.
  passenger_id uuid not null,
  student_id uuid,
  what text not null,
  at timestamptz not null,
  saved_at timestamptz not null default clock_timestamp(),
  by_staff_id uuid,
  by_name text not null,
  -- The stop, and its name as it stood that day. Empty at the school.
  stop_id uuid,
  stop text,
  at_other_stop boolean not null default false,
  -- Handed to: one of the parents, or a person on the child's list, with the
  -- name and relation as they stood. Back at school: with whom.
  to_guardian_id uuid,
  to_person_id uuid,
  to_name text,
  to_relation text,
  note text,
  -- Why whoever keeps transport should check a tap that arrived late:
  --   person     handed to somebody who may not collect the child, or no
  --              longer could then;
  --   collected  got on, and was collected early at reception;
  --   no_place   got on, and has no place on this bus any more;
  --   alone      a small child got off without being handed to anybody;
  --   no_tap     should have been on the bus and had no tap when it left or
  --              finished: saved as not here, by Rahat.
  to_check text,
  undone_at timestamptz,
  undone_by_staff_id uuid,
  undone_by_name text,
  unique (id, school_id),
  foreign key (journey_id, school_id) references public.bus_journeys(id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (by_staff_id, school_id) references public.staff(id, school_id) on delete set null (by_staff_id),
  foreign key (undone_by_staff_id, school_id) references public.staff(id, school_id) on delete set null (undone_by_staff_id),
  foreign key (stop_id, school_id) references public.bus_stops(id, school_id) on delete set null (stop_id),
  foreign key (to_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (to_guardian_id),
  foreign key (to_person_id) references public.early_collection_people(id) on delete set null (to_person_id),
  constraint bus_marks_what_check check (
    what in ('on', 'off', 'handed', 'not_here', 'nobody_came', 'back_at_school', 'not_listed')),
  constraint bus_marks_passenger_check check (
    (what = 'not_listed') = (passenger_id = id) and (what <> 'not_listed' or note is not null)),
  constraint bus_marks_to_check check (
    (what in ('handed', 'back_at_school')) = (to_name is not null)
    and (what = 'handed' or (to_guardian_id is null and to_person_id is null and to_relation is null))
    and (to_guardian_id is null or to_person_id is null)),
  constraint bus_marks_words_check check (
    (note is null or (note = btrim(note) and char_length(note) between 1 and 200))
    and (to_name is null or char_length(to_name) between 1 and 200)),
  constraint bus_marks_why_check check (to_check in ('person', 'collected', 'no_place', 'alone', 'no_tap')),
  constraint bus_marks_undone_check check (
    (undone_at is null) = (undone_by_name is null) and (undone_at is not null or undone_by_staff_id is null))
);
create index bus_marks_journey_idx on public.bus_marks (journey_id, school_id);
create index bus_marks_student_idx on public.bus_marks (student_id, school_id);
create index bus_marks_school_idx on public.bus_marks (school_id);
create index bus_marks_by_idx on public.bus_marks (by_staff_id, school_id);
create index bus_marks_undone_by_idx on public.bus_marks (undone_by_staff_id, school_id);
create index bus_marks_stop_idx on public.bus_marks (stop_id, school_id);
create index bus_marks_to_guardian_idx on public.bus_marks (to_guardian_id, school_id);
create index bus_marks_to_person_idx on public.bus_marks (to_person_id);
comment on table public.bus_marks is
  'Each tap on a child on a bus journey (docs/transport.md, "The boarding record"): got on, got off, handed to whom, not here, nobody came, back at school, not listed; when, where and by whom. Never changed or deleted: a wrong one is marked undone. Read and written only through functions. 20261224030000.';
alter table public.bus_marks enable row level security;
revoke all on public.bus_marks from anon, authenticated, service_role;

-- What whoever keeps transport found out about a tap: "She is with Mrs Rao at
-- dance practice", or which child the one who was not listed is.
create table public.bus_answers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  mark_id uuid not null,
  answer text,
  -- Which news of the tap the line answers, as bus_news() names it: what was
  -- written at 7:15 about another stop says nothing of an absence marked at 9.
  about text,
  student_id uuid,
  -- Who the child is was a mistake, and is not known after all.
  not_known boolean not null default false,
  at timestamptz not null default clock_timestamp(),
  by_staff_id uuid,
  by_name text not null,
  foreign key (mark_id, school_id) references public.bus_marks(id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (by_staff_id, school_id) references public.staff(id, school_id) on delete set null (by_staff_id),
  constraint bus_answers_words_check check (
    (answer is not null or student_id is not null or not_known) and not (not_known and student_id is not null)
    and (answer is null or (answer = btrim(answer) and char_length(answer) between 1 and 300))),
  constraint bus_answers_about_check check (
    (answer is null) = (about is null)
    and (about is null or about in ('not_here', 'nobody_came', 'not_listed', 'other_stop', 'absent_in_class', 'to_check')))
);
create index bus_answers_mark_idx on public.bus_answers (mark_id, school_id);
create index bus_answers_student_idx on public.bus_answers (student_id, school_id);
create index bus_answers_school_idx on public.bus_answers (school_id);
create index bus_answers_by_idx on public.bus_answers (by_staff_id, school_id);
comment on table public.bus_answers is
  'What the Transport in-charge wrote about a tap on a bus journey, for the child''s family and Class teacher, and which child one who was not listed is. Never changed or deleted. Read and written only through functions. 20261224030000.';
alter table public.bus_answers enable row level security;
revoke all on public.bus_answers from anon, authenticated, service_role;

-- "Not riding": a child who has a place on the bus and does not ride it on one
-- day, told by the family, or by whoever keeps transport when they called.
create table public.bus_not_riding (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  on_day date not null,
  trip text not null,
  told_by_side text not null,
  told_by_guardian_id uuid,
  told_by_staff_id uuid,
  told_by_name text not null,
  told_at timestamptz not null default clock_timestamp(),
  taken_back_at timestamptz,
  taken_back_by_guardian_id uuid,
  taken_back_by_staff_id uuid,
  taken_back_by_name text,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (told_by_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (told_by_guardian_id),
  foreign key (told_by_staff_id, school_id) references public.staff(id, school_id) on delete set null (told_by_staff_id),
  foreign key (taken_back_by_guardian_id, school_id) references public.guardians(id, school_id) on delete set null (taken_back_by_guardian_id),
  foreign key (taken_back_by_staff_id, school_id) references public.staff(id, school_id) on delete set null (taken_back_by_staff_id),
  constraint bus_not_riding_trip_check check (trip in ('to_school', 'to_home')),
  constraint bus_not_riding_side_check check (
    (told_by_side = 'family' and told_by_staff_id is null) or (told_by_side = 'school' and told_by_guardian_id is null)),
  constraint bus_not_riding_taken_back_check check (
    (taken_back_at is null) = (taken_back_by_name is null)
    and (taken_back_at is not null or (taken_back_by_guardian_id is null and taken_back_by_staff_id is null)))
);
create unique index bus_not_riding_one on public.bus_not_riding (student_id, on_day, trip) where taken_back_at is null;
create index bus_not_riding_student_idx on public.bus_not_riding (student_id, school_id);
create index bus_not_riding_school_idx on public.bus_not_riding (school_id, on_day);
create index bus_not_riding_told_by_guardian_idx on public.bus_not_riding (told_by_guardian_id, school_id);
create index bus_not_riding_told_by_staff_idx on public.bus_not_riding (told_by_staff_id, school_id);
create index bus_not_riding_taken_back_by_guardian_idx on public.bus_not_riding (taken_back_by_guardian_id, school_id);
create index bus_not_riding_taken_back_by_staff_idx on public.bus_not_riding (taken_back_by_staff_id, school_id);
comment on table public.bus_not_riding is
  'A child who does not ride the bus on one day, one way (docs/transport.md, "Not riding"): who said so and when, and who took it back. Read and written only through functions. 20261224030000.';
alter table public.bus_not_riding enable row level security;
revoke all on public.bus_not_riding from anon, authenticated, service_role;

-- ─── §3 who should be on the bus, and who is on it ──────────────────────────

-- Who drives each bus and who is its marshal on a day: as it stands now, or as
-- it stood at a minute (p_at), which the log of changes still knows. A bus that
-- was removed since keeps its people here, because its journeys stay on the
-- record and one may still be on the road.
create function public.bus_crew_on(p_school uuid, p_day date, p_at timestamptz default null)
returns table (bus_id uuid, job text, staff_id uuid)
language sql stable security definer set search_path = '' as $$
  with changed as (
    -- What the first change after that minute found.
    select distinct on (c.bus_id, j.job) c.bus_id, j.job, c.was -> j.job as was
      from public.bus_changes c
     cross join (values ('driver'), ('marshal')) as j(job)
     where c.school_id = p_school and c.what = 'crew' and c.changed_at > p_at and c.was ? j.job
       and c.valid_from <= p_day and (c.valid_to is null or c.valid_to >= p_day)
     order by c.bus_id, j.job, c.changed_at
  ), held as (
    select c.bus_id, c.job, c.staff_id, c.valid_from, c.valid_to
      from public.bus_crew c
     where c.school_id = p_school and not exists (select 1 from changed x where x.bus_id = c.bus_id and x.job = c.job)
    union all
    select x.bus_id, x.job, (d.day ->> 'staff_id')::uuid, (d.day ->> 'from')::date, (d.day ->> 'to')::date
      from changed x cross join lateral jsonb_array_elements(x.was) as d(day)
  )
  -- Only while they are on the staff, as bus_crew_dated() has it.
  select h.bus_id, h.job, h.staff_id
    from held h
    join public.staff st on st.id = h.staff_id and st.school_id = p_school
   where h.valid_from <= p_day and (h.valid_to is null or h.valid_to >= p_day)
     and (st.joined_on is null or st.joined_on <= p_day or h.valid_to < st.joined_on)
     and (st.left_on is null or st.left_on >= p_day);
$$;
revoke execute on function public.bus_crew_on(uuid, date, timestamptz) from public, anon, authenticated, service_role;

-- The bus that runs a route on a day: now, or as it stood at a minute.
create function public.bus_on_route(p_school uuid, p_route uuid, p_day date, p_at timestamptz default null) returns uuid
language sql stable security definer set search_path = '' as $$
  with changed as (
    select c.was -> 'bus' as was
      from public.bus_changes c
     where c.school_id = p_school and c.route_id = p_route and c.what = 'route_bus' and c.changed_at > p_at
       and c.valid_from <= p_day and (c.valid_to is null or c.valid_to >= p_day)
     order by c.changed_at limit 1
  )
  select case when exists (select 1 from changed) then (
           select (d.day ->> 'bus_id')::uuid
             from changed x cross join lateral jsonb_array_elements(x.was) as d(day)
            where (d.day ->> 'from')::date <= p_day and coalesce((d.day ->> 'to')::date >= p_day, true) limit 1)
         else (
           select rb.bus_id from public.bus_route_buses rb
            where rb.route_id = p_route and rb.school_id = p_school and daterange(rb.valid_from, rb.valid_to, '[]') @> p_day)
         end;
$$;
revoke execute on function public.bus_on_route(uuid, uuid, date, timestamptz) from public, anon, authenticated, service_role;

-- The journeys of the signed-in person's own bus today: both ways of the routes
-- it runs, and one it started today and has not finished. Without the second,
-- the children on the road would vanish from Kavita's phone the moment Mr Khan
-- gave their route to another bus because hers broke down, or removed hers. It
-- brings that journey and nothing else: the way home is the other bus's.
create function public.my_bus_routes_today()
returns table (school_id uuid, staff_id uuid, bus_id uuid, job text, route_id uuid, trip text)
language sql stable security definer set search_path = '' as $$
  with today as (
    select (now() at time zone 'Asia/Kolkata')::date as day
  ), mine as (
    select m.school_id, m.staff_id, m.bus_id, m.job, rb.route_id, t.trip, false as started
      from today
     cross join public.my_buses_today() m
      join public.bus_route_buses rb on rb.bus_id = m.bus_id and rb.school_id = m.school_id
       and daterange(rb.valid_from, rb.valid_to, '[]') @> today.day
     cross join (values ('to_school'), ('to_home')) as t(trip)
    union all
    select st.school_id, st.id, j.bus_id, c.job, j.route_id, j.trip, true
      from today
      join public.staff st on st.user_id = (select auth.uid()) or st.bus_user_id = (select auth.uid())
      join public.school_modules m on m.school_id = st.school_id and m.module_key = 'transport' and m.switched_off_at is null
      join public.bus_journeys j on j.school_id = st.school_id and j.on_day = today.day and j.finished_at is null
     cross join lateral public.bus_crew_on(st.school_id, today.day) c
     where c.bus_id = j.bus_id and c.staff_id = st.id
  )
  select distinct on (mine.school_id, mine.route_id, mine.trip)
         mine.school_id, mine.staff_id, mine.bus_id, mine.job, mine.route_id, mine.trip
    from mine
   order by mine.school_id, mine.route_id, mine.trip, mine.started desc, mine.job desc;
$$;
revoke execute on function public.my_bus_routes_today() from public, anon, authenticated, service_role;

-- As 20261223130000 left it, on my_bus_routes_today(): a stop has its time only
-- for the journeys that are this bus's.
create or replace function public.my_bus_stops(p_school uuid)
returns table (bus_id uuid, route_id uuid, route text, stop_id uuid, stop text, to_school time, to_home time)
language sql stable security definer set search_path = '' as $$
  select m.bus_id, r.id, r.name, st.id, st.name, times.to_school, times.to_home
    from (select mine.bus_id, mine.route_id, array_agg(mine.trip) as trips
            from public.my_bus_routes_today() mine where mine.school_id = p_school group by mine.bus_id, mine.route_id) m
   cross join (select (now() at time zone 'Asia/Kolkata')::date as today) d
    join public.bus_routes r on r.id = m.route_id and r.removed_at is null
    join public.bus_stops st on st.route_id = r.id and st.removed_at is null
   cross join lateral (
     select max(t.at) filter (where t.trip = 'to_school') as to_school, max(t.at) filter (where t.trip = 'to_home') as to_home
       from public.bus_stop_times t
      where t.stop_id = st.id and t.trip = any (m.trips) and daterange(t.valid_from, t.valid_to, '[]') @> d.today
   ) times
   where times.to_school is not null or times.to_home is not null
   order by r.name, times.to_school, times.to_home desc, st.name;
$$;

-- Where each child on a journey is: the last tap that is not undone.
create function public.bus_standing(p_journey uuid) returns setof public.bus_marks
language sql stable security definer set search_path = '' as $$
  select distinct on (m.passenger_id) m.*
    from public.bus_marks m
   where m.journey_id = p_journey and m.undone_at is null
   order by m.passenger_id, m.seq desc;
$$;
revoke execute on function public.bus_standing(uuid) from public, anon, authenticated, service_role;

-- The same for every journey of a school on one day (of one child when
-- p_student says which), in one pass: the pages that show the whole day would
-- otherwise ask it once for each child.
create function public.bus_standing_on(p_school uuid, p_day date, p_student uuid default null) returns setof public.bus_marks
language sql stable security definer set search_path = '' as $$
  select distinct on (m.journey_id, m.passenger_id) m.*
    from public.bus_journeys j
    join public.bus_marks m on m.journey_id = j.id and m.undone_at is null
   where j.school_id = p_school and j.on_day = p_day and (p_student is null or m.student_id = p_student)
   order by m.journey_id, m.passenger_id, m.seq desc;
$$;
revoke execute on function public.bus_standing_on(uuid, date, uuid) from public, anon, authenticated, service_role;

-- The children with a place on a route, one way, on a day (every route and
-- both ways when those are null, one child when p_student says which), and why
-- one of them is not expected (why_not), empty for a child who should be on
-- the bus:
--   collected   collected early at reception (the way home);
--   not_riding  the family or the school said so;
--   other_bus   rides another bus that day, which Mr Khan recognised;
--   absent, on_leave  the attendance register says so (the way home), or the
--               family told a leave and the register is not taken yet.
-- A child who rode to school that morning is expected on the way home even
-- when the register says absent: nobody knows where the child is, so the bus
-- must not leave quietly without the child.
create function public.bus_day_list(p_school uuid, p_route uuid, p_trip text, p_day date, p_student uuid default null)
returns table (route_id uuid, trip text, student_id uuid, stop_id uuid, why_not text)
language sql stable security definer set search_path = '' as $$
  with rides as materialized (
    -- Who rode what that day, and stayed on it: a child brought back to the
    -- school, or let off on the way there, still has a bus to ride. Read below
    -- with "in", which the database looks up at once; joined, it was read
    -- again for every child.
    select s.student_id, j.route_id, j.trip
      from public.bus_standing_on(p_school, p_day, p_student) s
      join public.bus_journeys j on j.id = s.journey_id
     where s.student_id is not null and s.what not in ('not_here', 'back_at_school')
       and not (s.what = 'off' and s.at_other_stop)
  )
  select st.route_id, p.trip, p.student_id, p.stop_id,
         case
           when p.trip = 'to_home' and exists (
             select 1 from public.early_collections c
              where c.student_id = p.student_id and c.school_id = p_school and c.collected_on = p_day and c.in_error_at is null
           ) then 'collected'
           when exists (
             select 1 from public.bus_not_riding n
              where n.student_id = p.student_id and n.school_id = p_school and n.on_day = p_day and n.trip = p.trip and n.taken_back_at is null
           ) then 'not_riding'
           when (p.student_id, p.trip) in (select r.student_id, r.trip from rides r)
             and (p.student_id, p.trip, st.route_id) not in (select r.student_id, r.trip, r.route_id from rides r) then 'other_bus'
           when p.trip = 'to_home' and p.student_id in (select r.student_id from rides r where r.trip = 'to_school') then null
           when register.status is not null then
             case register.status when 'absent' then 'absent' when 'approved_leave' then 'on_leave' when 'medical_leave' then 'on_leave' end
           when exists (
             select 1 from public.student_leaves l
              where l.student_id = p.student_id and l.school_id = p_school and l.withdrawn_at is null
                and p_day between l.starts_on and l.ends_on
           ) then 'on_leave'
         end
    from public.bus_places p
    join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
    left join lateral (
      select a.status from public.attendance a
       where p.trip = 'to_home' and a.student_id = p.student_id and a.school_id = p_school and a.day = p_day and a.slot = 'day'
       order by a.updated_at desc limit 1
    ) register on true
   where p.school_id = p_school
     and daterange(p.valid_from, p.valid_to, '[]') @> p_day
     and (p_route is null or st.route_id = p_route)
     and (p_trip is null or p.trip = p_trip)
     and (p_student is null or p.student_id = p_student);
$$;
revoke execute on function public.bus_day_list(uuid, uuid, text, date, uuid) from public, anon, authenticated, service_role;

-- Whether a child is only handed to a named person at the stop: up to the
-- Class the school chose (bus_handover_class; Class 5 while it has not). A
-- child in no Class, or in a Class whose level is not set, counts as small.
create function public.bus_needs_person(p_school uuid, p_student uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select cl.standard_level > coalesce((
             select (ss.value #>> '{}')::numeric from public.school_settings ss
              where ss.school_id = p_school and ss.key = 'bus_handover_class'), 5)
      from public.enrollments e
      join public.academic_sessions ses on ses.id = e.session_id
      join public.sections sec on sec.id = e.section_id
      join public.class_levels cl on cl.id = sec.class_level_id
     where e.student_id = p_student and e.school_id = p_school
       and e.valid_from <= p_day and coalesce(e.valid_to, ses.ends_on) >= p_day
     order by e.valid_from desc limit 1
  ), false) is not true;
$$;
revoke execute on function public.bus_needs_person(uuid, uuid, date) from public, anon, authenticated, service_role;

-- Everyone on one journey's list (on both of the route's when p_trip is null):
-- the children with a place, each with where the child is, and whoever got on
-- without one. A child collected early is not on it at all. One who got on as
-- "Not listed" and was given a place once Mr Khan knew them stands on it once.
create function public.bus_day_rows(p_school uuid, p_route uuid, p_trip text, p_day date)
returns table (
  trip text, passenger_id uuid, student_id uuid, child text, section text, not_listed boolean, stop_id uuid, why_not text,
  is_new boolean, needs_person boolean, mark_id uuid, state text, state_at timestamptz, state_stop text,
  at_other_stop boolean, to_name text, to_relation text, note text, marked_by text, to_check text
)
language sql stable security definer set search_path = '' as $$
  with listed as materialized (
    select * from public.bus_day_list(p_school, p_route, p_trip, p_day)
  ), standing as materialized (
    select j.trip, s.* from public.bus_journeys j cross join lateral public.bus_standing(j.id) s
     where j.school_id = p_school and j.route_id = p_route and j.on_day = p_day and (p_trip is null or j.trip = p_trip)
  ), people as (
    select l.trip, coalesce(s.passenger_id, l.student_id) as passenger_id, l.student_id, l.stop_id, l.why_not
      from listed l left join standing s on s.trip = l.trip and s.student_id = l.student_id
    union all
    select s.trip, s.passenger_id, s.student_id, null, null from standing s
     where not exists (select 1 from listed l where l.trip = s.trip and l.student_id = s.student_id)
  )
  select p.trip, p.passenger_id, p.student_id,
         coalesce(child.full_name, (select m.note from public.bus_marks m where m.id = p.passenger_id)),
         public.bus_child_section(p.student_id, p_day), p.stop_id is null and p.passenger_id is distinct from p.student_id, p.stop_id, p.why_not,
         p.stop_id is not null and not exists (
           select 1 from public.bus_places b join public.bus_stops st on st.id = b.stop_id
            where b.student_id = p.student_id and st.route_id = p_route and b.valid_from < p_day - 2
         ),
         p.trip = 'to_home' and p.student_id is not null and public.bus_needs_person(p_school, p.student_id, p_day),
         s.id, s.what, s.at, s.stop, coalesce(s.at_other_stop, false), s.to_name, s.to_relation, s.note, s.by_name, s.to_check
    from people p
    left join standing s on s.trip = p.trip and s.passenger_id = p.passenger_id
    left join public.students child on child.id = p.student_id
   where s.id is not null or p.why_not is distinct from 'collected';
$$;
revoke execute on function public.bus_day_rows(uuid, uuid, text, date) from public, anon, authenticated, service_role;

-- ─── §4 the taps ────────────────────────────────────────────────────────────

-- The signed-in person as they stand on the school's staff list, a driver's or
-- marshal's own sign-in included, up to their last day.
create function public.bus_me(p_school uuid) returns table (staff_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select st.id, st.full_name from public.staff st
   where st.school_id = p_school
     and (st.user_id = (select auth.uid()) or st.bus_user_id = (select auth.uid()))
     and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
   limit 1;
$$;
revoke execute on function public.bus_me(uuid) from public, anon, authenticated, service_role;

-- Rahat's own "Not here": for each child who should be on a journey (one child
-- when p_student says which) and has no tap on it. Nobody can be asked any more
-- where the child was when the bus left, so on the way home the family, the
-- Class teacher and whoever keeps transport are told at once. The bus home is
-- boarded at the school, so only the way to school has a stop. Answers whether
-- there was such a child.
create function public.bus_no_tap(p_journey uuid, p_at timestamptz, p_staff uuid, p_name text, p_student uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.bus_marks
    (id, school_id, journey_id, passenger_id, student_id, what, at, by_staff_id, by_name, stop_id, stop, to_check)
  select gen_random_uuid(), j.school_id, j.id, l.student_id, l.student_id, 'not_here', p_at, p_staff, p_name, st.id, st.name, 'no_tap'
    from public.bus_journeys j
   cross join lateral public.bus_day_list(j.school_id, j.route_id, j.trip, j.on_day, p_student) l
    left join public.bus_stops st on st.id = l.stop_id and j.trip = 'to_school'
   where j.id = p_journey and l.why_not is null
     and not exists (select 1 from public.bus_standing(j.id) s where s.student_id = l.student_id);
  return found;
end;
$$;
revoke execute on function public.bus_no_tap(uuid, timestamptz, uuid, text, uuid) from public, anon, authenticated, service_role;

-- A child was taken to be on this journey and was not. Meanwhile the child's own
-- bus may have left, and nobody was asked where the child is: that is said now.
-- p_here: also of this journey, which asks the marshal itself while it can.
create function public.bus_was_not_on(p_journey uuid, p_student uuid, p_staff uuid, p_name text, p_here boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_left record;
begin
  for v_left in
    select j.id, coalesce(j.left_at, j.finished_at) as at
      from public.bus_journeys here
      join public.bus_journeys j on j.school_id = here.school_id and j.on_day = here.on_day and j.trip = here.trip
     where here.id = p_journey and p_student is not null
       and (p_here or j.id <> here.id) and coalesce(j.left_at, j.finished_at) is not null
     order by j.id for update of j
  loop
    perform public.bus_no_tap(v_left.id, v_left.at, p_staff, p_name, p_student);
  end loop;
end;
$$;
revoke execute on function public.bus_was_not_on(uuid, uuid, uuid, text, boolean) from public, anon, authenticated, service_role;

-- One tap. Answers saved, already (the same thing is on the record) or
-- not_needed (a child who is not expected needs no "Not here"), or refuses
-- with a hint; a tap sent again gets the answer it had. Called only by
-- record_bus_taps().
create function public.bus_tap(p_school uuid, p_tap jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c_on_board constant text[] := array['on', 'not_listed', 'nobody_came'];
  v_id uuid := (p_tap ->> 'id')::uuid;
  v_what text := p_tap ->> 'what';
  v_route uuid := (p_tap ->> 'route')::uuid;
  v_trip text := p_tap ->> 'trip';
  v_day date := (p_tap ->> 'day')::date;
  v_passenger uuid := (p_tap ->> 'who')::uuid;
  v_stop uuid := (p_tap ->> 'stop')::uuid;
  v_guardian uuid := (p_tap ->> 'guardian')::uuid;
  v_person uuid := (p_tap ->> 'person')::uuid;
  v_ago numeric := greatest(coalesce((p_tap ->> 'ago')::numeric, 0), 0);
  v_note text := nullif(btrim(regexp_replace(coalesce(p_tap ->> 'note', ''), '\s+', ' ', 'g')), '');
  v_with text := nullif(btrim(regexp_replace(coalesce(p_tap ->> 'with', ''), '\s+', ' ', 'g')), '');
  v_now timestamptz := clock_timestamp();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_at timestamptz;
  -- Made more than a minute before it arrived: on a phone with no signal.
  v_late boolean := v_ago > 60;
  v_before text;
  v_to_check text;
  v_me record;
  v_bus uuid;
  v_bus_then uuid;
  v_mine uuid;
  v_route_name text;
  v_stop_name text;
  v_journey public.bus_journeys;
  v_last public.bus_marks;
  v_place record;
  v_student uuid;
  v_other boolean := false;
  v_name text;
  v_relation text;
begin
  if v_id is null or v_route is null or v_day is null or v_trip is null or v_trip not in ('to_school', 'to_home')
     or v_what is null or v_what not in
       ('start', 'left', 'empty', 'undo', 'on', 'off', 'handed', 'not_here', 'nobody_came', 'back_at_school', 'not_listed')
     or (v_passenger is null and v_what in ('on', 'off', 'handed', 'not_here', 'nobody_came', 'back_at_school'))
     or char_length(v_note) > 200 or char_length(v_with) > 100 then
    raise exception 'not a tap' using errcode = 'check_violation', hint = 'bus_tap_unreadable';
  end if;
  if v_day not in (v_today, v_today - 1) then
    raise exception 'a tap is taken that day or the next' using errcode = 'check_violation', hint = 'bus_tap_day';
  end if;
  -- The time the phone counts back to, kept inside the journey's own day.
  v_at := greatest(v_now - make_interval(secs => least(v_ago, 172800)::double precision), v_day::timestamp at time zone 'Asia/Kolkata');
  v_at := least(v_at, v_now, (v_day + 1)::timestamp at time zone 'Asia/Kolkata' - interval '1 second');

  -- Two phones on one journey wait for each other here.
  select j.* into v_journey from public.bus_journeys j
   where j.route_id = v_route and j.school_id = p_school and j.trip = v_trip and j.on_day = v_day for update;
  select r.name into v_route_name from public.bus_routes r where r.id = v_route and r.school_id = p_school;
  v_bus := public.bus_on_route(p_school, v_route, v_day);

  -- The marshal of the bus that started, or of the one that runs the route:
  -- as it stands now and, for a late tap, as it stood at its minute.
  select me.staff_id, me.name into v_me from public.bus_me(p_school) me;
  if v_late then v_bus_then := public.bus_on_route(p_school, v_route, v_day, v_at); end if;
  select c.bus_id into v_mine
    from (select x.* from public.bus_crew_on(p_school, v_day) x
          union all
          select x.* from public.bus_crew_on(p_school, v_day, v_at) x where v_late) c
   where c.staff_id = v_me.staff_id and c.job = 'marshal' and c.bus_id in (v_bus_then, v_bus, v_journey.bus_id)
     and exists (
       select 1 from public.school_modules m
        where m.school_id = p_school and m.module_key = 'transport' and m.switched_off_at is null)
   order by array_position(array[v_bus_then, v_bus, v_journey.bus_id], c.bus_id) limit 1;
  if v_me.staff_id is null or v_route_name is null
     or (v_mine is null and p_school not in (select public.schools_i_keep_transport())) then
    raise exception 'only the bus''s marshal that day, or whoever keeps transport'
      using errcode = 'insufficient_privilege', hint = 'bus_tap_not_yours';
  end if;

  -- "A child has no tap" is asked again each time the tap is sent, and never
  -- counts as late: she was asked where the child is and has not answered.
  v_before := v_journey.answered ->> v_id::text;
  if v_before <> 'bus_tap_unmarked' then return v_before; end if;
  if v_before is not null then v_late := false; end if;

  if v_what = 'start' then
    v_bus := coalesce(v_mine, v_bus_then, v_bus);
    if v_journey.id is not null then
      -- The first Start is the one that counts, also when the phone of the bus
      -- that made it finds signal after another bus has taken over.
      if v_late and v_at < v_journey.started_at and v_journey.finished_at is null then
        update public.bus_journeys j
           set started_at = v_at, started_by_staff_id = v_me.staff_id, started_by_name = v_me.name, bus_id = b.id, bus = b.name
          from public.buses b
         where j.id = v_journey.id and b.id = v_bus;
      end if;
      return 'already';
    end if;
    if v_bus is null then
      raise exception 'no bus runs that route that day' using errcode = 'check_violation', hint = 'bus_route_no_bus';
    end if;
    insert into public.bus_journeys (school_id, route_id, bus_id, trip, on_day, route, bus, started_at, started_by_staff_id, started_by_name)
    select p_school, v_route, v_bus, v_trip, v_day, v_route_name, b.name, v_at, v_me.staff_id, v_me.name
      from public.buses b where b.id = v_bus
    on conflict (route_id, trip, on_day) do nothing;
    return case when found then 'saved' else 'already' end;
  end if;

  if v_journey.id is null then
    raise exception 'the journey has not started' using errcode = 'check_violation', hint = 'bus_tap_not_started';
  end if;
  if exists (select 1 from public.bus_marks m where m.id = v_id and m.journey_id = v_journey.id)
     or (v_what = 'left' and v_journey.left_at is not null)
     or (v_what = 'empty' and v_journey.finished_at is not null)
     or (v_what = 'undo' and exists (
           select 1 from public.bus_marks m
            where m.id = (p_tap ->> 'mark')::uuid and m.journey_id = v_journey.id and m.undone_at is not null)) then
    return 'already';
  end if;
  if v_journey.finished_at is not null then
    raise exception 'the journey is finished' using errcode = 'check_violation', hint = 'bus_tap_finished';
  end if;

  if v_what in ('left', 'empty') then
    if v_what = 'left' and v_trip = 'to_school' then return 'not_needed'; end if;
    if v_what = 'empty' and v_trip = 'to_home' and v_journey.left_at is null then
      raise exception 'the bus has not left the school' using errcode = 'check_violation', hint = 'bus_tap_not_left';
    end if;
    if v_what = 'empty' and exists (select 1 from public.bus_standing(v_journey.id) s where s.what = any (c_on_board)) then
      raise exception 'a child is still on board' using errcode = 'check_violation', hint = 'bus_tap_on_board';
    end if;
    if public.bus_no_tap(v_journey.id, v_at, v_me.staff_id, v_me.name) and not v_late then
      raise exception 'a child who should be on the bus has no tap' using errcode = 'check_violation', hint = 'bus_tap_unmarked';
    end if;
    update public.bus_journeys j
       set left_at = case when v_what = 'left' then v_at else j.left_at end,
           finished_at = case when v_what = 'empty' then v_at end,
           finished_by_staff_id = case when v_what = 'empty' then v_me.staff_id end,
           finished_by_name = case when v_what = 'empty' then v_me.name end
     where j.id = v_journey.id;
    return 'saved';
  end if;

  if v_what = 'undo' then
    -- Only a child's last tap, so that what is left still tells a true story.
    update public.bus_marks m
       set undone_at = v_at, undone_by_staff_id = v_me.staff_id, undone_by_name = v_me.name
      from public.bus_standing(v_journey.id) s
     where m.id = (p_tap ->> 'mark')::uuid and s.id = m.id
    returning m.student_id into v_student;
    if not found then
      raise exception 'only a child''s last tap on this journey can be undone' using errcode = 'check_violation', hint = 'bus_tap_undo';
    end if;
    perform public.bus_was_not_on(v_journey.id, v_student, v_me.staff_id, v_me.name, false);
    return 'saved';
  end if;

  if v_stop is not null then
    select st.name into v_stop_name from public.bus_stops st
     where st.id = v_stop and st.route_id = v_route and st.school_id = p_school;
    if not found then
      raise exception 'not a stop of this route' using errcode = 'check_violation', hint = 'bus_tap_stop';
    end if;
  end if;

  if v_what = 'not_listed' then
    if v_note is null then
      raise exception 'write the child''s name and Class' using errcode = 'check_violation', hint = 'bus_tap_note';
    end if;
    if v_trip = 'to_school' and v_stop is null then
      raise exception 'at which stop?' using errcode = 'check_violation', hint = 'bus_tap_stop';
    end if;
    v_passenger := v_id;
  else
    -- A child who got on as "Not listed" goes by that tap's id, also once Mr
    -- Khan has said who it is and given the child a place.
    select s.* into v_last from public.bus_standing(v_journey.id) s
     where v_passenger in (s.passenger_id, s.student_id);
    v_passenger := coalesce(v_last.passenger_id, v_passenger);
    select l.* into v_place from public.bus_day_list(p_school, v_route, v_trip, v_day, coalesce(v_last.student_id, v_passenger)) l;
    if v_last.id is null and v_place.student_id is null then
      if v_late and v_what = 'not_here' then return 'not_needed'; end if;
      -- A place on this route that was taken away or changed since that day
      -- began: the list on the phone may still have had the child.
      if (v_late and v_what = 'on' and exists (
        select 1 from public.bus_changes c
         cross join lateral jsonb_array_elements(coalesce(c.was -> v_trip, '[]')) as d(day)
          join public.bus_stops st on st.id = (d.day ->> 'stop_id')::uuid
         where c.student_id = v_passenger and c.school_id = p_school and st.route_id = v_route
           and c.changed_at >= v_day::timestamp at time zone 'Asia/Kolkata'
           and (d.day ->> 'from')::date <= v_day and coalesce((d.day ->> 'to')::date >= v_day, true)
      )) is not true then
        raise exception 'the child is not on this bus''s list' using errcode = 'check_violation', hint = 'bus_tap_not_on_list';
      end if;
      v_to_check := 'no_place';
    end if;
    v_student := case when v_last.id is null then v_passenger else v_last.student_id end;
    v_other := v_stop is not null and v_place.stop_id is not null and v_stop <> v_place.stop_id;
  end if;

  if v_what = 'on' then
    -- On board already; or off it since, as another phone has said by now.
    if v_last.what = any (c_on_board) or (v_late and v_last.at > v_at and v_last.what in ('off', 'handed', 'back_at_school')) then
      return 'already';
    end if;
    if v_place.why_not = 'collected' then
      if not v_late then
        raise exception 'the child was collected early' using errcode = 'check_violation', hint = 'bus_tap_collected';
      end if;
      v_to_check := 'collected';
    end if;
    if v_trip = 'to_school' and v_stop is null then
      raise exception 'at which stop?' using errcode = 'check_violation', hint = 'bus_tap_stop';
    end if;

  elsif v_what = 'not_here' then
    if v_last.what = 'not_here' then return 'already'; end if;
    if v_last.what = any (c_on_board) then
      raise exception 'the child is on board' using errcode = 'check_violation', hint = 'bus_tap_on_board';
    end if;
    if v_last.id is not null then
      raise exception 'the child has ridden already' using errcode = 'check_violation', hint = 'bus_tap_rode';
    end if;
    if v_place.why_not is not null then return 'not_needed'; end if;
    v_stop := v_place.stop_id;
    v_other := false;

  elsif v_what in ('off', 'handed', 'nobody_came', 'back_at_school') then
    if v_last.what = v_what then return 'already'; end if;
    if (v_last.what = any (c_on_board)) is not true then
      raise exception 'the child is not on board' using errcode = 'check_violation', hint = 'bus_tap_not_on_board';
    end if;
    if v_trip = 'to_school' then
      if v_what <> 'off' then
        raise exception 'only on the way home' using errcode = 'check_violation', hint = 'bus_tap_unreadable';
      end if;
      -- No stop means at the school. Anywhere else on the way there is not
      -- where the child was going, and needs its reason.
      v_other := v_stop is not null;
    elsif v_what = 'back_at_school' then
      v_stop := null;
      v_name := v_with;
      if v_name is null then
        raise exception 'who took the child back?' using errcode = 'check_violation', hint = 'bus_tap_who';
      end if;
    elsif v_journey.left_at is null then
      -- Before the bus leaves a parent can still take the child, at the school
      -- and at no stop.
      if v_what <> 'handed' or v_stop is not null then
        raise exception 'the bus has not left the school' using errcode = 'check_violation', hint = 'bus_tap_not_left';
      end if;
    elsif v_stop is null and not (v_what = 'handed' and v_at < v_journey.left_at) then
      -- Handed over at the school before the bus left is saved as that, also
      -- when "Bus has left", from another phone, arrived first.
      raise exception 'at which stop?' using errcode = 'check_violation', hint = 'bus_tap_stop';
    end if;

    if v_what = 'off' and v_trip = 'to_home' then
      if v_last.what = 'nobody_came' then
        raise exception 'nobody came for the child, so the child stays on the bus until handed over or back at school'
          using errcode = 'check_violation', hint = 'bus_tap_nobody_came';
      end if;
      if v_student is not null and public.bus_needs_person(p_school, v_student, v_day) then
        if not v_late then
          raise exception 'a child this small is only handed to a named person'
            using errcode = 'check_violation', hint = 'bus_tap_needs_person';
        end if;
        v_to_check := 'alone';
      end if;
    end if;

    if v_what = 'handed' then
      if v_student is null and not v_late then
        raise exception 'who the child is is not known yet' using errcode = 'check_violation', hint = 'bus_tap_not_known';
      end if;
      if (v_guardian is null) = (v_person is null) then
        raise exception 'to whom?' using errcode = 'check_violation', hint = 'bus_tap_who';
      end if;
      select h.name, h.relation into v_name, v_relation
        from public.bus_may_collect(p_school, v_student, case when v_late then v_at end) h
       where h.guardian_id is not distinct from v_guardian and h.person_id is not distinct from v_person;
      if not found and v_late then
        -- Whom the phone's own list still showed: a parent, or a person written
        -- down for this child, by either side.
        select who.name, who.relation into v_name, v_relation
          from (select g.full_name as name, null as relation from public.guardians g where g.id = v_guardian and g.school_id = p_school
                union all
                select p.full_name, p.relation from public.early_collection_people p
                 where p.id = v_person and p.school_id = p_school and (v_student is null or p.student_id = v_student)) who;
        v_to_check := 'person';
      end if;
      if not found then
        raise exception 'that person may not collect the child' using errcode = 'check_violation', hint = 'bus_tap_person';
      end if;
    end if;
  end if;

  if v_what in ('on', 'nobody_came', 'not_here') and v_trip = 'to_home' then
    -- The bus home is boarded at the school; "Nobody came" is at the child's
    -- own stop, whichever one the phone shows.
    v_stop := case when v_what = 'nobody_came' then coalesce(v_place.stop_id, v_stop) end;
    v_other := false;
  end if;
  if v_what = 'back_at_school' or v_stop is null then v_other := false; end if;
  -- A child who gets off where they were not going, or whom nobody knows yet.
  -- Late there is nobody to ask: Mr Khan reads it as another stop.
  if v_what in ('off', 'handed') and v_note is null and not v_late and (v_other or (v_student is null and v_trip = 'to_home')) then
    raise exception 'say why' using errcode = 'check_violation', hint = 'bus_tap_note';
  end if;
  if v_stop is not null then
    select st.name into v_stop_name from public.bus_stops st where st.id = v_stop;
  else
    v_stop_name := null;
  end if;

  insert into public.bus_marks
    (id, school_id, journey_id, passenger_id, student_id, what, at, by_staff_id, by_name, stop_id, stop, at_other_stop,
     to_guardian_id, to_person_id, to_name, to_relation, note, to_check)
  values
    (v_id, p_school, v_journey.id, v_passenger, v_student, v_what, v_at, v_me.staff_id, v_me.name, v_stop, v_stop_name, v_other,
     case when v_what = 'handed' then v_guardian end, case when v_what = 'handed' then v_person end, v_name, v_relation, v_note, v_to_check);
  return 'saved';
end;
$$;
revoke execute on function public.bus_tap(uuid, jsonb) from public, anon, authenticated, service_role;

-- Who may collect a child: a parent (unless that sign-in answered that the
-- child is not theirs), and, where the school keeps a list, a person on it
-- added by the side that keeps it now, as record_early_collection() reads them;
-- with p_at also whoever still could at that minute.
create function public.bus_may_collect(p_school uuid, p_student uuid, p_at timestamptz default null)
returns table (guardian_id uuid, person_id uuid, name text, relation text, phone text)
language sql stable security definer set search_path = '' as $$
  select g.id, null::uuid, g.full_name, sg.relation, g.phone
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
   where sg.student_id = p_student and sg.school_id = p_school and (sg.denied_at is null or sg.denied_at > p_at)
  union all
  select null, p.id, p.full_name, p.relation, p.phone
    from public.early_collection_people p
   where p.student_id = p_student and p.school_id = p_school and (p.removed_at is null or p.removed_at > p_at)
     and p.added_by_side = case public.early_collection_rule(p_school) when 'family_list' then 'family' when 'office_list' then 'office' end;
$$;
revoke execute on function public.bus_may_collect(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

-- The taps of one phone, in the order they were made, each on its own: one
-- that is refused does not hold up the rest. p_taps is a list of
--   {id, route, trip, day, what, ago}, and with a child
--   {who, stop, guardian or person, with, note}, and for an undo {mark}.
-- For each it answers its id, whether the phone can forget it (done) and what
-- happened: saved, already, not_needed, or why it was refused.
create function public.record_bus_taps(p_school uuid, p_taps jsonb)
returns table (tap text, done boolean, answer text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tap jsonb;
  v_hint text;
begin
  if jsonb_typeof(p_taps) is distinct from 'array' or jsonb_array_length(p_taps) > 500 then
    raise exception 'a list of at most 500 taps' using errcode = 'check_violation', hint = 'bus_tap_unreadable';
  end if;
  for v_tap in select t.value from jsonb_array_elements(p_taps) with ordinality as t(value, place) order by t.place loop
    tap := v_tap ->> 'id';
    begin
      answer := public.bus_tap(p_school, v_tap);
    exception when integrity_constraint_violation or insufficient_privilege or data_exception then
      get stacked diagnostics v_hint = pg_exception_hint;
      answer := case when v_hint like 'bus\_%' then v_hint else 'bus_tap_unreadable' end;
    end;
    done := answer not like 'bus\_%';
    -- Kept here and not in bus_tap(), whose refusal takes back what it wrote.
    -- A tap that cannot be read, or that is not theirs to make, leaves nothing;
    -- nor does one that another phone's Start or "Bus has left" can put right.
    if answer not in ('bus_tap_unreadable', 'bus_tap_day', 'bus_tap_not_yours', 'bus_tap_not_started', 'bus_tap_not_left', 'saved') then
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
  'Saves the marshal''s taps on today''s or yesterday''s journeys (docs/transport.md, "The boarding record"): by the bus''s marshal of that day or whoever keeps transport, each tap on its own, the same tap once. Answers each tap''s id, whether it is dealt with, and saved, already, not_needed or the hint of its refusal; 20261224030000.';

-- ─── §5 not riding, and what was found out ──────────────────────────────────

-- Who may say it for a child: a parent who said the child is theirs, or
-- whoever keeps transport, when a parent called. A child who has left has no
-- place on a bus, so there is nothing left to say. Called only by the two below.
create function public.bus_not_riding_teller(p_school uuid, p_student uuid)
returns table (side text, guardian_id uuid, staff_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select who.* from (
    select 'family' as side, t.guardian_id, null::uuid as staff_id, t.name
      from public.child_leaving_teller(p_school, p_student) t
     where public.transport_on(p_school)
    union all
    select 'school', null, me.staff_id, me.name
      from public.bus_me(p_school) me
     where p_school in (select public.schools_i_keep_transport())
  ) who
   where exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school and st.archived_at is null)
   order by who.side limit 1;
$$;
revoke execute on function public.bus_not_riding_teller(uuid, uuid) from public, anon, authenticated, service_role;

-- Whether it is too late to say so: the bus to school has started, or the bus
-- home has left or the child is on it already.
create function public.bus_ride_begun(p_school uuid, p_student uuid, p_day date, p_trip text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.bus_places p
      join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
      join public.bus_journeys j on j.route_id = st.route_id and j.trip = p.trip and j.on_day = p_day
     where p.school_id = p_school and p.student_id = p_student and p.trip = p_trip
       and daterange(p.valid_from, p.valid_to, '[]') @> p_day
       and (p_trip = 'to_school' or j.left_at is not null
            or exists (select 1 from public.bus_standing(j.id) s where s.student_id = p_student and s.what <> 'not_here'))
  );
$$;
revoke execute on function public.bus_ride_begun(uuid, uuid, date, text) from public, anon, authenticated, service_role;

create function public.say_not_riding(p_school uuid, p_student uuid, p_day date, p_trips text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_who record;
  v_trip text;
begin
  select t.* into v_who from public.bus_not_riding_teller(p_school, p_student) t;
  if not found then
    raise exception 'only the child''s parents, or whoever keeps transport'
      using errcode = 'insufficient_privilege', hint = 'bus_not_riding_not_yours';
  end if;
  if p_day is null or p_day < v_today or p_day > v_today + 30 then
    raise exception 'from today, and within 30 days' using errcode = 'check_violation', hint = 'bus_day';
  end if;
  if coalesce(cardinality(p_trips), 0) = 0 or array_position(p_trips, null) is not null
     or not p_trips <@ array['to_school', 'to_home'] then
    raise exception 'to school, home, or both?' using errcode = 'check_violation', hint = 'bus_trip';
  end if;
  foreach v_trip in array p_trips loop
    if not exists (
      select 1 from public.bus_places p
       where p.student_id = p_student and p.school_id = p_school and p.trip = v_trip
         and daterange(p.valid_from, p.valid_to, '[]') @> p_day
    ) then
      raise exception 'the child has no place on a bus that day' using errcode = 'check_violation', hint = 'bus_no_place';
    end if;
    if public.bus_ride_begun(p_school, p_student, p_day, v_trip) then
      raise exception 'the bus is on its way' using errcode = 'check_violation', hint = 'bus_ride_begun';
    end if;
    -- Said twice, by one parent or by both, is said once.
    insert into public.bus_not_riding (school_id, student_id, on_day, trip, told_by_side, told_by_guardian_id, told_by_staff_id, told_by_name)
    values (p_school, p_student, p_day, v_trip, v_who.side, v_who.guardian_id, v_who.staff_id, v_who.name)
    on conflict (student_id, on_day, trip) where taken_back_at is null do nothing;
  end loop;
end;
$$;
revoke execute on function public.say_not_riding(uuid, uuid, date, text[]) from public, anon, service_role;
grant execute on function public.say_not_riding(uuid, uuid, date, text[]) to authenticated;
comment on function public.say_not_riding(uuid, uuid, date, text[]) is
  'Says that a child does not ride the bus on one day, to school, home or both, from today to 30 days ahead and until that bus is on its way: by a parent, or by whoever keeps transport; 20261224030000.';

create function public.take_back_not_riding(p_school uuid, p_student uuid, p_day date, p_trip text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_who record;
begin
  select t.* into v_who from public.bus_not_riding_teller(p_school, p_student) t;
  if not found then
    raise exception 'only the child''s parents, or whoever keeps transport'
      using errcode = 'insufficient_privilege', hint = 'bus_not_riding_not_yours';
  end if;
  if p_day < (now() at time zone 'Asia/Kolkata')::date or public.bus_ride_begun(p_school, p_student, p_day, p_trip) then
    raise exception 'the bus is on its way' using errcode = 'check_violation', hint = 'bus_ride_begun';
  end if;
  update public.bus_not_riding n
     set taken_back_at = clock_timestamp(), taken_back_by_guardian_id = v_who.guardian_id,
         taken_back_by_staff_id = v_who.staff_id, taken_back_by_name = v_who.name
   where n.school_id = p_school and n.student_id = p_student and n.on_day = p_day and n.trip = p_trip and n.taken_back_at is null;
end;
$$;
revoke execute on function public.take_back_not_riding(uuid, uuid, date, text) from public, anon, service_role;
grant execute on function public.take_back_not_riding(uuid, uuid, date, text) to authenticated;
comment on function public.take_back_not_riding(uuid, uuid, date, text) is
  'Takes back "Not riding" for one day and one way until that bus is on its way: by either parent or whoever keeps transport; 20261224030000.';

create function public.answer_bus_mark(p_mark uuid, p_answer text, p_student uuid default null, p_not_known boolean default false, p_about text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_answer text := nullif(btrim(regexp_replace(coalesce(p_answer, ''), '\s+', ' ', 'g')), '');
  v_mark public.bus_marks;
  v_journey public.bus_journeys;
  v_before uuid;
  v_me record;
begin
  select m.* into v_mark from public.bus_marks m where m.id = p_mark;
  if v_mark.id is null or v_mark.school_id not in (select public.schools_i_keep_transport()) then
    raise exception 'only whoever keeps transport' using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  select me.staff_id, me.name into v_me from public.bus_me(v_mark.school_id) me;
  if (v_answer is null and p_student is null and p_not_known is not true) or char_length(v_answer) > 300 then
    raise exception 'write what you found out, in at most 300 characters' using errcode = 'check_violation', hint = 'bus_answer_words';
  end if;
  if v_answer is not null and (p_about is null or p_about not in ('not_here', 'nobody_came', 'not_listed', 'other_stop', 'absent_in_class', 'to_check')) then
    raise exception 'say which news of the tap this answers' using errcode = 'check_violation', hint = 'bus_answer_about';
  end if;
  if p_student is not null or p_not_known then
    select j.* into v_journey from public.bus_journeys j where j.id = v_mark.journey_id for update;
    -- A tap that still stands: the page may be older than Kavita's undo. And a
    -- child who is at the school that day, and has not ridden this journey
    -- under their own name; or nobody, when the child named before was a mistake.
    if v_mark.what <> 'not_listed' or not exists (select 1 from public.bus_standing(v_journey.id) s where s.passenger_id = v_mark.passenger_id)
       or (p_student is not null) = coalesce(p_not_known, false) or (p_student is not null and (not exists (
      select 1 from public.student_admissions a
       where a.student_id = p_student and a.school_id = v_mark.school_id and a.entered_in_error_at is null
         and a.admitted_on <= v_journey.on_day and (a.left_on is null or a.left_on >= v_journey.on_day)
    ) or exists (
      select 1 from public.bus_marks m
       where m.journey_id = v_journey.id and m.student_id = p_student and m.passenger_id <> v_mark.passenger_id and m.undone_at is null
         and m.what <> 'not_here'
    ))) then
      raise exception 'not a child who can be the one who was not listed' using errcode = 'check_violation', hint = 'bus_answer_child';
    end if;
    -- The child was there after all: "Not here", tapped for the name on the list
    -- or written by Rahat, was a mistake. Also once the bus is empty.
    update public.bus_marks m
       set undone_at = clock_timestamp(), undone_by_staff_id = v_me.staff_id, undone_by_name = v_me.name
     where m.journey_id = v_journey.id and m.student_id = p_student and m.passenger_id <> v_mark.passenger_id and m.undone_at is null;
    select m.student_id into v_before from public.bus_marks m where m.id = v_mark.passenger_id;
    update public.bus_marks m set student_id = p_student
     where m.journey_id = v_journey.id and m.passenger_id = v_mark.passenger_id;
    if v_before is distinct from p_student then
      perform public.bus_was_not_on(v_journey.id, v_before, v_me.staff_id, v_me.name, true);
    end if;
  end if;
  insert into public.bus_answers (school_id, mark_id, answer, about, student_id, not_known, by_staff_id, by_name)
  values (v_mark.school_id, v_mark.id, v_answer, case when v_answer is not null then p_about end, p_student, coalesce(p_not_known, false), v_me.staff_id, v_me.name);
end;
$$;
revoke execute on function public.answer_bus_mark(uuid, text, uuid, boolean, text) from public, anon, service_role;
grant execute on function public.answer_bus_mark(uuid, text, uuid, boolean, text) to authenticated;
comment on function public.answer_bus_mark(uuid, text, uuid, boolean, text) is
  'Whoever keeps transport writes what they found out about a tap (where a child who is not on the bus is), which the child''s family and Class teacher read, or says which child one who was not listed is, or that it is not known after all; 20261224030000.';

-- ─── §6 what each person reads ──────────────────────────────────────────────

create function public.my_bus_journeys(p_school uuid)
returns table (bus_id uuid, route_id uuid, trip text, started_at timestamptz, left_at timestamptz, finished_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct m.bus_id, j.route_id, j.trip, j.started_at, j.left_at, j.finished_at
    from public.my_bus_routes_today() m
    join public.bus_journeys j on j.route_id = m.route_id and j.school_id = m.school_id and j.trip = m.trip
   where m.school_id = p_school and j.on_day = (now() at time zone 'Asia/Kolkata')::date;
$$;
revoke execute on function public.my_bus_journeys(uuid) from public, anon, service_role;
grant execute on function public.my_bus_journeys(uuid) to authenticated;
comment on function public.my_bus_journeys(uuid) is
  'Today''s journeys of the signed-in driver''s or marshal''s own bus: started, left the school, finished; 20261224030000.';

-- The driver reads who is on the list and who is on board. Why a child is
-- away, to whom one was handed and what was written are the marshal's.
create function public.my_bus_day(p_school uuid)
returns table (
  bus_id uuid, route_id uuid, trip text, passenger_id uuid, student_id uuid, child text, section text, not_listed boolean,
  stop_id uuid, why_not text, is_new boolean, needs_person boolean, mark_id uuid, state text, state_at timestamptz,
  state_stop text, to_name text, note text
)
language sql stable security definer set search_path = '' as $$
  select m.bus_id, m.route_id, r.trip, r.passenger_id, r.student_id, r.child, r.section, r.not_listed, r.stop_id,
         case when m.job = 'marshal' then r.why_not when r.why_not is not null then 'not_today' end,
         r.is_new, r.needs_person, r.mark_id, r.state, r.state_at, r.state_stop,
         case when m.job = 'marshal' then r.to_name end, case when m.job = 'marshal' then r.note end
    from public.my_bus_routes_today() m
   cross join lateral public.bus_day_rows(p_school, m.route_id, m.trip, (now() at time zone 'Asia/Kolkata')::date) r
   where m.school_id = p_school
   order by r.trip desc, r.child;
$$;
revoke execute on function public.my_bus_day(uuid) from public, anon, service_role;
grant execute on function public.my_bus_day(uuid) to authenticated;
comment on function public.my_bus_day(uuid) is
  'Everyone on the list of the signed-in driver''s or marshal''s own bus today, each way: the stop, whether the child is expected and why not (the driver reads only not_today), whether the child is new, whether the child is only handed to a person, and the last tap. A child collected early is not on it; 20261224030000.';

-- What keeps a child safe on the road. To the marshal only while the journey
-- is on; to whoever keeps transport all that day. No illness, no medicine and
-- no note is in it (the owner, 14 and 16 December 2026).
create function public.bus_safety(p_school uuid, p_route uuid, p_trip text)
returns table (student_id uuid, blood_group text, allergies text, phones jsonb, may_collect jsonb)
language sql stable security definer set search_path = '' as $$
  select r.student_id, nullif(btrim(h.blood_group), ''), nullif(btrim(h.allergies), ''),
         coalesce((
           select jsonb_agg(jsonb_build_object('name', c.name, 'relation', c.relation, 'phone', c.phone) order by c.place, c.name)
             from (
               select 0 as place, w.name, w.relation, w.phone from public.bus_may_collect(p_school, r.student_id) w where w.guardian_id is not null
               union all
               select e.position, e.full_name, e.relation, e.phone from public.student_emergency_contacts e
                where e.student_id = r.student_id and e.school_id = p_school
             ) c where nullif(btrim(c.phone), '') is not null
         ), '[]'),
         case when p_trip = 'to_home' then coalesce((
           select jsonb_agg(jsonb_build_object('guardian', w.guardian_id, 'person', w.person_id, 'name', w.name, 'relation', w.relation)
                            order by w.person_id is not null, w.name)
             from public.bus_may_collect(p_school, r.student_id) w
         ), '[]') else '[]' end
    from (select (now() at time zone 'Asia/Kolkata')::date as today) d
   cross join lateral public.bus_day_rows(p_school, p_route, p_trip, d.today) r
    left join public.student_health h on h.student_id = r.student_id and h.school_id = p_school
   where r.student_id is not null
     and (p_school in (select public.schools_i_keep_transport())
          or exists (
            select 1 from public.my_bus_routes_today() m
              join public.bus_journeys j on j.route_id = m.route_id and j.school_id = m.school_id and j.trip = m.trip
             where m.school_id = p_school and m.route_id = p_route and m.trip = p_trip and m.job = 'marshal'
               and j.on_day = d.today and j.finished_at is null));
$$;
revoke execute on function public.bus_safety(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.bus_safety(uuid, uuid, text) to authenticated;
comment on function public.bus_safety(uuid, uuid, text) is
  'For each child on one of today''s journeys: blood group, allergies, the phones of the family and the emergency contacts and, on the way home, who may collect the child. For the bus''s marshal while the journey is on, and whoever keeps transport; never a condition or a medicine; 20261224030000.';

-- Every journey of the school's buses on a day, begun or not, for the
-- Transport in-charge and the principal. A past day keeps its bus's name of
-- that day and its driver and marshal, also once the bus is removed.
create function public.bus_day(p_school uuid, p_day date)
returns table (
  route_id uuid, route text, bus_id uuid, bus text, trip text, first_at time, last_at time, driver text, marshal text,
  started_at timestamptz, left_at timestamptz, finished_at timestamptz,
  expected integer, on_board integer, not_here integer, unmarked integer
)
language sql stable security definer set search_path = '' as $$
  with times as materialized (
    select st.route_id, t.trip, min(t.at) as first_at, max(t.at) as last_at
      from public.bus_stops st
      join public.bus_stop_times t on t.stop_id = st.id and daterange(t.valid_from, t.valid_to, '[]') @> p_day
     where st.school_id = p_school and st.removed_at is null
     group by st.route_id, t.trip
  ), runs as (
    select r.id as route_id, coalesce(j.route, r.name) as route, coalesce(j.bus_id, rb.bus_id) as bus_id, j.bus, t.trip, times.first_at, times.last_at,
           j.started_at, j.left_at, j.finished_at
      from public.bus_routes r
     cross join (values ('to_school'), ('to_home')) as t(trip)
      left join public.bus_journeys j on j.route_id = r.id and j.trip = t.trip and j.on_day = p_day
      left join public.bus_route_buses rb on rb.route_id = r.id and daterange(rb.valid_from, rb.valid_to, '[]') @> p_day
      left join times on times.route_id = r.id and times.trip = t.trip
     where r.school_id = p_school and (j.id is not null or (r.removed_at is null and rb.bus_id is not null and times.first_at is not null))
       and (p_school in (select public.schools_i_keep_transport())
            or (p_school in (select public.schools_i_principal()) and public.transport_on(p_school)))
  ), crew as materialized (
    select c.bus_id, c.job, st.full_name as name
      from public.bus_crew_on(p_school, p_day) c join public.staff st on st.id = c.staff_id
  ), standing as materialized (
    select j.route_id, j.trip, s.student_id, s.what
      from public.bus_standing_on(p_school, p_day) s join public.bus_journeys j on j.id = s.journey_id
  ), listed as materialized (
    select l.route_id, l.trip, count(*)::int as expected, count(*) filter (where s.what is null)::int as unmarked
      from public.bus_day_list(p_school, null, null, p_day) l
      left join standing s on s.route_id = l.route_id and s.trip = l.trip and s.student_id = l.student_id
     where l.why_not is null
     group by l.route_id, l.trip
  ), marked as materialized (
    select s.route_id, s.trip, count(*) filter (where s.what in ('on', 'not_listed', 'nobody_came'))::int as on_board,
           count(*) filter (where s.what = 'not_here')::int as not_here
      from standing s group by s.route_id, s.trip
  )
  select runs.route_id, runs.route, b.id, coalesce(runs.bus, b.name), runs.trip, runs.first_at, runs.last_at,
         (select crew.name from crew where crew.bus_id = b.id and crew.job = 'driver' limit 1),
         (select crew.name from crew where crew.bus_id = b.id and crew.job = 'marshal' limit 1),
         runs.started_at, runs.left_at, runs.finished_at,
         coalesce(listed.expected, 0), coalesce(marked.on_board, 0), coalesce(marked.not_here, 0), coalesce(listed.unmarked, 0)
    from runs
    join public.buses b on b.id = runs.bus_id
    left join listed on listed.route_id = runs.route_id and listed.trip = runs.trip
    left join marked on marked.route_id = runs.route_id and marked.trip = runs.trip
   order by runs.trip desc, runs.first_at, b.name, runs.route;
$$;
revoke execute on function public.bus_day(uuid, date) from public, anon, service_role;
grant execute on function public.bus_day(uuid, date) to authenticated;
comment on function public.bus_day(uuid, date) is
  'Each journey of a school''s buses on a day, begun or not: bus, driver, marshal, when it started, left and finished, and how many children are expected, on board, not here and without a tap; for whoever keeps transport and the principal; 20261224030000.';

create function public.bus_day_children(p_school uuid, p_day date, p_route uuid, p_trip text)
returns table (
  passenger_id uuid, student_id uuid, child text, section text, not_listed boolean, stop_id uuid, why_not text,
  is_new boolean, needs_person boolean, mark_id uuid, state text, state_at timestamptz, state_stop text,
  at_other_stop boolean, to_name text, to_relation text, note text, marked_by text, to_check text
)
language sql stable security definer set search_path = '' as $$
  select r.passenger_id, r.student_id, r.child, r.section, r.not_listed, r.stop_id, r.why_not, r.is_new, r.needs_person,
         r.mark_id, r.state, r.state_at, r.state_stop, r.at_other_stop, r.to_name, r.to_relation, r.note, r.marked_by, r.to_check
    from public.bus_day_rows(p_school, p_route, p_trip, p_day) r
   where p_school in (select public.schools_i_keep_transport())
      or (p_school in (select public.schools_i_principal()) and public.transport_on(p_school))
   order by r.child;
$$;
revoke execute on function public.bus_day_children(uuid, date, uuid, text) from public, anon, service_role;
grant execute on function public.bus_day_children(uuid, date, uuid, text) to authenticated;
comment on function public.bus_day_children(uuid, date, uuid, text) is
  'Everyone on one journey''s list on a day, with each one''s last tap and why it is to be checked (no_tap: nobody tapped, Rahat wrote it); for whoever keeps transport and the principal; 20261224030000.';

-- What was found out about a tap, oldest first.
create function public.bus_answers_to(p_mark uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('answer', a.answer, 'about', a.about, 'by', a.by_name, 'at', a.at) order by a.at), '[]')
    from public.bus_answers a where a.mark_id = p_mark and a.answer is not null;
$$;
revoke execute on function public.bus_answers_to(uuid) from public, anon, authenticated, service_role;

-- A child's own record, for the same people as child_bus(). A tap that was
-- undone is on the school's record only: the family would read it as true.
-- What was found out follows to the family where the family was told of the
-- tap (bus_news(): not on the bus home, nobody came); what was written of a
-- child marked absent, or of another stop, is for the school's people. So is why
-- a tap is to be checked, but for no_tap: nobody tapped "Not here", Rahat wrote
-- it, and the family reads that too.
create function public.child_bus_record(p_school uuid, p_student uuid, p_from date, p_until date)
returns table (
  on_day date, trip text, bus text, mark_id uuid, what text, at timestamptz, stop text, at_other_stop boolean,
  to_name text, to_relation text, note text, by_name text, to_check text, undone_at timestamptz, undone_by text, answers jsonb
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_school boolean;
begin
  v_school := p_school in (select public.schools_i_keep_transport())
    or (public.transport_on(p_school)
        and (p_school in (select public.schools_i_principal()) or p_student in (select public.children_i_class_teach())));
  if (
    exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school)
    and (v_school or (public.transport_on(p_school) and public.is_guardian_of(p_school, p_student)))
  ) is not true then
    raise exception 'not yours to see' using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  return query
    select j.on_day, j.trip, j.bus, m.id, m.what, m.at, m.stop, m.at_other_stop, m.to_name, m.to_relation, m.note, m.by_name,
           case when v_school or m.to_check = 'no_tap' then m.to_check end, m.undone_at, m.undone_by_name,
           case when v_school or (m.what in ('not_here', 'nobody_came') and (m.to_check is null or j.trip = 'to_home')) then public.bus_answers_to(m.id) else '[]'::jsonb end
      from public.bus_marks m
      join public.bus_journeys j on j.id = m.journey_id
     where m.student_id = p_student and m.school_id = p_school
       and j.on_day between p_from and p_until
       and (v_school or m.undone_at is null)
     order by j.on_day desc, j.trip desc, m.seq
     limit 1000;
end;
$$;
revoke execute on function public.child_bus_record(uuid, uuid, date, date) from public, anon, service_role;
grant execute on function public.child_bus_record(uuid, uuid, date, date) to authenticated;
comment on function public.child_bus_record(uuid, uuid, date, date) is
  'A child''s boarding record between two days: each tap with its time, stop and, when handed over, to whom, whether it is to be checked (no_tap: nobody tapped, Rahat wrote it), and what was found out; for the child''s family (without the taps undone), whoever keeps transport, the principal and the child''s Class teacher today; 20261224030000.';

create function public.child_not_riding(p_school uuid, p_student uuid)
returns table (on_day date, trip text, told_by_side text, told_by_name text, told_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.on_day, n.trip, n.told_by_side, n.told_by_name, n.told_at
    from public.bus_not_riding n
   where n.school_id = p_school and n.student_id = p_student and n.taken_back_at is null
     and n.on_day >= (now() at time zone 'Asia/Kolkata')::date
     and (p_school in (select public.schools_i_keep_transport())
          or (public.transport_on(p_school) and (
                public.is_guardian_of(p_school, p_student)
                or p_school in (select public.schools_i_principal())
                or p_student in (select public.children_i_class_teach()))))
   order by n.on_day, n.trip desc;
$$;
revoke execute on function public.child_not_riding(uuid, uuid) from public, anon, service_role;
grant execute on function public.child_not_riding(uuid, uuid) to authenticated;
comment on function public.child_not_riding(uuid, uuid) is
  'The days from today on which a child does not ride the bus, one way each, and who said so; for the child''s family, whoever keeps transport, the principal and the child''s Class teacher today; 20261224030000.';

-- What each person is told about, from a day on, with where the child is now
-- and what was found out:
--   not_here         should be on the bus home and is not: the family, the
--                    Class teacher and whoever keeps transport, at one moment;
--   nobody_came      for a child at the stop: the family and whoever keeps transport;
--   absent_in_class  got on the bus to school and is marked absent: the Class
--                    teacher, the office and whoever keeps transport;
--   other_stop       got on or off at another stop,
--   not_listed       got on without being on the list, and
--   to_check         a tap that arrived late and no longer fitted what the
--                    school's records say (bus_marks.to_check): whoever keeps
--                    transport. A child who had no tap when the bus home left
--                    is not_here, and told as that.
-- "Not here" on the way to school is on the record and tells nobody: the child
-- is at home with the family.
create function public.bus_news(p_school uuid, p_from date)
returns table (
  kind text, mark_id uuid, on_day date, trip text, bus text, student_id uuid, child text, section text,
  at timestamptz, stop text, note text, to_check text, by_name text, now_what text, now_at timestamptz, now_with text, now_bus text, answers jsonb
)
language sql stable security definer set search_path = '' set jit = off as $$
  with me as materialized (
    select p_school in (select public.schools_i_keep_transport()) as keeper, public.transport_on(p_school) as is_on,
           (now() at time zone 'Asia/Kolkata')::date as today
  ), taught as materialized (
    select c.id from public.children_i_class_teach() as c(id) where (select me.is_on from me)
  ), office as materialized (
    select c.id from public.children_in_scope('pupils.admit') as c(id) where (select me.is_on from me)
  ), family as materialized (
    select sg.student_id as id from public.guardians g
      join public.student_guardians sg on sg.guardian_id = g.id and sg.school_id = g.school_id
     where g.school_id = p_school and g.user_id = (select auth.uid())
       and (select me.is_on from me) and public.is_guardian_of(p_school, sg.student_id)
  ), taps as materialized (
    -- For whoever keeps transport and the office, the days' journeys; for a
    -- family and a Class teacher their own children's taps alone, because
    -- every family's phone asks this. The last day is named so that the
    -- database reads those days and not the whole year.
    select m.*, j.on_day, j.trip, j.bus
      from public.bus_journeys j
      join public.bus_marks m on m.journey_id = j.id and m.undone_at is null
     where j.school_id = p_school and j.on_day >= p_from and j.on_day <= (select me.today from me)
       and ((select me.keeper from me) or exists (select 1 from office))
    union
    select m.*, j.on_day, j.trip, j.bus
      from public.bus_marks m
      join public.bus_journeys j on j.id = m.journey_id
     where m.student_id = any (array(select taught.id from taught union select family.id from family))
       and m.school_id = p_school and m.undone_at is null and j.on_day >= p_from
  ), told as materialized (
    select k.kind, t.*
      from taps t
     cross join lateral (
       select 'not_here' as kind where t.what = 'not_here' and t.trip = 'to_home'
       union all select 'nobody_came' where t.what = 'nobody_came'
       union all select 'not_listed' where t.what = 'not_listed'
       union all select 'other_stop' where t.at_other_stop
       union all select 'to_check' where t.to_check is not null and not (t.what = 'not_here' and t.trip = 'to_home')
       union all select 'absent_in_class'
        where t.trip = 'to_school' and t.what in ('on', 'not_listed')
          and exists (
            select 1 from public.attendance a
             where a.student_id = t.student_id and a.school_id = p_school and a.day = t.on_day and a.slot = 'day'
               and a.status in ('absent', 'approved_leave', 'medical_leave'))
          and not exists (
            select 1 from public.early_collections c
             where c.student_id = t.student_id and c.school_id = p_school and c.collected_on = t.on_day and c.in_error_at is null)
     ) k
     where (select me.keeper from me)
        or (k.kind in ('not_here', 'absent_in_class') and t.student_id in (select taught.id from taught))
        or (k.kind = 'absent_in_class' and t.student_id in (select office.id from office))
        or (k.kind in ('not_here', 'nobody_came') and t.student_id in (select family.id from family))
  )
  select t.kind, t.id, t.on_day, t.trip, t.bus, t.student_id,
         coalesce(child.full_name, (select m.note from public.bus_marks m where m.id = t.passenger_id)),
         public.bus_child_section(t.student_id, t.on_day), t.at, t.stop, t.note, t.to_check, t.by_name, s.what, s.at, s.to_name, s.bus, public.bus_answers_to(t.id)
    from told t
   cross join lateral (
     -- Where the child is now. One who is not here on Bus 4 may be on Bus 7,
     -- also when that bus tapped the child first.
     select here.* from (
       (select distinct on (m.journey_id) m.what, m.at, m.to_name, m.seq, j.bus
          from public.bus_marks m
          join public.bus_journeys j on j.id = m.journey_id and j.on_day = t.on_day and j.trip = t.trip
         where m.student_id = t.student_id and m.school_id = p_school and m.undone_at is null
         order by m.journey_id, m.seq desc)
       union all
       select x.what, x.at, x.to_name, x.seq, t.bus from public.bus_standing(t.journey_id) x
        where t.student_id is null and x.passenger_id = t.passenger_id
     ) here
     order by here.what = 'not_here', here.at desc, here.seq desc
     limit 1
   ) s
    left join public.students child on child.id = t.student_id
   order by t.at desc
   limit 1000;
$$;
revoke execute on function public.bus_news(uuid, date) from public, anon, service_role;
grant execute on function public.bus_news(uuid, date) to authenticated;
comment on function public.bus_news(uuid, date) is
  'What the signed-in person is told about the school''s buses from a day on: a child who is not on the bus home, for whom nobody came, who got on the bus and is marked absent, who got on or off at another stop or was not listed, or whose tap arrived late and is to be checked, with where the child is now and what was found out. Each person reads their own children''s, whoever keeps transport all; 20261224030000.';
