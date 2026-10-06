-- "Admit a child" recognises a parent the school already has (a brother's or
-- sister's parent) and links them, instead of recording them a second time.
--
-- WHY THIS EXISTS. Step 9b of the paperless admissions plan
-- (docs/admissions.md): a child admitted directly now gives a parent a Rahat
-- sign-in, the office picking whose email (the owner, 6 October 2026). The
-- admit step recorded every parent anew, so a parent who already signs in for
-- an elder child got a second record, which can never carry that sign-in (a
-- sign-in is one parent's at a school, guardians_user_school_key): the younger
-- child could not reach the sign-in the parent already has. Accepting an
-- application already offers "Use the record the school already has"
-- (accept_admission_application, 20261005220000); the owner asked for the same
-- here (6 October 2026).
--
-- WHAT IT DOES.
--   admit_child_with_family(...)  the same as 20261005120000, with the same
--     signature, and a person of the family may now name a guardian the school
--     already has ("guardian_id"): the child is linked to that record, whose
--     name, phone and email stay as they are, instead of a new one being
--     made. The guardian must be this school's, and each is named once. The
--     result now also says which record each person became ("family":
--     relation and guardian_id, in the order given) and which were linked
--     ("linked_guardian_ids"); "guardian_ids" still lists the records made.
--     Security invoker, as before: the table rules decide, and linking a
--     parent who signs in needs "admit children"
--     (student_guardians_login_link_privileged).
--
-- HINT raised here: family_invalid, as before.
--
-- Safe for the app deployed before it: the same signature and checks; the
-- deployed app never names a guardian, so it records every parent anew as
-- today, and it reads only student_id from the result.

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
  v_linked uuid[] := '{}';
  v_family jsonb := '[]'::jsonb;
  v_actor uuid;
begin
  -- The family, checked before anything is written: at most three people,
  -- each named, a father, a mother or a guardian (at most one father and one
  -- mother), a phone of 10 to 15 digits and an email that looks like one, and
  -- at most one main contact. A person naming a guardian the school already
  -- has names one of this school, and no guardian is named twice. Ids are
  -- compared as text, so a malformed one is refused in words, not by a cast.
  if p_family is null then
    p_family := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_family) <> 'array' or jsonb_array_length(p_family) > 3 then
    raise exception 'the family is a list of at most three people'
      using errcode = 'check_violation', hint = 'family_invalid';
  end if;
  if (select count(*) from jsonb_array_elements(p_family) f where f->>'relation' = 'father') > 1
     or (select count(*) from jsonb_array_elements(p_family) f where f->>'relation' = 'mother') > 1
     or (select count(*) from jsonb_array_elements(p_family) f where (f->>'is_primary_contact')::boolean is true) > 1
     or (select count(f->>'guardian_id') from jsonb_array_elements(p_family) f)
        <> (select count(distinct f->>'guardian_id') from jsonb_array_elements(p_family) f) then
    raise exception 'one father, one mother, one main contact and each guardian once at most'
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
       or (v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
       or (v_person->>'guardian_id' is not null and not exists (
             select 1 from public.guardians g
             where g.id::text = v_person->>'guardian_id' and g.school_id = p_school_id
           )) then
      raise exception 'each person in the family has a relation, a name, and a well-formed phone and email, and names only a guardian of this school'
        using errcode = 'check_violation', hint = 'family_invalid';
    end if;
  end loop;

  v_result := public.admit_and_place_student(
    p_school_id, p_full_name, p_date_of_birth, p_father_name, p_mother_name,
    p_admission_no, p_class_level_id, p_admitted_on, p_section_id, p_roll_no);
  v_student := (v_result->>'student_id')::uuid;

  for v_person in select * from jsonb_array_elements(p_family) loop
    if v_person->>'guardian_id' is not null then
      -- A parent the school already has: their record, as it stands.
      select g.id into v_guardian
      from public.guardians g
      where g.id::text = v_person->>'guardian_id' and g.school_id = p_school_id;
      v_linked := v_linked || v_guardian;
    else
      insert into public.guardians (school_id, full_name, phone, email, source, entered_via)
      values (p_school_id, btrim(v_person->>'full_name'),
              nullif(btrim(coalesce(v_person->>'phone', '')), ''),
              nullif(btrim(coalesce(v_person->>'email', '')), ''),
              'manual', 'admit_child_with_family')
      returning id into v_guardian;
      v_guardians := v_guardians || v_guardian;
    end if;
    insert into public.student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact)
    values (p_school_id, v_student, v_guardian, v_person->>'relation',
            coalesce((v_person->>'is_primary_contact')::boolean, false));
    v_family := v_family || jsonb_build_array(jsonb_build_object('relation', v_person->>'relation', 'guardian_id', v_guardian));
  end loop;

  if cardinality(v_guardians) > 0 or cardinality(v_linked) > 0 then
    select st.id into v_actor from public.staff st
    where st.user_id = (select auth.uid()) and st.school_id = p_school_id;
    -- Ids only: a guardian's name, phone and email never enter the ledger.
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (p_school_id, v_actor, 'student', v_student, 'student.family_recorded',
            jsonb_build_object('guardian_ids', to_jsonb(v_guardians), 'linked_guardian_ids', to_jsonb(v_linked)));
  end if;

  return v_result || jsonb_build_object('guardian_ids', to_jsonb(v_guardians), 'linked_guardian_ids', to_jsonb(v_linked), 'family', v_family);
end;
$$;
comment on function public.admit_child_with_family(uuid, text, date, text, text, text, uuid, date, uuid, text, jsonb) is
  'Admits a new child (admit_and_place_student) and records the family''s guardians and their links in one transaction, linking a guardian the school already has when a person names one. Runs as the caller: pupils.admit decides. Steps 1 and 9b of docs/admissions.md.';

reset lock_timeout;
