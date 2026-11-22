-- Reverse of migration 20261122040000_office_takes_new_clerks.sql: once the
-- Office is on, only someone who has just become an admin joins it again, as
-- 20261120220000_departments.sql made it, and a clerk the admin adds later
-- is put in the Office by hand on the Departments page.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing is taken away: everyone the trigger or the
-- catch-up put in the Office stays in it, as if the admin had put them
-- there, and the admin takes out anyone who should not be.
--
-- WHAT IT KEEPS. The line a removal leaves in the events ledger
-- (department_member_removed_line() and its trigger) stays: the Departments
-- page no longer writes that line itself (app/actions/setup-departments.ts,
-- removeDepartmentMember), so dropping it would leave a removal unrecorded.
-- Its guard (department_member_removed_line_guard), which kept the API from
-- writing such a line only so that the joining rule could trust it, goes
-- with that rule.
--
-- HOW TO USE IT: no application code needs the joining triggers, so copy
-- this file to a new timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop trigger department_member_removed_line_guard on public.events;
drop function public.department_member_removed_line_guard();
drop trigger staff_kinds_clerks_join_office on public.staff_kinds;
drop trigger staff_clerk_joins_office_update on public.staff;
drop trigger staff_clerk_joins_office_insert on public.staff;
drop function public.staff_kind_clerks_join_office();
drop function public.staff_clerk_joins_office();
drop function public.office_takes_new_clerks(uuid, uuid);

reset lock_timeout;
