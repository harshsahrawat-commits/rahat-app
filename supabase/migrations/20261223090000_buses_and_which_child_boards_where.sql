-- Transport, part 1: the school's buses, which child boards which bus from
-- which day, and a log of every change (docs/transport.md).
--
-- WHY THIS EXISTS. Mr Khan, the Transport in-charge, keeps the bus lists on
-- paper: Bus 4 with Ramesh (driver) and Kavita (marshal), the route "Rohini
-- Sector 21", its stops and their times, and which child boards where. When
-- Aarav changes his bus from February, three lists change by hand, and his
-- mother asks the office which bus he is on. Rahat held nothing about
-- transport: the tick "transport.manage" was reserved as "Not in Rahat yet".
-- The owner chose to build transport now (22 December 2026).
--
-- The owner decided:
--   21 Nov  Each bus has a set route, and besides the driver a marshal who
--           sees that every child boards and gets down.
--   5 Dec   Drivers and marshals see only the children on their own bus
--           (audit F-042).
--   21 Dec  Fees charges the bus band. Transport never changes a fee.
--   22 Dec  The bus driver and the marshal become two user types of their
--           own (in place of audit F-043 of 5 December, on record with no
--           sign-in). That is a later part: until it lands they are on record
--           only, so that nobody signs in as a driver and sees every child.
--   22 Dec  Routes can change, for some days or for good. The families and
--           the school are told, and the log records each change.
--
-- WHAT IT DOES.
--   §1 The module "transport" in the library, transport_on() and
--      schools_i_keep_transport(); keeping transport is given or taken for
--      the whole school only.
--   §1b Drivers, conductors and bus attendants are post titles on record only
--      (the Support kind, which never signs in), no longer the Transport
--      kind's: that kind keeps every child's place, and is the Transport
--      in-charge's. Until drivers and marshals get user types of their own.
--   §2 buses (with their seats), bus_routes and bus_stops. Which bus runs a
--      route (bus_route_buses) and when the bus is at a stop
--      (bus_stop_times) each hold from a day until a day.
--   §3 bus_crew: a bus's driver and its marshal, each from a day until a day.
--      A person's last day at the school ends their turn (bus_crew_dated()).
--   §4 bus_places: a child's place, one for the journey to school and one for
--      the journey home, each at a stop from a day until a day.
--   §5 bus_changes, the log: who changed what, from which day until which,
--      why, and what it was before. bus_ride_changes: each child whose bus,
--      stop or time a change made different, which is what the family is told.
--   §6 to §9 The one way a change is made: for good, or for some days after
--      which what ran before runs again. Never two buses at once for a
--      child's journey, and never more children on a route than its bus has
--      seats on any day.
--   §10 Who reads what, and child_bus(), the family's answer.
--
-- WHO SEES WHAT. A child's place and its changes: whoever keeps transport
-- (the Transport kind, the admin), the principal, the child's Class teacher
-- today, and the family, who read their own child's bus, stop and times
-- through child_bus() and bus_rides_changed() alone. The driver and marshal
-- of the bus read the child's place on the days the child rides it, when they
-- sign in. Buses, routes, stops, drivers, marshals and their changes: the
-- school's staff. Nothing at all while the module is off.
--
-- WHO WRITES. Whoever keeps transport. A bus is written through the table
-- rules, as are a route's and a stop's name and their removal; everything
-- with a day goes only through the functions of §8, which keep the days and
-- the seats right. Every change writes its own line in the log.
--
-- HINTS raised here, put into words by the screens: transport_not_yours,
-- transport_removed, bus_has_routes, bus_stop_in_use, bus_full, bus_job,
-- bus_day, bus_trip, bus_crew_begun, bus_crew_elsewhere, bus_crew_not_here,
-- bus_place_begun, bus_child_not_here, bus_stop_no_time, bus_route_no_bus,
-- bus_route_in_use, bus_no_place.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and functions that app
-- never reads; one row in rahat_modules; two new triggers, on an admission's
-- last day and on a member of staff's days, which find nothing to end while
-- nobody is on a bus. Two checks on existing tables: staff_abilities
-- (transport.manage for the whole school only) and staff_kinds (never on a
-- kind that reaches only its own children). The Staff page could have saved
-- either, so a school that did stops this migration, and nothing is changed;
-- production holds no school, and the Transport kind reaches every child.
-- Until the app that goes with it is deployed, the Kinds page refuses that
-- tick on such a kind with the words "One of those isn't something a kind can
-- do." Three post titles move from the Transport kind to the Support kind in a
-- school where nobody holds them. One that somebody holds stays as it is, with
-- its holder: the admin puts that person on the Support kind with a title of
-- the school's own on the Staff page, or leaves them until Driver and Marshal
-- are user types.
--
-- REVERSE: supabase/reverse/20261223090000_buses_and_which_child_boards_where.sql.

set lock_timeout = '10s';

-- ─── §1 the module and who keeps transport ──────────────────────────────────

insert into public.rahat_modules (key, name, what_it_does) values (
  'transport', 'Transport',
  'The school''s buses with their driver and marshal, each route''s stops and times, and which child boards where from which day.'
);

-- Whether the transport module is switched on for a school today. It answers
-- only the school's own staff and families, as fees_on() does; to anyone
-- else every school's transport is off.
create or replace function public.transport_on(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.school_modules m
     where m.school_id = s and m.module_key = 'transport' and m.switched_off_at is null
  ) and (
    public.is_school_staff(s)
    or exists (
      select 1 from public.guardians g
       where g.school_id = s and g.user_id = (select auth.uid())
    )
  );
$$;
revoke execute on function public.transport_on(uuid) from public, anon, service_role;
grant execute on function public.transport_on(uuid) to authenticated;
comment on function public.transport_on(uuid) is
  'Whether the transport module is switched on for the school (docs/transport.md): while it is off, nobody reads or writes any bus or place.';

-- The schools where the signed-in person keeps transport today: the tick
-- transport.manage by their kind, an ability given to them or being the
-- admin, the rule has_ability() keeps; from their joining day; and only where
-- the module is on. A helper, so a table's rule asks once per request.
create or replace function public.schools_i_keep_transport() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
  where (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
    and public.has_ability(me.school_id, 'transport.manage')
    and public.transport_on(me.school_id);
$$;
revoke execute on function public.schools_i_keep_transport() from public, anon, service_role;
grant execute on function public.schools_i_keep_transport() to authenticated;
comment on function public.schools_i_keep_transport() is
  'The schools where the signed-in person keeps transport today (the Transport kind, the admin, anyone given it), with the transport module on.';

-- The schools whose buses, routes and stops the signed-in person reads: every
-- school they work at today where the module is on. No child is named there.
create or replace function public.schools_whose_buses_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id
  from public.my_staffing() me
  where public.is_school_staff(me.school_id) and public.transport_on(me.school_id);
$$;
revoke execute on function public.schools_whose_buses_i_see() from public, anon, service_role;
grant execute on function public.schools_whose_buses_i_see() to authenticated;
comment on function public.schools_whose_buses_i_see() is
  'The schools where the signed-in person works today and the transport module is on: they read its buses, routes and stops, which name no child.';

-- Keeping transport is the school's, as keeping fees is: has_ability() reads
-- a given ability as the whole school's, so one given "for 4-A" would show
-- every child's bus. For the same reason a kind that reaches only its own
-- children (the Teacher kind) cannot hold it.
alter table public.staff_abilities
  add constraint staff_abilities_transport_whole_school check (code <> 'transport.manage' or scope = 'school');
alter table public.staff_kinds
  add constraint staff_kinds_transport_whole_school check (reach = 'school' or not ('transport.manage' = any(codes)));

-- ─── §1b drivers and bus attendants are on record only ──────────────────────
-- Keeping transport reads and changes every child's place on a bus, and
-- Rahat's own list put drivers, conductors and bus attendants on the kind
-- that does. The owner decided on 22 December 2026 that the driver and the
-- marshal become two user types of their own, seeing only their own bus. Until
-- that part lands they are on the school's record with no sign-in, as audit
-- F-043 left them on 5 December, and only the Transport in-charge keeps
-- transport. The same lists as lib/school/presets.ts and
-- lib/permissions/catalogue.ts; tests keep them equal.

-- seed_default_staff_designations() as 20261003120000 left it, the three
-- titles under Support.
create or replace function public.seed_default_staff_designations(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_designations
    (school_id, kind_id, built_in_key, name, sort_order, usual_level_from, usual_level_to)
  select s, k.id, d.key, d.name, d.sort_order, d.lo, d.hi
  from (values
    ('admin', 'school_administrator', 'School Administrator', 10, null::smallint, null::smallint),
    ('principal', 'principal', 'Principal', 20, null, null),
    ('principal', 'vice_principal', 'Vice Principal', 21, null, null),
    ('principal', 'headmistress', 'Headmistress', 22, null, null),
    ('principal', 'headmaster', 'Headmaster', 23, null, null),
    ('principal', 'in_charge', 'In-charge', 24, null, null),
    ('teacher', 'pgt', 'PGT', 30, 11, 12),
    ('teacher', 'tgt', 'TGT', 31, 6, 10),
    ('teacher', 'prt', 'PRT', 32, 1, 5),
    ('teacher', 'ntt', 'NTT', 33, -3, 0),
    ('teacher', 'pet', 'PET', 34, null, null),
    ('counselor', 'counsellor_wellness_teacher', 'Counsellor & Wellness Teacher', 40, null, null),
    ('counselor', 'career_counsellor', 'Career Counsellor', 41, null, null),
    ('counselor', 'special_educator', 'Special Educator', 42, null, null),
    ('office', 'administrative_officer', 'Administrative Officer', 50, null, null),
    ('office', 'office_superintendent', 'Office Superintendent', 51, null, null),
    ('office', 'head_clerk', 'Head Clerk', 52, null, null),
    ('office', 'upper_division_clerk', 'Upper Division Clerk', 53, null, null),
    ('office', 'lower_division_clerk', 'Lower Division Clerk', 54, null, null),
    ('office', 'admissions_clerk', 'Admissions Clerk', 55, null, null),
    ('office', 'receptionist', 'Receptionist', 56, null, null),
    ('accounts', 'accounts_officer', 'Accounts Officer', 60, null, null),
    ('accounts', 'accountant', 'Accountant', 61, null, null),
    ('accounts', 'cashier', 'Cashier', 62, null, null),
    ('medical', 'medical_officer', 'Medical Officer', 70, null, null),
    ('medical', 'nurse', 'Nurse', 71, null, null),
    ('medical', 'compounder', 'Compounder', 72, null, null),
    ('library_lab', 'librarian', 'Librarian', 80, null, null),
    ('library_lab', 'library_assistant', 'Library Assistant', 81, null, null),
    ('library_lab', 'laboratory_assistant', 'Laboratory Assistant', 82, null, null),
    ('library_lab', 'laboratory_technical_assistant', 'Laboratory Technical Assistant', 83, null, null),
    ('library_lab', 'lab_attendant', 'Lab Attendant', 84, null, null),
    ('transport', 'transport_in_charge', 'Transport In-charge', 90, null, null),
    ('support', 'driver', 'Driver', 91, null, null),
    ('support', 'conductor', 'Conductor', 92, null, null),
    ('support', 'bus_attendant', 'Bus Attendant', 93, null, null),
    ('support', 'multi_tasking_staff', 'Multi-Tasking Staff (Peon)', 100, null, null),
    ('support', 'security_guard', 'Security Guard', 101, null, null),
    ('support', 'night_watchman', 'Night Watchman', 102, null, null),
    ('support', 'housekeeping', 'Housekeeping', 103, null, null),
    ('support', 'gardener', 'Gardener', 104, null, null),
    ('support', 'maintenance', 'Maintenance', 105, null, null)
  ) as d(kind_key, key, name, sort_order, lo, hi)
  join public.staff_kinds k on k.school_id = s and k.built_in_key = d.kind_key
  -- A preset the school already has, renamed or stopped, is left alone.
  where not exists (
    select 1 from public.staff_designations x where x.school_id = s and x.built_in_key = d.key
  )
  -- A title the school typed by hand with a preset's name becomes that preset.
  on conflict (school_id, lower(name)) do update
    set kind_id = coalesce(public.staff_designations.kind_id, excluded.kind_id),
        built_in_key = excluded.built_in_key,
        usual_level_from = coalesce(public.staff_designations.usual_level_from, excluded.usual_level_from),
        usual_level_to = coalesce(public.staff_designations.usual_level_to, excluded.usual_level_to)
    where public.staff_designations.built_in_key is null;
$$;
revoke execute on function public.seed_default_staff_designations(uuid) from public, anon, authenticated, service_role;

-- seed_default_staff_kinds() as 20261222040000 left it, the Transport and
-- Support kinds described anew.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up, manages staff and can do any of the school''s work. Sees every record.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; takes a Section''s attendance and enters and publishes the marks of the groups they teach; receives the board''s circulars; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published',
           'health.see', 'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
           'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
           'documents.issue_forms', 'documents.issue_other', 'circulars.receive'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.see',
           'remarks.write', 'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.see',
           'remarks.write'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'notices.send', 'documents.capture', 'tasks.review'],
     'school', false),
    (s, 'accounts', 'custom', 'Accounts',
     'Accountant and fee clerk: looks after salaries, finds any child and, when fees are built, keeps the fee ledger.',
     array['pay.manage', 'fees.manage'],
     'school', false),
    (s, 'medical', 'custom', 'Medical',
     'Nurse and doctor: finds any child, and sees and records every child''s health information.',
     array['health.manage'],
     'school', false),
    (s, 'library_lab', 'custom', 'Library and laboratory',
     'Librarian and laboratory staff: finds any child and, when built, keeps the library.',
     array['library.manage'],
     'school', false),
    (s, 'transport', 'custom', 'Transport',
     'Transport in-charge: finds any child, and keeps the buses, their routes and stops, and who rides them.',
     array['transport.manage'],
     'school', false),
    (s, 'support', 'custom', 'Support, no access',
     'Drivers, conductors, bus attendants, housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

-- Every school's own copy, where it kept Rahat's words.
update public.staff_kinds k
  set description = 'Transport in-charge: finds any child, and keeps the buses, their routes and stops, and who rides them.'
  where k.built_in_key = 'transport'
    and k.description = 'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.';
update public.staff_kinds k
  set description = 'Drivers, conductors, bus attendants, housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.'
  where k.built_in_key = 'support'
    and k.description = 'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.';

-- A title somebody holds is left with its holder: a title of another kind
-- than its holder's is refused (staff_designation_guard()).
update public.staff_designations d
  set kind_id = support.id
  from public.staff_kinds transport, public.staff_kinds support
  where d.built_in_key in ('driver', 'conductor', 'bus_attendant')
    and transport.id = d.kind_id and transport.built_in_key = 'transport'
    and support.school_id = d.school_id and support.built_in_key = 'support'
    and not exists (select 1 from public.staff st where st.designation_id = d.id);

-- ─── §2 buses, routes and stops ─────────────────────────────────────────────

-- A bus and the number of children it takes. Rahat never guesses the number:
-- the school types it.
create table public.buses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  number_plate text,
  seats smallint not null,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint buses_name_check check (name = btrim(name) and char_length(name) between 1 and 40),
  constraint buses_plate_check check (number_plate = btrim(number_plate) and char_length(number_plate) between 1 and 20),
  constraint buses_seats_check check (seats between 1 and 100)
);
create index buses_school_idx on public.buses (school_id);
create unique index buses_one_name on public.buses (school_id, lower(name)) where removed_at is null;
comment on table public.buses is
  'A school''s bus (docs/transport.md): its name, number plate and seats, the number of children the school says it takes. removed_at: no longer used; the row and its past places stay.';

-- A route, such as "Rohini Sector 21". Which bus runs it is dated, below.
create table public.bus_routes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  constraint bus_routes_name_check check (name = btrim(name) and char_length(name) between 1 and 80)
);
create index bus_routes_school_idx on public.bus_routes (school_id);
create unique index bus_routes_one_name on public.bus_routes (school_id, lower(name)) where removed_at is null;
comment on table public.bus_routes is
  'A route of the school''s buses, such as "Rohini Sector 21". Which bus runs it on which days: bus_route_buses.';

-- The bus that runs a route, from a day until a day: Bus 9 can run Bus 4's
-- route for the week Bus 4 is in the workshop. A bus may run a second route
-- (Balvatika, once the older children are dropped); each is a journey of its
-- own, so its seats are counted on their own. On a day with no row the route
-- does not run.
create table public.bus_route_buses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  route_id uuid not null,
  bus_id uuid not null,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (route_id, school_id) references public.bus_routes(id, school_id) on delete cascade,
  foreign key (bus_id, school_id) references public.buses(id, school_id) on delete cascade,
  constraint bus_route_buses_days_check check (valid_to is null or valid_to >= valid_from)
);
create index bus_route_buses_route_idx on public.bus_route_buses (route_id, school_id);
create index bus_route_buses_bus_idx on public.bus_route_buses (bus_id, school_id);
create index bus_route_buses_school_idx on public.bus_route_buses (school_id);
create unique index bus_route_buses_one_open on public.bus_route_buses (route_id) where valid_to is null;
comment on table public.bus_route_buses is
  'Which bus runs a route, from a day until a day (or open), one on any day; on a day with none the route does not run. Written only by add_bus_route() and set_route_bus().';

create table public.bus_stops (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  route_id uuid not null,
  name text not null,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (route_id, school_id) references public.bus_routes(id, school_id) on delete cascade,
  constraint bus_stops_name_check check (name = btrim(name) and char_length(name) between 1 and 80)
);
create index bus_stops_route_idx on public.bus_stops (route_id, school_id);
create index bus_stops_school_idx on public.bus_stops (school_id);
create unique index bus_stops_one_name on public.bus_stops (route_id, lower(name)) where removed_at is null;
comment on table public.bus_stops is
  'A stop of a route. When the bus is there, on which journey and on which days: bus_stop_times.';

-- When the bus is at a stop: picking up on the way to school (to_school),
-- dropping on the way home (to_home), from a day until a day. So a road
-- closed for a week moves the time for that week alone, and a new time from
-- Monday is known today. On a day with no row the bus does not stop there on
-- that journey. The order of the stops is the order of their times.
create table public.bus_stop_times (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  stop_id uuid not null,
  trip text not null,
  at time not null,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (stop_id, school_id) references public.bus_stops(id, school_id) on delete cascade,
  constraint bus_stop_times_trip_check check (trip in ('to_school', 'to_home')),
  constraint bus_stop_times_days_check check (valid_to is null or valid_to >= valid_from)
);
create index bus_stop_times_stop_idx on public.bus_stop_times (stop_id, school_id);
create index bus_stop_times_school_idx on public.bus_stop_times (school_id);
create unique index bus_stop_times_one_open on public.bus_stop_times (stop_id, trip) where valid_to is null;
comment on table public.bus_stop_times is
  'When the bus is at a stop, for the journey to school or home, from a day until a day (or open), one time on any day; with none it does not stop there on that journey. Written only by add_bus_stop() and set_bus_stop_times().';

-- ─── §3 a bus's driver and marshal ──────────────────────────────────────────

create table public.bus_crew (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  bus_id uuid not null,
  staff_id uuid not null,
  job text not null,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (bus_id, school_id) references public.buses(id, school_id) on delete cascade,
  foreign key (staff_id, school_id) references public.staff(id, school_id) on delete cascade,
  constraint bus_crew_job_check check (job in ('driver', 'marshal')),
  constraint bus_crew_days_check check (valid_to is null or valid_to >= valid_from)
);
create index bus_crew_bus_idx on public.bus_crew (bus_id, school_id);
create index bus_crew_staff_idx on public.bus_crew (staff_id, school_id);
create index bus_crew_school_idx on public.bus_crew (school_id);
create unique index bus_crew_one_open on public.bus_crew (bus_id, job) where valid_to is null;
comment on table public.bus_crew is
  'Who drives a bus, and who is its marshal, from a day until a day (or open). Read through bus_crew_of(), never directly: a person''s last day at the school ends their turn there, and the row does not say so. Written only by set_bus_crew() and a person''s joining day.';

-- Every turn on a school's buses as it stands: a turn ends on the person's
-- last day at the school when that comes first, and one that would begin
-- after it is left out. So a last day ends a driver's place with nothing else
-- to change, and one taken back gives it back. In the same way a turn begins
-- no earlier than their joining day; one that was over before that day is
-- from an earlier stay at the school and is shown as it was. Removed buses
-- are left out. A helper that checks no access; callable by no one.
create or replace function public.bus_crew_dated(s uuid)
returns table (bus_id uuid, job text, staff_id uuid, valid_from date, valid_to date)
language sql stable security definer set search_path = '' as $$
  select c.bus_id, c.job, c.staff_id,
         case when c.valid_to < st.joined_on then c.valid_from else greatest(c.valid_from, st.joined_on) end,
         least(c.valid_to, st.left_on)
    from public.bus_crew c
    join public.buses b on b.id = c.bus_id and b.school_id = c.school_id
    join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
   where c.school_id = s and b.removed_at is null
     and (st.left_on is null or st.left_on >= c.valid_from);
$$;
revoke execute on function public.bus_crew_dated(uuid) from public, anon, authenticated, service_role;

-- The same, for the school's staff.
create or replace function public.bus_crew_of(p_school uuid)
returns table (bus_id uuid, job text, staff_id uuid, valid_from date, valid_to date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_school not in (select public.schools_whose_buses_i_see()) then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  return query select c.bus_id, c.job, c.staff_id, c.valid_from, c.valid_to from public.bus_crew_dated(p_school) c;
end;
$$;
revoke execute on function public.bus_crew_of(uuid) from public, anon, service_role;
grant execute on function public.bus_crew_of(uuid) to authenticated;
comment on function public.bus_crew_of(uuid) is
  'Every driver''s and marshal''s turn on the school''s buses, past, present and coming, for the school''s staff: a turn ends on the person''s last day at the school when that comes first (docs/transport.md).';

-- ─── §4 a child's place on a bus ────────────────────────────────────────────

create table public.bus_places (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  stop_id uuid not null,
  trip text not null,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (stop_id, school_id) references public.bus_stops(id, school_id) on delete cascade,
  constraint bus_places_trip_check check (trip in ('to_school', 'to_home')),
  constraint bus_places_days_check check (valid_to is null or valid_to >= valid_from)
);
create index bus_places_child_idx on public.bus_places (student_id, school_id);
create index bus_places_stop_idx on public.bus_places (stop_id, school_id);
create index bus_places_school_idx on public.bus_places (school_id);
create unique index bus_places_one_open on public.bus_places (student_id, trip) where valid_to is null;
comment on table public.bus_places is
  'A child''s place on a bus: the stop they board at on the way to school (trip to_school) or are dropped at on the way home (to_home), from a day until a day (or open). At most one a journey on any day. Written only by place_child_on_bus(), place_children_on_buses(), take_child_off_bus() and a child''s last day.';

-- ─── §5 the log, and what each family is told ───────────────────────────────
-- The owner, 22 December 2026: "whenever they do change a bit, the parents
-- and the school should be made aware of it, and the logs should record such
-- a change. ... these changes could be temporary as well as permanent."

-- One line for each change. was and becomes hold the same names: for a
-- change with days, a list under each thing changed ("to_school", "driver"),
-- each with its value and the days inside the change's own days. Changes made
-- in one transaction share changed_at, so a plan of many moves reads as one.
create table public.bus_changes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  changed_at timestamptz not null default now(),
  changed_by uuid,
  what text not null,
  bus_id uuid,
  route_id uuid,
  stop_id uuid,
  student_id uuid,
  valid_from date,
  valid_to date,
  reason text,
  was jsonb not null,
  becomes jsonb not null,
  foreign key (changed_by, school_id) references public.staff(id, school_id) on delete set null (changed_by),
  foreign key (bus_id, school_id) references public.buses(id, school_id) on delete cascade,
  foreign key (route_id, school_id) references public.bus_routes(id, school_id) on delete cascade,
  foreign key (stop_id, school_id) references public.bus_stops(id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  constraint bus_changes_what_check check (what in (
    'bus_added', 'bus_changed', 'bus_removed', 'route_added', 'route_changed', 'route_removed', 'route_bus',
    'stop_added', 'stop_changed', 'stop_removed', 'stop_times', 'crew', 'child_placed', 'child_taken_off')),
  constraint bus_changes_reason_check check (reason = btrim(reason) and char_length(reason) between 1 and 200)
);
create index bus_changes_school_idx on public.bus_changes (school_id, changed_at desc);
create index bus_changes_changed_by_idx on public.bus_changes (changed_by, school_id);
create index bus_changes_bus_idx on public.bus_changes (bus_id, school_id);
create index bus_changes_route_idx on public.bus_changes (route_id, school_id);
create index bus_changes_stop_idx on public.bus_changes (stop_id, school_id);
create index bus_changes_student_idx on public.bus_changes (student_id, school_id);
comment on table public.bus_changes is
  'The log of every change to the school''s buses, routes, stops, times, drivers, marshals and children''s places (docs/transport.md): who, when, why, from which day until which, what it was and what it becomes. Written only by the database, never changed.';

-- The children whose bus, stop or time a change made different on any day from
-- the day it was made, one line for a child for a whole transaction, however
-- many changes it holds. was and becomes are the child's rides from that day
-- on. A child whose rides read the same after it has no line, and the family
-- hears nothing.
create table public.bus_ride_changes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  changed_at timestamptz not null default now(),
  reason text,
  was jsonb not null,
  becomes jsonb,
  unique (student_id, changed_at),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);
create index bus_ride_changes_student_idx on public.bus_ride_changes (student_id, school_id);
create index bus_ride_changes_school_idx on public.bus_ride_changes (school_id, changed_at desc);
comment on table public.bus_ride_changes is
  'Each child whose bus, stop or time a change made different, with their rides before and after: what the family, the Class teacher and the principal are told. Read only through bus_rides_changed().';

-- One line in the log. A change that leaves everything as it was writes none.
create or replace function public.bus_change_logged(
  p_school uuid, p_what text, p_was jsonb, p_becomes jsonb,
  p_from date default null, p_until date default null, p_reason text default null,
  p_bus uuid default null, p_route uuid default null, p_stop uuid default null, p_student uuid default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.bus_changes
    (school_id, changed_by, what, was, becomes, valid_from, valid_to, reason, bus_id, route_id, stop_id, student_id)
  select p_school, public.my_staff_id(p_school), p_what, p_was, p_becomes, p_from, p_until,
         nullif(btrim(p_reason), ''), p_bus, p_route, p_stop, p_student
   where p_was is distinct from p_becomes;
$$;
revoke execute on function public.bus_change_logged(uuid, text, jsonb, jsonb, date, date, text, uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- The children's rides: for each journey the bus, the stop and the time, and
-- the days they hold together. Days that follow each other with the same bus,
-- stop and time are one ride, whatever was written behind them: a plan that
-- puts a child on a new route's stop of the same name, on the same bus at the
-- same time, changes nothing for the family. Callable by no one.
create or replace function public.bus_rides_of(p_students uuid[])
returns table (student_id uuid, trip text, bus_id uuid, bus text, stop text, at time, valid_from date, valid_to date)
language sql stable security definer set search_path = '' as $$
  with pieces as (
    select p.student_id, p.trip, b.id as bus_id, b.name as bus, st.name as stop, t.at,
           greatest(p.valid_from, t.valid_from, rb.valid_from) as begins,
           least(p.valid_to, t.valid_to, rb.valid_to) as ends
      from public.bus_places p
      join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
      join public.bus_stop_times t on t.stop_id = p.stop_id and t.school_id = p.school_id and t.trip = p.trip
      join public.bus_route_buses rb on rb.route_id = st.route_id and rb.school_id = p.school_id
      join public.buses b on b.id = rb.bus_id and b.school_id = p.school_id
     where p.student_id = any(p_students)
  ), marked as (
    select x.*,
           (x.bus_id = lag(x.bus_id) over w and lower(x.stop) = lower(lag(x.stop) over w)
            and x.at = lag(x.at) over w and x.begins = lag(x.ends) over w + 1) is true as runs_on
      from pieces x
     where x.ends is null or x.ends >= x.begins
    window w as (partition by x.student_id, x.trip order by x.begins)
  ), numbered as (
    select m.*, count(*) filter (where not m.runs_on) over (partition by m.student_id, m.trip order by m.begins) as ride
      from marked m
  )
  select n.student_id, n.trip, n.bus_id, min(n.bus), min(n.stop), n.at, min(n.begins),
         case when bool_or(n.ends is null) then null else max(n.ends) end
    from numbered n
   group by n.student_id, n.trip, n.ride, n.bus_id, n.at;
$$;
revoke execute on function public.bus_rides_of(uuid[]) from public, anon, authenticated, service_role;

-- Each child's rides from today on, as one value to compare.
create or replace function public.bus_rides_ahead(p_students uuid[]) returns table (student_id uuid, rides jsonb)
language sql stable security definer set search_path = '' as $$
  select named.id, coalesce(jsonb_agg(jsonb_build_object(
           'trip', r.trip, 'bus_id', r.bus_id, 'bus', r.bus, 'stop', r.stop, 'at', r.at,
           'from', greatest(r.valid_from, (now() at time zone 'Asia/Kolkata')::date), 'to', r.valid_to)
         order by r.trip, r.valid_from) filter (where r.student_id is not null), '[]')
    from (select distinct s.id from unnest(p_students) as s(id)) as named
    left join public.bus_rides_of(p_students) r
      on r.student_id = named.id and (r.valid_to is null or r.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
   group by named.id;
$$;
revoke execute on function public.bus_rides_ahead(uuid[]) from public, anon, authenticated, service_role;

-- Around every change that can touch a child's ride: the rides before it, and
-- after it the rides as they are now. Two changes in one transaction are one
-- line, from the rides before the first to the rides after the last.
create or replace function public.bus_rides_before(p_students uuid[], p_reason text) returns void
language sql security definer set search_path = '' as $$
  insert into public.bus_ride_changes (school_id, student_id, reason, was)
  select st.school_id, st.id, nullif(btrim(p_reason), ''), a.rides
    from public.bus_rides_ahead(p_students) a
    join public.students st on st.id = a.student_id
  on conflict (student_id, changed_at) do update
    set reason = coalesce(public.bus_ride_changes.reason, excluded.reason);
$$;
revoke execute on function public.bus_rides_before(uuid[], text) from public, anon, authenticated, service_role;

create or replace function public.bus_rides_after(p_students uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.bus_ride_changes c set becomes = a.rides
    from public.bus_rides_ahead(p_students) a
   where c.student_id = a.student_id and c.changed_at = now();
  delete from public.bus_ride_changes c
   where c.student_id = any(p_students) and c.changed_at = now() and c.was = c.becomes;
end;
$$;
revoke execute on function public.bus_rides_after(uuid[]) from public, anon, authenticated, service_role;

-- The children on a route, or at one stop of it, today or later.
create or replace function public.bus_riders(p_route uuid, p_stop uuid default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.student_id), '{}')
    from public.bus_places p
    join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
   where st.route_id = p_route and (p_stop is null or st.id = p_stop)
     and (p.valid_to is null or p.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.bus_riders(uuid, uuid) from public, anon, authenticated, service_role;

-- ─── §6 the one way a change with days is made ──────────────────────────────

-- One change at a time to a school's buses, so nobody overfills one, and what
-- a family is told is what that change did, never half of another's. A child
-- or a member of staff whose own row a change needs is locked before this,
-- always in that order, because their last day or joining day comes here with
-- that row held. Callable by no one.
create or replace function public.bus_one_at_a_time(p_school uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('transport:' || p_school::text, 0));
$$;
revoke execute on function public.bus_one_at_a_time(uuid) from public, anon, authenticated, service_role;

-- From p_from until the last day beside it (or for good), each value is the
-- one given, or nothing when it is null. One rule for the four tables that
-- hold days: which bus runs a route, when the bus is at a stop, who has a job
-- on a bus, and where a child boards.
--   For good: what ran until then ends the day before, and what was to begin
--   later gives way.
--   For some days: what ran on those days gives way, and whatever would have
--   run the day after runs again from that day.
-- Days that follow each other with the same value become one row again, except
-- a turn that begins on the person's joining day: the one before it is from an
-- earlier stay at the school. It answers what those days held and what they
-- hold now, for the log. The caller has checked access and waited its
-- turn (bus_one_at_a_time()).
-- p_days is a list such as [{"whose": a child, "part": "to_school", "value":
-- a stop, "until": a day or null}], each whose and part once: a plan for the
-- whole school is a handful of statements, not a handful for each child.
-- Table and column names come only from the list below. Callable by no one.
create or replace function public.bus_days_set_many(p_table text, p_school uuid, p_from date, p_days jsonb)
returns table (whose uuid, part text, was jsonb, becomes jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v record;
  v_given constant text := 'jsonb_to_recordset($1) as c(whose uuid, part text, value text, until date)';
  v_mine text;
  v_held jsonb;
  v_runs_on jsonb;
  v_joined jsonb;
begin
  select t.* into strict v from (values
    ('bus_route_buses', 'route_id', null, 'bus_id', 'uuid'),
    ('bus_stop_times', 'stop_id', 'trip', 'at', 'time'),
    ('bus_crew', 'bus_id', 'job', 'staff_id', 'uuid'),
    ('bus_places', 'student_id', 'trip', 'stop_id', 'uuid')
  ) as t(name, of_column, part_column, value_column, value_type) where t.name = p_table;
  v_mine := format('x.%I = c.whose', v.of_column)
         || case when v.part_column is null then '' else format(' and x.%I = c.part', v.part_column) end;

  -- What those days hold, and what they will.
  execute format(
    'select jsonb_agg(to_jsonb(held)) from (
       select c.whose, c.part, c.value, c.until,
              coalesce((select jsonb_agg(jsonb_build_object(%1$L, x.%1$I, ''from'', greatest(x.valid_from, $2), ''to'', least(x.valid_to, c.until)) order by x.valid_from)
                          from public.%2$I x
                         where %3$s and (x.valid_to is null or x.valid_to >= $2) and (c.until is null or x.valid_from <= c.until)), ''[]'') as was,
              case when c.value is null then ''[]''
                   else jsonb_build_array(jsonb_build_object(%1$L, c.value, ''from'', $2, ''to'', c.until)) end as becomes
         from %4$s) held',
    v.value_column, v.name, v_mine, v_given)
    into v_held using p_days, p_from;
  return query select h.whose, h.part, h.was, h.becomes
    from jsonb_to_recordset(v_held) as h(whose uuid, part text, was jsonb, becomes jsonb);
  select jsonb_agg(h.one) into p_days from jsonb_array_elements(v_held) as h(one) where h.one -> 'was' <> h.one -> 'becomes';
  if p_days is null then
    return;
  end if;

  execute format(
    'select jsonb_agg(to_jsonb(x) || jsonb_build_object(''id'', gen_random_uuid(), ''valid_from'', c.until + 1))
       from %s join public.%I x on %s
      where x.valid_from <= c.until and (x.valid_to is null or x.valid_to > c.until)', v_given, v.name, v_mine)
    into v_runs_on using p_days;
  execute format(
    'delete from public.%I x using %s where %s and x.valid_from >= $2 and (c.until is null or x.valid_from <= c.until)', v.name, v_given, v_mine)
    using p_days, p_from;
  execute format(
    'update public.%I x set valid_to = $2 - 1 from %s where %s and x.valid_from < $2 and (x.valid_to is null or x.valid_to >= $2)', v.name, v_given, v_mine)
    using p_days, p_from;
  execute format(
    'insert into public.%I (school_id, %I, %s %I, valid_from, valid_to) select $3, c.whose, %s c.value::%s, $2, c.until from %s where c.value is not null',
    v.name, v.of_column, case when v.part_column is null then '' else format('%I,', v.part_column) end, v.value_column,
    case when v.part_column is null then '' else 'c.part,' end, v.value_type, v_given)
    using p_days, p_from, p_school;
  if v_runs_on is not null then
    execute format('insert into public.%1$I select r.* from jsonb_populate_recordset(null::public.%1$I, $1) r', v.name) using v_runs_on;
  end if;

  -- Rows whose days follow each other with the same value: the first takes the
  -- last one's end, and the others go.
  execute format(
    'with mine as (
       select x.id, c.whose, c.part, x.valid_from, x.valid_to,
              (x.%1$I = lag(x.%1$I) over w and x.valid_from = lag(x.valid_to) over w + 1 %2$s) is true as follows
         from %3$s join public.%4$I x on %5$s
       window w as (partition by c.whose, c.part order by x.valid_from)
     ), runs as (
       select m.*, count(*) filter (where not m.follows) over (partition by m.whose, m.part order by m.valid_from) as run from mine m
     ), joined as (
       select (array_agg(r.id order by r.valid_from))[1] as first, array_agg(r.id) as ids,
              case when bool_or(r.valid_to is null) then null else max(r.valid_to) end as ends
         from runs r group by r.whose, r.part, r.run having count(*) > 1
     )
     select jsonb_agg(to_jsonb(joined)) from joined',
    v.value_column,
    case when v.name <> 'bus_crew' then ''
         else 'and not exists (select 1 from public.staff st where st.id = x.staff_id and st.joined_on = x.valid_from)' end,
    v_given, v.name, v_mine)
    into v_joined using p_days;
  if v_joined is not null then
    execute format(
      'delete from public.%I x using jsonb_to_recordset($1) as j(first uuid, ids uuid[]) where x.id = any(j.ids) and x.id <> j.first', v.name)
      using v_joined;
    execute format(
      'update public.%I x set valid_to = j.ends from jsonb_to_recordset($1) as j(first uuid, ends date) where x.id = j.first', v.name)
      using v_joined;
  end if;
end;
$$;
revoke execute on function public.bus_days_set_many(text, uuid, date, jsonb) from public, anon, authenticated, service_role;

create or replace function public.bus_days_set(
  p_table text, p_school uuid, p_of uuid, p_part text, p_value text, p_from date, p_until date,
  out was jsonb, out becomes jsonb
)
language sql security definer set search_path = '' as $$
  select d.was, d.becomes from public.bus_days_set_many(p_table, p_school, p_from,
    jsonb_build_array(jsonb_build_object('whose', p_of, 'part', p_part, 'value', p_value, 'until', p_until))) d;
$$;
revoke execute on function public.bus_days_set(text, uuid, uuid, text, text, date, date) from public, anon, authenticated, service_role;

-- A change's days: from a day, and until a day that is not over yet.
create or replace function public.bus_days_check(p_from date, p_until date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_from is null or p_until < greatest(p_from, (now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'from which day, until which day?' using errcode = 'check_violation', hint = 'bus_day';
  end if;
end;
$$;
revoke execute on function public.bus_days_check(date, date) from public, anon, authenticated, service_role;

-- Whether the bus stops at a stop, on a journey, on every day from p_from
-- until p_until; and whether a bus runs a route on every one of them.
create or replace function public.bus_stops_there(p_stop uuid, p_trip text, p_from date, p_until date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(range_agg(daterange(t.valid_from, t.valid_to, '[]')) @> daterange(p_from, p_until, '[]'), false)
    from public.bus_stop_times t where t.stop_id = p_stop and t.trip = p_trip;
$$;
revoke execute on function public.bus_stops_there(uuid, text, date, date) from public, anon, authenticated, service_role;

create or replace function public.bus_runs_route(p_route uuid, p_from date, p_until date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(range_agg(daterange(rb.valid_from, rb.valid_to, '[]')) @> daterange(p_from, p_until, '[]'), false)
    from public.bus_route_buses rb where rb.route_id = p_route;
$$;
revoke execute on function public.bus_runs_route(uuid, date, date) from public, anon, authenticated, service_role;

-- Whether a route carries more children than the bus of the day has seats, on
-- one journey of any day from p_from on. The count can only rise on a day a
-- place begins, and the seats can only fall on a day another bus begins, so
-- those days and p_from itself are the ones looked at.
create or replace function public.bus_route_overfull(p_route uuid, p_from date) returns boolean
language sql stable security definer set search_path = '' as $$
  with rides as (
    select p.trip, greatest(p.valid_from, p_from) as begins, p.valid_to as ends
      from public.bus_places p
      join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
     where st.route_id = p_route and (p.valid_to is null or p.valid_to >= p_from)
  ), runs as (
    select b.seats, greatest(rb.valid_from, p_from) as begins, rb.valid_to as ends
      from public.bus_route_buses rb
      join public.buses b on b.id = rb.bus_id and b.school_id = rb.school_id
     where rb.route_id = p_route and (rb.valid_to is null or rb.valid_to >= p_from)
  ), days as (
    select rides.begins as d from rides union select runs.begins from runs
  )
  select exists (
    select 1 from days
      join runs on runs.begins <= days.d and (runs.ends is null or runs.ends >= days.d)
     cross join (values ('to_school'), ('to_home')) as journey(trip)
     where (select count(*) from rides
             where rides.trip = journey.trip and rides.begins <= days.d and (rides.ends is null or rides.ends >= days.d)) > runs.seats
  );
$$;
revoke execute on function public.bus_route_overfull(uuid, date) from public, anon, authenticated, service_role;

-- ─── §7 what a bus, a route and a stop hold to ──────────────────────────────
-- Each change made straight to a row is logged here; one made by a function of
-- §8 is logged there.

-- A change made straight to a row waits its turn before it takes any row, so
-- it never holds one that the change before it still needs.
create or replace function public.bus_edits_one_at_a_time() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bus_one_at_a_time(mine.school_id)
     from (select k as school_id from public.schools_i_keep_transport() as k order by k) mine;
  return null;
end;
$$;
revoke execute on function public.bus_edits_one_at_a_time() from public, anon, authenticated, service_role;
create trigger buses_one_at_a_time before update on public.buses
  for each statement execute function public.bus_edits_one_at_a_time();
create trigger bus_routes_one_at_a_time before update on public.bus_routes
  for each statement execute function public.bus_edits_one_at_a_time();
create trigger bus_stops_one_at_a_time before update on public.bus_stops
  for each statement execute function public.bus_edits_one_at_a_time();

create or replace function public.buses_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_route uuid;
begin
  if old.removed_at is not null then
    raise exception 'this bus was removed (bus %)', old.id
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if new.removed_at is not null then
    new.removed_at := now();
    if exists (
      select 1 from public.bus_route_buses rb
        join public.bus_routes r on r.id = rb.route_id and r.school_id = rb.school_id
       where rb.bus_id = new.id and r.removed_at is null and (rb.valid_to is null or rb.valid_to >= v_today)
    ) then
      raise exception 'remove the bus''s routes, or give them another bus, first (bus %)', new.id
        using errcode = 'check_violation', hint = 'bus_has_routes';
    end if;
  end if;
  if new.name <> old.name then
    for v_route in select distinct rb.route_id from public.bus_route_buses rb where rb.bus_id = new.id and (rb.valid_to is null or rb.valid_to >= v_today) loop
      perform public.bus_rides_before(public.bus_riders(v_route), null);
    end loop;
  end if;
  return new;
end;
$$;
revoke execute on function public.buses_guard() from public, anon, authenticated, service_role;
create trigger buses_guard before update on public.buses
  for each row execute function public.buses_guard();

create or replace function public.buses_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_now jsonb := jsonb_build_object('name', new.name, 'number_plate', new.number_plate, 'seats', new.seats);
  v_route uuid;
begin
  if tg_op = 'INSERT' then
    perform public.bus_change_logged(new.school_id, 'bus_added', '{}', v_now, p_bus => new.id);
    return null;
  end if;
  for v_route in select distinct rb.route_id from public.bus_route_buses rb where rb.bus_id = new.id and (rb.valid_to is null or rb.valid_to >= v_today) loop
    if new.seats < old.seats and public.bus_route_overfull(v_route, v_today) then
      raise exception 'more children ride this bus than that (bus %)', new.id
        using errcode = 'check_violation', hint = 'bus_full';
    end if;
    if new.name <> old.name then
      perform public.bus_rides_after(public.bus_riders(v_route));
    end if;
  end loop;
  if new.removed_at is not null then
    perform public.bus_change_logged(new.school_id, 'bus_removed', v_now, '{}', p_bus => new.id);
  else
    perform public.bus_change_logged(new.school_id, 'bus_changed',
      jsonb_build_object('name', old.name, 'number_plate', old.number_plate, 'seats', old.seats), v_now, p_bus => new.id);
  end if;
  return null;
end;
$$;
revoke execute on function public.buses_changed() from public, anon, authenticated, service_role;
create trigger buses_changed after insert or update on public.buses
  for each row execute function public.buses_changed();

create or replace function public.bus_routes_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.removed_at is not null then
    raise exception 'this route was removed (route %)', old.id
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if new.removed_at is not null then
    new.removed_at := now();
    -- Its stops go with it, each refused while a child is on it.
    update public.bus_stops set removed_at = now() where route_id = new.id and removed_at is null;
    perform public.bus_change_logged(new.school_id, 'route_removed', jsonb_build_object('name', old.name), '{}', p_route => new.id);
  else
    perform public.bus_change_logged(new.school_id, 'route_changed', jsonb_build_object('name', old.name), jsonb_build_object('name', new.name), p_route => new.id);
  end if;
  return new;
end;
$$;
revoke execute on function public.bus_routes_guard() from public, anon, authenticated, service_role;
create trigger bus_routes_guard before update on public.bus_routes
  for each row execute function public.bus_routes_guard();

create or replace function public.bus_stops_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.removed_at is not null then
    raise exception 'this stop was removed (stop %)', old.id
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if new.removed_at is not null then
    new.removed_at := now();
    if cardinality(public.bus_riders(new.route_id, new.id)) > 0 then
      raise exception 'children are on this stop (stop %)', new.id
        using errcode = 'check_violation', hint = 'bus_stop_in_use';
    end if;
  elsif new.name <> old.name then
    perform public.bus_rides_before(public.bus_riders(new.route_id, new.id), null);
  end if;
  return new;
end;
$$;
revoke execute on function public.bus_stops_guard() from public, anon, authenticated, service_role;
create trigger bus_stops_guard before update on public.bus_stops
  for each row execute function public.bus_stops_guard();

create or replace function public.bus_stops_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.removed_at is null then
    perform public.bus_rides_after(public.bus_riders(new.route_id, new.id));
    perform public.bus_change_logged(new.school_id, 'stop_changed', jsonb_build_object('name', old.name), jsonb_build_object('name', new.name), p_stop => new.id);
  elsif pg_trigger_depth() = 1 then
    -- Removed on its own: one that goes with its route is the route's line.
    perform public.bus_change_logged(new.school_id, 'stop_removed', jsonb_build_object('name', old.name), '{}', p_stop => new.id);
  end if;
  return null;
end;
$$;
revoke execute on function public.bus_stops_changed() from public, anon, authenticated, service_role;
create trigger bus_stops_changed after update on public.bus_stops
  for each row execute function public.bus_stops_changed();

-- ─── §8 changing a route, a stop's times, a driver or marshal, a child ──────
-- For whoever keeps transport. p_until is the last day of a change made for
-- some days, or null for good; p_reason is kept in the log, and a family
-- whose child it reaches reads it.

-- Refuses anyone who does not keep a school's transport.
create or replace function public.bus_keeper_check(p_school uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_school not in (select public.schools_i_keep_transport()) then
    raise exception 'not yours to change'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
end;
$$;
revoke execute on function public.bus_keeper_check(uuid) from public, anon, authenticated, service_role;

create or replace function public.add_bus_route(
  p_school uuid, p_name text, p_bus uuid, p_from date, p_until date default null, p_reason text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_route uuid;
  v_days jsonb;
begin
  perform public.bus_keeper_check(p_school);
  perform public.bus_days_check(p_from, p_until);
  perform public.bus_one_at_a_time(p_school);
  perform 1 from public.buses b where b.id = p_bus and b.school_id = p_school and b.removed_at is null;
  if not found then
    raise exception 'that bus is not one of the school''s (bus %)', p_bus
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  insert into public.bus_routes (school_id, name) values (p_school, p_name) returning id into v_route;
  select d.becomes into v_days from public.bus_days_set('bus_route_buses', p_school, v_route, null, p_bus::text, p_from, p_until) d;
  perform public.bus_change_logged(p_school, 'route_added', '{}', jsonb_build_object('name', p_name, 'bus', v_days),
    p_from, p_until, p_reason, p_bus => p_bus, p_route => v_route);
  return v_route;
end;
$$;
revoke execute on function public.add_bus_route(uuid, text, uuid, date, date, text) from public, anon, service_role;
grant execute on function public.add_bus_route(uuid, text, uuid, date, date, text) to authenticated;
comment on function public.add_bus_route(uuid, text, uuid, date, date, text) is
  'Adds a route and the bus that runs it, from a day until a day or for good, and answers the route''s id. For whoever keeps transport.';

create or replace function public.add_bus_stop(
  p_route uuid, p_name text, p_to_school time, p_to_home time, p_from date, p_until date default null, p_reason text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_removed timestamptz;
  v_stop uuid;
  v_trip text;
  v_days jsonb;
  v_becomes jsonb := jsonb_build_object('name', p_name);
begin
  select r.school_id into v_school from public.bus_routes r where r.id = p_route;
  perform public.bus_keeper_check(v_school);
  perform public.bus_days_check(p_from, p_until);
  if p_to_school is null and p_to_home is null then
    raise exception 'when is the bus there?' using errcode = 'check_violation', hint = 'bus_stop_no_time';
  end if;
  perform public.bus_one_at_a_time(v_school);
  select r.removed_at into v_removed from public.bus_routes r where r.id = p_route;
  if v_removed is not null then
    raise exception 'that route was removed (route %)', p_route
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  insert into public.bus_stops (school_id, route_id, name) values (v_school, p_route, p_name) returning id into v_stop;
  foreach v_trip in array array['to_school', 'to_home'] loop
    select d.becomes into v_days
      from public.bus_days_set('bus_stop_times', v_school, v_stop, v_trip,
             (case v_trip when 'to_school' then p_to_school else p_to_home end)::text, p_from, p_until) d;
    v_becomes := v_becomes || jsonb_build_object(v_trip, v_days);
  end loop;
  perform public.bus_change_logged(v_school, 'stop_added', '{}', v_becomes, p_from, p_until, p_reason, p_route => p_route, p_stop => v_stop);
  return v_stop;
end;
$$;
revoke execute on function public.add_bus_stop(uuid, text, time, time, date, date, text) from public, anon, service_role;
grant execute on function public.add_bus_stop(uuid, text, time, time, date, date, text) to authenticated;
comment on function public.add_bus_stop(uuid, text, time, time, date, date, text) is
  'Adds a stop to a route with its time on the way to school, on the way home, or both, from a day until a day or for good, and answers the stop''s id. For whoever keeps transport.';

-- p_times names only the journeys that change, such as
-- {"to_school": "07:20"}; null says the bus does not stop there on that
-- journey on those days.
create or replace function public.set_bus_stop_times(
  p_stop uuid, p_times jsonb, p_from date, p_until date default null, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_stop record;
  v_riders uuid[];
  v_trip text;
  v_at time;
  v_days record;
  v_was jsonb := '{}';
  v_becomes jsonb := '{}';
begin
  select st.school_id, st.route_id into v_stop from public.bus_stops st where st.id = p_stop;
  perform public.bus_keeper_check(v_stop.school_id);
  if jsonb_typeof(p_times) is distinct from 'object' or p_times = '{}' or p_times - 'to_school' - 'to_home' <> '{}' then
    raise exception 'to school, home, or both?' using errcode = 'check_violation', hint = 'bus_trip';
  end if;
  perform public.bus_days_check(p_from, p_until);
  if p_from < v_today then
    raise exception 'from today, or a later day' using errcode = 'check_violation', hint = 'bus_day';
  end if;
  perform public.bus_one_at_a_time(v_stop.school_id);
  perform 1 from public.bus_stops st where st.id = p_stop and st.removed_at is null;
  if not found then
    raise exception 'this stop was removed (stop %)', p_stop
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;

  v_riders := public.bus_riders(v_stop.route_id, p_stop);
  perform public.bus_rides_before(v_riders, p_reason);
  for v_trip, v_at in select t.key, t.value::time from jsonb_each_text(p_times) t loop
    select d.was, d.becomes into v_days
      from public.bus_days_set('bus_stop_times', v_stop.school_id, p_stop, v_trip, v_at::text, p_from, p_until) d;
    v_was := v_was || jsonb_build_object(v_trip, v_days.was);
    v_becomes := v_becomes || jsonb_build_object(v_trip, v_days.becomes);
  end loop;
  if exists (
    select 1 from public.bus_places p
     where p.stop_id = p_stop and (p.valid_to is null or p.valid_to >= v_today)
       and not public.bus_stops_there(p_stop, p.trip, greatest(p.valid_from, v_today), p.valid_to)
  ) then
    raise exception 'children are on this stop (stop %)', p_stop
      using errcode = 'check_violation', hint = 'bus_stop_in_use';
  end if;
  perform public.bus_rides_after(v_riders);
  perform public.bus_change_logged(v_stop.school_id, 'stop_times', v_was, v_becomes, p_from, p_until, p_reason, p_route => v_stop.route_id, p_stop => p_stop);
end;
$$;
revoke execute on function public.set_bus_stop_times(uuid, jsonb, date, date, text) from public, anon, service_role;
grant execute on function public.set_bus_stop_times(uuid, jsonb, date, date, text) to authenticated;
comment on function public.set_bus_stop_times(uuid, jsonb, date, date, text) is
  'From today or a later day, until a day or for good, changes when the bus is at a stop on the way to school, home or both; a null time says it does not stop there on that journey, refused while a child would be left without one. The stop''s families are told. For whoever keeps transport.';

create or replace function public.set_route_bus(
  p_route uuid, p_bus uuid, p_from date, p_until date default null, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_riders uuid[];
  v_days record;
begin
  select r.school_id into v_school from public.bus_routes r where r.id = p_route;
  perform public.bus_keeper_check(v_school);
  perform public.bus_days_check(p_from, p_until);
  if p_from < v_today then
    raise exception 'from today, or a later day' using errcode = 'check_violation', hint = 'bus_day';
  end if;
  perform public.bus_one_at_a_time(v_school);
  perform 1 from public.bus_routes r where r.id = p_route and r.removed_at is null;
  if not found then
    raise exception 'this route was removed (route %)', p_route
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if p_bus is not null then
    perform 1 from public.buses b where b.id = p_bus and b.school_id = v_school and b.removed_at is null;
    if not found then
      raise exception 'that bus is not one of the school''s (bus %)', p_bus
        using errcode = 'check_violation', hint = 'transport_removed';
    end if;
  end if;

  v_riders := public.bus_riders(p_route);
  perform public.bus_rides_before(v_riders, p_reason);
  select d.was, d.becomes into v_days from public.bus_days_set('bus_route_buses', v_school, p_route, null, p_bus::text, p_from, p_until) d;
  if exists (
    select 1 from public.bus_places p
      join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
     where st.route_id = p_route and (p.valid_to is null or p.valid_to >= v_today)
       and not public.bus_runs_route(p_route, greatest(p.valid_from, v_today), p.valid_to)
  ) then
    raise exception 'children ride this route on those days (route %)', p_route
      using errcode = 'check_violation', hint = 'bus_route_in_use';
  end if;
  if public.bus_route_overfull(p_route, p_from) then
    raise exception 'more children ride this route than that bus has seats (route %)', p_route
      using errcode = 'check_violation', hint = 'bus_full';
  end if;
  perform public.bus_rides_after(v_riders);
  perform public.bus_change_logged(v_school, 'route_bus', jsonb_build_object('bus', v_days.was), jsonb_build_object('bus', v_days.becomes),
    p_from, p_until, p_reason, p_bus => p_bus, p_route => p_route);
end;
$$;
revoke execute on function public.set_route_bus(uuid, uuid, date, date, text) from public, anon, service_role;
grant execute on function public.set_route_bus(uuid, uuid, date, date, text) to authenticated;
comment on function public.set_route_bus(uuid, uuid, date, date, text) is
  'From today or a later day, until a day or for good, another bus runs a route, refused when it has too few seats on any of those days; no bus (p_bus null) says the route does not run, refused while a child rides it then. The route''s families are told. For whoever keeps transport.';

-- A bus's driver, or its marshal, on the days from p_from until p_until, as
-- they stand (a last day at the school counted). Callable by no one.
create or replace function public.bus_crew_days(p_school uuid, p_bus uuid, p_job text, p_from date, p_until date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'staff_id', c.staff_id, 'from', greatest(c.valid_from, p_from), 'to', least(c.valid_to, p_until))
         order by c.valid_from), '[]')
    from public.bus_crew_dated(p_school) c
   where c.bus_id = p_bus and c.job = p_job
     and (c.valid_to is null or c.valid_to >= p_from) and (p_until is null or c.valid_from <= p_until);
$$;
revoke execute on function public.bus_crew_days(uuid, uuid, text, date, date) from public, anon, authenticated, service_role;

-- From p_from, p_staff is the bus's driver or marshal (p_job), or nobody is.
-- A turn that began on an earlier day than today, after p_from, is history
-- and is not written over. One person has one job on one bus on any day, and
-- only while they work at the school. A turn of theirs kept from before,
-- which was to begin after their last day, goes: a last day taken back would
-- put them on two buses at once. And where this change ends the turn of
-- someone who has not joined yet, what would be left of it before their
-- joining day goes from today on, with a line in the log: bus_crew_dated()
-- would take it for a turn of an earlier stay at the school.
create or replace function public.set_bus_crew(
  p_bus uuid, p_job text, p_staff uuid, p_from date, p_until date default null, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_left date;
  v_never record;
  v_unjoined uuid[];
  v_was jsonb;
begin
  select b.school_id into v_school from public.buses b where b.id = p_bus;
  perform public.bus_keeper_check(v_school);
  if p_job is null or p_job not in ('driver', 'marshal') then
    raise exception 'a bus has a driver and a marshal' using errcode = 'check_violation', hint = 'bus_job';
  end if;
  perform public.bus_days_check(p_from, p_until);
  perform 1 from public.staff st where st.id = p_staff and st.school_id = v_school for no key update;
  perform public.bus_one_at_a_time(v_school);
  perform 1 from public.buses b where b.id = p_bus and b.removed_at is null;
  if not found then
    raise exception 'this bus was removed (bus %)', p_bus
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if exists (
    select 1 from public.bus_crew_dated(v_school) c
     where c.bus_id = p_bus and c.job = p_job and c.valid_from > p_from and c.valid_from < v_today
  ) then
    raise exception 'someone began this job after that day (bus %)', p_bus
      using errcode = 'check_violation', hint = 'bus_crew_begun';
  end if;

  if p_staff is not null then
    select st.left_on into v_left from public.staff st
      where st.id = p_staff and st.school_id = v_school
        and (st.joined_on is null or st.joined_on <= p_from)
        and (st.left_on is null or st.left_on >= p_from);
    if not found then
      raise exception 'they do not work at the school that day (staff %)', p_staff
        using errcode = 'check_violation', hint = 'bus_crew_not_here';
    end if;
    if exists (
      select 1 from public.bus_crew_dated(v_school) c
       where c.staff_id = p_staff and (c.bus_id <> p_bus or c.job <> p_job)
         and (c.valid_to is null or c.valid_to >= p_from) and (p_until is null or c.valid_from <= p_until)
    ) then
      raise exception 'they are on another bus, or have the other job, on those days (staff %)', p_staff
        using errcode = 'check_violation', hint = 'bus_crew_elsewhere';
    end if;
    for v_never in
      delete from public.bus_crew c where c.staff_id = p_staff and c.valid_from > v_left
      returning c.bus_id, c.job, c.staff_id, c.valid_from, c.valid_to
    loop
      perform public.bus_change_logged(v_school, 'crew',
        jsonb_build_object(v_never.job, jsonb_build_array(jsonb_build_object('staff_id', v_never.staff_id, 'from', v_never.valid_from, 'to', v_never.valid_to))),
        jsonb_build_object(v_never.job, jsonb '[]'), v_never.valid_from, v_never.valid_to, null, p_bus => v_never.bus_id);
    end loop;
  end if;

  select array_agg(c.id) into v_unjoined
    from public.bus_crew c
    join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
   where c.bus_id = p_bus and c.job = p_job and c.valid_from < p_from and st.joined_on >= p_from
     and (c.valid_to is null or c.valid_to >= st.joined_on);
  v_was := public.bus_crew_days(v_school, p_bus, p_job, p_from, p_until);
  perform public.bus_days_set('bus_crew', v_school, p_bus, p_job, p_staff::text, p_from, p_until);
  for v_never in
    select c.id, c.staff_id, greatest(c.valid_from, v_today) as valid_from, c.valid_to
      from public.bus_crew c
     where c.id = any(v_unjoined) and c.valid_to >= v_today and c.valid_to < p_from
     order by c.valid_from
  loop
    delete from public.bus_crew c where c.id = v_never.id and c.valid_from >= v_today;
    update public.bus_crew c set valid_to = v_today - 1 where c.id = v_never.id;
    perform public.bus_change_logged(v_school, 'crew',
      jsonb_build_object(p_job, jsonb_build_array(jsonb_build_object('staff_id', v_never.staff_id, 'from', v_never.valid_from, 'to', v_never.valid_to))),
      jsonb_build_object(p_job, jsonb '[]'), v_never.valid_from, v_never.valid_to, null, p_bus => p_bus);
  end loop;
  perform public.bus_change_logged(v_school, 'crew', jsonb_build_object(p_job, v_was),
    jsonb_build_object(p_job, public.bus_crew_days(v_school, p_bus, p_job, p_from, p_until)),
    p_from, p_until, p_reason, p_bus => p_bus);
end;
$$;
revoke execute on function public.set_bus_crew(uuid, text, uuid, date, date, text) from public, anon, service_role;
grant execute on function public.set_bus_crew(uuid, text, uuid, date, date, text) to authenticated;
comment on function public.set_bus_crew(uuid, text, uuid, date, date, text) is
  'From a day, until a day or for good, puts a member of staff on a bus as its driver or marshal, or nobody (p_staff null); after some days, whoever had the job has it again. One person has one job on one bus on any day, and only while they work at the school. For whoever keeps transport.';

-- From p_from, each child named boards (to_school) and is dropped (to_home)
-- at the stop beside them, for the journeys beside them: p_places is a list
-- such as [{"student": id, "stop": id, "trips": ["to_school", "to_home"]}].
-- A place lasts no longer than the child's admission of that day, and what
-- was saved for their return after it stays. A place that began on an earlier
-- day than today, after p_from, is history and is not written over. The seats
-- are counted once, when everyone is placed, so two children can change
-- places between two full buses; a correction dated back is not held to the
-- seats of days already ridden.
create or replace function public.place_children_on_buses(
  p_school uuid, p_places jsonb, p_from date, p_until date default null, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_students uuid[];
  v_stops uuid[];
  v_routes uuid[];
  v_days jsonb;
  v_bad uuid;
  v_route uuid;
begin
  perform public.bus_keeper_check(p_school);
  if jsonb_typeof(p_places) is distinct from 'array' or p_places = '[]' or exists (
    select 1 from jsonb_array_elements(p_places) as e(one)
     where (jsonb_typeof(e.one -> 'trips') = 'array' and e.one -> 'trips' <> '[]'
            and e.one -> 'trips' <@ '["to_school", "to_home"]') is not true
  ) then
    raise exception 'to school, home, or both?' using errcode = 'check_violation', hint = 'bus_trip';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_places) as e(one), jsonb_array_elements_text(e.one -> 'trips') as t(trip)
     group by (e.one ->> 'student')::uuid, t.trip having count(distinct (e.one ->> 'stop')::uuid) > 1
  ) then
    raise exception 'a child has one stop for each journey' using errcode = 'check_violation', hint = 'bus_trip';
  end if;
  perform public.bus_days_check(p_from, p_until);
  select array_agg(distinct (e.one ->> 'student')::uuid), array_agg(distinct (e.one ->> 'stop')::uuid)
    into v_students, v_stops from jsonb_array_elements(p_places) as e(one);
  if exists (
    select 1 from unnest(v_students) as named(id)
      left join public.students st on st.id = named.id and st.school_id = p_school
     where st.id is null
  ) then
    raise exception 'not yours to change'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;

  perform 1 from public.students st where st.id = any(v_students) order by st.id for no key update;
  perform public.bus_one_at_a_time(p_school);
  select array_agg(distinct st.route_id) into v_routes from public.bus_stops st where st.id = any(v_stops) and st.school_id = p_school;

  select named.id into v_bad from unnest(v_stops) as named(id)
    left join public.bus_stops st on st.id = named.id and st.school_id = p_school and st.removed_at is null
   where st.id is null limit 1;
  if found then
    raise exception 'that stop is not one of the school''s (stop %)', v_bad
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  select named.id into v_bad from unnest(v_students) as named(id)
   where not exists (
     select 1 from public.student_admissions a
      where a.student_id = named.id and a.school_id = p_school and a.entered_in_error_at is null
        and a.admitted_on <= p_from and (a.left_on is null or a.left_on >= p_from)) limit 1;
  if found then
    raise exception 'the child is not at the school that day (child %)', v_bad
      using errcode = 'check_violation', hint = 'bus_child_not_here';
  end if;

  -- One entry for each child and journey, as bus_days_set_many() takes them,
  -- with the place in the list that asked for it and the stop's route.
  select jsonb_agg(jsonb_build_object('whose', n.student, 'part', n.trip, 'value', n.stop, 'until', least(p_until, n.left_on),
                                      'place', n.place, 'route', n.route_id))
    into v_days
    from (
      select a.student_id as student, t.trip, st.id as stop, st.route_id, min(e.place) as place,
             case when bool_or(a.left_on is null) then null else max(a.left_on) end as left_on
        from jsonb_array_elements(p_places) with ordinality as e(one, place)
       cross join jsonb_array_elements_text(e.one -> 'trips') as t(trip)
        join public.bus_stops st on st.id = (e.one ->> 'stop')::uuid
        join public.student_admissions a on a.student_id = (e.one ->> 'student')::uuid and a.school_id = p_school
         and a.entered_in_error_at is null and a.admitted_on <= p_from and (a.left_on is null or a.left_on >= p_from)
       group by a.student_id, t.trip, st.id, st.route_id) n;

  select d.whose into v_bad from jsonb_to_recordset(v_days) as d(whose uuid, part text, until date)
    join public.bus_places p on p.student_id = d.whose and p.trip = d.part and p.valid_from > p_from and p.valid_from < v_today
     and (d.until is null or p.valid_from <= d.until) limit 1;
  if found then
    raise exception 'the child began on a bus after that day (child %)', v_bad
      using errcode = 'check_violation', hint = 'bus_place_begun';
  end if;
  select d.value into v_bad
    from (select distinct d.value, d.part, d.until from jsonb_to_recordset(v_days) as d(value uuid, part text, until date)) d
   where (d.until is null or d.until >= v_today) and not public.bus_stops_there(d.value, d.part, greatest(p_from, v_today), d.until) limit 1;
  if found then
    raise exception 'the bus does not stop there on that journey on all those days (stop %)', v_bad
      using errcode = 'check_violation', hint = 'bus_stop_no_time';
  end if;
  select d.route into v_bad
    from (select distinct d.route, d.until from jsonb_to_recordset(v_days) as d(route uuid, until date)) d
   where (d.until is null or d.until >= v_today) and not public.bus_runs_route(d.route, greatest(p_from, v_today), d.until) limit 1;
  if found then
    raise exception 'no bus runs that route on all those days (route %)', v_bad
      using errcode = 'check_violation', hint = 'bus_route_no_bus';
  end if;

  perform public.bus_rides_before(v_students, p_reason);
  perform public.bus_change_logged(p_school, 'child_placed', l.was, l.becomes, p_from, l.until, p_reason,
            p_route => l.route, p_stop => l.stop, p_student => l.student)
     from (
       select d.whose as student, d.value as stop, d.route, d.until,
              jsonb_object_agg(d.part, s.was) as was, jsonb_object_agg(d.part, s.becomes) as becomes
         from public.bus_days_set_many('bus_places', p_school, p_from, v_days) s
         join jsonb_to_recordset(v_days) as d(whose uuid, part text, value uuid, until date, place int, route uuid)
           on d.whose = s.whose and d.part = s.part
        group by d.place, d.whose, d.value, d.route, d.until) l;

  foreach v_route in array v_routes loop
    if public.bus_route_overfull(v_route, greatest(p_from, v_today)) then
      raise exception 'no seat is free on that bus (route %)', v_route
        using errcode = 'check_violation', hint = 'bus_full';
    end if;
  end loop;
  perform public.bus_rides_after(v_students);
end;
$$;
revoke execute on function public.place_children_on_buses(uuid, jsonb, date, date, text) from public, anon, service_role;
grant execute on function public.place_children_on_buses(uuid, jsonb, date, date, text) to authenticated;
comment on function public.place_children_on_buses(uuid, jsonb, date, date, text) is
  'From a day, until a day or for good, puts each child named at a stop for the journeys named, all of them or none; after some days, the place they had runs again. Refused when a bus has too few seats on any day from today, once everyone is placed. Changes no fee. For whoever keeps transport.';

create or replace function public.place_child_on_bus(
  p_student uuid, p_stop uuid, p_trips text[], p_from date, p_until date default null, p_reason text default null
) returns void
language sql security definer set search_path = '' as $$
  select public.place_children_on_buses(
    (select st.school_id from public.students st where st.id = p_student),
    jsonb_build_array(jsonb_build_object('student', p_student, 'stop', p_stop, 'trips', to_jsonb(p_trips))),
    p_from, p_until, p_reason);
$$;
revoke execute on function public.place_child_on_bus(uuid, uuid, text[], date, date, text) from public, anon, service_role;
grant execute on function public.place_child_on_bus(uuid, uuid, text[], date, date, text) to authenticated;
comment on function public.place_child_on_bus(uuid, uuid, text[], date, date, text) is
  'place_children_on_buses() for one child.';

-- p_last is the child's last day on the bus, for each journey named; p_until,
-- when given, the last day without it, after which the place they had runs
-- again. A place that began on an earlier day than today, after p_last, is
-- history and is not taken away; one saved for the child's return under a
-- later admission stays.
create or replace function public.take_child_off_bus(
  p_student uuid, p_trips text[], p_last date, p_until date default null, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_left date;
  v_until date;
  v_trip text;
  v_days record;
  v_was jsonb := '{}';
  v_becomes jsonb := '{}';
begin
  select st.school_id into v_school from public.students st where st.id = p_student;
  perform public.bus_keeper_check(v_school);
  if coalesce(cardinality(p_trips), 0) = 0 or array_position(p_trips, null) is not null
     or not p_trips <@ array['to_school', 'to_home'] then
    raise exception 'to school, home, or both?' using errcode = 'check_violation', hint = 'bus_trip';
  end if;
  perform public.bus_days_check(p_last + 1, p_until);
  perform 1 from public.students st where st.id = p_student for no key update;
  perform public.bus_one_at_a_time(v_school);
  -- The admission the first day off the bus falls in; with none, the one
  -- p_last falls in, or the next when it falls between two.
  select a.left_on into v_left
    from public.student_admissions a
   where a.student_id = p_student and a.school_id = v_school and a.entered_in_error_at is null
     and (a.left_on is null or a.left_on >= p_last)
   order by (a.admitted_on <= p_last + 1 and (a.left_on is null or a.left_on > p_last)) desc, a.admitted_on limit 1;
  v_until := least(p_until, v_left);
  if not exists (
    select 1 from public.bus_places p
     where p.student_id = p_student and p.trip = any(p_trips)
       and (p.valid_to is null or p.valid_to > p_last) and (v_until is null or p.valid_from <= v_until)
  ) then
    raise exception 'the child is on no bus after that day (child %)', p_student
      using errcode = 'check_violation', hint = 'bus_no_place';
  end if;
  if exists (
    select 1 from public.bus_places p
     where p.student_id = p_student and p.trip = any(p_trips) and p.valid_from > p_last and p.valid_from < v_today
       and (v_until is null or p.valid_from <= v_until)
  ) then
    raise exception 'the child began on a bus after that day (child %)', p_student
      using errcode = 'check_violation', hint = 'bus_place_begun';
  end if;

  perform public.bus_rides_before(array[p_student], p_reason);
  for v_trip in select distinct t.trip from unnest(p_trips) as t(trip) loop
    select d.was, d.becomes into v_days from public.bus_days_set('bus_places', v_school, p_student, v_trip, null, p_last + 1, v_until) d;
    v_was := v_was || jsonb_build_object(v_trip, v_days.was);
    v_becomes := v_becomes || jsonb_build_object(v_trip, v_days.becomes);
  end loop;
  perform public.bus_rides_after(array[p_student]);
  perform public.bus_change_logged(v_school, 'child_taken_off', v_was, v_becomes, p_last + 1, v_until, p_reason, p_student => p_student);
end;
$$;
revoke execute on function public.take_child_off_bus(uuid, text[], date, date, text) from public, anon, service_role;
grant execute on function public.take_child_off_bus(uuid, text[], date, date, text) to authenticated;
comment on function public.take_child_off_bus(uuid, text[], date, date, text) is
  'Ends a child''s place on the bus on a day, for each journey named, for good or until a day after which it runs again. Changes no fee. For whoever keeps transport.';

-- ─── §9 a last day at the school, and a joining day ─────────────────────────

-- What either ends on the buses for good is in the log. One that only cuts a
-- turn short is read from the person's own record (bus_crew_dated()), changes
-- nothing here, and so is not.

-- A child's last day is recorded once and never moved
-- (student_admissions_guard()), so nothing is ever to be given back. An
-- admission entered in error never stood, and neither did a place on a bus.
-- The family knows of the last day, so no change of bus is told to them.
create or replace function public.student_admissions_left_ends_bus() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_from date := case when new.entered_in_error_at is null then new.left_on + 1 else new.admitted_on end;
  v_trips text[];
  v_trip text;
  v_days record;
  v_was jsonb := '{}';
  v_becomes jsonb := '{}';
begin
  select array_agg(distinct p.trip) into v_trips from public.bus_places p
   where p.student_id = new.student_id and p.school_id = new.school_id and (p.valid_to is null or p.valid_to >= v_from);
  if v_trips is null then
    return null;
  end if;
  perform public.bus_one_at_a_time(new.school_id);
  foreach v_trip in array v_trips loop
    select d.was, d.becomes into v_days
      from public.bus_days_set('bus_places', new.school_id, new.student_id, v_trip, null, v_from, null) d;
    v_was := v_was || jsonb_build_object(v_trip, v_days.was);
    v_becomes := v_becomes || jsonb_build_object(v_trip, v_days.becomes);
  end loop;
  perform public.bus_change_logged(new.school_id, 'child_taken_off', v_was, v_becomes, v_from, p_student => new.student_id);
  return null;
end;
$$;
revoke execute on function public.student_admissions_left_ends_bus() from public, anon, authenticated, service_role;
comment on function public.student_admissions_left_ends_bus() is
  'Trigger only: a child''s last day at the school ends their place on the bus and removes one still to begin; an admission entered in error leaves none (docs/transport.md).';
create trigger student_admissions_left_ends_bus
  after update of left_on on public.student_admissions
  for each row
  when (old.left_on is null and new.left_on is not null)
  execute function public.student_admissions_left_ends_bus();

-- A driver's or marshal's last day needs nothing here: bus_crew_dated() reads
-- it. But one who left and comes back on the same record begins afresh: their
-- turn stays ended on the last day they had, and none starts again by itself.
-- And when a joining day moves later, a turn that would be over before it has
-- no day still to come; the days already driven stay as they were.
create or replace function public.staff_joining_day_moves_bus() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_returns boolean := coalesce(new.joined_on > old.left_on, false);
  v_from date := case when v_returns then old.left_on + 1 else (now() at time zone 'Asia/Kolkata')::date end;
  v_turn record;
begin
  perform public.bus_one_at_a_time(new.school_id);
  for v_turn in
    select c.id, c.bus_id, c.job, c.valid_from, c.valid_to
      from public.bus_crew c
      join public.buses b on b.id = c.bus_id and b.school_id = c.school_id and b.removed_at is null
     where c.staff_id = new.id and c.school_id = new.school_id and (c.valid_to is null or c.valid_to >= v_from)
       and (v_returns or c.valid_to < new.joined_on)
     order by c.valid_from
  loop
    delete from public.bus_crew c where c.id = v_turn.id and c.valid_from >= v_from;
    update public.bus_crew c set valid_to = v_from - 1 where c.id = v_turn.id;
    perform public.bus_change_logged(new.school_id, 'crew',
      jsonb_build_object(v_turn.job, jsonb_build_array(jsonb_build_object(
        'staff_id', new.id, 'from', greatest(v_turn.valid_from, v_from), 'to', v_turn.valid_to))),
      jsonb_build_object(v_turn.job, jsonb '[]'), greatest(v_turn.valid_from, v_from), v_turn.valid_to, p_bus => v_turn.bus_id);
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_joining_day_moves_bus() from public, anon, authenticated, service_role;
comment on function public.staff_joining_day_moves_bus() is
  'Trigger only: a driver or marshal who left and returns has no turn on a bus until one is given; a turn that ends before a joining day moved later has no day still to come (docs/transport.md).';
create trigger staff_joining_day_moves_bus
  after update of joined_on on public.staff
  for each row
  when (new.joined_on is not null and (old.joined_on is null or new.joined_on > old.joined_on))
  execute function public.staff_joining_day_moves_bus();

-- ─── §10 who reads what ─────────────────────────────────────────────────────

-- The stops of the buses the signed-in person drives, or is marshal of,
-- today (the owner, 5 December 2026: only the children on their own bus).
create or replace function public.stops_i_ride() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.id
    from public.schools_whose_buses_i_see() as mine(school_id)
    join public.bus_crew_dated(mine.school_id) c on c.staff_id = public.my_staff_id(mine.school_id)
    join public.bus_route_buses rb on rb.bus_id = c.bus_id and rb.school_id = mine.school_id
    join public.bus_stops st on st.route_id = rb.route_id and st.removed_at is null
   where c.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (c.valid_to is null or c.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
     and rb.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (rb.valid_to is null or rb.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.stops_i_ride() from public, anon, service_role;
grant execute on function public.stops_i_ride() to authenticated;
comment on function public.stops_i_ride() is
  'The stops of the buses the signed-in person drives or is marshal of today, whose children of the day they read (the owner, 5 December 2026, audit F-042).';

alter table public.buses enable row level security;
alter table public.bus_routes enable row level security;
alter table public.bus_route_buses enable row level security;
alter table public.bus_stops enable row level security;
alter table public.bus_stop_times enable row level security;
alter table public.bus_crew enable row level security;
alter table public.bus_places enable row level security;
alter table public.bus_changes enable row level security;
alter table public.bus_ride_changes enable row level security;

revoke all on public.buses, public.bus_routes, public.bus_route_buses, public.bus_stops, public.bus_stop_times,
              public.bus_crew, public.bus_places, public.bus_changes, public.bus_ride_changes
  from anon, authenticated, service_role;
-- Column by column, so a school and the row's own stamps are set once, and
-- nobody is granted delete: removing sets removed_at. A route and a stop are
-- added by their functions, with the days of their bus and their times.
grant select on public.buses, public.bus_routes, public.bus_route_buses, public.bus_stops, public.bus_stop_times,
                public.bus_places, public.bus_changes to authenticated;
grant insert (school_id, name, number_plate, seats), update (name, number_plate, seats, removed_at)
  on public.buses to authenticated;
grant update (name, removed_at) on public.bus_routes to authenticated;
grant update (name, removed_at) on public.bus_stops to authenticated;

create policy buses_read on public.buses for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));
create policy buses_insert on public.buses for insert to authenticated
  with check (school_id in (select public.schools_i_keep_transport()));
create policy buses_update on public.buses for update to authenticated
  using (school_id in (select public.schools_i_keep_transport()))
  with check (school_id in (select public.schools_i_keep_transport()));

create policy bus_routes_read on public.bus_routes for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));
create policy bus_routes_update on public.bus_routes for update to authenticated
  using (school_id in (select public.schools_i_keep_transport()))
  with check (school_id in (select public.schools_i_keep_transport()));

create policy bus_route_buses_read on public.bus_route_buses for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));

create policy bus_stops_read on public.bus_stops for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));
create policy bus_stops_update on public.bus_stops for update to authenticated
  using (school_id in (select public.schools_i_keep_transport()))
  with check (school_id in (select public.schools_i_keep_transport()));

create policy bus_stop_times_read on public.bus_stop_times for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));

-- bus_crew has no policy and no grant: bus_crew_of() is its one reader; and
-- so with bus_ride_changes and bus_rides_changed().

create policy bus_places_read on public.bus_places for select to authenticated
  using (
    school_id in (select public.schools_i_keep_transport())
    or (
      school_id in (select public.schools_whose_buses_i_see())
      and (
        school_id in (select public.schools_i_principal())
        or student_id in (select public.children_i_class_teach())
        or (
          stop_id in (select public.stops_i_ride())
          and valid_from <= (now() at time zone 'Asia/Kolkata')::date
          and (valid_to is null or valid_to >= (now() at time zone 'Asia/Kolkata')::date)
        )
      )
    )
  );

-- The log: a bus, route, stop, driver or marshal is every colleague's to
-- read, as the lists themselves are; a child's line only theirs who read the
-- child's place.
create policy bus_changes_read on public.bus_changes for select to authenticated
  using (
    school_id in (select public.schools_i_keep_transport())
    or (
      school_id in (select public.schools_whose_buses_i_see())
      and (
        student_id is null
        or school_id in (select public.schools_i_principal())
        or student_id in (select public.children_i_class_teach())
      )
    )
  );

create trigger buses_updated_at before update on public.buses
  for each row execute function public.set_updated_at();
create trigger bus_routes_updated_at before update on public.bus_routes
  for each row execute function public.set_updated_at();
create trigger bus_route_buses_updated_at before update on public.bus_route_buses
  for each row execute function public.set_updated_at();
create trigger bus_stops_updated_at before update on public.bus_stops
  for each row execute function public.set_updated_at();
create trigger bus_stop_times_updated_at before update on public.bus_stop_times
  for each row execute function public.set_updated_at();
create trigger bus_crew_updated_at before update on public.bus_crew
  for each row execute function public.set_updated_at();
create trigger bus_places_updated_at before update on public.bus_places
  for each row execute function public.set_updated_at();

-- A child's bus today and to come: for each journey the bus, the stop, the
-- time and its days. Nothing about the driver, the marshal, the other stops
-- or anyone else's child. For the child's family, whoever keeps transport,
-- the principal and the child's Class teacher today.
create or replace function public.child_bus(p_school uuid, p_student uuid)
returns table (trip text, bus text, stop text, at time, valid_from date, valid_to date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (
    exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school)
    and (
      p_school in (select public.schools_i_keep_transport())
      or (public.transport_on(p_school) and (
           public.is_guardian_of(p_school, p_student)
           or p_school in (select public.schools_i_principal())
           or p_student in (select public.children_i_class_teach()))))
  ) is not true then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  return query
    select r.trip, r.bus, r.stop, r.at, r.valid_from, r.valid_to
      from public.bus_rides_of(array[p_student]) r
     where r.valid_to is null or r.valid_to >= (now() at time zone 'Asia/Kolkata')::date
     order by r.trip desc, r.valid_from;
end;
$$;
revoke execute on function public.child_bus(uuid, uuid) from public, anon, service_role;
grant execute on function public.child_bus(uuid, uuid) to authenticated;
comment on function public.child_bus(uuid, uuid) is
  'A child''s bus today and to come, for each journey: the bus, the stop, the time and the days, for the child''s family, whoever keeps transport, the principal and the child''s Class teacher today (docs/transport.md).';

-- The days on which two answers of bus_rides_ahead() differ, with the bus,
-- the stop and the time before and after; empty where there was, or is, no
-- ride. Callable by no one.
create or replace function public.bus_rides_differ(p_was jsonb, p_becomes jsonb)
returns table (trip text, valid_from date, valid_to date, was_bus text, was_stop text, was_at time, bus text, stop text, at time)
language sql immutable security definer set search_path = '' as $$
  with was as (
    select * from jsonb_to_recordset(p_was) as r(trip text, bus_id uuid, bus text, stop text, at time, "from" date, "to" date)
  ), becomes as (
    select * from jsonb_to_recordset(p_becomes) as r(trip text, bus_id uuid, bus text, stop text, at time, "from" date, "to" date)
  ), edges as (
    select w.trip, w."from" as d from was w union select w.trip, w."to" + 1 from was w where w."to" is not null
    union select b.trip, b."from" from becomes b union select b.trip, b."to" + 1 from becomes b where b."to" is not null
  ), spans as (
    select e.trip, e.d as begins, lead(e.d) over (partition by e.trip order by e.d) - 1 as ends from edges e
  )
  select s.trip, s.begins, s.ends, w.bus, w.stop, w.at, b.bus, b.stop, b.at
    from spans s
    left join was w on w.trip = s.trip and w."from" <= s.begins and (w."to" is null or w."to" >= s.begins)
    left join becomes b on b.trip = s.trip and b."from" <= s.begins and (b."to" is null or b."to" >= s.begins)
   where (w.bus_id, w.bus, w.stop, w.at) is distinct from (b.bus_id, b.bus, b.stop, b.at);
$$;
revoke execute on function public.bus_rides_differ(jsonb, jsonb) from public, anon, authenticated, service_role;

-- What a family is told when their child's bus, stop or time changes, and the
-- principal, the child's Class teacher and whoever keeps transport with them:
-- each change since a moment, and the days it makes different. The driver and
-- the marshal read theirs when they sign in, a later part.
create or replace function public.bus_rides_changed(p_school uuid, p_since timestamptz)
returns table (student_id uuid, changed_at timestamptz, reason text, trip text, valid_from date, valid_to date,
               was_bus text, was_stop text, was_at time, bus text, stop text, at time)
language sql stable security definer set search_path = '' as $$
  select c.student_id, c.changed_at, c.reason, d.trip, d.valid_from, d.valid_to,
         d.was_bus, d.was_stop, d.was_at, d.bus, d.stop, d.at
    from public.bus_ride_changes c
   cross join lateral public.bus_rides_differ(c.was, c.becomes) d
   where c.school_id = p_school and c.changed_at >= p_since
     and (
       p_school in (select public.schools_i_keep_transport())
       or (public.transport_on(p_school) and (
            p_school in (select public.schools_i_principal())
            or c.student_id in (select public.children_i_class_teach())
            or public.is_guardian_of(p_school, c.student_id)))
     )
   order by c.changed_at desc, c.student_id, d.trip desc, d.valid_from;
$$;
revoke execute on function public.bus_rides_changed(uuid, timestamptz) from public, anon, service_role;
grant execute on function public.bus_rides_changed(uuid, timestamptz) to authenticated;
comment on function public.bus_rides_changed(uuid, timestamptz) is
  'The changes to children''s buses since a moment: for each, the reason and the days it makes different, with the bus, stop and time before and after. A family reads their own child''s, a Class teacher her Section''s, the principal and whoever keeps transport every child''s (docs/transport.md).';
