-- The school's admin admits children and records a child leaving (#1025).
--
-- WHY THIS EXISTS. The owner decided on 21 November 2026 that the admin can
-- see and do anything inside their school. But the access rule gave the
-- admin only two codes of their own, setting the school up and managing its
-- staff (has_ability(), 20261003230000), and read every record for them by
-- being the admin. So when Mrs Kapoor, the admin of a small school with no
-- clerk on Rahat yet, opened "Admit a child", Rahat told her the page is for
-- the staff who admit children, and a child's page showed her no "Record
-- leaving": only whoever holds "admit children" (pupils.admit; the Office
-- kind by default) could do either.
--
-- WHAT IT DOES. A short list says which codes the admin holds for the whole
-- school beyond their own two (admin_holds()); today it is "admit children"
-- alone, and each later code is one more entry in it. The access rule's
-- three answers read it:
--   - has_ability(), and so my_codes() and schools_i_hold(): the admin holds
--     a listed code in their school, whatever their kind, abilities,
--     responsibilities or departments say, and nothing the admin took away
--     from anyone touches it;
--   - children_in_scope() and sections_in_scope(): a listed code reaches
--     every child and every Section of the admin's school.
-- So every check of "admit children", in the database's row rules, its
-- guards and its functions, and in the screens, which ask my_codes(), lets
-- the admin through: admitting a child, a parent's sign-in, a child's
-- details, the admissions work and recording a child leaving.
--
-- The admin may do the office's work, but is not asked to (the owner's rule
-- that the admin sees the school as summary tiles, never crowded pages; the
-- coordinator's reading of 24 November 2026). What the person holds by
-- their own place in the school stays answerable on its own:
-- holds_ability() is has_ability() as it stood, and my_own_codes() gives the
-- codes the person holds that way, for "Waiting for you", which keeps the
-- admissions work the office's. Who is in the Office department, and so
-- who receives requests to the office (request_office_today(),
-- 20261121180000), is unchanged: every admin is in it already
-- (office_takes_its_people(), 20261120220000).
--
-- The Admin kind's description, in every school and in the defaults new
-- schools get (seed_default_staff_kinds()), no longer says the admin
-- "changes no child's": it says the admin admits children.
--
-- The codes the admin is still refused are every other code of my_codes():
-- the admin reads those records by being the admin but changes none of them
-- (a wider sweep follows, one entry in admin_holds() each).

set lock_timeout = '10s';

-- The codes the admin holds for the whole school beyond setting it up and
-- managing its staff. One entry per code; the access rule's functions below
-- read it. Called only by them.
create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: today pupils.admit (#1025). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- has_ability() of 20261003230000, unchanged, under its own name: what the
-- person holds by their own place in the school. Called only by
-- has_ability() and my_own_codes().
create or replace function public.holds_ability(s uuid, p_code text) returns boolean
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
                           'class_teacher')
        ))
      )
  end;
$$;
revoke execute on function public.holds_ability(uuid, text) from public, anon, authenticated, service_role;
comment on function public.holds_ability(uuid, text) is
  'Whether the signed-in person holds a permission code anywhere in a school by their own place in it: their kind, a given ability, a department or a responsibility, and not taken away school-wide; setup.manage and staff.manage for the admin. has_ability() before #1025.';

create or replace function public.has_ability(s uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.holds_ability(s, p_code)
    or (public.admin_holds(p_code)
        and exists (select 1 from public.my_staffing() me where me.school_id = s and me.is_admin));
$$;
revoke execute on function public.has_ability(uuid, text) from public, anon;
grant execute on function public.has_ability(uuid, text) to authenticated;
comment on function public.has_ability(uuid, text) is
  'Whether the signed-in person holds a permission code anywhere in a school: by their own place in it (holds_ability()), or as the school''s admin for a code admin_holds() lists. #64, #1025.';

-- The codes of my_codes() the person holds by their own place in the school,
-- leaving out those they hold only as the admin: what they are asked to do,
-- for "Waiting for you". For anyone but the admin it is my_codes() itself.
create or replace function public.my_own_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(public.my_codes(s)) with ordinality as t(c, ord)
  where public.holds_ability(s, c);
$$;
revoke execute on function public.my_own_codes(uuid) from public, anon;
grant execute on function public.my_own_codes(uuid) to authenticated;
comment on function public.my_own_codes(uuid) is
  'The permission codes the signed-in person holds in a school by their own place in it, in my_codes() order: my_codes() less what they hold only as the admin (admin_holds()). For the waiting list, which stays the person''s own (#1025).';

-- sections_in_scope() of 20261003230000, unchanged, with one more way in
-- added beside it: the admin reaches every Section of their school for a
-- code admin_holds() lists, and nothing taken away from anyone touches it.
-- Beside it, not inside it: an "or" in the old query's filter makes its
-- estimated cost cross Postgres's JIT threshold, and compiling on every call
-- made each read of attendance or marks half a second slower.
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
            where r.school_id = sec.school_id and r.code = 'class_teacher' and r.section_id = sec.id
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
               or (r.code = 'class_teacher' and r.section_id = sec.id))
      ))
    )
  union
  select sec.id
  from public.sections sec
  join public.my_staffing() adm on adm.school_id = sec.school_id
  where adm.is_admin and public.admin_holds(p_code);
$$;
revoke execute on function public.sections_in_scope(text) from public, anon;
grant execute on function public.sections_in_scope(text) to authenticated;
comment on function public.sections_in_scope(text) is
  'The Sections, in every school the signed-in person works at, within their reach for a permission code: every Section of the admin''s school for a code admin_holds() lists; otherwise taken-away abilities first, then given ones, then the kind''s ticks and reach (limited to an in-charge''s Classes), then responsibilities. #64, #1025.';

-- children_in_scope() of 20261003230000, unchanged, with the same way in
-- beside it: the admin reaches every child of their school for a code
-- admin_holds() lists.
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
            where r.school_id = kid.school_id and r.code = 'class_teacher'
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
               or (r.code = 'class_teacher' and r.section_id = kid.section_id))
      ))
    )
  union
  select stu.id
  from public.students stu
  join public.my_staffing() adm on adm.school_id = stu.school_id
  where adm.is_admin and public.admin_holds(p_code);
$$;
revoke execute on function public.children_in_scope(text) from public, anon;
grant execute on function public.children_in_scope(text) to authenticated;
comment on function public.children_in_scope(text) is
  'The children, in every school the signed-in person works at, within their reach for a permission code, judged on each child''s place in a Section today (the same order as sections_in_scope): every child of the admin''s school for a code admin_holds() lists. #64, #1025.';

-- Rahat's ten defaults, the same as DEFAULT_KINDS in lib/permissions/
-- catalogue.ts, as 20261115220000 left them but for the Admin's
-- description, which said the admin "changes no child's" and now says the
-- admin admits children. Callable by no one: it runs from the schools
-- trigger.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up, manages staff and admits children. Sees every record.',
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

-- Every school's Admin kind says the same. The Admin kind cannot be changed
-- on the Kinds screen, so its description is still Rahat's own; the check
-- on the old words leaves anything else alone.
update public.staff_kinds k
   set description = 'The school''s control centre in Rahat: sets the school up, manages staff and admits children. Sees every record.'
 where k.built_in_key = 'admin'
   and k.description = 'The school''s control centre in Rahat: sets the school up and manages staff. Sees every record, and changes no child''s.';
