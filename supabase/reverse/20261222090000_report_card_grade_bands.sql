-- Reverse of migration 20261222090000_report_card_grade_bands.sql: every
-- school's report cards print CBSE's eight bands again, and the admin can no
-- longer change them.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IS LOST. Each school's own grade bands (document_settings.grade_bands)
-- go with the column; they come back only from the daily backup. Report
-- cards already issued keep the grades they were printed with.
--
-- HOW TO USE IT, only if a school's own grades have to come out: deploy
-- application code that no longer reads grade_bands or calls
-- set_grade_bands() first; then copy this file to a new timestamped
-- migration and promote it like any other.

set lock_timeout = '10s';

drop function public.set_grade_bands(uuid, text, jsonb);
alter table public.document_settings drop column grade_bands;
drop function public.school_grade_bands_ok(jsonb);
drop function public.grade_bands_ok(jsonb);
