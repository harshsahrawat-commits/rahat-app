-- Reverse of 20261224150000_rahat_keeps_its_plan_for_a_long_leave.sql: the
-- kept plans go, and the page matches timetables by rules again. A plan is
-- only a suggestion; what Apply handed over is in leave_plan_changes and
-- stays. The plan page reads these, so run this after that code is gone.

set lock_timeout = '10s';

drop function if exists public.long_leave_plan_save(uuid, jsonb, text);
drop function if exists public.long_leave_plan_begin(uuid, uuid, date, text);
drop function if exists public.long_leave_tests(uuid, date);
drop function if exists public.long_leave_i_plan_from(uuid, date);
drop table if exists public.long_leave_plans;
drop function if exists public.long_leaves_i_plan();
drop function if exists public.long_leave_last_day(uuid, date, date, date);
