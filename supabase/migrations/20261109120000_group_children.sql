-- The admin ticks which children belong to a teaching group they made, such
-- as an Olympiad batch or a remedial class (the My calendar plan, pull
-- request 7; the owner's answer (a) to its question 1, 7 November 2026).
--
-- WHY. A group the admin makes in School set-up ("Who teaches what") draws on
-- the Sections of one Class, but nothing chose which of those Sections'
-- children are in it: only Rahat's whole-Section groups fill themselves, and
-- only a school's own files could load members. A meeting or a notice sent to
-- such a group (audience_children(), 'group') therefore reached no family,
-- so a teacher could not invite "the Olympiad children" to their class.
--
-- WHAT. set_group_children(group, children) takes the whole list of children
-- the admin ticked and makes the group's memberships match it from today:
--   - a child newly ticked joins from today (or the session's first day, when
--     the session is still to come), as a 'chosen' membership of the group's
--     subject; a choice of that subject recorded without a group is given
--     this group instead of a second membership (or, when the child was not
--     yet in one of its Sections the day that choice began, gives way to it);
--   - a child no longer ticked leaves: their membership ends yesterday, or is
--     removed when it had not begun yet, so it never held;
--   - a child already in it is left as they are.
-- Only the school's admin may call it, only for a group they made (kind
-- 'custom') that is open, in a session not yet over, and only for children
-- placed today in one of the group's Sections. A child excused from the
-- subject, or with a mark in the group after the day they would leave, is
-- refused in words. Memberships are a child's record (the admin writes none
-- of a child's records, 3 October 2026); this one step is the exception the
-- owner's answer of 7 November makes for the groups the admin makes.
--
-- The row rules of subject_enrollments still admit only the office and a
-- child's Class teacher; this function writes as its owner, so it repeats
-- here the checks subject_enrollments_guard() makes for them (a place in the
-- group's Section, one account of a subject at a time, no mark left without
-- its membership).
--
-- HINTS raised here, read by lib/school/setup-errors.ts: group_moves,
-- not_admin, group_fills_itself, group_closed, group_session_over,
-- group_children_too_many, group_child_not_placed, group_child_exempt,
-- group_child_has_marks.
--
-- The reverse is supabase/reverse/20261109120000_group_children.sql.

set lock_timeout = '10s';

create or replace function public.set_group_children(p_group_id uuid, p_children uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group record;
  v_ses record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from date;
  v_children uuid[];
  v_child uuid;
  v_row record;
  v_choice record;
  v_added integer := 0;
  v_ended integer := 0;
begin
  select g.id, g.school_id, g.session_id, g.subject_id, g.kind, g.closed_on into v_group
  from public.teaching_groups g
  where g.id = p_group_id
  for update;
  if not found then
    raise exception 'that teaching group is not there'
      using errcode = 'no_data_found', hint = 'group_moves';
  end if;
  if v_group.school_id not in (select public.schools_i_admin()) then
    raise exception 'only the school''s admin chooses a group''s children'
      using errcode = '42501', hint = 'not_admin';
  end if;
  if v_group.kind <> 'custom' then
    raise exception 'a group for a subject taught to the whole Section takes every child of its Section'
      using errcode = 'check_violation', hint = 'group_fills_itself';
  end if;
  if v_group.closed_on is not null then
    raise exception 'that teaching group has closed'
      using errcode = 'check_violation', hint = 'group_closed';
  end if;
  select s.starts_on, s.ends_on into v_ses
  from public.academic_sessions s
  where s.id = v_group.session_id and s.school_id = v_group.school_id;
  if v_today > v_ses.ends_on then
    raise exception 'that group''s session is over'
      using errcode = 'check_violation', hint = 'group_session_over';
  end if;
  v_from := greatest(v_today, v_ses.starts_on);

  select coalesce(array_agg(distinct c), '{}') into v_children
  from unnest(coalesce(p_children, '{}')) c
  where c is not null;
  if cardinality(v_children) > 1000 then
    raise exception 'a group takes at most 1,000 children at a time'
      using errcode = 'check_violation', hint = 'group_children_too_many';
  end if;

  -- Every child ticked is placed on that day in one of the group's Sections,
  -- and is still on the school's roll.
  if exists (
    select 1 from unnest(v_children) c(id)
    where not exists (
      select 1
      from public.enrollments e
      join public.teaching_group_sections gs on gs.section_id = e.section_id and gs.teaching_group_id = v_group.id
      join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
      where e.student_id = c.id and e.school_id = v_group.school_id and e.session_id = v_group.session_id
        and v_from between e.valid_from and coalesce(e.valid_to, v_from)
    )
  ) then
    raise exception 'a child ticked is not placed in one of that group''s Sections'
      using errcode = 'check_violation', hint = 'group_child_not_placed';
  end if;

  -- A child excused from the subject joins none of its groups.
  if exists (
    select 1 from public.subject_enrollments o
    where o.student_id = any(v_children) and o.school_id = v_group.school_id
      and o.session_id = v_group.session_id and o.subject_id = v_group.subject_id
      and o.status = 'exempt' and (o.valid_to is null or o.valid_to >= v_from)
  ) then
    raise exception 'a child ticked is excused from that subject'
      using errcode = 'check_violation', hint = 'group_child_exempt';
  end if;

  -- Those no longer ticked leave: from yesterday, or never, when they had not begun.
  for v_row in
    select se.id, se.student_id, se.valid_from
    from public.subject_enrollments se
    where se.teaching_group_id = v_group.id and se.school_id = v_group.school_id
      and se.status = 'active' and (se.valid_to is null or se.valid_to >= v_from)
      and not (se.student_id = any(v_children))
    for update
  loop
    if exists (
      select 1
      from public.marks mk
      join public.assessments a on a.id = mk.assessment_id
      where mk.student_id = v_row.student_id and a.teaching_group_id = v_group.id
        and a.conducted_on >= greatest(v_from, v_row.valid_from)
    ) then
      raise exception 'a child unticked has a mark in that group from that day on'
        using errcode = 'check_violation', hint = 'group_child_has_marks';
    end if;
    if v_row.valid_from >= v_from then
      delete from public.subject_enrollments where id = v_row.id;
    else
      update public.subject_enrollments set valid_to = v_from - 1 where id = v_row.id;
    end if;
    v_ended := v_ended + 1;
  end loop;

  -- Those newly ticked join from that day.
  foreach v_child in array v_children loop
    continue when exists (
      select 1 from public.subject_enrollments se
      where se.student_id = v_child and se.teaching_group_id = v_group.id
        and se.status = 'active' and (se.valid_to is null or se.valid_to >= v_from)
    );
    -- A choice of the subject recorded before the group existed is given this
    -- group, when the child was already in one of its Sections the day the
    -- choice began; otherwise the choice gives way to a membership from that
    -- day, so a group is never held from a day its Sections did not have them.
    select o.id, o.valid_from into v_choice
    from public.subject_enrollments o
    where o.student_id = v_child and o.school_id = v_group.school_id
      and o.session_id = v_group.session_id and o.subject_id = v_group.subject_id
      and o.teaching_group_id is null and o.status = 'active' and o.valid_to is null
    limit 1
    for update;
    if v_choice.id is not null and exists (
      select 1
      from public.enrollments e
      join public.teaching_group_sections gs on gs.section_id = e.section_id and gs.teaching_group_id = v_group.id
      where e.student_id = v_child and e.school_id = v_group.school_id
        and v_choice.valid_from between e.valid_from and coalesce(e.valid_to, v_choice.valid_from)
    ) then
      update public.subject_enrollments set teaching_group_id = v_group.id where id = v_choice.id;
    else
      if v_choice.id is not null then
        if v_choice.valid_from >= v_from then
          delete from public.subject_enrollments where id = v_choice.id;
        else
          update public.subject_enrollments set valid_to = v_from - 1 where id = v_choice.id;
        end if;
      end if;
      insert into public.subject_enrollments
        (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from)
      values
        (v_group.school_id, v_child, v_group.session_id, v_group.subject_id, v_group.id, 'chosen', 'active', v_from);
    end if;
    v_added := v_added + 1;
  end loop;

  return jsonb_build_object('added', v_added, 'ended', v_ended, 'from', v_from);
end;
$$;

revoke execute on function public.set_group_children(uuid, uuid[]) from public, anon;
grant execute on function public.set_group_children(uuid, uuid[]) to authenticated;
comment on function public.set_group_children(uuid, uuid[]) is
  'The admin''s ticked children of a teaching group they made (an Olympiad batch, a remedial class): those newly ticked join from today, those unticked leave from yesterday, the rest stay as they are (the My calendar plan, pull request 7).';
