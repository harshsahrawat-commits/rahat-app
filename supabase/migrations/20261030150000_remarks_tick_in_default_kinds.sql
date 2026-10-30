-- Remarks, second step: the tick "Write remarks about children" goes into
-- Rahat's default Principal, Teacher and Counsellor kinds, and into every
-- school's copy of those three kinds.
--
-- WHY THIS EXISTS. Migration 20261030130000 taught the database the tick and
-- built the remarks table, but gave the tick to no kind: the app deployed
-- before it did not know the tick, and would have refused to save a kind
-- holding it (Codex's review of PR #424). That app is gone; the deployed app
-- knows the tick (#424). The owner's answer of 30 October 2026, "every
-- teacher writes remarks about every child they teach", needs the Teacher
-- kind to hold it; the Principal and Counsellor kinds hold it as the remarks
-- plan recommended and the owner did not object. The admin can take it off a
-- kind on the Kinds screen.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. That app's catalogue knows the tick, so
-- it reads and saves every kind as before. Until the app of this pull request
-- is deployed, minutes later, its Kinds screen shows the three kinds as
-- changed from Rahat's default, because its own defaults lack the tick, and
-- its "Back to Rahat's default" would write them back without it.

set lock_timeout = '10s';

-- Rahat's ten defaults, the same as DEFAULT_KINDS (a test keeps the two
-- equal). Only the Principal, Teacher and Counsellor kinds change: each gains
-- remarks.write. Callable by no one: it runs from the schools trigger.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up and manages staff. Sees every record, and changes no child''s.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue'],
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
     'Accountant and fee clerk: finds any child and, when fees are built, keeps the fee ledger.',
     array['fees.manage'],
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

-- Every school's copy of the three kinds gains the tick, whatever else its
-- admin changed: a new ability goes where Rahat's defaults put it, and the
-- admin can take it off on the Kinds screen.
update public.staff_kinds k
   set codes = k.codes || array['remarks.write']
 where k.built_in_key in ('principal', 'teacher', 'counselor')
   and not ('remarks.write' = any(k.codes));
