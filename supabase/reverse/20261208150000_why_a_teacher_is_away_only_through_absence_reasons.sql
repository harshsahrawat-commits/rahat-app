-- Reverse of 20261208150000_why_a_teacher_is_away_only_through_absence_reasons.sql:
-- signed-in people select every column of staff_absences again, reason
-- included, as staff_absences_read decides the rows. Revoking the table's
-- select also takes back the column grants. Nothing is lost.

set lock_timeout = '10s';

revoke select on public.staff_absences from authenticated;
grant select on public.staff_absences to authenticated;
