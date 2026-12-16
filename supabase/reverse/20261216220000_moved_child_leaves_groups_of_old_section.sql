-- Reverse of 20261216220000_moved_child_leaves_groups_of_old_section.sql:
-- takes away the trigger that takes a moved child out of the groups of their
-- old Section. The ends and removals it made stay as they are.

drop trigger if exists enrollments_move_leaves_other_groups on public.enrollments;
drop function if exists public.enrollments_move_leaves_other_groups();
