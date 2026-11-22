-- Reverse of migration 20261122090000_attendance_rules.sql: Rahat no longer
-- holds attendance rules for each Class, or the warnings sent to families.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every attendance rule the admin set, with who set and
-- removed it, and every warning the school recorded giving a family. The
-- register keeps every mark, the messages sent to families stay in their
-- conversations, and the ledger keeps its lines about each rule and warning.
--
-- HOW TO USE IT: deploy application code that no longer reads
-- attendance_rules or attendance_warnings, or calls save_attendance_rule(),
-- remove_attendance_rule(), record_attendance_warning(),
-- attendance_rule_counts(), parent_child_attendance_rules() or
-- parent_child_tests() first; then copy this file to a new timestamped
-- migration and promote it like any other.

set lock_timeout = '10s';

drop function public.parent_child_tests(uuid, date);
drop function public.parent_child_attendance_rules(uuid);
drop function public.attendance_rule_counts(uuid, uuid);
drop function public.record_attendance_warning(uuid, uuid, text, uuid, text);
drop function public.remove_attendance_rule(uuid);
drop function public.save_attendance_rule(uuid, uuid, text, integer, date, integer, text);

drop table public.attendance_warnings;
drop table public.attendance_rules;

drop function public.attendance_rule_row_guard();

reset lock_timeout;
