-- The access rule's tidy-up: the database keeps a child's personal details
-- and family to those the rule reaches, places and admissions follow it, and
-- the rules it replaces go.
--
-- WHY THIS EXISTS. The owner's access rule of 3 October 2026 (#64) is in force
-- for attendance, tests, marks and health (20261003180000), and the screens
-- read a child's date of birth, parents' names and the family's contacts
-- through child_record and child_family_contacts (20261003200000). Underneath,
-- any member of staff could still read a child's whole row and the family's
-- records directly, and admitting and placing children followed the role
-- words and the hidden primary/secondary split. The owner decided that
-- admitting a child is the office's work and moving children into Sections a
-- responsibility (Section allotment), that a Section has exactly one Class
-- teacher at a time, and that the admin changes nothing in children's records.
-- This is the contract half: the app deployed before it no longer reads what
-- it closes.
--
-- WHAT IT DOES.
--   §1 A child's date of birth and parents' names are no longer readable from
--      `students` by anyone signed in (column grants): they come only through
--      child_record. Every member of staff still finds every child (name,
--      admission number, the rest of the row). class_roster drops them too.
--   §2 Who writes a child's record: admitting and correcting a child, and
--      recording a child leaving, is pupils.admit (the office by default).
--      A child's first place is the office's; any other place, and every move,
--      needs pupils.place for the Section (Section allotment, or an ability).
--      Subject choices: the office and the child's Class teacher. Admission
--      records are read by the admin, whoever admits or places children, and
--      staff the details rule reaches; subject memberships by the admin, the
--      office, the group's teachers and staff the details rule reaches.
--   §3 The family: guardians and their links are read by the admin, by
--      whoever holds pupils.admit (they record them), and by staff the family
--      rule reaches for one of the guardian's children; written by
--      pupils.admit. A parent's own reads are unchanged.
--   §4 The three record guards on places, admissions and subject choices run
--      for every write the table rules allow (not only the five original
--      kinds'), and stand aside for one they refuse, so the refusal says so.
--   §5 One Class teacher per Section at a time (class_teacher_taken); the
--      co-class teacher is retired (#198), and the access rule's helpers no
--      longer count one as a Class teacher; a post title of another kind is
--      refused (designation_kind_mismatch).
--   §6 The permission codes retired on 3 October are no longer accepted.
--   §7 The older checks the rebuilt rules replaced are dropped, with the
--      rules of the parked paperwork tables that used them (#210: no one is
--      granted those tables).
--
-- HINTS raised here: class_teacher_taken, designation_kind_mismatch.
--
-- Safe for the app deployed before it (#238): no screen reads the closed
-- columns from `students`, and no screen writes places, admissions, subject
-- choices or family records. Production holds no school.

set lock_timeout = '5s';

-- ─── helpers ────────────────────────────────────────────────────────────────

-- The schools where the person holds a code anywhere (has_ability), for table
-- rules that ask once per request.
create or replace function public.schools_i_hold(p_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id from public.my_staffing() me where public.has_ability(me.school_id, p_code);
$$;
revoke execute on function public.schools_i_hold(text) from public, anon;
grant execute on function public.schools_i_hold(text) to authenticated;
comment on function public.schools_i_hold(text) is
  'The schools where the signed-in person holds a permission code anywhere (has_ability). #64.';

-- The children placed today in a Section the person is Class teacher of.
create or replace function public.children_i_class_teach() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.student_id
  from public.enrollments e
  join public.my_responsibilities() r
    on r.school_id = e.school_id and r.code = 'class_teacher' and r.section_id = e.section_id
  where e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
    and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.children_i_class_teach() from public, anon;
grant execute on function public.children_i_class_teach() to authenticated;
comment on function public.children_i_class_teach() is
  'The children placed today in a Section the signed-in person is Class teacher of. #64.';

-- Whether a child has never held a place in a Section of the school: the
-- office places a newly admitted child; every later place is a move.
create or replace function public.child_never_placed(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.enrollments e where e.student_id = p_student);
$$;
revoke execute on function public.child_never_placed(uuid) from public, anon;
grant execute on function public.child_never_placed(uuid) to authenticated;
comment on function public.child_never_placed(uuid) is
  'Whether a child has never held a place in a Section: the office''s first placement after admitting them. #64.';

-- The guardians linked to a child the family rule reaches for the person. A
-- link the parent denied does not count. (The admin and whoever records
-- families read their school's every guardian: the table rule says so on the
-- row itself, so a record just written is handed back to its writer.)
create or replace function public.guardians_in_scope() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select sg.guardian_id from public.student_guardians sg
  where sg.denied_at is null
    and sg.student_id in (select public.children_in_scope('pupils.family'));
$$;
revoke execute on function public.guardians_in_scope() from public, anon;
grant execute on function public.guardians_in_scope() to authenticated;
comment on function public.guardians_in_scope() is
  'The guardians linked (not denied) to a child the access rule reaches with pupils.family for the signed-in person. #64.';

-- ─── §1 a child's private columns ───────────────────────────────────────────

revoke select on public.students from anon, authenticated;
grant select (
  id, school_id, full_name, admission_no, archived_at, created_at, updated_at,
  division, source, entered_via, confidence, verified_by, verified_at
) on public.students to authenticated;
comment on column public.students.date_of_birth is
  'Read only through child_record() (the access rule, #64): no signed-in person selects it from this table.';
comment on column public.students.father_name is
  'Read only through child_record() (the access rule, #64).';
comment on column public.students.mother_name is
  'Read only through child_record() (the access rule, #64).';

drop policy if exists students_select_school_staff on public.students;
drop policy if exists students_insert_division_scope on public.students;
drop policy if exists students_update_division_scope on public.students;
create policy students_select_staff on public.students
  for select to authenticated
  using (public.is_school_staff(school_id));
create policy students_insert on public.students
  for insert to authenticated
  with check (school_id in (select public.schools_i_hold('pupils.admit')));
create policy students_update on public.students
  for update to authenticated
  using (id in (select public.children_in_scope('pupils.admit')))
  with check (id in (select public.children_in_scope('pupils.admit')));

-- Every Section's children, for every member of staff: without the private
-- columns, which a security-invoker view would otherwise refuse everyone.
drop view if exists public.class_roster;
create view public.class_roster with (security_invoker = true) as
  select s.id,
         e.section_id,
         e.session_id,
         e.school_id,
         e.division,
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

-- ─── §2 places, admissions and subject choices ──────────────────────────────

drop policy if exists enrollments_insert on public.enrollments;
drop policy if exists enrollments_update on public.enrollments;
create policy enrollments_insert on public.enrollments
  for insert to authenticated
  with check (
    section_id in (select public.sections_in_scope('pupils.place'))
    or (school_id in (select public.schools_i_hold('pupils.admit')) and public.child_never_placed(student_id))
  );
create policy enrollments_update on public.enrollments
  for update to authenticated
  using (
    section_id in (select public.sections_in_scope('pupils.place'))
    or school_id in (select public.schools_i_hold('pupils.admit'))
  )
  with check (
    section_id in (select public.sections_in_scope('pupils.place'))
    or school_id in (select public.schools_i_hold('pupils.admit'))
  );

drop policy if exists student_admissions_read on public.student_admissions;
drop policy if exists student_admissions_insert on public.student_admissions;
drop policy if exists student_admissions_update on public.student_admissions;
create policy student_admissions_read on public.student_admissions
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_hold('pupils.admit'))
    or school_id in (select public.schools_i_hold('pupils.place'))
    or student_id in (select public.children_in_scope('pupils.details'))
  );
create policy student_admissions_insert on public.student_admissions
  for insert to authenticated
  with check (school_id in (select public.schools_i_hold('pupils.admit')));
create policy student_admissions_update on public.student_admissions
  for update to authenticated
  using (school_id in (select public.schools_i_hold('pupils.admit')))
  with check (school_id in (select public.schools_i_hold('pupils.admit')));

drop policy if exists subject_enrollments_read on public.subject_enrollments;
drop policy if exists subject_enrollments_insert on public.subject_enrollments;
drop policy if exists subject_enrollments_update on public.subject_enrollments;
create policy subject_enrollments_read on public.subject_enrollments
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_hold('pupils.admit'))
    or teaching_group_id in (select public.groups_i_teach())
    or student_id in (select public.children_in_scope('pupils.details'))
  );
create policy subject_enrollments_insert on public.subject_enrollments
  for insert to authenticated
  with check (
    school_id in (select public.schools_i_hold('pupils.admit'))
    or student_id in (select public.children_i_class_teach())
  );
create policy subject_enrollments_update on public.subject_enrollments
  for update to authenticated
  using (
    school_id in (select public.schools_i_hold('pupils.admit'))
    or student_id in (select public.children_i_class_teach())
  )
  with check (
    school_id in (select public.schools_i_hold('pupils.admit'))
    or student_id in (select public.children_i_class_teach())
  );

-- ─── §3 the family ──────────────────────────────────────────────────────────

drop policy if exists guardians_select_school_staff on public.guardians;
drop policy if exists guardians_insert_privileged on public.guardians;
drop policy if exists guardians_update_privileged on public.guardians;
create policy guardians_select_staff on public.guardians
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_hold('pupils.admit'))
    or id in (select public.guardians_in_scope())
  );
create policy guardians_insert on public.guardians
  for insert to authenticated
  with check (school_id in (select public.schools_i_hold('pupils.admit')));
create policy guardians_update on public.guardians
  for update to authenticated
  using (school_id in (select public.schools_i_hold('pupils.admit')))
  with check (school_id in (select public.schools_i_hold('pupils.admit')));

drop policy if exists student_guardians_school_scope on public.student_guardians;
create policy student_guardians_select_staff on public.student_guardians
  for select to authenticated
  using (
    school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_hold('pupils.admit'))
    or student_id in (select public.children_in_scope('pupils.family'))
  );
create policy student_guardians_insert on public.student_guardians
  for insert to authenticated
  with check (school_id in (select public.schools_i_hold('pupils.admit')));
create policy student_guardians_update on public.student_guardians
  for update to authenticated
  using (school_id in (select public.schools_i_hold('pupils.admit')))
  with check (school_id in (select public.schools_i_hold('pupils.admit')));
create policy student_guardians_delete on public.student_guardians
  for delete to authenticated
  using (school_id in (select public.schools_i_hold('pupils.admit')));

-- ─── §4 the record guards ───────────────────────────────────────────────────
-- Re-poured from 20261001120000 with only their first rule changed: they
-- stand aside for a person's write the table rules refuse (so the refusal
-- says "not allowed"), and run for every write the rules allow and for
-- Rahat's own follow-up writes.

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
    -- The split is the Section's, never the caller's.
    select sec.division into new.division from public.sections sec where sec.id = new.section_id;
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

  -- INSERT. The Section gives the session and the split.
  select sec.session_id, sec.division, ses.starts_on, ses.ends_on into v_sec
  from public.sections sec
  join public.academic_sessions ses on ses.id = sec.session_id and ses.school_id = sec.school_id
  where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    -- The foreign key refuses it with its own message.
    return new;
  end if;
  new.session_id := v_sec.session_id;
  new.division := v_sec.division;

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

create or replace function public.student_admissions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Whoever may not admit children is refused by the table rules instead.
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'pupils.admit') then
    return new;
  end if;
  -- Serialise changes to one child's admissions and places.
  perform 1 from public.students where id = new.student_id for no key update;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id or new.school_id is distinct from old.school_id then
      raise exception 'an admission keeps its child (admission %)', old.id
        using errcode = 'check_violation', hint = 'record_moves';
    end if;
    -- Dated, never overwritten: the start stays; an open admission may be
    -- ended once; the Class admitted into and a leaving reason may be
    -- corrected.
    if new.admitted_on is distinct from old.admitted_on
       or (old.left_on is not null and new.left_on is distinct from old.left_on) then
      raise exception 'an admission''s dates are fixed once recorded (admission %)', old.id
        using errcode = 'check_violation', hint = 'admission_is_dated';
    end if;
    if old.left_on is null and new.left_on is not null then
      if exists (
        select 1 from public.enrollments e
        where e.admission_id = new.id and e.valid_to is null
      ) then
        raise exception 'end the child''s place in a Section before the admission (admission %)', new.id
          using errcode = 'check_violation', hint = 'admission_has_open_place';
      end if;
      if exists (
        select 1 from public.enrollments e
        where e.admission_id = new.id and e.valid_to > new.left_on
      ) then
        raise exception 'a place would last beyond the last day at school (admission %)', new.id
          using errcode = 'check_violation', hint = 'place_after_leaving';
      end if;
    end if;
    return new;
  end if;

  -- A child's admissions never overlap; the unique index keeps one open.
  if exists (
    select 1 from public.student_admissions a
    where a.student_id = new.student_id and a.id <> new.id
      and daterange(a.admitted_on, a.left_on, '[]') && daterange(new.admitted_on, new.left_on, '[]')
  ) then
    raise exception 'this child already has an admission covering those dates (child %)', new.student_id
      using errcode = 'check_violation', hint = 'admission_overlaps';
  end if;
  return new;
end;
$$;
revoke execute on function public.student_admissions_guard() from public, anon, authenticated;

create or replace function public.subject_enrollments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group record;
  v_ses record;
begin
  -- Subject choices are recorded by the office (pupils.admit) and the
  -- child's Class teacher; anyone else is refused by the table rules instead
  -- (the test mirrors subject_enrollments_insert and _update). Rahat's own
  -- whole-Section memberships, written from another record's trigger, are
  -- checked whoever set them off.
  if (select auth.uid()) is not null and pg_trigger_depth() = 1
     and not public.has_ability(new.school_id, 'pupils.admit')
     and new.student_id not in (select public.children_i_class_teach()) then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.student_id is distinct from old.student_id
       or new.session_id is distinct from old.session_id
       or new.subject_id is distinct from old.subject_id
       or new.school_id is distinct from old.school_id
       or new.source is distinct from old.source
       or new.status is distinct from old.status
       or new.valid_from is distinct from old.valid_from
       or (old.teaching_group_id is not null and new.teaching_group_id is distinct from old.teaching_group_id)
       or (old.valid_to is not null and new.valid_to is distinct from old.valid_to) then
      raise exception 'a subject membership is dated: it can be given its group once, and ended once (membership %)', old.id
        using errcode = 'check_violation', hint = 'membership_is_dated';
    end if;
    if old.valid_to is null and new.valid_to is not null and new.teaching_group_id is not null and exists (
      select 1
      from public.marks mk
      join public.assessments a on a.id = mk.assessment_id
      where mk.student_id = new.student_id and a.teaching_group_id = new.teaching_group_id
        and a.conducted_on > new.valid_to
        and not exists (
          select 1 from public.subject_enrollments o
          where o.student_id = new.student_id and o.teaching_group_id = new.teaching_group_id
            and o.id <> new.id and o.status = 'active'
            and a.conducted_on between o.valid_from and coalesce(o.valid_to, a.conducted_on)
        )
    ) then
      raise exception 'this child has marks in that group after that day (membership %)', new.id
        using errcode = 'check_violation', hint = 'membership_would_strand_marks';
    end if;
  end if;

  select ses.starts_on, ses.ends_on into v_ses
  from public.academic_sessions ses where ses.id = new.session_id and ses.school_id = new.school_id;
  if found and (new.valid_from < v_ses.starts_on or new.valid_from > v_ses.ends_on
                or (new.valid_to is not null and new.valid_to > v_ses.ends_on)) then
    raise exception 'a subject membership lies inside its session (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_outside_session';
  end if;

  -- A group (new, or given now) teaches this subject, and draws from a Section
  -- the child is placed in on the membership's first day.
  if new.teaching_group_id is not null
     and (tg_op = 'INSERT' or old.teaching_group_id is null) then
    select g.subject_id, g.closed_on into v_group
    from public.teaching_groups g
    where g.id = new.teaching_group_id and g.school_id = new.school_id;
    if found then
      if v_group.closed_on is not null and new.valid_from > v_group.closed_on then
        raise exception 'that teaching group has closed (child %)', new.student_id
          using errcode = 'check_violation', hint = 'group_closed';
      end if;
      if v_group.subject_id <> new.subject_id then
        raise exception 'that teaching group teaches another subject (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_group_subject';
      end if;
      if not exists (
        select 1
        from public.enrollments e
        join public.teaching_group_sections gs
          on gs.section_id = e.section_id and gs.teaching_group_id = new.teaching_group_id
        where e.student_id = new.student_id
          and new.valid_from between e.valid_from and coalesce(e.valid_to, new.valid_from)
      ) then
        raise exception 'the child is not in a Section that group draws from on that day (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_needs_place';
      end if;
    end if;
  elsif tg_op = 'INSERT' and not exists (
    select 1 from public.enrollments e
    where e.student_id = new.student_id and e.session_id = new.session_id
      and new.valid_from between e.valid_from and coalesce(e.valid_to, new.valid_from)
  ) then
    raise exception 'the child has no place this session on that day (child %)', new.student_id
      using errcode = 'check_violation', hint = 'membership_needs_place';
  end if;

  -- One account of each subject at a time: an exemption, or a choice not yet
  -- in a group, stands alone; grouped memberships (theory and a practical
  -- batch) may sit side by side. Rahat's own whole-Section memberships give
  -- way to an exemption (sync above).
  if tg_op = 'INSERT' and new.valid_to is null then
    if new.teaching_group_id is null then
      if exists (
        select 1 from public.subject_enrollments o
        where o.student_id = new.student_id and o.session_id = new.session_id
          and o.subject_id = new.subject_id and o.valid_to is null
          and (o.teaching_group_id is null or o.source = 'chosen' or new.status <> 'exempt')
      ) then
        raise exception 'this child already has that subject recorded this session (child %)', new.student_id
          using errcode = 'check_violation', hint = 'membership_conflict';
      end if;
    elsif exists (
      select 1 from public.subject_enrollments o
      where o.student_id = new.student_id and o.session_id = new.session_id
        and o.subject_id = new.subject_id and o.valid_to is null and o.teaching_group_id is null
    ) then
      raise exception 'this child is exempt from that subject, or has it recorded without a group (child %)', new.student_id
        using errcode = 'check_violation', hint = 'membership_conflict';
    end if;
  end if;

  -- An exemption cannot start before marks already given in that subject.
  if tg_op = 'INSERT' and new.status = 'exempt' and exists (
    select 1
    from public.marks mk
    join public.assessments a on a.id = mk.assessment_id
    join public.teaching_groups g on g.id = a.teaching_group_id
    where mk.student_id = new.student_id and g.session_id = new.session_id
      and g.subject_id = new.subject_id and a.conducted_on >= new.valid_from
  ) then
    raise exception 'this child has marks in that subject from that day on (child %)', new.student_id
      using errcode = 'check_violation', hint = 'exemption_would_strand_marks';
  end if;
  return new;
end;
$$;
revoke execute on function public.subject_enrollments_guard() from public, anon, authenticated;

-- ─── §5 Class teachers and post titles ──────────────────────────────────────

-- The co-class teacher is retired (#198): any open one ends yesterday (none
-- on production), and Rahat no longer knows the code, so none is given again.
update public.responsibility_assignments
   set valid_to = greatest(valid_from, (now() at time zone 'Asia/Kolkata')::date - 1)
 where code = 'co_class_teacher' and valid_to is null;
delete from public.vocab where school_id is null and domain = 'responsibility' and code = 'co_class_teacher';

-- The access rule's three set and yes/no helpers (20261003180000), re-poured
-- with one change: a responsibility coded co_class_teacher no longer counts
-- as the Section's Class teacher. Without it, a school that added its own
-- "Co-class teacher" to its list (the code is free again) would hand that
-- person a Class teacher's reach.
create or replace function public.sections_in_scope(p_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities(p_code)),
  resp as (select * from public.my_responsibilities()),
  taught as (
    select gs.section_id
    from public.teaching_group_sections gs
    where gs.teaching_group_id in (select public.groups_i_teach())
  )
  select sec.id
  from public.sections sec
  join me on me.school_id = sec.school_id
  where not exists (
      select 1 from abil a
      where a.school_id = sec.school_id and not a.given
        and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id)
    )
    and (
      exists (
        select 1 from abil a
        where a.school_id = sec.school_id and a.given
          and (a.scope = 'school' or sec.class_level_id = any(a.class_level_ids) or a.section_id = sec.id)
      )
      or (p_code = any(me.codes) and (
        (me.reach = 'own' and p_code in ('attendance.mark', 'attendance.see'))
        or (me.reach = 'school' and (
          not exists (select 1 from resp r where r.school_id = sec.school_id and r.code = 'in_charge')
          or exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
          )
        ))
        or (me.reach = 'own' and (
          exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'class_teacher' and r.section_id = sec.id
          )
          or exists (
            select 1 from resp r
            where r.school_id = sec.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
          )
          or sec.id in (select section_id from taught)
        ))
      ))
      or (p_code = 'pupils.place' and exists (
        select 1 from resp r
        where r.school_id = sec.school_id and r.code = 'section_allotment'
          and (r.class_level_ids is null or sec.class_level_id = any(r.class_level_ids))
      ))
      or (p_code = 'marks.see_published' and exists (
        select 1 from resp r
        where r.school_id = sec.school_id
          and (r.code = 'examination_in_charge'
               or (r.code = 'class_teacher' and r.section_id = sec.id))
      ))
    );
$$;
revoke execute on function public.sections_in_scope(text) from public, anon;
grant execute on function public.sections_in_scope(text) to authenticated;
comment on function public.sections_in_scope(text) is
  'The Sections, in every school the signed-in person works at, within their reach for a permission code: taken-away abilities first, then given ones, then the kind''s ticks and reach (limited to an in-charge''s Classes), then responsibilities. #64.';

create or replace function public.children_in_scope(p_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.my_staffing()),
  abil as (select * from public.my_abilities(p_code)),
  resp as (select * from public.my_responsibilities()),
  taught as (
    select se.student_id
    from public.subject_enrollments se
    where se.teaching_group_id in (select public.groups_i_teach())
      and se.status = 'active'
      and se.valid_from <= (now() at time zone 'Asia/Kolkata')::date
      and (se.valid_to is null or se.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kid as (
    select stu.id, stu.school_id, me.codes, me.reach, place.section_id, place.class_level_id
    from public.students stu
    join me on me.school_id = stu.school_id
    left join lateral (
      select e.section_id, sec.class_level_id
      from public.enrollments e
      join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
      where e.student_id = stu.id and e.school_id = stu.school_id
        and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
        and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
      order by e.valid_from desc
      limit 1
    ) as place on true
  )
  select kid.id
  from kid
  where not exists (
      select 1 from abil a
      where a.school_id = kid.school_id and not a.given
        and (a.scope = 'school' or kid.class_level_id = any(a.class_level_ids) or a.section_id = kid.section_id)
    )
    and (
      exists (
        select 1 from abil a
        where a.school_id = kid.school_id and a.given
          and (a.scope = 'school' or kid.class_level_id = any(a.class_level_ids) or a.section_id = kid.section_id)
      )
      or (p_code = any(kid.codes) and (
        (kid.reach = 'own' and p_code in ('attendance.mark', 'attendance.see'))
        or (kid.reach = 'school' and (
          not exists (select 1 from resp r where r.school_id = kid.school_id and r.code = 'in_charge')
          or exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
          )
        ))
        or (kid.reach = 'own' and (
          exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'class_teacher'
              and r.section_id = kid.section_id
          )
          or exists (
            select 1 from resp r
            where r.school_id = kid.school_id and r.code = 'in_charge'
              and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
          )
          or kid.id in (select student_id from taught)
        ))
      ))
      or (p_code = 'pupils.place' and exists (
        select 1 from resp r
        where r.school_id = kid.school_id and r.code = 'section_allotment'
          and (r.class_level_ids is null or kid.class_level_id = any(r.class_level_ids))
      ))
      or (p_code = 'marks.see_published' and exists (
        select 1 from resp r
        where r.school_id = kid.school_id
          and (r.code = 'examination_in_charge'
               or (r.code = 'class_teacher' and r.section_id = kid.section_id))
      ))
    );
$$;
revoke execute on function public.children_in_scope(text) from public, anon;
grant execute on function public.children_in_scope(text) to authenticated;
comment on function public.children_in_scope(text) is
  'The children, in every school the signed-in person works at, within their reach for a permission code, judged on each child''s place in a Section today (the same order as sections_in_scope). #64.';

create or replace function public.has_ability(s uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_code in ('setup.manage', 'staff.manage') then
      exists (select 1 from public.my_staffing() me where me.school_id = s and me.is_admin)
    else
      exists (select 1 from public.my_staffing() me where me.school_id = s)
      and not exists (
        select 1 from public.my_abilities(p_code) a where a.school_id = s and not a.given and a.scope = 'school'
      )
      and (
        exists (select 1 from public.my_staffing() me where me.school_id = s and p_code = any(me.codes))
        or exists (select 1 from public.my_abilities(p_code) a where a.school_id = s and a.given)
        or (p_code = 'pupils.place' and exists (
          select 1 from public.my_responsibilities() r where r.school_id = s and r.code = 'section_allotment'
        ))
        or (p_code = 'marks.see_published' and exists (
          select 1 from public.my_responsibilities() r
          where r.school_id = s
            and r.code in ('examination_in_charge', 'head_of_department', 'subject_coordinator',
                           'class_teacher')
        ))
      )
  end;
$$;
revoke execute on function public.has_ability(uuid, text) from public, anon;
grant execute on function public.has_ability(uuid, text) to authenticated;
comment on function public.has_ability(uuid, text) is
  'Whether the signed-in person holds a permission code anywhere in a school: by their kind, a given ability or a responsibility, and not taken away school-wide. #64.';

create or replace function public.responsibility_assignments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin(new.school_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.staff_id is distinct from old.staff_id
    or new.code is distinct from old.code
    or new.section_id is distinct from old.section_id
    or new.school_id is distinct from old.school_id
    or new.class_level_ids is distinct from old.class_level_ids
  ) then
    raise exception 'a responsibility keeps its person, its kind, its Section and its Classes (assignment %)', old.id
      using errcode = 'check_violation', hint = 'responsibility_moves';
  end if;
  if not exists (
    select 1 from public.vocab v
    where v.domain = 'responsibility' and v.code = new.code
      and (v.school_id is null or v.school_id = new.school_id)
  ) then
    raise exception 'not a responsibility Rahat or this school knows (code %)', new.code
      using errcode = 'check_violation', hint = 'responsibility_unknown';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.vocab v
    where v.domain = 'responsibility' and v.code = new.code
      and v.school_id = new.school_id and v.archived_at is not null
  ) then
    raise exception 'the school has stopped using this responsibility (code %)', new.code
      using errcode = 'check_violation', hint = 'responsibility_retired';
  end if;
  if new.code = 'class_teacher' and new.section_id is null then
    raise exception 'a Class teacher is Class teacher of a Section (assignment %)', new.id
      using errcode = 'check_violation', hint = 'class_teacher_needs_section';
  end if;
  -- One Class teacher per Section at a time (the owner, 3 October 2026): a
  -- handover ends the old one the day before the new one starts. The Section
  -- is locked so two handovers at once cannot both pass.
  if new.code = 'class_teacher' then
    perform 1 from public.sections sec where sec.id = new.section_id for no key update;
    if exists (
      select 1 from public.responsibility_assignments ra
      where ra.section_id = new.section_id and ra.code = 'class_teacher' and ra.id <> new.id
        and daterange(ra.valid_from, ra.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
    ) then
      raise exception 'the Section already has a Class teacher on those dates (assignment %)', new.id
        using errcode = 'check_violation', hint = 'class_teacher_taken';
    end if;
  end if;
  -- One Class given the old way counts as the in-charge's Classes.
  if new.code = 'in_charge' and new.class_level_ids is null and new.class_level_id is not null then
    new.class_level_ids := array[new.class_level_id];
  end if;
  if new.class_level_ids is not null and (
    cardinality(new.class_level_ids) = 0
    or cardinality(new.class_level_ids) <> (select count(distinct x) from unnest(new.class_level_ids) as x)
    or exists (
      select 1 from unnest(new.class_level_ids) as x
      where not exists (
        select 1 from public.class_levels cl where cl.id = x and cl.school_id = new.school_id
      )
    )
  ) then
    raise exception 'the Classes must be this school''s, each once (assignment %)', new.id
      using errcode = 'check_violation', hint = 'responsibility_class_unknown';
  end if;
  return new;
end;
$$;
comment on function public.responsibility_assignments_guard() is
  'A responsibility''s code is one Rahat or the school knows and still uses; a Class teacher names a Section, and a Section has one at a time; an in-charge''s Classes are this school''s; an assignment keeps its person, code, Section and Classes. Steps 4b, #225 and #64.';
revoke execute on function public.responsibility_assignments_guard() from public, anon, authenticated;

-- A post title tied to a kind is held only by someone on that kind (a title
-- the school ties to no kind fits anyone). The screens check it first (#233).
create or replace function public.staff_designation_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.designation_id is not null and not exists (
    select 1 from public.staff_designations d where d.id = new.designation_id and d.school_id = new.school_id
  ) then
    raise exception 'the designation belongs to another school (staff %)', new.id
      using errcode = 'check_violation', hint = 'designation_moves_school';
  end if;
  if new.designation_id is not null and new.kind_id is not null and exists (
    select 1 from public.staff_designations d
    where d.id = new.designation_id and d.kind_id is not null and d.kind_id <> new.kind_id
  ) then
    raise exception 'the post title belongs to another kind of account (staff %)', new.id
      using errcode = 'check_violation', hint = 'designation_kind_mismatch';
  end if;
  if new.left_on is not null and new.joined_on is not null and new.left_on < new.joined_on then
    raise exception 'a person cannot leave before they joined (staff %)', new.id
      using errcode = 'check_violation', hint = 'staff_left_before_joined';
  end if;
  return new;
end;
$$;
revoke execute on function public.staff_designation_guard() from public, anon, authenticated;
drop trigger if exists staff_b_designation_guard on public.staff;
create trigger staff_b_designation_guard
  before insert or update of designation_id, joined_on, left_on, kind_id on public.staff
  for each row execute function public.staff_designation_guard();

-- ─── §6 the retired permission codes ────────────────────────────────────────

create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.manage',
    'documents.capture', 'tasks.review',
    'reports.issue', 'fees.manage', 'transport.manage', 'library.manage'
  );
$$;

-- ─── §7 the older checks, and the parked paperwork tables' rules ────────────
-- No one is granted the paperwork tables since they were parked (#210, #213),
-- so their rules admitted no one; they go with the checks they used.

drop policy if exists documents_read on public.documents;
drop policy if exists documents_insert on public.documents;
drop policy if exists documents_update on public.documents;
drop policy if exists document_links_read on public.document_links;
drop policy if exists document_links_insert on public.document_links;
drop policy if exists identity_claims_select_scope on public.identity_claims;
drop policy if exists identity_claims_insert_scope on public.identity_claims;
drop policy if exists student_claims_insert_division on public.student_claims;
drop policy if exists student_claims_update_division on public.student_claims;

drop function if exists public.may_change_child(uuid, uuid);
drop function if exists public.in_division(uuid, text);
drop function if exists public.sees_every_child(uuid);
drop function if exists public.has_original_kind(uuid);
drop function if exists public.is_teacher_in(uuid);
