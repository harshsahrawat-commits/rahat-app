-- Reverse of 20261225210000_last_years_class_teacher_job_ends_with_its_year.sql:
-- a job for a Section runs until someone gives it a last day again. The jobs a
-- start had ended are given back first, as reopening their session would;
-- one whose days someone else holds by now keeps its last day.

set lock_timeout = '10s';

drop trigger academic_sessions_end_moves_section_jobs on public.academic_sessions;
drop trigger schools_session_ends_section_jobs on public.schools;
drop trigger responsibility_assignments_ends_with_session on public.responsibility_assignments;

select public.section_jobs_back(s.id, '-infinity'::date) from public.schools s;

-- children_i_admit() as 20261223115000 left it.
create or replace function public.children_i_admit()
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities('pupils.admit')),
  resp as (select * from public.my_responsibilities()),
  my_groups as (select public.groups_i_teach() as id),
  -- The Sections whose session has not ended. A Class teacher post and a
  -- permission given for one Section are often given no last day, and the Class
  -- goes on when the Section does not, so past that day neither brings a child
  -- but one of that very Section who is still admitted.
  live as (
    select sec.id, sec.school_id, sec.class_level_id
      from public.sections sec
      join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
     where (now() at time zone 'Asia/Kolkata')::date <= ses.ends_on
  ),
  -- The Classes of the Sections they are Class teacher of, or teach.
  my_classes as (
    select l.school_id, l.class_level_id
      from live l
     where l.id in (select x.section_id from resp x where x.code = 'class_teacher')
        or l.id in (select gs.section_id from public.teaching_group_sections gs
                     where gs.teaching_group_id in (select g.id from my_groups g))
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as day),
  placed as (
    select distinct e.student_id
      from public.enrollments e
      join me on me.school_id = e.school_id
     cross join today
     where e.valid_from <= today.day and (e.valid_to is null or e.valid_to >= today.day)
  ),
  -- Every other child, with the stay at the school that says where they
  -- belong: the open or newest one, one entered in error only when there is
  -- no other.
  rest as (
    select stu.id, stu.school_id, me.codes, me.reach, me.is_admin, place.section_id, place.on_day, adm.left_on,
           coalesce(place.class_level_id, adm.class_level_id) as class_level_id
      from public.students stu
      join me on me.school_id = stu.school_id
     cross join today
      left join lateral (
        select a.id, a.class_level_id, a.left_on
          from public.student_admissions a
         where a.student_id = stu.id and a.school_id = stu.school_id
         order by (a.entered_in_error_at is not null), a.admitted_on desc, a.id
         limit 1
      ) adm on true
      left join lateral (
        select e.section_id, sec.class_level_id,
               case when e.valid_from <= today.day then e.valid_to else e.valid_from end as on_day
          from public.enrollments e
          join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
         where e.admission_id = adm.id and e.school_id = stu.school_id
         -- The last Section they sat in; before their first day, the first
         -- one they are to join.
         order by (e.status = 'entered_in_error'), (e.valid_from > today.day),
                  case when e.valid_from <= today.day then e.valid_from end desc, e.valid_from
         limit 1
      ) place on true
     where stu.id not in (select p.student_id from placed p)
  )
  -- In a Section today: the rule every other permission follows.
  select c.id from public.children_in_scope('pupils.admit') as c(id)
   where c.id in (select p.student_id from placed p)
  union all
  select r.id from rest r
   where r.is_admin
      or case
           when r.class_level_id is not null then
             not exists (
               select 1 from abil a
                where a.school_id = r.school_id and not a.given
                  and (a.scope = 'school' or r.class_level_id = any(a.class_level_ids) or a.section_id = r.section_id))
             and (
               exists (
                 select 1 from abil a
                  where a.school_id = r.school_id and a.given
                    and (a.scope = 'school' or r.class_level_id = any(a.class_level_ids)
                         -- Given for one Section: the child's own, also past its session while the
                         -- child is still admitted (a leaving of 31 March is typed in April, and
                         -- withdraw_student() ends the place before the admission), or, for a child
                         -- with none yet, one of their Class, where they may still be placed.
                         or (a.section_id = r.section_id and r.left_on is null)
                         or exists (
                           select 1 from live l
                            where l.id = a.section_id and l.school_id = r.school_id
                              and (l.id = r.section_id
                                   or (r.section_id is null and l.class_level_id = r.class_level_id)))))
               or ('pupils.admit' = any(r.codes) and (
                 (r.reach = 'school' and not exists (
                   select 1 from resp x where x.school_id = r.school_id and x.code = 'in_charge'))
                 or exists (
                   select 1 from resp x
                    where x.school_id = r.school_id and x.code = 'in_charge'
                      and (x.class_level_ids is null or r.class_level_id = any(x.class_level_ids)))
                 or (r.reach = 'own' and case
                   when r.section_id is null then exists (
                     select 1 from my_classes c where c.school_id = r.school_id and c.class_level_id = r.class_level_id)
                   else exists (
                       select 1 from resp x
                        where x.school_id = r.school_id and x.code = 'class_teacher' and x.section_id = r.section_id
                          and (r.left_on is null or x.section_id in (select l.id from live l)))
                     or exists (
                       select 1 from public.subject_enrollments se
                        where se.student_id = r.id and se.school_id = r.school_id and se.status = 'active'
                          and se.teaching_group_id in (select g.id from my_groups g)
                          -- For a child still to join a Section, a group of that Section: an old place
                          -- can stay open. One who sat here may have kept a group of an earlier Section.
                          and (r.on_day <= (select t.day from today t)
                               or exists (select 1 from public.teaching_group_sections gs
                                           where gs.teaching_group_id = se.teaching_group_id and gs.section_id = r.section_id))
                          and (r.on_day between se.valid_from and coalesce(se.valid_to, r.on_day)
                               -- While the child is still admitted, one still open counts whatever its first
                               -- day: withdraw_student() ends the Section's place before the admission.
                               or (se.valid_to is null and r.left_on is null)))
                 end)
               ))
             )
           else r.school_id in (select public.schools_i_hold('pupils.admit'))
         end;
$$;
comment on function public.children_i_admit() is
  'The children the signed-in person admits (pupils.admit), at every school they work at: the admin all of them, anyone else by the Section the child sits in today, else the last one of their newest stay at the school, else the one they are to join, else the Class they were admitted to; a child with none of these, by whoever admits children at all. The table rules and the functions that record a child as left, take an admission back, type an APAAR ID or PEN and send a transfer package ask it (#1814).';

drop function public.session_end_moves_section_jobs();
drop function public.session_change_ends_section_jobs();
drop function public.responsibility_ends_with_session();
drop function public.section_jobs_back(uuid, date);
drop function public.section_job_own_last_day(uuid, date);
drop table public.section_jobs_ended_by_session;
