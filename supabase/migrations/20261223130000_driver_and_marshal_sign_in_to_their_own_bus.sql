-- Driver and Marshal become two user types of their own, who sign in to Rahat
-- and open only their own bus (docs/transport.md, "Driver and Marshal"; the
-- owner, 22 December 2026: "the bus driver and the marshals should be two more
-- user types that will use Rahat", with the route, the stops and "the list of
-- children in his bus and where each one gets off", and "Keep the sign-in
-- similar to what other users and like employees of the school have"). It
-- replaces the wait of 5 December (audit F-043).
--
--   §1 the kinds: Driver and Marshal beside Rahat's ten, with no permission
--      and no sign-in to the school's own pages (no_sign_in stays true). The
--      post titles Driver, Conductor and Bus Attendant move to them from
--      Support, with whoever holds one, and Marshal is a title too.
--   §2 staff.bus_user_id: the account a driver or marshal signs in with. It is
--      a column of its own, and staff.user_id stays empty for them, because
--      about 150 functions and policies ask only "is this account a person of
--      the school" (my_staff_id(), my_staffing(), is_school_staff()): in
--      user_id a driver would have opened leave, messages, colleagues'
--      numbers and more, and every rule written later would have to remember
--      them. This way every one of those rules, old and new, sees nobody,
--      whatever department or permission the person is given.
--   §3 what the account opens: its school and name (my_bus_schools()), and
--      of the bus it is on today the stops, the times and the children
--      (audit F-042: only the children on their own bus), with who joins or
--      leaves that bus within a week. A teacher put on a bus for a day reads
--      the same through the same functions.
--
-- WHO SEES WHAT. A driver and a marshal see, on the days of their turn while
-- they work at the school and it uses Rahat's transport: the bus, its number
-- plate, the other's name, its stops and times, and each child's name,
-- Section and stop. No phone number, no health, no other bus, and nothing
-- the day after. Only the admin gives the sign-in. Colleagues, families and
-- another school's people see what they saw.
--
-- SAFE FOR THE DEPLOYED APP. The new column is empty and nothing deployed
-- writes it; stops_i_ride() answers the same people as before and
-- add_rahat_team_member() keeps its arguments. The deployed app shows the two
-- kinds with "No sign-in", as Support, until the app of the next pull request
-- offers the email. No school in production holds staff yet.
--
-- REVERSE: supabase/reverse/20261223130000_driver_and_marshal_sign_in_to_their_own_bus.sql.

set lock_timeout = '10s';

-- ─── §1 the two user types ──────────────────────────────────────────────────

-- A school's own kind that already has one of the two names keeps everything
-- but the name.
update public.staff_kinds
  set name = name || ' (school''s own)'
  where built_in_key is null and lower(name) in ('driver', 'marshal');

-- seed_default_staff_kinds() as 20261223090000 left it, Driver and Marshal
-- added and Support described without them. The same list as
-- lib/permissions/catalogue.ts; a test keeps the two equal.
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
    (s, 'driver', 'custom', 'Driver',
     'Drives a school bus: signs in to see their own bus of the day, its stops with the times, and which child gets on and off where. Opens nothing else of the school.',
     '{}'::text[],
     'school', true),
    (s, 'marshal', 'custom', 'Marshal',
     'Bus marshal, conductor and bus attendant, who looks after the children on a school bus: signs in to see their own bus of the day, its stops with the times, and which child gets on and off where. Opens nothing else of the school.',
     '{}'::text[],
     'school', true),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

select public.seed_default_staff_kinds(sc.id) from public.schools sc;
update public.staff_kinds k
  set description = 'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.'
  where k.built_in_key = 'support'
    and k.description = 'Drivers, conductors, bus attendants, housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.';

-- The two never sign in to the school's own pages, whatever the admin edits:
-- with no_sign_in they can hold no permission either
-- (staff_kinds_no_sign_in_no_codes).
alter table public.staff_kinds
  add constraint staff_kinds_own_bus_only
  check (coalesce(built_in_key not in ('driver', 'marshal'), true) or (no_sign_in and base_role = 'custom'));

-- seed_default_staff_designations() as 20261223090000 left it, the bus titles
-- under the two kinds. The same list as lib/school/presets.ts.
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
    ('driver', 'driver', 'Driver', 91, null, null),
    ('marshal', 'conductor', 'Conductor', 92, null, null),
    ('marshal', 'bus_attendant', 'Bus Attendant', 93, null, null),
    ('marshal', 'marshal', 'Marshal', 94, null, null),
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

-- Every school's own copy: the new title, then the four that stand under
-- Support (Marshal too, where the school typed it by hand), then whoever
-- holds one.
select public.seed_default_staff_designations(sc.id) from public.schools sc;
update public.staff_designations d
  set kind_id = bus.id
  from public.staff_kinds support, public.staff_kinds bus
  where d.built_in_key in ('driver', 'conductor', 'bus_attendant', 'marshal')
    and support.id = d.kind_id and support.built_in_key = 'support'
    and bus.school_id = d.school_id
    and bus.built_in_key = case d.built_in_key when 'driver' then 'driver' else 'marshal' end;
update public.staff st
  set kind_id = d.kind_id
  from public.staff_designations d
  join public.staff_kinds bus on bus.id = d.kind_id and bus.built_in_key in ('driver', 'marshal')
  join public.staff_kinds support on support.school_id = d.school_id and support.built_in_key = 'support'
  where st.designation_id = d.id and st.kind_id = support.id;

-- ─── §2 their sign-in ───────────────────────────────────────────────────────

alter table public.staff
  add column bus_user_id uuid references auth.users(id) on delete set null,
  add constraint staff_school_id_bus_user_id_key unique (school_id, bus_user_id),
  add constraint staff_one_sign_in check (user_id is null or bus_user_id is null);
create index staff_bus_user_idx on public.staff (bus_user_id);
comment on column public.staff.bus_user_id is
  'The account a driver or a marshal signs in with, null while they have none. Never in user_id, which stays empty for them, so that every rule of the school''s own pages sees nobody; only the my_bus_ functions, stops_i_ride() and schools_i_ride_for() read it. Written by the admin alone (staff_b_bus_sign_in()).';

create function public.staff_b_bus_sign_in() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_was uuid := case when tg_op = 'UPDATE' then old.bus_user_id end;
  v_account uuid;
  v_on_a_bus boolean;
  v_signs_in boolean;
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    if new.bus_user_id is distinct from v_was then
      raise exception 'only an admin may give a driver or a marshal a sign-in (staff %)', new.id
        using errcode = 'insufficient_privilege';
    end if;
    return new; -- any other change is staff_role_write_guard()'s, which runs after
  end if;

  select k.built_in_key in ('driver', 'marshal'), not k.no_sign_in into v_on_a_bus, v_signs_in
    from public.staff_kinds k where k.id = new.kind_id and k.school_id = new.school_id;
  if new.bus_user_id is not null and v_on_a_bus is not true then
    if new.bus_user_id is distinct from v_was then
      raise exception 'only a driver or a marshal has this sign-in (staff %)', new.id
        using errcode = 'check_violation', hint = 'bus_sign_in_kind';
    end if;
    -- A driver given another kind of account signs in as that kind, or, moved
    -- to Support, no longer signs in.
    if v_signs_in and new.user_id is null then
      new.user_id := new.bus_user_id;
    end if;
    new.bus_user_id := null;
  end if;

  v_account := coalesce(new.bus_user_id, new.user_id);
  if v_account is null or (
    tg_op = 'UPDATE' and new.school_id = old.school_id
    and v_account is not distinct from coalesce(old.bus_user_id, old.user_id)
  ) then
    return new;
  end if;
  -- The lock of rahat_team_account_guard() and add_rahat_team_member(): the
  -- last of two people placing one account at once sees the first.
  perform pg_advisory_xact_lock(hashtextextended('rahat_team_account:' || v_account::text, 0));
  if new.bus_user_id is not null and exists (
    select 1 from public.rahat_team_members m where m.user_id = v_account and m.ended_at is null
  ) then
    raise exception 'an account on the Rahat team is never a school''s or a family''s'
      using errcode = 'check_violation', hint = 'rahat_team_account';
  end if;
  -- Two ordinary sign-ins of one account are staff_school_id_user_id_key's.
  if exists (
    select 1 from public.staff st
     where st.school_id = new.school_id and st.id <> new.id
       and (st.bus_user_id = v_account or (new.bus_user_id is not null and st.user_id = v_account))
  ) then
    raise exception 'this account is already a member of staff here (staff %)', new.id
      using errcode = 'unique_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.staff_b_bus_sign_in() from public, anon, authenticated, service_role;
comment on function public.staff_b_bus_sign_in() is
  'Keeps a driver''s or marshal''s sign-in in staff.bus_user_id: only the admin gives it (or a connection with no one signed in), only those two kinds hold it (hint bus_sign_in_kind), it follows the person to another kind of account, and one account is one member of staff in a school. An account of the Rahat team is refused (hint rahat_team_account).';
-- Named to run after staff_a_kind_derives_role, which settles the kind, and
-- before staff_role_write_guard.
create trigger staff_b_bus_sign_in
  before insert or update of user_id, bus_user_id, kind_id, school_id on public.staff
  for each row execute function public.staff_b_bus_sign_in();

-- add_rahat_team_member() as 20261124010000 left it, a driver's or marshal's
-- account refused like any other of a school's.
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
  if exists (select 1 from public.staff st where p_user in (st.user_id, st.bus_user_id))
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

-- ─── §3 their own bus ───────────────────────────────────────────────────────

-- The bus a person is on today: the one question every answer below starts
-- from, for an ordinary sign-in (a teacher put on a bus) and a driver's or
-- marshal's alike.
create function public.my_buses_today()
returns table (school_id uuid, staff_id uuid, bus_id uuid, job text)
language sql stable security definer set search_path = '' as $$
  select st.school_id, st.id, c.bus_id, c.job
    from public.staff st
   cross join lateral public.bus_crew_dated(st.school_id) c
   where (st.user_id = (select auth.uid()) or st.bus_user_id = (select auth.uid()))
     and exists (
       select 1 from public.school_modules m
        where m.school_id = st.school_id and m.module_key = 'transport' and m.switched_off_at is null
     )
     and c.staff_id = st.id
     and daterange(c.valid_from, c.valid_to, '[]') @> (now() at time zone 'Asia/Kolkata')::date;
$$;
revoke execute on function public.my_buses_today() from public, anon, service_role;
grant execute on function public.my_buses_today() to authenticated;
comment on function public.my_buses_today() is
  'The bus the signed-in person drives, or is marshal of, today, at each school: none before their turn begins, the day after it or their last day, or while the school has Transport off.';

create or replace function public.stops_i_ride() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.id
    from public.my_buses_today() m
    join public.bus_route_buses rb on rb.bus_id = m.bus_id and rb.school_id = m.school_id
    join public.bus_stops st on st.route_id = rb.route_id and st.removed_at is null
   where daterange(rb.valid_from, rb.valid_to, '[]') @> (now() at time zone 'Asia/Kolkata')::date;
$$;
revoke execute on function public.stops_i_ride() from public, anon, service_role;
grant execute on function public.stops_i_ride() to authenticated;

create function public.schools_i_ride_for() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct m.school_id from public.my_buses_today() m;
$$;
revoke execute on function public.schools_i_ride_for() from public, anon, service_role;
grant execute on function public.schools_i_ride_for() to authenticated;
comment on function public.schools_i_ride_for() is
  'The schools whose bus the signed-in person drives or is marshal of today: for a rule on something of the school every bus needs, as its gate on the map.';

-- What a driver's or marshal's sign-in finds, as my_schools() for others.
create function public.my_bus_schools()
returns table (school_id uuid, slug text, name text, staff_id uuid, full_name text, kind text, left_on date, has_left boolean)
language sql stable security definer set search_path = '' as $$
  select sc.id, sc.slug, sc.name, st.id, st.full_name, k.built_in_key, st.left_on,
         coalesce(st.left_on < (now() at time zone 'Asia/Kolkata')::date, false)
    from public.staff st
    join public.schools sc on sc.id = st.school_id
    join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
   where st.bus_user_id = (select auth.uid())
   order by sc.name, sc.id;
$$;
revoke execute on function public.my_bus_schools() from public, anon, service_role;
grant execute on function public.my_bus_schools() to authenticated;
comment on function public.my_bus_schools() is
  'The schools the signed-in account is a driver or marshal at, with their own name, user type (driver or marshal) and last day; also with Transport off and after that day, so the app can say so.';

-- A driver or a marshal who is also a parent changes the address they sign in
-- with under "My details". The Staff page and the next code go by staff.email,
-- so it follows, as a teacher's does (staff_update_self). They reach no staff
-- row themselves and name no address here: theirs is brought up to the one
-- they now sign in with. From the day after their last day at a school its
-- record of them stays as it was, and they are given no address of its admins,
-- as a teacher who left is not; nor is an admin who has left named to anyone.
create function public.bus_sign_in_address_moved()
returns table (full_name text, admin_email text)
language sql security definer set search_path = '' as $$
  with moved as (
    update public.staff st set email = lower(u.email)
      from auth.users u
     where u.id = (select auth.uid()) and u.email is not null
       and st.bus_user_id = u.id and st.email is distinct from lower(u.email)
       and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    returning st.school_id, st.full_name
  )
  select m.full_name, ad.email
    from moved m
    join public.staff ad on ad.school_id = m.school_id and ad.role = 'admin' and ad.email is not null
     and (ad.left_on is null or ad.left_on >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.bus_sign_in_address_moved() from public, anon, service_role;
grant execute on function public.bus_sign_in_address_moved() to authenticated;
comment on function public.bus_sign_in_address_moved() is
  'Brings the email on a driver''s or marshal''s staff row to the address they now sign in with, and answers whom the app tells: the admins who work at the schools where it moved, nobody when nothing did. A school where their last day has passed is left as it is.';

create function public.my_bus_turns(p_school uuid)
returns table (bus_id uuid, bus text, number_plate text, job text, valid_from date, valid_to date, is_today boolean, with_name text)
language sql stable security definer set search_path = '' as $$
  with now_on as (
    select m.bus_id, m.job from public.my_buses_today() m where m.school_id = p_school
  )
  select b.id, b.name, b.number_plate, c.job, c.valid_from, c.valid_to, t.is_today,
         case when t.is_today then (
           select other.full_name
             from public.bus_crew_dated(p_school) o
             join public.staff other on other.id = o.staff_id
            where o.bus_id = c.bus_id and o.job <> c.job
              and daterange(o.valid_from, o.valid_to, '[]') @> d.today
         ) end
    from (select (now() at time zone 'Asia/Kolkata')::date as today) d
   cross join public.staff st
   cross join lateral public.bus_crew_dated(st.school_id) c
    join public.buses b on b.id = c.bus_id
   cross join lateral (
     select exists (select 1 from now_on n where n.bus_id = c.bus_id and n.job = c.job)
            and daterange(c.valid_from, c.valid_to, '[]') @> d.today as is_today
   ) t
   where st.school_id = p_school and (st.user_id = (select auth.uid()) or st.bus_user_id = (select auth.uid()))
     and exists (
       select 1 from public.school_modules m
        where m.school_id = p_school and m.module_key = 'transport' and m.switched_off_at is null
     )
     and c.staff_id = st.id
     and (c.valid_to is null or c.valid_to >= d.today)
   order by c.valid_from;
$$;
revoke execute on function public.my_bus_turns(uuid) from public, anon, service_role;
grant execute on function public.my_bus_turns(uuid) to authenticated;
comment on function public.my_bus_turns(uuid) is
  'The signed-in person''s own turns on a bus, today''s (is_today) and those to come: the bus, its number plate, driver or marshal, the days, and today the name of the other of the two.';

create function public.my_bus_stops(p_school uuid)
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
revoke execute on function public.my_bus_stops(uuid) from public, anon, service_role;
grant execute on function public.my_bus_stops(uuid) to authenticated;
comment on function public.my_bus_stops(uuid) is
  'The stops of the signed-in person''s own bus today, with its time at each on the way to school and home; a time is null where it does not stop on that journey.';

-- The Section beside a child's name in a bus's lists. A place nobody ended runs
-- to the end of its own school year, as everywhere in Rahat: last year's is
-- not this year's Section. One entered in error ends the day before it begins
-- and stood on no day (it is no date range, so none is made of it here).
create function public.bus_child_section(p_student uuid, p_day date) returns text
language sql stable security definer set search_path = '' as $$
  select public.section_label(cl.name, cl.short_name, sec.name)
    from public.enrollments e
    join public.academic_sessions ses on ses.id = e.session_id
    join public.sections sec on sec.id = e.section_id
    join public.class_levels cl on cl.id = sec.class_level_id
   where e.student_id = p_student and e.valid_from <= p_day and coalesce(e.valid_to, ses.ends_on) >= p_day
   order by e.valid_from desc
   limit 1;
$$;
revoke execute on function public.bus_child_section(uuid, date) from public, anon, authenticated, service_role;
comment on function public.bus_child_section(uuid, date) is
  'Class and Section of a child on a day, as "3-A", for the lists of a bus; null on a day the child has no place. Called only by functions that have checked who asks.';

create function public.my_bus_children(p_school uuid)
returns table (bus_id uuid, trip text, stop_id uuid, student_id uuid, child text, section text)
language sql stable security definer set search_path = '' as $$
  select s.bus_id, p.trip, s.stop_id, p.student_id, child.full_name, public.bus_child_section(p.student_id, d.today)
    from public.my_bus_stops(p_school) s
   cross join (select (now() at time zone 'Asia/Kolkata')::date as today) d
    join public.bus_places p on p.stop_id = s.stop_id and daterange(p.valid_from, p.valid_to, '[]') @> d.today
     and case p.trip when 'to_school' then s.to_school else s.to_home end is not null
    join public.students child on child.id = p.student_id
   order by p.trip desc, child.full_name;
$$;
revoke execute on function public.my_bus_children(uuid) from public, anon, service_role;
grant execute on function public.my_bus_children(uuid) to authenticated;
comment on function public.my_bus_children(uuid) is
  'The children on the signed-in person''s own bus today, each journey apart: name, Section and the stop where they get on or off (the owner, 5 December 2026, audit F-042: only the children on their own bus).';

-- A child who joins the bus, leaves it or gets another stop on it, from a week
-- back to a week ahead, so that neither is surprised at a stop. A child moving
-- to another bus is told there as joining; here only that they leave, never
-- where to or why. A child who left the school keeps the Section of the last day.
create function public.my_bus_joining_leaving(p_school uuid)
returns table (bus_id uuid, student_id uuid, child text, section text, trip text, what text, on_day date, until date, stop text, at time, was_stop text)
language sql stable security definer set search_path = '' as $$
  with near as (
    select d.today - 7 as first, d.today + 7 as last
      from (select (now() at time zone 'Asia/Kolkata')::date as today) d
  ), mine as (
    select m.bus_id from public.my_buses_today() m where m.school_id = p_school
  ), riders as (
    select coalesce(array_agg(distinct p.student_id), '{}') as ids
      from mine
     cross join near
      join public.bus_route_buses rb on rb.bus_id = mine.bus_id
       and daterange(rb.valid_from, rb.valid_to, '[]') && daterange(near.first - 1, near.last, '[]')
      join public.bus_stops st on st.route_id = rb.route_id
      join public.bus_places p on p.stop_id = st.id
       and daterange(p.valid_from, p.valid_to, '[]') && daterange(near.first - 1, near.last, '[]')
  ), rides as (
    select r.bus_id, r.student_id, r.trip, r.stop, r.at, r.valid_from, r.valid_to,
           (r.valid_from = lag(r.valid_to) over w + 1 and lower(r.stop) = lower(lag(r.stop) over w)) is true as runs_on
      from riders
     cross join lateral public.bus_rides_of(riders.ids) r
     where r.bus_id in (select mine.bus_id from mine)
    window w as (partition by r.bus_id, r.student_id, r.trip order by r.valid_from)
  ), numbered as (
    select rides.*, count(*) filter (where not runs_on) over (partition by rides.bus_id, rides.student_id, rides.trip order by rides.valid_from) as stay
      from rides
  ), stays as (
    select n.bus_id, n.student_id, n.trip, min(n.stop) as stop, (array_agg(n.at order by n.valid_from))[1] as at,
           min(n.valid_from) as begins, case when bool_or(n.valid_to is null) then null else max(n.valid_to) end as ends
      from numbered n
     group by n.bus_id, n.student_id, n.trip, n.stay
  ), beside as (
    select s.*, lag(s.ends) over w as ended_before, lag(s.stop) over w as stop_before, lead(s.begins) over w as begins_next
      from stays s
    window w as (partition by s.bus_id, s.student_id, s.trip order by s.begins)
  ), changes as (
    select b.bus_id, b.student_id, b.trip,
           case when b.ended_before = b.begins - 1 then 'moves' else 'joins' end as what,
           b.begins as on_day, b.ends as until, b.stop, b.at,
           case when b.ended_before = b.begins - 1 then b.stop_before end as was_stop
      from beside b, near
     where b.begins between near.first and near.last
    union all
    select b.bus_id, b.student_id, b.trip, 'leaves', b.ends + 1, b.begins_next - 1, null, null, b.stop
      from beside b, near
     where b.ends + 1 between near.first and near.last and b.begins_next is distinct from b.ends + 1
  )
  select c.bus_id, c.student_id, child.full_name,
         coalesce(public.bus_child_section(c.student_id, c.on_day), public.bus_child_section(c.student_id, c.on_day - 1)),
         c.trip, c.what, c.on_day, c.until, c.stop, c.at, c.was_stop
    from changes c
    join public.students child on child.id = c.student_id
   order by c.on_day, child.full_name, c.trip desc;
$$;
revoke execute on function public.my_bus_joining_leaving(uuid) from public, anon, service_role;
grant execute on function public.my_bus_joining_leaving(uuid) to authenticated;
comment on function public.my_bus_joining_leaving(uuid) is
  'Who joins (joins), leaves (leaves) or gets on or off elsewhere on (moves) the signed-in person''s own bus from a week back to a week ahead, from which day and, for some days, until when. Never the other bus of a child who changes bus, nor the reason.';
