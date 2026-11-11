-- Reverse of migration 20261111040000_who_was_told_about_a_note.sql: the
-- record of who was told about a note goes, with its functions, its guard and
-- the trigger on rahat_cards for the "Tell the parent?" card.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Every telling is deleted with its table: which
-- notes Rahat judged and how, what each family was sent, and which direct
-- sends were marked wrong, so a school whose direct sending was switched off
-- would have it on again. They come back only from the daily backup. The
-- ledger keeps its note_telling.wrong lines, which name tellings that no
-- longer exist, and a "Tell the parent?" card stays in rahat_cards as it was.
-- No deployed screen uses tellings when this pull request merges, so this can
-- run before or after any deploy; revert any later code that calls these
-- functions first.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop trigger if exists note_tellings_answer on public.rahat_cards;
drop function if exists public.note_tellings_answer();

drop function if exists public.notes_told_to_my_family(uuid);
drop function if exists public.telling_should_not_have_gone(uuid);
drop function if exists public.send_note_telling(uuid, text);
drop function if exists public.tell_parent_record(uuid, text, text, jsonb, text, boolean);
drop function if exists public.note_telling_section(uuid, uuid);
drop function if exists public.tell_parent_direct_open(uuid);

drop table if exists public.note_tellings;
drop function if exists public.note_tellings_guard();
