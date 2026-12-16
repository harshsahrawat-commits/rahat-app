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
-- WHAT IT DOES (the coordinator's choice (a), 16 December 2026, following
-- the rule that a group's children come from its Sections). When a child's
-- new place in a Section begins the day after their place in another Section
-- of the same year ended as a move ('section_changed'), each of their places
-- in a group of that year that is still open on the move's day, that the
-- admin ticked or the office chose ('chosen', active), and whose group draws
-- from the old Section and not from the new one, ends the day before the move, or is removed when it began on or after
-- the move's day, so it never held. A place with a mark in that group on a
-- test held on or after the move's day is left as it is, so a mark never
-- refuses a move; the admin can then take the child out by hand. A group
-- that draws from the new Section too keeps the child. If the school wants
-- the child to stay, the admin adds the new Section to the group and ticks
-- them again. Rahat's loader, writing a school's history (rahat.loading, with
-- no request from the app), ends what the package ends, so it is left alone.
--
-- WHO READS AND WRITES. Nobody new: no table, no column, no grant. The
-- trigger's function is the trigger's alone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a move is made exactly
-- as before, and refused for nothing it was not refused for before. No
-- screen moves a child today (only move_student(), through the API), so no
-- screen's words change. Production holds no school.
--
-- The reverse is supabase/reverse/20261216220000_moved_child_leaves_groups_of_old_section.sql.

set lock_timeout = '10s';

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
    select se.id, se.valid_from, se.teaching_group_id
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
      -- past, or a mark they count): left as it is rather than refuse the move.
      null;
    end;
  end loop;
  return null;
end;
$$;
revoke execute on function public.enrollments_move_leaves_other_groups() from public, anon, authenticated, service_role;
comment on function public.enrollments_move_leaves_other_groups() is
  'A child moved to another Section of the same year leaves, on the day of the move, each group they were ticked into or chose that draws from the old Section and not the new one (ended the day before, or removed when it had not begun), unless they have a mark in it from that day on, or a place not yet begun alone backs a mark in a test with no date (#1001). Trigger only.';

create trigger enrollments_move_leaves_other_groups
  after insert on public.enrollments
  for each row execute function public.enrollments_move_leaves_other_groups();
