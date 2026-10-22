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
--                                          can hand a day of 4-A to this teacher)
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
-- Every person's name ends in "Test". None of it describes a real person or school.
--
-- What never belongs in this file: schema (that is a migration) or real data
-- about a real school, teacher, parent or child.

-- One DO block, so the tripwire and the inserts succeed or fail as a unit.
do $$
declare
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
    extract(year from current_date)::int - case when extract(month from current_date) < 4 then 1 else 0 end, 4, 1);
  -- The twelve weeks before today, or as much of them as the session holds.
  window_start constant date := greatest(current_date - 84, session_start);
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
      (other_user_id,      other_email)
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

  -- A second school, so the map can show what staff of another school see.
  insert into public.schools (id, slug, name)
  values (other_school_id, 'other-school', 'Other School (local only)');
  insert into public.staff (school_id, user_id, role, full_name, email) values
    (other_school_id, other_user_id, 'principal', 'Omar Other Test', other_email);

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
  perform public.admit_student(stu_6, level_4, current_date, null, null);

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
    (asm_clear, dev_school_id, maths_4a_group,   'Sample test 1 — nobody below 40%',         50, greatest(current_date - 14, session_start)),
    (asm_mixed, dev_school_id, maths_4a_group,   'Sample test 2 — below, exactly at, above', 50, greatest(current_date - 7, session_start)),
    (asm_8a,    dev_school_id, science_8a_group, 'Sample test (secondary)',                  50, greatest(current_date - 7, session_start));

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
    from generate_series(window_start, current_date - 1, interval '1 day') as g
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
