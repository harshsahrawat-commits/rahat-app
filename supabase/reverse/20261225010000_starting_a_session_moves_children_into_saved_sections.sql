-- Reverse of 20261225010000_starting_a_session_moves_children_into_saved_sections.sql:
-- stops the job, drops its functions, gives the choice of the current session
-- back to the admin alone, and drops the setting and the columns that say what
-- became of a line and a list. A place already made stays made, as any place
-- does, a session already started stays the current one, and a list already done
-- stays done; the ledger keeps its lines.

set lock_timeout = '10s';

-- cron.job is read only inside the if: where pg_cron is not on, it does not exist.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'rahat-next-year-lists';
  end if;
end;
$$;

drop function if exists public.move_into_saved_sections(uuid);
drop function if exists public.carry_out_next_year_lists(timestamptz, interval, uuid);
drop function if exists public.new_year_classes_not_ready(uuid);
drop function if exists public.start_session(uuid);

-- The current session is the admin's alone again (20260922180000).
create or replace function public.schools_current_session_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.current_session_id is not distinct from old.current_session_id then
    return new;
  end if;
  if (select auth.uid()) is not null and not public.is_admin(new.id) then
    raise exception 'only an admin may choose the current session (school %)', new.id
      using errcode = 'insufficient_privilege', hint = 'not_admin';
  end if;
  if new.current_session_id is not null and exists (
    select 1 from public.academic_sessions a
    where a.id = new.current_session_id and a.archived_at is not null
  ) then
    raise exception 'an archived session cannot be the current one (school %)', new.id
      using errcode = 'check_violation', hint = 'archived_session_current';
  end if;
  return new;
end;
$$;

comment on function public.schools_current_session_guard() is
  'Only an admin (or a no-JWT connection) chooses a school''s current session, and never an archived one. Step 3 of the school rebuild.';
drop function if exists public.may_start_session(uuid);

-- Recording a leaving, as 20261223115000 left it.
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
comment on function public.withdraw_student(uuid, date, text) is
  'Withdraws a child from the school: their place ends, marked withdrawn, and their admission ends with the last day and the reason (#78). Nothing is deleted; their parents still see them. Runs as the caller. Step 5a.';
drop function if exists public.record_leaving_before_the_move(uuid, date, text);

alter table public.next_year_list_children
  drop constraint if exists next_year_list_children_result_check,
  drop constraint if exists next_year_list_children_settled_check,
  drop constraint if exists next_year_list_children_placed_from_check,
  drop column if exists result,
  drop column if exists settled_at,
  drop column if exists placed_from,
  drop column if exists last_refusal,
  drop column if exists last_tried_at;
alter table public.next_year_lists
  drop column if exists last_refusal,
  drop column if exists last_tried_at;

-- The setting goes, and with it any school's answer: the validator as 20261224230000 left it.
delete from public.school_settings where key = 'principal_starts_session';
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
    when 'bus_handover_class' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 12 and value::numeric = trunc(value::numeric)
      end
    when 'bus_phone' then jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{10,15}$'
    when 'progress_card_up_to' then
      case when jsonb_typeof(value) <> 'number' then false
           else value::numeric between 0 and 2 and value::numeric = trunc(value::numeric)
      end
    when 'ptm_times' then
      -- The types first, so a value of the wrong shape is refused, never an error.
      case when jsonb_typeof(value) <> 'object'
             or jsonb_typeof(value -> 'from') is distinct from 'string'
             or jsonb_typeof(value -> 'per_slot') is distinct from 'number'
             or jsonb_typeof(value -> 'minutes') is distinct from 'number'
           then false
           else (value ->> 'from') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             and (value -> 'per_slot')::numeric between 1 and 100
             and (value -> 'per_slot')::numeric = trunc((value -> 'per_slot')::numeric)
             and (value -> 'minutes')::numeric between 5 and 240
             and (value -> 'minutes')::numeric = trunc((value -> 'minutes')::numeric)
             and (value - 'from' - 'per_slot' - 'minutes') = '{}'::jsonb
      end
    when 'homework_hand_in' then value in ('"in_class"'::jsonb, '"online_too"'::jsonb)
    when 'next_year_sections_way' then value in ('"keep_together"'::jsonb, '"spread_by_results"'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, by 20261224040000 with bus_phone, by 20261224080000 with progress_card_up_to, by 20261224175000 with ptm_times, by 20261224180000 with homework_hand_in, and by 20261224230000 with next_year_sections_way.';

-- attendance_guard() as 20261208100000 left it.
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
  -- Someone who may not take this register on this day is refused by the
  -- table's policy; say nothing here first.
  if (select auth.uid()) is not null
     and not public.may_take_register(new.section_id, new.day) then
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
