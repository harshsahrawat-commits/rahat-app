-- Reverse of 20261222040000_teachers_see_health_without_recording_it.sql.
--
-- Puts back the one health tick: the functions as 20261221230000 (and
-- 20261030130000 for codes_for_child() and codes_for_section()) left them,
-- the Principal, Teacher and Counsellor kinds back on "health.manage", and
-- student_health_read as 20261003180000 wrote it. Every "health.see" ability
-- becomes the "health.manage" one it stands for (given or taken away, for
-- the same reach and dates), unless that row is already there, as the
-- migration's twins of a taken-away "health.manage" are; then the
-- "health.see" rows go, since the database no longer knows the code.
-- A school's own kind holding "health.see" goes back to "health.manage".

set lock_timeout = '10s';

-- ─── who reads a child's health ──────────────────────────────────────────────
drop policy student_health_read on public.student_health;
create policy student_health_read on public.student_health
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or student_id in (select public.children_in_scope('health.manage'))
  );

-- ─── abilities and kinds ─────────────────────────────────────────────────────
-- Each "health.see" row turns back into the "health.manage" row it stands
-- for, unless that row is already there (the migration's twins of a
-- taken-away "health.manage"), so a teacher the admin stopped from seeing a
-- Section's health stays stopped, and one given it beyond their kind keeps
-- reading. The guard stamps the recorder from the signed-in admin, and a
-- migration has none; the rows keep the original's recorder.
alter table public.staff_abilities disable trigger staff_abilities_guard;
insert into public.staff_abilities (school_id, staff_id, code, given, scope, class_level_ids, section_id,
                                    valid_from, valid_to, note, created_by, created_at, updated_at)
select a.school_id, a.staff_id, 'health.manage', a.given, a.scope, a.class_level_ids, a.section_id,
       a.valid_from, a.valid_to, a.note, a.created_by, a.created_at, a.updated_at
  from public.staff_abilities a
 where a.code = 'health.see'
   and not exists (
     select 1 from public.staff_abilities m
      where m.code = 'health.manage'
        and m.school_id = a.school_id and m.staff_id = a.staff_id and m.given = a.given
        and m.scope = a.scope
        and m.class_level_ids is not distinct from a.class_level_ids
        and m.section_id is not distinct from a.section_id
        and m.valid_from = a.valid_from
        and m.valid_to is not distinct from a.valid_to);
delete from public.staff_abilities where code = 'health.see';
alter table public.staff_abilities enable trigger staff_abilities_guard;
update public.staff_kinds
   set codes = case when 'health.manage' = any(codes)
                    then array_remove(codes, 'health.see')
                    else array_replace(codes, 'health.see', 'health.manage') end
 where 'health.see' = any(codes);

-- ─── the functions ───────────────────────────────────────────────────────────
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
    'reports.issue', 'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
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
    'reports.issue', 'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

create or replace function public.codes_for_child(s uuid, p_student uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.manage',
    'remarks.write'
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
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.manage',
    'remarks.write'
  ]) with ordinality as t(c, ord)
  where exists (select 1 from public.sections sec where sec.id = p_section and sec.school_id = s)
    and p_section in (select public.sections_in_scope(c));
$$;
revoke execute on function public.codes_for_section(uuid, uuid) from public, anon;
grant execute on function public.codes_for_section(uuid, uuid) to authenticated;

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
                    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
                    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry but marks.enter. pupils.admit (#1025); a child''s record, the register and published marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051); the board''s circulars (20261128120000); each kind of document''s issue tick (20261221230000). The admin sees published marks only and enters none (audit F-028, F-073). Read by has_ability(), children_in_scope() and sections_in_scope().';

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
           'health.manage', 'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
           'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
           'documents.issue_forms', 'documents.issue_other', 'circulars.receive'],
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

reset lock_timeout;
