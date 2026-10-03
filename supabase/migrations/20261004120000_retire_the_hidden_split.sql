-- Retire the hidden primary/secondary split ("division").
--
-- WHY THIS EXISTS. Rahat inherited from its first version a hidden split of
-- every child into "primary" or "secondary", worked out from the Class's level
-- number and copied onto the child and their records, so the old row rules
-- could ask "is this teacher in the child's half?" without joins. Since the
-- access rule (#64: 20261003180000, and its tidy-up 20261003230000) no rule
-- reads it; and in many schools "Division" is simply another word for Section,
-- so it was never shown (#84). The app stopped reading it in #241, which is
-- deployed before this. Leaving it would keep machinery that decides nothing
-- and could mislead whoever builds next. This is the step the architecture
-- named for it (docs/school-architecture.md, part 14).
--
-- WHAT IT DOES.
--   §1 The functions that wrote the split are re-poured without it, each with
--      the same signature and otherwise unchanged: the guards on Sections,
--      places, attendance and marks; the follow-up after a place changes;
--      admitting a child; and the parked form reader's commit (#210), which
--      keeps its signature so the pipeline can still return by granting it.
--   §2 The triggers and functions that worked the split out and carried it
--      onto records go: derive_division, class_levels_set_division,
--      class_levels_division_follows, sections_division_follows_records,
--      schools_current_session_divisions and student_division_follows.
--   §3 The column goes from the nine tables that held it, with its checks,
--      defaults and indexes; class_roster is re-made without it.
--
-- Safe for the app deployed before it (#241): no screen or route reads or
-- writes the column, and the functions it re-pours keep their signatures.
-- Production holds no school.

set lock_timeout = '5s';

-- ─── §1 the functions that wrote the split ──────────────────────────────────

-- sections_guard, re-poured from 20260922180000_school_structure.sql.
create or replace function public.sections_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Anyone but the school's admin is refused by the table's policy. Say and
  -- read nothing first: BEFORE triggers run ahead of the policy's check, and a
  -- specific refusal here would tell a stranger about another school's dates
  -- or Sections.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.session_id is distinct from old.session_id
    or new.class_level_id is distinct from old.class_level_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a Section cannot move to another Class, session or school (section %)', old.id
      using errcode = 'check_violation', hint = 'section_moves';
  end if;

  -- Serialise changes to one Class's Sections. No Class of THIS school:
  -- leave it to the foreign key to refuse, so a Class id from another school
  -- is answered by the plain key error and never by a rule that would
  -- describe that school's Sections.
  perform 1
    from public.class_levels c
    where c.id = new.class_level_id and c.school_id = new.school_id
    for no key update;
  if not found then
    return new;
  end if;

  -- An unnamed Section is the Class's only Section that session. Otherwise its
  -- label, the Class's name alone, would be ambiguous beside IV-B.
  if new.name is null and exists (
    select 1 from public.sections s
    where s.session_id = new.session_id and s.class_level_id = new.class_level_id
      and s.school_id = new.school_id and s.id <> new.id and s.name is not null
  ) then
    raise exception 'a Class with named Sections cannot also have an unnamed one (section %)', new.id
      using errcode = 'check_violation', hint = 'unnamed_beside_named';
  end if;
  if new.name is not null and exists (
    select 1 from public.sections s
    where s.session_id = new.session_id and s.class_level_id = new.class_level_id
      and s.school_id = new.school_id and s.id <> new.id and s.name is null
  ) then
    raise exception 'name the Class''s unnamed Section before adding another (section %)', new.id
      using errcode = 'check_violation', hint = 'name_unnamed_first';
  end if;
  return new;
end;
$$;
revoke execute on function public.sections_guard() from public, anon, authenticated;

-- enrollments_guard, re-poured from 20261003230000_access_rule_tidy_up.sql.
create or replace function public.enrollments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sec record;
  v_adm record;
begin
  -- A person's write that the table rules refuse is left to them, so the
  -- refusal says "not allowed" (Section allotment for Class VII moving a
  -- Class III child is not told the child "already has a place"). The test
  -- mirrors enrollments_insert and enrollments_update.
  if (select auth.uid()) is not null and pg_trigger_depth() = 1
     and not (
       new.section_id in (select public.sections_in_scope('pupils.place'))
       or (public.has_ability(new.school_id, 'pupils.admit')
           and (tg_op = 'UPDATE' or public.child_never_placed(new.student_id)))
     ) then
    return new;
  end if;
  perform 1 from public.students where id = new.student_id for no key update;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.admission_id is distinct from old.admission_id
       or new.section_id is distinct from old.section_id
       or new.session_id is distinct from old.session_id
       or new.school_id is distinct from old.school_id then
      raise exception 'a place keeps its child, admission and Section; record a move instead (place %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    -- Dated, never overwritten: a roll number may be corrected, and an open
    -- place may be ended once. Nothing else changes.
    if new.valid_from is distinct from old.valid_from
       or (old.valid_to is not null and (new.valid_to is distinct from old.valid_to or new.status is distinct from old.status)) then
      raise exception 'a place''s dates are fixed once recorded (place %)', old.id
        using errcode = 'check_violation', hint = 'place_is_dated';
    end if;
    if old.valid_to is null and new.valid_to is not null then
      -- Ending a place: its attendance stays inside it.
      if exists (
        select 1 from public.attendance a
        where a.student_id = new.student_id and a.section_id = new.section_id and a.day > new.valid_to
          and a.day >= new.valid_from
          and not exists (
            select 1 from public.enrollments e
            where e.student_id = a.student_id and e.section_id = a.section_id and e.id <> new.id
              and a.day between e.valid_from and coalesce(e.valid_to, a.day)
          )
      ) then
        raise exception 'this child has attendance in the Section after that day (place %)', new.id
          using errcode = 'check_violation', hint = 'place_would_strand_attendance';
      end if;
      select a.left_on into v_adm from public.student_admissions a where a.id = new.admission_id;
      if v_adm.left_on is not null and new.valid_to > v_adm.left_on then
        raise exception 'a place cannot last beyond the last day at school (place %)', new.id
          using errcode = 'check_violation', hint = 'place_after_leaving';
      end if;
    end if;
    return new;
  end if;

  -- INSERT. The Section gives the session.
  select sec.session_id, ses.starts_on, ses.ends_on into v_sec
  from public.sections sec
  join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
  where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    -- The foreign key refuses it with its own message.
    return new;
  end if;
  new.session_id := v_sec.session_id;

  if new.valid_from < v_sec.starts_on or new.valid_from > v_sec.ends_on
     or (new.valid_to is not null and new.valid_to > v_sec.ends_on) then
    raise exception 'a place lies inside its Section''s session (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_outside_session';
  end if;

  select a.admitted_on, a.left_on into v_adm
  from public.student_admissions a
  where a.id = new.admission_id and a.student_id = new.student_id and a.school_id = new.school_id;
  if not found then
    raise exception 'a place belongs to one of the child''s admissions (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_needs_admission';
  end if;
  if new.valid_from < v_adm.admitted_on then
    raise exception 'a place cannot start before the child''s admission (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_before_admission';
  end if;
  if v_adm.left_on is not null and (new.valid_to is null or new.valid_to > v_adm.left_on) then
    raise exception 'a place cannot last beyond the last day at school (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_after_leaving';
  end if;

  if new.valid_to is null and exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.session_id = new.session_id and e.valid_to is null
  ) then
    raise exception 'this child already has a place this session; move them instead (child %)', new.student_id
      using errcode = 'check_violation', hint = 'already_placed';
  end if;
  -- An open place lasts at most to its session's last day, so next session's
  -- place can be made before this session's place is ended (promotion).
  if exists (
    select 1
    from public.enrollments e
    join public.academic_sessions es on es.id = e.session_id and es.school_id = e.school_id
    where e.student_id = new.student_id and e.id <> new.id
      and daterange(e.valid_from, coalesce(e.valid_to, es.ends_on), '[]')
          && daterange(new.valid_from, coalesce(new.valid_to, v_sec.ends_on), '[]')
  ) then
    raise exception 'this child already has a place covering those dates (child %)', new.student_id
      using errcode = 'check_violation', hint = 'place_overlaps';
  end if;
  return new;
end;
$$;
revoke execute on function public.enrollments_guard() from public, anon, authenticated;

-- attendance_guard, re-poured from 20261003180000_access_rule_in_force.sql.
create or replace function public.attendance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sec record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  -- Whether a person is recording a mark, or changing one or its note.
  v_marks boolean;
begin
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'attendance.mark') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.section_id is distinct from old.section_id
       or new.session_id is distinct from old.session_id
       or new.day is distinct from old.day
       or new.slot is distinct from old.slot
       or new.school_id is distinct from old.school_id then
      raise exception 'an attendance mark keeps its child, Section and day (mark %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
  end if;

  if tg_op = 'INSERT' then
    v_marks := (select auth.uid()) is not null;
  else
    v_marks := (select auth.uid()) is not null
      and (new.status is distinct from old.status or new.notes is distinct from old.notes);
  end if;
  if v_marks then
    if new.day > v_today then
      raise exception 'attendance is taken on the day, not before it'
        using errcode = 'check_violation', hint = 'attendance_future';
    end if;
    if new.day < v_today - 6 then
      raise exception 'attendance older than seven days is not changed'
        using errcode = 'check_violation', hint = 'attendance_locked';
    end if;
  end if;

  -- The marker is whoever set the status; a note alone leaves it, and so does
  -- Rahat's housekeeping. Never taken from the request.
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if (select auth.uid()) is not null then
      new.marked_by := public.my_staff_id(new.school_id);
      new.marked_at := now();
    elsif tg_op = 'UPDATE' then
      new.marked_by := null;
      new.marked_at := null;
    end if;
  else
    new.marked_by := old.marked_by;
    new.marked_at := old.marked_at;
  end if;

  if tg_op = 'UPDATE' then
    return new;
  end if;

  select sec.session_id into v_sec
  from public.sections sec where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    return new;
  end if;
  new.session_id := v_sec.session_id;
  -- The child held a place in this Section that day (#87).
  if not exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.section_id = new.section_id
      and new.day between e.valid_from and coalesce(e.valid_to, new.day)
  ) then
    raise exception 'the child was not in that Section on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'attendance_needs_place';
  end if;
  return new;
end;
$$;
revoke execute on function public.attendance_guard() from public, anon, authenticated;

-- marks_guard, re-poured from 20261003180000_access_rule_in_force.sql.
create or replace function public.marks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_test record;
begin
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'marks.enter') then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.assessment_id is distinct from old.assessment_id
    or new.student_id is distinct from old.student_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a mark keeps its test and its child (mark %)', old.id
      using errcode = 'check_violation', hint = 'record_moves';
  end if;

  select a.teaching_group_id, a.max_marks, a.conducted_on into v_test
  from public.assessments a where a.id = new.assessment_id and a.school_id = new.school_id;
  if not found then
    return new;
  end if;
  if new.obtained_marks is not null and new.obtained_marks > v_test.max_marks then
    raise exception 'a mark cannot be above the test''s maximum (mark %)', new.id
      using errcode = 'check_violation', hint = 'mark_over_max';
  end if;

  -- The child is in the test's teaching group (on the day it was held, when
  -- it has one) (#87). A mark already given keeps its child; only a new one
  -- is checked.
  if tg_op = 'INSERT' and not exists (
    select 1 from public.subject_enrollments se
    where se.student_id = new.student_id and se.teaching_group_id = v_test.teaching_group_id
      and se.status = 'active'
      and (v_test.conducted_on is null
           or v_test.conducted_on between se.valid_from and coalesce(se.valid_to, v_test.conducted_on))
  ) then
    raise exception 'the child is not in that test''s teaching group (child %)', new.student_id
      using errcode = 'check_violation', hint = 'mark_needs_membership';
  end if;

  return new;
end;
$$;
revoke execute on function public.marks_guard() from public, anon, authenticated;

-- enrollments_follow, re-poured from 20261001120000_records_on_sections.sql.
create or replace function public.enrollments_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_student_subjects(new.student_id, new.session_id);
  return null;
end;
$$;
revoke execute on function public.enrollments_follow() from public, anon, authenticated;

-- admit_and_place_student, re-poured from 20261001120000_records_on_sections.sql.
create or replace function public.admit_and_place_student(
  p_school_id uuid,
  p_full_name text,
  p_date_of_birth date,
  p_father_name text,
  p_mother_name text,
  p_admission_no text,
  p_class_level_id uuid,
  p_admitted_on date,
  p_section_id uuid default null,
  p_roll_no text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_class uuid := p_class_level_id;
  v_student uuid;
  v_actor uuid;
begin
  if p_full_name is null or btrim(p_full_name) = '' then
    raise exception 'a new child needs a name' using errcode = 'check_violation', hint = 'record_moves';
  end if;
  if p_section_id is not null then
    select sec.class_level_id into v_class
    from public.sections sec where sec.id = p_section_id and sec.school_id = p_school_id;
    if v_class is null or (p_class_level_id is not null and p_class_level_id <> v_class) then
      raise exception 'that Section is not in this school, or is in another Class'
        using errcode = 'check_violation', hint = 'class_unknown';
    end if;
  end if;
  if not exists (
    select 1 from public.class_levels cl where cl.id = v_class and cl.school_id = p_school_id
  ) then
    raise exception 'a child is admitted into a Class of this school' using errcode = 'check_violation', hint = 'class_unknown';
  end if;

  begin
    insert into public.students
      (school_id, full_name, date_of_birth, father_name, mother_name, admission_no, source, entered_via)
    values
      (p_school_id, btrim(p_full_name), p_date_of_birth,
       nullif(btrim(p_father_name), ''), nullif(btrim(p_mother_name), ''),
       nullif(btrim(p_admission_no), ''), 'manual', 'admit_and_place_student')
    returning id into v_student;
  exception when unique_violation then
    raise exception 'that admission number already belongs to another child in this school'
      using errcode = 'unique_violation', hint = 'admission_no_taken';
  end;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = p_school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_actor, 'student', v_student, 'student.created',
          jsonb_build_object('full_name', btrim(p_full_name), 'source', 'manual'));

  return public.admit_student(v_student, v_class, p_admitted_on, p_section_id, p_roll_no);
end;
$$;
revoke execute on function public.admit_and_place_student(uuid, text, date, text, text, text, uuid, date, uuid, text) from public, anon;
grant execute on function public.admit_and_place_student(uuid, text, date, text, text, text, uuid, date, uuid, text) to authenticated;

-- commit_document_identity, re-poured from 20261001120000_records_on_sections.sql.
create or replace function public.commit_document_identity(
  p_school_id uuid,
  p_document_id uuid,
  p_commit_key text,
  p_mode text,
  p_student_id uuid,
  p_class_level_id uuid,
  p_division text,
  p_fields jsonb,
  p_admission_normalized text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor_staff uuid;
  v_student_id uuid;
  v_created boolean := false;
  v_claim_count integer := 0;
  v_key text;
  v_val jsonb;
  v_full_name text;
  v_existing record;
  v_doc record;
  v_holder uuid;
  v_flipped integer;
begin
  select st.id into v_actor_staff
    from public.staff st
   where st.user_id = auth.uid() and st.school_id = p_school_id;
  if v_actor_staff is null then
    raise exception 'not_member: the caller holds no staff row in this school';
  end if;

  if p_mode not in ('new', 'attach') then
    raise exception 'invalid_mode: %', p_mode;
  end if;
  if p_fields is null or jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'invalid_fields: expected a jsonb object';
  end if;

  v_full_name := p_fields->'full_name'->>'value';

  -- ── 1) the gate: flip staged → committed, or report the calm no-op ─────────
  update public.documents d
     set extraction_status = 'committed', commit_key = p_commit_key
   where d.id = p_document_id
     and d.school_id = p_school_id
     and d.extraction_status = 'staged';
  get diagnostics v_flipped = row_count;

  if v_flipped = 0 then
    select d.extraction_status, d.commit_key into v_doc
      from public.documents d
     where d.id = p_document_id and d.school_id = p_school_id;
    if v_doc is null then
      raise exception 'not_found: no such document in this school';
    end if;
    if v_doc.extraction_status = 'committed' then
      select dl.entity_id into v_student_id
        from public.document_links dl
       where dl.document_id = p_document_id
         and dl.school_id = p_school_id
         and dl.entity_type = 'student'
       limit 1;
      return jsonb_build_object(
        'outcome', 'already_committed',
        'idempotent', v_doc.commit_key is not distinct from p_commit_key,
        'student_id', v_student_id
      );
    end if;
    return jsonb_build_object('outcome', 'not_staged', 'status', v_doc.extraction_status);
  end if;

  -- ── 2) the student row, and a new child's admission ─────────────────────────
  if p_mode = 'new' then
    if v_full_name is null or btrim(v_full_name) = '' then
      raise exception 'missing_name: a new student needs a name';
    end if;
    if p_class_level_id is not null then
      if not exists (
        select 1 from public.class_levels cl
         where cl.id = p_class_level_id and cl.school_id = p_school_id
      ) then
        raise exception 'unknown_class: no such Class in this school';
      end if;
    elsif p_division in ('primary', 'secondary') then
      -- The automatic path's marker: a child admitted into no Class yet. The
      -- split itself is no longer stored (20261004120000).
      null;
    else
      raise exception 'missing_class: a new student needs the Class they join';
    end if;
    begin
      insert into public.students
        (school_id, full_name, date_of_birth, father_name, mother_name,
         admission_no, source, entered_via, confidence)
      values
        (p_school_id, btrim(v_full_name),
         (p_fields->'date_of_birth'->>'value')::date,
         p_fields->'father_name'->>'value',
         p_fields->'mother_name'->>'value',
         p_fields->'admission_no'->>'value',
         'document', 'ingestion_commit',
         (p_fields->'full_name'->>'confidence')::numeric)
      returning id into v_student_id;
    exception when unique_violation then
      raise exception 'register_conflict: admission number already belongs to another child in this school';
    end;
    insert into public.student_admissions (school_id, student_id, admitted_on, class_level_id)
    values (p_school_id, v_student_id, (now() at time zone 'Asia/Kolkata')::date, p_class_level_id);
    v_created := true;
  else
    select st.id into v_existing
      from public.students st
     where st.id = p_student_id and st.school_id = p_school_id;
    if v_existing is null then
      raise exception 'stale_resolution: the attach target no longer exists';
    end if;
    v_student_id := p_student_id;
    -- Progressive enrichment, null-only: a corroborating document fills gaps
    -- in the golden record but never overwrites a value already on it — the
    -- claims below carry the full story either way.
    begin
      update public.students st
         set date_of_birth = coalesce(st.date_of_birth, (p_fields->'date_of_birth'->>'value')::date),
             father_name = coalesce(st.father_name, p_fields->'father_name'->>'value'),
             mother_name = coalesce(st.mother_name, p_fields->'mother_name'->>'value'),
             admission_no = coalesce(st.admission_no, p_fields->'admission_no'->>'value')
       where st.id = v_student_id and st.school_id = p_school_id;
    exception when unique_violation then
      raise exception 'register_conflict: admission number already belongs to another child in this school';
    end;
  end if;

  -- ── 3) the external-ID registry (the commit-time register alarm) ────────────
  if p_admission_normalized is not null then
    insert into public.identity_claims
      (school_id, student_id, claim_type, value, source, entered_via,
       confidence, source_document_id)
    values
      (p_school_id, v_student_id, 'admission_no', p_admission_normalized,
       'document', 'ingestion_commit',
       (p_fields->'admission_no'->>'confidence')::numeric, p_document_id)
    on conflict (school_id, claim_type, value) do nothing;

    -- Whoever holds the number now must be THIS student. A different holder —
    -- or one the caller cannot see — aborts
    -- the whole commit; the engine routes it as the register alarm. Fails
    -- toward asking a human, never toward two children sharing a number.
    select ic.student_id into v_holder
      from public.identity_claims ic
     where ic.school_id = p_school_id
       and ic.claim_type = 'admission_no'
       and ic.value = p_admission_normalized;
    if v_holder is distinct from v_student_id then
      raise exception 'register_conflict: admission number already claimed in this school';
    end if;
  end if;

  -- ── 4) the sticky notes (value claims with provenance + confirm-state) ──────
  for v_key, v_val in select key, value from jsonb_each(p_fields) loop
    if v_val->>'value' is null or btrim(v_val->>'value') = '' then
      continue;
    end if;
    if coalesce(v_val->>'source', 'document') = 'document'
       and (v_val->>'grounded')::boolean is distinct from true then
      raise exception 'ungrounded_commit: field % is not grounded and not human-entered', v_key;
    end if;
    insert into public.student_claims
      (school_id, student_id, field, value, status, source, entered_via,
       confidence, source_document_id, source_region, verified_by, verified_at)
    values
      (p_school_id, v_student_id, v_key, btrim(v_val->>'value'),
       coalesce(v_val->>'status', 'unconfirmed'),
       coalesce(v_val->>'source', 'document'), 'ingestion_commit',
       (v_val->>'confidence')::numeric, p_document_id,
       case when jsonb_typeof(v_val->'source_region') = 'object' then v_val->'source_region' end,
       case when v_val->>'status' = 'confirmed' then v_actor_staff end,
       case when v_val->>'status' = 'confirmed' then now() end);
    v_claim_count := v_claim_count + 1;
  end loop;

  -- ── 5) the provenance edge (first and only writer; unique index is the belt)
  -- Its trigger links the form's open tasks to the child (§15, #110).
  insert into public.document_links
    (school_id, document_id, entity_type, entity_id, field, confidence)
  values
    (p_school_id, p_document_id, 'student', v_student_id, null,
     (p_fields->'admission_no'->>'confidence')::numeric);

  -- ── 6) the ledger, inside the same transaction ──────────────────────────────
  if v_created then
    insert into public.events
      (school_id, actor_id, entity_type, entity_id, action, payload, source_document_id)
    values
      (p_school_id, v_actor_staff, 'student', v_student_id, 'student.created',
       jsonb_build_object('full_name', btrim(v_full_name),
                          'class_level_id', p_class_level_id, 'source', 'document'),
       p_document_id);
  end if;
  insert into public.events
    (school_id, actor_id, entity_type, entity_id, action, payload, source_document_id)
  values
    (p_school_id, v_actor_staff, 'document', p_document_id, 'document.committed',
     jsonb_build_object('mode', p_mode, 'student_id', v_student_id,
                        'created', v_created, 'claim_count', v_claim_count,
                        'commit_key', p_commit_key),
     p_document_id);

  return jsonb_build_object(
    'outcome', 'committed',
    'student_id', v_student_id,
    'created', v_created,
    'claim_count', v_claim_count
  );
end;
$$;
revoke execute on function public.commit_document_identity(uuid, uuid, text, text, uuid, uuid, text, jsonb, text) from public, anon, authenticated;

-- ─── §2 what worked the split out and carried it ────────────────────────────

drop trigger if exists class_levels_set_division on public.class_levels;
drop trigger if exists class_levels_division_follows on public.class_levels;
drop trigger if exists sections_division_follows_records on public.sections;
drop trigger if exists schools_current_session_divisions on public.schools;
drop function if exists public.class_levels_set_division();
drop function if exists public.class_levels_division_follows();
drop function if exists public.sections_division_follows_records();
drop function if exists public.schools_current_session_divisions();
drop function if exists public.student_division_follows(uuid);
drop function if exists public.derive_division(smallint);

-- ─── §3 the column ──────────────────────────────────────────────────────────

-- The view selects the column, so it is re-made after the drop.
drop view if exists public.class_roster;

alter table public.students drop column division;
alter table public.student_guardians drop column division;
alter table public.class_levels drop column division;
alter table public.sections drop column division;
alter table public.enrollments drop column division;
alter table public.attendance drop column division;
alter table public.marks drop column division;
-- The parked paperwork tables (#210): no one is granted them.
alter table public.identity_claims drop column division;
alter table public.student_claims drop column division;

-- Every Section's children, for every member of staff, read with the
-- caller's own rules: as 20261003230000 made it, without the split.
create view public.class_roster with (security_invoker = true) as
  select s.id,
         e.section_id,
         e.session_id,
         e.school_id,
         e.roll_no,
         e.id as enrollment_id,
         e.valid_from,
         s.full_name,
         s.admission_no,
         s.archived_at,
         s.verified_at,
         s.source,
         s.confidence
  from public.enrollments e
  join public.students s on s.id = e.student_id and s.school_id = e.school_id
  where e.valid_to is null;
comment on view public.class_roster is
  'Every open place with its child''s name and admission number, read with the caller''s own rules (security invoker). A child''s date of birth and parents'' names are not here: child_record() gives them by the access rule (#64).';
revoke all on public.class_roster from anon;
grant select on public.class_roster to authenticated;
