-- Reverse of 20261208130000_who_reads_why_a_teacher_is_away.sql:
-- absence_reasons() is dropped. Nothing is lost: the function stored nothing,
-- and every reason stays on staff_absences.

set lock_timeout = '10s';

drop function if exists public.absence_reasons(uuid, uuid[]);
