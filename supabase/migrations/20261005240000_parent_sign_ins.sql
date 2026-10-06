-- Parents' sign-ins follow "admit children", not job titles; a school admin's
-- sign-in is never a parent's; and an accepted application remembers which
-- family record each of its people became.
--
-- WHY THIS EXISTS. Step 9 of the paperless admissions plan
-- (docs/admissions.md): when the office accepts an application, Rahat gives
-- the parent the family chose their sign-in, with a plain welcome email. Three
-- older rules decided who may give or take away a parent's sign-in by job
-- title, "principal or office" (#239, item 1), while since #64 a child's
-- family is written by whoever holds "admit children" (pupils.admit, the
-- office by default). The admin can give that ability to anyone; the job
-- titles cannot be changed on the Kinds screen. The owner approved moving the
-- sign-in rules to the ability with this plan (5 October 2026).
--
-- WHAT IT DOES.
--   guardians_user_id_privileged()  giving a guardian a sign-in, or taking it
--     away, needs pupils.admit in the guardian's school. And a sign-in that
--     belongs to a school's admin account is never put on a guardian: the
--     admin is a separate kind of account, never a parent (the owner, 21
--     September and 2 October 2026). That one holds for every caller.
--   student_guardians_login_link_privileged()  linking a child to a guardian
--     who signs in, or unlinking them, needs pupils.admit. Its stale note
--     about a "division" column (dropped by 20261004120000) goes.
--   student_guardians_confirmation_gate()  the school clearing a parent's yes
--     or no, the correction half of a wrong link, needs pupils.admit. Only the
--     parent ever writes a yes or a no.
--   admission_application_people.guardian_id  the family record each person
--     became when the application was accepted: a new guardian, or one the
--     school already had. Written only by accept_admission_application.
--   accept_admission_application(...)  the same as 20261005220000, and it now
--     records guardian_id for each person. Its handling of the job-title
--     refusal goes: the triggers now ask for the same ability the function
--     checks first.
--
-- HINT raised here: parent_is_admin.
--
-- Safe for the app deployed before it: the office, the only kind that holds
-- pupils.admit by default, kept every right; no running screen uses the
-- principal's former one; a new nullable column; and a function rewritten
-- with the same signature and result.

set lock_timeout = '5s';

-- ─── a guardian's sign-in ───────────────────────────────────────────────────

create or replace function public.guardians_user_id_privileged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- An admin's sign-in is never a parent's, whoever writes it: the admin is a
  -- separate kind of account (docs/school-architecture.md).
  -- Only a sign-in being put on the row is checked: on an update, only when
  -- the column changes (OLD exists only then).
  if new.user_id is not null
     and exists (select 1 from public.staff st where st.user_id = new.user_id and st.role = 'admin') then
    if tg_op = 'INSERT' then
      raise exception 'a school admin''s sign-in is never a parent''s (guardian %)', new.id
        using errcode = 'check_violation', hint = 'parent_is_admin';
    elsif new.user_id is distinct from old.user_id then
      raise exception 'a school admin''s sign-in is never a parent''s (guardian %)', new.id
        using errcode = 'check_violation', hint = 'parent_is_admin';
    end if;
  end if;

  if tg_op = 'INSERT' then
    -- Rule 1: a guardian born without a sign-in grants nobody anything. This
    -- is the school writing down a parent's name.
    if new.user_id is null then
      return new;
    end if;

    -- Rule 2: the exemption: seeding, backfills and support fixes run on a
    -- connection with no signed-in caller.
    if (select auth.uid()) is null then
      return new;
    end if;

    -- Rule 3: creating a row that already carries a sign-in is the link,
    -- arriving one statement earlier. Giving a parent a sign-in decides who
    -- may see a child, so it needs "admit children" (#239).
    if not public.has_ability(new.school_id, 'pupils.admit') then
      raise exception
        'only staff who admit children may create a guardian carrying a login (guardian %)',
        new.id
        using errcode = 'insufficient_privilege';
    end if;

    return new;
  end if;

  -- ── UPDATE ────────────────────────────────────────────────────────────────
  -- Rule 1: an unchanged sign-in is an ordinary guardian edit. `is not
  -- distinct from`, so a null-to-null write is unchanged too, and the rule is
  -- about the value rather than about whether the column was named.
  if new.user_id is not distinct from old.user_id then
    return new;
  end if;

  -- Rule 2: the exemption.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- Rule 3: both sides of the row, so a school move and a sign-in stamp in
  -- one statement cannot combine into something neither would allow alone.
  if not (
    public.has_ability(old.school_id, 'pupils.admit')
    and public.has_ability(new.school_id, 'pupils.admit')
  ) then
    -- The message names the column, the row and the direction, and no
    -- account: a sign-in's id stays out of it, as it stays out of the ledger.
    raise exception
      'only staff who admit children may change guardians.user_id (guardian %, %)',
      new.id,
      case
        when old.user_id is null then 'link'
        when new.user_id is null then 'unlink'
        else 'relink'
      end
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

-- ─── a child's link to a guardian who signs in ──────────────────────────────

create or replace function public.student_guardians_login_link_privileged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- ── DELETE ────────────────────────────────────────────────────────────────
  -- Refused unless the guardian carries no sign-in, the caller holds "admit
  -- children", or there is no signed-in caller at all. OLD is the only row
  -- that exists here.
  if tg_op = 'DELETE' then
    if (select auth.uid()) is null then
      return old;
    end if;

    if exists (
      select 1 from public.guardians g
      where g.id = old.guardian_id
        and g.school_id = old.school_id
        and g.user_id is not null
    ) and not public.has_ability(old.school_id, 'pupils.admit') then
      raise exception
        'only staff who admit children may unlink a child from a guardian carrying a login (guardian %, child %)',
        old.guardian_id,
        old.student_id
        using errcode = 'insufficient_privilege';
    end if;

    return old;
  end if;

  -- ── INSERT / UPDATE ───────────────────────────────────────────────────────
  -- Rule 1: an unchanged link is an ordinary roster edit. The relation and
  -- the main contact can be corrected freely: neither changes which child a
  -- sign-in reaches, and is_guardian_of() reads neither. The identity of the
  -- link is the triple below, and only a change to it is a transition.
  if tg_op = 'UPDATE' then
    if new.school_id is not distinct from old.school_id
       and new.student_id is not distinct from old.student_id
       and new.guardian_id is not distinct from old.guardian_id then
      return new;
    end if;
  end if;

  -- Rule 2: the exemption: seeding, backfills and support fixes run on a
  -- connection with no signed-in caller.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- Rule 3: the guardian this write points at. If that row carries a sign-in,
  -- the link hands the account a child, so it needs the same ability that
  -- gives the sign-in in the first place.
  if exists (
    select 1 from public.guardians g
    where g.id = new.guardian_id
      and g.school_id = new.school_id
      and g.user_id is not null
  ) and not public.has_ability(new.school_id, 'pupils.admit') then
    raise exception
      'only staff who admit children may link a child to a guardian carrying a login (guardian %, child %)',
      new.guardian_id,
      new.student_id
      using errcode = 'insufficient_privilege';
  end if;

  -- Rule 4: on UPDATE, the guardian this write points away from. Repointing a
  -- link off a guardian who signs in takes a child away from that account, the
  -- same act the DELETE branch above guards, reached by another statement.
  if tg_op = 'UPDATE' then
    if exists (
      select 1 from public.guardians g
      where g.id = old.guardian_id
        and g.school_id = old.school_id
        and g.user_id is not null
    ) and not public.has_ability(old.school_id, 'pupils.admit') then
      raise exception
        'only staff who admit children may unlink a child from a guardian carrying a login (guardian %, child %)',
        old.guardian_id,
        old.student_id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$$;

-- ─── a parent's yes or no ───────────────────────────────────────────────────

create or replace function public.student_guardians_confirmation_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
begin
  if tg_op = 'INSERT' then
    -- The exemption.
    if v_uid is null then
      return new;
    end if;

    -- A school inserting a link already confirmed would be forging the
    -- parent's word at the one moment nobody would think to look for it. A
    -- link is born pending, always.
    if new.confirmed_at is not null or new.confirmed_by is not null
       or new.denied_at is not null or new.denied_by is not null then
      raise exception
        'a link cannot be created already confirmed or denied (guardian %, child %)',
        new.guardian_id, new.student_id
        using errcode = 'insufficient_privilege';
    end if;

    return new;
  end if;

  -- ── UPDATE ────────────────────────────────────────────────────────────────
  if v_uid is null then
    return new;
  end if;

  -- The sign-in on the guardian row this link points at, resolved by (id,
  -- school_id) as the tenancy keys and is_guardian_of() do, so a link never
  -- resolves to another school's guardian.
  select g.user_id into v_owner
  from public.guardians g
  where g.id = new.guardian_id and g.school_id = new.school_id;

  -- The confirmation pair. `is distinct from`, so the rule is about the value
  -- rather than about whether the column was named. An untouched pair is an
  -- ordinary roster edit and passes straight through.
  if new.confirmed_at is distinct from old.confirmed_at
     or new.confirmed_by is distinct from old.confirmed_by then
    if not (
      -- The parent's own yes: stamped by the caller, on a link whose guardian
      -- row carries that same caller's sign-in.
      (new.confirmed_at is not null
        and new.confirmed_by = v_uid
        and v_owner = v_uid)
      -- Or the school clearing it back to nothing, the correction half of a
      -- wrong link and the only write staff hold on these columns.
      or (new.confirmed_at is null and new.confirmed_by is null
        and public.has_ability(new.school_id, 'pupils.admit'))
    ) then
      raise exception
        'a confirmation on this link may only be written by the parent it belongs to, and only staff who admit children may clear it (guardian %, child %)',
        new.guardian_id, new.student_id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- The denial pair, exactly symmetric. A forged denial is a denial of
  -- service on a family's own records rather than a disclosure, which makes it
  -- quieter and no more acceptable.
  if new.denied_at is distinct from old.denied_at
     or new.denied_by is distinct from old.denied_by then
    if not (
      (new.denied_at is not null
        and new.denied_by = v_uid
        and v_owner = v_uid)
      or (new.denied_at is null and new.denied_by is null
        and public.has_ability(new.school_id, 'pupils.admit'))
    ) then
      raise exception
        'a denial on this link may only be written by the parent it belongs to, and only staff who admit children may clear it (guardian %, child %)',
        new.guardian_id, new.student_id
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$$;

-- ─── which family record each person became ─────────────────────────────────

alter table public.admission_application_people
  add column guardian_id uuid,
  add constraint admission_application_people_guardian_fkey
    foreign key (guardian_id, school_id) references public.guardians(id, school_id);
comment on column public.admission_application_people.guardian_id is
  'The guardian this person became when the application was accepted: a new one, or one the school already had (accept_admission_application). docs/admissions.md, steps 8 and 9.';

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
    insert into public.student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact)
    values (v_app.school_id, v_student, v_guardian, v_person.relation, v_person.is_primary);
    -- Which family record this person became, for the parent's sign-in (step 9).
    update public.admission_application_people set guardian_id = v_guardian
    where id = v_person.id and school_id = v_app.school_id;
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
comment on function public.accept_admission_application(uuid, text, text, date, text, uuid, date, uuid, text, jsonb) is
  'Accepts an application for a pupils.admit holder of its school, from the status the page showed: admits the child (admit_and_place_student), records the family or links guardians already at the school, remembers which guardian each person became, and marks the application accepted with the child. docs/admissions.md, steps 8 and 9.';

reset lock_timeout;
