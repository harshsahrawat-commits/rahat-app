-- An admission entered by mistake can be taken back (#575; the build plan,
-- decision 18, the owner, 20 November 2026; the Rahat bar's decision 2: "A
-- rewind that would send a child's admission back ends it as entered in
-- error with a trace").
--
-- Until now accepting an application or admitting a child had no way back:
-- the office that accepted Anaya Kapoor when it meant her twin, or put her
-- in 8-B when it meant 8-A, could only record her as leaving, which keeps
-- her on 8-A's register for the rest of the day, keeps her admission number
-- taken and leaves a withdrawal on a child who never came.
--
-- enter_admission_in_error() ends the mistake so that it never stood:
--   * the child's place ends the day before it began (an empty span), so no
--     register, list or count of any day holds the child;
--   * the admission ends, marked entered in error, with who, when and why;
--   * the child's record is hidden from the whole school and from the
--     family (students.archived_at, which every list already respects) and
--     gives its admission number back, kept on the admission for the trace;
--   * an application that was accepted into it goes back to the step it was
--     accepted from, so the office can decide it again;
--   * the ledger records it. Nothing is deleted except the subject
--     memberships the place made, which never held.
-- The family's records (guardians, their links and sign-ins) stay as they
-- are, as #575 asks.
--
-- It is for a fresh mistake, not for a child who came to school: whoever
-- admits children (pupils.admit) may do it within seven days of the day the
-- admission was entered, or any time before the child's first day, and only
-- while no register and no mark holds the child, the child has not moved
-- Section and this is the child's only admission. After that the way out is
-- the dated withdrawal (withdraw_student).
--
-- Safe for the deployed app: two checks on enrollments widen, four columns
-- and three functions are new, possible_same_child() leaves out hidden
-- children (nothing hid a child before this), child_timeline() leaves out a
-- place entered in error (there is none before this), and nothing the
-- deployed app reads changes until someone uses the new function. Its
-- reverse is supabase/reverse/20261120200000_admission_entered_in_error.sql.

set lock_timeout = '5s';

-- ─── the admission keeps the trace ──────────────────────────────────────────

alter table public.student_admissions
  add column entered_in_error_at timestamptz,
  add column entered_in_error_by uuid references public.staff(id) on delete set null,
  add column entered_in_error_note text,
  add column entered_in_error_admission_no text,
  -- Only an ended admission is entered in error, and the rest of the trace
  -- comes with it.
  add constraint student_admissions_error_check check (
    (entered_in_error_at is not null and left_on is not null)
    or (entered_in_error_at is null and entered_in_error_by is null
        and entered_in_error_note is null and entered_in_error_admission_no is null)
  ),
  add constraint student_admissions_error_note_check check (
    entered_in_error_note is null
    or (entered_in_error_note = btrim(entered_in_error_note) and char_length(entered_in_error_note) between 1 and 400)
  );
comment on column public.student_admissions.entered_in_error_at is
  'When the admission was ended as entered in error (enter_admission_in_error); null for every other admission. #575.';
comment on column public.student_admissions.entered_in_error_by is
  'The member of staff who ended it as entered in error.';
comment on column public.student_admissions.entered_in_error_note is
  'What went wrong, in the office''s words, when they gave any.';
comment on column public.student_admissions.entered_in_error_admission_no is
  'The admission number the child''s record held, given back to the school when the admission was entered in error.';

-- ─── a place that never stood ───────────────────────────────────────────────
-- Every reader finds a day's children by "valid_from <= day <= valid_to". A
-- place entered in error ends the day before it began, so no day finds it.

alter table public.enrollments
  drop constraint enrollments_status_check,
  add constraint enrollments_status_check check (
    status in ('active', 'section_changed', 'promoted', 'repeated', 'withdrawn', 'completed', 'entered_in_error')
  ),
  drop constraint enrollments_dates_check,
  add constraint enrollments_dates_check check (
    valid_to is null or valid_to >= valid_from or (status = 'entered_in_error' and valid_to = valid_from - 1)
  ),
  add constraint enrollments_error_never_stood check (status <> 'entered_in_error' or valid_to = valid_from - 1);

-- ─── only Rahat's own function marks either ─────────────────────────────────
-- SECURITY INVOKER on purpose, as subject_enrollments_section_default_is_rahats
-- is: current_user is the API's role for a person's own write and the
-- function owner inside enter_admission_in_error().

create or replace function public.admission_error_is_rahats()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon', 'service_role') then
    return new;
  end if;
  if tg_table_name = 'enrollments' then
    if new.status = 'entered_in_error' then
      raise exception 'a place is ended as entered in error only with its admission (place %)', new.id
        using errcode = 'check_violation', hint = 'admission_error_is_rahats';
    end if;
  elsif tg_op = 'INSERT' then
    if new.entered_in_error_at is not null then
      raise exception 'an admission is entered in error only through enter_admission_in_error'
        using errcode = 'check_violation', hint = 'admission_error_is_rahats';
    end if;
  elsif (new.entered_in_error_at, new.entered_in_error_by, new.entered_in_error_note, new.entered_in_error_admission_no)
        is distinct from
        (old.entered_in_error_at, old.entered_in_error_by, old.entered_in_error_note, old.entered_in_error_admission_no) then
    raise exception 'an admission is entered in error only through enter_admission_in_error (admission %)', old.id
      using errcode = 'check_violation', hint = 'admission_error_is_rahats';
  end if;
  return new;
end;
$$;
revoke execute on function public.admission_error_is_rahats() from public, anon, authenticated, service_role;
comment on function public.admission_error_is_rahats() is
  'Trigger only: a person''s own write never marks an admission or a place entered in error; enter_admission_in_error() does. #575.';
create trigger student_admissions_error_is_rahats
  before insert or update on public.student_admissions
  for each row execute function public.admission_error_is_rahats();
create trigger enrollments_error_is_rahats
  before insert or update on public.enrollments
  for each row execute function public.admission_error_is_rahats();

-- A child whose admission was entered in error is not admitted again on the
-- same record: the office admits the right child, or the same child rightly,
-- as a new one, and the number given back is theirs to use.
create or replace function public.student_admissions_after_error()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Whoever may not admit children is refused by the table rules instead,
  -- as student_admissions_guard() leaves them: answering here first would
  -- tell them a child's record was taken back.
  if (select auth.uid()) is not null and not public.has_ability(new.school_id, 'pupils.admit') then
    return new;
  end if;
  if exists (
    select 1 from public.student_admissions a
    where a.student_id = new.student_id and a.school_id = new.school_id and a.entered_in_error_at is not null
  ) then
    raise exception 'this child''s admission was entered in error; admit the child as a new one (child %)', new.student_id
      using errcode = 'check_violation', hint = 'child_entered_in_error';
  end if;
  return new;
end;
$$;
revoke execute on function public.student_admissions_after_error() from public, anon, authenticated, service_role;
comment on function public.student_admissions_after_error() is
  'Trigger only: no new admission on a child''s record whose admission was entered in error. #575.';
create trigger student_admissions_after_error
  before insert on public.student_admissions
  for each row execute function public.student_admissions_after_error();

-- ─── ending an admission as entered in error ────────────────────────────────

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
  -- One answer for a child that is not there and a child of a school the
  -- person does not admit for, so the refusal says nothing of either.
  if v_school is null or not public.has_ability(v_school, 'pupils.admit') then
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
revoke execute on function public.enter_admission_in_error(uuid, text) from public, anon;
grant execute on function public.enter_admission_in_error(uuid, text) to authenticated;
comment on function public.enter_admission_in_error(uuid, text) is
  'For whoever holds pupils.admit: ends a child''s only admission as entered in error within seven days of its entry or before the child''s first day, while no register or mark holds the child. The place never stood, the record is hidden and gives its admission number back, an accepted application returns to its earlier step, and the ledger keeps the trace. #575; docs/admissions.md.';

-- ─── a hidden child is not "possibly the same child" ────────────────────────
-- possible_same_child() as 20261005120000 made it, leaving out hidden
-- records: the child admitted again after a mistake is not asked whether
-- they differ from the mistake.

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
    and s.archived_at is null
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
  'For whoever holds pupils.admit: the school''s children with the same admission number, or the same name and date of birth, before a child is admitted; a hidden record (an admission entered in error) is left out. Never returns a date of birth. Step 1 of docs/admissions.md.';

-- ─── the child's story leaves out a place that never stood ──────────────────

-- child_timeline(), as 20261101140000_memory_reads_once.sql made it, but
-- for one line: a place entered in error is not part of the story. The
-- admission and its end ("Entered in error") still are.
create or replace function public.child_timeline(s uuid, p_student uuid)
returns table (happened_on date, at timestamptz, what text, detail text, ref_id uuid)
language sql stable security definer set search_path = '' as $$
  -- Whether the reader may see the child, worked out once: every part of the
  -- story below waits on it.
  with ok as materialized (
    select exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
           and p_student in (select public.children_in_scope('pupils.details')) as yes
  ),
  places as (
    select e.id, e.valid_from, e.valid_to, e.section_id,
           public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.school_id = s and e.student_id = p_student
      -- A place entered in error never stood: it ends the day before it
      -- began, which would read as a move from the Section to itself.
      and e.status <> 'entered_in_error'
  )
  select t.happened_on, t.at, t.what, t.detail, t.ref_id
  from ok, (
    select a.admitted_on as happened_on, null::timestamptz as at, 'admitted' as what, cl.name as detail, a.id as ref_id
      from public.student_admissions a
      join public.class_levels cl on cl.id = a.class_level_id and cl.school_id = a.school_id
     where a.school_id = s and a.student_id = p_student
    union all
    select a.left_on, null, 'left', a.leaving_reason, a.id
      from public.student_admissions a
     where a.school_id = s and a.student_id = p_student and a.left_on is not null
    union all
    select p.valid_from, null, 'placed', p.label, p.section_id from places p
    union all
    select p.valid_to + 1, null, 'left_section', p.label, p.section_id from places p where p.valid_to is not null
    union all
    select greatest(ra.valid_from, p.valid_from), null, 'class_teacher', st.full_name, ra.id
      from places p
      join public.responsibility_assignments ra
        on ra.school_id = s and ra.code = 'class_teacher' and ra.section_id = p.section_id
       and ra.valid_from <= coalesce(p.valid_to, 'infinity'::date)
       and (ra.valid_to is null or ra.valid_to >= p.valid_from)
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    union all
    select (r.shared_at at time zone 'Asia/Kolkata')::date, max(r.shared_at), 'remarks_shared',
           count(*)::text, null::uuid
      from public.remarks r
     where r.school_id = s and r.student_id = p_student and r.shared_at is not null
     group by (r.shared_at at time zone 'Asia/Kolkata')::date
    union all
    select (n.noted_at at time zone 'Asia/Kolkata')::date, n.noted_at, 'note_on_record', n.writer_name, n.chain_id
      from public.record_notes n
     where n.school_id = s and n.student_id = p_student and n.replaces_id is null
  ) t
  where ok.yes
  order by t.happened_on desc, t.at desc nulls last, t.what;
$$;
revoke execute on function public.child_timeline(uuid, uuid) from public, anon;
grant execute on function public.child_timeline(uuid, uuid) to authenticated;
comment on function public.child_timeline(uuid, uuid) is
  'A child''s story by date, newest first, for staff whose details rule reaches the child: admitted (the Class) and left (the reason), each place in a Section and the day after it ended (never a place entered in error), each Class teacher of those places from the day they and the child overlapped, each day a parent-teacher meeting''s remarks were shared (how many), and each note on record (its writer, from when it was first written). Empty for anyone else.';
