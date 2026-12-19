-- Reverse of 20261216220000_moved_child_leaves_groups_of_old_section.sql:
-- takes away the trigger that takes a moved child out of the groups of their
-- old Section, and the one that ends a tick made while a move is recorded
-- ahead, and the helper that places the child in the new Section's matching
-- group. The ends, removals and new places they made stay as they are.

drop trigger if exists enrollments_move_leaves_other_groups on public.enrollments;
drop function if exists public.enrollments_move_leaves_other_groups();
drop trigger if exists subject_enrollments_move_ahead_ends on public.subject_enrollments;
drop function if exists public.subject_enrollments_move_ahead_ends();
drop function if exists public.move_follows_into_new_section(uuid, uuid, uuid, uuid, uuid, uuid, uuid, date, date);
