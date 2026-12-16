-- A timetable upload reads a long leave's plan up to the day it really ended.
--
-- WHY THIS EXISTS (#1363). An upload keeps a colleague's lesson for a
-- teacher's long leave on its own days, and also what the admin made of such
-- a lesson since, told by its class, period and weekday inside the plan's
-- days. When the teacher came back early, leave_plan_end() set ended_on (the
-- first day the class was hers again), but replace_timetable() still read the
-- plan's days to its original to_on. Scene: Mrs Iyer (teacher; Hindi 7-A)
-- has leave to 31 January, Mr Verma (teacher) takes her 7-A Hindi; she comes
-- back on 10 January, and the admin then gives Mr Verma the Monday period
-- again, to 31 January, because she has a meeting. An upload on 12 January
-- that names Mrs Rao for that box kept Mr Verma to 31 January instead of
-- replacing him at once. Now the plan's last day is the day before ended_on
-- when it ended early (coalesce(c.ended_on - 1, c.to_on)); the page's own
-- check (markTemporary in lib/timetable/upload.ts) reads the same.
--
-- WHAT IT DOES. Replaces replace_timetable() with its body as
-- 20261213100000_timetable_in_charge.sql wrote it and only the one line
-- marked #1363 changed; grants and comment unchanged. timetable_leave_plans()
-- (20261213120000), which the Timetable in Charge's check reads, also gives
-- ended_on. The reverse is in supabase/reverse/.

set lock_timeout = '5s';

create or replace function public.replace_timetable(p_school uuid, p_session uuid, p_lessons jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_none constant uuid := '00000000-0000-0000-0000-000000000000';
  v_me uuid;
  v_session record;
  v_from date;
  v_old record;
  v_row record;
  v_hole record;
  v_start date;
  v_last date;
  v_any boolean;
  v_seg int;
  v_end date;
  v_cap date;
  v_n int;
  -- The temporary changes that stay: only these hold a box against the sheet's
  -- new rows, so two clashing rows of the sheet still meet lessons_guard().
  v_temporary uuid[];
  v_kept int := 0;
  v_ended int := 0;
  v_removed int := 0;
  v_called_off int := 0;
  v_added int := 0;
  v_already int := 0;
  v_held int := 0;
  -- The groups this caller enters the week of: null for the admin (all);
  -- for the Timetable in Charge, those drawn only from the Sections of their Classes.
  v_groups uuid[];
  v_carried int := 0;
  v_room_only uuid[] := '{}';
  v_parked uuid[] := '{}';
  v_ids uuid[];
begin
  if not public.is_admin(p_school) then
    if not exists (select 1 from public.sections sec
                   where sec.school_id = p_school and sec.id in (select public.sections_i_timetable())) then
      raise exception 'only the admin or the Timetable in Charge replaces the timetable'
        using errcode = 'insufficient_privilege', hint = 'not_admin';
    end if;
    select coalesce(array_agg(g.id), '{}') into v_groups
    from public.teaching_groups g
    where g.school_id = p_school and g.session_id = p_session
      and public.writes_timetable_for_group(p_school, g.id);
  end if;
  -- lessons_guard() checks every lesson this writes, for the Timetable in
  -- Charge as for the admin.
  perform set_config('rahat.checked_writer', 'replace_timetable', true);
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

  -- The sheet, read once. Every row names its group, period, day and teacher.
  create temporary table if not exists replace_timetable_sheet (
    "row" int, group_id uuid, period_id uuid, weekday int, staff_id uuid, room_id uuid
  ) on commit drop;
  truncate pg_temp.replace_timetable_sheet;
  insert into pg_temp.replace_timetable_sheet
  select x."row", x.group_id, x.period_id, x.weekday, x.staff_id, x.room_id
  from jsonb_to_recordset(p_lessons) as x("row" int, group_id uuid, period_id uuid, weekday int, staff_id uuid, room_id uuid);
  if exists (select 1 from pg_temp.replace_timetable_sheet x
             where x."row" is null or x.group_id is null or x.period_id is null or x.weekday is null or x.staff_id is null) then
    raise exception 'every row of the sheet names its group, period, day and teacher'
      using errcode = 'check_violation', hint = 'timetable_sheet';
  end if;
  -- The Timetable in Charge enters only the weeks of their own Classes.
  if v_groups is not null then
    select min(x."row") into v_n from pg_temp.replace_timetable_sheet x where not (x.group_id = any (v_groups));
    if v_n is not null then
      raise exception 'that class is not one of yours (row %)', v_n
        using errcode = 'insufficient_privilege', hint = 'timetable_not_yours';
    end if;
  end if;
  create index if not exists replace_timetable_sheet_box
    on pg_temp.replace_timetable_sheet (group_id, period_id, weekday, staff_id);

  -- The lessons in force that day or later, each marked: as the sheet has it,
  -- a temporary change, or to be replaced. A temporary change is told by what
  -- recorded it, never by its dates alone: a lesson marked one_time (an exam
  -- day's or an event's) or a colleague's lesson that a long leave's plan made
  -- (leave_plan_changes.lesson_ids, or what the admin made of one since in the
  -- same class, period and weekday inside the plan's days, still the colleague's). It stays on its
  -- own days and never touches the permanent week around it. The class a
  -- leaving teacher's notice plan handed on (notice_plan_changes) stays too
  -- while the sheet still names her for that box, since her own row ends on
  -- her last day and the plan said who goes on after it; a sheet that names
  -- someone else replaces it. Any other lesson, with a last day or not, is
  -- the week's own.
  create temporary table if not exists replace_timetable_week (
    id uuid primary key, valid_from date, valid_to date, as_sheet boolean, temporary boolean, in_scope boolean
  ) on commit drop;
  truncate pg_temp.replace_timetable_week;
  insert into pg_temp.replace_timetable_week
  select l.id, l.valid_from, l.valid_to,
         exists (select 1 from pg_temp.replace_timetable_sheet x
                 where x.group_id = l.teaching_group_id and x.period_id = l.period_id and x.weekday = l.weekday
                   and x.staff_id = l.staff_id and coalesce(x.room_id, v_none) = coalesce(l.room_id, v_none)),
         (l.one_time or exists (
            select 1 from public.leave_plan_changes c
            where c.school_id = l.school_id and c.kind = 'group' and c.staff_id = l.staff_id
              and (l.id = any (c.lesson_ids)
                   -- What the admin made of one since, as leave_plan_end() tells it: a new room ends the lesson and
                   -- begins another in the same group, period and weekday, inside the plan's days.
                   or (c.teaching_group_id = l.teaching_group_id and l.valid_from >= c.from_on
                       and l.valid_to is not null and l.valid_to <= coalesce(c.ended_on - 1, c.to_on) -- #1363: the day it really ended
                       and exists (select 1 from public.lessons o
                                   where o.id = any (c.lesson_ids) and o.school_id = l.school_id
                                     and o.period_id = l.period_id and o.weekday = l.weekday))))
         -- A class a leaving teacher's notice plan handed on, while the sheet still names her for that box: her
         -- own row ends on her last day, and the plan said who goes on after it.
         or exists (
            select 1 from public.notice_plan_changes n
            where n.school_id = l.school_id and n.kind = 'group' and n.staff_id = l.staff_id
              and (l.id = any (n.made_lessons) or l.id = any (n.whole_lessons)
                   or (n.teaching_group_id = l.teaching_group_id and l.valid_from >= n.from_on
                       and exists (select 1 from public.lessons o
                                   where (o.id = any (n.made_lessons) or o.id = any (n.whole_lessons)) and o.school_id = l.school_id
                                     and o.period_id = l.period_id and o.weekday = l.weekday)))
              and exists (select 1 from pg_temp.replace_timetable_sheet x
                          where x.group_id = l.teaching_group_id and x.period_id = l.period_id and x.weekday = l.weekday
                            and x.staff_id = n.leaver_id)))
         ,
         v_groups is null or l.teaching_group_id = any (v_groups)
  from public.lessons l
  where l.school_id = p_school and l.session_id = p_session
    and (l.valid_to is null or l.valid_to >= v_from);
  -- Every temporary change holds its box, a Class's that is not the caller's
  -- too; only the caller's Classes' lessons are kept or replaced.
  select count(*) filter (where w.in_scope and (w.as_sheet or w.temporary)),
         coalesce(array_agg(w.id) filter (where w.temporary and not w.as_sheet), '{}')
    into v_kept, v_temporary
  from pg_temp.replace_timetable_week w;

  -- Every other lesson is replaced.
  for v_old in
    select w.id, w.valid_from
    from pg_temp.replace_timetable_week w
    where w.in_scope and not w.as_sheet and not w.temporary
    order by w.valid_from, w.id
  loop
    -- Every substitution still to come on this lesson is called off first, as
    -- the lesson cannot end while one stands. Where only the room changes (the
    -- sheet has the same group, period, day and teacher) they are put back,
    -- onto the new lesson, once it is added: they never show as called off.
    with off as (
      update public.substitutions s
         set cancelled_at = now(), cancelled_by = v_me, cancelled_why = 'timetable_replaced'
       where s.lesson_id = v_old.id and s.school_id = p_school
         and s.cancelled_at is null and s.on_date >= v_from
      returning s.id
    )
    select count(*), coalesce(array_agg(off.id), '{}') into v_n, v_ids from off;
    if v_old.valid_from < v_from and exists (
         select 1 from public.lessons o join pg_temp.replace_timetable_sheet x
           on x.group_id = o.teaching_group_id and x.period_id = o.period_id and x.weekday = o.weekday and x.staff_id = o.staff_id
         where o.id = v_old.id) then
      v_room_only := v_room_only || v_old.id;
      v_parked := v_parked || v_ids;
    else
      v_called_off := v_called_off + v_n;
    end if;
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

  -- Each row: one the week has as it stands is already set, yet the days
  -- before its first copy starts are added, and after its last copy ends when
  -- every copy of it has a last day (the week carries it on, as the sheet
  -- says); any other row is added from that day. Always around the days a
  -- temporary change holds its box, and no later than its teacher's last day.
  for v_row in
    select x.*, st.left_on, m.matched, m.all_end, m.first_start
    from pg_temp.replace_timetable_sheet x
    left join public.staff st on st.id = x.staff_id and st.school_id = p_school
    cross join lateral (
      select count(*) > 0 as matched,
             case when bool_and(l.valid_to is not null) then max(l.valid_to) end as all_end,
             min(l.valid_from) as first_start
      from pg_temp.replace_timetable_week w join public.lessons l on l.id = w.id
      where w.as_sheet and x.group_id = l.teaching_group_id and x.period_id = l.period_id and x.weekday = l.weekday
        and x.staff_id = l.staff_id and coalesce(x.room_id, v_none) = coalesce(l.room_id, v_none)
    ) m
    order by x."row"
  loop
    if v_row.matched then
      v_already := v_already + 1;
    end if;
    v_last := least(v_session.ends_on, v_row.left_on);
    v_any := false;
    -- Two stretches at most: from the change day (to the day before the first
    -- copy, for a row the week has), then after the last copy.
    for v_seg in 1..2 loop
      if v_seg = 1 then
        continue when v_row.matched and v_row.first_start <= v_from;
        v_start := v_from;
        v_end := case when v_row.matched then v_row.first_start - 1 end;
      else
        continue when not v_row.matched or v_row.all_end is null;
        v_start := v_row.all_end + 1;
        v_end := null;
      end if;
      v_cap := least(v_last, coalesce(v_end, v_last));
      for v_hole in
        select l.valid_from, l.valid_to
        from public.lessons l
        join public.teaching_groups g on g.id = l.teaching_group_id and g.school_id = l.school_id
        where l.id = any(v_temporary)
          and l.weekday = v_row.weekday and l.period_id = v_row.period_id
          and (l.valid_to is null or l.valid_to >= v_start)
          and (
            l.staff_id = v_row.staff_id
            or l.teaching_group_id = v_row.group_id
            or (v_row.room_id is not null and l.room_id = v_row.room_id)
            or ((g.kind = 'whole_section'
                 or exists (select 1 from public.teaching_groups g2
                            where g2.id = v_row.group_id and g2.school_id = p_school and g2.kind = 'whole_section'))
                and exists (select 1 from public.teaching_group_sections a
                            join public.teaching_group_sections b on b.section_id = a.section_id
                            where a.teaching_group_id = l.teaching_group_id and b.teaching_group_id = v_row.group_id))
          )
        order by l.valid_from
      loop
        exit when v_start is null or v_start > v_cap;
        if v_hole.valid_from > v_start then
          perform public.replace_timetable_add(p_school, p_session, v_row."row", v_row.group_id, v_row.period_id,
                                               v_row.weekday, v_row.staff_id, v_row.room_id, v_start,
                                               least(v_hole.valid_from - 1, v_cap));
          v_any := true;
        end if;
        v_start := case when v_hole.valid_to is null then null else greatest(v_start, v_hole.valid_to + 1) end;
      end loop;
      if v_start is not null and v_start <= v_cap then
        perform public.replace_timetable_add(p_school, p_session, v_row."row", v_row.group_id, v_row.period_id,
                                             v_row.weekday, v_row.staff_id, v_row.room_id, v_start,
                                             -- Open to the session's end, as the Section's week adds a lesson; to her last day for a leaver.
                                             case when v_end is not null then v_cap
                                                  when v_row.left_on is not null and v_row.left_on <= v_session.ends_on then v_row.left_on end);
        v_any := true;
      end if;
    end loop;
    if v_row.matched then
      if v_any then
        v_carried := v_carried + 1;
      end if;
    elsif v_any then
      v_added := v_added + 1;
    else
      v_held := v_held + 1;
    end if;
  end loop;

  -- A room-only change: the substitutions still to come go back, onto the
  -- lesson's new copy; any the new copy does not reach stay called off.
  if cardinality(v_parked) > 0 then
    update public.substitutions s
       set lesson_id = n.id, cancelled_at = null, cancelled_by = null, cancelled_why = null
      from public.lessons o
      join public.lessons n on n.school_id = o.school_id and n.session_id = o.session_id
        and n.teaching_group_id = o.teaching_group_id and n.period_id = o.period_id and n.weekday = o.weekday
        and n.staff_id = o.staff_id and n.id <> o.id and n.valid_from >= v_from
     where s.id = any(v_parked) and s.lesson_id = o.id and s.school_id = p_school
       and s.on_date >= n.valid_from and (n.valid_to is null or s.on_date <= n.valid_to);
    select count(*) into v_n from public.substitutions s where s.id = any(v_parked) and s.cancelled_at is not null;
    v_called_off := v_called_off + v_n;
  end if;

  return jsonb_build_object(
    'from', v_from,
    'added', v_added,
    'already_set', v_already,
    'held', v_held,
    'carried_on', v_carried,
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
  'The timetable upload of the admin, or of the Timetable in Charge for their Classes (audit F-157, F-250): from the day a change starts, the session''s week becomes the sheet. Lessons the sheet has as they stand and temporary changes (an exam or event day''s lesson, a colleague''s lesson for a long leave, a class a leaving teacher''s notice plan handed on, told by the records that made them) stay; every other lesson ends or comes off, its substitutions from that day called off as timetable_replaced; each new row is added around the days a temporary change holds its box, up to its teacher''s last day. All or nothing.';

-- The Timetable in Charge's check reads the plans through this function, so
-- it gives ended_on too (a column added at the end; the deployed page reads
-- only the columns it names). A function's columns change only by dropping
-- it, so its grants and comment are given again.
drop function public.timetable_leave_plans(uuid);
create function public.timetable_leave_plans(p_school uuid)
returns table (id uuid, staff_id uuid, teaching_group_id uuid, from_on date, to_on date, lesson_ids uuid[], ended_on date)
language sql stable security definer set search_path = '' as $$
  select c.id, c.staff_id, c.teaching_group_id, c.from_on, c.to_on, c.lesson_ids, c.ended_on
  from public.leave_plan_changes c
  where c.school_id = p_school and c.kind = 'group'
    and (
      public.is_admin(p_school)
      or exists (select 1 from public.sections s
                 where s.school_id = p_school and s.id in (select public.sections_i_timetable()))
    );
$$;
revoke execute on function public.timetable_leave_plans(uuid) from public, anon;
grant execute on function public.timetable_leave_plans(uuid) to authenticated;
comment on function public.timetable_leave_plans(uuid) is
  'The groups a long leave''s plan handed on, for the check of an uploaded week: whoever enters the timetable of some Section of the school (the admin, or the Timetable in Charge). ended_on is the first day the group was hers again when she came back early.';

reset lock_timeout;
