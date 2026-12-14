-- Reverse of 20261214030000_child_memory_lines.sql: the tables of Rahat's
-- lines on a child's memory page and their functions go, with every line,
-- pattern, Wrong and hide in them. Nothing else refers to them. The child's
-- page and Rahat's clock read and write them, so run this after that code is
-- gone.

set lock_timeout = '10s';

-- The tables go first, because their read rules use the helper functions.
drop table if exists public.child_pattern_checks;
drop table if exists public.child_pattern_hides;
drop table if exists public.child_patterns;
drop table if exists public.child_note_line_wrongs;
drop table if exists public.child_note_reads;
drop table if exists public.child_note_lines;
drop function if exists public.child_patterns_to_check(integer);
drop function if exists public.child_patterns_record(uuid, uuid, jsonb);
drop function if exists public.child_pattern_hidden_by_me(uuid);
drop function if exists public.child_notes_to_read(integer);
drop function if exists public.child_note_lines_record(uuid, text[], text);
drop function if exists public.child_note_line_wrongs_who();
drop function if exists public.child_note_line_note(uuid);
drop function if exists public.child_note_line_is_wrong(uuid);
