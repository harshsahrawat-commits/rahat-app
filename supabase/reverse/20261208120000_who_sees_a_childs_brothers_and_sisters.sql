-- Reverse of 20261208120000_who_sees_a_childs_brothers_and_sisters.sql:
-- remark_child_siblings() is put back as 20261030130000 made it, so every
-- writer of a remark about the child sees the child's brothers and sisters
-- again. Nothing is lost: the migration stored nothing.

set lock_timeout = '10s';

create or replace function public.remark_child_siblings(p_student uuid)
returns table (
  full_name text,
  class_label text
)
language sql stable security definer set search_path = '' as $$
  select distinct sib.full_name, cur.label
  from public.student_guardians mine
  join public.student_guardians sg
    on sg.guardian_id = mine.guardian_id and sg.school_id = mine.school_id
   and sg.student_id <> mine.student_id and sg.denied_at is null
  join public.students sib on sib.id = sg.student_id and sib.school_id = sg.school_id
  join public.schools sch on sch.id = sib.school_id
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = sib.id and e.school_id = sib.school_id
      and e.session_id = sch.current_session_id and e.valid_to is null
    limit 1
  ) cur on true
  where mine.student_id = p_student
    and mine.denied_at is null
    and sib.archived_at is null
    and p_student in (select public.children_in_scope('remarks.write'))
  order by sib.full_name;
$$;
revoke execute on function public.remark_child_siblings(uuid) from public, anon;
grant execute on function public.remark_child_siblings(uuid) to authenticated;
comment on function public.remark_child_siblings(uuid) is
  'For the writer of a remark (remarks.write reaches the child): the other children of the school who share a parent with the child, by name and current Class, for the "About the child" panel. Nothing else about them.';
