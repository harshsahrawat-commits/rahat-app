-- What the admin took away for one Section or Class stays taken away once
-- the child has left the school (#1712).
--
-- WHY THIS EXISTS. children_in_scope() judged a child by the Section they sit
-- in today. A child who has left sits in none, so nothing taken away for
-- their old Section counted any more: a counsellor closed out of 4-B's
-- health read Diya's again the day after her last day. Only what was taken
-- away now looks back to the last Section the child sat in (a place entered
-- by mistake never stood and is skipped). What gives access is judged on
-- today's place as before, so nobody gains anything.
--
-- The function is 20261225003000's (lane 2's piece M, which goes in first),
-- with that one change.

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
    select stu.id, stu.school_id, me.codes, me.reach, place.section_id, place.class_level_id,
      -- What was taken away is judged on today's place, or on the last one for a child who has none.
      coalesce(place.section_id, sat.section_id) as closed_section_id,
      coalesce(place.class_level_id, sat.class_level_id) as closed_class_level_id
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
    left join lateral (
      select e.section_id, sec.class_level_id
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      where place.section_id is null
        and e.student_id = stu.id and e.school_id = stu.school_id
        and e.status <> 'entered_in_error'
        and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
      order by e.valid_from desc, e.valid_to desc
      limit 1
    ) as sat on true
  )
  select kid.id
  from kid
  where not exists (
      select 1 from abil a
      where a.school_id = kid.school_id and not a.given
        and (a.scope = 'school' or kid.closed_class_level_id = any(a.class_level_ids) or a.section_id = kid.closed_section_id)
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
  where adm.is_admin and public.admin_holds(p_code)
  union
  select inc.student_id
  from public.next_year_incoming_children() inc
  where p_code = 'marks.see_published'
    and not exists (
      select 1 from abil a
      where a.school_id = inc.school_id and not a.given
        and (a.scope = 'school' or inc.class_level_id = any(a.class_level_ids) or a.section_id = inc.section_id)
    );
$$;
revoke execute on function public.children_in_scope(text) from public, anon;
grant execute on function public.children_in_scope(text) to authenticated;
comment on function public.children_in_scope(text) is
  'The children, in every school the signed-in person works at, within their reach for a permission code, judged on each child''s place in a Section today (the same order as sections_in_scope): every child of the admin''s school for a code admin_holds() lists; for published marks, the children coming up to whoever arranges their list for next year (next_year_incoming_children()). What was taken away for a Section or Class still counts on a child with no place today, by the last Section they sat in. #64, #1025, #1712, lane 2.';
