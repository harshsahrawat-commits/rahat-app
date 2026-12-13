-- Reverse of 20261213110000_timetable_plan_reads.sql: the two read-only
-- functions the Timetable in Charge's upload check asks go. Nothing is stored
-- in them, so nothing else changes. The app asks them only for a holder's
-- check, so run this after that code is gone.

set lock_timeout = '10s';

drop function if exists public.timetable_leave_plans(uuid);
drop function if exists public.timetable_notice_plans(uuid);
