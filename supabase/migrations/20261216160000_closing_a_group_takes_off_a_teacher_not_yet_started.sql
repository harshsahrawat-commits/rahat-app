-- Closing a teaching group takes off a teacher whose assignment had not
-- begun, instead of leaving her on the closed group for one day (#1065).
--
-- WHY. The admin gives Mrs Sharma 3-B's English from next Monday; today the
-- admin stops teaching English to the whole of 3-B, so the group closes
-- today. teaching_groups_closed_ends_assignments() (20261108010000) set
-- every later last day to greatest(closed_on, valid_from), so her
-- assignment, which starts next Monday, ended next Monday instead of going:
-- on that one Monday she alone taught a closed group, and everything that
-- reads a group's teachers by date (groups_i_teach(), her timetable, her
-- work list, the substitution check) counted her. It is the teacher side of
-- #1021, which #1064 fixed for children (20261127120000).
--
-- WHAT. The closing now removes an assignment that begins after the closing
-- day, as it already removes a child's membership that begins after it
-- (#1064). Nothing refers to a teaching_assignments row by a foreign key:
-- lessons and substitutions name the teacher and the group, and the records
-- a last day or a long-leave plan keeps name a row's id only to change it
-- again, which then finds nothing to change. The rest end on the closing day, as
-- before. The rows a past closing left as one-day stubs are removed once,
-- below.
--
-- WHO READS AND WRITES. Nobody new: no table, no column, no grant. The
-- function stays its trigger's alone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The deployed app closes a group as
-- before; a teacher due to start after the closing is simply not on the
-- group rather than on it for one day. Production holds no schools.
--
-- The reverse is supabase/reverse/20261216160000_closing_a_group_takes_off_a_teacher_not_yet_started.sql.

create or replace function public.teaching_groups_closed_ends_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A teacher due to start after the closing day never taught the group.
  delete from public.teaching_assignments ta
  where ta.teaching_group_id = new.id and ta.school_id = new.school_id
    and ta.valid_from > new.closed_on;
  update public.teaching_assignments ta
  set valid_to = new.closed_on
  where ta.teaching_group_id = new.id and ta.school_id = new.school_id
    and (ta.valid_to is null or ta.valid_to > new.closed_on);
  return null;
end;
$$;

comment on function public.teaching_groups_closed_ends_assignments() is
  'Closing a teaching group ends its teachers on the closing day: a row with no last day, or a later one, is brought to that day (#652), and a row that begins after it is removed, since it never began (#1065).';
revoke execute on function public.teaching_groups_closed_ends_assignments() from public, anon, authenticated;

-- The groups already closed: a teacher left on one for a day it never ran.
delete from public.teaching_assignments ta
using public.teaching_groups g
where g.id = ta.teaching_group_id and g.school_id = ta.school_id
  and g.closed_on is not null
  and ta.valid_from > g.closed_on;
