-- The office accepts an application: Rahat admits the child, places them in
-- a Section, records the family from the application (or links a parent who
-- is already at the school), and marks the application accepted, in one step.
--
-- WHY THIS EXISTS. Step 8 of the paperless admissions plan
-- (docs/admissions.md): accepting an application. Admitting reuses
-- admit_and_place_student, the engine of the office's "Admit a child" page
-- (step 1). Doing it in separate requests could leave a child admitted while
-- the application still waits, or the other way round, and two people
-- accepting the same application at once could admit the child twice.
--
-- WHAT IT DOES.
--   admission_applications.student_id  the child an accepted application
--     admitted; set exactly when the application is accepted.
--   accept_admission_application(...)  for whoever holds pupils.admit in the
--     application's school, and only from the status the page showed: new,
--     under review, waiting list or seat offered. It admits the child with the
--     name, date of birth, admission number, Class, Section, roll number and
--     date the office gives (admit_and_place_student, with its own rules and
--     refusals); a Section must belong to the application's session. Each of
--     the application's people becomes a guardian of the child, or, when the
--     office says so, the child is linked to a guardian already at the school
--     (a brother's or sister's parent), so one parent is not recorded twice.
--     A link starts unconfirmed, as every link does; a parent confirms it
--     after signing in. Then the application is marked accepted with the
--     child, and the step is kept in its history.
--
-- Security definer, like decide_admission_application, because staff only
-- read applications. It checks has_ability(pupils.admit) before anything:
-- the same rule the tables apply to admitting a child and recording a family
-- (20261005120000). The application's row is locked first, so a second
-- accept waits and is then refused.
--
-- HINTS raised here: application_unknown, application_decide_not_allowed,
-- application_moved, application_step_invalid, application_session,
-- family_invalid, family_link_login (a parent who already signs in is linked
-- only by the office or the principal for now, #239). admit_and_place_student and admit_student raise their own
-- (record_moves, class_unknown, admission_no_taken, admission_is_dated, and
-- the place guard's).
--
-- Safe for the app deployed before it: a new nullable column (no application
-- is accepted yet, so its check holds) and a new function.

set lock_timeout = '5s';

alter table public.admission_applications
  add column student_id uuid,
  -- Like a child's admissions and places, it refuses the child's delete (#146).
  add constraint admission_applications_student_fkey
    foreign key (student_id, school_id) references public.students(id, school_id) on delete restrict,
  add constraint admission_applications_accepted_student_check
    check ((status = 'accepted') = (student_id is not null));
comment on column public.admission_applications.student_id is
  'The child an accepted application admitted (accept_admission_application); set exactly when the status is accepted. docs/admissions.md, step 8.';

create or replace function public.accept_admission_application(
  p_application_id uuid,
  p_from text,
  p_full_name text,
  p_date_of_birth date,
  p_admission_no text,
  p_class_level_id uuid,
  p_admitted_on date,
  p_section_id uuid default null,
  p_roll_no text default null,
  p_links jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_app record;
  v_staff uuid;
  v_result jsonb;
  v_student uuid;
  v_person record;
  v_link jsonb;
  v_guardian uuid;
  v_new uuid[] := '{}';
  v_linked uuid[] := '{}';
  v_father text;
  v_mother text;
begin
  select a.id, a.school_id, a.status, a.session_id into v_app
  from public.admission_applications a
  where a.id = p_application_id
  for update;
  if not found then
    raise exception 'no such application' using errcode = 'no_data_found', hint = 'application_unknown';
  end if;
  if not public.has_ability(v_app.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children accept applications'
      using errcode = 'insufficient_privilege', hint = 'application_decide_not_allowed';
  end if;
  if v_app.status is distinct from p_from then
    raise exception 'the application has changed since it was read'
      using errcode = 'check_violation', hint = 'application_moved';
  end if;
  if p_from not in ('submitted', 'under_review', 'waiting_list', 'offered') then
    raise exception 'an application is accepted only while it is new, under review, on the waiting list or offered a seat'
      using errcode = 'check_violation', hint = 'application_step_invalid';
  end if;
  if p_section_id is not null and not exists (
    select 1 from public.sections sec
    where sec.id = p_section_id and sec.school_id = v_app.school_id and sec.session_id = v_app.session_id
  ) then
    raise exception 'the Section is not in the session the application is for'
      using errcode = 'check_violation', hint = 'application_session';
  end if;

  -- The links to guardians already at the school, checked before anything is
  -- written: each joins one of this application's people to one guardian of
  -- this school, and each person and each guardian appears once. Ids are
  -- compared as text, so a malformed one is refused in words, not by a cast.
  if p_links is null then
    p_links := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 3 then
    raise exception 'the links are a list of at most three'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;
  for v_link in select * from jsonb_array_elements(p_links) loop
    if jsonb_typeof(v_link) <> 'object'
       or not exists (
         select 1 from public.admission_application_people p
         where p.id::text = v_link->>'person_id' and p.application_id = v_app.id and p.school_id = v_app.school_id
       )
       or not exists (
         select 1 from public.guardians g
         where g.id::text = v_link->>'guardian_id' and g.school_id = v_app.school_id
       ) then
      raise exception 'each link joins one of this application''s people to a guardian of this school'
        using errcode = 'check_violation', hint = 'family_invalid';
    end if;
  end loop;
  if (select count(distinct x->>'person_id') from jsonb_array_elements(p_links) x) <> jsonb_array_length(p_links)
     or (select count(distinct x->>'guardian_id') from jsonb_array_elements(p_links) x) <> jsonb_array_length(p_links) then
    raise exception 'each person and each guardian is linked once at most'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;

  -- The father's and mother's names go on the child's record, as on the form.
  select max(p.full_name) filter (where p.relation = 'father'), max(p.full_name) filter (where p.relation = 'mother')
  into v_father, v_mother
  from public.admission_application_people p
  where p.application_id = v_app.id and p.school_id = v_app.school_id;

  v_result := public.admit_and_place_student(
    v_app.school_id, p_full_name, p_date_of_birth, v_father, v_mother,
    p_admission_no, p_class_level_id, p_admitted_on, p_section_id, p_roll_no);
  v_student := (v_result->>'student_id')::uuid;

  for v_person in
    select p.id, p.relation, p.full_name, p.phone, p.email, p.is_primary
    from public.admission_application_people p
    where p.application_id = v_app.id and p.school_id = v_app.school_id
    order by case p.relation when 'father' then 1 when 'mother' then 2 else 3 end
  loop
    v_guardian := null;
    select g.id into v_guardian
    from jsonb_array_elements(p_links) x
    join public.guardians g on g.id::text = x->>'guardian_id' and g.school_id = v_app.school_id
    where x->>'person_id' = v_person.id::text;
    if v_guardian is null then
      insert into public.guardians (school_id, full_name, phone, email, source, entered_via)
      values (v_app.school_id, v_person.full_name, v_person.phone, v_person.email, 'application', 'accept_admission_application')
      returning id into v_guardian;
      v_new := v_new || v_guardian;
    else
      v_linked := v_linked || v_guardian;
    end if;
    begin
      insert into public.student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact)
      values (v_app.school_id, v_student, v_guardian, v_person.relation, v_person.is_primary);
    exception when insufficient_privilege then
      -- student_guardians_login_link_privileged: a parent who already signs
      -- in is linked to a child only by the office or the principal, by job
      -- title, until step 9 moves that rule to "admit children" (#239).
      raise exception 'only the office or the principal links a child to a parent who already signs in'
        using errcode = 'insufficient_privilege', hint = 'family_link_login';
    end;
  end loop;

  v_staff := public.my_staff_id(v_app.school_id);
  -- Ids only: a guardian's name, phone and email never enter the ledger.
  if cardinality(v_new) > 0 or cardinality(v_linked) > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_app.school_id, v_staff, 'student', v_student, 'student.family_recorded',
            jsonb_build_object('guardian_ids', to_jsonb(v_new), 'linked_guardian_ids', to_jsonb(v_linked)));
  end if;

  update public.admission_applications
  set status = 'accepted', student_id = v_student, updated_at = now()
  where id = v_app.id;
  insert into public.admission_application_steps (school_id, application_id, action, from_status, to_status, by_staff_id)
  values (v_app.school_id, v_app.id, 'status', p_from, 'accepted', v_staff);
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_app.school_id, v_staff, 'admission_application', v_app.id, 'admission_application.status_changed',
          jsonb_build_object('from', p_from, 'to', 'accepted', 'student_id', v_student));

  return v_result || jsonb_build_object('guardian_ids', to_jsonb(v_new), 'linked_guardian_ids', to_jsonb(v_linked));
end;
$$;
revoke execute on function public.accept_admission_application(uuid, text, text, date, text, uuid, date, uuid, text, jsonb) from public, anon;
grant execute on function public.accept_admission_application(uuid, text, text, date, text, uuid, date, uuid, text, jsonb) to authenticated;
comment on function public.accept_admission_application(uuid, text, text, date, text, uuid, date, uuid, text, jsonb) is
  'Accepts an application for a pupils.admit holder of its school, from the status the page showed: admits the child (admit_and_place_student), records the family or links guardians already at the school, and marks the application accepted with the child. docs/admissions.md, step 8.';

reset lock_timeout;
