-- The office admits a child, with the family's contacts, in one step; and
-- finds a child already on the list before adding them twice.
--
-- WHY THIS EXISTS. Step 1 of the paperless admissions plan the owner approved
-- on 5 October 2026 (docs/admissions.md): the office's "Admit a child" page,
-- whose engine later also accepts applications. admit_and_place_student
-- (20261004120000) adds the child, their admission and their place, but not
-- the family; saving the family afterwards in separate requests could leave
-- a child admitted with half their contacts. And the architecture asks Rahat
-- to look for the child among the school's children before adding them
-- (docs/school-architecture.md, part 4), which needs the date of birth that
-- no signed-in person may read from `students` (20261003230000).
--
-- WHAT IT DOES.
--   admit_child_with_family(...)  admit_and_place_student, then the family's
--     guardians and their links to the child, in one transaction. Security
--     invoker: the table rules decide (pupils.admit writes children,
--     admissions, a first place, guardians and links). A link starts
--     unconfirmed; a parent confirms it after signing in, as today.
--   possible_same_child(...)      for whoever holds pupils.admit only: the
--     children of the school with the same admission number, or the same name
--     and date of birth. It returns the name, the admission number, the
--     Section today and the last day at school, never the date of birth.
--
-- HINT raised here: family_invalid. admit_and_place_student and admit_student
-- raise their own (record_moves, class_unknown, admission_no_taken,
-- already_admitted, admission_is_dated, and the place guard's).
--
-- Safe for the app deployed before it: two new functions, nothing changed.

set lock_timeout = '5s';

create or replace function public.admit_child_with_family(
  p_school_id uuid,
  p_full_name text,
  p_date_of_birth date,
  p_father_name text,
  p_mother_name text,
  p_admission_no text,
  p_class_level_id uuid,
  p_admitted_on date,
  p_section_id uuid default null,
  p_roll_no text default null,
  p_family jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
  v_student uuid;
  v_person jsonb;
  v_relation text;
  v_name text;
  v_phone text;
  v_email text;
  v_guardian uuid;
  v_guardians uuid[] := '{}';
  v_actor uuid;
begin
  -- The family, checked before anything is written: at most three people,
  -- each named, a father, a mother or a guardian (at most one father and one
  -- mother), a phone of 10 to 15 digits and an email that looks like one, and
  -- at most one main contact.
  if p_family is null then
    p_family := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_family) <> 'array' or jsonb_array_length(p_family) > 3 then
    raise exception 'the family is a list of at most three people'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;
  if (select count(*) from jsonb_array_elements(p_family) f where f->>'relation' = 'father') > 1
     or (select count(*) from jsonb_array_elements(p_family) f where f->>'relation' = 'mother') > 1
     or (select count(*) from jsonb_array_elements(p_family) f where (f->>'is_primary_contact')::boolean is true) > 1 then
    raise exception 'one father, one mother and one main contact at most'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;
  for v_person in select * from jsonb_array_elements(p_family) loop
    v_relation := v_person->>'relation';
    v_name := btrim(coalesce(v_person->>'full_name', ''));
    v_phone := nullif(btrim(coalesce(v_person->>'phone', '')), '');
    v_email := nullif(btrim(coalesce(v_person->>'email', '')), '');
    if jsonb_typeof(v_person) <> 'object'
       or v_relation is null or v_relation not in ('father', 'mother', 'guardian')
       or v_name = '' or char_length(v_name) > 80
       or (v_phone is not null and v_phone !~ '^[0-9]{10,15}$')
       or (v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')) then
      raise exception 'each person in the family has a relation, a name, and a well-formed phone and email'
        using errcode = 'check_violation', hint = 'family_invalid';
    end if;
  end loop;

  v_result := public.admit_and_place_student(
    p_school_id, p_full_name, p_date_of_birth, p_father_name, p_mother_name,
    p_admission_no, p_class_level_id, p_admitted_on, p_section_id, p_roll_no);
  v_student := (v_result->>'student_id')::uuid;

  for v_person in select * from jsonb_array_elements(p_family) loop
    insert into public.guardians (school_id, full_name, phone, email, source, entered_via)
    values (p_school_id, btrim(v_person->>'full_name'),
            nullif(btrim(coalesce(v_person->>'phone', '')), ''),
            nullif(btrim(coalesce(v_person->>'email', '')), ''),
            'manual', 'admit_child_with_family')
    returning id into v_guardian;
    insert into public.student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact)
    values (p_school_id, v_student, v_guardian, v_person->>'relation',
            coalesce((v_person->>'is_primary_contact')::boolean, false));
    v_guardians := v_guardians || v_guardian;
  end loop;

  if array_length(v_guardians, 1) > 0 then
    select st.id into v_actor from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = p_school_id;
    -- Ids only: a guardian's name, phone and email never enter the ledger.
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school_id, v_actor, 'student', v_student, 'student.family_recorded',
            jsonb_build_object('guardian_ids', to_jsonb(v_guardians)));
  end if;

  return v_result || jsonb_build_object('guardian_ids', to_jsonb(v_guardians));
end;
$$;
revoke execute on function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb) from public, anon;
grant execute on function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb) to authenticated;
comment on function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb) is
  'Admits a new child (admit_and_place_student) and records the family''s guardians and their links in one transaction. Runs as the caller: pupils.admit decides. Step 1 of docs/admissions.md.';

create or replace function public.possible_same_child(
  p_school_id uuid,
  p_full_name text,
  p_date_of_birth date,
  p_admission_no text
) returns table (
  student_id uuid,
  full_name text,
  admission_no text,
  place text,
  left_on date,
  same_number boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id,
         s.full_name,
         s.admission_no,
         here.label,
         last_admission.left_on,
         coalesce(public.normalize_admission_no(s.admission_no) = public.normalize_admission_no(p_admission_no), false)
  from public.students s
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id and e.valid_to is null
    order by e.valid_from desc
    limit 1
  ) here on true
  left join lateral (
    select a.left_on
    from public.student_admissions a
    where a.student_id = s.id and a.school_id = s.school_id
    order by a.admitted_on desc
    limit 1
  ) last_admission on true
  where public.has_ability(p_school_id, 'pupils.admit')
    and s.school_id = p_school_id
    and (
      (public.normalize_admission_no(p_admission_no) is not null
       and public.normalize_admission_no(s.admission_no) = public.normalize_admission_no(p_admission_no))
      or (p_date_of_birth is not null
          and s.date_of_birth = p_date_of_birth
          and lower(regexp_replace(btrim(s.full_name), '\s+', ' ', 'g'))
            = lower(regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g')))
    )
  order by s.full_name, s.id
  limit 10;
$$;
revoke execute on function public.possible_same_child(uuid, text, date, text) from public, anon;
grant execute on function public.possible_same_child(uuid, text, date, text) to authenticated;
comment on function public.possible_same_child(uuid, text, date, text) is
  'For whoever holds pupils.admit: the school''s children with the same admission number, or the same name and date of birth, before a child is admitted. Never returns a date of birth. Step 1 of docs/admissions.md.';
