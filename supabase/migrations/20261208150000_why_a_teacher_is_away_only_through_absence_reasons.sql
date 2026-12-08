-- Why a teacher is away can no longer be read straight from staff_absences by
-- anyone signed in: only through absence_reasons() (audit F-071, second step).
--
-- WHY THIS EXISTS. 20261208130000 added absence_reasons(), which gives the
-- reason only to the teacher herself, whoever approves her leave today, the
-- principal, the admin and whoever arranges substitutions today for a Section
-- she teaches in the absence's days, and the app reads reasons through it.
-- But staff_absences_read still lets every arranger in the school read the
-- reason column itself, so Mr Arun, who arranges substitutions for Classes 9
-- to 12 only, could still read straight from the table that Mrs Sharma
-- (Class 3) is away because she is unwell. Harsh, 5 December 2026 (F-071,
-- option a): "Mr Arun, who substitutes, never sees why Mrs Rao is away."
--
-- WHAT IT DOES. The table-wide select on staff_absences gives way to a select
-- of every column but reason. The rows each person reads stay as
-- staff_absences_read decides; only the reason column is out of reach.
-- Functions that run as their owner (report_absence(), the leave functions,
-- absence_reasons()) still read it. A column added to staff_absences later is
-- unreadable by signed-in people until a migration grants it too.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Since #1253 (abe034d) the app selects
-- named columns of staff_absences, never reason, and reads reasons through
-- absence_reasons(). That app was live before this migration was pushed.
--
-- The reverse is supabase/reverse/20261208150000_why_a_teacher_is_away_only_through_absence_reasons.sql.

set lock_timeout = '10s';

revoke select on public.staff_absences from authenticated;
grant select (
  id, school_id, staff_id, starts_on, ends_on, period_ids, source, reported_by,
  request_key, created_at, withdrawn_at, withdrawn_by, ends_on_was, shortened_at,
  shortened_by
) on public.staff_absences to authenticated;
