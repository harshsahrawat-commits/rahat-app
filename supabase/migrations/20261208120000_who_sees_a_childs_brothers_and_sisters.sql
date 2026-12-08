-- A child's brothers and sisters at the school are shown to the child's Class
-- teacher, the principal and the admin, and to no other teacher (audit
-- F-013).
--
-- WHY THIS EXISTS. remark_child_siblings() (20261030130000) gave every
-- writer of a remark about the child the "About the child" panel's list of
-- brothers and sisters, so Mr Dev, who only teaches Aarav maths, read that
-- Aarav's sister Riya is in 6-B. Harsh decided on 5 December 2026: "a class
-- teacher should be aware of any siblings or relatives any student in her
-- own class might have in the same school. Otherwise subject teachers should
-- not be specifically told about it", and on 8 December 2026: "let the
-- principal also see the siblings". The admin sees everything (audit F-041).
--
-- WHAT IT DOES. remark_child_siblings() answers, besides needing the remark
-- writer's reach as before, only for someone who is the child's Class teacher
-- today (children_i_class_teach(), which ends with her post), the school's
-- principal (staff role principal) or its admin, while still on the staff
-- (my_staffing()). Everyone else, a subject teacher and the counsellor
-- included, gets no rows, and the panel shows no brothers and sisters.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The function keeps its name, inputs
-- and columns; the deployed panel already shows nothing when it answers no
-- rows.
--
-- The reverse is supabase/reverse/20261208120000_who_sees_a_childs_brothers_and_sisters.sql.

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
