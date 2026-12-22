-- A "See health" tick of its own, so a teacher reads a child's health without
-- holding the medical room's tick (b37, audit F-003; Harsh, 5 December 2026),
-- and full health notes reach exactly the people Harsh kept on 16 December
-- 2026 (d12, draft card D-0029).
--
-- WHY THIS EXISTS. Harsh decided that only the family and the medical room
-- record a child's health, and that the admin, the principal, the counsellor
-- and the child's own teachers see it (audit F-003). Until now one tick,
-- "health.manage", stood for both: the Principal, Teacher and Counsellor kinds
-- held it only to read, and 20261221200000 had to say that the same tick lets
-- the medical room record and everyone else only see. So when the admin wants
-- Mr Amit Kumar (teacher; Science, Class 8) to read 6-A's health ("Fit my
-- school", 8 December 2026), she had to give him the medical room's tick.
-- Now there are two: "health.see" reads, "health.manage" is the medical
-- room's (reads, and records while 20261221200000's schools_i_record_health()
-- also holds).
--
-- Who reads full health notes stays as it was, which is what Harsh chose on
-- 16 December 2026 (keep the code): the teachers who teach a child and his
-- Class teacher (the Teacher kind's reach, "own"; an in-charge for her
-- Classes), the principal, the counsellor, the medical room (Medical kind, or
-- a place in Medical carrying its access) and the admin. Everyone else, such
-- as the office, Accounts or transport, sees only the "In an emergency" box
-- (child_emergency_card(), 20261214020000).
--
-- WHAT IT DOES.
--   §1 permission_code_is_known() and my_codes() learn "health.see", just
--      before "health.manage" (the order of lib/permissions/catalogue.ts);
--      codes_for_child() and codes_for_section() list it, so the child's
--      page reads it; admin_holds() holds "health.see" in place of
--      "health.manage": the admin sees every child's health and records
--      none. The list is #1486's (20261221230000), six document ticks
--      included.
--   §2 seed_default_staff_kinds(): the Principal, Teacher and Counsellor
--      kinds hold "health.see" in place of "health.manage"; Medical keeps
--      "health.manage".
--   §3 every school's own Principal, Teacher and Counsellor kinds of Rahat's
--      make the same swap. A school's own kinds are left as they are: one
--      holding "health.manage" keeps reading as before.
--   §4 a "health.manage" taken away from someone on one of those three kinds
--      (still in force or yet to start) gets a "health.see" twin, so what the
--      admin took away stays taken away. The "health.manage" row stays too:
--      it still stops a place in Medical giving them the medical room's tick.
--      A "health.manage" given to someone needs nothing: it still reads.
--   §5 student_health_read: the admin, or "health.see" or "health.manage"
--      within reach. Recording (student_health_insert/_update,
--      20261221200000) is unchanged.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The deployed child's page shows the
-- Health part when codes_for_child() lists "health.manage" or the person is
-- the admin; after this migration a teacher's list says "health.see", so
-- until the new app is deployed (minutes later, schema before code) a
-- teacher, principal or counsellor sees "In an emergency" but not the full
-- Health part on that page. Nothing is written or lost, and nobody sees more
-- than before. The Staff page lists the catalogue's own codes, so an unknown
-- "health.see" on a kind is shown by its code until then.
--
-- Its reverse, supabase/reverse/20261222040000_teachers_see_health_without_recording_it.sql,
-- puts back the functions and the policy as 20261221230000 and 20261221200000
-- left them, swaps the kinds back, and turns every "health.see" ability back
-- into the "health.manage" one it stands for.

set lock_timeout = '10s';

-- ─── §1 the tick ─────────────────────────────────────────────────────────────
-- The same list, in the same order, as lib/permissions/catalogue.ts; a test
-- keeps the two equal.

create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.see', 'health.manage',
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
    'health.see', 'health.manage',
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

-- The child's and the Section's codes, as 20261030130000 left them, with
-- "health.see" just before "health.manage".
create or replace function public.codes_for_child(s uuid, p_student uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.see', 'health.manage',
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
    'attendance.mark', 'attendance.see', 'marks.see_published', 'health.see', 'health.manage',
    'remarks.write'
  ]) with ordinality as t(c, ord)
  where exists (select 1 from public.sections sec where sec.id = p_section and sec.school_id = s)
    and p_section in (select public.sections_in_scope(c));
$$;
revoke execute on function public.codes_for_section(uuid, uuid) from public, anon;
grant execute on function public.codes_for_section(uuid, uuid) to authenticated;

-- admin_holds() of 20261221230000, "health.see" in place of "health.manage":
-- the admin sees every child's health and records none (audit F-003).
create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.see', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
                    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
                    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry but marks.enter and health.manage. pupils.admit (#1025); a child''s record, the register and published marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051); the board''s circulars (20261128120000); each kind of document''s issue tick (20261221230000). The admin sees published marks only and enters none (audit F-028, F-073), and sees every child''s health (health.see) and records none (audit F-003, 20261222040000). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- ─── §2 Rahat's defaults ─────────────────────────────────────────────────────
-- Rahat's ten defaults, the same as DEFAULT_KINDS (a test keeps the two
-- equal), as 20261221230000 left them but for "health.see" on the Principal,
-- Teacher and Counsellor kinds. Callable by no one: it runs from the schools
-- trigger.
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

-- ─── §3 every school's Principal, Teacher and Counsellor kinds ───────────────
update public.staff_kinds
   set codes = array_replace(codes, 'health.manage', 'health.see')
 where built_in_key in ('principal', 'teacher', 'counselor')
   and 'health.manage' = any(codes)
   and not ('health.see' = any(codes));

-- ─── §4 what the admin took away stays taken away ────────────────────────────
-- The guard stamps the recorder from the signed-in admin, and a migration
-- has none; the twins keep the original's recorder.
alter table public.staff_abilities disable trigger staff_abilities_guard;
insert into public.staff_abilities (school_id, staff_id, code, given, scope, class_level_ids, section_id,
                                    valid_from, valid_to, note, created_by, created_at, updated_at)
select a.school_id, a.staff_id, 'health.see', false, a.scope, a.class_level_ids, a.section_id,
       a.valid_from, a.valid_to, a.note, a.created_by, a.created_at, a.updated_at
from public.staff_abilities a
join public.staff st on st.id = a.staff_id and st.school_id = a.school_id
join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
where a.code = 'health.manage' and not a.given
  and k.built_in_key in ('principal', 'teacher', 'counselor')
  and not k.no_sign_in
  and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
alter table public.staff_abilities enable trigger staff_abilities_guard;

-- ─── §5 who reads a child's health ───────────────────────────────────────────
drop policy student_health_read on public.student_health;
create policy student_health_read on public.student_health
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or student_id in (select public.children_in_scope('health.see'))
    or student_id in (select public.children_in_scope('health.manage'))
  );
comment on policy student_health_read on public.student_health is
  'A child''s full health notes: the admin, and whoever holds health.see (the Principal, Teacher and Counsellor kinds) or the medical room''s health.manage within reach, as Harsh kept it on 16 December 2026 (D-0029). Everyone else on the staff reads only child_emergency_card() (20261214020000; 20261222040000).';

reset lock_timeout;
