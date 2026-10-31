-- Reverse of migration 20261031130000_notices_sender_by_staff.sql: puts back
-- the definitions 20261029180000 gave notices_i_sent(), the notices read
-- rule, withdraw_notice(), staff_notices() and sent_notices(), which
-- recognise a notice's sender only by their sign-in account.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: it changes only who reads what. A notice
-- loaded from a school's history is again seen by the school's admin alone,
-- and its sender can no longer withdraw it (#443).

set lock_timeout = '10s';

-- As 20261029180000 created them.

-- The notices the signed-in person sent, while they are still staff of the
-- school. A helper, so the recipients' rule does not read notices under
-- notices' own rule.
create or replace function public.notices_i_sent() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select n.id from public.notices n
  where n.sender_user_id = (select auth.uid())
    and public.is_school_staff(n.school_id);
$$;
revoke execute on function public.notices_i_sent() from public, anon;
grant execute on function public.notices_i_sent() to authenticated;
comment on function public.notices_i_sent() is
  'The notices the signed-in person sent, at schools where they are still staff today.';

drop policy notices_sender_or_admin_read on public.notices;
create policy notices_sender_or_admin_read on public.notices for select
  to authenticated
  using (
    (sender_user_id = (select auth.uid()) and public.is_school_staff(school_id))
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
   where n.id = p_notice_id and n.sender_user_id = (select auth.uid())
     and public.is_school_staff(n.school_id);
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
  'The sender, still staff of the school, withdraws their notice, once.';

-- A member of staff's notices in one school: those that reached them, and
-- every notice to the parents of the whole school ("What's happening in
-- school"). The last year's; a withdrawn notice keeps its title and loses
-- its text.
create or replace function public.staff_notices(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, sender_name text, sent_by_me boolean,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  withdrawn_at timestamptz, for_me boolean, done_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with me as (select public.my_staff_id(s) as id where public.is_school_staff(s))
  select n.id, n.audience, n.audience_label, n.sender_name, n.sender_user_id = (select auth.uid()),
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
  'The signed-in member of staff''s notices in a school, from the last year: those that reached them (for_me), and every notice to the parents of the whole school, for "What''s happening in school". A withdrawn notice has no text.';

-- The notices the signed-in person sent in one school, from the last year,
-- with how each is going: how many it reached, how many of those children
-- have no parent on Rahat, how many are done and how many families replied.
-- Never who has read it: Rahat keeps no read state. Only while the sender is
-- still on the school's staff, as the table's own rule.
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
  where n.school_id = s and n.sender_user_id = (select auth.uid())
    and public.is_school_staff(s)
    and n.sent_at > now() - interval '365 days'
  order by n.sent_at desc;
$$;
revoke execute on function public.sent_notices(uuid) from public, anon;
grant execute on function public.sent_notices(uuid) to authenticated;
comment on function public.sent_notices(uuid) is
  'The notices the signed-in member of staff sent in a school, from the last year, with how many each reached, how many of those have no parent on Rahat, and how many are done and replied. No read state.';

reset lock_timeout;
