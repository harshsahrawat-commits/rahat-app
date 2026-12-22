-- Reverse of 20261222215000_a_move_for_a_later_day_is_planned_and_made_on_its_day.sql:
-- stops the job, drops the three triggers on places and the one on admissions,
-- the planned moves with their functions and trigger, and move_preview(), and
-- puts move_student() back as
-- 20261001120000_records_on_sections.sql left it. A plan still waiting is
-- lost with its table, and the ledger keeps its lines; a move already made
-- stays made, as any move does.

set lock_timeout = '10s';

-- cron.job is read only inside the if: where pg_cron is not on, it does not exist.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'rahat-section-moves';
  end if;
end;
$$;

drop trigger if exists student_admissions_leaving_calls_off_moves on public.student_admissions;
drop function if exists public.student_admissions_leaving_calls_off_moves();
drop trigger if exists enrollments_place_ended_under_a_plan on public.enrollments;
drop function if exists public.enrollments_place_ended_under_a_plan();
drop trigger if exists enrollments_keep_planned_moves on public.enrollments;
drop function if exists public.enrollments_keep_planned_moves();
drop trigger if exists enrollments_child_turn on public.enrollments;
drop function if exists public.enrollments_child_turn();
drop function if exists public.carry_out_section_moves(timestamptz);
drop function if exists public.plan_section_move(uuid, uuid, date, text);
drop function if exists public.call_off_section_move(uuid);
drop table if exists public.section_move_plans;
drop function if exists public.section_move_plans_section_gone();
drop function if exists public.move_preview(uuid, uuid, date);

create or replace function public.move_student(
  p_enrollment_id uuid,
  p_to_section_id uuid,
  p_on date,
  p_roll_no text default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_place record;
  v_to_session uuid;
  v_new uuid;
  v_actor uuid;
begin
  select e.* into v_place from public.enrollments e where e.id = p_enrollment_id;
  if not found or v_place.valid_to is not null then
    raise exception 'only a current place can be moved' using errcode = 'check_violation', hint = 'place_is_dated';
  end if;
  select sec.session_id into v_to_session
  from public.sections sec where sec.id = p_to_section_id and sec.school_id = v_place.school_id;
  if v_to_session is null or v_to_session <> v_place.session_id or p_to_section_id = v_place.section_id then
    raise exception 'a move is to another Section of the same session' using errcode = 'check_violation', hint = 'move_same_session';
  end if;
  if p_on is null or p_on <= v_place.valid_from then
    raise exception 'a move starts after the place it ends began' using errcode = 'check_violation', hint = 'move_date';
  end if;

  update public.enrollments set valid_to = p_on - 1, status = 'section_changed' where id = p_enrollment_id;
  insert into public.enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from, roll_no)
  values (v_place.school_id, v_place.student_id, v_place.admission_id, p_to_section_id, v_to_session, p_on,
          nullif(btrim(p_roll_no), ''))
  returning id into v_new;

  select st.id into v_actor from public.staff st
  where st.user_id = (select auth.uid()) and st.school_id = v_place.school_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_place.school_id, v_actor, 'enrollment', v_new, 'enrollment.moved',
          jsonb_build_object('student_id', v_place.student_id, 'from_enrollment_id', p_enrollment_id,
                             'to_section_id', p_to_section_id, 'on', p_on));
  return v_new;
end;
$$;
comment on function public.move_student(uuid, uuid, date, text) is
  'Moves a child to another Section of the same session from a date: the old place ends the day before, marked section_changed, and a new place begins. Runs as the caller. Step 5a.';
revoke execute on function public.move_student(uuid, uuid, date, text) from public, anon;
grant execute on function public.move_student(uuid, uuid, date, text) to authenticated;
