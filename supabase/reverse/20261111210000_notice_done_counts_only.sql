-- Reverse of migration 20261111210000_notice_done_counts_only.sql: the read
-- rule on notice_recipients goes back to letting a notice's sender, the
-- school's principal and its admin read every row of a notice, a member of
-- staff's included, and notice_done_count() goes.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Nothing is lost either way: the migration
-- changes who may read rows, never the rows. Running this reopens #743 (the
-- three can list who pressed Done on a staff notice from the records).
--
-- ORDER. The notice page of this pull request counts through
-- notice_done_count(), so revert that code first (or deploy code that counts
-- the table's rows again), then run this; the other way round, every
-- notice's page fails to open until the code is reverted, since the count it
-- asks for no longer exists.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '5s';

drop policy if exists notice_recipients_family_rows_read on public.notice_recipients;
create policy notice_recipients_sender_principal_or_admin_read on public.notice_recipients for select
  to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
  );

drop function if exists public.notice_done_count(uuid);

reset lock_timeout;
