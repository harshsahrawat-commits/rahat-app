-- Reverse of migration 20261130180000_case_gap_library_check.sql: a gap's
-- check of what Rahat already has (capability 6, A17) comes out. The four
-- columns, their check and index, the trigger that empties them and its
-- function go, and the findings' guard is as migration 20261124010000 made it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every gap's check, with what it found and who made it; a
-- plan made after it no longer waits for the check.
--
-- HOW TO USE IT: deploy application code that no longer reads or writes the
-- check first; then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '10s';

drop trigger case_findings_library_resets on public.case_findings;
drop function public.case_findings_library_resets();

drop trigger case_findings_guard on public.case_findings;
create trigger case_findings_guard before insert or update on public.case_findings
  for each row execute function public.case_row_guard(
    'fixed:source_id', 'fixed:page', 'fixed:words',
    'keep:sentence:read_sentence', 'keep:kind:read_kind',
    'edit:corrected_at:corrected_by:sentence:kind', 'mark:struck_at:struck_by'
  );

alter table public.case_findings drop constraint case_findings_library_check;
alter table public.case_findings
  drop column library_marked_by,
  drop column library_marked_at,
  drop column library_found,
  drop column library_mark;

reset lock_timeout;
