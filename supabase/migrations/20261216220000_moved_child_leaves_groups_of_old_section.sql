-- A child who moves to a Section a group they were ticked into does not draw
-- from leaves that group on the day of the move (#1001).
--
-- WHY THIS EXISTS. The admin makes a group for a batch, say Maths Olympiad,
-- drawn from 9-A only, and ticks Aarav into it. When the office moves Aarav
-- to 9-B, Rahat ends the memberships it keeps by itself for 9-A's subjects
-- (sync_student_subjects()), but the place the admin ticked stayed open,
-- although the group does not draw from 9-B. So his family kept getting the
-- group's notices and classes, and the group's "Choose children" list (which
-- lists only the children of its Sections) no longer showed him: the next
-- save of that list dropped him without a word.
--
-- WHAT IT DOES (Harsh, 18 December 2026: "if a child is moved from one
-- [Section] to another, it basically leaves all the additional groups that it
-- was a part of in 9A and becomes a part of all the relevant groups in 9B";
-- a group taught across both Sections keeps her). When a child's new place
-- in a Section begins the day after their place in another Section of the
-- same year ended as a move ('section_changed'), each of their places in a
-- group of that year that is still open on the move's day, that the admin
-- ticked or the office chose ('chosen', active), and whose group draws from
-- the old Section and not from the new one, ends the day before the move, or
-- is removed when it began on or after the move's day, so it never held.
-- That holds for an extra group (the Maths Olympiad beside Class 9's Maths)
-- and for an optional subject (Meera's Sanskrit) alike. From the move's day
-- the child is placed in the new Section's matching group: an open group the
-- admin made, of the same subject, drawn from the new Section and not the
-- old, whose name is the old group's once each Section's label is taken out
-- ("Maths Olympiad 9-A" and "Maths Olympiad 9-B", or "Sanskrit" and
-- "Sanskrit"), when exactly one such group exists. With none, or more than
-- one, Rahat does not guess: a group of another name (Remedial Maths) is
-- never taken for it. Then, when the old place was the child's only record of
-- its subject that day, the subject is kept as a choice not yet in a group,
-- so the office still sees Meera takes Sanskrit and can give her a group.
-- A tick made after a move is recorded for a later day, while the child is
-- still in the old Section, ends the day before the move and is followed by
-- the matching group in the same way (subject_enrollments_move_ahead_ends()).
-- A place with a mark in that group on a test held on or after the move's
-- day is left as it is and is followed by nothing, so a mark never refuses a
-- move; the admin can then take the child out by hand. A group that draws
-- from the new Section too keeps the child. A place the membership rules
-- will not give (the new group closed, the child excused) is left out rather
-- than refuse the move. Rahat's loader, writing a school's history
-- (rahat.loading, with no request from the app), ends what the package ends,
-- so it is left alone.
--
-- WHO READS AND WRITES. Nobody new: no table, no column, no grant. The
-- triggers' functions, and the helper they share
-- (move_follows_into_new_section()), are theirs alone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a move is made exactly
-- as before, and refused for nothing it was not refused for before. No
-- screen moves a child today (only move_student(), through the API), so no
-- screen's words change. Production holds no school.
--
-- The reverse is supabase/reverse/20261216220000_moved_child_leaves_groups_of_old_section.sql.

set lock_timeout = '10s';

-- The new Section's place that follows a group place a move ended: the
-- matching group's, or the subject kept as a choice not yet in a group.
create or replace function public.move_follows_into_new_section(
  p_school uuid, p_student uuid, p_session uuid, p_subject uuid, p_group uuid,
  p_old_section uuid, p_new_section uuid, p_from date, p_to date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_to uuid;
  v_n integer;
begin
  -- A group's name with its Section's label taken out, letters and digits only.
  select replace(lower(regexp_replace(coalesce(g.name, ''), '[^[:alnum:]]', '', 'g')),
                 lower(regexp_replace(cl.short_name || coalesce(sec.name, ''), '[^[:alnum:]]', '', 'g')), '')
    into v_key
    from public.teaching_groups g, public.sections sec
    join public.class_levels cl on cl.id = sec.class_level_id
   where g.id = p_group and sec.id = p_old_section;

  select count(*), min(c.id::text)::uuid into v_n, v_to
    from public.teaching_groups c
    join public.sections sec on sec.id = p_new_section
    join public.class_levels cl on cl.id = sec.class_level_id
   where c.school_id = p_school and c.session_id = p_session and c.subject_id = p_subject
     and c.kind = 'custom' and c.id <> p_group
     and (c.closed_on is null or c.closed_on >= p_from)
     and exists (select 1 from public.teaching_group_sections gs where gs.teaching_group_id = c.id and gs.section_id = p_new_section)
     and not exists (select 1 from public.teaching_group_sections gs where gs.teaching_group_id = c.id and gs.section_id = p_old_section)
     and v_key is not null and v_key <> ''
     and replace(lower(regexp_replace(c.name, '[^[:alnum:]]', '', 'g')),
                 lower(regexp_replace(cl.short_name || coalesce(sec.name, ''), '[^[:alnum:]]', '', 'g')), '') = v_key;

  begin
    if v_n = 1 then
      if not exists (
        select 1 from public.subject_enrollments o
         where o.student_id = p_student and o.teaching_group_id = v_to and o.status = 'active'
           and o.valid_from <= p_from and (o.valid_to is null or o.valid_to >= p_from)
      ) then
        insert into public.subject_enrollments
          (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from, valid_to)
        values (p_school, p_student, p_session, p_subject, v_to, 'chosen', 'active', p_from, p_to);
      end if;
    elsif not exists (
      select 1 from public.subject_enrollments o
       where o.student_id = p_student and o.school_id = p_school and o.session_id = p_session
         and o.subject_id = p_subject and o.teaching_group_id is distinct from p_group
         and (o.valid_to is null or o.valid_to >= p_from)
    ) then
      insert into public.subject_enrollments
        (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from, valid_to)
      values (p_school, p_student, p_session, p_subject, null, 'chosen', 'active', p_from, p_to);
    end if;
  exception when check_violation then
    -- One the membership rules will not give (the group closed, the child
    -- excused, the year over): left out rather than refuse the move.
    null;
  end;
end;
$$;
revoke execute on function public.move_follows_into_new_section(uuid, uuid, uuid, uuid, uuid, uuid, uuid, date, date) from public, anon, authenticated, service_role;
comment on function public.move_follows_into_new_section(uuid, uuid, uuid, uuid, uuid, uuid, uuid, date, date) is
  'For a group place a Section move ended: from the move''s day, the place in the new Section''s matching group (an open custom group of the subject drawn from the new Section and not the old, named as the old once each Section''s label is taken out, when exactly one exists), else, when nothing else records the subject, the subject as a choice not yet in a group (#1001, Harsh 18 December 2026). Called by the move triggers only.';

create or replace function public.enrollments_move_leaves_other_groups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old record;
  v_m record;
begin
  if nullif(current_setting('request.jwt.claims', true), '') is null
     and current_setting('rahat.loading', true) = 'on' then
    return null;
  end if;
  -- The place this one follows: in the same year, ended as a move the day before.
  select e.section_id into v_old
    from public.enrollments e
   where e.student_id = new.student_id and e.school_id = new.school_id and e.session_id = new.session_id
     and e.id <> new.id and e.status = 'section_changed' and e.valid_to = new.valid_from - 1
     and e.section_id <> new.section_id
   order by e.valid_from desc
   limit 1;
  if not found then
    return null;
  end if;

  for v_m in
    select se.id, se.valid_from, se.valid_to, se.teaching_group_id, se.subject_id
      from public.subject_enrollments se
     where se.student_id = new.student_id and se.school_id = new.school_id and se.session_id = new.session_id
       and se.source = 'chosen' and se.status = 'active' and se.teaching_group_id is not null
       and (se.valid_to is null or se.valid_to >= new.valid_from)
       and exists (
         select 1 from public.teaching_group_sections gs
          where gs.teaching_group_id = se.teaching_group_id and gs.section_id = v_old.section_id
       )
       and not exists (
         select 1 from public.teaching_group_sections gs
          where gs.teaching_group_id = se.teaching_group_id and gs.section_id = new.section_id
       )
       and not exists (
         select 1
           from public.marks mk
           join public.assessments a on a.id = mk.assessment_id
          where mk.student_id = se.student_id and a.teaching_group_id = se.teaching_group_id
            and a.conducted_on >= new.valid_from
       )
     order by se.id
     for update
  loop
    begin
      if v_m.valid_from >= new.valid_from then
        -- A place that had not begun goes, unless it alone backs a mark in a
        -- test with no date yet: a delete runs no guard, so it is kept, as
        -- the closing of a group and a leaving keep it (#1063).
        continue when exists (
          select 1
            from public.marks mk
            join public.assessments a on a.id = mk.assessment_id
           where mk.student_id = new.student_id and a.teaching_group_id = v_m.teaching_group_id
             and a.conducted_on is null
             and not exists (
                   select 1 from public.subject_enrollments o
                    where o.student_id = new.student_id and o.teaching_group_id = v_m.teaching_group_id
                      and o.id <> v_m.id and o.status = 'active')
        );
        delete from public.subject_enrollments where id = v_m.id;
      else
        update public.subject_enrollments set valid_to = new.valid_from - 1 where id = v_m.id;
      end if;
    exception when check_violation then
      -- One the membership rules will not end on that day (an end already
      -- past, or a mark they count): left as it is rather than refuse the
      -- move, and followed by nothing.
      continue;
    end;
    -- From the move's day, the new Section's matching group, or the subject kept as a choice.
    perform public.move_follows_into_new_section(
      new.school_id, new.student_id, new.session_id, v_m.subject_id, v_m.teaching_group_id,
      v_old.section_id, new.section_id, new.valid_from, v_m.valid_to);
  end loop;
  return null;
end;
$$;
revoke execute on function public.enrollments_move_leaves_other_groups() from public, anon, authenticated, service_role;
comment on function public.enrollments_move_leaves_other_groups() is
  'A child moved to another Section of the same year leaves, on the day of the move, each group they were ticked into or chose that draws from the old Section and not the new one (ended the day before, or removed when it had not begun), unless they have a mark in it from that day on, or a place not yet begun alone backs a mark in a test with no date, and from that day joins the new Section''s matching group (move_follows_into_new_section(); #1001, Harsh 18 December 2026). Trigger only.';

create trigger enrollments_move_leaves_other_groups
  after insert on public.enrollments
  for each row execute function public.enrollments_move_leaves_other_groups();

-- A tick made while a move is recorded for a later day: the child is still
-- placed in the old Section, so set_group_children() accepts them in a group
-- drawn from it, and the trigger above has already run. The new place ends
-- the day before the move, and is followed by the new Section's matching
-- group from the move's day, as one made before the move was recorded would.
-- Named after subject_enrollments_leaver_ends(), so it runs after it and
-- keeps the earlier of the two ends.
create or replace function public.subject_enrollments_move_ahead_ends()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old record;
  v_next record;
begin
  if (select auth.uid()) is null
     or new.source <> 'chosen' or new.status <> 'active'
     or new.teaching_group_id is null
     or (tg_op = 'UPDATE' and old.teaching_group_id is not null) then
    return new;
  end if;
  -- The child's place on the new place's first day, ending ahead as a move.
  select e.section_id, e.valid_to into v_old
    from public.enrollments e
   where e.student_id = new.student_id and e.school_id = new.school_id and e.session_id = new.session_id
     and e.status = 'section_changed' and e.valid_from <= new.valid_from and e.valid_to >= new.valid_from
   order by e.valid_from desc
   limit 1;
  if not found then
    return new;
  end if;
  select e.section_id, e.valid_from into v_next
    from public.enrollments e
   where e.student_id = new.student_id and e.school_id = new.school_id and e.session_id = new.session_id
     and e.valid_from = v_old.valid_to + 1 and e.section_id <> v_old.section_id
   order by e.valid_from
   limit 1;
  if not found then
    return new;
  end if;
  if not exists (
       select 1 from public.teaching_group_sections gs
        where gs.teaching_group_id = new.teaching_group_id and gs.section_id = v_old.section_id)
     or exists (
       select 1 from public.teaching_group_sections gs
        where gs.teaching_group_id = new.teaching_group_id and gs.section_id = v_next.section_id) then
    return new;
  end if;
  -- Only when the place would still be open on the move's day.
  if new.valid_to is not null and new.valid_to < v_next.valid_from then
    return new;
  end if;
  perform public.move_follows_into_new_section(
    new.school_id, new.student_id, new.session_id, new.subject_id, new.teaching_group_id,
    v_old.section_id, v_next.section_id, v_next.valid_from, new.valid_to);
  new.valid_to := v_old.valid_to;
  return new;
end;
$$;
revoke execute on function public.subject_enrollments_move_ahead_ends() from public, anon, authenticated, service_role;
comment on function public.subject_enrollments_move_ahead_ends() is
  'A tick into a group drawn from a child''s old Section, made while their move to a Section it does not draw from is recorded for a later day, ends the day before the move and is followed by the new Section''s matching group (#1001). Trigger only.';

create trigger subject_enrollments_move_ahead_ends
  before insert or update of teaching_group_id on public.subject_enrollments
  for each row execute function public.subject_enrollments_move_ahead_ends();
