-- Reverse of 20261225130000_an_ability_taken_away_is_gone_for_a_teaching_group.sql:
-- puts notice_audiences() back as 20261223095000 left it, meeting_audiences()
-- as 20261107150000 left it, remark_child_results() as 20261030130000 left it,
-- groups_i_see_published() and the four rules on marks as 20261003180000 left
-- them, result_sections_i_see() as 20261030220000 left it, and
-- blank_marks_i_see() and test_blanks() as 20261223045000 left them, then drops
-- the four functions that say for whom an ability was taken away. No row changes:
-- a notice already sent and a mark already entered stay as they are.

set lock_timeout = '10s';

create or replace function public.notice_audiences(s uuid)
returns table (audience text, target_id uuid, label text, sort_order integer)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  cur as (
    select sec.id, sec.class_level_id, sec.name, cl.name as class_name, cl.short_name, cl.sort_order
    from public.sections sec
    join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where sec.school_id = s
  ),
  mine as (select public.notice_sections(s) as id),
  -- A Class is offered to whoever reaches it as a Class (the whole school, an
  -- in-charge of it, an ability given for it) and every one of its Sections:
  -- a Class teacher of a Class's only Section is offered the Section alone.
  my_classes as (
    select cur.class_level_id, min(cur.class_name) as class_name, min(cur.sort_order) as sort_order
    from cur left join mine on mine.id = cur.id
    where public.notice_whole_school(s)
       or exists (
         select 1 from public.my_responsibilities() r
         where r.school_id = s and r.code = 'in_charge'
           and (r.class_level_ids is null or cur.class_level_id = any(r.class_level_ids))
       )
       or exists (
         select 1 from public.my_abilities('notices.send') a
         where a.school_id = s and a.given
           and (a.scope = 'school' or cur.class_level_id = any(a.class_level_ids))
       )
    group by cur.class_level_id
    having bool_and(mine.id is not null)
  ),
  groups as (
    select g.id, g.name, subj.name as subject_name,
           string_agg(public.section_label(cur.class_name, cur.short_name, cur.name), ', '
                      order by cur.sort_order, cur.name) as sections,
           min(cur.sort_order) as sort_order,
           bool_and(mine.id is not null) as all_mine
    from public.teaching_groups g
    join public.schools sch on sch.id = g.school_id and sch.current_session_id = g.session_id
    join public.subjects subj on subj.id = g.subject_id and subj.school_id = g.school_id
    join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
    join cur on cur.id = gs.section_id
    left join mine on mine.id = gs.section_id
    cross join today
    where g.school_id = s and (g.closed_on is null or g.closed_on >= today.d)
    group by g.id, g.name, subj.name
  ),
  sends as (select public.has_ability(s, 'notices.send') as yes),
  -- The Sections whose families the school has taken "Send notices to
  -- parents" away from the person for.
  taken as (
    select cur.id from cur
     where exists (
       select 1 from public.my_abilities('notices.send') a
       where a.school_id = s and not a.given
         and (a.scope = 'school' or cur.class_level_id = any(a.class_level_ids) or a.section_id = cur.id)
     )
  ),
  leads as (select public.notice_leads_all_staff(s) as yes),
  in_charge as (
    select r.class_level_ids from public.my_responsibilities() r
    where r.school_id = s and r.code = 'in_charge'
  ),
  subject_lead as (
    select r.subject_id from public.my_responsibilities() r
    where r.school_id = s and r.code in ('head_of_department', 'subject_coordinator') and r.subject_id is not null
  ),
  -- The departments whose head the person is today: a place and a headship
  -- that both cover today (head_from to head_to, 20261121120000), as
  -- School set-up › Departments names them.
  dept_head as (
    select m.department_id from public.department_members m cross join today
    where m.school_id = s and m.staff_id = public.my_staff_id(s)
      and m.valid_from <= today.d and (m.valid_to is null or m.valid_to >= today.d)
      and m.is_head and m.head_from <= today.d and (m.head_to is null or m.head_to >= today.d)
  )
  select 'school', null::uuid, 'Parents of the whole school', 0
   where public.notice_whole_school(s)
  union all
  select 'classes', c.class_level_id, c.class_name, c.sort_order from my_classes c
  union all
  select 'section', cur.id, public.section_label(cur.class_name, cur.short_name, cur.name), cur.sort_order
    from cur join mine on mine.id = cur.id
  union all
  select 'group', g.id, coalesce(g.name, g.subject_name || ', ' || g.sections), g.sort_order
    from groups g
   where g.all_mine
      or ((select yes from sends) and g.id in (select public.groups_i_teach()))
  union all
  -- A house, a club or a team with a child in it today (closing one ends every
  -- place in it): every one for whoever writes to the whole school, and to the
  -- teacher in charge the ones she leads, unless a child in it is of a Section
  -- she may not write to. Houses first, then clubs, then teams. One that shares
  -- its name with a running one of another kind says its kind, "Football (team)".
  select 'student_group', sg.id,
         sg.name || case when exists (
           select 1 from public.student_groups o
            where o.school_id = s and o.id <> sg.id and o.closed_on is null and lower(o.name) = lower(sg.name)
         ) then ' (' || sg.kind || ')' else '' end,
         case sg.kind when 'house' then 0 when 'club' then 1 else 2 end
    from public.student_groups sg
    cross join today
    cross join lateral public.audience_children(s, 'student_group', array[sg.id]) as c(id)
   where sg.school_id = s
     and ((select public.notice_whole_school(s))
          or ((select yes from sends) and sg.id in (select public.student_groups_i_lead())))
   group by sg.id
  having not bool_or(exists (
           select 1 from public.enrollments e
            where e.school_id = s and e.student_id = c.id and e.section_id in (select id from taken)
              and e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
         ))
  union all
  select 'staff', null::uuid, 'All staff', 0 where (select yes from leads)
  union all
  select distinct on (cur.class_level_id) 'staff_classes', cur.class_level_id, cur.class_name, cur.sort_order
    from cur
   where (select yes from leads)
      or exists (
        select 1 from in_charge ic
        where ic.class_level_ids is null or cur.class_level_id = any(ic.class_level_ids)
      )
  union all
  select 'staff_subject', subj.id, subj.name, 0
    from public.subjects subj
   where subj.school_id = s and subj.archived_at is null
     and ((select yes from leads) or subj.id in (select subject_id from subject_lead))
  union all
  -- A department, switched on and with someone in it on Rahat today besides
  -- the person (department_people_today()), for whoever leads all staff and
  -- for its own head.
  select 'staff_department', d.id, d.name, d.sort_order::integer
    from public.departments d
   where d.school_id = s and d.is_on
     and ((select yes from leads) or d.id in (select department_id from dept_head))
     and exists (
       select 1 from public.department_people_today(s, d.id) as p(id)
        where p.id is distinct from public.my_staff_id(s)
     )
  order by 1, 4, 3;
$$;
revoke execute on function public.notice_audiences(uuid) from public, anon;
grant execute on function public.notice_audiences(uuid) to authenticated;
comment on function public.notice_audiences(uuid) is
  'Every audience the signed-in person may write a notice to in a school, with its words and order: the parents of the whole school, a Class, a Section or a teaching group (by notices.send and its reach; a Section they only teach a group in is not theirs, #326), the parents of a running house, club or team with a child in it today (for whoever writes to the whole school, and with notices.send for the teacher in charge of it), and the staff along the 19 October 2026 lines (all staff for the admin and the Principal kind; the teachers of a Class for them and for an in-charge of that Class; the teachers of a subject for them and for its head of department or coordinator; a department, switched on with someone in it on Rahat besides them, for them and for its head). One child''s parents are checked by send_notice().';

create or replace function public.meeting_audiences(s uuid)
returns table (audience text, target_id uuid, label text, sort_order integer)
language sql stable security definer set search_path = '' as $$
  with cur as (
    select distinct cl.id, cl.name, cl.sort_order
      from public.sections sec
      join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
      join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
     where sec.school_id = s
  )
  select a.audience, a.target_id, a.label, a.sort_order
    from public.notice_audiences(s) a
   where public.is_school_staff(s) and a.audience in ('school', 'classes', 'section', 'group')
  union all
  select 'staff', null::uuid, 'All staff', 0 where public.is_school_staff(s)
  union all
  select 'staff_classes', cur.id, cur.name, cur.sort_order from cur where public.is_school_staff(s)
  union all
  select 'staff_subject', subj.id, subj.name, 0
    from public.subjects subj
   where subj.school_id = s and subj.archived_at is null and public.is_school_staff(s)
  order by 1, 4, 3;
$$;
revoke execute on function public.meeting_audiences(uuid) from public, anon;
grant execute on function public.meeting_audiences(uuid) to authenticated;
comment on function public.meeting_audiences(uuid) is
  'Every group the signed-in member of staff may invite to a meeting in a school, with its words and order: the families of the whole school, a Class, a Section or a teaching group exactly as notice_audiences() offers them, and all staff, the teachers of each current Class and of each subject.';

create or replace function public.remark_child_results(p_student uuid)
returns table (
  test_id uuid,
  test_name text,
  subject text,
  conducted_on date,
  max_marks numeric,
  obtained_marks numeric,
  status text,
  session_name text,
  term_name text
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, sub.name, a.conducted_on, a.max_marks, mk.obtained_marks, mk.status,
         ses.name, t.name
  from public.marks mk
  join public.assessments a on a.id = mk.assessment_id and a.school_id = mk.school_id
  join public.teaching_groups g on g.id = a.teaching_group_id and g.school_id = a.school_id
  join public.subjects sub on sub.id = g.subject_id and sub.school_id = g.school_id
  join public.academic_sessions ses on ses.id = a.session_id and ses.school_id = a.school_id
  left join public.session_terms t on t.id = a.term_id and t.school_id = a.school_id
  where mk.student_id = p_student
    and p_student in (select public.children_in_scope('remarks.write'))
    and a.published_at is not null
    and a.archived_at is null
    and (
      p_student in (select public.children_in_scope('marks.see_published'))
      or g.subject_id in (
        select tg.subject_id
        from public.subject_enrollments se
        join public.teaching_groups tg on tg.id = se.teaching_group_id and tg.school_id = se.school_id
        where se.school_id = mk.school_id
          and se.student_id = p_student
          and se.teaching_group_id in (select public.groups_i_teach())
          and se.status = 'active'
          and se.valid_from <= (now() at time zone 'Asia/Kolkata')::date
          and (se.valid_to is null or se.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
      )
    )
  order by ses.starts_on desc nulls last, a.conducted_on desc nulls last, sub.name, a.name;
$$;
revoke execute on function public.remark_child_results(uuid) from public, anon;
grant execute on function public.remark_child_results(uuid) to authenticated;
comment on function public.remark_child_results(uuid) is
  'For the writer of a remark (remarks.write reaches the child): the child''s published results, in every session, in the subjects the writer teaches the child today, or in every subject for staff who already see the child''s published results; for the "About the child" panel.';

alter policy marks_read on public.marks using (
  assessment_id in (select public.tests_i_mark())
  or assessment_id in (select public.published_tests_i_see_whole())
  or (student_id in (select public.children_in_scope('marks.see_published'))
    and assessment_id in (select public.tests_published()))
);
alter policy marks_insert on public.marks with check (assessment_id in (select public.tests_i_mark()));
alter policy marks_update on public.marks
  using (assessment_id in (select public.tests_i_mark()))
  with check (assessment_id in (select public.tests_i_mark()));
alter policy marks_delete on public.marks using (assessment_id in (select public.tests_i_mark()));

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
comment on function public.groups_i_see_published() is
  'The teaching groups whose published tests the signed-in person sees: as admin or examination in-charge, by subject as head of department or subject coordinator, or through a Section within their reach for marks.see_published. #64.';

create or replace function public.result_sections_i_see(p_school_id uuid)
returns setof uuid
language sql stable set search_path = '' as $$
  select distinct gs.section_id
  from public.teaching_group_sections gs
  join public.academic_sessions ses on ses.id = gs.session_id and ses.school_id = gs.school_id
  where gs.school_id = p_school_id
    and ses.starts_on <= (now() at time zone 'Asia/Kolkata')::date
    and ses.ends_on >= (now() at time zone 'Asia/Kolkata')::date
    and gs.teaching_group_id in (select public.groups_i_see_published());
$$;
comment on function public.result_sections_i_see(uuid) is
  'The Sections of the school''s session that includes today whose published results the signed-in person sees: those that a group of groups_i_see_published() draws on. The Marks page''s list of Sections. #442.';

create or replace function public.blank_marks_i_see(p_students uuid[])
returns table (test_id uuid, student_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, se.student_id
  from public.assessments a
  join public.subject_enrollments se
    on se.teaching_group_id = a.teaching_group_id
   and se.school_id = a.school_id
   and se.status = 'active'
   and a.conducted_on between se.valid_from and coalesce(se.valid_to, a.conducted_on)
  where se.student_id = any(p_students)
    and a.published_at is not null
    and a.archived_at is null
    and not exists (
      select 1 from public.marks mk
      where mk.assessment_id = a.id
        and mk.student_id = se.student_id
        and (mk.status = 'absent' or mk.obtained_marks is not null)
    )
    -- A test the person reads (assessments_read) ...
    and (
      a.teaching_group_id in (select public.groups_i_may_mark())
      or a.teaching_group_id in (select public.groups_i_see_published())
    )
    -- ... and this child's mark in it (marks_read), so a blank is never told
    -- apart from a mark the person may not see.
    and (
      a.id in (select public.tests_i_mark())
      or a.id in (select public.published_tests_i_see_whole())
      or se.student_id in (select public.children_in_scope('marks.see_published'))
    );
$$;
comment on function public.blank_marks_i_see(uuid[]) is
  'The published tests each named child was in the group of on the test''s day and has neither a mark nor absent in (a blank, Harsh, 22 December 2026, audit F-268), only where the person reads the test and that child''s mark in it; staff screens show them as "No mark yet".';
revoke execute on function public.blank_marks_i_see(uuid[]) from public, anon;
grant execute on function public.blank_marks_i_see(uuid[]) to authenticated;

create or replace function public.test_blanks(p_test uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.assessments a
  join public.subject_enrollments se
    on se.teaching_group_id = a.teaching_group_id
   and se.school_id = a.school_id
   and se.status = 'active'
   and a.conducted_on between se.valid_from and coalesce(se.valid_to, a.conducted_on)
  where a.id = p_test
    -- Only whoever may publish it (the group's teachers who enter marks; the
    -- admin enters none, audit F-028): anyone else is told nothing, as if the
    -- test had no blank.
    and a.id in (select public.tests_i_mark())
    and not exists (
      select 1 from public.marks mk
      where mk.assessment_id = a.id
        and mk.school_id = a.school_id
        and mk.student_id = se.student_id
        and (mk.status = 'absent' or mk.obtained_marks is not null)
    );
$$;
comment on function public.test_blanks(uuid) is
  'How many children of the test''s group, on the test''s day, have neither a mark nor absent (the same children blank_marks_i_see shows once it is published), for whoever may publish the test (tests_i_mark); 0 for anyone else. The Publish action asks it just before publishing, so "N children have no mark. Publish anyway?" carries the database''s number (Harsh, 22 December 2026, audit F-268, pick b).';
revoke execute on function public.test_blanks(uuid) from public, anon;
grant execute on function public.test_blanks(uuid) to authenticated;

create or replace function public.child_homework(stu uuid)
returns table (
  homework_id uuid,
  subject text,
  body text,
  due_on date,
  set_by_name text,
  set_at timestamptz,
  changed_at timestamptz,
  files jsonb,
  not_done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select h.homework_id, h.subject, h.body, h.due_on, h.set_by_name, h.set_at, h.changed_at, h.files, h.not_done_at
    from public.students s
    cross join lateral public.homework_for_child(s.school_id, s.id) h
   where s.id = stu
     and (h.teaching_group_id in (select public.groups_i_set_homework())
          -- A class drawn from 4-A and 4-B is among those 4-A's Class teacher
          -- sees, through 4-A. So the child must be within her reach too, or
          -- the person reads the whole class: as marks_read asks of a mark.
          or (h.teaching_group_id in (select public.groups_i_see_published())
              and (s.id in (select public.children_in_scope('marks.see_published'))
                   or exists (
                     select 1 from public.my_responsibilities() r
                       join public.teaching_groups g on g.id = h.teaching_group_id and g.school_id = r.school_id
                      where r.code = 'examination_in_charge'
                         or (r.code in ('head_of_department', 'subject_coordinator') and r.subject_id = g.subject_id)))))
   order by h.due_on, h.subject, h.set_at, h.homework_id;
$$;
revoke execute on function public.child_homework(uuid) from public, anon, service_role;
grant execute on function public.child_homework(uuid) to authenticated;
comment on function public.child_homework(uuid) is
  'A child''s homework as his family reads it, for his page on the staff side: only of the classes the signed-in member of staff sets homework for, and of those whose published marks they see, there only of a child whose marks they see too (as marks_read decides). 20261223110000.';

drop function public.test_children_closed_to_me(uuid);
drop function public.children_closed_to_me_among(text, uuid[]);
drop function public.children_closed_to_me(text);
drop function public.sections_closed_to_me(text);

reset lock_timeout;
