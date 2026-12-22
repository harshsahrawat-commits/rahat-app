-- Reverse of migration 20261222080000_principal_switches_off_rahat_telling_families.sql:
-- the principal's switch goes, and tell_parent_direct_open() answers again
-- only to a "Shouldn't have gone" press, as 20261214070000 §3 wrote it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. The presses of the switch are lost with their
-- table; the ledger keeps a line for each (direct_sending.off and
-- direct_sending.on). A school whose principal had switched direct sending
-- off is open again. Revert the code that calls switch_direct_sending() and
-- direct_sending_now() (the Home tile) first.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop function public.direct_sending_now(uuid);
drop function public.switch_direct_sending(uuid, boolean);

create or replace function public.tell_parent_direct_open(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.note_tellings t where t.school_id = s and t.wrong_at is not null)
     and not exists (select 1 from public.pattern_tellings t where t.school_id = s and t.wrong_at is not null);
$$;
revoke execute on function public.tell_parent_direct_open(uuid) from public, anon, authenticated;
grant execute on function public.tell_parent_direct_open(uuid) to service_role;
comment on function public.tell_parent_direct_open(uuid) is
  'Whether Rahat may still send words to a family directly at this school, a note''s or a pattern line''s: false once any direct send there, of either kind, was marked "shouldn''t have gone" (decision 22; the memory page plan, DB4: one wrong direct send cuts direct sending; the cards stay). For Rahat''s server.';

drop function public.direct_sending_stopped_at(uuid);
drop function public.direct_sending_switched_on(uuid);
drop table public.direct_sending_switches;
