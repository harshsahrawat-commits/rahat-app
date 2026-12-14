-- Reverse of migration 20261214070000_pattern_lines_reach_parents.sql: the
-- record of pattern lines put to families goes, with its functions, its guard,
-- the trigger on rahat_cards for the "Tell the parents?" card and the trigger
-- on child_patterns, and tell_parent_direct_open() counts notes alone again,
-- as migration 20261111040000 wrote it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Every telling is deleted with its table: which
-- lines each family was sent and which direct sends were marked wrong, so a
-- school whose direct sending a pattern line had switched off would have it
-- on again. They come back only from the daily backup. The ledger keeps its
-- pattern_telling.wrong lines, which name tellings that no longer exist, and
-- a "Tell the parents?" card stays in rahat_cards as it was. Revert the code
-- that calls these functions (Rahat's clock, the card, the parent's lists)
-- first.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop trigger if exists pattern_tellings_answer on public.rahat_cards;
drop function if exists public.pattern_tellings_answer();
drop trigger if exists pattern_tellings_pattern_ended on public.child_patterns;
drop function if exists public.pattern_tellings_pattern_ended();
drop function if exists public.pattern_tellings_tidy();

drop function if exists public.patterns_told_to_my_family(uuid);
drop function if exists public.pattern_telling_should_not_have_gone(uuid);
drop function if exists public.send_pattern_telling(uuid, text);
drop function if exists public.pattern_telling_record(uuid, text, boolean, text);
drop function if exists public.pattern_tellings_due(integer, boolean);

-- Notes alone again, before the table it reads goes.
create or replace function public.tell_parent_direct_open(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.note_tellings t where t.school_id = s and t.wrong_at is not null);
$$;
revoke execute on function public.tell_parent_direct_open(uuid) from public, anon, authenticated;
grant execute on function public.tell_parent_direct_open(uuid) to service_role;
comment on function public.tell_parent_direct_open(uuid) is
  'Whether Rahat may still send a note''s words to a family directly at this school: false once any direct send there was marked "shouldn''t have gone" (decision 22: one wrong direct send cuts direct sending; the "Tell the parent?" card stays). For Rahat''s server.';

drop table if exists public.pattern_tellings;
drop function if exists public.pattern_tellings_guard();
drop function if exists public.pattern_tellings_wrong_ledger();
drop function if exists public.pattern_telling_marks_shared(uuid[]);
drop function if exists public.pattern_telling_has_family(uuid, uuid);
drop function if exists public.pattern_telling_class_teacher(uuid, uuid);
