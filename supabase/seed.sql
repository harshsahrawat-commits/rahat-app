-- Local development seed — enough to sign in, reach the staff app, and see
-- the access rule and the analysis page working.
--
-- Runs after the migrations on `supabase start` (first boot) and on
-- `supabase db reset`, against the LOCAL Docker stack only. `supabase db push`
-- ignores seeds unless --include-seed is passed. NEVER pass it: everything here
-- is fake, and the tripwire below aborts if it ever meets a database with data.
--
-- WHY A SEED IS NEEDED AT ALL. Rahat is invite-only
-- (20260806130000_retire_self_provisioning): signing up provisions nothing, so
-- on a fresh local database a new sign-in has no school and lands on /parent.
-- Reaching the staff app takes three things, all created here:
--   1. an auth user (+ its email identity) for the sign-in code to be sent to
--   2. a school
--   3. a staff row joining the two — lib/supabase/access.ts finds the school by
--      staff.user_id = auth.uid()
--
-- HOW TO SIGN IN LOCALLY
--   1. `npm run dev`, open http://localhost:3000/sign-in
--   2. enter   principal@dev-school.test   (sees everything)
--        or   teacher@dev-school.test     (Class teacher of 4-A: takes its attendance)
--        or   teacher2@dev-school.test    (Class teacher of 8-A; 4-A's Class teacher
--                                          can hand a day of 4-A to this teacher;
--                                          Rahat offers to keep her register job
--                                          as a skill, section 9)
--        or   admin@dev-school.test       (the school's admin: School set-up)
--        or   office@dev-school.test      (the Office kind)
--        or   counsellor@dev-school.test  (the Counsellor kind)
--        or   accounts@dev-school.test    (the Accounts kind, one of the school's other kinds)
--        or   staff@other-school.test     (a principal at a SECOND school, Other School:
--                                          what staff of another school see at /dev-school)
--   3. open Mailpit at http://127.0.0.1:54324, read the six-digit code, type it in
--   4. you land on http://localhost:3000/dev-school (the admin lands on
--      http://localhost:3000/dev-school/admin)
--
-- A MEMBER OF THE RAHAT TEAM signs in only with a password, at
-- http://localhost:3000/sign-in/team/password: team@rahat.test   and the
-- password   rahat-team-local   (made up, for this stack only); no emailed
-- code opens a team account (audit F-106). They land on /team: Rahat's own people, who are on no school's staff and
-- are the only ones who read a school's onboarding case file
-- (docs/adapting-plan.md, section 5.1). Dev School has a case file open and
-- Other School has none, so the team's home shows both.
--
-- A PARENT signs in the same way, as   parent@dev-school.test   and lands on
-- /parent, which opens Aarav Test's page: twelve weeks of attendance, drawn as
-- a register. Parents will move to a phone number and a code sent by WhatsApp
-- once a school is ready (issue #60); until then, and for the demo, they use
-- email exactly as staff do. The phone path is built and the same parent can use
-- it: with PHONE_SIGN_IN=on in .env.local, choose "Parent", enter 98000 00001,
-- then the code 123456. Nothing is sent; the number and its code are fixed in
-- supabase/config.toml.
--
-- The users have NO password on purpose: the app signs in by emailed code only.
-- And `.test` is a reserved TLD that can never receive mail, so outside this
-- stack (where Mailpit catches everything) nobody could sign in as them.
--
-- WHAT THE DATA IS FOR. The access rule needs a contrast to be visible, so
-- there are two Sections, 4-A (three children) and 8-A (two children), in the
-- academic session that holds today's date. The teacher is Class teacher of
-- 4-A and teaches Mathematics for 4-A. A second teacher is Class teacher of
-- 8-A and teaches Science for 8-A, so a Class teacher has a colleague to hand
-- a day's attendance to (step 5b).
-- Every member of staff finds any child by name, admission number and
-- Section, so the teacher sees all six children, but their personal details,
-- family and health only for 4-A's (the access rule, #64). A test's marks are
-- its teacher's own until published: Sample test 1 is published and shared
-- with parents, Sample test 2 is still the teacher's working copy, and 8-A's
-- test is published. So the teacher reads all six Mathematics marks, the
-- principal, office and counsellor read the five published ones, 8-A's Class
-- teacher reads 8-A's two, and the parent sees Aarav Test's Sample test 1.
-- Aarav Test also has a health record, for the people who look after him.
-- Mathematics for 4-A has two tests chosen for the analysis page: one where
-- nobody is below the 40% pass mark (35, 37, 48 of 50) and one with a child
-- below it, one exactly on it and one above (12, 20, 45 of 50). A sixth child,
-- Ishaan Test, is admitted into Class IV but "Not placed in a Section" yet.
-- Dev School keeps fees in Rahat (step 11): tuition every month, due on the
-- 1st, ₹4,000 for Class IV and ₹5,000 for Class VIII, paid by UPI to the
-- made-up UPI ID devschool@okaxis; nothing is paid yet, so every child owes.
-- Every person's name ends in "Test". None of it describes a real person or school.
--
-- What never belongs in this file: schema (that is a migration) or real data
-- about a real school, teacher, parent or child.

-- One DO block, so the tripwire and the inserts succeed or fail as a unit.
do $$
declare
  -- India's today: the database's own date is on yesterday until 5:30 AM India time (#1737).
  today          constant date := (now() at time zone 'Asia/Kolkata')::date;
  dev_school_id constant uuid := 'de000000-0000-4000-8000-0000000000a1';

  principal_user_id constant uuid := 'de000000-0000-4000-8000-000000000001';
  principal_email   constant text := 'principal@dev-school.test';
  teacher_user_id   constant uuid := 'de000000-0000-4000-8000-000000000002';
  teacher_email     constant text := 'teacher@dev-school.test';
  teacher_staff_id  constant uuid := 'de000000-0000-4000-8000-0000000000b2';
  teacher2_user_id  constant uuid := 'de000000-0000-4000-8000-000000000005';
  teacher2_email    constant text := 'teacher2@dev-school.test';
  teacher2_staff_id constant uuid := 'de000000-0000-4000-8000-0000000000b5';
  -- One person on each remaining kind the product map shows (docs/product-map.md),
  -- and a member of staff at a second school.
  office_user_id     constant uuid := 'de000000-0000-4000-8000-000000000006';
  office_email       constant text := 'office@dev-school.test';
  counsellor_user_id constant uuid := 'de000000-0000-4000-8000-000000000007';
  counsellor_email   constant text := 'counsellor@dev-school.test';
  accounts_user_id   constant uuid := 'de000000-0000-4000-8000-000000000008';
  accounts_email     constant text := 'accounts@dev-school.test';
  other_user_id      constant uuid := 'de000000-0000-4000-8000-000000000009';
  other_email        constant text := 'staff@other-school.test';
  other_school_id    constant uuid := 'de000000-0000-4000-8000-0000000000a2';
  -- The admin is its own account, never a principal with extra powers
  -- (docs/school-architecture.md, part 10).
  admin_user_id     constant uuid := 'de000000-0000-4000-8000-000000000004';
  admin_email       constant text := 'admin@dev-school.test';
  -- A member of the Rahat team: an account of no school and no family
  -- (migration 20261124010000).
  team_user_id      constant uuid := 'de000000-0000-4000-8000-00000000000a';
  team_email        constant text := 'team@rahat.test';

  -- The parent is ONE account with two ways in: an email (how parents sign in
  -- until WhatsApp codes are set up) and a phone number (how they will). Auth
  -- stores a number without its "+": this is +91 98000 00001, and
  -- supabase/config.toml lists it under [auth.sms.test_otp] with the code
  -- 123456, so nothing is ever sent.
  parent_user_id  constant uuid := 'de000000-0000-4000-8000-000000000003';
  parent_email    constant text := 'parent@dev-school.test';
  parent_phone    constant text := '919800000001';
  parent_guardian constant uuid := 'de000000-0000-4000-8000-0000000000f1';

  stu_1 constant uuid := 'de000000-0000-4000-8000-0000000000d1'; -- 4-A
  stu_2 constant uuid := 'de000000-0000-4000-8000-0000000000d2'; -- 4-A
  stu_3 constant uuid := 'de000000-0000-4000-8000-0000000000d3'; -- 4-A
  stu_4 constant uuid := 'de000000-0000-4000-8000-0000000000d4'; -- 8-A
  stu_5 constant uuid := 'de000000-0000-4000-8000-0000000000d5'; -- 8-A
  stu_6 constant uuid := 'de000000-0000-4000-8000-0000000000d6'; -- Class IV, not placed

  asm_clear constant uuid := 'de000000-0000-4000-8000-0000000000e1'; -- Maths 4-A, nobody below 40%
  asm_mixed constant uuid := 'de000000-0000-4000-8000-0000000000e2'; -- Maths 4-A, below / exactly at / above
  asm_8a    constant uuid := 'de000000-0000-4000-8000-0000000000e3'; -- Science 8-A
  teacher_designation_id uuid; -- TGT, one of the preset post titles every school starts with

  -- The school as School set-up describes it (steps 3 and 4b): the session
  -- that holds today, the usual Classes, a Section of Class IV and of Class
  -- VIII, and the subjects each studies.
  session_id constant uuid := 'de000000-0000-4000-8000-000000000a01';
  section_4a constant uuid := 'de000000-0000-4000-8000-000000000a41';
  section_8a constant uuid := 'de000000-0000-4000-8000-000000000a81';
  -- An April-to-March session holding today, so the attendance and tests
  -- below always fall inside it, whenever the seed runs.
  session_start constant date := make_date(
    extract(year from today)::int - case when extract(month from today) < 4 then 1 else 0 end, 4, 1);
  -- The twelve weeks before today, or as much of them as the session holds.
  window_start constant date := greatest(today - 84, session_start);
  level_4 uuid;
  level_8 uuid;
  maths_4a_group uuid;
  science_8a_group uuid;

  u record;
begin
  -- TRIPWIRE. A freshly reset local database has no schools and no users. Any
  -- other database — above all the hosted project — is not ours to seed.
  if exists (select 1 from public.schools) or exists (select 1 from auth.users) then
    raise exception
      'seed.sql refuses to run: this database already has schools or users. '
      'It is only for a freshly reset LOCAL stack (supabase db reset).';
  end if;

  -- 1. The auth users. The four token columns must be '' rather than NULL:
  --    GoTrue scans them into Go strings and errors on NULL.
  for u in
    select * from (values
      (principal_user_id, principal_email),
      (teacher_user_id,   teacher_email),
      (teacher2_user_id,  teacher2_email),
      (admin_user_id,     admin_email),
      (office_user_id,     office_email),
      (counsellor_user_id, counsellor_email),
      (accounts_user_id,   accounts_email),
      (other_user_id,      other_email),
      (team_user_id,       team_email)
    ) as t(id, email)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id,
      'authenticated', 'authenticated', u.email, now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(),
      '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider, provider_id, identity_data,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), u.id, 'email', u.id::text,
      jsonb_build_object(
        'sub', u.id::text,
        'email', u.email,
        'email_verified', true,
        'phone_verified', false
      ),
      now(), now(), now()
    );
  end loop;

  -- 1b. The parent's auth user: an email AND a phone, both confirmed, with one
  --     identity for each. Same rule for the token columns as above. Confirmed
  --     matters: with public sign-ups off, an unconfirmed account is refused a
  --     code (the page moves on to the code step, but no email comes).
  insert into auth.users (
    instance_id, id, aud, role, email, email_confirmed_at, phone, phone_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', parent_user_id,
    'authenticated', 'authenticated', parent_email, now(), parent_phone, now(),
    '{"provider":"email","providers":["email","phone"]}', '{}', now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (
    id, user_id, provider, provider_id, identity_data,
    last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), parent_user_id, 'email', parent_user_id::text,
    jsonb_build_object(
      'sub', parent_user_id::text,
      'email', parent_email,
      'email_verified', true,
      'phone_verified', false
    ),
    now(), now(), now()
  );

  insert into auth.identities (
    id, user_id, provider, provider_id, identity_data,
    last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), parent_user_id, 'phone', parent_user_id::text,
    jsonb_build_object(
      'sub', parent_user_id::text,
      'phone', parent_phone,
      'email_verified', false,
      'phone_verified', true
    ),
    now(), now(), now()
  );

  -- 2. The school. The slug is the first URL segment: /dev-school
  insert into public.schools (id, slug, name)
  values (dev_school_id, 'dev-school', 'Dev School (local only)');

  -- 3. The memberships. onboarded_at is left NULL so a first visit shows the
  --    onboarding tour, as a new user sees it.
  --    Each row's kind of account is found from its role by the trigger
  --    staff_a_kind_derives_role (step 4a): the school's default kinds were
  --    written by the trigger on schools above, with their preset post
  --    titles (#225). The teachers are TGTs, and have a joining date, so the
  --    Staff screen has something to show.
  select id into strict teacher_designation_id from public.staff_designations
    where school_id = dev_school_id and built_in_key = 'tgt';

  insert into public.staff (id, school_id, user_id, role, full_name, email, designation_id, joined_on) values
    (gen_random_uuid(), dev_school_id, principal_user_id, 'principal', 'Priya Principal Test', principal_email, null, '2020-04-01'),
    (teacher_staff_id,  dev_school_id, teacher_user_id,   'teacher',   'Tarun Teacher Test',   teacher_email,   teacher_designation_id, '2023-04-01'),
    (teacher2_staff_id, dev_school_id, teacher2_user_id,  'teacher',   'Sunita Teacher Test',  teacher2_email,  teacher_designation_id, '2024-04-01'),
    (gen_random_uuid(), dev_school_id, admin_user_id,     'admin',     'Anita Admin Test',     admin_email,     null, '2026-04-01'),
    (gen_random_uuid(), dev_school_id, office_user_id,    'office',    'Omkar Office Test',    office_email,    null, '2021-06-01'),
    (gen_random_uuid(), dev_school_id, counsellor_user_id,'counselor', 'Chitra Counsellor Test', counsellor_email, null, '2022-07-01');

  -- On the school's Accounts kind, one of Rahat's other default kinds: its
  -- people carry the role word 'custom'.
  insert into public.staff (school_id, user_id, role, kind_id, full_name, email, joined_on)
  select dev_school_id, accounts_user_id, 'custom', k.id, 'Arun Accounts Test', accounts_email, '2024-01-15'
  from public.staff_kinds k
  where k.school_id = dev_school_id and k.built_in_key = 'accounts';

  -- Nobody joins the Office by themselves (audit F-167, migration
  -- 20261222050000): the admin adds each clerk, so Anita adds Omkar, as she
  -- would on the Departments page, and he reads the office's messages.
  insert into public.department_members (school_id, department_id, staff_id)
  select dev_school_id, d.id, st.id
  from public.departments d
  join public.staff st on st.school_id = d.school_id and st.user_id = office_user_id
  where d.school_id = dev_school_id and d.built_in_key = 'office';

  -- A second school, so the map can show what staff of another school see.
  insert into public.schools (id, slug, name)
  values (other_school_id, 'other-school', 'Other School (local only)');
  insert into public.staff (school_id, user_id, role, full_name, email) values
    (other_school_id, other_user_id, 'principal', 'Omar Other Test', other_email);

  -- The Rahat team's member, put on the team the way `npm run team:add` does,
  -- and Dev School's onboarding case file, opened and still empty. Other
  -- School has none, so the team's home shows both.
  perform public.add_rahat_team_member(team_user_id, 'Tara Team Test');
  -- And a password, as `npm run team:password` gives one (the owner, 24
  -- November 2026): stored as Supabase Auth stores one it sets itself, a
  -- bcrypt hash. Nobody else here has a password.
  update auth.users
     set encrypted_password = extensions.crypt('rahat-team-local', extensions.gen_salt('bf', 10))
   where id = team_user_id;
  -- And an authenticator app already set up, the team's second step after the
  -- password (#1003, Harsh, 21 December 2026), with a made-up key that exists
  -- nowhere else (README, "Local sign-in"): any authenticator app given the
  -- key RAHATTEAMLOCALAPPSECRETONLYTEST2 shows the codes, and the user
  -- journeys work them out from it (journeys/kit.ts). Written as Supabase's
  -- sign-in service writes one once its first code is typed.
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
  values (gen_random_uuid(), team_user_id, 'Rahat', 'totp', 'verified', 'RAHATTEAMLOCALAPPSECRETONLYTEST2', now(), now());
  insert into public.onboarding_cases (school_id) values (dev_school_id);

  -- 4. The school's structure (step 3): the session, which the trigger
  --    academic_sessions_first_is_current makes the current one; its two
  --    terms; the usual Classes of lib/school/usual-classes.ts, written the
  --    way the architecture document writes them ("Class VIII" with Sections
  --    labelled "8-A"); one Section each of Class IV and Class VIII; the
  --    subjects; and which are taught to the whole Section in each Class.
  insert into public.academic_sessions (id, school_id, name, starts_on, ends_on)
  values (
    session_id, dev_school_id,
    extract(year from session_start)::int || '-' || lpad(((extract(year from session_start)::int + 1) % 100)::text, 2, '0'),
    session_start, (session_start + interval '1 year' - interval '1 day')::date
  );

  insert into public.session_terms (school_id, session_id, name, starts_on, ends_on) values
    (dev_school_id, session_id, 'Term I',  session_start, (session_start + interval '6 months' - interval '1 day')::date),
    (dev_school_id, session_id, 'Term II', (session_start + interval '6 months')::date, (session_start + interval '1 year' - interval '1 day')::date);

  insert into public.class_levels (school_id, name, short_name, sort_order, standard_level)
  select dev_school_id, c.name, c.short_name, c.sort_order, c.level
  from (values
    ('Nursery',    'Nursery', 1,  -2),
    ('LKG',        'LKG',     2,  -1),
    ('UKG',        'UKG',     3,   0),
    ('Class I',    '1',       4,   1),
    ('Class II',   '2',       5,   2),
    ('Class III',  '3',       6,   3),
    ('Class IV',   '4',       7,   4),
    ('Class V',    '5',       8,   5),
    ('Class VI',   '6',       9,   6),
    ('Class VII',  '7',       10,  7),
    ('Class VIII', '8',       11,  8),
    ('Class IX',   '9',       12,  9),
    ('Class X',    '10',      13, 10),
    ('Class XI',   '11',      14, 11),
    ('Class XII',  '12',      15, 12)
  ) as c(name, short_name, sort_order, level);

  select id into level_4 from public.class_levels where school_id = dev_school_id and name = 'Class IV';
  select id into level_8 from public.class_levels where school_id = dev_school_id and name = 'Class VIII';

  insert into public.sections (id, school_id, session_id, class_level_id, name, capacity) values
    (section_4a, dev_school_id, session_id, level_4, 'A', 40),
    (section_8a, dev_school_id, session_id, level_8, 'A', 40);

  insert into public.subjects (school_id, name, short_name) values
    (dev_school_id, 'English',     null),
    (dev_school_id, 'Hindi',       null),
    (dev_school_id, 'Mathematics', 'Maths'),
    (dev_school_id, 'EVS',         null),
    (dev_school_id, 'Science',     null);

  -- Setting a subject as taught to the whole Section makes its teaching
  -- groups by itself (sync_section_teaching, step 4b): "English for 4-A",
  -- "Mathematics for 4-A", and so on.
  insert into public.class_subjects (school_id, session_id, class_level_id, subject_id, taught_to)
  select dev_school_id, session_id, level_4, sj.id, 'whole_section'
  from public.subjects sj
  where sj.school_id = dev_school_id and sj.name in ('English', 'Hindi', 'Mathematics', 'EVS');

  insert into public.class_subjects (school_id, session_id, class_level_id, subject_id, taught_to)
  select dev_school_id, session_id, level_8, sj.id, 'whole_section'
  from public.subjects sj
  where sj.school_id = dev_school_id and sj.name in ('English', 'Hindi', 'Mathematics', 'Science');

  select g.id into maths_4a_group
  from public.teaching_groups g
  join public.teaching_group_sections gs on gs.teaching_group_id = g.id
  join public.subjects sj on sj.id = g.subject_id
  where gs.section_id = section_4a and sj.name = 'Mathematics' and g.closed_on is null;

  select g.id into science_8a_group
  from public.teaching_groups g
  join public.teaching_group_sections gs on gs.teaching_group_id = g.id
  join public.subjects sj on sj.id = g.subject_id
  where gs.section_id = section_8a and sj.name = 'Science' and g.closed_on is null;

  -- 5. Who teaches what (step 4b): the seeded teacher is Class teacher of 4-A
  --    from the start of the session, and teaches Mathematics for 4-A. The
  --    second teacher is Class teacher of 8-A and teaches Science for 8-A.
  insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from) values
    (dev_school_id, teacher_staff_id,  'class_teacher', section_4a, session_start),
    (dev_school_id, teacher2_staff_id, 'class_teacher', section_8a, session_start);

  insert into public.teaching_assignments (school_id, staff_id, teaching_group_id, valid_from) values
    (dev_school_id, teacher_staff_id,  maths_4a_group,   session_start),
    (dev_school_id, teacher2_staff_id, science_8a_group, session_start);

  -- 5b. The week (docs/timetable.md): six periods with a break after the
  --     third, three rooms, and the same lessons Monday to Saturday. Tarun
  --     teaches 4-A most of the day and 8-A's Mathematics in period 4; Sunita
  --     teaches 8-A and 4-A's Hindi in period 5. So each is free in one period
  --     the other teaches, and the Cover page has a suggestion when either is
  --     away. Nobody is Substitution in Charge, so the principal arranges cover.
  insert into public.timetable_periods (school_id, session_id, name, starts_at, ends_at) values
    (dev_school_id, session_id, 'Period 1', '08:00', '08:40'),
    (dev_school_id, session_id, 'Period 2', '08:40', '09:20'),
    (dev_school_id, session_id, 'Period 3', '09:20', '10:00'),
    (dev_school_id, session_id, 'Period 4', '10:20', '11:00'),
    (dev_school_id, session_id, 'Period 5', '11:00', '11:40'),
    (dev_school_id, session_id, 'Period 6', '11:40', '12:20');

  insert into public.rooms (school_id, name) values
    (dev_school_id, 'Room 4A'),
    (dev_school_id, 'Room 8A'),
    (dev_school_id, 'Science lab');

  insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from)
  select dev_school_id, tp.session_id, tp.id, d.weekday, g.id, w.staff_id, r.id, session_start
  from (values
    ('Period 1', section_4a, 'Mathematics', teacher_staff_id,  'Room 4A'),
    ('Period 2', section_4a, 'English',     teacher_staff_id,  'Room 4A'),
    ('Period 3', section_4a, 'EVS',         teacher_staff_id,  'Room 4A'),
    ('Period 5', section_4a, 'Hindi',       teacher2_staff_id, 'Room 4A'),
    ('Period 6', section_4a, 'Mathematics', teacher_staff_id,  'Room 4A'),
    ('Period 1', section_8a, 'Science',     teacher2_staff_id, 'Science lab'),
    ('Period 2', section_8a, 'Hindi',       teacher2_staff_id, 'Room 8A'),
    ('Period 3', section_8a, 'English',     teacher2_staff_id, 'Room 8A'),
    ('Period 4', section_8a, 'Mathematics', teacher_staff_id,  'Room 8A'),
    ('Period 6', section_8a, 'Science',     teacher2_staff_id, 'Science lab')
  ) as w(period, section_id, subject, staff_id, room)
  cross join generate_series(1, 6) as d(weekday)
  join public.timetable_periods tp on tp.school_id = dev_school_id and tp.name = w.period -- the school's one session
  join public.rooms r on r.school_id = dev_school_id and r.name = w.room
  join public.teaching_group_sections gs on gs.section_id = w.section_id
  join public.teaching_groups g on g.id = gs.teaching_group_id and g.closed_on is null
  join public.subjects sj on sj.id = g.subject_id and sj.name = w.subject;

  -- 6. The children (step 5a). Each is admitted into a Class and placed in a
  --    Section from the session's first day, by the same function the
  --    screens use; placing them fills in their whole-Section subjects
  --    (sync_student_subjects). Ishaan Test is admitted into Class IV and not
  --    placed yet, as a child from an uploaded form waits for the office.
  insert into public.students (id, school_id, full_name, admission_no) values
    (stu_1, dev_school_id, 'Aarav Test',  'DEV-001'),
    (stu_2, dev_school_id, 'Diya Test',   'DEV-002'),
    (stu_3, dev_school_id, 'Kabir Test',  'DEV-003'),
    (stu_4, dev_school_id, 'Meera Test',  'DEV-004'),
    (stu_5, dev_school_id, 'Rohan Test',  'DEV-005'),
    (stu_6, dev_school_id, 'Ishaan Test', 'DEV-006');

  -- Aarav Test is the child the seeded parent opens, so his record is filled in:
  -- a details card reading "Not recorded" three times is not what a parent sees.
  update public.students
     set date_of_birth = date '2017-03-14',
         father_name   = 'Amit Parent Test',
         mother_name   = 'Pooja Parent Test'
   where id = stu_1;

  perform public.admit_student(stu_1, null, session_start, section_4a, '1');
  perform public.admit_student(stu_2, null, session_start, section_4a, '2');
  perform public.admit_student(stu_3, null, session_start, section_4a, '3');
  perform public.admit_student(stu_4, null, session_start, section_8a, '1');
  perform public.admit_student(stu_5, null, session_start, section_8a, '2');
  perform public.admit_student(stu_6, level_4, today, null, null);

  -- 6b. The parent of Aarav Test: a guardian row that signs in as the parent
  --     account above, and a link the parent has ALREADY confirmed, so /parent shows the
  --     child straight away. A school can never create a link already confirmed
  --     (student_guardians_confirmation_gate); a seed can, because this
  --     connection carries no sign-in at all, which is that trigger's one
  --     exemption. confirmed_by must be the guardian's own user_id or the
  --     confirmation does not count.
  insert into public.guardians (id, school_id, full_name, phone, email, user_id)
  values (parent_guardian, dev_school_id, 'Pooja Parent Test', '9800000001', parent_email, parent_user_id);

  insert into public.student_guardians
    (school_id, student_id, guardian_id, relation, is_primary_contact, confirmed_at, confirmed_by)
  values
    (dev_school_id, stu_1, parent_guardian, 'mother', true, now(), parent_user_id);

  -- 7. Tests and marks. 40% of 50 is 20. A test belongs to a teaching group;
  --    a mark needs the child's membership of it, which step 6 made.
  insert into public.assessments (id, school_id, teaching_group_id, name, max_marks, conducted_on) values
    (asm_clear, dev_school_id, maths_4a_group,   'Sample test 1 — nobody below 40%',         50, greatest(today - 14, session_start)),
    (asm_mixed, dev_school_id, maths_4a_group,   'Sample test 2 — below, exactly at, above', 50, greatest(today - 7, session_start)),
    (asm_8a,    dev_school_id, science_8a_group, 'Sample test (secondary)',                  50, greatest(today - 7, session_start));

  insert into public.marks (school_id, assessment_id, student_id, obtained_marks, status) values
    (dev_school_id, asm_clear, stu_1, 35, 'submitted'),
    (dev_school_id, asm_clear, stu_2, 37, 'submitted'),
    (dev_school_id, asm_clear, stu_3, 48, 'submitted'),
    (dev_school_id, asm_mixed, stu_1, 12, 'submitted'), -- below the pass mark
    (dev_school_id, asm_mixed, stu_2, 20, 'submitted'), -- exactly 40%: passed
    (dev_school_id, asm_mixed, stu_3, 45, 'submitted'),
    (dev_school_id, asm_8a,    stu_4, 41, 'submitted'),
    (dev_school_id, asm_8a,    stu_5, 29, 'submitted');

  -- Published once its marks are in (a published test's marks do not change),
  -- by the teacher of its group. Sample test 2 stays unpublished.
  update public.assessments
     set published_at = now(), published_by = teacher_staff_id, shared_with_parents_at = now(), shared_by = teacher_staff_id
   where id = asm_clear;
  update public.assessments set published_at = now(), published_by = teacher2_staff_id where id = asm_8a;

  -- Homework whose day has gone by (docs/homework.md): the last weekday or
  -- Saturday before today, so its teacher can already mark who did not do it.
  -- It is over, so no family has it as a notification.
  insert into public.homework (school_id, teaching_group_id, session_id, body, due_on, set_by, request_key, created_at)
  select dev_school_id, maths_4a_group, g.session_id, 'Do sums 1 to 10 on page 8.',
         greatest(current_date - case when extract(isodow from current_date - 1) = 7 then 2 else 1 end, session_start),
         teacher_staff_id, gen_random_uuid(), now() - interval '4 days'
    from public.teaching_groups g where g.id = maths_4a_group;

  insert into public.student_health (school_id, student_id, blood_group, conditions, allergies, notes)
  values (dev_school_id, stu_1, 'B+', 'Mild asthma', 'Peanuts', 'Inhaler in the school bag.');

  -- 8. Attendance for Section 4-A: up to the last twelve weeks, Monday to
  --    Saturday, so the parent's register has something to draw. Everyone is
  --    in school unless named below. Days are picked by their place in the run
  --    (rn), not by date, so the pattern is the same whenever the seed runs and
  --    never lands on a Sunday. Aarav Test, the seeded parent's child, has three
  --    absences, a medical leave right after one of them, and an approved leave.
  insert into public.attendance (school_id, section_id, student_id, day, status)
  select dev_school_id, section_4a, s.id, d.day,
    case
      when s.id = stu_1 and d.rn in (7, 23, 41) then 'absent'
      when s.id = stu_1 and d.rn = 24 then 'medical_leave'
      when s.id = stu_1 and d.rn = 50 then 'approved_leave'
      when s.id = stu_2 and d.rn in (12, 33) then 'absent'
      when s.id = stu_3 and d.rn = 5 then 'approved_leave'
      else 'present'
    end
  from (
    select g::date as day, row_number() over (order by g) as rn
    from generate_series(window_start, today - 1, interval '1 day') as g
    where extract(isodow from g) < 7
  ) as d
  cross join (values (stu_1), (stu_2), (stu_3)) as s(id);
end
$$;

-- Three applications from the public admission form (docs/admissions.md,
-- steps 3 to 8), made up, so the office's list, an application's page and
-- accepting have something to show locally: one for Class VIII, one on Class
-- IV's waiting list, and one for Class VIII from the mother of Aarav Test,
-- who is already at the school (the same email and phone), so accepting
-- offers to link the child to her instead of recording her twice. Written
-- straight into the tables, as submit_admission_application would; no
-- documents (the seed has no files).
insert into public.admission_applications (
  id, school_id, session_id, class_level_id, reference, kind, status,
  first_name, last_name, date_of_birth, gender, address, locality, pincode,
  first_time_in_school, previous_school, previous_board, previous_class, tc_status, declared, submitted_at
)
select v.id::uuid, 'de000000-0000-4000-8000-0000000000a1', 'de000000-0000-4000-8000-000000000a01', cl.id,
       v.reference, v.kind, v.status, v.first_name, v.last_name, v.dob::date, v.gender,
       v.address, v.locality, v.pincode, false, v.previous_school, 'CBSE', v.previous_class, 'later', true,
       now() - v.ago::interval
from (values
  ('de000000-0000-4000-8000-0000000000e1', 'ADM-5EED-0001', 'application', 'submitted', 'Anaya', 'Kapoor', '2013-04-11', 'girl',
   '14 Sector 9, Rohini', 'Rohini', '110085', 'Bal Bharati Public School', 'VII', 'Class VIII', '2 days'),
  ('de000000-0000-4000-8000-0000000000e2', 'ADM-5EED-0002', 'waiting_list', 'waiting_list', 'Vihaan', 'Mehta', '2017-09-23', 'boy',
   '7 Model Town', 'Model Town', '110009', 'Little Angels School', 'III', 'Class IV', '1 day'),
  ('de000000-0000-4000-8000-0000000000e3', 'ADM-5EED-0003', 'application', 'submitted', 'Anika', 'Test', '2013-06-02', 'girl',
   '12 Pitampura', 'Pitampura', '110034', 'Delhi Public School', 'VII', 'Class VIII', '5 hours')
) as v(id, reference, kind, status, first_name, last_name, dob, gender, address, locality, pincode, previous_school, previous_class, class_name, ago)
join public.class_levels cl on cl.school_id = 'de000000-0000-4000-8000-0000000000a1' and cl.name = v.class_name;

insert into public.admission_application_people (school_id, application_id, relation, full_name, phone, email, is_primary, for_sign_in)
values
  ('de000000-0000-4000-8000-0000000000a1', 'de000000-0000-4000-8000-0000000000e1', 'mother', 'Ritika Kapoor', '9810000001', 'ritika.kapoor@example.test', true, true),
  ('de000000-0000-4000-8000-0000000000a1', 'de000000-0000-4000-8000-0000000000e1', 'father', 'Sameer Kapoor', '9810000002', null, false, false),
  ('de000000-0000-4000-8000-0000000000a1', 'de000000-0000-4000-8000-0000000000e2', 'father', 'Karan Mehta', '9810000003', 'karan.mehta@example.test', true, true),
  ('de000000-0000-4000-8000-0000000000a1', 'de000000-0000-4000-8000-0000000000e3', 'mother', 'Pooja Parent Test', '9800000001', 'parent@dev-school.test', true, true),
  ('de000000-0000-4000-8000-0000000000a1', 'de000000-0000-4000-8000-0000000000e3', 'father', 'Vikram Test', '9800000002', null, false, false);

-- 9. The Rahat bar's skills, and a month of Rahat (the Rahat bar plan, step
--    22: the demo month; docs/rahat-bar.md, section 7). Fake, like everything here.
--    - Tarun Teacher Test keeps "Friday absences", written a month ago and
--      changed two weeks ago, and used it on the Fridays since, so Your
--      skills shows it at version 2 with an older version, and the race's
--      skill-5 to skill-7 (lib/agent/task-bank.ts) have a skill to change,
--      go back on and stop.
--    - Priya Principal Test proposed "PTM slips" for all staff two days ago;
--      it waits for the admin's answer (skill-8, and the admin's Waiting for
--      you).
--    - Tarun also has a scheduled task, "Monday absences", for the race's
--      scheduled-3 to stop.
--    - Sunita Teacher Test, 8-A's Class teacher, opens Rahat every school day
--      of the twelve weeks before today (as much of them as the session
--      holds) and marks 8-A's register with it on most of them, naming both
--      children; on every sixth day she marks it on the register's page.
--      Habits' nightly summary then runs over those weeks, as the clock
--      would, so the job is found and four weeks steady and Rahat offers to
--      keep it as a skill the next time she does it (migration
--      20261105120000_skills_from_habits.sql). In a session's first eight
--      weeks the offer is not steady yet, as at a real school. Nobody in the
--      race's task bank is her, so the offer changes no task the race asks.
do $$
declare
  -- India's today: the database's own date is on yesterday until 5:30 AM India time (#1737).
  today          constant date := (now() at time zone 'Asia/Kolkata')::date;
  dev_school_id  constant uuid := 'de000000-0000-4000-8000-0000000000a1';
  principal_user constant uuid := 'de000000-0000-4000-8000-000000000001';
  teacher_user   constant uuid := 'de000000-0000-4000-8000-000000000002';
  teacher2_user  constant uuid := 'de000000-0000-4000-8000-000000000005';
  section_8a     constant uuid := 'de000000-0000-4000-8000-000000000a81';
  meera          constant uuid := 'de000000-0000-4000-8000-0000000000d4';
  rohan          constant uuid := 'de000000-0000-4000-8000-0000000000d5';
  -- The register's marks in its own order (lib/attendance/register.ts).
  marks_order    constant text[] := array['present', 'absent', 'approved_leave', 'medical_leave'];
  session_start  constant date := make_date(
    extract(year from today)::int - case when extract(month from today) < 4 then 1 else 0 end, 4, 1);
  window_start   constant date := greatest(today - 84, session_start);
  skill uuid;
  first_version uuid;
  second_version uuid;
  d record;
  asked_at timestamptz;
  meera_mark text;
  rohan_mark text;
  marked text;
  chat uuid;
  run uuid;
begin
  -- "Friday absences", the teacher's own, at version 2.
  insert into public.rahat_skills (school_id, scope, owner_user_id, side, proposed_by, name, origin, status, current_version, created_at)
  values (dev_school_id, 'personal', teacher_user, 'staff', teacher_user, 'Friday absences', 'asked', 'active', 2, now() - interval '30 days')
  returning id into skill;
  insert into public.rahat_skill_versions (school_id, skill_id, n, steps, written_by, written_at)
  values (dev_school_id, skill, 1,
          E'List who in 4-A was absent twice or more this week.\nDraft a note to each of their families.',
          teacher_user, now() - interval '30 days')
  returning id into first_version;
  insert into public.rahat_skill_versions (school_id, skill_id, n, steps, written_by, written_at)
  values (dev_school_id, skill, 2,
          E'List who in 4-A was absent twice or more this week, with the days they missed.\nDraft a note to each of their families that names those days.',
          teacher_user, now() - interval '14 days')
  returning id into second_version;
  -- Said by name on each Friday since, at the version in use that day, and
  -- each time doing its job (followed_skill, the uses Your skills counts).
  insert into public.rahat_runs (school_id, user_id, side, skill_version_id, followed_skill, started_by, routed_by, kind, request_key, outcome, started_at, ended_at)
  select dev_school_id, teacher_user, 'staff',
         case when f.started < now() - interval '14 days' then first_version else second_version end, true,
         'asked', 'fixed', 'job', gen_random_uuid(), 'done', f.started, f.started + interval '1 minute'
  from (
    select (g::date + time '15:00') at time zone 'Asia/Kolkata' as started
    from generate_series(today - 28, today - 1, interval '1 day') as g
    where extract(isodow from g) = 5
  ) as f
  where f.started > now() - interval '30 days';

  -- "PTM slips", proposed for all staff and waiting for the admin.
  insert into public.rahat_skills (school_id, scope, owner_user_id, side, proposed_by, name, origin, status, current_version, created_at)
  values (dev_school_id, 'school', null, 'staff', principal_user, 'PTM slips', 'asked', 'waiting', 1, now() - interval '2 days')
  returning id into skill;
  insert into public.rahat_skill_versions (school_id, skill_id, n, steps, written_by, written_at)
  values (dev_school_id, skill, 1,
          E'List each child of your Section.\nDraft a slip for each family with the meeting''s day and time.',
          principal_user, now() - interval '2 days');

  -- "Monday absences", the teacher's scheduled task, set up two days ago
  -- and due next Monday at 7:30 am, so the race's scheduled-3 has a task to
  -- stop (on 7 November 2026 every contestant missed it, as the seed held
  -- none). The local clock posts nowhere, since Vault holds no address.
  insert into public.rahat_scheduled_tasks (school_id, user_id, side, title, words, weekdays, at_time, next_run_at, created_at)
  values (dev_school_id, teacher_user, 'staff', 'Monday absences', 'Tell me who in 4-A was absent last week.',
          '{1}', time '07:30',
          ((today + (7 - (extract(isodow from today)::int - 1) % 7)) + time '07:30') at time zone 'Asia/Kolkata',
          now() - interval '2 days');

  -- Sunita Teacher Test's weeks, Monday to Saturday as 4-A's register above.
  -- Days are picked by their place in the run (rn), so the pattern is the
  -- same whenever the seed runs.
  for d in
    select g::date as day, row_number() over (order by g) as rn
    from generate_series(window_start, today - 1, interval '1 day') as g
    where extract(isodow from g) < 7
  loop
    -- Rahat's home page each morning: a day with a visit, so the day is in
    -- her habits' window.
    insert into public.habit_visits (school_id, user_id, screen, visited_at)
    values (dev_school_id, teacher2_user, '/', (d.day + time '08:05') at time zone 'Asia/Kolkata');

    -- 8-A's register: both children in school, but for Rohan's two absences
    -- and Meera's medical leave.
    meera_mark := case when d.rn = 17 then 'medical_leave' else 'present' end;
    rohan_mark := case when d.rn in (9, 38) then 'absent' else 'present' end;
    insert into public.attendance (school_id, section_id, student_id, day, status) values
      (dev_school_id, section_8a, meera, d.day, meera_mark),
      (dev_school_id, section_8a, rohan, d.day, rohan_mark);
    continue when d.rn % 6 = 0;

    -- With Rahat: one chat, one question; Rahat reads the register, puts the
    -- marks on a card, and she approves it. The step's line is the one
    -- "What Rahat did for you" keeps (registerSummary, lib/agent/changes/register.ts).
    asked_at := (d.day + time '08:10') at time zone 'Asia/Kolkata';
    marked := case
      when meera_mark = rohan_mark then 'Meera Test and Rohan Test ' || replace(meera_mark, '_', ' ')
      when array_position(marks_order, meera_mark) < array_position(marks_order, rohan_mark)
        then 'Meera Test ' || replace(meera_mark, '_', ' ') || '; Rohan Test ' || replace(rohan_mark, '_', ' ')
      else 'Rohan Test ' || replace(rohan_mark, '_', ' ') || '; Meera Test ' || replace(meera_mark, '_', ' ')
    end;
    insert into public.rahat_chats (school_id, user_id, side, title, started_place, started_at, last_message_at)
    values (dev_school_id, teacher2_user, 'staff', 'Mark 8-A''s register', '/', asked_at, asked_at + interval '1 minute')
    returning id into chat;
    insert into public.rahat_runs (school_id, user_id, side, chat_id, started_by, routed_by, kind, request_key, step_count, outcome, started_at, ended_at)
    values (dev_school_id, teacher2_user, 'staff', chat, 'asked', 'fixed', 'job', gen_random_uuid(), 2, 'done', asked_at, asked_at + interval '1 minute')
    returning id into run;
    insert into public.rahat_messages (school_id, chat_id, n, author, body, run_id, sent_at) values
      (dev_school_id, chat, 1, 'person',
       'Mark 8-A''s register: Meera ' || replace(replace(meera_mark, 'medical_leave', 'on medical leave'), '_', ' ')
         || ', Rohan ' || rohan_mark, run, asked_at),
      (dev_school_id, chat, 2, 'rahat', 'I have put 8-A''s register for today on a card for you to approve.', run, asked_at + interval '20 seconds');
    insert into public.rahat_steps (school_id, run_id, n, tool, does, input, result, summary, done_at) values
      (dev_school_id, run, 1, 'section_attendance', 'read',
       jsonb_build_object('section', '8-A', 'from', d.day, 'to', d.day, 'child', null),
       'Not marked yet: Meera Test, Rohan Test', null, asked_at + interval '5 seconds'),
      (dev_school_id, run, 2, 'mark_register', 'draft',
       jsonb_build_object('section', '8-A', 'day', d.day, 'marks', jsonb_build_array(
         jsonb_build_object('child', 'Meera', 'status', meera_mark),
         jsonb_build_object('child', 'Rohan', 'status', rohan_mark))),
       'Card waiting: Mark 8-A''s register', null, asked_at + interval '15 seconds'),
      (dev_school_id, run, 26, 'mark_register', 'change', '{}'::jsonb, 'Done',
       'Marked 8-A''s register for ' || to_char(d.day, 'FMDay, FMDD FMMonth YYYY') || ': ' || marked,
       asked_at + interval '1 minute');
  end loop;

  -- Habits' nightly summary over those weeks, as the clock runs it each
  -- night (migration 20261101120000_habits_nightly.sql): it finds her
  -- register job and, once it is four weeks steady, writes Rahat's offer.
  perform public.habits_nightly();
end
$$;

-- 10. Salaries (docs/pay.md; migration 20261115220000): the three months
--     before this one, each as Arun Accounts Test uploaded it, paid on the
--     1st of the next month, except last month's for Sunita Teacher Test and
--     Omkar Office Test, not paid yet. Omkar's last month does not add up
--     (the sheet's net is 500 short of its lines), so Salaries has one such
--     row to show. Every amount is made up.
do $$
declare
  s uuid;
  arun uuid;
  this_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
  m date;
  k int;
  batch uuid;
  p record;
  pf int;
  net int;
begin
  select id into strict s from public.schools where slug = 'dev-school';
  select id into strict arun from public.staff where school_id = s and email = 'accounts@dev-school.test';
  for k in reverse 3..1 loop
    m := (this_month - make_interval(months => k))::date;
    insert into public.pay_batches
      (school_id, month, source, file_name, file_sha256, layout, recorded_by, recorded_at, saved, unchanged)
    values (s, m, 'sheet', to_char(m, 'FMMonth YYYY') || ' salary register.xlsx',
            encode(sha256(convert_to('dev-school salaries ' || m::text, 'UTF8')), 'hex'),
            jsonb_build_object('sheet', 'Salary register', 'header_row', 1),
            arun, m + interval '1 month' - interval '3 days', 7, 0)
    returning id into batch;
    for p in
      select st.id, st.full_name, v.code, v.basic, v.hra, v.tds
      from (values
        ('principal@dev-school.test', 'E-001', 60000, 24000, 4500),
        ('teacher@dev-school.test', 'E-014', 30000, 12000, 400),
        ('teacher2@dev-school.test', 'E-021', 28000, 11200, 0),
        ('admin@dev-school.test', 'E-030', 32000, 12800, 600),
        ('office@dev-school.test', 'E-041', 20000, 8000, 0),
        ('counsellor@dev-school.test', 'E-052', 26000, 10400, 0),
        ('accounts@dev-school.test', 'E-060', 22000, 8800, 0)
      ) as v(email, code, basic, hra, tds)
      join public.staff st on st.school_id = s and st.email = v.email
    loop
      pf := least(1800, p.basic * 12 / 100);
      net := p.basic + p.hra + 1600 - pf - 200 - p.tds;
      insert into public.payslips
        (school_id, batch_id, staff_id, month, version, paid_on, net, gross, deductions, lines, sheet_name, sheet_code)
      values (
        s, batch, p.id, m, 1,
        case when k = 1 and p.code in ('E-021', 'E-041') then null else (m + interval '1 month')::date end,
        case when k = 1 and p.code = 'E-041' then net - 500 else net end,
        p.basic + p.hra + 1600,
        pf + 200 + p.tds,
        jsonb_build_array(
          jsonb_build_object('label', 'Basic pay', 'amount', p.basic, 'side', 'earning'),
          jsonb_build_object('label', 'House rent allowance', 'amount', p.hra, 'side', 'earning'),
          jsonb_build_object('label', 'Conveyance', 'amount', 1600, 'side', 'earning'),
          jsonb_build_object('label', 'Provident fund', 'amount', pf, 'side', 'deduction'),
          jsonb_build_object('label', 'Professional tax', 'amount', 200, 'side', 'deduction'),
          jsonb_build_object('label', 'Income tax (TDS)', 'amount', p.tds, 'side', 'deduction')
        ),
        p.full_name, p.code
      );
    end loop;
  end loop;
end
$$;

-- 11. Fees (docs/fees.md; the fees plan, 21 December 2026): Dev School keeps
--     fees in Rahat, so Accounts, the admin, the principal and Pooja Parent
--     Test have something to work with (journey 18). Tuition every month of
--     the session, due on the 1st: ₹4,000 a month for Class IV and ₹5,000
--     for Class VIII. Families may pay by UPI to devschool@okaxis, a made-up
--     UPI ID no bank holds. No payment is recorded, so every child owes from
--     April, and "Fees not paid" lists them (each child is a family of their
--     own: only Aarav Test has a parent on record). Every amount is made up.
do $$
declare
  s uuid;
  session uuid;
  plan uuid;
  tuition uuid;
begin
  select id, current_session_id into strict s, session from public.schools where slug = 'dev-school';
  insert into public.school_modules (school_id, module_key) values (s, 'fees');
  insert into public.fee_plans (school_id, session_id, concessions_combine) values (s, session, 'larger') returning id into plan;
  insert into public.fee_heads (school_id, plan_id, name, charged_by, months, due_day, sort_order)
  values (s, plan, 'Tuition', 'class', '{1,2,3,4,5,6,7,8,9,10,11,12}', 1, 1)
  returning id into tuition;
  insert into public.fee_rates (school_id, head_id, class_level_id, amount)
  select s, tuition, cl.id, v.amount
    from (values ('Class IV', 4000), ('Class VIII', 5000)) as v(class_name, amount)
    join public.class_levels cl on cl.school_id = s and cl.name = v.class_name;
  insert into public.fee_pay_settings (school_id, upi_on, upi_id, upi_name)
  values (s, true, 'devschool@okaxis', 'Dev School');
end
$$;

-- 12. The Library (docs/library.md; the owner, 22 December 2026): Dev School
--     keeps its library in Rahat, so whoever keeps it, and the admin, have
--     books to give and take back. A child may have 2 books for 14 days and
--     renew once, a member of staff 5 books for 30 days. Five copies of three
--     books, none given out; the encyclopedia is for reference. All made up.
do $$
declare
  s uuid;
begin
  select id into strict s from public.schools where slug = 'dev-school';
  insert into public.school_modules (school_id, module_key) values (s, 'library');
  insert into public.library_rules (school_id, borrower, loan_days, books_at_once, renewals)
  values (s, 'child', 14, 2, 1), (s, 'staff', 30, 5, 2);
  with books as (
    insert into public.library_books (school_id, title, author, publisher, subject, shelf)
    values (s, 'The Blue Umbrella', 'Ruskin Bond', 'Rupa', 'Fiction', 'B-4'),
           (s, 'Malgudi Days', 'R. K. Narayan', 'Indian Thought', 'Fiction', 'N-1'),
           (s, 'Children''s Encyclopedia', 'Various', 'Dev Press', 'Reference', 'R-1')
    returning id, title
  )
  insert into public.library_copies (school_id, book_id, accession_no, reference_only)
  select s, b.id, v.number, v.reference
    from (values ('1041', 'The Blue Umbrella', false), ('1042', 'The Blue Umbrella', false), ('1043', 'The Blue Umbrella', false),
                 ('1050', 'Malgudi Days', false), ('R-7', 'Children''s Encyclopedia', true)) as v(number, title, reference)
    join books b on b.title = v.title;
end
$$;

-- 13. Feedback the Rahat team chose to build (docs/adapting-plan.md, section
--     5.8, F2 and F3): a month ago Tarun Teacher Test sent an idea, the
--     fortnightly review put it in a group, and the team answered "build it
--     for this school". So when Tara releases an update in journey 13, there
--     is feedback for her to link to it, and Tarun reads the thank-you on it
--     (later lane L-D, b68). The review is marked saved; nothing it read is
--     real, and no model was asked.
do $$
declare
  s uuid;
  tarun uuid;
  tarun_staff uuid;
  piece uuid;
  review uuid;
  grp uuid;
begin
  select id into strict s from public.schools where slug = 'dev-school';
  select st.id, st.user_id into strict tarun_staff, tarun
    from public.staff st
   where st.school_id = s and st.full_name = 'Tarun Teacher Test';
  insert into public.feedback_to_rahat (school_id, side, written_by, staff_id, words, sent_key, sent_at)
  values (s, 'staff', tarun, tarun_staff, 'Please ask me before anything is deleted. I pressed Delete by mistake and could not get it back.', gen_random_uuid(), now() - interval '30 days')
  returning id into piece;
  insert into public.feedback_reviews (review_on, review, state, ended_at, brief, dropped, model)
  values (
    ((now() - interval '16 days') at time zone 'Asia/Kolkata')::date,
    jsonb_build_object('pieces', jsonb_build_array(jsonb_build_object('id', piece))),
    'saved', now() - interval '16 days',
    '{"patterns": [], "urgent": []}', '{"joined": 0, "groups": 0, "pieces": 0}', 'seed'
  )
  returning id into review;
  insert into public.feedback_groups (review_id, title, ask, look, answer, answer_school_id, answered_at, made_at)
  values (
    review, 'Ask before anything is deleted',
    'A teacher wants Rahat to say what will go and ask before it deletes anything.',
    'new', 'build_for_this_school', s, now() - interval '15 days', now() - interval '16 days'
  )
  returning id into grp;
  insert into public.feedback_group_pieces (piece_id, group_id, review_id) values (piece, grp, review);
end
$$;
