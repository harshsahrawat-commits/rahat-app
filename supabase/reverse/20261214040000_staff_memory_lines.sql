-- Reverse of 20261214040000_staff_memory_lines.sql: Part B of the staff page,
-- its table and functions, go, with every line and every deletion in them.
-- Nothing else refers to them. The staff page and Rahat's clock read and
-- write them, so run this after that code is gone.

set lock_timeout = '10s';

drop table if exists public.staff_pattern_checks;
drop table if exists public.staff_patterns;
drop function if exists public.staff_patterns_to_check(integer);
drop function if exists public.staff_patterns_record(uuid, uuid, jsonb);
drop function if exists public.staff_pattern_delete(uuid);
