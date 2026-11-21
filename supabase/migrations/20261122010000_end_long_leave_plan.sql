-- A long leave that ends early gives her classes back (staff leave,
-- docs/leave.md, "The plan for a long leave", "Coming back early"; the owner,
-- 21 November 2026).
--
-- WHY THIS EXISTS. Mrs Sharma's maternity leave runs from 1 December to
-- 31 March, and Apply on its plan gave English 3-B to Mrs Rao and 3-A's Class
-- teacher post to Mrs Gupta for exactly those days (migration
-- 20261121160000). In February she comes back early. Until now her leave
-- ended, but English 3-B stayed on Mrs Rao's timetable and 3-A's children
-- stayed under Mrs Gupta until 31 March, for the admin to change by hand in
-- School set-up: she was back with no classes. The owner decided she reports
-- back through Rahat and that telling Rahat is enough (21 November 2026): the
-- school and Rahat know, and nobody presses anything a second time. This is
-- the first half, in the database: whenever her leave ends early (she cancels
-- it before it starts, or she or her approver says she is back today), what
-- Apply handed over is hers again from her first day back. The second half,
-- its own change, lets her name an earlier last day ahead of time.
--
-- WHAT IT DOES. One expand step: nothing the deployed app uses changes shape.
--   1 A substitution called off because the class's own teacher is back from
--     leave says so: substitutions.cancelled_why takes 'plan_ended'.
--   2 leave_plan_changes records exactly what Apply made for each class or
--     post (the colleague's lessons, the teaching assignments it added, the
--     stand-in's post), so ending it touches nothing else, and when it was
--     ended: the first day it is hers again, when, and by whom. Rows applied
--     before this are filled in from the dates Apply gave them.
--   3 apply_long_leave_plan() fills that record in; nothing else in it
--     changes.
--   4 leave_plan_end() (internal): from her first day back, each class and
--     post Apply handed over and not yet ended comes back. A colleague's
--     lesson already running ends the day before and hers runs from that day
--     to where it would have ended; one not yet begun becomes hers; a
--     substitution arranged for one of those lessons from that day is called
--     off (plan_ended); the teaching assignment Apply added ends the day
--     before, or goes when it had not begun; the stand-in's Class teacher
--     post ends the day before and hers runs again from that day. Every
--     check the guards make for the admin is made. A class or post the
--     timetable as it stands now refuses to give back stays with the
--     colleague and stays on record as not ended, so her return itself is
--     never refused; nothing comes back to someone whose last day at the
--     school falls before the last day it was handed over for.
--   5 staff_absences_end_leave(), the trigger that runs when the absence a
--     leave made is taken back, calls it. That covers cancel_leave(),
--     leave_back_today() and withdraw_absence().
--
-- Its reverse is supabase/reverse/20261122010000_end_long_leave_plan.sql.

-- ─── 1 a substitution called off because her teacher is back ────────────────

alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed', 'plan_applied', 'plan_ended'));
comment on table public.substitutions is
  'A cover confirmed for one lesson on one date: a substitute, or supervision (docs/timetable.md; decisions 3a and 7a). The staffroom board: every member of staff reads it. Written only by confirm_cover(), cancel_cover(), withdraw_absence(), apply_long_leave_plan() and leave_plan_end(); a change cancels the row and adds another, so every cover taught stays on record and counts (decision 8a).';

-- ─── 2 what Apply made, and when it was ended ───────────────────────────────

alter table public.leave_plan_changes
  -- The colleague's lessons of the class, and the teaching assignments Apply
  -- added for them; the stand-in's Class teacher post. Kept as ids with no
  -- foreign key: a lesson not yet taught may still be removed by the admin,
  -- and an id that finds nothing is simply nothing to end.
  add column lesson_ids uuid[] not null default '{}',
  add column assignment_ids uuid[] not null default '{}',
  add column post_id uuid,
  -- Ended early: the first day it is hers again (its first day, when it
  -- never began), when, and who said she was back.
  add column ended_on date,
  add column ended_at timestamptz,
  add column ended_by uuid,
  add constraint leave_plan_changes_ended_by_fkey foreign key (ended_by, school_id) references public.staff (id, school_id),
  add constraint leave_plan_changes_ended_check check (
    (ended_on is null) = (ended_at is null) and (ended_at is null) = (ended_by is null)
    and (ended_on is null or (ended_on >= from_on and ended_on <= to_on))
  );
create index leave_plan_changes_ended_by_idx on public.leave_plan_changes (ended_by, school_id);
comment on table public.leave_plan_changes is
  'What Apply on the plan for a long leave handed over (docs/leave.md, "The plan for a long leave"): a teaching group to a colleague, or a Section''s Class teacher post to a stand-in, for her leave''s days, with the rows Apply made for it and, when she came back early, the first day it was hers again. Read by the admin, those who arrange cover in the school, herself, whoever approves her leave today and the colleague named; written only by apply_long_leave_plan() and leave_plan_end().';

-- What was applied before this: the colleague's lessons and added teaching
-- assignments are those of the class that lie inside the days Apply gave
-- (Apply made each of them to end within those days), and the stand-in's post
-- is the one that begins on its first day.
update public.leave_plan_changes c
   set lesson_ids = coalesce((
         select array_agg(l.id order by l.id) from public.lessons l
          where l.school_id = c.school_id and l.teaching_group_id = c.teaching_group_id and l.staff_id = c.staff_id
            and l.valid_from >= c.from_on and l.valid_to is not null and l.valid_to <= c.to_on
       ), '{}'),
       assignment_ids = coalesce((
         select array_agg(ta.id order by ta.id) from public.teaching_assignments ta
          where ta.school_id = c.school_id and ta.teaching_group_id = c.teaching_group_id and ta.staff_id = c.staff_id
            and ta.valid_from >= c.from_on and ta.valid_to is not null and ta.valid_to <= c.to_on
       ), '{}')
 where c.kind = 'group';
update public.leave_plan_changes c
   set post_id = (
         select ra.id from public.responsibility_assignments ra
          where ra.school_id = c.school_id and ra.section_id = c.section_id and ra.code = 'class_teacher'
            and ra.staff_id = c.staff_id and ra.valid_from = c.from_on
          order by ra.id limit 1
       )
 where c.kind = 'class_teacher';

-- ─── 3 Apply records what it made ───────────────────────────────────────────

-- As 20261121160000 made it, but for the record: the colleague's lessons,
-- the teaching assignments it adds and the stand-in's post go on the
-- leave_plan_changes row (lesson_ids, assignment_ids, post_id).
create or replace function public.apply_long_leave_plan(p_absence uuid, p_groups jsonb, p_class_teachers jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_groups jsonb := case when jsonb_typeof(p_groups) = 'array' then p_groups when p_groups is null then '[]'::jsonb end;
  v_posts jsonb := case when jsonb_typeof(p_class_teachers) = 'array' then p_class_teachers when p_class_teachers is null then '[]'::jsonb end;
  v_a record;
  v_me uuid;
  v_admin boolean;
  v_from date;
  v_item jsonb;
  v_group uuid;
  v_section uuid;
  v_staff uuid;
  v_who record;
  v_l record;
  v_r record;
  v_start date;
  v_end date;
  v_last date;
  v_gap record;
  v_her_left date;
  v_new uuid;
  v_lessons uuid[];
  v_assignments uuid[];
  v_count integer := 0;
begin
  select a.id, a.school_id, a.staff_id, a.starts_on, a.ends_on into v_a
    from public.staff_absences a
   where a.id = p_absence and a.source = 'leave' and a.withdrawn_at is null
   for update;
  if not found then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'plan_unknown';
  end if;
  -- Her last day at the school, when one is set: nothing is given back to
  -- her after it. lessons_guard() refuses a lesson for someone who has left
  -- by then, and setting the day already ended her posts and teaching on it
  -- (staff_left_ends_assignments(), 20261110120000), so a post handed over
  -- here ends on that day too.
  select st.left_on into v_her_left from public.staff st where st.id = v_a.staff_id and st.school_id = v_a.school_id;
  v_me := public.my_staff_id(v_a.school_id);
  if v_me is null then
    raise exception 'no such leave'
      using errcode = 'check_violation', hint = 'plan_unknown';
  end if;
  if v_me = v_a.staff_id then
    raise exception 'nobody applies the plan for their own leave'
      using errcode = 'insufficient_privilege', hint = 'plan_own';
  end if;
  v_admin := public.is_admin(v_a.school_id);
  -- Who may: whoever arranges cover for some Section, each group and post
  -- then checked against their own Sections below (her lessons in the leave
  -- are a colleague's once applied, so arranges_for_staff() would no longer
  -- find them); or the admin.
  if not v_admin and not exists (
    select 1 from public.sections sec
    where sec.school_id = v_a.school_id and sec.id in (select public.sections_i_arrange())
  ) then
    raise exception 'you do not arrange cover for her classes'
      using errcode = 'insufficient_privilege', hint = 'plan_not_yours';
  end if;
  if v_a.ends_on - v_a.starts_on + 1 <= 14 then
    raise exception 'a plan is for a leave longer than two weeks'
      using errcode = 'check_violation', hint = 'plan_not_long';
  end if;
  -- Days already under way keep their teacher: from tomorrow at the earliest.
  v_from := greatest(v_a.starts_on, v_today + 1);
  if v_from > v_a.ends_on then
    raise exception 'her leave ends today or has ended'
      using errcode = 'check_violation', hint = 'plan_leave_over';
  end if;
  if v_groups is null or v_posts is null
     or jsonb_array_length(v_groups) + jsonb_array_length(v_posts) = 0
     or jsonb_array_length(v_groups) > 60 or jsonb_array_length(v_posts) > 20 then
    raise exception 'say which groups and posts the plan hands over, at least one'
      using errcode = 'check_violation', hint = 'plan_items';
  end if;

  -- Every check the guards make for the admin, for this caller too.
  perform set_config('rahat.checked_writer', 'apply_plan', true);

  for v_item in select e from jsonb_array_elements(v_groups) as e loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'group', '') !~ c_uuid or coalesce(v_item ->> 'staff', '') !~ c_uuid then
      raise exception 'each group names the group and the colleague'
        using errcode = 'check_violation', hint = 'plan_items';
    end if;
    v_group := (v_item ->> 'group')::uuid;
    v_staff := (v_item ->> 'staff')::uuid;
    if not v_admin and not exists (
      select 1 from public.teaching_group_sections gs
      where gs.teaching_group_id = v_group and gs.school_id = v_a.school_id
        and gs.section_id in (select public.sections_i_arrange())
    ) then
      raise exception 'you do not arrange cover for this group''s Sections (group %)', v_group
        using errcode = 'insufficient_privilege', hint = 'plan_not_yours';
    end if;
    if exists (
      select 1 from public.leave_plan_changes c
      where c.absence_id = v_a.id and c.kind = 'group' and c.teaching_group_id = v_group
    ) then
      raise exception 'this group is already handed over for her leave (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_applied_already';
    end if;
    select st.role, st.left_on into v_who
      from public.staff st where st.id = v_staff and st.school_id = v_a.school_id;
    if not found or v_staff = v_a.staff_id or v_who.role = 'admin' then
      raise exception 'a colleague on the school''s staff takes it (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_colleague';
    end if;
    if v_who.left_on is not null and v_who.left_on < v_a.ends_on then
      raise exception 'the colleague leaves the school before her leave ends (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_colleague_leaving';
    end if;

    v_last := null;
    v_lessons := '{}';
    v_assignments := '{}';
    for v_l in
      select l.id, l.school_id, l.session_id, l.period_id, l.weekday, l.teaching_group_id, l.room_id,
             l.valid_from, l.valid_to, coalesce(l.valid_to, s.ends_on) as runs_to
        from public.lessons l
        join public.academic_sessions s on s.id = l.session_id and s.school_id = l.school_id
       where l.school_id = v_a.school_id and l.teaching_group_id = v_group and l.staff_id = v_a.staff_id
         and l.valid_from <= v_a.ends_on and coalesce(l.valid_to, s.ends_on) >= v_from
       order by l.weekday, l.period_id, l.valid_from
       for update of l
    loop
      v_start := greatest(v_from, v_l.valid_from);
      v_end := least(v_a.ends_on, v_l.runs_to);
      -- The class has a teacher of its own those days, so a cover of it is called off.
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'plan_applied'
       where s.lesson_id = v_l.id and s.school_id = v_a.school_id and s.cancelled_at is null
         and s.on_date between v_start and v_end;
      if v_l.valid_from < v_start then
        update public.lessons set valid_to = v_start - 1 where id = v_l.id;
        insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
        values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_staff, v_l.room_id, v_start, v_end)
        returning id into v_new;
        v_lessons := v_lessons || v_new;
      else
        -- Not taught yet: the lesson itself goes to the colleague for those days.
        update public.lessons set staff_id = v_staff, valid_to = v_end where id = v_l.id;
        v_lessons := v_lessons || v_l.id;
      end if;
      if v_end < v_l.runs_to and (v_her_left is null or v_her_left > v_end) then
        insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
        values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_a.staff_id, v_l.room_id, v_end + 1, v_l.valid_to);
      end if;
      v_last := greatest(coalesce(v_last, v_end), v_end);
    end loop;
    if v_last is null then
      raise exception 'she teaches this group no lesson during her leave (group %)', v_group
        using errcode = 'check_violation', hint = 'plan_not_hers';
    end if;
    -- Their teaching assignment for the days of those that no assignment of
    -- theirs to the group covers already, so they reach its children all
    -- through her leave.
    for v_gap in
      select lower(r) as from_on, upper(r) - 1 as to_on
        from unnest(
          datemultirange(daterange(v_from, v_last, '[]'))
          - coalesce((
              select range_agg(daterange(ta.valid_from, ta.valid_to, '[]'))
                from public.teaching_assignments ta
               where ta.staff_id = v_staff and ta.teaching_group_id = v_group and ta.school_id = v_a.school_id
            ), '{}'::datemultirange)
        ) as r
    loop
      insert into public.teaching_assignments (school_id, staff_id, teaching_group_id, valid_from, valid_to)
      values (v_a.school_id, v_staff, v_group, v_gap.from_on, v_gap.to_on)
      returning id into v_new;
      v_assignments := v_assignments || v_new;
    end loop;
    insert into public.leave_plan_changes
      (school_id, absence_id, leave_staff_id, kind, teaching_group_id, staff_id, from_on, to_on, applied_by, lesson_ids, assignment_ids)
    values (v_a.school_id, v_a.id, v_a.staff_id, 'group', v_group, v_staff, v_from, v_last, v_me, v_lessons, v_assignments);
    v_count := v_count + 1;
  end loop;

  for v_item in select e from jsonb_array_elements(v_posts) as e loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'section', '') !~ c_uuid or coalesce(v_item ->> 'staff', '') !~ c_uuid then
      raise exception 'each post names the Section and the stand-in'
        using errcode = 'check_violation', hint = 'plan_items';
    end if;
    v_section := (v_item ->> 'section')::uuid;
    v_staff := (v_item ->> 'staff')::uuid;
    if not v_admin and v_section not in (select public.sections_i_arrange()) then
      raise exception 'you do not arrange cover for this Section (section %)', v_section
        using errcode = 'insufficient_privilege', hint = 'plan_not_yours';
    end if;
    if exists (
      select 1 from public.leave_plan_changes c
      where c.absence_id = v_a.id and c.kind = 'class_teacher' and c.section_id = v_section
    ) then
      raise exception 'this Section''s Class teacher post is already handed over for her leave (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_applied_already';
    end if;
    select st.role, st.left_on into v_who
      from public.staff st where st.id = v_staff and st.school_id = v_a.school_id;
    if not found or v_staff = v_a.staff_id or v_who.role = 'admin' then
      raise exception 'a colleague on the school''s staff stands in (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_colleague';
    end if;
    if v_who.left_on is not null and v_who.left_on < v_a.ends_on then
      raise exception 'the stand-in leaves the school before her leave ends (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_colleague_leaving';
    end if;
    select ra.id, ra.valid_from, ra.valid_to into v_r
      from public.responsibility_assignments ra
     where ra.school_id = v_a.school_id and ra.section_id = v_section and ra.code = 'class_teacher'
       and ra.staff_id = v_a.staff_id
       and ra.valid_from <= v_from and (ra.valid_to is null or ra.valid_to >= v_from)
     for update;
    if not found then
      raise exception 'she is not this Section''s Class teacher then (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_not_hers';
    end if;
    -- A post that begins on the plan's first day has no day before it to end
    -- on; School set-up hands it over instead, as it does any other.
    if v_r.valid_from >= v_from then
      raise exception 'her post begins on the first day of the plan (section %)', v_section
        using errcode = 'check_violation', hint = 'plan_post_starts';
    end if;
    v_end := least(v_a.ends_on, coalesce(v_r.valid_to, v_a.ends_on));
    update public.responsibility_assignments set valid_to = v_from - 1 where id = v_r.id;
    insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from, valid_to)
    values (v_a.school_id, v_staff, 'class_teacher', v_section, v_from, v_end)
    returning id into v_new;
    if (v_r.valid_to is null or v_r.valid_to > v_a.ends_on) and (v_her_left is null or v_her_left > v_a.ends_on) then
      insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from, valid_to)
      values (v_a.school_id, v_a.staff_id, 'class_teacher', v_section, v_a.ends_on + 1, v_r.valid_to);
    end if;
    insert into public.leave_plan_changes (school_id, absence_id, leave_staff_id, kind, section_id, staff_id, from_on, to_on, applied_by, post_id)
    values (v_a.school_id, v_a.id, v_a.staff_id, 'class_teacher', v_section, v_staff, v_from, v_end, v_me, v_new);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke execute on function public.apply_long_leave_plan(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.apply_long_leave_plan(uuid, jsonb, jsonb) to authenticated;
comment on function public.apply_long_leave_plan(uuid, jsonb, jsonb) is
  'Apply on the plan for a long leave, all or nothing: hands her teaching groups ([{group, staff}]) and Class teacher posts ([{section, staff}]) to colleagues from her first day (tomorrow once it has begun) to her last, calling off covers of those lessons then, with every guard''s check made. By whoever arranges cover for a Section of each, or the admin; never herself; each once.';

-- ─── 4 what Apply handed over comes back ────────────────────────────────────

-- From p_back, her first day back, every class and Class teacher post Apply
-- handed over for the leave that made p_absence, and that is not ended yet
-- (or was ended from a later day: she is back sooner than was said before),
-- is hers again; p_by is whoever said she was back. Only the rows Apply made
-- (lesson_ids, assignment_ids, post_id) and still the colleague's are
-- touched, and a lesson the admin made of one of them since (a new room, in
-- the same period and weekday inside the same days); any other lesson the
-- admin gave the colleague meanwhile stays theirs. Each class or post is
-- tried on its own, and one that does not come back stays as it is and
-- stays on record as not ended, while the others still come back, because
-- her return itself must never be refused. That is so for one the guards
-- refuse as the timetable stands now (the admin gave her another lesson in
-- that period), for a class none of whose lessons is the colleague's any
-- more or a post the stand-in no longer holds (the admin named someone
-- else), and for everything when her last day at the school falls before
-- the last day it was handed over for: it then stays with the colleague to
-- that day, as Apply leaves it, so no class is without a teacher after she
-- has gone. Called only by staff_absences_end_leave().
create or replace function public.leave_plan_end(p_absence uuid, p_back date, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_a record;
  v_c public.leave_plan_changes;
  v_l record;
  v_t record;
  v_r record;
  v_her_left date;
  v_from date;
  v_given int;
begin
  select a.id, a.school_id, a.staff_id into v_a
    from public.staff_absences a where a.id = p_absence and a.source = 'leave';
  if not found or p_back is null or p_by is null then
    return;
  end if;
  if not exists (
    select 1 from public.leave_plan_changes c
    where c.absence_id = v_a.id and ((c.ended_on is null and c.to_on >= p_back) or c.ended_on > p_back)
  ) then
    return;
  end if;
  select st.left_on into v_her_left from public.staff st where st.id = v_a.staff_id and st.school_id = v_a.school_id;

  -- Every check the guards make for the admin, for this caller too.
  perform set_config('rahat.checked_writer', 'end_plan', true);

  for v_c in
    -- Not ended yet, or ended from a later day than this one: she is back
    -- sooner than was said before, and the days between come back as well.
    select c.* from public.leave_plan_changes c
    where c.absence_id = v_a.id and ((c.ended_on is null and c.to_on >= p_back) or c.ended_on > p_back)
    order by c.kind, c.id
    for update
  loop
    -- Hers again from the day she is back, or from its own first day when it
    -- had not begun by then.
    v_from := greatest(p_back, v_c.from_on);
    -- Nothing comes back to someone whose last day at the school falls
    -- before the last day it was handed over for: it stays with the
    -- colleague to that day, as Apply leaves it for someone leaving during
    -- her leave, so no class is without a teacher after she has gone.
    continue when v_her_left is not null and v_her_left < v_c.to_on;
    begin
      if v_c.kind = 'group' then
        v_given := 0;
        -- The colleague's lessons Apply made, and what the admin made of one
        -- since (a new room ends the lesson and begins another in the same
        -- period and weekday, inside the same days).
        for v_l in
          select l.id, l.school_id, l.session_id, l.period_id, l.weekday, l.teaching_group_id, l.room_id, l.valid_from, l.valid_to
            from public.lessons l
           where l.school_id = v_c.school_id and l.teaching_group_id = v_c.teaching_group_id and l.staff_id = v_c.staff_id
             and l.valid_to is not null and l.valid_to >= v_from
             and (l.id = any (v_c.lesson_ids)
                  or (l.valid_from >= v_c.from_on and l.valid_to <= v_c.to_on
                      and exists (
                        select 1 from public.lessons o
                        where o.id = any (v_c.lesson_ids) and o.school_id = l.school_id
                          and o.period_id = l.period_id and o.weekday = l.weekday
                      )))
           order by l.weekday, l.period_id, l.valid_from
           for update
        loop
          v_given := v_given + 1;
          -- The class has its own teacher again those days, so a substitution
          -- arranged for the colleague's lesson then is called off.
          update public.substitutions s
             set cancelled_at = now(), cancelled_by = p_by, cancelled_why = 'plan_ended'
           where s.lesson_id = v_l.id and s.school_id = v_c.school_id and s.cancelled_at is null
             and s.on_date >= v_from;
          if v_l.valid_from < v_from then
            update public.lessons set valid_to = v_from - 1 where id = v_l.id;
            insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
            values (v_l.school_id, v_l.session_id, v_l.period_id, v_l.weekday, v_l.teaching_group_id, v_a.staff_id, v_l.room_id,
                    v_from, v_l.valid_to);
          else
            -- Not begun yet: the lesson itself is hers.
            update public.lessons set staff_id = v_a.staff_id where id = v_l.id;
          end if;
        end loop;
        -- None of the class's lessons is the colleague's from that day (the
        -- admin gave them to someone else, or removed them): nothing came
        -- back to her, so this class is not ended on record either.
        continue when v_given = 0 and cardinality(v_c.lesson_ids) > 0;
        for v_t in
          select ta.id, ta.valid_from
            from public.teaching_assignments ta
           where ta.id = any (v_c.assignment_ids) and ta.school_id = v_c.school_id and ta.staff_id = v_c.staff_id
             and ta.valid_to is not null and ta.valid_to >= v_from
           for update
        loop
          if v_t.valid_from < v_from then
            update public.teaching_assignments set valid_to = v_from - 1 where id = v_t.id;
          else
            -- It never began: no day of it is on record, so it goes.
            delete from public.teaching_assignments where id = v_t.id;
          end if;
        end loop;
      else
        select ra.id, ra.valid_from, ra.valid_to into v_r
          from public.responsibility_assignments ra
         where ra.id = v_c.post_id and ra.school_id = v_c.school_id and ra.staff_id = v_c.staff_id
           and ra.code = 'class_teacher' and ra.valid_to is not null and ra.valid_to >= v_from
         for update;
        if found then
          if v_r.valid_from < v_from then
            update public.responsibility_assignments set valid_to = v_from - 1 where id = v_r.id;
          else
            -- It never began: no day of it is on record, so it goes.
            delete from public.responsibility_assignments where id = v_r.id;
          end if;
          insert into public.responsibility_assignments (school_id, staff_id, code, section_id, valid_from, valid_to)
          values (v_c.school_id, v_a.staff_id, 'class_teacher', v_c.section_id, v_from, v_r.valid_to);
        else
          -- The stand-in no longer holds the post those days (the admin named
          -- someone else): nothing came back to her, so it is not ended on
          -- record either.
          continue;
        end if;
      end if;
      update public.leave_plan_changes
         set ended_on = v_from, ended_at = now(), ended_by = p_by
       where id = v_c.id;
    exception when check_violation or unique_violation or exclusion_violation then
      -- The timetable as it stands refuses it: this one stays with the
      -- colleague, not ended on record, for the admin to settle.
      null;
    end;
  end loop;
end;
$$;
revoke execute on function public.leave_plan_end(uuid, date, uuid) from public, anon, authenticated, service_role;

-- ─── 5 a leave that ends early ends what Apply handed over ──────────────────

-- As 20261117060000 made it, but for its last step: what Apply handed over
-- for the leave is hers again from the day she is back.
create or replace function public.staff_absences_end_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date;
  v_back date := (new.withdrawn_at at time zone 'Asia/Kolkata')::date
    + case when public.school_day_begun(new.school_id, new.withdrawn_at) then 1 else 0 end;
begin
  update public.staff_leaves
     set state = 'cancelled', ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and back_on is null and starts_on >= v_back;
  update public.staff_leaves
     set back_on = v_back, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source <> 'emergency'
     and state = 'approved' and back_on is null and starts_on < v_back and ends_on >= v_back;

  update public.staff_leaves
     set state = 'cancelled', ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source = 'emergency'
     and state = 'approved' and back_on is null and starts_on < ends_on and starts_on >= v_day;
  update public.staff_leaves
     set back_on = v_day, ended_at = now(), ended_by = new.withdrawn_by
   where absence_id = new.id and school_id = new.school_id and source = 'emergency'
     and state = 'approved' and back_on is null and starts_on < v_day and ends_on >= v_day;
  if v_day <= new.ends_on
     and (new.source = 'leave'
          or (new.source in ('self', 'in_charge') and coalesce(new.reason, '') not in ('training', 'school_duty')
              and new.starts_on <= (new.created_at at time zone 'Asia/Kolkata')::date)) then
    perform public.leave_settle_sick_days(new.id, greatest(new.starts_on, v_day), new.ends_on);
  end if;
  -- What Apply handed over for her leave is hers again from the day she is
  -- back (leave_plan_end()).
  if new.source = 'leave' then
    perform public.leave_plan_end(new.id, v_back, coalesce(new.withdrawn_by, new.reported_by));
  end if;
  return null;
end;
$$;
revoke execute on function public.staff_absences_end_leave() from public, anon, authenticated, service_role;
