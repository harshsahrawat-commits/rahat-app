-- Reverse of migration 20261223130000_driver_and_marshal_sign_in_to_their_own_bus.sql:
-- drivers, conductors, bus attendants and marshals go back to Support, on the
-- school's record with no sign-in, as 20261223090000 left them; the two user
-- types, staff.bus_user_id and the functions of their own bus go; stops_i_ride(),
-- add_rahat_team_member() and the two seed functions are put back as they were.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which account each driver and marshal signed in with: the
-- account itself stays and opens nothing. Who is on which bus stays. The
-- title Marshal stays as the school's own title where somebody holds it. Put
-- back the app from before these functions are read first.

set lock_timeout = '10s';

drop function if exists public.my_bus_joining_leaving(uuid);
drop function if exists public.my_bus_children(uuid);
drop function if exists public.bus_child_section(uuid, date);
drop function if exists public.my_bus_stops(uuid);
drop function if exists public.my_bus_turns(uuid);
drop function if exists public.bus_sign_in_address_moved();
drop function if exists public.my_bus_schools();
drop function if exists public.schools_i_ride_for();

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
drop function if exists public.my_buses_today();

create or replace function public.add_rahat_team_member(p_user uuid, p_full_name text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := nullif(btrim(p_full_name), '');
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'no such account'
      using errcode = 'no_data_found', hint = 'team_member_account';
  end if;
  if v_name is null or char_length(v_name) > 200 then
    raise exception 'a name is one to 200 characters'
      using errcode = 'check_violation', hint = 'team_member_name';
  end if;
  -- One at a time for an account, with rahat_team_account_guard(): a school
  -- giving this account a place at this very moment waits here, and then
  -- sees the team's row, or is seen by the check below.
  perform pg_advisory_xact_lock(hashtextextended('rahat_team_account:' || p_user::text, 0));
  if exists (select 1 from public.staff st where st.user_id = p_user)
     or exists (select 1 from public.guardians g where g.user_id = p_user) then
    raise exception 'an account that belongs to a school or a family is never put on the Rahat team'
      using errcode = 'check_violation', hint = 'team_member_school_account';
  end if;
  insert into public.rahat_team_members (user_id, full_name)
  values (p_user, v_name)
  on conflict (user_id) do update set full_name = excluded.full_name, ended_at = null;
  return p_user;
end;
$$;
revoke execute on function public.add_rahat_team_member(uuid, text) from public, anon, authenticated;
grant execute on function public.add_rahat_team_member(uuid, text) to service_role;

drop trigger if exists staff_b_bus_sign_in on public.staff;
drop function if exists public.staff_b_bus_sign_in();
alter table public.staff drop column if exists bus_user_id;

-- Titles first, then their holders: a title of another kind than its
-- holder's is refused (staff_designation_guard()). A school may have retired
-- Support since its drivers left it, and nobody is put on a retired kind, so
-- it is active for the move and retired again after it.
do $$
declare
  v_support record;
begin
  for v_support in select k.id, k.school_id, k.status from public.staff_kinds k where k.built_in_key = 'support' loop
    update public.staff_kinds set status = 'active' where id = v_support.id and status <> 'active';
    update public.staff_designations d set kind_id = v_support.id
      from public.staff_kinds bus
      where bus.id = d.kind_id and bus.school_id = v_support.school_id and bus.built_in_key in ('driver', 'marshal');
    update public.staff st set kind_id = v_support.id
      from public.staff_kinds bus
      where bus.id = st.kind_id and bus.school_id = v_support.school_id and bus.built_in_key in ('driver', 'marshal');
    -- What a school wrote for its drivers or marshals is for Support again.
    update public.school_rulebook r set for_kind = v_support.id
      from public.staff_kinds bus
      where bus.id = r.for_kind and bus.school_id = v_support.school_id and bus.built_in_key in ('driver', 'marshal');
    update public.case_findings f set for_kind = v_support.id
      from public.staff_kinds bus
      where bus.id = f.for_kind and bus.school_id = v_support.school_id and bus.built_in_key in ('driver', 'marshal');
    update public.staff_kind_proposals p set kind_id = v_support.id
      from public.staff_kinds bus
      where bus.id = p.kind_id and bus.school_id = v_support.school_id and bus.built_in_key in ('driver', 'marshal');
    update public.staff_kinds set status = v_support.status where id = v_support.id and status <> v_support.status;
  end loop;
end $$;
delete from public.staff_designations d
  where d.built_in_key = 'marshal' and not exists (select 1 from public.staff st where st.designation_id = d.id);
update public.staff_designations set built_in_key = null where built_in_key = 'marshal';
delete from public.staff_kinds where built_in_key in ('driver', 'marshal');
alter table public.staff_kinds drop constraint if exists staff_kinds_own_bus_only;
update public.staff_kinds
  set name = regexp_replace(name, ' \(school''s own\)$', '')
  where built_in_key is null and lower(name) in ('driver (school''s own)', 'marshal (school''s own)');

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
update public.staff_kinds k
  set description = 'Drivers, conductors, bus attendants, housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.'
  where k.built_in_key = 'support'
    and k.description = 'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.';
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
