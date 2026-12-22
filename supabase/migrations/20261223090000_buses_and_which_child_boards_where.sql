-- Transport, part 1: the school's buses, and which child boards which bus
-- from which day (docs/transport.md).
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
--
-- WHAT IT DOES.
--   §1 The module "transport" in the library, transport_on() and
--      schools_i_keep_transport(); keeping transport is given or taken for
--      the whole school only.
--   §1b Drivers, conductors and bus attendants are post titles on record only
--      (the Support kind, which never signs in), no longer the Transport
--      kind's: that kind keeps every child's place, and is the Transport
--      in-charge's. Until drivers and marshals get user types of their own.
--   §2 buses (with their seats), bus_routes and bus_stops (with the time a
--      child is picked up and dropped). Removing one keeps the row.
--   §3 bus_crew: a bus's driver and its marshal, each from a day until a day.
--      A person's last day at the school ends their turn (bus_crew_dated()).
--   §4 bus_places: a child's place, one for the journey to school and one for
--      the journey home, each at a stop from a day until a day. Never two at
--      once for a journey, never more children on a route than its bus has
--      seats. A child's last day at the school ends it.
--   §5 Who reads what, and child_bus(), the family's answer.
--
-- WHO SEES WHAT. A child's place: whoever keeps transport (the Transport
-- kind, the admin), the principal, the child's Class teacher today, the
-- driver and marshal of the bus on the days the child rides it (when they
-- sign in), and the family, who read their own child's bus, stop and times
-- through child_bus() alone. Buses, routes, stops, drivers and marshals: the
-- school's staff. Nothing at all while the module is off.
--
-- WHO WRITES. Whoever keeps transport: buses, routes and stops through the
-- table rules; drivers, marshals and children's places only through
-- set_bus_crew(), place_child_on_bus() and take_child_off_bus(), which keep
-- the days and the seats right and write a line in the ledger.
--
-- HINTS raised here, put into words by the screens: transport_not_yours,
-- transport_removed, bus_has_routes, bus_stop_in_use, bus_full, bus_job,
-- bus_day, bus_trip, bus_crew_begun, bus_crew_elsewhere, bus_crew_not_here,
-- bus_place_begun, bus_child_not_here, bus_stop_no_time, bus_no_place,
-- bus_route_ridden.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New tables and functions that app
-- never reads; one row in rahat_modules; one new trigger on an admission's
-- last day, which finds nothing to end while no child is on a bus. Two checks
-- on existing tables: staff_abilities (transport.manage for the whole school
-- only) and staff_kinds (never on a kind that reaches only its own children).
-- The Staff page could have saved either, so a school that did stops this
-- migration, and nothing is changed; production holds no school, and the
-- Transport kind reaches every child. Until the app that goes with it is
-- deployed, the Kinds page refuses that tick on such a kind with the words
-- "One of those isn't something a kind can do." Three post titles move from
-- the Transport kind to the Support kind in a school where nobody holds them;
-- one that somebody holds stays as it is, with its holder, for the admin to
-- change.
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

-- The route a bus runs. A bus may run a second one (Balvatika, once the older
-- children are dropped); each route is a journey of its own, so its seats
-- are counted on their own.
create table public.bus_routes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  bus_id uuid not null,
  name text not null,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (bus_id, school_id) references public.buses(id, school_id) on delete cascade,
  constraint bus_routes_name_check check (name = btrim(name) and char_length(name) between 1 and 80)
);
create index bus_routes_bus_idx on public.bus_routes (bus_id, school_id);
create index bus_routes_school_idx on public.bus_routes (school_id);
create unique index bus_routes_one_name on public.bus_routes (school_id, lower(name)) where removed_at is null;
comment on table public.bus_routes is
  'A route a bus runs, such as "Rohini Sector 21". One bus may run more than one, each a journey of its own with its own children.';

-- A stop, with the time a child is picked up on the way to school and the
-- time a child is dropped on the way home. A stop used one way only has the
-- one time. The order of the stops is the order of their times.
create table public.bus_stops (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  route_id uuid not null,
  name text not null,
  to_school_at time,
  to_home_at time,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (route_id, school_id) references public.bus_routes(id, school_id) on delete cascade,
  constraint bus_stops_name_check check (name = btrim(name) and char_length(name) between 1 and 80),
  constraint bus_stops_time_check check (to_school_at is not null or to_home_at is not null)
);
create index bus_stops_route_idx on public.bus_stops (route_id, school_id);
create index bus_stops_school_idx on public.bus_stops (school_id);
create unique index bus_stops_one_name on public.bus_stops (route_id, lower(name)) where removed_at is null;
comment on table public.bus_stops is
  'A stop of a route: to_school_at is when children are picked up, to_home_at when they are dropped; a stop used one way only has one of the two.';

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
  unique (id, school_id),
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
  'Who drives a bus, and who is its marshal, from a day until a day (or open). Read through bus_crew_of(), never directly: a person''s last day at the school ends their turn there, and the row does not say so. Written only by set_bus_crew().';

-- Every turn on a school's buses as it stands: a turn begins on the person's
-- joining day when that comes later and ends on their last day at the school
-- when that comes first, and one with no day left between the two is left
-- out. So a last day ends a driver's place, and a joining day moved later
-- begins it later, with nothing else to change, and one taken back gives it
-- back. Removed buses are left out. A helper that checks no access; callable
-- by no one.
create or replace function public.bus_crew_dated(s uuid)
returns table (bus_id uuid, job text, staff_id uuid, valid_from date, valid_to date)
language sql stable security definer set search_path = '' as $$
  select c.bus_id, c.job, c.staff_id, greatest(c.valid_from, st.joined_on), least(c.valid_to, st.left_on)
    from public.bus_crew c
    join public.buses b on b.id = c.bus_id and b.school_id = c.school_id
    join public.staff st on st.id = c.staff_id and st.school_id = c.school_id
   where c.school_id = s and b.removed_at is null
     and (st.left_on is null or st.left_on >= c.valid_from)
     and (c.valid_to is null or st.joined_on is null or c.valid_to >= st.joined_on);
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
  'Every driver''s and marshal''s turn on the school''s buses, past, present and coming, for the school''s staff: a turn begins on the person''s joining day when that comes later, and ends on their last day at the school when that comes first (docs/transport.md).';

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
  unique (id, school_id),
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
  'A child''s place on a bus: the stop they board at on the way to school (trip to_school) or are dropped at on the way home (to_home), from a day until a day (or open). At most one a journey on any day. Written only by place_child_on_bus(), take_child_off_bus() and a child''s last day.';

-- The most children a route carries on one journey of any one day, from
-- p_from on. A count can only rise on a day a place begins, so those days
-- and p_from itself are the ones looked at. Callable by no one.
create or replace function public.bus_route_most(p_route uuid, p_from date) returns integer
language sql stable security definer set search_path = '' as $$
  with rides as (
    select p.trip, greatest(p.valid_from, p_from) as starts, p.valid_to
      from public.bus_places p
      join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
     where st.route_id = p_route and (p.valid_to is null or p.valid_to >= p_from)
  )
  select coalesce(max(d.riding), 0)::integer
    from (
      select (select count(*) from rides r
               where r.trip = b.trip and r.starts <= b.starts and (r.valid_to is null or r.valid_to >= b.starts)) as riding
        from (select distinct rides.trip, rides.starts from rides) b
    ) d;
$$;
revoke execute on function public.bus_route_most(uuid, date) from public, anon, authenticated, service_role;

-- ─── what a bus, a route and a stop hold to ─────────────────────────────────
-- Every change locks from the outside in, a route before its bus and before
-- its stops, as place_child_on_bus() does, so two people saving at once wait
-- for each other and neither overfills a bus.

create or replace function public.buses_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.removed_at is not null then
    raise exception 'this bus was removed (bus %)', old.id
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if new.removed_at is not null then
    new.removed_at := now();
    if exists (select 1 from public.bus_routes r where r.bus_id = new.id and r.removed_at is null) then
      raise exception 'remove or move the bus''s routes first (bus %)', new.id
        using errcode = 'check_violation', hint = 'bus_has_routes';
    end if;
  end if;
  if new.seats < old.seats and exists (
    select 1 from public.bus_routes r
     where r.bus_id = new.id and r.removed_at is null
       and public.bus_route_most(r.id, (now() at time zone 'Asia/Kolkata')::date) > new.seats
  ) then
    raise exception 'more children ride this bus than that (bus %)', new.id
      using errcode = 'check_violation', hint = 'bus_full';
  end if;
  return new;
end;
$$;
revoke execute on function public.buses_guard() from public, anon, authenticated, service_role;
create trigger buses_guard before update on public.buses
  for each row execute function public.buses_guard();

create or replace function public.bus_routes_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_bus record;
begin
  if tg_op = 'UPDATE' then
    if old.removed_at is not null then
      raise exception 'this route was removed (route %)', old.id
        using errcode = 'check_violation', hint = 'transport_removed';
    end if;
    if new.removed_at is not null then
      new.removed_at := now();
      new.bus_id := old.bus_id;
      -- Its stops go with it, each refused while a child is on it.
      update public.bus_stops set removed_at = now() where route_id = new.id and removed_at is null;
      return new;
    end if;
    if new.bus_id = old.bus_id then
      return new;
    end if;
    -- A child's past days are read through the route's bus, so once a child
    -- has ridden it the route stays with its bus: moving it would say they
    -- rode the other one. A new vehicle in Bus 4's place is Bus 4's new
    -- number plate and seats.
    if exists (
      select 1 from public.bus_places p
        join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
       where st.route_id = new.id and p.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    ) then
      raise exception 'children have ridden this route on its bus (route %)', new.id
        using errcode = 'check_violation', hint = 'bus_route_ridden';
    end if;
  end if;
  select b.seats, b.removed_at into v_bus
    from public.buses b where b.id = new.bus_id and b.school_id = new.school_id
     for share;
  if v_bus.removed_at is not null then
    raise exception 'that bus was removed (bus %)', new.bus_id
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if tg_op = 'UPDATE' and public.bus_route_most(new.id, (now() at time zone 'Asia/Kolkata')::date) > v_bus.seats then
    raise exception 'more children ride this route than that bus takes (route %)', new.id
      using errcode = 'check_violation', hint = 'bus_full';
  end if;
  return new;
end;
$$;
revoke execute on function public.bus_routes_guard() from public, anon, authenticated, service_role;
create trigger bus_routes_guard before insert or update on public.bus_routes
  for each row execute function public.bus_routes_guard();

create or replace function public.bus_stops_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_removed timestamptz;
begin
  if tg_op = 'INSERT' then
    select r.removed_at into v_removed
      from public.bus_routes r where r.id = new.route_id and r.school_id = new.school_id
       for share;
    if v_removed is not null then
      raise exception 'that route was removed (route %)', new.route_id
        using errcode = 'check_violation', hint = 'transport_removed';
    end if;
    return new;
  end if;
  if old.removed_at is not null then
    raise exception 'this stop was removed (stop %)', old.id
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if new.removed_at is not null then
    new.removed_at := now();
  end if;
  if exists (
    select 1 from public.bus_places p
     where p.stop_id = new.id
       and (p.valid_to is null or p.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
       and (new.removed_at is not null
            or (p.trip = 'to_school' and new.to_school_at is null)
            or (p.trip = 'to_home' and new.to_home_at is null))
  ) then
    raise exception 'children are on this stop (stop %)', new.id
      using errcode = 'check_violation', hint = 'bus_stop_in_use';
  end if;
  return new;
end;
$$;
revoke execute on function public.bus_stops_guard() from public, anon, authenticated, service_role;
create trigger bus_stops_guard before insert or update on public.bus_stops
  for each row execute function public.bus_stops_guard();

-- ─── putting a driver or marshal on a bus ───────────────────────────────────

-- From p_from, p_staff is the bus's driver or marshal (p_job), or nobody is.
-- Whoever had the job until then keeps it up to the day before. A turn that
-- was to begin on p_from or later gives way, but one that began on an
-- earlier day than today, after p_from, is history and is not written over.
-- A turn of p_staff's that was to begin after their last day never stands,
-- so it goes too: a last day taken back would put them on two buses at once.
create or replace function public.set_bus_crew(p_bus uuid, p_job text, p_staff uuid, p_from date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_bus record;
  v_left date;
  v_before record;
  v_replaced jsonb;
begin
  if not exists (
    select 1 from public.buses b where b.id = p_bus and b.school_id in (select public.schools_i_keep_transport())
  ) then
    raise exception 'not yours to change'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  select b.school_id, b.removed_at into v_bus from public.buses b where b.id = p_bus for no key update;
  if v_bus.removed_at is not null then
    raise exception 'this bus was removed (bus %)', p_bus
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if p_job is null or p_job not in ('driver', 'marshal') then
    raise exception 'a bus has a driver and a marshal' using errcode = 'check_violation', hint = 'bus_job';
  end if;
  if p_from is null then
    raise exception 'from which day?' using errcode = 'check_violation', hint = 'bus_day';
  end if;
  if exists (
    select 1 from public.bus_crew_dated(v_bus.school_id) c
     where c.bus_id = p_bus and c.job = p_job and c.valid_from > p_from and c.valid_from < v_today
  ) then
    raise exception 'someone began this job after that day (bus %)', p_bus
      using errcode = 'check_violation', hint = 'bus_crew_begun';
  end if;

  if p_staff is not null then
    -- One person's turns change one at a time, whichever bus they are on.
    select st.left_on into v_left from public.staff st
      where st.id = p_staff and st.school_id = v_bus.school_id
        and (st.joined_on is null or st.joined_on <= p_from)
        and (st.left_on is null or st.left_on >= p_from)
        for no key update;
    if not found then
      raise exception 'they do not work at the school that day (staff %)', p_staff
        using errcode = 'check_violation', hint = 'bus_crew_not_here';
    end if;
    if exists (
      select 1 from public.bus_crew_dated(v_bus.school_id) c
       where c.staff_id = p_staff and (c.bus_id <> p_bus or c.job <> p_job)
         and (c.valid_to is null or c.valid_to >= p_from)
    ) then
      raise exception 'they are on another bus, or have the other job, from that day (staff %)', p_staff
        using errcode = 'check_violation', hint = 'bus_crew_elsewhere';
    end if;
  end if;

  with gone as (
    delete from public.bus_crew c
     where (c.bus_id = p_bus and c.job = p_job and c.valid_from >= p_from)
        or (c.staff_id = p_staff and c.valid_from > v_left)
    returning c.bus_id, c.job, c.staff_id, c.valid_from, c.valid_to
  )
  select coalesce(jsonb_agg(jsonb_build_object('bus', g.bus_id, 'job', g.job, 'staff', g.staff_id, 'from', g.valid_from, 'to', g.valid_to) order by g.valid_from), '[]')
    into v_replaced from gone g;

  -- The turn that runs up to p_from: the same person's runs on as one.
  select c.id, c.staff_id, c.valid_to into v_before
    from public.bus_crew c
   where c.bus_id = p_bus and c.job = p_job and (c.valid_to is null or c.valid_to >= p_from - 1)
   order by c.valid_from desc limit 1;
  if v_before.id is not null and v_before.staff_id = p_staff then
    update public.bus_crew set valid_to = null where id = v_before.id and valid_to is not null;
  else
    update public.bus_crew set valid_to = p_from - 1
     where id = v_before.id and (valid_to is null or valid_to >= p_from);
    if p_staff is not null then
      insert into public.bus_crew (school_id, bus_id, staff_id, job, valid_from)
      values (v_bus.school_id, p_bus, p_staff, p_job, p_from);
    end if;
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_bus.school_id, public.my_staff_id(v_bus.school_id), 'bus', p_bus, 'transport.crew_set',
          jsonb_build_object('job', p_job, 'staff', p_staff, 'from', p_from, 'replaced', v_replaced));
end;
$$;
revoke execute on function public.set_bus_crew(uuid, text, uuid, date) from public, anon, service_role;
grant execute on function public.set_bus_crew(uuid, text, uuid, date) to authenticated;
comment on function public.set_bus_crew(uuid, text, uuid, date) is
  'From a day, puts a member of staff on a bus as its driver or marshal, or nobody (p_staff null); whoever had the job keeps it up to the day before. One person has one job on one bus at a time, and only while they work at the school. For whoever keeps transport.';

-- ─── putting a child on a bus, and taking a child off ───────────────────────

-- From p_from, the child boards (to_school) and is dropped (to_home) at this
-- stop, for each journey named. The place they had for that journey ends the
-- day before; one that was to begin on p_from or later gives way, but one
-- that began on an earlier day than today, after p_from, is history and is
-- not written over. It never lasts beyond the child's last day at the
-- school, and is refused when the bus has no seat on any day from p_from, or
-- from today when p_from is past: a correction dated back is not held to the
-- seats of days already ridden.
create or replace function public.place_child_on_bus(p_student uuid, p_stop uuid, p_trips text[], p_from date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_adm record;
  v_route record;
  v_stop record;
  v_seats integer;
  v_trips text[];
  v_trip text;
  v_before record;
  v_gone jsonb;
  v_replaced jsonb := '[]';
begin
  select st.school_id into v_school from public.students st where st.id = p_student;
  if v_school is null or v_school not in (select public.schools_i_keep_transport()) then
    raise exception 'not yours to change'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  if coalesce(cardinality(p_trips), 0) = 0 or array_position(p_trips, null) is not null
     or not p_trips <@ array['to_school', 'to_home'] then
    raise exception 'to school, home, or both?' using errcode = 'check_violation', hint = 'bus_trip';
  end if;
  if p_from is null then
    raise exception 'from which day?' using errcode = 'check_violation', hint = 'bus_day';
  end if;
  select array_agg(distinct t.trip order by t.trip desc) into v_trips from unnest(p_trips) as t(trip);

  -- One change at a time to a child's places and admissions.
  perform 1 from public.students st where st.id = p_student for no key update;
  select a.id, a.left_on into v_adm
    from public.student_admissions a
   where a.student_id = p_student and a.school_id = v_school and a.entered_in_error_at is null
     and a.admitted_on <= p_from and (a.left_on is null or a.left_on >= p_from);
  if v_adm.id is null then
    raise exception 'the child is not at the school that day (child %)', p_student
      using errcode = 'check_violation', hint = 'bus_child_not_here';
  end if;

  -- The route first, so two children never take its last seat together; then
  -- its bus, whose seats must not change meanwhile; then the stop.
  select r.id, r.bus_id into v_route
    from public.bus_routes r
   where r.id = (select st.route_id from public.bus_stops st where st.id = p_stop and st.school_id = v_school)
     for no key update;
  select b.seats into v_seats from public.buses b where b.id = v_route.bus_id for share;
  select st.id, st.to_school_at, st.to_home_at into v_stop
    from public.bus_stops st
   where st.id = p_stop and st.school_id = v_school and st.removed_at is null
     for share;
  if v_stop.id is null then
    raise exception 'that stop is not one of the school''s (stop %)', p_stop
      using errcode = 'check_violation', hint = 'transport_removed';
  end if;
  if ('to_school' = any(v_trips) and v_stop.to_school_at is null)
     or ('to_home' = any(v_trips) and v_stop.to_home_at is null) then
    raise exception 'the bus does not stop there on that journey (stop %)', p_stop
      using errcode = 'check_violation', hint = 'bus_stop_no_time';
  end if;

  foreach v_trip in array v_trips loop
    if exists (
      select 1 from public.bus_places p
       where p.student_id = p_student and p.trip = v_trip and p.valid_from > p_from and p.valid_from < v_today
    ) then
      raise exception 'the child began on a bus after that day (child %)', p_student
        using errcode = 'check_violation', hint = 'bus_place_begun';
    end if;

    with gone as (
      delete from public.bus_places p
       where p.student_id = p_student and p.trip = v_trip and p.valid_from >= p_from
      returning p.trip, p.stop_id, p.valid_from, p.valid_to
    )
    select coalesce(jsonb_agg(jsonb_build_object('trip', g.trip, 'stop', g.stop_id, 'from', g.valid_from, 'to', g.valid_to) order by g.valid_from), '[]')
      into v_gone from gone g;
    v_replaced := v_replaced || v_gone;

    -- The place that runs up to p_from: at the same stop, it runs on as one.
    select p.id, p.stop_id, p.valid_to into v_before
      from public.bus_places p
     where p.student_id = p_student and p.trip = v_trip and (p.valid_to is null or p.valid_to >= p_from - 1)
     order by p.valid_from desc limit 1;
    if v_before.id is not null and v_before.stop_id = p_stop then
      update public.bus_places set valid_to = v_adm.left_on
       where id = v_before.id and valid_to is distinct from v_adm.left_on;
    else
      update public.bus_places set valid_to = p_from - 1
       where id = v_before.id and (valid_to is null or valid_to >= p_from);
      insert into public.bus_places (school_id, student_id, stop_id, trip, valid_from, valid_to)
      values (v_school, p_student, p_stop, v_trip, p_from, v_adm.left_on);
    end if;
  end loop;

  if public.bus_route_most(v_route.id, greatest(p_from, v_today)) > v_seats then
    raise exception 'no seat is free on that bus (route %)', v_route.id
      using errcode = 'check_violation', hint = 'bus_full';
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, public.my_staff_id(v_school), 'student', p_student, 'transport.child_placed',
          jsonb_build_object('stop', p_stop, 'trips', v_trips, 'from', p_from, 'replaced', v_replaced));
end;
$$;
revoke execute on function public.place_child_on_bus(uuid, uuid, text[], date) from public, anon, service_role;
grant execute on function public.place_child_on_bus(uuid, uuid, text[], date) to authenticated;
comment on function public.place_child_on_bus(uuid, uuid, text[], date) is
  'From a day, a child boards (to_school) and is dropped (to_home) at a stop, for each journey named; the place they had for that journey ends the day before. Refused when the bus has no free seat on any day from then, or from today when that day is past. Changes no fee. For whoever keeps transport.';

-- p_last is the child's last day on the bus for each journey named. A place
-- still to begin after it goes; one that began on an earlier day than today,
-- after p_last, is history and is not taken away.
create or replace function public.take_child_off_bus(p_student uuid, p_trips text[], p_last date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_school uuid;
  v_replaced jsonb;
  v_ended integer;
begin
  select st.school_id into v_school from public.students st where st.id = p_student;
  if v_school is null or v_school not in (select public.schools_i_keep_transport()) then
    raise exception 'not yours to change'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  if coalesce(cardinality(p_trips), 0) = 0 or array_position(p_trips, null) is not null
     or not p_trips <@ array['to_school', 'to_home'] then
    raise exception 'to school, home, or both?' using errcode = 'check_violation', hint = 'bus_trip';
  end if;
  if p_last is null then
    raise exception 'until which day?' using errcode = 'check_violation', hint = 'bus_day';
  end if;
  perform 1 from public.students st where st.id = p_student for no key update;
  if exists (
    select 1 from public.bus_places p
     where p.student_id = p_student and p.trip = any(p_trips) and p.valid_from > p_last and p.valid_from < v_today
  ) then
    raise exception 'the child began on a bus after that day (child %)', p_student
      using errcode = 'check_violation', hint = 'bus_place_begun';
  end if;

  with gone as (
    delete from public.bus_places p
     where p.student_id = p_student and p.trip = any(p_trips) and p.valid_from > p_last
    returning p.trip, p.stop_id, p.valid_from, p.valid_to
  )
  select coalesce(jsonb_agg(jsonb_build_object('trip', g.trip, 'stop', g.stop_id, 'from', g.valid_from, 'to', g.valid_to) order by g.valid_from, g.trip), '[]')
    into v_replaced from gone g;
  update public.bus_places set valid_to = p_last
   where student_id = p_student and trip = any(p_trips) and (valid_to is null or valid_to > p_last);
  get diagnostics v_ended = row_count;
  if v_ended = 0 and v_replaced = '[]'::jsonb then
    raise exception 'the child is on no bus after that day (child %)', p_student
      using errcode = 'check_violation', hint = 'bus_no_place';
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, public.my_staff_id(v_school), 'student', p_student, 'transport.child_taken_off',
          jsonb_build_object('trips', (select to_jsonb(array_agg(distinct t.trip order by t.trip desc)) from unnest(p_trips) as t(trip)),
                             'last', p_last, 'replaced', v_replaced));
end;
$$;
revoke execute on function public.take_child_off_bus(uuid, text[], date) from public, anon, service_role;
grant execute on function public.take_child_off_bus(uuid, text[], date) to authenticated;
comment on function public.take_child_off_bus(uuid, text[], date) is
  'Ends a child''s place on the bus on a day, for each journey named, and removes one still to begin after it. Changes no fee. For whoever keeps transport.';

-- ─── a child's last day at the school ───────────────────────────────────────
-- A last day is recorded once and never moved (student_admissions_guard()),
-- so nothing is ever to be given back. An admission entered in error never
-- stood, and neither did a place on a bus.

create or replace function public.student_admissions_left_ends_bus() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.bus_places
   where student_id = new.student_id and school_id = new.school_id
     and valid_from > case when new.entered_in_error_at is null then new.left_on else new.admitted_on - 1 end;
  update public.bus_places set valid_to = new.left_on
   where student_id = new.student_id and school_id = new.school_id
     and (valid_to is null or valid_to > new.left_on);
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

-- ─── §5 who reads what ──────────────────────────────────────────────────────

-- The children placed today in a Section the signed-in person is Class
-- teacher or co-Class teacher of, up to and on their own last day, as a
-- child's fees are read (fees_class_teacher_today()). children_i_class_teach()
-- leaves a co-Class teacher out, so it is not the same list.
create or replace function public.children_in_my_section_today() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.student_id
    from public.my_responsibilities() r
    join public.enrollments e on e.school_id = r.school_id and e.section_id = r.section_id
   where r.code in ('class_teacher', 'co_class_teacher')
     and e.status <> 'entered_in_error'
     and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.children_in_my_section_today() from public, anon, service_role;
grant execute on function public.children_in_my_section_today() to authenticated;
comment on function public.children_in_my_section_today() is
  'The children in the Sections the signed-in person is Class teacher of today: she reads their places on the bus (docs/transport.md).';

-- The stops of the buses the signed-in person drives, or is marshal of,
-- today (the owner, 5 December 2026: only the children on their own bus).
create or replace function public.stops_i_ride() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.id
    from public.schools_whose_buses_i_see() as mine(school_id)
    join public.bus_crew_dated(mine.school_id) c on c.staff_id = public.my_staff_id(mine.school_id)
    join public.bus_routes r on r.bus_id = c.bus_id and r.removed_at is null
    join public.bus_stops st on st.route_id = r.id and st.removed_at is null
   where c.valid_from <= (now() at time zone 'Asia/Kolkata')::date
     and (c.valid_to is null or c.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.stops_i_ride() from public, anon, service_role;
grant execute on function public.stops_i_ride() to authenticated;
comment on function public.stops_i_ride() is
  'The stops of the buses the signed-in person drives or is marshal of today, whose children of the day they read (the owner, 5 December 2026, audit F-042).';

alter table public.buses enable row level security;
alter table public.bus_routes enable row level security;
alter table public.bus_stops enable row level security;
alter table public.bus_crew enable row level security;
alter table public.bus_places enable row level security;

revoke all on public.buses, public.bus_routes, public.bus_stops, public.bus_crew, public.bus_places
  from anon, authenticated, service_role;
-- Column by column, so a school, a stop's route and the row's own stamps are
-- set once, and nobody is granted delete: removing sets removed_at.
grant select on public.buses, public.bus_routes, public.bus_stops, public.bus_places to authenticated;
grant insert (school_id, name, number_plate, seats), update (name, number_plate, seats, removed_at)
  on public.buses to authenticated;
grant insert (school_id, bus_id, name), update (bus_id, name, removed_at)
  on public.bus_routes to authenticated;
grant insert (school_id, route_id, name, to_school_at, to_home_at), update (name, to_school_at, to_home_at, removed_at)
  on public.bus_stops to authenticated;

create policy buses_read on public.buses for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));
create policy buses_insert on public.buses for insert to authenticated
  with check (school_id in (select public.schools_i_keep_transport()));
create policy buses_update on public.buses for update to authenticated
  using (school_id in (select public.schools_i_keep_transport()))
  with check (school_id in (select public.schools_i_keep_transport()));

create policy bus_routes_read on public.bus_routes for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));
create policy bus_routes_insert on public.bus_routes for insert to authenticated
  with check (school_id in (select public.schools_i_keep_transport()));
create policy bus_routes_update on public.bus_routes for update to authenticated
  using (school_id in (select public.schools_i_keep_transport()))
  with check (school_id in (select public.schools_i_keep_transport()));

create policy bus_stops_read on public.bus_stops for select to authenticated
  using (school_id in (select public.schools_whose_buses_i_see()));
create policy bus_stops_insert on public.bus_stops for insert to authenticated
  with check (school_id in (select public.schools_i_keep_transport()));
create policy bus_stops_update on public.bus_stops for update to authenticated
  using (school_id in (select public.schools_i_keep_transport()))
  with check (school_id in (select public.schools_i_keep_transport()));

-- bus_crew has no policy and no grant: bus_crew_of() is its one reader.

create policy bus_places_read on public.bus_places for select to authenticated
  using (
    school_id in (select public.schools_i_keep_transport())
    or (
      school_id in (select public.schools_whose_buses_i_see())
      and (
        school_id in (select public.schools_i_principal())
        or student_id in (select public.children_in_my_section_today())
        or (
          stop_id in (select public.stops_i_ride())
          and valid_from <= (now() at time zone 'Asia/Kolkata')::date
          and (valid_to is null or valid_to >= (now() at time zone 'Asia/Kolkata')::date)
        )
      )
    )
  );

create trigger buses_updated_at before update on public.buses
  for each row execute function public.set_updated_at();
create trigger bus_routes_updated_at before update on public.bus_routes
  for each row execute function public.set_updated_at();
create trigger bus_stops_updated_at before update on public.bus_stops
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
    p_school in (select public.schools_i_keep_transport())
    or (public.transport_on(p_school) and (
         public.is_guardian_of(p_school, p_student)
         or p_school in (select public.schools_i_principal())
         or p_student in (select public.children_in_my_section_today())))
  ) is not true then
    raise exception 'not yours to see'
      using errcode = 'insufficient_privilege', hint = 'transport_not_yours';
  end if;
  return query
    select p.trip, b.name, st.name,
           case p.trip when 'to_school' then st.to_school_at else st.to_home_at end,
           p.valid_from, p.valid_to
      from public.bus_places p
      join public.bus_stops st on st.id = p.stop_id and st.school_id = p.school_id
      join public.bus_routes r on r.id = st.route_id and r.school_id = st.school_id
      join public.buses b on b.id = r.bus_id and b.school_id = r.school_id
     where p.school_id = p_school and p.student_id = p_student
       and (p.valid_to is null or p.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
     order by p.trip desc, p.valid_from;
end;
$$;
revoke execute on function public.child_bus(uuid, uuid) from public, anon, service_role;
grant execute on function public.child_bus(uuid, uuid) to authenticated;
comment on function public.child_bus(uuid, uuid) is
  'A child''s bus today and to come, for each journey: the bus, the stop, the time and the days, for the child''s family, whoever keeps transport, the principal and the child''s Class teacher today (docs/transport.md).';
