-- A new timetable upload replaces the year's timetable (audit F-157, the
-- owner's pick C7 b, 5 December 2026). Until now the upload in School set-up
-- › Timetable only added lessons beside the week, so a corrected sheet could
-- not take a wrong lesson out. Now, when Mrs Rao (admin) uploads a corrected
-- sheet on Thursday 10 December, 3-A's week from that day is exactly the new
-- sheet: a Hindi lesson the sheet no longer has is gone, and no period shows
-- two lessons. Days before stay as they were, and an exam day's change already
-- set for Tuesday 15 December stays, as the owner said: event and exam days
-- are separate, dated changes for those days only.
--
-- WHY ONE FUNCTION. The replace takes all of it or none: lessons end, others
-- come off, substitutions for dropped lessons are called off and the new
-- lessons go in, in one call, so a refusal halfway leaves the week as it was.
--
-- WHAT replace_timetable(school, session, lessons) DOES, from the day a
-- change starts (today while the session runs, its first day before it
-- starts; refused once it has ended, as the Section's week does):
--   * a dated change stays: a lesson with a last day that starts after that
--     day (an exam day's or an event's lessons);
--   * a lesson the sheet has as it stands (the same group, period, day,
--     teacher and room) stays as it is, with its substitutions;
--   * every other lesson in force that day or later is replaced: one already
--     taught ends the day before, one not taught yet comes off. Its
--     substitutions still standing from that day are called off first, as
--     'timetable_replaced', so the substitute is told. A lesson not taught yet
--     that a substitution names stays on record (lessons_remove_guard), so the
--     upload is refused naming it, as the Section's week refuses removing it;
--   * each row of the sheet is then added from that day, around the days a
--     lesson that stays already holds that box: the lesson as it stands, or a
--     dated change that would clash with it or holds its group's box (the
--     same teacher, the same group, the same room for another group, or the
--     same Section beside a whole-Section lesson),
--     so the exam day keeps its change and the week resumes after it.
-- lessons_guard() still checks every lesson added; its refusal is raised
-- again with the sheet's row ("… (row 14)"), so the screen names the row.
-- Only the admin calls it; it answers what it did.
--
-- Readings: a substitution earlier today on a lesson the new sheet drops is
-- called off too, since the change takes effect from today, as on the
-- Section's week (lessons_guard refuses ending a lesson under a standing
-- substitution). A bounded lesson that starts after the change day is taken
-- for a dated change and kept, whatever its length.
--
-- Safe for the app deployed before it: a new function, and one more reason a
-- substitution may be called off, which no row carries until the new upload
-- runs. Its reverse is
-- supabase/reverse/20261209040000_a_new_timetable_upload_replaces_the_year.sql.

set lock_timeout = '10s';

-- ─── §1 one more reason a substitution is called off ────────────────────────

alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed', 'plan_applied', 'plan_ended', 'notice_plan', 'timetable_replaced'));

-- ─── §2 the replace ─────────────────────────────────────────────────────────

create or replace function public.replace_timetable(p_school uuid, p_session uuid, p_lessons jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_me uuid;
  v_session record;
  v_from date;
  v_old record;
  v_row record;
  v_hole record;
  v_start date;
  v_any boolean;
  v_n int;
  -- The lessons that stay: only these hold a box against the sheet's rows,
  -- so two clashing rows of the sheet still meet lessons_guard().
  v_keep uuid[] := '{}';
  -- Of those, the dated changes: one holds its box for its days whatever group
  -- the sheet puts there, its own included (an exam day's invigilator).
  v_dated uuid[] := '{}';
  v_kept int := 0;
  v_ended int := 0;
  v_removed int := 0;
  v_called_off int := 0;
  v_added int := 0;
  v_already int := 0;
begin
  if not public.is_admin(p_school) then
    raise exception 'only the admin replaces the timetable'
      using errcode = 'insufficient_privilege', hint = 'not_admin';
  end if;
  v_me := public.my_staff_id(p_school);
  if p_lessons is null or jsonb_typeof(p_lessons) <> 'array' or jsonb_array_length(p_lessons) > 3000 then
    raise exception 'the sheet is a list of at most 3,000 lessons'
      using errcode = 'check_violation', hint = 'timetable_sheet';
  end if;

  -- Two uploads at once for one session wait for each other.
  select s.id, s.starts_on, s.ends_on into v_session
  from public.academic_sessions s
  where s.id = p_session and s.school_id = p_school
  for update;
  if not found then
    raise exception 'no such session in this school'
      using errcode = 'check_violation', hint = 'timetable_changed';
  end if;
  v_from := greatest(v_today, v_session.starts_on);
  if v_from > v_session.ends_on then
    raise exception 'the session has ended, so its week stays as it was'
      using errcode = 'check_violation', hint = 'timetable_session_ended';
  end if;

  -- The lessons in force that day or later: kept, or replaced.
  for v_old in
    select l.*
    from public.lessons l
    where l.school_id = p_school and l.session_id = p_session
      and (l.valid_to is null or l.valid_to >= v_from)
    order by l.valid_from, l.id
  loop
    if v_old.valid_from > v_from and v_old.valid_to is not null then
      v_dated := v_dated || v_old.id;
    end if;
    if (v_old.valid_from > v_from and v_old.valid_to is not null)
       or exists (
         select 1 from jsonb_to_recordset(p_lessons) as x(row int, group_id uuid, period_id uuid, weekday int, staff_id uuid, room_id uuid)
         where x.group_id = v_old.teaching_group_id and x.period_id = v_old.period_id and x.weekday = v_old.weekday
           and x.staff_id = v_old.staff_id and x.room_id is not distinct from v_old.room_id
       ) then
      v_keep := v_keep || v_old.id;
      v_kept := v_kept + 1;
      continue;
    end if;
    update public.substitutions s
       set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'timetable_replaced'
     where s.lesson_id = v_old.id and s.school_id = p_school
       and s.cancelled_at is null and s.on_date >= v_from;
    get diagnostics v_n = row_count;
    v_called_off := v_called_off + v_n;
    if v_old.valid_from < v_from then
      update public.lessons set valid_to = v_from - 1 where id = v_old.id;
      v_ended := v_ended + 1;
    elsif exists (select 1 from public.substitutions s where s.lesson_id = v_old.id and s.school_id = p_school) then
      raise exception 'a substitution was arranged for a lesson the new timetable drops, which has not started yet (lesson %)', v_old.id
        using errcode = 'check_violation', hint = 'timetable_cover_on_record';
    else
      delete from public.lessons where id = v_old.id;
      v_removed := v_removed + 1;
    end if;
  end loop;

  -- Each row of the sheet, from that day, around the days a lesson that
  -- stays already holds its box.
  for v_row in
    select x.*
    from jsonb_to_recordset(p_lessons) as x(row int, group_id uuid, period_id uuid, weekday int, staff_id uuid, room_id uuid)
    order by x.row
  loop
    v_start := v_from;
    v_any := false;
    for v_hole in
      select l.valid_from, l.valid_to
      from public.lessons l
      join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
      where l.id = any(v_keep)
        and l.weekday = v_row.weekday and l.period_id = v_row.period_id
        and (
          l.staff_id = v_row.staff_id
          or (l.id = any(v_dated) and l.teaching_group_id = v_row.group_id)
          or (v_row.room_id is not null and l.room_id = v_row.room_id and l.teaching_group_id <> v_row.group_id)
          or (l.teaching_group_id <> v_row.group_id
              and (g.kind = 'whole_section'
                   or exists (select 1 from public.teaching_groups g2
                              where g2.id = v_row.group_id and g2.school_id = p_school and g2.kind = 'whole_section'))
              and exists (select 1 from public.teaching_group_sections a
                          join public.teaching_group_sections b on b.section_id = a.section_id
                          where a.teaching_group_id = l.teaching_group_id and b.teaching_group_id = v_row.group_id))
        )
      order by l.valid_from
    loop
      exit when v_start is null;
      if v_hole.valid_from > v_start then
        perform public.replace_timetable_add(p_school, p_session, v_row.row, v_row.group_id, v_row.period_id,
                                             v_row.weekday, v_row.staff_id, v_row.room_id, v_start, v_hole.valid_from - 1);
        v_any := true;
      end if;
      v_start := case when v_hole.valid_to is null then null else greatest(v_start, v_hole.valid_to + 1) end;
    end loop;
    if v_start is not null and v_start <= v_session.ends_on then
      perform public.replace_timetable_add(p_school, p_session, v_row.row, v_row.group_id, v_row.period_id,
                                           v_row.weekday, v_row.staff_id, v_row.room_id, v_start, null);
      v_any := true;
    end if;
    if v_any then
      v_added := v_added + 1;
    else
      v_already := v_already + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'from', v_from,
    'added', v_added,
    'already_set', v_already,
    'kept', v_kept,
    'ended', v_ended,
    'removed', v_removed,
    'called_off', v_called_off
  );
end;
$$;
revoke execute on function public.replace_timetable(uuid, uuid, jsonb) from public, anon;
grant execute on function public.replace_timetable(uuid, uuid, jsonb) to authenticated;
comment on function public.replace_timetable(uuid, uuid, jsonb) is
  'The admin''s timetable upload (audit F-157): from the day a change starts, the session''s week becomes the sheet. Lessons the sheet has as they stand and dated changes (exam days) stay; every other lesson ends or comes off, its substitutions from that day called off as timetable_replaced; each row is added around the days a lesson that stays holds its box. All or nothing.';

-- One lesson of the sheet, added for some days; lessons_guard()'s refusal is
-- raised again with the sheet's row, so the screen names it.
create or replace function public.replace_timetable_add(
  p_school uuid, p_session uuid, p_row int, p_group uuid, p_period uuid,
  p_weekday int, p_staff uuid, p_room uuid, p_from date, p_to date
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_msg text;
  v_hint text;
begin
  insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
  values (p_school, p_session, p_period, p_weekday, p_group, p_staff, p_room, p_from, p_to);
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  raise exception '% (row %)', v_msg, p_row using errcode = v_state, hint = v_hint;
end;
$$;
revoke execute on function public.replace_timetable_add(uuid, uuid, int, uuid, uuid, int, uuid, uuid, date, date)
  from public, anon, authenticated, service_role;
comment on function public.replace_timetable_add(uuid, uuid, int, uuid, uuid, int, uuid, uuid, date, date) is
  'replace_timetable()''s own step: one lesson of the sheet for some days, its refusal naming the sheet''s row. Callable by nobody else.';

reset lock_timeout;
