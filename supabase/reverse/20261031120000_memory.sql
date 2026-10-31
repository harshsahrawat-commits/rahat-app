-- Reverse of migration 20261031120000_memory.sql: takes memory's diary, the
-- shared file on a child and their functions out again, and leaves the
-- schema as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations, so going back from a
-- change is a change someone writes. While Rahat holds no real school's data
-- the owner lets the agents write to the hosted database themselves (29
-- October 2026), and each migration comes with a tested way back. This is
-- that way back for memory's first migration. It is not a migration: it
-- lives outside supabase/migrations, so neither db reset nor db push runs
-- it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every diary entry and every note on record, with their
-- versions. Their copies in Supermemory stay until the re-index command is
-- run against the empty tables or the school's spaces are deleted there. The
-- ledger's record_note.removed lines stay: the ledger is append-only by
-- design.
--
-- HOW TO USE IT, only if memory has to come out: deploy application code that
-- no longer reads these tables and functions first; then copy this file to a
-- new timestamped migration and promote it like any other
-- (docs/operations.md, "The reverse of a migration").

set lock_timeout = '10s';

-- §8 to §5: the functions the screens call, readers first.
drop function public.child_timeline(uuid, uuid);
drop function public.place_as_of(uuid, uuid, date);
drop function public.application_notes(uuid, uuid);
drop function public.memory_about(uuid, uuid);
drop function public.my_memory_list(uuid, text, boolean);
drop function public.memory_copy_made(uuid, text, text, text[]);
drop function public.remove_record_note(uuid);
drop function public.close_record_note(uuid, date);
drop function public.correct_record_note(uuid, uuid, text, date);
drop function public.record_note_current_for_writer(uuid);
drop function public.note_for_record(uuid, uuid, text, date, uuid, uuid, text);
drop function public.record_note_checks(uuid, uuid, uuid);
drop function public.forget_memory(uuid);
drop function public.memory_done(uuid, boolean);
drop function public.close_memory(uuid, date);
drop function public.correct_memory(uuid, uuid, text, date, date);
drop function public.memory_current_for_owner(uuid);
drop function public.remember(uuid, uuid, text, text, text, date, date, uuid, uuid, uuid, uuid, text);
drop function public.memory_about_checks(uuid, text, uuid, uuid, uuid, uuid);
drop function public.memory_text_checks(text, date);

-- §4 to §2: the tables, with their rules, guards and indexes.
drop table public.record_notes;
drop table public.personal_memory;
drop function public.memory_rows_guard();

-- §1: the reading rules the tables used.
drop function public.memory_side_open(uuid, text);
drop function public.children_i_may_read();
