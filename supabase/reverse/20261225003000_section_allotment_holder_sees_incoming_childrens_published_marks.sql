-- Reverse of 20261225003000_section_allotment_holder_sees_incoming_childrens_published_marks.sql:
-- puts sections_in_scope() and children_in_scope() back as 20261124210000
-- left them, so whoever holds Section allotment sees no published mark of
-- the children coming up to their list unless they reach them another way,
-- and drops the two inner helpers. Nothing was written by it.

set lock_timeout = '10s';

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

drop function if exists public.next_year_incoming_sections();
drop function if exists public.next_year_incoming_children();
