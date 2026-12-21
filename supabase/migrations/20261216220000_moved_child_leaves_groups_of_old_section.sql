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
-- (or from the day the old place began, if later) the child is placed in the
-- new Section's matching group: an open group the admin made (no closing
-- day recorded), of the same subject, drawn from the new Section and not the
-- old, whose name is the old group's once each Section's label is taken off
-- its start or end
-- ("Maths Olympiad 9-A" and "Maths Olympiad 9-B", or "Sanskrit" and
-- "Sanskrit"), when exactly one such group exists. With none, or more than
-- one, Rahat does not guess: a group of another name (Remedial Maths) is
-- never taken for it. Then, when the old place was the child's only record of
-- its subject that day, the subject is kept as a choice not yet in a group,
-- so the office still sees Meera takes Sanskrit and can give her a group.
-- A tick made after a move is recorded for a later day, while the child is
-- still in the old Section, ends the day before the move and is followed by
-- the matching group in the same way (subject_enrollments_move_ahead_ends()),
-- at the first move from today on to a Section the group does not draw from.
-- An old group already set to close ends only that group: the new Section's
-- group, or her choice of the subject, carries on past it (Harsh, 21 December
-- 2026: "if Meera is also moving to 9-B, then of course she is going to join
-- 9-B's math and prep group since 9-A is being shut down"), until her next
-- record of the subject with no group begins. An end of her own stays.
-- Until a move recorded ahead takes effect, a save of the new group's
-- "Choose children" list, which cannot show the child yet, leaves their place
-- still to come alone (set_group_children(), at the end of this file).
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

-- A group's name with a Section's label taken off its start or end, letters
-- and digits only: "Maths Olympiad 9-A" and "Maths Olympiad (9A)" both give
-- "mathsolympiad" for 9-A. Only a whole label at either end goes, so the
-- letters of "IC" inside "Physics" stay.
create or replace function public.move_group_name_key(p_name text, p_label text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           lower(regexp_replace(coalesce(p_name, ''), '[^[:alnum:]]', '', 'g')),
           '^' || l || '|' || l || '$', '', 'g')
    from (select lower(regexp_replace(coalesce(p_label, ''), '[^[:alnum:]]', '', 'g')) as l) x
   where x.l <> ''
$$;
revoke execute on function public.move_group_name_key(text, text) from public, anon, authenticated, service_role;
comment on function public.move_group_name_key(text, text) is
  'A group''s name with a Section''s label taken off its start or end, letters and digits only, for matching a moved child''s group in the new Section (#1001). Null for an empty label. Used by move_follows_into_new_section() only.';

-- The new Section's place that follows a group place a move ended: the
-- matching group's, or the subject kept as a choice not yet in a group.
create or replace function public.move_follows_into_new_section(
  p_school uuid, p_student uuid, p_session uuid, p_subject uuid, p_group uuid,
  p_old_section uuid, p_new_section uuid, p_from date, p_to date, p_place uuid,
  p_pass text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_to uuid;
  v_n integer;
  v_day date;
  v_ends date;
  v_cover date;
  v_next date;
begin
  -- A group's name with its Section's label taken out, letters and digits only.
  select public.move_group_name_key(g.name, cl.short_name || coalesce(sec.name, ''))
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
     and c.closed_on is null
     and exists (select 1 from public.teaching_group_sections gs where gs.teaching_group_id = c.id and gs.section_id = p_new_section)
     and not exists (select 1 from public.teaching_group_sections gs where gs.teaching_group_id = c.id and gs.section_id = p_old_section)
     and v_key is not null and v_key <> ''
     and public.move_group_name_key(c.name, cl.short_name || coalesce(sec.name, '')) = v_key;

  -- A move follows its places in two passes, each a call: 'group' those with
  -- a matching group, then 'choice' the rest, so a choice is only ever kept
  -- for days no new group place covers (a choice not yet in a group stands
  -- alone, and would shut out the group place after it). Null does both.
  if (p_pass = 'group' and v_n <> 1) or (p_pass = 'choice' and v_n = 1) then
    return;
  end if;

  -- An end that is only her old group closing is that group's, not hers: the
  -- new Section's group, or her choice of the subject, carries on (Harsh,
  -- 21 December 2026) until the day before her next record of the subject
  -- with no group (a choice or an exemption, which stands alone) begins, or
  -- open when there is none; grouped places sit side by side, and the walk
  -- below already meets hers in the new group. An end of her own, such as a
  -- leaving, stays.
  if p_to is not null and p_to >= (select g.closed_on from public.teaching_groups g where g.id = p_group) then
    select min(o.valid_from) - 1 into p_to
      from public.subject_enrollments o
     where o.student_id = p_student and o.school_id = p_school
       and o.session_id = p_session and o.subject_id = p_subject
       and o.teaching_group_id is null and o.valid_from > p_to;
  end if;

  begin
    -- With one matching group, her places in it already follow the old one;
    -- with none (or several, never guessed), any other record of the subject
    -- does, and the subject is kept as a choice not yet in a group. Either
    -- way only the days none of them covers get a place of their own, so a
    -- record that ends sooner (a group closing ahead) does not cut her off.
    if v_n <> 1 then
      v_to := null;
    end if;
    select ses.ends_on into v_ends from public.academic_sessions ses where ses.id = p_session;
    v_day := p_from;
    loop
      -- Not past the year's last day, where no record can be.
      exit when v_day is null or (p_to is not null and v_day > p_to) or v_day > v_ends;
      select max(coalesce(o.valid_to, 'infinity'::date)) into v_cover
        from public.subject_enrollments o
       where o.student_id = p_student and o.valid_from <= v_day
         and (o.valid_to is null or o.valid_to >= v_day)
         and case when v_to is not null
                  then o.teaching_group_id = v_to and o.status = 'active'
                  else o.school_id = p_school and o.session_id = p_session
                       and o.subject_id = p_subject and o.id <> p_place end;
      if v_cover is not null then
        exit when v_cover = 'infinity'::date;
        v_day := v_cover + 1;
        continue;
      end if;
      select min(o.valid_from) into v_next
        from public.subject_enrollments o
       where o.student_id = p_student and o.valid_from > v_day
         and (p_to is null or o.valid_from <= p_to)
         and case when v_to is not null
                  then o.teaching_group_id = v_to and o.status = 'active'
                  else o.school_id = p_school and o.session_id = p_session
                       and o.subject_id = p_subject and o.id <> p_place end;
      insert into public.subject_enrollments
        (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from, valid_to)
      values (p_school, p_student, p_session, p_subject, v_to, 'chosen', 'active', v_day,
              case when v_next is null then p_to else v_next - 1 end);
      v_day := v_next;
    end loop;
  exception when check_violation or unique_violation then
    -- One the membership rules will not give (the group closed, the child
    -- excused, the year over, a place there already open): left out rather
    -- than refuse the move.
    null;
  end;
end;
$$;
revoke execute on function public.move_follows_into_new_section(uuid, uuid, uuid, uuid, uuid, uuid, uuid, date, date, uuid, text) from public, anon, authenticated, service_role;
comment on function public.move_follows_into_new_section(uuid, uuid, uuid, uuid, uuid, uuid, uuid, date, date, uuid, text) is
  'For a group place a Section move ended: from the move''s day, the place in the new Section''s matching group (an open custom group of the subject drawn from the new Section and not the old, named as the old once each Section''s label is taken out, when exactly one exists), else the subject as a choice not yet in a group; in either case only for the days nothing else of hers already covers (#1001, Harsh 18 December 2026). Called by the move triggers only.';

create or replace function public.enrollments_move_leaves_other_groups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old record;
  v_m record;
  v_ended jsonb := '[]'::jsonb;
  v_f record;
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
     -- Earliest first, so a later place of the same group finds the one an
     -- earlier place was followed by.
     order by se.valid_from, se.id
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
    v_ended := v_ended || jsonb_build_object(
      'id', v_m.id, 'subject', v_m.subject_id, 'grp', v_m.teaching_group_id,
      'from', greatest(v_m.valid_from, new.valid_from), 'to', v_m.valid_to);
  end loop;
  -- Then, once every place the move ends has ended, what follows each: from
  -- the move's day (not before the old place began, so a tick dated after
  -- the move's day is followed from its own day), the new Section's matching
  -- group, or the subject kept as a choice. Read after all the ends, what
  -- already covers a day does not depend on the order the places were ended
  -- in; the longest first, so one place covers what a shorter one would.
  -- Places with a matching group in the new Section go first, then the rest.
  for v_f in
    select (x->>'id')::uuid as id, (x->>'subject')::uuid as subject_id, (x->>'grp')::uuid as grp,
           (x->>'from')::date as valid_from, (x->>'to')::date as valid_to, p.pass
      from jsonb_array_elements(v_ended) x
     cross join (values (1, 'group'), (2, 'choice')) as p(n, pass)
     order by p.n, coalesce((x->>'to')::date, 'infinity'::date) desc, (x->>'from')::date, x->>'id'
  loop
    perform public.move_follows_into_new_section(
      new.school_id, new.student_id, new.session_id, v_f.subject_id, v_f.grp,
      v_old.section_id, new.section_id, v_f.valid_from, v_f.valid_to, v_f.id, v_f.pass);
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
-- It runs after the place is written, so the place is ended before anything
-- follows it, and a choice given its group here is not counted as another
-- record of its subject. A leaving recorded ahead
-- (subject_enrollments_leaver_ends()) may already have ended it sooner.
create or replace function public.subject_enrollments_move_ahead_ends()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_on date;
  v_sec uuid;
  v_end date;
  v_status text;
  v_next_sec uuid;
  v_next_from date;
  v_next_end date;
  v_next_status text;
begin
  if (select auth.uid()) is null
     or new.source <> 'chosen' or new.status <> 'active'
     or new.teaching_group_id is null
     or (tg_op = 'UPDATE' and old.teaching_group_id is not null) then
    return null;
  end if;
  -- The child's place today, or on the new place's first day when that is
  -- later: a choice given its group keeps its own first day, which can lie in
  -- an earlier Section.
  v_on := greatest(new.valid_from, (now() at time zone 'Asia/Kolkata')::date);
  select e.section_id, e.valid_to, e.status::text into v_sec, v_end, v_status
    from public.enrollments e
   where e.student_id = new.student_id and e.school_id = new.school_id and e.session_id = new.session_id
     and e.valid_from <= v_on and (e.valid_to is null or e.valid_to >= v_on)
   order by e.valid_from desc
   limit 1;
  -- Each later move in turn, until one goes to a Section the group does not draw from.
  loop
    if v_sec is null or v_status is distinct from 'section_changed'
       or not exists (
         select 1 from public.teaching_group_sections gs
          where gs.teaching_group_id = new.teaching_group_id and gs.section_id = v_sec) then
      return null;
    end if;
    v_next_sec := null;
    select e.section_id, e.valid_from, e.valid_to, e.status::text
      into v_next_sec, v_next_from, v_next_end, v_next_status
      from public.enrollments e
     where e.student_id = new.student_id and e.school_id = new.school_id and e.session_id = new.session_id
       and e.valid_from = v_end + 1 and e.section_id <> v_sec
     order by e.valid_from
     limit 1;
    if v_next_sec is null then
      return null;
    end if;
    exit when not exists (
      select 1 from public.teaching_group_sections gs
       where gs.teaching_group_id = new.teaching_group_id and gs.section_id = v_next_sec);
    v_sec := v_next_sec;
    v_end := v_next_end;
    v_status := v_next_status;
  end loop;
  -- Only when the place would still be open on the move's day.
  if new.valid_to is not null and new.valid_to < v_next_from then
    return null;
  end if;
  update public.subject_enrollments set valid_to = v_end where id = new.id;
  perform public.move_follows_into_new_section(
    new.school_id, new.student_id, new.session_id, new.subject_id, new.teaching_group_id,
    v_sec, v_next_sec, v_next_from, new.valid_to, new.id);
  return null;
end;
$$;
revoke execute on function public.subject_enrollments_move_ahead_ends() from public, anon, authenticated, service_role;
comment on function public.subject_enrollments_move_ahead_ends() is
  'A tick into a group drawn from a child''s old Section, made while their move to a Section it does not draw from is recorded for a later day, ends the day before the move and is followed by the new Section''s matching group (#1001). Trigger only.';

create trigger subject_enrollments_move_ahead_ends
  after insert or update of teaching_group_id on public.subject_enrollments
  for each row execute function public.subject_enrollments_move_ahead_ends();

-- A moved child's place in the new Section's group, from a move's day still
-- to come: until that day the child is placed in the old Section, so the
-- group's "Choose children" list cannot show or tick them, and a save of it
-- before then would remove the place without a word. The save now leaves such
-- a place alone; everything else it does is as before (20261109120000).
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
      -- A place still to come of a child not placed today in one of the
      -- group's Sections, as a move recorded ahead gives one from the move's
      -- day (#1001): the list cannot tick them yet, so it leaves the place alone.
      and not (
        se.valid_from > v_from
        and not exists (
          select 1
          from public.enrollments e
          join public.teaching_group_sections gs on gs.section_id = e.section_id and gs.teaching_group_id = v_group.id
          where e.student_id = se.student_id and e.school_id = v_group.school_id
            and v_from between e.valid_from and coalesce(e.valid_to, v_from)
        )
      )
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
  'The admin''s ticked children of a teaching group they made (an Olympiad batch, a remedial class): those newly ticked join from today, those unticked leave from yesterday, the rest stay as they are, and a place still to come of a child it cannot list yet (moved in ahead) is left alone (the My calendar plan, pull request 7; #1001).';
