-- Reverse of migration 20261030130000_remarks.sql: takes the remarks
-- database out again and leaves the schema as the migrations before it left
-- it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations, so going back from a
-- change is a change someone writes. While Rahat holds no real school's data
-- the owner lets the agents write to the hosted database themselves (29
-- October 2026), and each migration comes with a tested way back. This is
-- that way back for the remarks database. It is not a migration: it lives
-- outside supabase/migrations, so neither db reset nor db push runs it, and
-- it has no checksum entry.
--
-- WHAT IT LOSES. Every remark, open and shared. The tick "Write remarks
-- about children" leaves every staff kind and every person's own ticks. The
-- ledger's remarks.shared lines stay: the ledger is append-only by design.
--
-- HOW TO USE IT, only if the remarks change has to come out: deploy
-- application code that no longer uses remarks first, since the remarks
-- screens need these tables; then copy this file to a new timestamped
-- migration and promote it like any other (docs/operations.md, "The reverse
-- of a migration").

set lock_timeout = '10s';

-- §5 and §4: the functions the migration added, readers first.
drop function public.remark_child_siblings(uuid);
drop function public.remark_child_results(uuid);
drop function public.parent_child_remarks(uuid);
drop function public.share_section_remarks(uuid);
drop function public.delete_remark(uuid);
drop function public.change_remark(uuid, text);
drop function public.remark_open_for_writer(uuid);
drop function public.write_remark(uuid, uuid, uuid, uuid, text);
drop function public.remark_checks(uuid, uuid, uuid, text);

-- §3 and §2: the table, with its rule, guard and indexes.
drop table public.remarks;
drop function public.remarks_guard();

-- §1: the tick leaves every kind and every person's own ticks before the
-- catalogue forgets it, so no row is left holding a code the checks refuse.
update public.staff_kinds
   set codes = array_remove(codes, 'remarks.write')
 where 'remarks.write' = any(codes);
delete from public.staff_abilities where code = 'remarks.write';

-- The three functions as 20261029180000 left them.
create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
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
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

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
           'notices.send', 'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage'],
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

-- The two functions as 20261003180000 left them.
create or replace function public.codes_for_child(s uuid, p_student uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.manage'
  ]) with ordinality as t(c, ord)
  where exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
    and p_student in (select public.children_in_scope(c));
$$;
revoke execute on function public.codes_for_child(uuid, uuid) from public, anon;
grant execute on function public.codes_for_child(uuid, uuid) to authenticated;

create or replace function public.codes_for_section(s uuid, p_section uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.manage'
  ]) with ordinality as t(c, ord)
  where exists (select 1 from public.sections sec where sec.id = p_section and sec.school_id = s)
    and p_section in (select public.sections_in_scope(c));
$$;
revoke execute on function public.codes_for_section(uuid, uuid) from public, anon;
grant execute on function public.codes_for_section(uuid, uuid) to authenticated;
