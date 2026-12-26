-- Someone given "admit children" for one Class only, or an office clerk who
-- had it taken away for a Class, could still record any child of the school as
-- having left, take the admission back as a mistake, see and email the
-- transfer package, mark the child released in UDISE+ and change the child's
-- APAAR ID and PEN (#1814). Those functions and table rules asked only whether
-- the person admits children somewhere in the school. They now ask it of the
-- child: children_i_admit().
--
-- What stays school-wide, because the child has no Section yet: making the
-- record, the admission and the first place (students_insert,
-- student_admissions_insert, enrollments_insert).
--
-- enrollments_guard() says it mirrors enrollments_update and is left as it is:
-- a row the update rule refuses never reaches the trigger, so the wider test
-- there lets nothing through.
--
-- Each function below is its newest version with only its "who may" lines
-- changed; grants and comments stay. Its reverse is
-- supabase/reverse/20261223115000_leaving_and_ids_only_for_children_you_admit.sql.

set lock_timeout = '10s';

-- ─── §1 the children a person admits ────────────────────────────────────────
-- A child who sits in a Section today is judged as children_in_scope() judges
-- everything else. That function gives a child without a Section to anyone who
-- holds the permission for the whole school, even where it was taken away for
-- the Class they left the day before; and to nobody who holds it for one Class,
-- who could then not send the package of a child they had just recorded. So
-- such a child is judged by where they last sat, else where they are to sit,
-- else the Class they were admitted to. For a kind of staff that reaches only
-- its own children, that means the Class teacher of that Section and whoever
-- teaches a group the child was in on their last day there (the first day, for
-- a place still to come) or, while still
-- admitted, is in now, never the whole Section a group is drawn from; and
-- for a child admitted to a Class with no Section yet, whoever is Class teacher
-- of, or teaches, a Section of that Class. All of this, and a permission given
-- for one Section, lasts only until that Section's session ends; a permission
-- taken away for a Section stays taken away.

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
revoke execute on function public.children_i_admit() from public, anon;
grant execute on function public.children_i_admit() to authenticated;
comment on function public.children_i_admit() is
  'The children the signed-in person admits (pupils.admit), at every school they work at: the admin all of them, anyone else by the Section the child sits in today, else the last one of their newest stay at the school, else the one they are to join, else the Class they were admitted to; a child with none of these, by whoever admits children at all. The table rules and the functions that record a child as left, take an admission back, type an APAAR ID or PEN and send a transfer package ask it (#1814).';

create or replace function public.i_admit_child(p_student uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.children_i_admit() as c(id) where c.id = p_student);
$$;
revoke execute on function public.i_admit_child(uuid) from public, anon;
grant execute on function public.i_admit_child(uuid) to authenticated;
comment on function public.i_admit_child(uuid) is
  'Whether the signed-in person admits this child (children_i_admit()); false for a child who is not there. The child''s page asks it before it offers Record leaving, the APAAR ID and PEN, and the transfer package (#1814).';

-- The families' leaving notices a principal reads are the whole school's, but
-- Waiting for you asks a person only about the children they admit.
create or replace function public.children_i_admit_among(p_students uuid[])
returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.id order by c.id), '{}'::uuid[])
    from public.children_i_admit() as c(id)
   where c.id = any(p_students);
$$;
revoke execute on function public.children_i_admit_among(uuid[]) from public, anon;
grant execute on function public.children_i_admit_among(uuid[]) to authenticated;
comment on function public.children_i_admit_among(uuid[]) is
  'Those of these children the signed-in person admits (children_i_admit()), as one array: which families'' leaving notices are their work in Waiting for you (#1814).';

-- ─── §2 recording a child as left ──────────────────────────────────────────────

-- withdraw_student(): its version of 20261001120000.
create or replace function public.withdraw_student(
  p_student_id uuid,
  p_on date,
  p_reason text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_adm record;
  v_actor uuid;
begin
  select a.id, a.school_id into v_adm
  from public.student_admissions a where a.student_id = p_student_id and a.left_on is null;
  if not found then
    raise exception 'this child is not admitted (child %)', p_student_id
      using errcode = 'check_violation', hint = 'not_admitted';
  end if;
  -- The table rules pass over a row they refuse without a word, so the person
  -- is told here, before anything is written. Rahat's own server has no person
  -- signed in and no table rules, as in student_admissions_guard().
  if (select auth.uid()) is not null and not public.i_admit_child(p_student_id) then
    raise exception 'only whoever admits children for this child''s Class records them as leaving'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if p_on is null or p_reason is null or btrim(p_reason) = '' then
    raise exception 'withdrawing a child needs a date and a reason' using errcode = 'check_violation', hint = 'admission_is_dated';
  end if;
  if exists (
    select 1 from public.enrollments e
    where e.admission_id = v_adm.id and e.valid_to is null and e.valid_from > p_on
  ) then
    raise exception 'the child has a place starting after that day' using errcode = 'check_violation', hint = 'place_after_leaving';
  end if;

  update public.enrollments set valid_to = p_on, status = 'withdrawn'
  where admission_id = v_adm.id and valid_to is null;
  update public.student_admissions set left_on = p_on, leaving_reason = btrim(p_reason) where id = v_adm.id;
  -- Ending the place can take the child out of the person's reach, and the
  -- table rule then passes over this row without a word: nothing is half saved.
  if not found then
    raise exception 'only whoever admits children for this child''s Class records them as leaving'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_adm.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_adm.school_id, v_actor, 'student', p_student_id, 'student.withdrawn',
          jsonb_build_object('admission_id', v_adm.id, 'on', p_on));
end;
$$;

-- end_enrollment(): its version of 20261001120000.
create or replace function public.end_enrollment(
  p_enrollment_id uuid,
  p_on date,
  p_status text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_place record;
  v_actor uuid;
begin
  if p_status is null or p_status not in ('promoted', 'repeated', 'completed', 'withdrawn') then
    raise exception 'a place ends as promoted, repeated, completed or withdrawn' using errcode = 'check_violation', hint = 'place_status';
  end if;
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  if not found or v_place.valid_to is not null then
    raise exception 'only a current place can be ended' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;
  if p_on is null or p_on < v_place.valid_from then
    raise exception 'a place ends on or after its first day' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;

  update public.enrollments set valid_to = p_on, status = p_status where id = p_enrollment_id;
  -- The table rules pass over a row they refuse without a word.
  if not found then
    raise exception 'only whoever places or admits children for this child''s Class ends their place'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_place.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_place.school_id, v_actor, 'enrollment', p_enrollment_id, 'enrollment.ended',
          jsonb_build_object('student_id', v_place.student_id, 'on', p_on, 'status', p_status));
end;
$$;

-- enter_admission_in_error(): its version of 20261120200000.
create or replace function public.enter_admission_in_error(
  p_student_id uuid,
  p_note text default null
) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_days constant integer := 7;
  v_school uuid;
  v_no text;
  v_adm record;
  v_place record;
  v_staff uuid;
  v_note text := nullif(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), '');
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_first_day date;
  v_app record;
  v_back text;
begin
  select s.school_id into v_school from public.students s where s.id = p_student_id;
  -- One answer for a child that is not there and a child the
  -- person does not admit for, so the refusal says nothing of either.
  if v_school is null or not public.i_admit_child(p_student_id) then
    raise exception 'only staff who admit children end an admission as entered in error'
      using errcode = 'insufficient_privilege', hint = 'admission_error_not_allowed';
  end if;
  if v_note is not null and char_length(v_note) > 400 then
    raise exception 'the note is longer than 400 characters'
      using errcode = 'check_violation', hint = 'admission_error_note';
  end if;

  -- Serialise with every other change to this child's admissions and places.
  select s.admission_no into v_no from public.students s where s.id = p_student_id for no key update;
  select a.* into v_adm
  from public.student_admissions a
  where a.student_id = p_student_id and a.left_on is null
  for update;
  if not found then
    raise exception 'this child is not admitted (child %)', p_student_id
      using errcode = 'check_violation', hint = 'not_admitted';
  end if;

  -- A fresh mistake only. A child with an earlier admission, or who has moved
  -- Section, has a history that a withdrawal keeps and this would hide. So
  -- at most one place, and that one open: a child already placed for next
  -- session too (one open place per session, enrollments_open_uq) is refused
  -- the same way, rather than ended in one Section and left in the other.
  if exists (
       select 1 from public.student_admissions a where a.student_id = p_student_id and a.id <> v_adm.id
     )
     or exists (
       select 1 from public.enrollments e where e.student_id = p_student_id and e.valid_to is not null
     )
     or (select count(*) from public.enrollments e where e.student_id = p_student_id) > 1 then
    raise exception 'this child has an earlier admission or more than one place; record them as leaving instead (child %)', p_student_id
      using errcode = 'check_violation', hint = 'admission_error_has_history';
  end if;
  select e.id, e.valid_from, e.section_id into v_place
  from public.enrollments e
  where e.student_id = p_student_id and e.valid_to is null
  for update;
  v_first_day := coalesce(v_place.valid_from, v_adm.admitted_on);
  if v_first_day <= v_today and (v_adm.created_at at time zone 'Asia/Kolkata')::date + c_days < v_today then
    raise exception 'an admission is entered in error within % days, or before the child''s first day (child %)', c_days, p_student_id
      using errcode = 'check_violation', hint = 'admission_error_too_late';
  end if;
  if exists (select 1 from public.attendance a where a.student_id = p_student_id) then
    raise exception 'this child has been marked on a register; record them as leaving instead (child %)', p_student_id
      using errcode = 'check_violation', hint = 'admission_error_has_attendance';
  end if;
  if exists (select 1 from public.marks m where m.student_id = p_student_id) then
    raise exception 'this child has marks; record them as leaving instead (child %)', p_student_id
      using errcode = 'check_violation', hint = 'admission_error_has_marks';
  end if;

  v_staff := public.my_staff_id(v_school);

  -- The place never stood: it ends the day before it began.
  if v_place.id is not null then
    update public.enrollments
    set valid_to = v_place.valid_from - 1, status = 'entered_in_error'
    where id = v_place.id;
  end if;
  -- The subjects the place gave the child never held either. No mark depends
  -- on one (checked above), as when sync_student_subjects() removes a
  -- membership an exemption began before.
  delete from public.subject_enrollments se
  where se.student_id = p_student_id and se.school_id = v_school;

  update public.student_admissions
  set left_on = greatest(admitted_on, coalesce(v_place.valid_from - 1, admitted_on)),
      leaving_reason = 'Entered in error',
      entered_in_error_at = now(),
      entered_in_error_by = v_staff,
      entered_in_error_note = v_note,
      entered_in_error_admission_no = nullif(btrim(v_no), '')
  where id = v_adm.id;

  -- Hidden from the whole school and from the family, and the number is the
  -- school's to give again. students_history keeps what the record held.
  update public.students
  set admission_no = null, archived_at = now()
  where id = p_student_id;

  -- The application that was accepted into it goes back to where it stood.
  select a.id into v_app
  from public.admission_applications a
  where a.student_id = p_student_id and a.school_id = v_school and a.status = 'accepted'
  for update;
  if found then
    select st.from_status into v_back
    from public.admission_application_steps st
    where st.application_id = v_app.id and st.action = 'status' and st.to_status = 'accepted'
    order by st.created_at desc
    limit 1;
    v_back := coalesce(v_back, 'under_review');
    update public.admission_applications
    set status = v_back, student_id = null, updated_at = now()
    where id = v_app.id;
    insert into public.admission_application_steps (school_id, application_id, action, from_status, to_status, note, by_staff_id)
    values (v_school, v_app.id, 'status', 'accepted', v_back,
            'Admission entered in error' || coalesce(': ' || v_note, ''), v_staff);
    -- Ids only, as every application event: the note stays in its history.
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, v_staff, 'admission_application', v_app.id, 'admission_application.status_changed',
            jsonb_build_object('from', 'accepted', 'to', v_back, 'reason', 'entered_in_error', 'student_id', p_student_id));
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_school, v_staff, 'student', p_student_id, 'student.admission_entered_in_error',
          jsonb_build_object('admission_id', v_adm.id, 'enrollment_id', v_place.id, 'section_id', v_place.section_id,
                             'application_id', v_app.id));

  return jsonb_build_object(
    'admission_id', v_adm.id,
    'section_id', v_place.section_id,
    'first_day', v_first_day,
    'application_id', v_app.id,
    'application_status', v_back
  );
end;
$$;

-- child_leaving_stands(): its version of 20261223080000.
create or replace function public.child_leaving_stands(p_school uuid, p_student uuid, p_day date)
returns table (item text, ref uuid, on_day date, title text, group_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or not public.has_ability(p_school, 'pupils.admit') then
    raise exception 'only whoever records a child leaving reads what depends on them'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if p_day is null or not exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = p_school) then
    return;
  end if;
  if not public.i_admit_child(p_student) then
    raise exception 'only whoever records this child leaving reads what depends on them'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;

  -- His groups: each membership still open in the year of the day ends on
  -- his last day (the save ends his place, and the groups with it).
  return query
  select distinct on (se.teaching_group_id) 'group'::text, se.teaching_group_id, null::date, null::text, se.teaching_group_id
    from public.subject_enrollments se
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
   where se.school_id = p_school and se.student_id = p_student and se.status = 'active'
     and se.teaching_group_id is not null and se.valid_to is null
     and p_day between ses.starts_on and ses.ends_on
   order by se.teaching_group_id;

  -- His house, clubs and teams: his place in each ends with his last day too.
  return query
  select distinct on (sg.id) 'student_group'::text, sg.id, null::date, sg.name, null::uuid
    from public.student_group_members m
    join public.student_groups sg on sg.id = m.group_id and sg.school_id = m.school_id
   where m.school_id = p_school and m.student_id = p_student
     and (m.valid_to is null or m.valid_to > p_day)
   order by sg.id;

  -- The tests that would refuse the save: a mark of his in a test of one of
  -- those groups that the ending membership no longer covers (the rule of
  -- subject_enrollments_guard() and left_child_leaves_groups()): held after
  -- the day, or, for a membership that begins after the day and so is
  -- removed, held from its first day or not yet given a date.
  return query
  -- Its name and day only when the person may read the test (assessments_read):
  -- otherwise the group alone, so the list tells nobody more.
  select distinct on (a.id) 'test'::text, a.id,
         case when rd.ok then a.conducted_on end, case when rd.ok then a.name end, a.teaching_group_id
    from public.subject_enrollments se
    join public.assessments a on a.teaching_group_id = se.teaching_group_id and a.school_id = se.school_id
    join public.marks mk on mk.assessment_id = a.id and mk.student_id = p_student
    join public.academic_sessions ses on ses.id = se.session_id and ses.school_id = se.school_id
    cross join lateral (
      select a.teaching_group_id in (select public.groups_i_may_mark())
             or (a.published_at is not null and a.teaching_group_id in (select public.groups_i_see_published())) as ok
    ) rd
   where se.school_id = p_school and se.student_id = p_student and se.status = 'active'
     and se.teaching_group_id is not null and se.valid_to is null
     and p_day between ses.starts_on and ses.ends_on
     and case
           when se.valid_from > p_day and se.source = 'chosen' then
             a.conducted_on >= se.valid_from
             or (a.conducted_on is null and not exists (
                   select 1 from public.subject_enrollments o
                    where o.student_id = p_student and o.teaching_group_id = se.teaching_group_id
                      and o.id <> se.id and o.status = 'active'))
           else
             a.conducted_on > p_day
             and not exists (
               select 1 from public.subject_enrollments o
                where o.student_id = p_student and o.teaching_group_id = se.teaching_group_id
                  and o.id <> se.id and o.status = 'active'
                  and a.conducted_on between o.valid_from and coalesce(o.valid_to, a.conducted_on))
         end
   order by a.id;

  -- Notices still collecting his family's answer after the day: they stay
  -- open. Only those the person may read, so the list tells nobody more.
  return query
  select distinct on (nt.id) 'notice'::text, nt.id, nt.due_on, nt.title, null::uuid
    from public.notice_recipients nr
    join public.notices nt on nt.id = nr.notice_id and nt.school_id = nr.school_id
   where nr.school_id = p_school and nr.student_id = p_student and nr.done_at is null
     and nt.withdrawn_at is null and nt.due_on is not null and nt.due_on >= greatest(p_day + 1, v_today)
     -- Only what the person may already read (the notices read rule).
     and (nt.id in (select public.notices_i_sent()) or nt.school_id in (select public.schools_i_admin())
          or nt.school_id in (select public.schools_i_principal()) or public.notice_held_by_me(nt.id))
   order by nt.id;

  -- Documents being signed for him: the signing carries on. Only those the
  -- person may read.
  return query
  select 'signing'::text, g.id, null::date, i.title, null::uuid
    from public.document_signings g
    join public.issued_documents i on i.id = g.issue_id and i.school_id = g.school_id
   where g.school_id = p_school and i.student_id = p_student
     and g.withdrawn_at is null and g.completed_at is null
     -- Only signings the person may read (the signings read rule).
     and public.signing_reaches_me(g.id)
   order by g.sent_at, g.id;

  -- Meetings that invite him by name, next held after the day: his family
  -- stays invited.
  return query
  select 'meeting'::text, m.id, nd.day, m.title, null::uuid
    from public.meetings m
    cross join lateral (
      select min(gd.day)::date as day
        from generate_series(greatest(p_day + 1, v_today, m.starts_on), coalesce(m.until_on, m.starts_on), interval '1 day') as gd(day)
       where public.meeting_falls_on(m.starts_on, m.weekdays, m.until_on, gd.day::date)
         and not exists (select 1 from public.meeting_days_off o where o.meeting_id = m.id and o.on_date = gd.day::date)
    ) nd
   where m.school_id = p_school and m.cancelled_at is null and nd.day is not null
     -- Only meetings the person set up: nobody else is shown whom a meeting invites (staff_meetings()).
     and m.organiser_staff_id = public.my_staff_id(p_school)
     and exists (
       select 1 from public.meeting_invites mi
        where mi.meeting_id = m.id and mi.school_id = p_school and mi.audience = 'child' and p_student = any(mi.targets))
   order by nd.day, m.id;

  -- Open requests about him, from his family or to them: they stay open.
  return query
  select 'request'::text, r.id, r.needed_by, r.title, null::uuid
    from public.requests r
   where r.school_id = p_school and r.state = 'open'
     -- Only the requests the person is part of (requests_i_see()).
     and r.id in (select public.requests_i_see())
     and (r.about_student_id = p_student or r.asker_student_id = p_student
          or exists (select 1 from public.request_recipients rr
                      where rr.request_id = r.id and rr.school_id = p_school and rr.current and rr.student_id = p_student))
   order by r.sent_at, r.id;
end;
$$;

-- ─── §3 the APAAR ID and PEN ───────────────────────────────────────────────────

-- child_ids(): its version of 20261222170000.
create or replace function public.child_ids(p_student uuid)
returns table (apaar_id text, pen text, changed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select
    (select c.value from public.identity_claims c
      where c.school_id = st.school_id and c.student_id = st.id
        and c.claim_type = 'apaar' and c.valid_to is null),
    (select c.value from public.identity_claims c
      where c.school_id = st.school_id and c.student_id = st.id
        and c.claim_type = 'pen' and c.valid_to is null),
    -- A claim is added (created_at) or closed (updated_at, by its trigger); the
    -- newest of those is when the cover page's two lines last changed.
    (select max(greatest(c.created_at, c.updated_at)) from public.identity_claims c
      where c.school_id = st.school_id and c.student_id = st.id
        and c.claim_type in ('apaar', 'pen'))
  from public.students st
  where st.id = p_student
    and (public.i_admit_child(st.id)
         or public.is_guardian_of(st.school_id, st.id));
$$;

-- set_child_id(): its version of 20261222170000.
create or replace function public.set_child_id(p_school uuid, p_student uuid, p_kind text, p_value text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_value text;
  v_standing text;
  v_holder uuid;
  v_holder_claim uuid;
  v_released uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or p_student is null
     or not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit')) then
    raise exception 'only the office and the admin type a child''s APAAR ID or PEN'
      using errcode = 'insufficient_privilege', hint = 'child_id_not_allowed';
  end if;
  if p_kind is null or p_kind not in ('apaar', 'pen') then
    raise exception 'a child''s number here is an APAAR ID or a PEN'
      using errcode = 'check_violation', hint = 'child_id_kind';
  end if;
  -- Spaces and dashes are how people group the digits; the number is the digits.
  -- Nothing at all takes the standing number off (below).
  v_value := regexp_replace(coalesce(p_value, ''), '[[:space:]-]', '', 'g');
  if v_value <> '' and ((p_kind = 'apaar' and v_value !~ '^[0-9]{12}$') or (p_kind = 'pen' and v_value !~ '^[0-9]{11}$')) then
    raise exception 'an APAAR ID is 12 digits and a PEN 11'
      using errcode = 'check_violation', hint = 'child_id_format';
  end if;
  -- The child, locked so two people typing at once write one after the other.
  perform 1 from public.students st where st.id = p_student and st.school_id = p_school for update;
  if not found then
    raise exception 'no such child at this school'
      using errcode = 'no_data_found', hint = 'child_id_no_child';
  end if;
  if not public.i_admit_child(p_student) then
    raise exception 'only whoever admits children for this child''s Class types their APAAR ID or PEN'
      using errcode = 'insufficient_privilege', hint = 'child_id_not_allowed';
  end if;

  select c.value into v_standing
    from public.identity_claims c
   where c.school_id = p_school and c.student_id = p_student
     and c.claim_type = p_kind and c.valid_to is null;
  if v_standing is not distinct from nullif(v_value, '') then
    return 'unchanged';
  end if;

  -- Taking a number off: the claim is closed and kept, and nothing replaces it.
  if v_value = '' then
    update public.identity_claims c
       set valid_to = v_today
     where c.school_id = p_school and c.student_id = p_student
       and c.claim_type = p_kind and c.valid_to is null;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school, public.my_staff_id(p_school), 'student', p_student, 'child_id.set',
            jsonb_build_object('kind', p_kind, 'removed', true));
    return 'removed';
  end if;

  select c.id, c.student_id into v_holder_claim, v_holder
    from public.identity_claims c
   where c.school_id = p_school and c.claim_type = p_kind
     and c.value = v_value and c.valid_to is null
     and c.student_id <> p_student;
  if v_holder is not null then
    -- A record taken back as entered in error (#575: every admission it had
    -- was a mistake) gives the number back, as it gave its admission number
    -- back; any other child keeps it.
    if exists (select 1 from public.student_admissions a
                where a.school_id = p_school and a.student_id = v_holder and a.entered_in_error_at is not null)
       and not exists (select 1 from public.student_admissions a
                        where a.school_id = p_school and a.student_id = v_holder and a.entered_in_error_at is null) then
      update public.identity_claims c set valid_to = v_today where c.id = v_holder_claim;
      v_released := v_holder;
    else
      raise exception 'another child of the school has this number'
        using errcode = 'unique_violation', hint = 'child_id_taken';
    end if;
  end if;

  update public.identity_claims c
     set valid_to = v_today
   where c.school_id = p_school and c.student_id = p_student
     and c.claim_type = p_kind and c.valid_to is null;
  begin
    insert into public.identity_claims
      (school_id, student_id, claim_type, value, source, entered_via, verified_by, verified_at, valid_from)
    values
      (p_school, p_student, p_kind, v_value, 'manual', 'set_child_id', public.my_staff_id(p_school), now(), v_today);
  exception when unique_violation then
    -- Another child took the number in the moment between the look and the write.
    raise exception 'another child of the school has this number'
      using errcode = 'unique_violation', hint = 'child_id_taken';
  end;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school, public.my_staff_id(p_school), 'student', p_student, 'child_id.set',
          jsonb_build_object('kind', p_kind, 'corrected', v_standing is not null)
            || case when v_released is null then '{}'::jsonb else jsonb_build_object('released_from', v_released) end);
  return case when v_standing is null then 'added' else 'changed' end;
end;
$$;

-- ─── §4 the transfer package and UDISE+ ────────────────────────────────────────

-- transfer_ids_missing(): its version of 20261222170000.
create or replace function public.transfer_ids_missing(p_school uuid, p_student uuid)
returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not public.i_admit_child(p_student) then
    raise exception 'only the office and the admin read what a transfer package lacks'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  return array(
    select t from unnest(array['apaar', 'pen']) as t
     where not exists (select 1 from public.identity_claims c
                        where c.school_id = p_school and c.student_id = p_student and c.claim_type = t
                          and c.valid_to is null)
     order by array_position(array['apaar', 'pen'], t));
end;
$$;

-- transfer_package(): its version of 20261202180000. A parent who also works at
-- the school and does not admit this child reads it as the family.
create or replace function public.transfer_package(p_school uuid, p_student uuid)
returns table (part text, applies boolean, ready boolean, issue_id uuid, number text, issued_on date, last_day date, recorded boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_family boolean;
begin
  if p_school is null or p_student is null then
    v_family := null;
  else
    v_family := not public.i_admit_child(p_student);
  end if;
  if v_family is null or (v_family and not public.is_guardian_of(p_school, p_student)) then
    raise exception 'only the office, the admin and the child''s family read a transfer package'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  return query select * from public.transfer_package_rows(p_school, p_student, v_family);
end;
$$;

-- mark_udise_released(): its version of 20261202120000.
create or replace function public.mark_udise_released(p_school uuid, p_student uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_adm uuid;
  v_recorded boolean;
  v_id uuid;
  v_staff uuid;
begin
  if p_school is null or p_student is null or not public.i_admit_child(p_student) then
    raise exception 'only the office and the admin mark a child released in UDISE+'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  select d.admission_id, d.recorded into v_adm, v_recorded from public.transfer_last_day(p_school, p_student) d;
  if v_adm is null or not v_recorded then
    raise exception 'record the child''s leaving first'
      using errcode = 'check_violation', hint = 'transfer_not_recorded';
  end if;
  v_staff := public.my_staff_id(p_school);
  insert into public.transfer_udise_releases (school_id, student_id, admission_id, marked_by_staff_id)
  values (p_school, p_student, v_adm, v_staff)
  on conflict (admission_id) do nothing
  returning id into v_id;
  if v_id is null then
    select r.id into v_id from public.transfer_udise_releases r where r.admission_id = v_adm;
  else
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school, v_staff, 'student', p_student, 'student.udise_released', jsonb_build_object('admission_id', v_adm));
  end if;
  return v_id;
end;
$$;

-- transfer_udise_waiting(): its version of 20261216170000.
create or replace function public.transfer_udise_waiting(p_school uuid)
returns table (student_id uuid, full_name text, last_day date, tc_number text, tc_issued_on date)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_school is null or not (public.is_admin(p_school) or public.has_ability(p_school, 'pupils.admit')) then
    raise exception 'only the office and the admin read who waits to be released in UDISE+'
      using errcode = 'insufficient_privilege', hint = 'transfer_not_allowed';
  end if;
  return query
  select a.student_id, st.full_name, a.left_on, tc.number, tc.issued_on
    from public.student_admissions a
    join public.students st on st.id = a.student_id and st.school_id = a.school_id
    left join lateral (
      select i.number, i.issued_on from public.issued_documents i
       where i.school_id = a.school_id and i.student_id = a.student_id and i.kind = 'certificate'
         and i.pdf_file_id is not null and public.transfer_is_tc_title(i.title) and i.issued_on >= a.admitted_on
         and not exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)
       order by i.issued_at desc limit 1
    ) tc on true
   where a.school_id = p_school and a.left_on is not null and a.entered_in_error_at is null
     and a.left_on <= v_today and a.left_on >= v_today - 60
     and not exists (select 1 from public.student_admissions o
                      where o.school_id = a.school_id and o.student_id = a.student_id
                        and o.left_on is null and o.entered_in_error_at is null)
     -- Only the leaving the mark records: the admission transfer_last_day()
     -- names, his newest (#1159).
     and exists (select 1 from public.transfer_last_day(a.school_id, a.student_id) d where d.admission_id = a.id)
     and not exists (select 1 from public.transfer_udise_releases r where r.admission_id = a.id)
     -- Only the children the person admits (#1814).
     and a.student_id in (select public.children_i_admit())
   order by a.left_on, st.full_name;
end;
$$;

-- ─── §5 the table rules ─────────────────────────────────────────────────────
-- The family's word that a child is leaving is read by the admin and the
-- principal as before, and by whoever can record it for that child.

alter policy enrollments_update on public.enrollments
  using (
    section_id in (select public.sections_in_scope('pupils.place'))
    or student_id in (select public.children_i_admit())
  )
  with check (
    section_id in (select public.sections_in_scope('pupils.place'))
    or student_id in (select public.children_i_admit())
  );
alter policy student_admissions_update on public.student_admissions
  using (student_id in (select public.children_i_admit()))
  with check (student_id in (select public.children_i_admit()));
alter policy transfer_udise_releases_read on public.transfer_udise_releases
  using (student_id in (select public.children_i_admit()));
alter policy transfer_package_sends_read on public.transfer_package_sends
  using (student_id in (select public.children_i_admit()));
alter policy child_leaving_notices_staff_read on public.child_leaving_notices
  using (
    school_id in (select public.schools_i_read_leaving_children())
    and (school_id in (select public.schools_i_admin())
         or school_id in (select public.schools_i_principal())
         or student_id in (select public.children_i_admit()))
  );
