-- A notice loaded from a school's history belongs to the member of staff who
-- sent it, as one sent inside Rahat does.
--
-- WHY THIS EXISTS. Rahat recognised a notice's sender only by their sign-in
-- account (sender_user_id). The school loader (#433) writes the sender's
-- staff record (sender_staff_id) and name, but no account: at load time most
-- staff have no sign-in yet, and notices_guard never lets that column be
-- filled in later. So on NextGen's loaded copy the Principal opened Notices
-- and read "You haven't sent a notice yet" beside her 23 PTM circulars, which
-- only the school's admin could see (#443). Remarks loaded the same way were
-- fine, because their pages recognise the writer by the staff record.
--
-- WHAT IT DOES. A notice is the signed-in person's own when its account is
-- theirs, as before, or when its staff record is their own staff record in
-- that school; either way only while they are still on the school's staff
-- (is_school_staff, as before). One person has one staff record per school
-- (staff: unique (school_id, user_id)), and the notice's staff record is in
-- the notice's school (its foreign key carries school_id), so the record
-- names the same person the account would. Changed to match:
--   - notices_i_sent(), which the recipients' read rule already uses;
--   - the notices read rule, notices_sender_or_admin_read, which now reads
--     through notices_i_sent() rather than repeating the test;
--   - withdraw_notice(), so the sender can take a loaded notice back;
--   - staff_notices(), whose sent_by_me is now never empty (a loaded notice
--     gave null, read as "not mine");
--   - sent_notices(), the "Sent" list.
-- send_notice()'s check that a repeated request is the same sender's is left
-- as it is: only notices sent inside Rahat carry a request key.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It only widens what a sender reads to
-- the notices their staff record sent; no shape, name or grant changes, and
-- nothing anyone else reads. The deployed app shows the loaded notices in the
-- Sent list at once; its notice page offers Withdraw on them once the code
-- that comes with this migration is deployed.
--
-- REVERSE: supabase/reverse/20261031130000_notices_sender_by_staff.sql puts
-- back the definitions of 20261029180000.

set lock_timeout = '10s';

-- The notices the signed-in person sent, while they are still staff of the
-- school: by their account, or by their staff record for a notice loaded
-- from the school's history. A helper, so the recipients' rule does not read
-- notices under notices' own rule.
create or replace function public.notices_i_sent() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select n.id from public.notices n
  where public.is_school_staff(n.school_id)
    and (n.sender_user_id = (select auth.uid())
         or n.sender_staff_id in (select st.id from public.staff st where st.user_id = (select auth.uid())));
$$;
revoke execute on function public.notices_i_sent() from public, anon;
grant execute on function public.notices_i_sent() to authenticated;
comment on function public.notices_i_sent() is
  'The notices the signed-in person sent, by their account or (for a notice loaded from the school''s history) their staff record, at schools where they are still staff today.';

drop policy notices_sender_or_admin_read on public.notices;
create policy notices_sender_or_admin_read on public.notices for select
  to authenticated
  using (
    id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
  );

-- The sender takes a notice back. It leaves every list; anyone who opens it
-- sees that it was withdrawn, and no longer its text.
create or replace function public.withdraw_notice(p_notice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and n.id in (select public.notices_i_sent());
  if not found then
    raise exception 'only its sender withdraws a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is already withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  update public.notices set withdrawn_at = now() where id = p_notice_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', p_notice_id, 'notice.withdrawn', '{}'::jsonb);
end;
$$;
revoke execute on function public.withdraw_notice(uuid) from public, anon;
grant execute on function public.withdraw_notice(uuid) to authenticated;
comment on function public.withdraw_notice(uuid) is
  'The sender, still staff of the school, withdraws their notice, once; a notice loaded from the school''s history is withdrawn by the member of staff it names.';

-- A member of staff's notices in one school: those that reached them, and
-- every notice to the parents of the whole school ("What's happening in
-- school"). The last year's; a withdrawn notice keeps its title and loses
-- its text. sent_by_me counts a notice their staff record sent.
create or replace function public.staff_notices(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, sender_name text, sent_by_me boolean,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  withdrawn_at timestamptz, for_me boolean, done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with me as (select public.my_staff_id(s) as id where public.is_school_staff(s))
  select n.id, n.audience, n.audience_label, n.sender_name,
         coalesce(n.sender_user_id = (select auth.uid()) or n.sender_staff_id = me.id, false),
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level, n.withdrawn_at,
         r.id is not null, r.done_at
  from me
  join public.notices n on n.school_id = s
  left join public.notice_recipients r
    on r.notice_id = n.id and r.school_id = n.school_id and r.staff_id = me.id
  where n.sent_at > now() - interval '365 days'
    and (r.id is not null or n.audience = 'school')
  order by n.sent_at desc;
$$;
revoke execute on function public.staff_notices(uuid) from public, anon;
grant execute on function public.staff_notices(uuid) to authenticated;
comment on function public.staff_notices(uuid) is
  'The signed-in member of staff''s notices in a school, from the last year: those that reached them (for_me), and every notice to the parents of the whole school, for "What''s happening in school". sent_by_me covers a notice loaded from the school''s history under their staff record. A withdrawn notice has no text.';

-- The notices the signed-in person sent in one school, from the last year,
-- with how each is going: how many it reached, how many of those children
-- have no parent on Rahat, how many are done and how many families replied.
-- Never who has read it: Rahat keeps no read state. Only while the sender is
-- still on the school's staff, as the table's own rule; by their account or
-- their staff record.
create or replace function public.sent_notices(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, title text, sent_at timestamptz,
  due_on date, level text, asks_reply boolean, withdrawn_at timestamptz,
  recipient_count integer, no_sign_in_count integer, done_count integer, reply_count integer
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.audience, n.audience_label, n.title, n.sent_at,
         n.due_on, n.level, n.asks_reply, n.withdrawn_at,
         n.recipient_count, n.no_sign_in_count,
         (select count(*) from public.notice_recipients r
           where r.notice_id = n.id and r.school_id = n.school_id and r.done_at is not null)::integer,
         (select count(*) from public.notice_recipients r
           where r.notice_id = n.id and r.school_id = n.school_id and r.reply_text is not null)::integer
  from public.notices n
  where n.school_id = s
    and (n.sender_user_id = (select auth.uid()) or n.sender_staff_id = (select public.my_staff_id(s)))
    and public.is_school_staff(s)
    and n.sent_at > now() - interval '365 days'
  order by n.sent_at desc;
$$;
revoke execute on function public.sent_notices(uuid) from public, anon;
grant execute on function public.sent_notices(uuid) to authenticated;
comment on function public.sent_notices(uuid) is
  'The notices the signed-in member of staff sent in a school, from the last year, by their account or (loaded from the school''s history) their staff record, with how many each reached, how many of those have no parent on Rahat, and how many are done and replied. No read state.';

reset lock_timeout;
