-- The principal reads every notice of their school, and whom it reached,
-- read-only.
--
-- WHY THIS EXISTS. A Section's page in Classes gets a "Notices to families"
-- card for the principal and the admin: what 4-A's families were told, by
-- whom, and how many have done it. Until now a notice was read only by its
-- sender and the school's admin (20261029180000, 20261031130000), so the
-- principal saw their own notices and none of their teachers'. Harsh chose on 3
-- November 2026 that the principal reads every notice, read-only ("Yes,
-- read-only, every notice"), as they read the whole school elsewhere.
--
-- WHAT IT DOES.
--   - schools_i_principal(): the schools where the signed-in person leads
--     the whole school today as the Principal kind (staff.role =
--     'principal', not past their last day), the Vice Principal included,
--     and is not an in-charge of only some Classes: the same test as
--     notice_leads_all_staff() of 20261029180000. An in-charge of Class VII
--     sees only Class VII elsewhere (the access rule, #64), so they keep
--     reading only the notices they sent. The admin is already covered by
--     schools_i_admin().
--   - The read rules on notices and notice_recipients add those schools:
--     the sender, the admin and now the principal read a notice and whom it
--     reached. Nothing else changes: nobody writes either table directly,
--     the people reached still read through staff_notices() and
--     parent_notices(), and only the sender withdraws a notice
--     (withdraw_notice() asks notices_i_sent(), untouched).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It only widens what the principal
-- reads; no shape, name or grant changes. The deployed app's notice page
-- already shows a notice the reader did not send as the admin sees it (its
-- words and how it is going, no Withdraw), and the principal's own Sent
-- list comes from sent_notices(), which reads only their own.
--
-- REVERSE: supabase/reverse/20261103230000_principal_reads_every_notice.sql
-- puts back the read rules of 20261031130000 and drops the helper.

set lock_timeout = '10s';

-- The schools the signed-in person leads today as the Principal kind, not an
-- in-charge of only some Classes. A helper, so a table's rule asks once per
-- request rather than once per row.
create or replace function public.schools_i_principal() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.school_id from public.staff st
  where st.user_id = (select auth.uid())
    and st.role = 'principal'
    and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
    and not exists (
      select 1 from public.my_responsibilities() r
      where r.school_id = st.school_id and r.code = 'in_charge' and r.class_level_ids is not null
    );
$$;
revoke execute on function public.schools_i_principal() from public, anon;
grant execute on function public.schools_i_principal() to authenticated;
comment on function public.schools_i_principal() is
  'The schools the signed-in person leads today as the Principal kind (staff.role = principal, not past their last day), not an in-charge of only some Classes. They read every notice of the school (Harsh, 3 November 2026).';

drop policy notices_sender_or_admin_read on public.notices;
create policy notices_sender_principal_or_admin_read on public.notices for select
  to authenticated
  using (
    id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
  );

drop policy notice_recipients_sender_or_admin_read on public.notice_recipients;
create policy notice_recipients_sender_principal_or_admin_read on public.notice_recipients for select
  to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
  );
