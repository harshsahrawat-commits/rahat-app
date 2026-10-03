-- The access rule the owner decided, in force: a kind's ticks, a person's
-- abilities and responsibilities decide who sees and changes children's
-- attendance, tests, marks and health.
--
-- WHY THIS EXISTS. Until now a kind's ticks changed nothing (#186): the
-- database decided by the role word each kind carries and by a hidden
-- primary/secondary split of the school (ADR 0008). On 3 October 2026 the
-- owner decided who sees what about a child (#64, docs/school-architecture.md
-- part 13, docs/staff-kinds.md):
--   - a child's personal details and their family's contacts are two
--     abilities; a teacher holds them, and health, only for the children they
--     teach or look after (the Class teacher of their Section, a subject
--     teacher of a group they are in, an in-charge of their Class);
--   - a test's marks are the teacher's own until the teacher PUBLISHES them;
--     after that the Class teacher (for their Section's children), the
--     principal kind (for their part of the school), the examination in-charge
--     (every test), a head of department or subject coordinator (their
--     subject's tests), and the office and counsellor (their tick) see them.
--     Nobody but the group's teacher changes a mark: to correct one the
--     teacher UNPUBLISHES, corrects and publishes again. Parents see a test's
--     marks only once the teacher also SHARES it with them;
--   - the admin sees everything about the school, health included, and changes
--     nothing in children's records;
--   - any teacher takes any Section's attendance (1 October); the principal,
--     office and counsellor see it;
--   - the admin can change any kind's ticks, Rahat's defaults included, and
--     give one person an ability or take one away, for the whole school, some
--     Classes or one Section, from a date (#225; staff_abilities,
--     20261003120000);
--   - admitting a child is the office's work; moving children into new
--     Sections at the start of the year is a responsibility the admin gives to
--     a teacher (the owner, 3 October 2026, #64);
--   - a member of staff whose last day has passed gets nothing.
--
-- WHAT IT DOES.
--   §1 The permission catalogue the database knows, reshaped (the same list as
--      lib/permissions/catalogue.ts). The codes it replaces are still accepted
--      until the tidy-up migration, for the app deployed before this one.
--   §2 staff_kinds.reach: whether a kind's ticks reach every child ('school')
--      or only the children in the person's care ('own', the Teacher kind).
--      Attendance reaches every Section either way.
--   §3 Every kind's ticks rewritten to the new codes: Rahat's ten defaults to
--      their new defaults, a school's own kinds by the nearest new code, and
--      any ability already recorded likewise.
--   §4 The "Section allotment" preset responsibility (the start-of-year
--      reshuffle), in every school.
--   §5 Who is asking: the person's current staff rows, abilities and
--      responsibilities; the Sections and children within reach of a code;
--      whether they hold a code at all. Each answers for the signed-in person
--      only, and a person past their left-on date is nobody. The table rules
--      below ask for a SET (the Sections in reach, the children in reach), so
--      one look-up serves a whole list.
--   §6 The older checks the not-yet-rebuilt rules still use give a person who
--      has left nothing too.
--   §7 Tests: published_at/by and shared_with_parents_at/by. A published test
--      is frozen and its marks cannot change; unpublishing withdraws the share.
--   §8 Attendance, tests, marks and health: the table rules above, and the
--      three record guards now run for every member of staff (an ability can
--      be given to any kind), not only the five original kinds.
--   §9 parent_child_marks(child): a parent's view of the tests shared with
--      them.
--
-- LEFT FOR THE TIDY-UP (expand, then contract): who reads a child's whole row,
-- the family, places and admissions (students, guardians, enrollments...)
-- still follows the role words and the hidden split, and the screens show
-- details by the new rule meanwhile; the retired codes, co_class_teacher and
-- the hidden split go in the contract migration.
--
-- HINTS raised here: test_published, test_starts_unpublished,
-- share_needs_publish, mark_published.
--
-- Safe for the app deployed before it: the same people mark and see
-- attendance by the default ticks; no screen reads tests, marks or health yet;
-- production holds no school, so no kind or ability is rewritten there.

set lock_timeout = '5s';

-- ─── §1 the catalogue ───────────────────────────────────────────────────────

create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage',
    -- Retired on 3 October 2026. Accepted only until the contract migration,
    -- so the app deployed before this one is not refused mid-change.
    'pupils.read_names', 'pupils.read_details', 'pupils.write_details',
    'attendance.own_sections', 'attendance.all',
    'marks.own_groups', 'marks.all',
    'health.read', 'health.write'
  );
$$;

create or replace function public.staff_kind_codes_valid(codes text[], base_role text) returns boolean
  language sql immutable set search_path = '' as $$
  select coalesce(codes, '{}') = '{}' or (
    (select bool_and(public.permission_code_is_known(c)) from unnest(codes) as c)
    and (select count(*) = count(distinct c) from unnest(codes) as c)
    and (base_role = 'admin' or not (codes && array['setup.manage', 'staff.manage']))
  );
$$;

-- ─── §2 whose records a kind reaches ────────────────────────────────────────

alter table public.staff_kinds
  add column reach text not null default 'school'
    constraint staff_kinds_reach_check check (reach in ('school', 'own'));
comment on column public.staff_kinds.reach is
  'Whose records the kind''s ticks reach: every child (school) or only the children in the person''s care (own: the Section they are Class teacher of, the groups they teach, the Classes they are in charge of). Attendance reaches every Section either way (the owner, 1 October 2026). #64.';

-- A kind's version counts changes to what it allows, its reach included.
create or replace function public.staff_kinds_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if new.school_id is distinct from old.school_id then
    raise exception 'a kind keeps its school (kind %)', old.id
      using errcode = 'check_violation', hint = 'kind_moves_school';
  end if;
  if new.no_sign_in and not old.no_sign_in
     and exists (select 1 from public.staff st where st.kind_id = old.id and st.user_id is not null) then
    raise exception 'people with a sign-in hold this kind (kind %)', old.id
      using errcode = 'check_violation', hint = 'kind_no_sign_in';
  end if;
  if new.base_role is distinct from old.base_role and old.built_in_key is not null then
    raise exception 'a built-in kind keeps its base role (kind %)', old.id
      using errcode = 'check_violation', hint = 'kind_codes_invalid';
  end if;
  if new.codes is distinct from old.codes
     or new.no_sign_in is distinct from old.no_sign_in
     or new.reach is distinct from old.reach then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;
revoke execute on function public.staff_kinds_guard() from public, anon, authenticated;

-- ─── §3 every kind's ticks, in the new codes ────────────────────────────────

-- Rahat's ten defaults, the same as DEFAULT_KINDS in
-- lib/permissions/catalogue.ts (a test keeps the two equal). Callable by no
-- one: it runs from the schools trigger.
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
           'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'documents.capture', 'tasks.review'],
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

-- Each school's copy of a default kind takes the new ticks and reach, and the
-- new description where the school kept the words Rahat seeded on 29
-- September 2026; words the school rewrote are the school's and stay. The
-- ticks and descriptions are the seed's above (a test keeps both equal to
-- DEFAULT_KINDS).
create temporary table new_default_kinds (
  built_in_key text primary key,
  codes text[] not null,
  reach text not null,
  old_description text not null,
  new_description text not null
);
insert into new_default_kinds (built_in_key, codes, reach, old_description, new_description) values
  ('admin', array['setup.manage', 'staff.manage'], 'school',
   'The school''s control centre in Rahat: sets the school up and manages staff.',
   'The school''s control centre in Rahat: sets the school up and manages staff. Sees every record, and changes no child''s.'),
  ('principal', array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
                      'documents.capture', 'tasks.review', 'reports.issue'], 'school',
   'Principal, Vice Principal, Headmistress and stage in-charges: every child, every record, health read only.',
   'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; an in-charge for their Classes only.'),
  ('teacher', array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
                    'documents.capture'], 'own',
   'PGT, TGT, PRT, pre-primary and physical education teachers: their own Sections and groups.',
   'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.'),
  ('counselor', array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage'], 'school',
   'Counsellor and wellness teacher, career counsellor, special educator: children''s details and health, no marks entry.',
   'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.'),
  ('office', array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
                   'documents.capture', 'tasks.review'], 'school',
   'Administrative officer, clerks, admissions and personnel: children''s records, documents and the Tasks queue; no marks, no health.',
   'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.'),
  ('accounts', array['fees.manage'], 'school',
   'Accountant and fee clerk: children''s names and, when fees are built, the fee ledger.',
   'Accountant and fee clerk: finds any child and, when fees are built, keeps the fee ledger.'),
  ('medical', array['health.manage'], 'school',
   'Nurse and doctor: children''s names and health information.',
   'Nurse and doctor: finds any child, and sees and records every child''s health information.'),
  ('library_lab', array['library.manage'], 'school',
   'Librarian and laboratory staff: children''s names and, when built, the library.',
   'Librarian and laboratory staff: finds any child and, when built, keeps the library.'),
  ('transport', array['transport.manage'], 'school',
   'Transport in-charge, drivers and conductors: children''s names and, when built, routes and who rides them.',
   'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.'),
  ('support', '{}'::text[], 'school',
   'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
   'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.');

update public.staff_kinds k
   set codes = n.codes,
       reach = n.reach,
       description = case when k.description = n.old_description then n.new_description else k.description end
  from new_default_kinds n
 where k.built_in_key = n.built_in_key;
drop table new_default_kinds;

-- A school's own kind: each retired code becomes its nearest new one. Seeing
-- every child's name needs no tick any more (every member of staff finds any
-- child); health read or write becomes "see and record"; seeing all
-- attendance becomes seeing it (only the Teacher kind marks, 1 October).
create temporary table retired_code_map (old text not null, new text not null);
insert into retired_code_map (old, new) values
  ('pupils.read_details', 'pupils.details'),
  ('pupils.read_details', 'pupils.family'),
  ('pupils.write_details', 'pupils.admit'),
  ('attendance.own_sections', 'attendance.mark'),
  ('attendance.own_sections', 'attendance.see'),
  ('attendance.all', 'attendance.see'),
  ('marks.own_groups', 'marks.enter'),
  ('marks.all', 'marks.see_published'),
  ('health.read', 'health.manage'),
  ('health.write', 'health.manage');

update public.staff_kinds k
   set codes = coalesce((
     select array_agg(distinct c order by c) from (
       select coalesce(m.new, kc.code) as c
       from unnest(k.codes) as kc(code)
       left join retired_code_map m on m.old = kc.code
       where kc.code <> 'pupils.read_names'
     ) as mapped
   ), '{}')
 where k.built_in_key is null
   and k.codes && array['pupils.read_names', 'pupils.read_details', 'pupils.write_details',
                        'attendance.own_sections', 'attendance.all', 'marks.own_groups', 'marks.all',
                        'health.read', 'health.write'];

-- Abilities already recorded (none on production): the same mapping. An
-- ability keeps everything but its code once written, so the guard stands
-- aside for this one rewrite; one with two new codes becomes two abilities;
-- one to see names is removed, since every member of staff now does.
alter table public.staff_abilities disable trigger staff_abilities_guard;
insert into public.staff_abilities
  (school_id, staff_id, code, given, scope, class_level_ids, section_id, valid_from, valid_to, note, created_by)
select a.school_id, a.staff_id, m.new, a.given, a.scope, a.class_level_ids, a.section_id,
       a.valid_from, a.valid_to, a.note, a.created_by
  from public.staff_abilities a
  join retired_code_map m on m.old = a.code
 where m.old in (select old from retired_code_map group by old having count(*) > 1)
   and m.new <> (select min(m2.new) from retired_code_map m2 where m2.old = a.code);
update public.staff_abilities a
   set code = (select min(m.new) from retired_code_map m where m.old = a.code)
 where a.code in (select old from retired_code_map);
delete from public.staff_abilities where code = 'pupils.read_names';
alter table public.staff_abilities enable trigger staff_abilities_guard;
drop table retired_code_map;

-- ─── §4 the start-of-year reshuffle, a responsibility ───────────────────────

-- The same list as lib/school/presets.ts; a test keeps the two equal.
-- Callable by no one: it runs from the schools trigger and from this migration.
create or replace function public.seed_default_responsibilities(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.vocab (school_id, domain, code, label, sort_order, meta)
  select s, 'responsibility', r.code, r.label, r.sort_order,
         jsonb_build_object('built_in_key', r.code, 'kind', r.kind_key, 'scope', r.scope)
  from (values
    ('in_charge', 'In charge of a part of the school', 10, 'principal', 'classes'),
    ('examination_in_charge', 'Examination in-charge', 11, 'principal', 'none'),
    ('admissions_in_charge', 'Admissions in-charge', 12, 'principal', 'none'),
    ('discipline_in_charge', 'Discipline in-charge', 13, 'principal', 'none'),
    ('head_of_department', 'Head of department', 20, 'teacher', 'subject'),
    ('subject_coordinator', 'Subject coordinator', 21, 'teacher', 'subject'),
    ('house_master', 'House master or mistress', 22, 'teacher', 'none'),
    ('club_in_charge', 'Club or activity in-charge', 23, 'teacher', 'none'),
    ('examination_duty', 'Examination duty', 24, 'teacher', 'none'),
    ('section_allotment', 'Section allotment', 25, 'teacher', 'classes')
  ) as r(code, label, sort_order, kind_key, scope)
  on conflict (school_id, domain, code) where school_id is not null do nothing;
$$;
revoke execute on function public.seed_default_responsibilities(uuid) from public, anon, authenticated, service_role;

select public.seed_default_responsibilities(s.id) from public.schools s;

-- ─── §5 who is asking, and what is within their reach ───────────────────────
-- Every function here answers for the signed-in person alone. A member of
-- staff counts from the day they join until their left-on date, by the date
-- in India; after it they are nobody.

-- The signed-in person's current staff rows, one per school, with their kind.
-- Called only by the functions below.
create or replace function public.my_staffing()
returns table (staff_id uuid, school_id uuid, codes text[], reach text, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select st.id, st.school_id, coalesce(k.codes, '{}'), coalesce(k.reach, 'own'), st.role = 'admin'
  from public.staff st
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  where st.user_id = (select auth.uid())
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.my_staffing() from public, anon, authenticated, service_role;

-- The abilities the admin gave the person, or took away, for one code, in
-- force today. Called only by the functions below.
create or replace function public.my_abilities(p_code text)
returns table (school_id uuid, given boolean, scope text, class_level_ids uuid[], section_id uuid)
language sql stable security definer set search_path = '' as $$
  select a.school_id, a.given, a.scope, a.class_level_ids, a.section_id
  from public.staff_abilities a
  join public.my_staffing() me on me.staff_id = a.staff_id and me.school_id = a.school_id
  where a.code = p_code
    and a.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.my_abilities(text) from public, anon, authenticated, service_role;

-- The person's responsibilities in force today. Called only by the functions
-- below.
create or replace function public.my_responsibilities()
returns table (school_id uuid, code text, section_id uuid, class_level_ids uuid[], subject_id uuid)
language sql stable security definer set search_path = '' as $$
  select ra.school_id, ra.code, ra.section_id, ra.class_level_ids, ra.subject_id
  from public.responsibility_assignments ra
  join public.my_staffing() me on me.staff_id = ra.staff_id and me.school_id = ra.school_id
  where ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.my_responsibilities() from public, anon, authenticated, service_role;

-- The teaching groups the person teaches today.
create or replace function public.groups_i_teach() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ta.teaching_group_id
  from public.teaching_assignments ta
  join public.my_staffing() me on me.staff_id = ta.staff_id and me.school_id = ta.school_id
  where ta.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (ta.valid_to is null or ta.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.groups_i_teach() from public, anon;
grant execute on function public.groups_i_teach() to authenticated;
comment on function public.groups_i_teach() is
  'The teaching groups the signed-in person teaches today (a member of staff who has not left). #64.';

-- The schools where the person is the admin today.
create or replace function public.schools_i_admin() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id from public.my_staffing() me where me.is_admin;
$$;
revoke execute on function public.schools_i_admin() from public, anon;
grant execute on function public.schools_i_admin() to authenticated;
comment on function public.schools_i_admin() is
  'The schools whose admin the signed-in person is today. The admin reads every record of the school and writes none of a child''s (the owner, 3 October 2026). #64.';

-- The Sections within the person's reach for a code, in every school they
-- work at. In order:
--   1. taken away from them there (the whole school, its Class, that Section):
--      not in reach, whatever else says so;
--   2. given to them there: in reach;
--   3. their kind ticks the code: a 'school' kind reaches every Section, or,
--      for someone in charge of some Classes, those Classes'; an 'own' kind
--      reaches the Sections they are Class teacher of, teach a group in, or
--      are in charge of, and every Section for attendance;
--   4. a responsibility brings it: Section allotment, for its Classes, puts
--      children into Sections; the examination in-charge and a Class teacher
--      (their Section) see published marks.
create or replace function public.sections_in_scope(p_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities(p_code)),
  resp as (select * from public.my_responsibilities()),
  taught as (
    select gs.section_id
    from public.teaching_group_sections gs
    where gs.teaching_group_id in (select public.groups_i_teach())
  )
  select sec.id
  from public.sections sec
  join me on me.school_id = sec.school_id
  where not exists (
      select 1 from abil a
      where a.school_id = sec.school_id and not a.given
        and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id)
    )
    and (
      exists (
        select 1 from abil a
        where a.school_id = sec.school_id and a.given
          and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id)
      )
      or (p_code = any(me.codes) and (
        (me.reach = 'own' and p_code in ('attendance.mark', 'attendance.see'))
        or (me.reach = 'school' and (
          not exists (select 1 from resp r where r.school_id = sec.school_id and r.code = 'in_charge')
          or exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
          )
        ))
        or (me.reach = 'own' and (
          exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code in ('class_teacher', 'co_class_teacher') and r.section_id = sec.id
          )
          or exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
          )
          or sec.id in (select section_id from taught)
        ))
      ))
      or (p_code = 'pupils.place' and exists (
        select 1 from resp r
        where r.school_id = sec.school_id and r.code = 'section_allotment'
          and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
      ))
      or (p_code = 'marks.see_published' and exists (
        select 1 from resp r
        where r.school_id = sec.school_id
          and (r.code = 'examination_in_charge'
               or (r.code in ('class_teacher', 'co_class_teacher') and r.section_id = sec.id))
      ))
    );
$$;
revoke execute on function public.sections_in_scope(text) from public, anon;
grant execute on function public.sections_in_scope(text) to authenticated;
comment on function public.sections_in_scope(text) is
  'The Sections, in every school the signed-in person works at, within their reach for a permission code: taken-away abilities first, then given ones, then the kind''s ticks and reach (limited to an in-charge''s Classes), then responsibilities. #64.';

-- The children within the person's reach for a code: the same order as the
-- Sections, judged on the child's place in a Section today. A child with no
-- place today is reached only school-wide; an 'own' kind also reaches the
-- children in a group they teach.
create or replace function public.children_in_scope(p_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities(p_code)),
  resp as (select * from public.my_responsibilities()),
  taught as (
    select se.student_id
    from public.subject_enrollments se
    where se.teaching_group_id in (select public.groups_i_teach())
      and se.status = 'active'
      and se.valid_from <= (now() at time zone 'Asia/Kolkata')::date
      and (se.valid_to is null or se.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kid as (
    select stu.id, stu.school_id, me.codes, me.reach, place.section_id, place.class_level_id
    from public.students stu
    join me on me.school_id = stu.school_id
    left join lateral (
      select e.section_id, sec.class_level_id
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      where e.student_id = stu.id and e.school_id = stu.school_id
        and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
        and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
      order by e.valid_from desc
      limit 1
    ) as place on true
  )
  select kid.id
  from kid
  where not exists (
      select 1 from abil a
      where a.school_id = kid.school_id and not a.given
        and (a.scope = 'school' or kid.class_level_id = any(a.class_level_ids) or a.section_id = kid.section_id)
    )
    and (
      exists (
        select 1 from abil a
        where a.school_id = kid.school_id and a.given
          and (a.scope = 'school' or kid.class_level_id = any(a.class_level_ids) or a.section_id = kid.section_id)
      )
      or (p_code = any(kid.codes) and (
        (kid.reach = 'own' and p_code in ('attendance.mark', 'attendance.see'))
        or (kid.reach = 'school' and (
          not exists (select 1 from resp r where r.school_id = kid.school_id and r.code = 'in_charge')
          or exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
          )
        ))
        or (kid.reach = 'own' and (
          exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code in ('class_teacher', 'co_class_teacher')
              and r.section_id = kid.section_id
          )
          or exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
          )
          or kid.id in (select student_id from taught)
        ))
      ))
      or (p_code = 'pupils.place' and exists (
        select 1 from resp r
        where r.school_id = kid.school_id and r.code = 'section_allotment'
          and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
      ))
      or (p_code = 'marks.see_published' and exists (
        select 1 from resp r
        where r.school_id = kid.school_id
          and (r.code = 'examination_in_charge'
               or (r.code in ('class_teacher', 'co_class_teacher') and r.section_id = kid.section_id))
      ))
    );
$$;
revoke execute on function public.children_in_scope(text) from public, anon;
grant execute on function public.children_in_scope(text) to authenticated;
comment on function public.children_in_scope(text) is
  'The children, in every school the signed-in person works at, within their reach for a permission code, judged on each child''s place in a Section today (the same order as sections_in_scope). #64.';

-- Whether the person holds a code anywhere in a school: their kind ticks it,
-- an ability gives it for some part of the school, or a responsibility brings
-- it; and it is not taken away from them for the whole school. The two
-- admin-only codes are the admin's alone.
create or replace function public.has_ability(s uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_code in ('setup.manage', 'staff.manage') then
      exists (select 1 from public.my_staffing() me where me.school_id = s and me.is_admin)
    else
      exists (select 1 from public.my_staffing() me where me.school_id = s)
      and not exists (
        select 1 from public.my_abilities(p_code) a where a.school_id = s and not a.given and a.scope = 'school'
      )
      and (
        exists (select 1 from public.my_staffing() me where me.school_id = s and p_code = any(me.codes))
        or exists (select 1 from public.my_abilities(p_code) a where a.school_id = s and a.given)
        or (p_code = 'pupils.place' and exists (
          select 1 from public.my_responsibilities() r where r.school_id = s and r.code = 'section_allotment'
        ))
        or (p_code = 'marks.see_published' and exists (
          select 1 from public.my_responsibilities() r
          where r.school_id = s
            and r.code in ('examination_in_charge', 'head_of_department', 'subject_coordinator',
                           'class_teacher', 'co_class_teacher')
        ))
      )
  end;
$$;
revoke execute on function public.has_ability(uuid, text) from public, anon;
grant execute on function public.has_ability(uuid, text) to authenticated;
comment on function public.has_ability(uuid, text) is
  'Whether the signed-in person holds a permission code anywhere in a school: by their kind, a given ability or a responsibility, and not taken away school-wide. #64.';

-- The codes the person holds anywhere in a school, for the screens: which
-- menus and buttons to show. What a code reaches is the table rules' answer.
create or replace function public.my_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;
comment on function public.my_codes(uuid) is
  'The permission codes the signed-in person holds anywhere in a school, in the catalogue''s order. #64.';

-- The codes that reach one child, or one Section, for the screens: which
-- panels of a child's page to show, whether a register may be taken.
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
comment on function public.codes_for_child(uuid, uuid) is
  'Which of the child-record codes reach this child for the signed-in person. #64.';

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
comment on function public.codes_for_section(uuid, uuid) is
  'Which of the child-record codes reach this Section for the signed-in person. #64.';

-- A teaching group the person teaches today. Same answer as before, for a
-- member of staff who has not left.
create or replace function public.teaches_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select g in (select public.groups_i_teach());
$$;

-- ─── §6 the older checks give a person who has left nothing ─────────────────
-- The rules not rebuilt yet (a child's whole row, the family, places) still
-- use these until the tidy-up. is_member() is left as it is: a person who has
-- left still reads their own school and staff row, so the page can tell them
-- their time there has ended.

create or replace function public.is_admin(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s and st.role = 'admin'
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;

create or replace function public.is_school_staff(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;

create or replace function public.has_role(s uuid, roles text[]) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and (st.role = any(roles) or st.role = 'admin')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;

create or replace function public.has_original_kind(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;

create or replace function public.sees_every_child(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'office', 'counselor')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;

create or replace function public.is_teacher_in(s uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s and st.role = 'teacher'
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  );
$$;

create or replace function public.in_division(s uuid, div text) returns boolean
  language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id
    from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = s
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select exists (
    select 1
    from me
    cross join today
    join public.teaching_assignments ta on ta.staff_id = me.id and ta.school_id = s
    join public.teaching_groups g on g.id = ta.teaching_group_id and g.school_id = s
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id
    join public.sections sec on sec.id = gs.section_id and sec.school_id = s
    where sec.division = div
      and (g.closed_on is null or g.closed_on >= today.d)
      and ta.valid_from <= today.d
      and (ta.valid_to is null or ta.valid_to >= today.d)
  ) or exists (
    select 1
    from me
    cross join today
    join public.responsibility_assignments ra on ra.staff_id = me.id and ra.school_id = s
    join public.sections sec on sec.id = ra.section_id and sec.school_id = s
    where ra.code in ('class_teacher', 'co_class_teacher')
      and sec.division = div
      and ra.valid_from <= today.d
      and (ra.valid_to is null or ra.valid_to >= today.d)
  );
$$;

-- ─── §7 publishing a test, and sharing it with parents ──────────────────────

alter table public.assessments
  add column published_at timestamptz,
  add column published_by uuid references public.staff(id) on delete set null,
  add column shared_with_parents_at timestamptz,
  add column shared_by uuid references public.staff(id) on delete set null,
  add constraint assessments_share_needs_publish
    check (shared_with_parents_at is null or published_at is not null);
comment on column public.assessments.published_at is
  'When the group''s teacher published the test''s marks; until then only the group''s teachers see them. Unpublishing clears it (and the share). #64.';
comment on column public.assessments.published_by is
  'The teacher who published the test, filled by assessments_guard from the signed-in person.';
comment on column public.assessments.shared_with_parents_at is
  'When the teacher shared the published marks with parents (parent_child_marks); needs published_at. #64.';
comment on column public.assessments.shared_by is
  'The teacher who shared the test with parents, filled by assessments_guard.';
create index assessments_published_by_idx on public.assessments (published_by);
create index assessments_shared_by_idx on public.assessments (shared_by);

-- The groups whose marks the person enters: they teach the group today and
-- hold "enter marks" for one of its Sections (taken away for a Section, it
-- stops there). Their tests, published or not, are theirs to see and keep.
create or replace function public.groups_i_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct gs.teaching_group_id
  from public.teaching_group_sections gs
  where gs.teaching_group_id in (select public.groups_i_teach())
    and gs.section_id in (select public.sections_in_scope('marks.enter'));
$$;
revoke execute on function public.groups_i_mark() from public, anon;
grant execute on function public.groups_i_mark() to authenticated;
comment on function public.groups_i_mark() is
  'The teaching groups whose tests and marks the signed-in person keeps: they teach the group today and hold marks.enter for one of its Sections. #64.';

create or replace function public.tests_i_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.assessments a
  where a.teaching_group_id in (select public.groups_i_mark());
$$;
revoke execute on function public.tests_i_mark() from public, anon;
grant execute on function public.tests_i_mark() to authenticated;
comment on function public.tests_i_mark() is
  'The tests of the groups whose marks the signed-in person keeps (groups_i_mark). #64.';

-- The published tests of the schools the person works at.
create or replace function public.tests_published() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.assessments a
  where a.published_at is not null
    and a.school_id in (select me.school_id from public.my_staffing() me);
$$;
revoke execute on function public.tests_published() from public, anon;
grant execute on function public.tests_published() to authenticated;
comment on function public.tests_published() is
  'The published tests of the schools the signed-in person works at. #64.';

-- The published tests whose every mark the person sees: the admin's school,
-- the examination in-charge's, and a head of department's or subject
-- coordinator's subject.
create or replace function public.published_tests_i_see_whole() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id
  from public.assessments a
  join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
  where a.published_at is not null
    and (
      a.school_id in (select public.schools_i_admin())
      or exists (
        select 1 from public.my_responsibilities() r
        where r.school_id = a.school_id
          and (r.code = 'examination_in_charge'
               or (r.code in ('head_of_department', 'subject_coordinator') and r.subject_id = g.subject_id))
      )
    );
$$;
revoke execute on function public.published_tests_i_see_whole() from public, anon;
grant execute on function public.published_tests_i_see_whole() to authenticated;
comment on function public.published_tests_i_see_whole() is
  'The published tests whose every mark the signed-in person sees: as the school''s admin, its examination in-charge, or the head of department or subject coordinator of the test''s subject. #64.';

-- The groups whose published tests the person sees: every group of a school
-- they are the admin or examination in-charge of, their subject's groups as
-- head of department or subject coordinator, and the groups drawing on a
-- Section where they see published marks. (A group's own teachers see its
-- tests whether published or not: groups_i_mark.)
create or replace function public.groups_i_see_published() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select g.id
  from public.teaching_groups g
  where g.school_id in (select public.schools_i_admin())
     or exists (
       select 1 from public.my_responsibilities() r
       where r.school_id = g.school_id
         and (r.code = 'examination_in_charge'
              or (r.code in ('head_of_department', 'subject_coordinator') and r.subject_id = g.subject_id))
     )
  union
  select gs.teaching_group_id
  from public.teaching_group_sections gs
  where gs.section_id in (select public.sections_in_scope('marks.see_published'));
$$;
revoke execute on function public.groups_i_see_published() from public, anon;
grant execute on function public.groups_i_see_published() to authenticated;
comment on function public.groups_i_see_published() is
  'The teaching groups whose published tests the signed-in person sees: as admin or examination in-charge, by subject as head of department or subject coordinator, or through a Section within their reach for marks.see_published. #64.';

-- ─── §8 the table rules, and guards that run for every member of staff ──────

-- Tests: the group's teachers who enter marks see, add and change them, and
-- publish, unpublish and share them (groups_i_mark); once published, so do
-- those of groups_i_see_published(). Judged on the row's own group, so a new
-- test can be handed back to the teacher who saved it.
drop policy if exists assessments_read on public.assessments;
drop policy if exists assessments_insert on public.assessments;
drop policy if exists assessments_update on public.assessments;
create policy assessments_read on public.assessments
  for select to authenticated
  using (
    teaching_group_id in (select public.groups_i_mark())
    or (published_at is not null and teaching_group_id in (select public.groups_i_see_published()))
  );
create policy assessments_insert on public.assessments
  for insert to authenticated
  with check (teaching_group_id in (select public.groups_i_mark()));
create policy assessments_update on public.assessments
  for update to authenticated
  using (teaching_group_id in (select public.groups_i_mark()))
  with check (teaching_group_id in (select public.groups_i_mark()));

-- Marks: the group's teachers see their tests' marks; once a test is
-- published, those who see it whole see every mark, and the rest see the
-- marks of the children within their reach. Only the group's teachers who
-- enter marks write one, and only while the test is not published.
drop policy if exists marks_read on public.marks;
drop policy if exists marks_insert on public.marks;
drop policy if exists marks_update on public.marks;
drop policy if exists marks_delete on public.marks;
create policy marks_read on public.marks
  for select to authenticated
  using (
    assessment_id in (select public.tests_i_mark())
    or assessment_id in (select public.published_tests_i_see_whole())
    or (
      student_id in (select public.children_in_scope('marks.see_published'))
      and assessment_id in (select public.tests_published())
    )
  );
create policy marks_insert on public.marks
  for insert to authenticated
  with check (
    assessment_id in (select public.tests_i_mark())
  );
create policy marks_update on public.marks
  for update to authenticated
  using (
    assessment_id in (select public.tests_i_mark())
  )
  with check (
    assessment_id in (select public.tests_i_mark())
  );
create policy marks_delete on public.marks
  for delete to authenticated
  using (
    assessment_id in (select public.tests_i_mark())
  );

-- Health: whoever has it within reach sees and records it; the admin sees
-- every child's and records none (the owner, 3 October 2026). Never deleted.
drop policy if exists student_health_rw on public.student_health;
create policy student_health_read on public.student_health
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or student_id in (select public.children_in_scope('health.manage'))
  );
create policy student_health_insert on public.student_health
  for insert to authenticated
  with check (student_id in (select public.children_in_scope('health.manage')));
create policy student_health_update on public.student_health
  for update to authenticated
  using (student_id in (select public.children_in_scope('health.manage')))
  with check (student_id in (select public.children_in_scope('health.manage')));
revoke all on public.student_health from anon;
revoke delete, truncate, references, trigger on public.student_health from authenticated;
revoke truncate, references, trigger on public.student_health from service_role;

-- Attendance: whoever has it within reach sees it, the admin sees all of it,
-- and whoever may take a Section's register records it and sees what it holds.
drop policy if exists attendance_read on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
create policy attendance_read on public.attendance
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or section_id in (select public.sections_in_scope('attendance.see'))
    or section_id in (select public.sections_in_scope('attendance.mark'))
  );
create policy attendance_insert on public.attendance
  for insert to authenticated
  with check (section_id in (select public.sections_in_scope('attendance.mark')));
create policy attendance_update on public.attendance
  for update to authenticated
  using (section_id in (select public.sections_in_scope('attendance.mark')))
  with check (section_id in (select public.sections_in_scope('attendance.mark')));

-- The three record guards, re-poured: they stand aside for someone who does
-- not hold the ability at all (the table rules refuse them, and the refusal
-- names the real reason), and otherwise run for anyone who holds it, so an
-- ability given to any kind is held to the same checks. Otherwise unchanged,
-- except the test guard's publishing rules and the marker found by
-- my_staff_id().
create or replace function public.attendance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sec record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  -- Whether a person is recording a mark, or changing one or its note.
  v_marks boolean;
begin
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'attendance.mark') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.section_id is distinct from old.section_id
       or new.session_id is distinct from old.session_id
       or new.day is distinct from old.day
       or new.slot is distinct from old.slot
       or new.school_id is distinct from old.school_id then
      raise exception 'an attendance mark keeps its child, Section and day (mark %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
  end if;

  if tg_op = 'INSERT' then
    v_marks := (select auth.uid()) is not null;
  else
    v_marks := (select auth.uid()) is not null
      and (new.status is distinct from old.status or new.notes is distinct from old.notes);
  end if;
  if v_marks then
    if new.day > v_today then
      raise exception 'attendance is taken on the day, not before it'
        using errcode = 'check_violation', hint = 'attendance_future';
    end if;
    if new.day < v_today - 6 then
      raise exception 'attendance older than seven days is not changed'
        using errcode = 'check_violation', hint = 'attendance_locked';
    end if;
  end if;

  -- The marker is whoever set the status; a note alone leaves it, and so does
  -- Rahat's housekeeping. Never taken from the request.
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if (select auth.uid()) is not null then
      new.marked_by := public.my_staff_id(new.school_id);
      new.marked_at := now();
    elsif tg_op = 'UPDATE' then
      new.marked_by := null;
      new.marked_at := null;
    end if;
  else
    new.marked_by := old.marked_by;
    new.marked_at := old.marked_at;
  end if;

  if tg_op = 'UPDATE' then
    select sec.division into new.division from public.sections sec where sec.id = new.section_id;
    return new;
  end if;

  select sec.session_id, sec.division into v_sec
  from public.sections sec where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    return new;
  end if;
  new.session_id := v_sec.session_id;
  new.division := v_sec.division;
  -- The child held a place in this Section that day (#87).
  if not exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.section_id = new.section_id
      and new.day between e.valid_from and coalesce(e.valid_to, new.day)
  ) then
    raise exception 'the child was not in that Section on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'attendance_needs_place';
  end if;
  return new;
end;
$$;
revoke execute on function public.attendance_guard() from public, anon, authenticated;

create or replace function public.assessments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ses record;
begin
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'marks.enter') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.teaching_group_id is distinct from old.teaching_group_id
       or new.session_id is distinct from old.session_id
       or new.school_id is distinct from old.school_id then
      raise exception 'a test keeps its teaching group (test %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
  else
    -- A test starts as the teacher's own: it is published once its marks are
    -- final, and shared with parents after that.
    if (select auth.uid()) is not null
       and (new.published_at is not null or new.shared_with_parents_at is not null) then
      raise exception 'a test starts unpublished (test %)', new.id
        using errcode = 'check_violation', hint = 'test_starts_unpublished';
    end if;
    select g.session_id into new.session_id
    from public.teaching_groups g where g.id = new.teaching_group_id and g.school_id = new.school_id;
    if not found then
      return new;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    -- Published, the test is frozen: to correct it, unpublish first. Only
    -- whether it is shared with parents can change meanwhile.
    if old.published_at is not null and new.published_at is not null and (
      new.name is distinct from old.name
      or new.component is distinct from old.component
      or new.grading is distinct from old.grading
      or new.max_marks is distinct from old.max_marks
      or new.conducted_on is distinct from old.conducted_on
      or new.term_id is distinct from old.term_id
      or new.archived_at is distinct from old.archived_at
    ) then
      raise exception 'a published test does not change; unpublish it first (test %)', old.id
        using errcode = 'check_violation', hint = 'test_published';
    end if;
    if new.published_at is null then
      -- Sharing a test that is not published is refused; unpublishing one
      -- withdraws its share with it.
      if old.published_at is null and old.shared_with_parents_at is null
         and new.shared_with_parents_at is not null then
        raise exception 'a test is shared with parents only once it is published (test %)', old.id
          using errcode = 'check_violation', hint = 'share_needs_publish';
      end if;
      new.published_by := null;
      new.shared_with_parents_at := null;
      new.shared_by := null;
    elsif (select auth.uid()) is not null then
      -- Who published and shared it, and when: from the signed-in person,
      -- never from the request.
      if old.published_at is null then
        new.published_at := now();
        new.published_by := public.my_staff_id(new.school_id);
      else
        new.published_at := old.published_at;
        new.published_by := old.published_by;
      end if;
      if new.shared_with_parents_at is null then
        new.shared_by := null;
      elsif old.shared_with_parents_at is null then
        new.shared_with_parents_at := now();
        new.shared_by := public.my_staff_id(new.school_id);
      else
        new.shared_with_parents_at := old.shared_with_parents_at;
        new.shared_by := old.shared_by;
      end if;
    end if;
  end if;

  if new.component is not null and not exists (
    select 1 from public.vocab v
    where v.domain = 'assessment_component' and v.code = new.component
      and (v.school_id is null or v.school_id = new.school_id)
  ) then
    raise exception 'not a part of assessment Rahat or this school knows (%)', new.component
      using errcode = 'check_violation', hint = 'test_component_unknown';
  end if;

  if new.conducted_on is not null then
    select ses.starts_on, ses.ends_on into v_ses
    from public.academic_sessions ses where ses.id = new.session_id and ses.school_id = new.school_id;
    if found and (new.conducted_on < v_ses.starts_on or new.conducted_on > v_ses.ends_on) then
      raise exception 'a test is held inside its group''s session (test %)', new.id
        using errcode = 'check_violation', hint = 'test_outside_session';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.max_marks < old.max_marks and exists (
      select 1 from public.marks mk where mk.assessment_id = new.id and mk.obtained_marks > new.max_marks
    ) then
      raise exception 'a mark already given is above that maximum (test %)', new.id
        using errcode = 'check_violation', hint = 'test_max_below_mark';
    end if;
    if new.conducted_on is distinct from old.conducted_on and new.conducted_on is not null and exists (
      select 1 from public.marks mk
      where mk.assessment_id = new.id
        and not exists (
          select 1 from public.subject_enrollments se
          where se.student_id = mk.student_id and se.teaching_group_id = new.teaching_group_id
            and se.status = 'active'
            and new.conducted_on between se.valid_from and coalesce(se.valid_to, new.conducted_on)
        )
    ) then
      raise exception 'a child with a mark was not in the group on that day (test %)', new.id
        using errcode = 'check_violation', hint = 'test_date_strands_marks';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.assessments_guard() from public, anon, authenticated;

create or replace function public.marks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_test record;
  v_div text;
begin
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'marks.enter') then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.assessment_id is distinct from old.assessment_id
    or new.student_id is distinct from old.student_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a mark keeps its test and its child (mark %)', old.id
      using errcode = 'check_violation', hint = 'record_moves';
  end if;

  select a.teaching_group_id, a.max_marks, a.conducted_on into v_test
  from public.assessments a where a.id = new.assessment_id and a.school_id = new.school_id;
  if not found then
    return new;
  end if;
  if new.obtained_marks is not null and new.obtained_marks > v_test.max_marks then
    raise exception 'a mark cannot be above the test''s maximum (mark %)', new.id
      using errcode = 'check_violation', hint = 'mark_over_max';
  end if;

  -- The child is in the test's teaching group (on the day it was held, when
  -- it has one) (#87). A mark already given keeps its child; only a new one
  -- is checked.
  if tg_op = 'INSERT' and not exists (
    select 1 from public.subject_enrollments se
    where se.student_id = new.student_id and se.teaching_group_id = v_test.teaching_group_id
      and se.status = 'active'
      and (v_test.conducted_on is null
           or v_test.conducted_on between se.valid_from and coalesce(se.valid_to, v_test.conducted_on))
  ) then
    raise exception 'the child is not in that test''s teaching group (child %)', new.student_id
      using errcode = 'check_violation', hint = 'mark_needs_membership';
  end if;

  -- The split of the Section the child sat the test from, never the caller's.
  select sec.division into v_div
  from public.enrollments e
  join public.teaching_group_sections gs
    on gs.section_id = e.section_id and gs.teaching_group_id = v_test.teaching_group_id
  join public.sections sec on sec.id = e.section_id
  where e.student_id = new.student_id
  order by (v_test.conducted_on is not null
            and v_test.conducted_on between e.valid_from and coalesce(e.valid_to, v_test.conducted_on)) desc,
           e.valid_from desc
  limit 1;
  new.division := coalesce(v_div, new.division);
  return new;
end;
$$;
revoke execute on function public.marks_guard() from public, anon, authenticated;

-- A published test's marks do not change, for anyone: the teacher unpublishes,
-- corrects and publishes again (the owner, 3 October 2026).
create or replace function public.marks_published_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_test uuid;
  v_school uuid;
begin
  if tg_op = 'DELETE' then
    v_test := old.assessment_id;
    v_school := old.school_id;
  else
    v_test := new.assessment_id;
    v_school := new.school_id;
  end if;
  -- Someone who does not enter marks is refused by the table rules instead.
  if (select auth.uid()) is not null and not public.has_ability(v_school, 'marks.enter') then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if exists (select 1 from public.assessments a where a.id = v_test and a.published_at is not null) then
    raise exception 'the test is published; unpublish it to change its marks'
      using errcode = 'check_violation', hint = 'mark_published';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke execute on function public.marks_published_guard() from public, anon, authenticated, service_role;
create trigger marks_published_guard
  before insert or update or delete on public.marks
  for each row execute function public.marks_published_guard();

-- ─── §9 a parent's view of the marks shared with them ───────────────────────

-- The tests of a child the caller is the confirmed parent of, once the
-- teacher has published them and shared them with parents. Never the
-- teacher's notes.
create or replace function public.parent_child_marks(stu uuid)
returns table (
  test_id uuid,
  test_name text,
  subject text,
  component text,
  conducted_on date,
  max_marks numeric,
  obtained_marks numeric,
  status text,
  shared_on timestamptz
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, sub.name, a.component, a.conducted_on, a.max_marks,
         mk.obtained_marks, mk.status, a.shared_with_parents_at
  from public.marks mk
  join public.assessments a on a.id = mk.assessment_id and a.school_id = mk.school_id
  join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
  join public.subjects sub on sub.id = g.subject_id and sub.school_id = g.school_id
  where mk.student_id = stu
    and public.is_guardian_of(mk.school_id, stu)
    and a.published_at is not null
    and a.shared_with_parents_at is not null
    and a.archived_at is null
  order by a.conducted_on desc nulls last, sub.name, a.name;
$$;
revoke execute on function public.parent_child_marks(uuid) from public, anon;
grant execute on function public.parent_child_marks(uuid) to authenticated;
comment on function public.parent_child_marks(uuid) is
  'A confirmed parent''s view of one child''s marks: only tests the teacher published and shared with parents, never archived ones, never notes. #64.';

-- Look-ups the reach functions make for every request.
create index if not exists responsibility_assignments_code_idx
  on public.responsibility_assignments (staff_id, code);
create index if not exists subject_enrollments_group_student_idx
  on public.subject_enrollments (teaching_group_id, student_id);
