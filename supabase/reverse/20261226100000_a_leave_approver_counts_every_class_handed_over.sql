-- Reverse of 20261226100000_a_leave_approver_counts_every_class_handed_over.sql.
-- Revert the app first: the plan for a long leave calls this function.

set lock_timeout = '10s';

drop function if exists public.handed_over_periods(uuid, date, date);
