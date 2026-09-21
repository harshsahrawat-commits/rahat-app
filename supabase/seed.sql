-- Local development seed — enough to sign in, reach the staff app, and see
-- division scoping and the analysis page working.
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
--        or   teacher@dev-school.test     (assigned to Class 4-A only)
--   3. open Mailpit at http://127.0.0.1:54324, read the six-digit code, type it in
--   4. you land on http://localhost:3000/dev-school
--
-- A PARENT signs in with a phone number instead (only when PHONE_SIGN_IN=on in
-- .env.local): choose "Parent", enter 98000 00001, then the code 123456. Nothing
-- is sent; the number and its code are fixed in supabase/config.toml. You land on
-- /parent, which shows Aarav Test.
--
-- The users have NO password on purpose: the app signs in by emailed code only.
-- And `.test` is a reserved TLD that can never receive mail, so outside this
-- stack (where Mailpit catches everything) nobody could sign in as them.
--
-- WHAT THE DATA IS FOR. Division scoping needs a contrast to be visible, so there
-- is one PRIMARY class (4-A, three students) and one SECONDARY class (8-A, two
-- students). The teacher is assigned to 4-A only, which places them in the
-- primary division. Classes and students are readable school-wide by design, so
-- the teacher sees both classes and all five students — but marks are
-- division-scoped: the teacher reads 6 of the 8 marks rows (8-A's two are
-- hidden) while the principal reads all 8. Class 4-A has two
-- assessments chosen for the analysis page — one where nobody is below the 40%
-- pass mark (35, 37, 48 of 50) and one with a student below it, one exactly on
-- it and one above (12, 20, 45 of 50).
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

  -- The parent signs in with a PHONE number, not an email. Auth stores a number
  -- without its "+": this is +91 98000 00001, and supabase/config.toml lists it
  -- under [auth.sms.test_otp] with the code 123456, so nothing is ever sent.
  parent_user_id  constant uuid := 'de000000-0000-4000-8000-000000000003';
  parent_phone    constant text := '919800000001';
  parent_guardian constant uuid := 'de000000-0000-4000-8000-0000000000f1';

  class_4a constant uuid := 'de000000-0000-4000-8000-0000000000c1'; -- primary
  class_8a constant uuid := 'de000000-0000-4000-8000-0000000000c2'; -- secondary

  stu_1 constant uuid := 'de000000-0000-4000-8000-0000000000d1'; -- 4-A
  stu_2 constant uuid := 'de000000-0000-4000-8000-0000000000d2'; -- 4-A
  stu_3 constant uuid := 'de000000-0000-4000-8000-0000000000d3'; -- 4-A
  stu_4 constant uuid := 'de000000-0000-4000-8000-0000000000d4'; -- 8-A
  stu_5 constant uuid := 'de000000-0000-4000-8000-0000000000d5'; -- 8-A

  asm_clear constant uuid := 'de000000-0000-4000-8000-0000000000e1'; -- 4-A, nobody below 40%
  asm_mixed constant uuid := 'de000000-0000-4000-8000-0000000000e2'; -- 4-A, below / exactly at / above
  asm_8a    constant uuid := 'de000000-0000-4000-8000-0000000000e3'; -- 8-A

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
      (teacher_user_id,   teacher_email)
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

  -- 1b. The parent's auth user: a phone, no email. Same rule for the token
  --     columns as above.
  insert into auth.users (
    instance_id, id, aud, role, phone, phone_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', parent_user_id,
    'authenticated', 'authenticated', parent_phone, now(),
    '{"provider":"phone","providers":["phone"]}', '{}', now(), now(),
    '', '', '', ''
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
  insert into public.staff (id, school_id, user_id, role, full_name, email) values
    (gen_random_uuid(), dev_school_id, principal_user_id, 'principal', 'Priya Principal Test', principal_email),
    (teacher_staff_id,  dev_school_id, teacher_user_id,   'teacher',   'Tarun Teacher Test',   teacher_email);

  -- 4. Two classes in different divisions. derive_division(): grades 6-12 are
  --    secondary, everything else primary.
  insert into public.classes (id, school_id, name, section, grade, division, subject, academic_year) values
    (class_4a, dev_school_id, 'Class 4', 'A', 4, 'primary',   'Mathematics', '2026-27'),
    (class_8a, dev_school_id, 'Class 8', 'A', 8, 'secondary', 'Science',     '2026-27');

  -- 5. The teacher is assigned to the PRIMARY class only. That assignment is
  --    what places them in the primary division (public.in_division).
  insert into public.class_assignments (school_id, staff_id, class_id)
  values (dev_school_id, teacher_staff_id, class_4a);

  -- 6. Students, and their enrollments (position is the roster order).
  insert into public.students (id, school_id, division, full_name, admission_no) values
    (stu_1, dev_school_id, 'primary',   'Aarav Test', 'DEV-001'),
    (stu_2, dev_school_id, 'primary',   'Diya Test',  'DEV-002'),
    (stu_3, dev_school_id, 'primary',   'Kabir Test', 'DEV-003'),
    (stu_4, dev_school_id, 'secondary', 'Meera Test', 'DEV-004'),
    (stu_5, dev_school_id, 'secondary', 'Rohan Test', 'DEV-005');

  insert into public.enrollments (school_id, student_id, class_id, division, roll_no, position) values
    (dev_school_id, stu_1, class_4a, 'primary',   '1', 1),
    (dev_school_id, stu_2, class_4a, 'primary',   '2', 2),
    (dev_school_id, stu_3, class_4a, 'primary',   '3', 3),
    (dev_school_id, stu_4, class_8a, 'secondary', '1', 1),
    (dev_school_id, stu_5, class_8a, 'secondary', '2', 2);

  -- 6b. The parent of Aarav Test: a guardian row that signs in as the phone user
  --     above, and a link the parent has ALREADY confirmed, so /parent shows the
  --     child straight away. A school can never create a link already confirmed
  --     (student_guardians_confirmation_gate); a seed can, because this
  --     connection carries no sign-in at all, which is that trigger's one
  --     exemption. confirmed_by must be the guardian's own user_id or the
  --     confirmation does not count.
  insert into public.guardians (id, school_id, full_name, phone, user_id)
  values (parent_guardian, dev_school_id, 'Pooja Parent Test', '9800000001', parent_user_id);

  insert into public.student_guardians
    (school_id, student_id, guardian_id, division, relation, is_primary_contact, confirmed_at, confirmed_by)
  values
    (dev_school_id, stu_1, parent_guardian, 'primary', 'mother', true, now(), parent_user_id);

  -- 7. Assessments and marks. 40% of 50 is 20.
  insert into public.assessments (id, school_id, class_id, name, max_marks, conducted_on) values
    (asm_clear, dev_school_id, class_4a, 'Sample test 1 — nobody below 40%',      50, current_date - 14),
    (asm_mixed, dev_school_id, class_4a, 'Sample test 2 — below, exactly at, above', 50, current_date - 7),
    (asm_8a,    dev_school_id, class_8a, 'Sample test (secondary)',               50, current_date - 7);

  insert into public.marks (school_id, assessment_id, student_id, division, obtained_marks, status) values
    (dev_school_id, asm_clear, stu_1, 'primary',   35, 'submitted'),
    (dev_school_id, asm_clear, stu_2, 'primary',   37, 'submitted'),
    (dev_school_id, asm_clear, stu_3, 'primary',   48, 'submitted'),
    (dev_school_id, asm_mixed, stu_1, 'primary',   12, 'submitted'), -- below the pass mark
    (dev_school_id, asm_mixed, stu_2, 'primary',   20, 'submitted'), -- exactly 40%: passed
    (dev_school_id, asm_mixed, stu_3, 'primary',   45, 'submitted'),
    (dev_school_id, asm_8a,    stu_4, 'secondary', 41, 'submitted'),
    (dev_school_id, asm_8a,    stu_5, 'secondary', 29, 'submitted');
end
$$;
