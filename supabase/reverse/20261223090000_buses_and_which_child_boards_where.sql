-- Reverse of migration 20261223090000_buses_and_which_child_boards_where.sql:
-- the school's buses and which child boards where (transport, part 1) come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every school's buses, routes, stops, times, drivers, marshals
-- and children's places on a bus, the log of every change to them, and the
-- transport module with every school's switch for it.
--
-- HOW TO USE IT: deploy application code that no longer reads transport
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

drop trigger staff_joining_day_moves_bus on public.staff;
drop function public.staff_joining_day_moves_bus();
drop trigger student_admissions_left_ends_bus on public.student_admissions;
drop function public.student_admissions_left_ends_bus();
drop function public.bus_rides_changed(uuid, timestamptz);
drop function public.bus_rides_differ(jsonb, jsonb);
drop function public.child_bus(uuid, uuid);
drop function public.take_child_off_bus(uuid, text[], date, date, text);
drop function public.place_child_on_bus(uuid, uuid, text[], date, date, text);
drop function public.place_children_on_buses(uuid, jsonb, date, date, text);
drop function public.set_bus_crew(uuid, text, uuid, date, date, text);
drop function public.bus_crew_days(uuid, uuid, text, date, date);
drop function public.set_route_bus(uuid, uuid, date, date, text);
drop function public.set_bus_stop_times(uuid, jsonb, date, date, text);
drop function public.add_bus_stop(uuid, text, time, time, date, date, text);
drop function public.add_bus_route(uuid, text, uuid, date, date, text);
drop function public.bus_keeper_check(uuid);
drop function public.bus_crew_of(uuid);
drop table public.bus_ride_changes;
drop table public.bus_changes;
drop table public.bus_places;
drop table public.bus_crew;
drop table public.bus_stop_times;
drop table public.bus_stops;
drop table public.bus_route_buses;
drop table public.bus_routes;
drop table public.buses;
drop function public.bus_edits_one_at_a_time();
drop function public.bus_stops_changed();
drop function public.bus_stops_guard();
drop function public.bus_routes_guard();
drop function public.buses_changed();
drop function public.buses_guard();
drop function public.bus_route_overfull(uuid, date);
drop function public.bus_runs_route(uuid, date, date);
drop function public.bus_stops_there(uuid, text, date, date);
drop function public.bus_days_check(date, date);
drop function public.bus_days_set(text, uuid, uuid, text, text, date, date);
drop function public.bus_days_set_many(text, uuid, date, jsonb);
drop function public.bus_one_at_a_time(uuid);
drop function public.bus_riders(uuid, uuid);
drop function public.bus_rides_after(uuid[]);
drop function public.bus_rides_before(uuid[], text);
drop function public.bus_rides_ahead(uuid[]);
drop function public.bus_rides_of(uuid[]);
drop function public.bus_change_logged(uuid, text, jsonb, jsonb, date, date, text, uuid, uuid, uuid, uuid);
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

-- Drivers, conductors and bus attendants go back to the Transport kind, as
-- 20261003120000 and 20261222040000 had them, in a school where nobody holds
-- the title.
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
    ('transport', 'driver', 'Driver', 91, null, null),
    ('transport', 'conductor', 'Conductor', 92, null, null),
    ('transport', 'bus_attendant', 'Bus Attendant', 93, null, null),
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
     'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.',
     array['transport.manage'],
     'school', false),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

update public.staff_kinds k
  set description = 'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.'
  where k.built_in_key = 'transport'
    and k.description = 'Transport in-charge: finds any child, and keeps the buses, their routes and stops, and who rides them.';
update public.staff_kinds k
  set description = 'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.'
  where k.built_in_key = 'support'
    and k.description = 'Drivers, conductors, bus attendants, housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.';
update public.staff_designations d
  set kind_id = transport.id
  from public.staff_kinds transport, public.staff_kinds support
  where d.built_in_key in ('driver', 'conductor', 'bus_attendant')
    and support.id = d.kind_id and support.built_in_key = 'support'
    and transport.school_id = d.school_id and transport.built_in_key = 'transport'
    and not exists (select 1 from public.staff st where st.designation_id = d.id);
