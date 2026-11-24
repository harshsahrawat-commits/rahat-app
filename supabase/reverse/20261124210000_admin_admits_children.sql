-- Reverse of migration 20261124210000_admin_admits_children.sql: the school's
-- admin again holds only setting the school up and managing its staff, and
-- no longer passes the checks of "admit children" (#1025).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the migration adds no table and no column.
-- Children the admin admitted, leavings the admin recorded and the rest of
-- the admissions work the admin did while it was applied stay as they are,
-- ordinary rows. It drops my_own_codes(), which the app's "Waiting for you"
-- reads for the admin (app/[school]/waiting.ts, through ownCodes() in
-- lib/school/staff-actor.ts): revert that app change before running this,
-- or the admin's waiting list cannot load.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other.

set lock_timeout = '10s';

-- has_ability(), sections_in_scope() and children_in_scope() as
-- 20261003230000 left them.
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
    );
$$;
revoke execute on function public.sections_in_scope(text) from public, anon;
grant execute on function public.sections_in_scope(text) to authenticated;
comment on function public.sections_in_scope(text) is
  'The Sections, in every school the signed-in person works at, within their reach for a permission code: taken-away abilities first, then given ones, then the kind''s ticks and reach (limited to an in-charge''s Classes), then responsibilities. #64.';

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
    );
$$;
revoke execute on function public.children_in_scope(text) from public, anon;
grant execute on function public.children_in_scope(text) to authenticated;
comment on function public.children_in_scope(text) is
  'The children, in every school the signed-in person works at, within their reach for a permission code, judged on each child''s place in a Section today (the same order as sections_in_scope). #64.';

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
                           'class_teacher')
        ))
      )
  end;
$$;
revoke execute on function public.has_ability(uuid, text) from public, anon;
grant execute on function public.has_ability(uuid, text) to authenticated;
comment on function public.has_ability(uuid, text) is
  'Whether the signed-in person holds a permission code anywhere in a school: by their kind, a given ability or a responsibility, and not taken away school-wide. #64.';

-- seed_default_staff_kinds() as 20261115220000 left it, and every school's
-- Admin kind with its old description.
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

update public.staff_kinds k
   set description = 'The school''s control centre in Rahat: sets the school up and manages staff. Sees every record, and changes no child''s.'
 where k.built_in_key = 'admin'
   and k.description = 'The school''s control centre in Rahat: sets the school up, manages staff and admits children. Sees every record.';

drop function public.my_own_codes(uuid);
drop function public.holds_ability(uuid, text);
drop function public.admin_holds(text);
