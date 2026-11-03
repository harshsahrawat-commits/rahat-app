-- Reverse of migration 20261103230000_principal_reads_every_notice.sql: puts
-- back the read rules on notices and notice_recipients as
-- 20261031130000_notices_sender_by_staff.sql and 20261029180000_notices.sql
-- left them (the sender and the school's admin), and drops
-- schools_i_principal().
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored. The principal reads only their own notices
-- again, so the "Notices to families" card on a Section's page counts only
-- those; its code must be reverted with it.

set lock_timeout = '10s';

drop policy notices_sender_principal_or_admin_read on public.notices;
create policy notices_sender_or_admin_read on public.notices for select
  to authenticated
  using (
    id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
  );

drop policy notice_recipients_sender_principal_or_admin_read on public.notice_recipients;
create policy notice_recipients_sender_or_admin_read on public.notice_recipients for select
  to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
  );

drop function public.schools_i_principal();
