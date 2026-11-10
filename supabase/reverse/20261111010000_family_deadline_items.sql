-- Reverse of migration 20261111010000_family_deadline_items.sql: puts back
-- remind_notice() as 20261110190000 made it and parent_notices() as
-- 20261029180000 made it, and drops notice_waiting_families() and
-- class_family_notices().
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing that is kept: a notice to parents that was
-- reminded keeps its reminded_at (the column is 20261110190000's), and the
-- reminders' entries in the events ledger stay, as the ledger is
-- append-only.

set lock_timeout = '10s';

-- As 20261110190000 made it: a notice to staff only.
create or replace function public.remind_notice(p_notice_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_left integer;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and n.id in (select public.notices_i_sent())
   for update;
  if not found then
    raise exception 'only its sender reminds about a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if v_notice.audience not in ('staff', 'staff_classes', 'staff_subject') then
    raise exception 'only a notice to staff is reminded' using errcode = 'check_violation', hint = 'notice_not_to_staff';
  end if;
  if v_notice.due_on is null or v_notice.level = 'information' then
    raise exception 'that notice asks for nothing by a day' using errcode = 'check_violation', hint = 'notice_no_deadline';
  end if;
  if v_notice.reminded_at is not null then
    raise exception 'that notice was already reminded' using errcode = 'check_violation', hint = 'notice_reminded';
  end if;
  select count(*)::integer into v_left
    from public.notice_recipients r
   where r.notice_id = v_notice.id and r.school_id = v_notice.school_id and r.done_at is null;
  if v_left = 0 then
    raise exception 'everyone has done it' using errcode = 'check_violation', hint = 'notice_all_done';
  end if;
  update public.notices set reminded_at = now() where id = v_notice.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', v_notice.id, 'notice.reminded',
          jsonb_build_object('reminded', v_left));
  return v_left;
end;
$$;
revoke execute on function public.remind_notice(uuid) from public, anon;
grant execute on function public.remind_notice(uuid) to authenticated;
comment on function public.remind_notice(uuid) is
  'The sender, still staff of the school, reminds once the staff a notice with a deadline reached who have not pressed Done. Returns how many, never who.';

-- As 20261029180000 made it.
drop function public.parent_notices();
create function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id and stu.archived_at is null
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  )
  select n.id, n.school_id, r.student_id, n.audience_label, n.sender_name,
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level,
         n.asks_reply,
         case when n.asks_reply then greatest(n.sent_on + 7, coalesce(n.due_on, n.sent_on)) end,
         n.withdrawn_at, r.done_at, r.reply_text, r.replied_at
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.parent_notices() from public, anon;
grant execute on function public.parent_notices() to authenticated;
comment on function public.parent_notices() is
  'A parent''s notices from the last year: one row for each of their confirmed children a notice reached, with the family''s Done and reply, and when replies close. Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

drop function public.class_family_notices(uuid);
drop function public.notice_waiting_families(uuid);

reset lock_timeout;
