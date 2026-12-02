-- Reverse of migration 20261202170000_notice_withdrawn_by.sql: a notice
-- keeps only when it was withdrawn again, not who withdrew it. Who withdrew
-- each notice since is still in the ledger (notice.withdrawn events).

set lock_timeout = '10s';

create or replace function public.withdraw_notice(p_notice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and (n.id in (select public.notices_i_sent()) or public.notice_held_by_me(n.id));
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
comment on function public.withdraw_notice(uuid) is
  'The sender, still staff of the school, withdraws their notice, once (once their last day has passed, their post''s next holder or the admin does: notice_held_by_me()); a notice loaded from the school''s history is withdrawn by the member of staff it names.';

create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_id', 'subject_id', 'department_id'];
  v_level text[] := array['level', 'level_by', 'level_confidence', 'level_model', 'level_fell_back', 'level_decided_at'];
  v_later text[] := array['withdrawn_at', 'reminded_at'];
begin
  if (to_jsonb(new) - v_refs - v_level - v_later) is distinct from (to_jsonb(old) - v_refs - v_level - v_later)
     or exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_refs) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
     ) then
    raise exception 'a notice is kept as it was sent (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
    raise exception 'a withdrawn notice stays withdrawn (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if old.reminded_at is not null and new.reminded_at is distinct from old.reminded_at then
    raise exception 'a notice is reminded once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_reminded';
  end if;
  if (to_jsonb(new) - v_refs - v_later) is distinct from (to_jsonb(old) - v_refs - v_later)
     and (old.level_by <> 'sender' or new.level_by <> 'jev') then
    raise exception 'a notice''s level is decided once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_level_settled';
  end if;
  return new;
end;
$$;

-- The notice as it reached staff and families, as 20261110190000 and
-- 20261111010000 left them.
drop function public.staff_notices(uuid);
create function public.staff_notices(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, sender_name text, sent_by_me boolean,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  withdrawn_at timestamptz, for_me boolean, done_at timestamptz,
  sender_staff_id uuid, reminded_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with me as (select public.my_staff_id(s) as id where public.is_school_staff(s))
  select n.id, n.audience, n.audience_label, n.sender_name,
         coalesce(n.sender_user_id = (select auth.uid()) or n.sender_staff_id = me.id, false),
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level, n.withdrawn_at,
         r.id is not null, r.done_at,
         n.sender_staff_id, n.reminded_at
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
  'The signed-in member of staff''s notices in a school, from the last year: those that reached them (for_me), and every notice to the parents of the whole school, for "What''s happening in school". sent_by_me covers a notice loaded from the school''s history under their staff record. A withdrawn notice has no text. sender_staff_id is whom "Reply to" writes to; reminded_at is when its sender reminded those not done.';

drop function public.parent_notices();
create function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz,
  reminded_at timestamptz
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
         n.withdrawn_at, r.done_at, r.reply_text, r.replied_at,
         n.reminded_at
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.parent_notices() from public, anon;
grant execute on function public.parent_notices() to authenticated;
comment on function public.parent_notices() is
  'A parent''s notices from the last year: one row for each of their confirmed children a notice reached, with the family''s Done and reply, when replies close, and when its sender reminded the families not done (reminded_at). Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

alter table public.notices
  drop column withdrawn_by_name,
  drop column withdrawn_by_user_id;
