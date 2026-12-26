-- The medical room writes each child's visit (Harsh, 22 December 2026: "Let's
-- build medical room and library").
--
-- WHY THIS EXISTS. At 10:40 Aarav (4-A) comes to the medical room with a
-- headache. Ms Joseph (nurse) gives him water and a rest and sends him back to
-- class. Today Rahat has no place for that: only the standing facts about his
-- health (student_health) and dated notes beside them (student_health_notes),
-- which his family never reads. So his mother hears of it only if someone
-- phones her, and nobody can say who is in the medical room now.
--
-- WHAT IT DOES.
--   §1 medical_visits: one row a visit: the day and the time he came, why,
--      what was given, and how it ended (back to class, or sent home) with the
--      time he left; no ending means he is still in the medical room, and a
--      child has at most one such visit a day. Read as his health is read
--      (student_health_read, D-0029): the admin, and health.see or
--      health.manage within reach; a visit kept from the family (§3) is kept
--      from his own parent on the staff too, unless she wrote it herself.
--      Written only through §2, so nobody signed in rewrites or deletes one.
--   §2 The writes, for the medical room alone (schools_i_record_health(),
--      audit F-003: the admin sees health and never records it):
--      staff_may_add_medical_visit() holds the rule and add_medical_visit()
--      checks it: while the child is at the school, for today only (an older
--      visit goes in as a dated note), at its own time. Each press of Save
--      carries its form's key, so a second press after the line dropped is
--      never a second dose on his record.
--      The family is told of every visit. The nurse can keep one from it only
--      where the school allows that and only once the child has reached the age
--      the school chose (Harsh, 22 December 2026): the admin sets the age, 10 to
--      18, in school_settings (private_visits_from_age; no row: never), and
--      medical_visit_may_be_private() holds the rule. A child with no date of
--      birth in Rahat has not reached it. The rule is asked when the visit is
--      written: a later change of the age or of the date of birth opens no
--      visit that was kept, and closes none.
--      finish_medical_visit() writes how a visit still open ended, and adds to
--      what was given; what was written before stays as it was.
--      medical_visit_in_error() marks a visit written on the wrong child. The
--      row stays, with who said so and when.
--   §3 family_medical_visits(): the child's own family reads his visits. Of
--      one kept from it (told_family false) the family reads nothing, unless he
--      was sent home, when it reads that he was and when, and that the reason
--      was kept back. A visit written by mistake
--      shows only that it was one.
--   §4 medical_visits_to_tell_me(): the visits the signed-in member of staff
--      hears of in "For your information": those of the children she is Class
--      teacher of today, while she reads their health (Harsh, 21 December
--      2026, Q1 a: news of a child's health reaches his Class teacher). The
--      line of a visit kept from the family gives no reason. The admin is told
--      nothing item by item.
--
-- A visit changes nothing in the attendance register, and who may collect a
-- child early stays with the office (audit F-012, F-100).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds a table and functions that the
-- deployed app never reads, and school_setting_is_valid() takes one setting
-- more, every other one as before.
--
-- Its reverse, supabase/reverse/20261223200000_the_medical_room_writes_each_visit.sql,
-- drops them all, the visits and each school's age included.

set lock_timeout = '10s';

-- ─── §1 the visits ───────────────────────────────────────────────────────────
create table public.medical_visits (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  -- The day and the time he came, in India, to the minute.
  came_on date not null,
  came_at timestamptz not null,
  reason text not null check (reason in (
    'fever', 'headache', 'stomach_ache', 'injury', 'breathing', 'regular_medicine', 'unwell', 'other'
  )),
  details text check (char_length(details) between 1 and 500),
  -- Two parts of 500 letters at most: written with the visit, and added when
  -- it ends.
  given text check (char_length(given) between 1 and 1001),
  -- Null: still in the medical room. left_at can be unknown on a visit written
  -- or finished later.
  outcome text check (outcome in ('back_to_class', 'sent_home')),
  left_at timestamptz,
  told_family boolean not null default true,
  -- The names are kept as they were then, so a visit still says who wrote it
  -- after she leaves.
  written_by_staff_id uuid references public.staff(id) on delete set null,
  written_by_name text not null,
  written_at timestamptz not null default clock_timestamp(),
  finished_by_staff_id uuid references public.staff(id) on delete set null,
  finished_by_name text,
  finished_at timestamptz,
  in_error_by_staff_id uuid references public.staff(id) on delete set null,
  in_error_by_name text,
  in_error_at timestamptz,
  -- The key of the form it was saved from, and which of its two times were
  -- typed: an empty one means now, or not known, so a time cleared since then
  -- is a change (review of #1554).
  request_key uuid not null,
  came_typed boolean not null default false,
  left_typed boolean not null default false,
  unique (school_id, request_key),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  check (came_on = (came_at at time zone 'Asia/Kolkata')::date),
  check (reason <> 'other' or details is not null),
  check ((outcome is null) = (finished_at is null)),
  check ((finished_at is null) = (finished_by_name is null)),
  check (left_at is null or (
    outcome is not null and left_at >= came_at and (left_at at time zone 'Asia/Kolkata')::date = came_on
  )),
  check ((in_error_at is null) = (in_error_by_name is null))
);
comment on table public.medical_visits is
  'Each visit of a child to the medical room: when he came, why, what was given, back to class or sent home (no outcome: still there), whether his family is told, who wrote and finished it, and whether it was a wrong entry (Harsh, 22 December 2026). Read as student_health is (D-0029), by his family through family_medical_visits(); written only through add_medical_visit(), finish_medical_visit() and medical_visit_in_error(); 20261223200000.';
comment on column public.medical_visits.told_family is
  'False when the nurse keeps the visit from the family, as medical_visit_may_be_private() allowed when it was written: family_medical_visits() then shows it only if he was sent home, without the reason, and the Class teacher''s line gives no reason either; 20261223200000.';
-- He is in the medical room once at a time.
create unique index medical_visits_one_open_a_day
  on public.medical_visits (student_id, came_on) where outcome is null and in_error_at is null;
create index medical_visits_student_idx on public.medical_visits (student_id, came_at desc);
create index medical_visits_school_day_idx on public.medical_visits (school_id, came_on);

-- Whether the signed-in person is on this child's family at all: the family's
-- sign-in is linked to him, confirmed or not, and however long ago he left.
-- is_guardian_of() asks who may use the family's side today, so its "no" cannot
-- decide what is kept from a parent who also works here (review of #1554).
create function public.linked_to_child(p_school uuid, p_student uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.school_id = p_school
      and sg.student_id = p_student
  );
$$;
revoke execute on function public.linked_to_child(uuid, uuid) from public, anon, service_role;
grant execute on function public.linked_to_child(uuid, uuid) to authenticated;
comment on function public.linked_to_child(uuid, uuid) is
  'Whether the signed-in person''s sign-in is linked to this child as his parent or guardian at all, whatever the state of the link and however long ago he left. For hiding from a parent on the staff what was kept from the family; never for showing (is_guardian_of() decides that); 20261223200000.';

alter table public.medical_visits enable row level security;
grant select on public.medical_visits to authenticated;
-- No insert, update or delete for anyone signed in: §2 is the only way in.
create policy medical_visits_read on public.medical_visits
  for select to authenticated
  using (
    (
      school_id in (select public.schools_i_admin())
      or student_id in (select public.children_in_scope('health.see'))
      or student_id in (select public.children_in_scope('health.manage'))
    )
    -- A visit kept from his family is kept from a parent who works here too,
    -- but never from the nurse who wrote it: she has to finish it.
    and (
      told_family
      or written_by_staff_id in (select public.my_staff_ids())
      or not public.linked_to_child(school_id, student_id)
    )
  );
comment on policy medical_visits_read on public.medical_visits is
  'Read as student_health is (student_health_read, 20261222040000): the admin, and health.see or the medical room''s health.manage within reach (D-0029); but a visit kept from the family never to the child''s own parent on the staff, unless she wrote it.';

-- ─── §2 the writes ───────────────────────────────────────────────────────────
create function public.staff_may_add_medical_visit(p_student uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.students s
    where s.id = p_student
      and s.archived_at is null
      and s.school_id in (select public.schools_i_record_health())
      and s.id in (select public.children_in_scope('health.manage'))
      and public.child_still_at_school(s.school_id, s.id)
  );
$$;
revoke execute on function public.staff_may_add_medical_visit(uuid) from public, anon, service_role;
grant execute on function public.staff_may_add_medical_visit(uuid) to authenticated;
comment on function public.staff_may_add_medical_visit(uuid) is
  'Whether the signed-in person may write a visit to the medical room for this child: only the medical room (schools_i_record_health(), never the admin; audit F-003), while he is on the roll and at the school. add_medical_visit() checks it and the Medical room page asks it; 20261223200000.';

-- The age from which a child may keep a visit between him and the medical room,
-- one more setting of the school's; the others as 20261223140000 left them.
create or replace function public.school_setting_is_valid(setting text, value jsonb)
  returns boolean
  language sql immutable set search_path = '' as $$
  select case setting
    when 'term_for_class' then value in ('"Class"'::jsonb, '"Grade"'::jsonb, '"Standard"'::jsonb)
    when 'term_for_section' then value in ('"Section"'::jsonb, '"Division"'::jsonb)
    when 'pass_mark_percent' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 100 and value::numeric = trunc(value::numeric)
      end
    when 'quiet_hours' then
      case when jsonb_typeof(value) <> 'object' then false
           else coalesce(
             jsonb_typeof(value -> 'from') = 'string'
             and jsonb_typeof(value -> 'to') = 'string'
             and (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'to') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value ->> 'from') <> (value ->> 'to')
             and (value - 'from' - 'to') = '{}'::jsonb,
             false)
      end
    when 'parents_may_message' then value in ('"all_staff"'::jsonb, '"child_staff"'::jsonb)
    when 'standing_answer_hours' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 168 and value::numeric = trunc(value::numeric)
      end
    when 'cover_max_a_day' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 8 and value::numeric = trunc(value::numeric)
      end
    when 'cover_principal' then value in ('"never"'::jsonb, '"last"'::jsonb)
    when 'cover_order' then value in ('"knows_the_class"'::jsonb, '"fewest_covers"'::jsonb)
    when 'late_work_step_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 1 and 5 and value::numeric = trunc(value::numeric)
      end
    when 'staff_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 180 and value::numeric = trunc(value::numeric)
      end
    when 'family_notice_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 60 and value::numeric = trunc(value::numeric)
      end
    when 'leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 14 and value::numeric = trunc(value::numeric)
      end
    when 'family_leaver_access_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 365 and value::numeric = trunc(value::numeric)
      end
    when 'long_leave_plan_days' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 2 and 90 and value::numeric = trunc(value::numeric)
      end
    when 'early_collection' then value in ('"parents_only"'::jsonb, '"family_list"'::jsonb, '"office_list"'::jsonb)
    when 'private_visits_from_age' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 10 and 18 and value::numeric = trunc(value::numeric)
      end
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, and by 20261223200000 with private_visits_from_age.';

create function public.medical_visit_may_be_private(p_student uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.staff_may_add_medical_visit(p_student) and exists (
    select 1
    from public.students s
    join public.school_settings ss on ss.school_id = s.school_id and ss.key = 'private_visits_from_age'
    where s.id = p_student
      -- On the birthday itself he has reached the age; born on 29 February, on
      -- 28 February of a year without one, as the Majority Act counts it.
      and s.date_of_birth + make_interval(years => (ss.value #>> '{}')::numeric::integer)
          <= (now() at time zone 'Asia/Kolkata')::date
  );
$$;
revoke execute on function public.medical_visit_may_be_private(uuid) from public, anon, service_role;
grant execute on function public.medical_visit_may_be_private(uuid) to authenticated;
comment on function public.medical_visit_may_be_private(uuid) is
  'Whether a visit of this child written today may be kept from his family (Harsh, 22 December 2026): only at a school that chose an age for it (school_settings private_visits_from_age; no row: never), once he has reached it, and never without his date of birth. False for whoever may not write his visits, so it tells nobody else his age. add_medical_visit() checks it and the Medical room page asks it; 20261223200000.';

-- What was typed, without the blanks at either end, line breaks and the
-- no-break space included; null when nothing is left.
create function public.medical_visit_words(p_typed text)
returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(replace(p_typed, E'\r\n', E'\n'), E' \t\n\r\f\x0b\u00a0\u200b\ufeff'), '');
$$;
revoke execute on function public.medical_visit_words(text) from public, anon, authenticated, service_role;
comment on function public.medical_visit_words(text) is
  'The words typed in a visit to the medical room, trimmed of every kind of blank, or null when nothing is left. For add_medical_visit(), finish_medical_visit() and medical_visit_in_error() only; 20261223200000.';

create function public.add_medical_visit(
  p_student uuid,
  p_reason text,
  p_details text,
  p_given text,
  p_came_at timestamptz,
  p_outcome text,
  p_left_at timestamptz,
  p_tell_family boolean,
  p_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_came timestamptz := date_trunc('minute', coalesce(p_came_at, now()));
  v_left timestamptz := date_trunc('minute', p_left_at);
  v_details text := public.medical_visit_words(p_details);
  v_given text := public.medical_visit_words(p_given);
  v_me uuid;
  v_name text;
  v_id uuid;
  v_saved public.medical_visits;
begin
  select s.school_id into v_school
  from public.students s
  where s.id = p_student and public.staff_may_add_medical_visit(p_student);
  if v_school is null then
    raise exception 'only the medical room writes a child''s visit, while he is at the school'
      using errcode = 'insufficient_privilege';
  end if;
  v_me := public.my_staff_id(v_school);

  -- A second press of the same Save finds the visit the first one wrote; two
  -- at once wait their turn on the key. With anything changed since, she is
  -- told that the first is saved rather than that the change is. So is she when
  -- the visit was finished or marked as a wrong entry in between.
  if p_key is null then
    raise exception 'each form carries its own key'
      using errcode = 'invalid_parameter_value', hint = 'key';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('medical_visit:' || v_school::text || ':' || p_key::text, 0));
  select * into v_saved from public.medical_visits v
  where v.school_id = v_school and v.request_key = p_key;
  if found then
    if v_saved.written_by_staff_id is not distinct from v_me
      and v_saved.student_id = p_student
      and v_saved.reason is not distinct from p_reason
      and v_saved.details is not distinct from v_details
      and v_saved.given is not distinct from v_given
      and v_saved.outcome is not distinct from p_outcome
      and v_saved.came_typed = (p_came_at is not null)
      and (p_came_at is null or v_saved.came_at = v_came)
      and v_saved.left_typed = (p_left_at is not null)
      and (p_left_at is null or v_saved.left_at is not distinct from v_left)
      and v_saved.told_family = coalesce(p_tell_family, true)
      and v_saved.in_error_at is null
    then
      return v_saved.id;
    end if;
    raise exception 'this visit is already saved'
      using errcode = 'unique_violation', hint = 'saved';
  end if;

  if not coalesce(p_tell_family, true) and not public.medical_visit_may_be_private(p_student) then
    raise exception 'the family is told of every visit of this child'
      using errcode = 'invalid_parameter_value', hint = 'tell_family';
  end if;
  if p_reason is null or p_reason not in (
    'fever', 'headache', 'stomach_ache', 'injury', 'breathing', 'regular_medicine', 'unwell', 'other'
  ) then
    raise exception 'say why the child came' using errcode = 'invalid_parameter_value', hint = 'reason';
  end if;
  if char_length(v_details) > 500 or (p_reason = 'other' and v_details is null) then
    raise exception 'write what happened, at most 500 letters'
      using errcode = 'invalid_parameter_value', hint = 'details';
  end if;
  if char_length(v_given) > 500 then
    raise exception 'write what was given, at most 500 letters'
      using errcode = 'invalid_parameter_value', hint = 'given';
  end if;
  if v_came > now() or (v_came at time zone 'Asia/Kolkata')::date <> v_today then
    raise exception 'a visit is written for today, not for later; an older one goes in as a dated note'
      using errcode = 'invalid_parameter_value', hint = 'came_at';
  end if;
  if p_outcome is not null and p_outcome not in ('back_to_class', 'sent_home') then
    raise exception 'the visit ended back in class or with the child sent home'
      using errcode = 'invalid_parameter_value', hint = 'outcome';
  end if;
  -- A visit written as it happens ends now; one written later, without the
  -- time he left, keeps that time unknown.
  if p_outcome is not null and v_left is null and p_came_at is null then
    v_left := v_came;
  end if;
  if v_left is not null and (p_outcome is null or v_left < v_came or v_left > now()) then
    raise exception 'he left after he came, and not later than now'
      using errcode = 'invalid_parameter_value', hint = 'left_at';
  end if;
  if p_outcome is null and exists (
    select 1 from public.medical_visits v
    where v.student_id = p_student and v.came_on = v_today
      and v.outcome is null and v.in_error_at is null
  ) then
    raise exception 'the child is already in the medical room'
      using errcode = 'unique_violation', hint = 'open';
  end if;

  select public.medical_visit_words(st.full_name) into v_name from public.staff st where st.id = v_me;
  v_name := coalesce(v_name, 'Medical room');

  insert into public.medical_visits (
    school_id, student_id, came_on, came_at, reason, details, given, outcome, left_at, told_family,
    written_by_staff_id, written_by_name, finished_by_staff_id, finished_by_name, finished_at,
    request_key, came_typed, left_typed
  ) values (
    v_school, p_student, v_today, v_came, p_reason, v_details, v_given, p_outcome, v_left,
    coalesce(p_tell_family, true),
    v_me, v_name,
    case when p_outcome is not null then v_me end,
    case when p_outcome is not null then v_name end,
    case when p_outcome is not null then clock_timestamp() end,
    p_key, p_came_at is not null, p_left_at is not null
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.add_medical_visit(uuid, text, text, text, timestamptz, text, timestamptz, boolean, uuid) from public, anon, service_role;
grant execute on function public.add_medical_visit(uuid, text, text, text, timestamptz, text, timestamptz, boolean, uuid) to authenticated;
comment on function public.add_medical_visit(uuid, text, text, text, timestamptz, text, timestamptz, boolean, uuid) is
  'Writes a child''s visit to the medical room, for whoever staff_may_add_medical_visit() allows: the reason (other needs words), what was given, when he came (null: now; today only), how it ended (null: still there, one such visit a day) and when he left, and whether his family is told (null: yes; no only where medical_visit_may_be_private() allows it). The same press again (p_key, the form''s) returns the visit it saved. Returns the new row''s id; 20261223200000.';

-- The visit the signed-in person may finish or mark as a wrong entry, locked:
-- any visit of a child the medical room looks after, whoever wrote it, and
-- after his last day too.
create function public.medical_visit_to_change(p_visit uuid)
returns public.medical_visits
language sql security definer set search_path = '' as $$
  select v.*
  from public.medical_visits v
  where v.id = p_visit
    and v.school_id in (select public.schools_i_record_health())
    and v.student_id in (select public.children_in_scope('health.manage'))
  for update of v;
$$;
revoke execute on function public.medical_visit_to_change(uuid) from public, anon, authenticated, service_role;
comment on function public.medical_visit_to_change(uuid) is
  'One visit, locked, when the signed-in person works in the medical room that looks after the child; else nothing. For finish_medical_visit() and medical_visit_in_error() only; 20261223200000.';

create function public.finish_medical_visit(
  p_visit uuid,
  p_outcome text,
  p_given text,
  p_left_at timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.medical_visits;
  v_left timestamptz := date_trunc('minute', p_left_at);
  v_given text := public.medical_visit_words(p_given);
  v_me uuid;
  v_name text;
begin
  select * into v_row from public.medical_visit_to_change(p_visit);
  if v_row.id is null then
    raise exception 'only the medical room finishes a child''s visit'
      using errcode = 'insufficient_privilege';
  end if;
  if v_row.outcome is not null or v_row.in_error_at is not null then
    raise exception 'this visit is already finished'
      using errcode = 'object_not_in_prerequisite_state', hint = 'finished';
  end if;
  if p_outcome is null or p_outcome not in ('back_to_class', 'sent_home') then
    raise exception 'the visit ended back in class or with the child sent home'
      using errcode = 'invalid_parameter_value', hint = 'outcome';
  end if;
  if char_length(v_given) > 500 then
    raise exception 'write what was given, at most 500 letters'
      using errcode = 'invalid_parameter_value', hint = 'given';
  end if;
  -- Finished the same day without a time, he leaves now; finished on a later
  -- day, the time stays unknown unless she says it.
  if v_left is null and v_row.came_on = (now() at time zone 'Asia/Kolkata')::date then
    v_left := date_trunc('minute', now());
  end if;
  if v_left is not null and (
    v_left < v_row.came_at or v_left > now() or (v_left at time zone 'Asia/Kolkata')::date <> v_row.came_on
  ) then
    raise exception 'he left after he came, on the same day, and not later than now'
      using errcode = 'invalid_parameter_value', hint = 'left_at';
  end if;

  v_me := public.my_staff_id(v_row.school_id);
  select public.medical_visit_words(st.full_name) into v_name from public.staff st where st.id = v_me;
  update public.medical_visits v
     set outcome = p_outcome,
         left_at = v_left,
         given = coalesce(v.given || E'\n' || v_given, v.given, v_given),
         finished_by_staff_id = v_me,
         finished_by_name = coalesce(v_name, 'Medical room'),
         finished_at = clock_timestamp()
   where v.id = p_visit;
end;
$$;
revoke execute on function public.finish_medical_visit(uuid, text, text, timestamptz) from public, anon, service_role;
grant execute on function public.finish_medical_visit(uuid, text, text, timestamptz) to authenticated;
comment on function public.finish_medical_visit(uuid, text, text, timestamptz) is
  'Writes how a visit still open ended (back_to_class or sent_home), when he left (null: now, on the same day) and anything more that was given, added after what was written before. Any of the medical room''s staff, once; 20261223200000.';

create function public.medical_visit_in_error(p_visit uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.medical_visits;
  v_me uuid;
  v_name text;
begin
  select * into v_row from public.medical_visit_to_change(p_visit);
  if v_row.id is null then
    raise exception 'only the medical room says a visit was a wrong entry'
      using errcode = 'insufficient_privilege';
  end if;
  if v_row.in_error_at is not null then
    raise exception 'this visit is already marked as a wrong entry'
      using errcode = 'object_not_in_prerequisite_state', hint = 'in_error';
  end if;
  v_me := public.my_staff_id(v_row.school_id);
  select public.medical_visit_words(st.full_name) into v_name from public.staff st where st.id = v_me;
  update public.medical_visits v
     set in_error_at = clock_timestamp(),
         in_error_by_staff_id = v_me,
         in_error_by_name = coalesce(v_name, 'Medical room')
   where v.id = p_visit;
end;
$$;
revoke execute on function public.medical_visit_in_error(uuid) from public, anon, service_role;
grant execute on function public.medical_visit_in_error(uuid) to authenticated;
comment on function public.medical_visit_in_error(uuid) is
  'Marks a visit as a wrong entry (written on the wrong child, say), by any of the medical room''s staff, on any day. The row stays, with who said so and when; the family then reads only that it was a mistake; 20261223200000.';

-- ─── §3 the family reads them ────────────────────────────────────────────────
create function public.family_medical_visits(p_student uuid)
returns table (
  id uuid,
  came_at timestamptz,
  reason text,
  details text,
  given text,
  outcome text,
  left_at timestamptz,
  written_by_name text,
  reason_kept_back boolean,
  in_error_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select v.id, v.came_at,
         case when shown.whole then v.reason end,
         case when shown.whole then v.details end,
         case when shown.whole then v.given end,
         case when v.in_error_at is null then v.outcome end,
         case when v.in_error_at is null then v.left_at end,
         v.written_by_name,
         not v.told_family,
         v.in_error_at
  from public.medical_visits v
  cross join lateral (select v.told_family and v.in_error_at is null as whole) shown
  where v.student_id = p_student
    and public.is_guardian_of(v.school_id, v.student_id)
    -- A visit kept from the family is still told when he was sent home.
    and (v.told_family or v.outcome = 'sent_home')
  order by v.came_at desc, v.id;
$$;
revoke execute on function public.family_medical_visits(uuid) from public, anon, service_role;
grant execute on function public.family_medical_visits(uuid) to authenticated;
comment on function public.family_medical_visits(uuid) is
  'One child''s visits to the medical room, newest first, for his confirmed parent; no row for anyone else. A visit the nurse kept from the family (told_family false) shows only if he was sent home, without the reason (reason_kept_back); a wrong entry shows only that it was one; 20261223200000.';

-- ─── §4 the Class teacher hears of them ──────────────────────────────────────
create function public.medical_visits_to_tell_me(p_since timestamptz)
returns table (
  id uuid,
  school_id uuid,
  student_id uuid,
  student_name text,
  came_at timestamptz,
  reason text,
  outcome text,
  left_at timestamptz,
  told_family boolean,
  in_error_at timestamptz,
  changed_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with me as (
    select m.staff_id, m.school_id from public.my_staffing() m where not m.is_admin
  ),
  recent as (
    select v.*, greatest(v.written_at, v.finished_at, v.in_error_at) as changed_at,
           -- Whoever wrote its last change knows it already.
           case when v.in_error_at is not null then v.in_error_by_staff_id
                when v.finished_at is not null then v.finished_by_staff_id
                else v.written_by_staff_id end as changed_by
    from public.medical_visits v
    where v.school_id in (select me.school_id from me)
      and greatest(v.written_at, v.finished_at, v.in_error_at) >= p_since
  )
  select r.id, r.school_id, r.student_id, s.full_name, r.came_at,
         case when r.told_family and r.in_error_at is null then r.reason end,
         case when r.in_error_at is null then r.outcome end,
         case when r.in_error_at is null then r.left_at end,
         r.told_family, r.in_error_at, r.changed_at
  from recent r
  join me on me.school_id = r.school_id
  join public.students s on s.id = r.student_id and s.school_id = r.school_id
  where r.changed_by is distinct from me.staff_id
    -- The child's Class teacher today, while she reads his health, as
    -- family_changes_to_tell_me() decides it.
    and exists (
      select 1
      from public.enrollments e
      join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
      join public.responsibility_assignments ra
        on ra.school_id = e.school_id and ra.section_id = e.section_id and ra.code = 'class_teacher'
       and ra.valid_from <= (now() at time zone 'Asia/Kolkata')::date
       and (ra.valid_to is null or ra.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
      where e.school_id = r.school_id and e.student_id = r.student_id
        and e.valid_from <= (now() at time zone 'Asia/Kolkata')::date
        and (e.valid_to is null or e.valid_to >= (now() at time zone 'Asia/Kolkata')::date)
        and ra.staff_id = me.staff_id
    )
    and (r.student_id in (select public.children_in_scope('health.see'))
         or r.student_id in (select public.children_in_scope('health.manage')))
    -- Her own child's, kept from his family, is kept from her here too.
    and (r.told_family or not public.linked_to_child(r.school_id, r.student_id))
  order by r.changed_at desc, r.id;
$$;
revoke execute on function public.medical_visits_to_tell_me(timestamptz) from public, anon, service_role;
grant execute on function public.medical_visits_to_tell_me(timestamptz) to authenticated;
comment on function public.medical_visits_to_tell_me(timestamptz) is
  'The visits to the medical room written, finished or marked as a wrong entry since a time that the signed-in member of staff hears of in "For your information": those of the children she is Class teacher of today, while she reads their health (Harsh, 21 December 2026, Q1 a). No reason on a visit kept from the family or a wrong entry; not her own, and never the admin; 20261223200000.';

reset lock_timeout;
