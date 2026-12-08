-- Reverse of 20261208200000_a_brother_or_sister_who_left_shows_when_and_why.sql:
-- remark_child_siblings() is put back as 20261208120000 made it, answering
-- only the name and the Class, so a brother or sister who has left is
-- listed again with no Class and no reason, and child_recorded_last_day()
-- gets its earlier comment back. Nothing is lost: the migration stored
-- nothing.

set lock_timeout = '10s';

drop function public.remark_child_siblings(uuid);

create function public.remark_child_siblings(p_student uuid)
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
    and (
      p_student in (select public.children_i_class_teach())
      or exists (
        select 1 from public.my_staffing() me
        join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
        where me.school_id = mine.school_id and (me.is_admin or st.role = 'principal')
      )
    )
  order by sib.full_name;
$$;
revoke execute on function public.remark_child_siblings(uuid) from public, anon;
grant execute on function public.remark_child_siblings(uuid) to authenticated;
comment on function public.remark_child_siblings(uuid) is
  'For the "About the child" panel of a remark writer (remarks.write reaches the child) who is the child''s Class teacher today, the school''s principal or its admin (audit F-013): the other children of the school who share a parent with the child, by name and current Class. Nothing for a subject teacher or anyone else, and nothing else about them.';

comment on function public.child_recorded_last_day(uuid, uuid) is
  'The last day the office recorded for a child at a school: his newest admission''s left_on while he holds no open admission, never one entered in error; empty when he has not left. A family''s notice does not count. Called only by the family functions (the leaving plan, L10a).';
