-- Reverse of migration 20261122060000_children_leave.sql: Rahat no longer
-- holds children's leave.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every leave a family told the school of or the school
-- recorded, with who told it, who gave a reason that came later, and whether
-- it was taken back. The register
-- keeps every mark that was saved, "Approved leave" included, and the ledger
-- keeps its lines about each leave.
--
-- HOW TO USE IT: deploy application code that no longer reads student_leaves
-- or calls tell_child_leave(), give_child_leave_reason(),
-- withdraw_child_leave(), parent_child_leaves(), section_children_on_leave(),
-- my_tests_children_on_leave() or child_leave_i_record() first; then copy
-- this file to a new timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop function public.my_tests_children_on_leave(date);
drop function public.section_children_on_leave(uuid, date);
drop function public.parent_child_leaves(uuid);
drop function public.withdraw_child_leave(uuid, date);
drop function public.give_child_leave_reason(uuid, text, text);
drop function public.tell_child_leave(uuid, uuid, date, date, text, text, uuid);
drop function public.child_leave_teller(uuid, uuid);
drop function public.child_leave_i_record(uuid, uuid);

drop table public.student_leaves;

drop function public.children_i_read_leave_of();
drop function public.schools_i_read_child_leaves();
