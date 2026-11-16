-- Reverse of migration 20261115220000_salaries.sql: drops the payslips, the
-- month's saves and their functions; takes "Look after salaries" off every
-- kind and every person who was given it, with its whole-school rule, and
-- the Accounts kind's description back to its old words; and puts back
-- permission_code_is_known() and my_codes() as 20261030130000 made them and
-- seed_default_staff_kinds() as 20261030150000 made it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every payslip and every save recorded since, and every
-- "Look after salaries" the admin gave or took away. Only the daily backup
-- brings rows back.

set lock_timeout = '10s';

-- The functions first, then the tables they read, then the helpers the
-- tables' check and stored column use.
drop function public.pay_contact(uuid, date);
drop function public.pay_month_counts(uuid, date);
drop function public.mark_pay(uuid, date, uuid, jsonb);
drop function public.record_pay_sheet(uuid, date, uuid, text, text, jsonb, jsonb);
drop function public.pay_recorder(uuid, date, uuid);
drop function public.pay_on_staff(uuid, uuid, date);
drop table public.payslips;
drop table public.pay_batches;
drop function public.pay_adds_up(jsonb, numeric, numeric, numeric);
drop function public.pay_lines_are_valid(jsonb);
drop function public.pay_office_today(uuid);
drop function public.my_staff_ids();
drop function public.schools_i_pay();

-- Nobody holds the tick any more: not a kind, not a person. The rule that
-- kept it to the whole school goes with it.
alter table public.staff_abilities drop constraint staff_abilities_pay_whole_school;
delete from public.staff_abilities where code = 'pay.manage';
update public.staff_kinds k
   set codes = array_remove(k.codes, 'pay.manage')
 where 'pay.manage' = any(k.codes);
-- And the Accounts kind's words go back, where the school kept the new ones.
update public.staff_kinds k
   set description = 'Accountant and fee clerk: finds any child and, when fees are built, keeps the fee ledger.'
 where k.built_in_key = 'accounts'
   and k.description = 'Accountant and fee clerk: looks after salaries, finds any child and, when fees are built, keeps the fee ledger.';

-- As 20261030150000 made it.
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

-- As 20261030130000 made them.
create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  );
$$;

create or replace function public.my_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;
