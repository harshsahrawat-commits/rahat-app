-- Counts, never names, in the records too (#743). A notice to staff shows its
-- sender, the principal and the admin "18 of 23 done" and one "Remind the 5
-- who haven't", never who (decision 19 of docs/communication.md; the
-- owner, 3 November 2026: "I don't want to enable the principal to monitor a
-- teacher's work"). But the read rule on notice_recipients let those three
-- list every member of staff's row of a notice, with when they pressed Done,
-- straight from the records, which the requests gate found (R15).
--
-- From here a staff row of a notice is read by nobody directly: each member
-- of staff reads their own line through staff_notices(), and the sender, the
-- principal and the admin get the number done from notice_done_count(),
-- which returns a number and nothing else. A family's row stays readable by
-- the notice's sender, the principal and the admin as before, because for
-- families the owner chose names (decision 11: the sender "sees who is
-- waiting"), and a family's reply to "Ask for a reply" is read there.
--
-- The owner held the principal and the admin to counts too on 11 November
-- 2026, rather than letting them see who a staff notice reached.
--
-- The deployed notice page counts the rows it can read, so between this
-- migration and the code that counts through notice_done_count() a staff
-- notice's page reads "0 of 23 done"; it opens, and production holds no
-- school yet.
--
-- REVERSE: supabase/reverse/20261111210000_notice_done_counts_only.sql.

set lock_timeout = '5s';

-- How many a notice reached have pressed Done (a family counting once), for
-- whoever reads the notice itself: its sender, the school's principal and its
-- admin, the same three as notices' own read rule. Nobody else gets a number.
create or replace function public.notice_done_count(p_notice_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(r.id)::integer
  from public.notices n
  left join public.notice_recipients r
    on r.notice_id = n.id and r.school_id = n.school_id and r.done_at is not null
  where n.id = p_notice_id
    and (
      n.id in (select public.notices_i_sent())
      or n.school_id in (select public.schools_i_admin())
      or n.school_id in (select public.schools_i_principal())
    )
  group by n.id;
$$;
revoke execute on function public.notice_done_count(uuid) from public, anon;
grant execute on function public.notice_done_count(uuid) to authenticated;
comment on function public.notice_done_count(uuid) is
  'How many of those a notice reached have pressed Done, a family counting once: a number for its sender, the school''s principal and its admin, and null for anyone else. Never who (decision 19; #743).';

drop policy notice_recipients_sender_principal_or_admin_read on public.notice_recipients;
create policy notice_recipients_family_rows_read on public.notice_recipients for select
  to authenticated
  using (
    student_id is not null
    and (
      notice_id in (select public.notices_i_sent())
      or school_id in (select public.schools_i_admin())
      or school_id in (select public.schools_i_principal())
    )
  );

reset lock_timeout;
