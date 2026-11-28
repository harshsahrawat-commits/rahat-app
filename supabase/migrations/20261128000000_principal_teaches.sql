-- The principal can teach: Rahat's default Principal kind, and every school's
-- copy of it, gains "Take attendance" (attendance.mark) and "Enter and
-- publish marks" (marks.enter).
--
-- WHY THIS EXISTS. The owner, 27 November 2026: "I don't want to treat
-- principal like a completely different user of Rahat. They are just a
-- teacher with a bunch of other responsibilities added on top (in some
-- schools, principals also teach some classes. In some schools, they
-- don't)", and his yes to "a principal who teaches gets exactly what any
-- subject teacher gets for the groups she teaches". CBSE's Affiliation
-- Bye-Laws 2018, 9.2.25, ask the principal to "devote at least one period
-- per day to teaching of the pupils". Until now the Principal kind held
-- neither tick, so Mrs Kapoor could not keep the marks of the 10-A English
-- group she teaches, nor take a register. This replaces the owner's rule of
-- 1 October 2026 that the principal does not take attendance.
--
-- WHAT THE TWO TICKS REACH. marks.enter reaches only the groups the person
-- teaches (groups_i_mark(): groups_i_teach() within sections_in_scope()), so
-- a principal who teaches nothing keeps no marks, and still reads only
-- published marks of everyone else's groups: the owner's rule of 3 November
-- 2026 that the principal doesn't watch a teacher's work in progress is kept.
-- attendance.mark by the kind's school reach takes any Section's register,
-- as any teacher may (the Teacher kind's own reach gives every Section), and
-- an in-charge only her own Classes'.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. That app's catalogue knows both
-- ticks, so it reads and saves every kind as before. Until the app of this
-- pull request is deployed, its Kinds screen shows the Principal kind as
-- changed from Rahat's default, because its own defaults lack the two ticks.
--
-- Reverse: supabase/reverse/20261128000000_principal_teaches.sql.

set lock_timeout = '10s';

-- Rahat's ten defaults, the same as DEFAULT_KINDS (a test keeps the two
-- equal). Only the Principal kind changes: its two ticks and its words.
-- Callable by no one: it runs from the schools trigger.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up, manages staff and can do any of the school''s work. Sees every record.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; takes a Section''s attendance and enters and publishes the marks of the groups they teach; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published',
           'health.manage', 'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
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

-- Every school's Principal kind gains the two ticks, whatever else its admin
-- changed, as remarks.write did in 20261030150000: a new ability goes where
-- Rahat's defaults put it, and the admin can take it off on the Kinds screen.
update public.staff_kinds k
   set codes = k.codes || array['attendance.mark']
 where k.built_in_key = 'principal'
   and not ('attendance.mark' = any(k.codes));
update public.staff_kinds k
   set codes = k.codes || array['marks.enter']
 where k.built_in_key = 'principal'
   and not ('marks.enter' = any(k.codes));

-- Its words, only where they are still Rahat's own.
update public.staff_kinds k
   set description = 'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; takes a Section''s attendance and enters and publishes the marks of the groups they teach; an in-charge for their Classes only.'
 where k.built_in_key = 'principal'
   and k.description = 'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; an in-charge for their Classes only.';

reset lock_timeout;
