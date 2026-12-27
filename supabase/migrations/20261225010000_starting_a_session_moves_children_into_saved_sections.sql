-- One person starts the new session, and the saved lists of next year's
-- Sections become places (should-have c46 + b52, audit F-172 a; plan version 2
-- of 22 December 2026, piece C, after 20261224230000).
--
-- WHY THIS EXISTS. Next year's lists say where each child sits; nothing moves
-- a child yet. The owner: only a saved list moves children, with no fallback,
-- and a list saved late takes effect when it is saved, even after the first
-- day (22 December 2026, 14:53Z); the session starts on the school's own date,
-- never a fixed 1 April (19:28Z), and one person starts it, "maybe the admin or
-- the principal", never Rahat by itself (19:30Z). The office plan's A7c: the
-- Class teacher then sees her new list, and the family the new Section and
-- Class teacher.
--
-- WHAT IT ADDS.
--   §1 Who starts a session: the admin always, and the principal where the
--      school gave it to them when it was onboarded, the setting
--      principal_starts_session (no switch in School set-up).
--      may_start_session() answers it, and the guard on the school's current
--      session, which admitted the admin alone, asks it too. The same guard now
--      refuses a session before its own first day in India: until then families,
--      notices, class lists and fees still need this year's Sections.
--   §2 start_session(): the press. It makes that session the school's current
--      one and records who pressed it.
--   §3 What became of each line and each list: next_year_list_children gets
--      result (placed, finished, left, no_place, has_place), settled_at,
--      placed_from and the last refusal; next_year_lists the last refusal of
--      the whole step. Whoever reads the list reads them, so nothing that did
--      not happen is hidden.
--   §4 carry_out_next_year_lists(): for every saved list of a session that has
--      been started, is the current one and has begun in India, each child on
--      it is checked again at that moment:
--        placed in a Section: this year's place ends on that year's last day
--          as promoted (or repeated, on their own Class's list) and the new
--          place starts on the new year's first day, or, when the list or the
--          child's own line was saved after it, on the day of that save;
--        leaving: this year's place ends as completed, and no new place is
--          made (the leaving itself stays the office's to record);
--        left meanwhile, or already given a place: no place, and the line
--          says which;
--        now on another list, or waiting for a Class with no Section yet:
--          nothing, and the line stays as it is;
--        not yet placed (joined after the save): passed over, still on the
--          list for its holder.
--      A child the rules on places refuse keeps their old place, the line
--      keeps the refusal, and the next run tries again.
--      A list is done once no child is left on it, none of its own Class still
--      waits for next year's place, who could yet be handed to it as
--      repeating, and none of the Class below, who could yet be taken back
--      from repeating.
--      One run works for at most 45 seconds before it leaves the next school
--      to the next hour, the school tried longest ago first: a run past the
--      database's own time limit would undo every school's places.
--   §5 move_into_saved_sections(): the same step for one session, run by the
--      app right after the press, so the children move then and not at the next
--      hour. A step of its own: if it fails, the session is still started, and
--      the job makes the places.
--   §6 new_year_classes_not_ready(): for whoever starts the session, in the
--      week before and afterwards, the Classes whose children won't move, or
--      haven't.
--   §7 attendance_guard(): a person records no attendance on a day outside the
--      Section's own session (hint attendance_outside_session). Between the new
--      session's first day and the press, such a mark would hold the child in
--      last year's Section for good.
--   §8 withdraw_student() also takes a last day in last year once the children
--      have moved: the new place goes, or last year's is shortened
--      (record_leaving_before_the_move()). Before, the office could no longer
--      record on 10 April that a child left on 31 March.
--   §9 The job, five minutes past each hour in India: a list saved after the
--      session was started, and a child refused at first.
--
-- WHO RUNS IT. The press and the step after it: may_start_session(). The job:
-- nobody signed in, and not the server's own key.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. New columns nobody writes, new
-- functions, one new setting key, which only widens the validator, and a guard
-- that admits one more person and refuses a session that has not begun, which
-- that app answers with "try again". Its "Make current" writes the school's
-- row as the admin and still works from the first day; the job then moves the
-- children.

set lock_timeout = '10s';

-- ─── §1 who starts a session ────────────────────────────────────────────────
-- As 20261224230000 left it, with principal_starts_session.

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
    when 'principal_starts_session' then value in ('true'::jsonb, 'false'::jsonb)
    else false
  end;
$$;
comment on function public.school_setting_is_valid(text, jsonb) is
  'The settings a school can choose, and their allowed values. Mirrors lib/settings/registry.ts; the RLS suite checks the two agree. Only ever widen it: a CHECK is not re-run on stored rows, so to narrow it, migrate the rows and drop and re-add the constraint in the same migration. Widened by 20261104120000 with quiet_hours, by 20261110150000 with parents_may_message and standing_answer_hours, by 20261115060000 with cover_max_a_day, cover_principal and cover_order, by 20261128100000 with late_work_step_days, by 20261130120000 with staff_notice_days, family_notice_days and leaver_access_days, by 20261209183000 with long_leave_plan_days, by 20261222210000 with early_collection, by 20261223140000 with family_leaver_access_days, by 20261223200000 with private_visits_from_age, by 20261224030000 with bus_handover_class, by 20261224040000 with bus_phone, by 20261224080000 with progress_card_up_to, by 20261224175000 with ptm_times, by 20261224180000 with homework_hand_in, by 20261224230000 with next_year_sections_way, and by 20261225010000 with principal_starts_session.';

-- The admin always; the principal (schools_i_principal()) where the school said so.
create or replace function public.may_start_session(p_school uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin(p_school)
      or (p_school in (select public.schools_i_principal())
          and exists (select 1 from public.school_settings ss
                       where ss.school_id = p_school and ss.key = 'principal_starts_session' and ss.value = 'true'::jsonb));
$$;
revoke execute on function public.may_start_session(uuid) from public, anon, service_role;
grant execute on function public.may_start_session(uuid) to authenticated;
comment on function public.may_start_session(uuid) is
  'Whether the signed-in person starts this school''s sessions: its admin, and its principal where the school gave it to them at onboarding (the setting principal_starts_session; the owner, 22 December 2026). Lane 2 (c46 + b52).';

-- As 20260922180000 made it, with may_start_session() in place of is_admin(),
-- and no session before its first day.
-- The school's row itself stays the admin's to write (schools_admin_update),
-- so the principal reaches this column through start_session() alone.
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
  if (select auth.uid()) is not null and not public.may_start_session(new.id) then
    raise exception 'only whoever starts the school''s sessions may choose the current one (school %)', new.id
      using errcode = 'insufficient_privilege', hint = 'not_admin';
  end if;
  -- Before its first day everyone still works in this year's Sections: families,
  -- notices, class lists and fees all follow the current session. (A school's
  -- first session, made while it sets itself up, replaces nothing.)
  if (select auth.uid()) is not null and old.current_session_id is not null and exists (
    select 1 from public.academic_sessions a
    where a.id = new.current_session_id and a.starts_on > (now() at time zone 'Asia/Kolkata')::date
  ) then
    raise exception 'a session starts from its first day (school %)', new.id
      using errcode = 'check_violation', hint = 'session_not_begun';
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
  'Only whoever starts the school''s sessions (may_start_session(); or a no-JWT connection) chooses its current session: not before that session''s first day in India, unless the school has none yet (hint session_not_begun), and never an archived one. Step 3 of the school rebuild; lane 2 (c46 + b52).';

-- ─── §2 the press ───────────────────────────────────────────────────────────

create or replace function public.start_session(p_session uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_school uuid;
  v_before uuid;
begin
  select ses.school_id into v_school from public.academic_sessions ses where ses.id = p_session;
  -- One answer for a session that is not there and one that is another school's.
  if v_school is null or not public.may_start_session(v_school) then
    raise exception 'only the school''s admin, or its principal where the school said so, starts a session'
      using errcode = 'insufficient_privilege', hint = 'not_session_starter';
  end if;
  select sch.current_session_id into v_before from public.schools sch where sch.id = v_school for update;
  if v_before is not distinct from p_session then
    return;
  end if;
  update public.schools set current_session_id = p_session where id = v_school;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select v_school, st.id, 'academic_session', p_session, 'academic_session.made_current',
         jsonb_build_object('before', v_before)
    from public.staff st where st.school_id = v_school and st.user_id = (select auth.uid());
end;
$$;
revoke execute on function public.start_session(uuid) from public, anon, service_role;
grant execute on function public.start_session(uuid) to authenticated;
comment on function public.start_session(uuid) is
  'The press that starts a session: makes it the school''s current one and records who pressed it (academic_session.made_current). may_start_session() only (hint not_session_starter), and from its first day on (hint session_not_begun); pressing it for the current session does nothing. The children''s places are move_into_saved_sections()''s. Lane 2 (c46 + b52).';

-- ─── §3 what became of a line and a list ────────────────────────────────────

alter table public.next_year_list_children
  add column result text,
  add column settled_at timestamptz,
  add column placed_from date,
  add column last_refusal text,
  add column last_tried_at timestamptz,
  add constraint next_year_list_children_result_check
    check (result is null or result in ('placed', 'finished', 'left', 'no_place', 'has_place')),
  add constraint next_year_list_children_settled_check check ((result is null) = (settled_at is null)),
  add constraint next_year_list_children_placed_from_check
    check (case when result = 'placed' then placed_from is not null else placed_from is null or result is not distinct from 'left' end);
comment on column public.next_year_list_children.result is
  'What starting the new session made of the line: placed (a place in to_section_id from placed_from), finished (this year''s place ended, no new one: leaving), left (the child had left the school, or left before the place began, which then went: placed_from is the day it had begun), no_place (this year''s place was ended by hand) or has_place (someone had already placed them); null while nothing has happened. Lane 2 (c46 + b52).';
comment on column public.next_year_list_children.last_refusal is
  'Why the rules on places refused the child''s new place at last_tried_at (the hint, or the error''s code); the next run tries again. Null once it is made. Lane 2 (c46 + b52).';
alter table public.next_year_lists
  add column last_refusal text,
  add column last_tried_at timestamptz;
comment on column public.next_year_lists.last_refusal is
  'Why the whole step failed at last_tried_at and made no place (the hint, or the error''s code); the next run tries again. Null once it has worked. Lane 2 (c46 + b52).';

-- ─── §4 the places ─────────────────────────────────────────────────────────

create or replace function public.carry_out_next_year_lists(p_now timestamptz default now(), p_for interval default '45 seconds', p_session uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := (p_now at time zone 'Asia/Kolkata')::date;
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_year record;
  v_list public.next_year_lists%rowtype;
  v_child record;
  v_line public.next_year_list_children%rowtype;
  v_place public.enrollments%rowtype;
  v_from date;
  v_hint text;
  v_state text;
  -- One year's counts, added to the run's only when its step holds.
  v_made integer;
  v_kept integer;
  v_placed integer := 0;
  v_refused integer := 0;
  v_done integer := 0;
  v_done_here integer;
  v_failed integer := 0;
begin
  for v_year in
    select ses.id, ses.school_id, ses.starts_on, prev.ends_on as last_day
      from public.academic_sessions ses
      join public.schools sch on sch.id = ses.school_id and sch.current_session_id = ses.id
      join public.academic_sessions prev on prev.id = public.next_year_year_before(ses.id)
     where ses.starts_on <= v_today and ses.ends_on >= v_today and ses.archived_at is null
       and (p_session is null or ses.id = p_session)
       and exists (select 1 from public.next_year_lists l where l.session_id = ses.id and l.status = 'saved')
     order by (select min(coalesce(l.last_tried_at, '-infinity')) from public.next_year_lists l
                where l.session_id = ses.id and l.status = 'saved'), ses.school_id, ses.starts_on
  loop
    v_made := 0;
    v_kept := 0;
    v_done_here := 0;
    begin
      for v_list in
        select l.* from public.next_year_lists l
         where l.session_id = v_year.id and l.status = 'saved'
         order by l.id
           for update
      loop
        for v_child in
          select m.student_id, m.place_id, m.line_id, m.this_year_class_level_id
            from public.next_year_list_members(v_list.id) m
           where m.line_id is not null
           order by m.student_id
        loop
          -- The child's turn, as every move, plan and place takes it, then the
          -- line and the place as they are now: a child moved, placed or gone
          -- since the list was read is passed by, for the next run to see.
          perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || v_child.student_id::text, 0));
          select c.* into v_line from public.next_year_list_children c where c.id = v_child.line_id for update;
          select e.* into v_place from public.enrollments e where e.id = v_child.place_id for update;
          -- (The same conditions as next_year_children_here(), asked of this one
          -- child: that function reads the whole school.)
          if v_line.list_id is distinct from v_list.id or v_line.outcome is null or v_place.valid_to is not null
             or not exists (select 1 from public.student_admissions a
                              join public.students st on st.id = a.student_id
                             where a.id = v_place.admission_id and a.left_on is null and st.archived_at is null)
             or exists (select 1 from public.enrollments n
                         where n.student_id = v_child.student_id and n.session_id = v_year.id) then
            continue;
          end if;
          v_from := greatest(v_year.starts_on,
                             (v_list.saved_at at time zone 'Asia/Kolkata')::date,
                             (v_line.set_at at time zone 'Asia/Kolkata')::date);
          begin
            perform public.end_enrollment(v_place.id, v_year.last_day,
              case when v_line.outcome = 'leaves' then 'completed'
                   when v_child.this_year_class_level_id = v_list.class_level_id then 'repeated'
                   else 'promoted' end);
            if v_line.outcome = 'placed' then
              perform public.place_student(v_child.student_id, v_line.to_section_id, v_from);
              v_made := v_made + 1;
            end if;
            update public.next_year_list_children
               set result = case v_line.outcome when 'placed' then 'placed' else 'finished' end,
                   placed_from = case v_line.outcome when 'placed' then v_from end,
                   settled_at = p_now, last_refusal = null, last_tried_at = p_now
             where id = v_line.id;
          exception
            when others then
              -- Undone with this block: the child keeps this year's place and the line says why.
              get stacked diagnostics v_hint = pg_exception_hint, v_state = returned_sqlstate;
              update public.next_year_list_children
                 set last_refusal = coalesce(nullif(v_hint, ''), v_state), last_tried_at = p_now
               where id = v_line.id;
              v_kept := v_kept + 1;
          end;
        end loop;

        -- A line whose child is among this year's children no more: someone
        -- placed them already, they left, or this year's place was ended by
        -- hand. A child still here whose line no longer counts (their Class was
        -- corrected, or a Section removed) keeps an unsettled line: they are on
        -- another list, or wait for one.
        update public.next_year_list_children c
           set result = case when exists (select 1 from public.enrollments e
                                           where e.student_id = c.student_id and e.session_id = v_year.id)
                             then 'has_place'
                             when exists (select 1 from public.student_admissions a
                                            join public.students st on st.id = a.student_id
                                           where a.id = c.admission_id and a.left_on is null and st.archived_at is null)
                             then 'no_place'
                             else 'left' end,
               settled_at = p_now, last_refusal = null, last_tried_at = p_now
         where c.list_id = v_list.id and c.result is null
           and not exists (select 1 from public.next_year_children_here(v_year.id) h where h.student_id = c.student_id);

        update public.next_year_lists set last_refusal = null, last_tried_at = p_now where id = v_list.id;
      end loop;

      with done as (
        update public.next_year_lists l
           set status = 'done'
         where l.session_id = v_year.id and l.status = 'saved'
           and not exists (select 1 from public.next_year_children_lines(v_year.id) k
                            where l.id = k.line_list_id
                               or l.class_level_id in (k.class_level_id, k.starts_on_class_level_id))
        returning l.id, l.class_level_id
      ), told as (
        insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
        select v_year.school_id, null, 'next_year_list', d.id, 'next_year_list.carried_out',
               jsonb_build_object('class_level_id', d.class_level_id, 'session_id', v_year.id)
          from done d
        returning 1
      )
      select count(*) into v_done_here from told;
      v_placed := v_placed + v_made;
      v_refused := v_refused + v_kept;
      v_done := v_done + v_done_here;
    exception
      when others then
        -- The whole of this school's step is undone; its lists say why, and the
        -- next run tries again.
        get stacked diagnostics v_hint = pg_exception_hint, v_state = returned_sqlstate;
        update public.next_year_lists
           set last_refusal = coalesce(nullif(v_hint, ''), v_state), last_tried_at = p_now
         where session_id = v_year.id and status = 'saved';
        v_failed := v_failed + 1;
    end;
    exit when pg_catalog.clock_timestamp() - v_started > p_for;
  end loop;
  return jsonb_build_object('placed', v_placed, 'refused', v_refused, 'done', v_done, 'failed', v_failed);
end;
$$;
revoke execute on function public.carry_out_next_year_lists(timestamptz, interval, uuid) from public, anon, authenticated, service_role;
comment on function public.carry_out_next_year_lists(timestamptz, interval, uuid) is
  'Makes next year''s places from its saved lists once someone has started that session and it has begun in India: this year''s place ends on that year''s last day (promoted, repeated, or completed for a child leaving) and the new one starts on the new year''s first day, or on the day of a later save; checks each child again at that moment, keeps a refused one with its reason, and passes over a child not yet placed. Run hourly by the pg_cron job rahat-next-year-lists for every school, and by move_into_saved_sections() for one session (p_session); a run starts no further school once it has worked for p_for. p_now is for tests. Lane 2 (c46 + b52).';

-- ─── §5 the places, right after the press ──────────────────────────────────

create or replace function public.move_into_saved_sections(p_session uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
-- A large school's step takes some seconds, near the limit on a signed-in
-- call; PostgREST applies a function's own limit to the whole call.
set statement_timeout = '60s'
as $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_ran jsonb;
begin
  if not exists (select 1 from public.academic_sessions ses
                  where ses.id = p_session and public.may_start_session(ses.school_id)) then
    raise exception 'only the school''s admin, or its principal where the school said so, starts a session'
      using errcode = 'insufficient_privilege', hint = 'not_session_starter';
  end if;
  -- The step is the job's own, made only from lists their holders saved: the
  -- rules on places would otherwise ask the principal for the right to place a
  -- child, which starting a session does not give them.
  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
  v_ran := public.carry_out_next_year_lists(p_session => p_session);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true), set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_ran;
end;
$$;
revoke execute on function public.move_into_saved_sections(uuid) from public, anon, service_role;
grant execute on function public.move_into_saved_sections(uuid) to authenticated;
comment on function public.move_into_saved_sections(uuid) is
  'Right after start_session(): makes the places of that session''s saved lists at once, as the hourly job does (carry_out_next_year_lists()), and answers its counts. may_start_session() only (hint not_session_starter); does nothing for a session that is not the current one or has not begun. Lane 2 (c46 + b52).';

-- ─── §6 what is still open ─────────────────────────────────────────────────

-- The Classes with a child who will not move, or has not: on a list that is not
-- saved, not yet placed on a saved one, waiting for a Class with no Section
-- that year, refused a place at the last try, or on a list whose whole step
-- failed then. Whoever starts the session hears
-- of them in the week before and, once it is started, until each has moved.
create or replace function public.new_year_classes_not_ready(p_session uuid)
returns table (class_level_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select cl.id, cl.name
    from public.academic_sessions ses
    join public.class_levels cl on cl.school_id = ses.school_id
   where ses.id = p_session and public.may_start_session(ses.school_id)
     and cl.id in (
       select coalesce(on_list.class_level_id, k.starts_on_class_level_id, k.waits_for_class_level_id)
         from public.next_year_children_lines(ses.id) k
         left join public.next_year_list_children line on line.id = k.line_id
         left join public.next_year_lists on_list on on_list.id = k.line_list_id
        where on_list.status is distinct from 'saved' or line.outcome is null
           or line.last_refusal is not null or on_list.last_refusal is not null)
   order by cl.sort_order, cl.id;
$$;
revoke execute on function public.new_year_classes_not_ready(uuid) from public, anon, service_role;
grant execute on function public.new_year_classes_not_ready(uuid) to authenticated;
comment on function public.new_year_classes_not_ready(uuid) is
  'For whoever starts the school''s sessions (may_start_session()): the Classes of that school year with a child who will not move, or has not: on a list not saved, not yet placed on a saved one, waiting for a Class with no Section yet, refused at the last try, or on a list whose whole step failed then; in the school''s order. Lane 2 (c46 + b52).';

-- ─── §7 attendance stays inside its session ────────────────────────────────
-- A session waits for someone to start it, so its first days can pass with the
-- children still in last year's Sections. The attendance page already offers no
-- day outside the session; Rahat's card asked only this guard, which let it by.
-- As 20261208100000 left it, plus that one refusal.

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

  select sec.session_id, ses.starts_on, ses.ends_on into v_sec
  from public.sections sec join public.academic_sessions ses on ses.id = sec.session_id
  where sec.id = new.section_id and sec.school_id = new.school_id;
  if not found then
    return new;
  end if;
  new.session_id := v_sec.session_id;
  -- A mark in last year's Section after last year ended would hold the child
  -- there for good: their place could no longer end on that year's last day.
  if v_marks and new.day not between v_sec.starts_on and v_sec.ends_on then
    raise exception 'attendance is taken inside the Section''s session (Section %)', new.section_id
      using errcode = 'check_violation', hint = 'attendance_outside_session';
  end if;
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

-- ─── §8 a leaving recorded after the children moved ─────────────────────────
-- A family often tells the school in April that a child left in March. By then
-- the step has ended the child's place on last year's last day and may have
-- made next year's, and a place's dates are fixed once recorded, so the leaving
-- was refused for good.

-- The whole leaving of a child for whom the step did something that the last day
-- p_on does not fit. Answers whether it recorded it; where it answers false it
-- wrote nothing, and withdraw_student(), which asks it first, goes on as before.
-- It runs as its owner, since a place's dates are Rahat's alone to give back, and
-- does nothing that withdraw_student() would not: the same person, the same
-- checks, the same record. So calling it by itself leaves nothing half done.
--   the day is before the place the step made: that place never held, so it
--     goes, with the subjects and the planned move that hung on it, and last
--     year's place is open again, for the leaving to end. Refused, as any
--     leaving, when the child is marked in the attendance register or has marks
--     from that place on. A place the child has moved on from since stays, and
--     the leaving is refused as before (place_after_leaving);
--   the child was listed as leaving and the day is before last year's last day:
--     last year's place is open again;
--   the day is after last year's last day and before the new place began (a list
--     saved late): last year's place ends with its year, as the step ended it,
--     and only the admission carries the day. Nobody sits in a Section whose
--     year is over, whether the day was typed first or corrected to;
--   a last day corrected (correct_last_day()) from last year to a day after the
--     new place began: the step is made again for that child, so they left from
--     the Section they were in.
create or replace function public.record_leaving_before_the_move(p_student_id uuid, p_on date, p_reason text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_line record;
  v_new public.enrollments%rowtype;
  v_old public.enrollments%rowtype;
  v_adm uuid;
  v_ends_with_year boolean;
  v_how text;
begin
  if (select auth.uid()) is not null and not public.i_admit_child(p_student_id) then
    raise exception 'only whoever admits children for this child''s Class records them as leaving'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if p_on is null or p_reason is null or btrim(p_reason) = '' then
    raise exception 'withdrawing a child needs a date and a reason' using errcode = 'check_violation', hint = 'admission_is_dated';
  end if;
  -- The child's turn, as every move, plan and place takes it, so the step that
  -- starts a session has either not reached the child or is seen here.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('section_move:' || p_student_id::text, 0));
  select a.id into v_adm from public.student_admissions a where a.student_id = p_student_id and a.left_on is null;
  select c.id, c.school_id, c.student_id, c.session_id, c.to_section_id, c.result, c.placed_from,
         l.class_level_id, prev.id as old_session_id, prev.ends_on as last_day
    into v_line
    from public.next_year_list_children c
    join public.next_year_lists l on l.id = c.list_id
    join public.academic_sessions ses on ses.id = c.session_id
    join public.academic_sessions prev on prev.id = public.next_year_year_before(c.session_id)
   where c.admission_id = v_adm and c.result is not null
   order by ses.starts_on desc
   limit 1
     for update of c;
  if not found then
    return false;
  end if;

  -- Last year's place: open, or as the step ended it.
  select e.* into v_old from public.enrollments e
   where e.admission_id = v_adm and e.session_id = v_line.old_session_id
     and (e.valid_to is null or (e.valid_to = v_line.last_day and e.status in ('promoted', 'repeated', 'completed')))
   order by e.valid_from desc
   limit 1
     for update;
  if not found or (v_line.result = 'placed' and p_on >= v_line.placed_from) then
    return false;
  end if;
  -- What the step calls the end of that place, and whether this day leaves it so.
  -- A child who finished on the year's last day finished; one with a place in
  -- the new year who left that day left the Section they were in.
  v_how := case when v_line.result = 'finished' then 'completed'
                when (select sec.class_level_id from public.sections sec where sec.id = v_old.section_id) = v_line.class_level_id then 'repeated'
                else 'promoted' end;
  v_ends_with_year := p_on > v_line.last_day or (v_line.result = 'finished' and p_on = v_line.last_day);
  if v_line.result <> 'placed' and (v_old.valid_to is not null) = v_ends_with_year
     and not (v_line.result = 'left' and p_on >= v_line.placed_from) then
    return false; -- last year's place already stands as this day needs it
  end if;
  -- Known to be leaving before the step, so it gave no place in the new Section:
  -- a day in the new year would leave them in no Section, and is refused in words
  -- by the rule that holds every place to its own year (membership_outside_session).
  if v_line.result = 'left' and v_line.placed_from is null and v_line.to_section_id is not null and p_on > v_line.last_day then
    return false;
  end if;

  -- A place in the new year this day comes before: taken back.
  if v_line.result = 'placed' then
    select e.* into v_new from public.enrollments e
     where e.admission_id = v_adm and e.section_id = v_line.to_section_id
       and e.valid_from = v_line.placed_from and e.valid_to is null
       for update;
    if not found then
      return false;
    end if;
    if exists (select 1 from public.attendance a
                where a.student_id = v_line.student_id and a.section_id = v_new.section_id and a.day >= v_new.valid_from) then
      raise exception 'this child has attendance in the Section after that day (place %)', v_new.id
        using errcode = 'check_violation', hint = 'place_would_strand_attendance';
    end if;
    if exists (select 1 from public.marks mk
                 join public.assessments a on a.id = mk.assessment_id
                 join public.teaching_groups g on g.id = a.teaching_group_id
                where mk.student_id = v_line.student_id and g.session_id = v_line.session_id) then
      raise exception 'this child has marks in the new session after that day (place %)', v_new.id
        using errcode = 'check_violation', hint = 'membership_would_strand_marks';
    end if;
    delete from public.subject_enrollments se
     where se.student_id = v_line.student_id and se.school_id = v_line.school_id and se.session_id = v_line.session_id;
    -- Every move planned from it, the waiting one too: the ledger keeps them.
    delete from public.section_move_plans p where p.place_id = v_new.id;
    delete from public.enrollments e where e.id = v_new.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_line.school_id, public.my_staff_id(v_line.school_id), 'enrollment', v_new.id, 'enrollment.taken_back',
            jsonb_build_object('student_id', v_line.student_id, 'section_id', v_new.section_id,
                               'valid_from', v_new.valid_from, 'left_on', p_on));
    update public.next_year_list_children set result = 'left', settled_at = now() where id = v_line.id;
  end if;

  if not v_ends_with_year and v_old.valid_to is not null then
    -- Last year's place as it stood before the step. Its dates are fixed for
    -- everyone but Rahat giving a day back (20261226210000).
    perform set_config('rahat.gives_back', 'on', true);
    update public.enrollments set valid_to = null, status = 'active' where id = v_old.id;
    perform set_config('rahat.gives_back', '', true);
  elsif v_ends_with_year then
    -- The step's own work, as in move_into_saved_sections(): whoever admits the
    -- child may not hold the right to place them.
    perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
    if v_old.valid_to is null then
      perform public.end_enrollment(v_old.id, v_line.last_day, v_how);
    end if;
    -- The leaving that took the new place back is itself being corrected.
    if v_line.result = 'left' and p_on >= v_line.placed_from then
      perform public.place_student(v_line.student_id, v_line.to_section_id, v_line.placed_from);
      update public.next_year_list_children set result = 'placed', settled_at = now() where id = v_line.id;
    end if;
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true), set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  end if;

  -- The leaving itself, as withdraw_student() writes it.
  if exists (
    select 1 from public.enrollments e
    where e.admission_id = v_adm and e.valid_to is null and e.valid_from > p_on
  ) then
    raise exception 'the child has a place starting after that day' using errcode = 'check_violation', hint = 'place_after_leaving';
  end if;
  update public.enrollments set valid_to = p_on, status = 'withdrawn' where admission_id = v_adm and valid_to is null;
  update public.student_admissions set left_on = p_on, leaving_reason = btrim(p_reason) where id = v_adm;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_line.school_id, public.my_staff_id(v_line.school_id), 'student', p_student_id, 'student.withdrawn',
          jsonb_build_object('admission_id', v_adm, 'on', p_on));
  return true;
end;
$$;
revoke execute on function public.record_leaving_before_the_move(uuid, date, text) from public, anon, service_role;
grant execute on function public.record_leaving_before_the_move(uuid, date, text) to authenticated;
comment on function public.record_leaving_before_the_move(uuid, date, text) is
  'Asked first by withdraw_student(). When a last day is recorded that falls before what starting the new session did for the child, takes the new place back (refused where attendance or marks already stand on it), opens last year''s again and records the whole leaving there; when such a last day is corrected to one after the new place began, makes the step again and records the leaving there. Answers false, having written nothing, for every other child. Asks i_admit_child() itself. Lane 2 (c46 + b52).';

-- As 20261223115000 left it, plus that one question. It still runs as the
-- person, so the table rules hold every other leaving as they did.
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
  if public.record_leaving_before_the_move(p_student_id, p_on, p_reason) then
    return;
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
  'Withdraws a child from the school: their place ends, marked withdrawn, and their admission ends with the last day and the reason (#78). Nothing is deleted; their parents still see them. Runs as the caller. A last day in last year is taken after the children moved into the new one too (record_leaving_before_the_move()). Step 5a; lane 2 (c46 + b52).';

-- ─── §9 the job ─────────────────────────────────────────────────────────────

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rahat-next-year-lists', '35 * * * *', 'select public.carry_out_next_year_lists()');
  end if;
end;
$$;
