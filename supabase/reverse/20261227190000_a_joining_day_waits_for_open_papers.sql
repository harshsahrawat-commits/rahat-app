-- Reverse of 20261227190000_a_joining_day_waits_for_open_papers.sql: a joining
-- day moves ahead again whatever paper is open. Nothing was written on any row,
-- so none changes.

set lock_timeout = '10s';

drop trigger if exists joining_day_waits_for_open_papers on public.staff;
drop function if exists public.joining_day_waits_for_open_papers();
