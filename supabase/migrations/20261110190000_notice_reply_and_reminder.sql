-- An instruction to staff gets a private reply to its sender and one nudge
-- (requests, R10; docs/communication-plan.md, decision 19: "Through Notices,
-- as today, with a private 'Reply to <sender>' on each staff notice. The
-- sender's page keeps counts only ('18 of 23 done') and one 'Remind the 5
-- who haven't' press, the one nudge, never names").
--
-- WHY THIS EXISTS. A member of staff who received "PT-2 marks in by Friday"
-- could press Done and nothing else: no way to answer its sender privately.
-- Rahat's conversations (migration 20261110150000) are that private reply,
-- but the notice as it reached the person (staff_notices()) names its sender
-- only by name, so the page cannot address them. And its sender, seeing
-- "18 of 23 done", had no way to remind the other five.
--
-- WHAT IT DOES.
--   - staff_notices() also returns the sender's staff record
--     (sender_staff_id), so "Reply to Principal Iyer" opens a new
--     conversation to her, and when the notice was reminded (reminded_at), so
--     it comes back to whoever has not yet pressed Done. Its other columns are
--     unchanged; a function's columns cannot be added in place, so it is
--     dropped and made again, with its grants, in this one transaction.
--   - notices.reminded_at: when its sender reminded those not done, once.
--   - remind_notice(): its sender, still staff, reminds once a notice to staff
--     that has a deadline, still stands and is not yet done by everyone. It
--     returns how many it reminded, never who, and records the reminder in
--     the events ledger with that count.
--   - notices_guard() lets reminded_at be set once, as it lets withdrawn_at;
--     everything else about a notice stays as it was sent.
--
-- Notices to parents get no reminder here: the family's side reads
-- parent_notices(), which this leaves as it is.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new nullable column, a new function,
-- and two more columns at the end of staff_notices(), which the deployed app
-- reads by name and so ignores; the guard refuses nothing it allowed before.
--
-- REVERSE: supabase/reverse/20261110190000_notice_reply_and_reminder.sql.

set lock_timeout = '10s';

alter table public.notices add column reminded_at timestamptz;
comment on column public.notices.reminded_at is
  'When its sender reminded the staff it reached who had not yet pressed Done: once, by remind_notice(). Never who.';

-- As 20261029180000 made it, with reminded_at kept like withdrawn_at: set
-- once, never changed after.
create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_id', 'subject_id'];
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
revoke execute on function public.notices_guard() from public, anon, authenticated, service_role;

-- The sender reminds the staff a notice reached who have not pressed Done:
-- once, on a notice to staff with a deadline that still stands. How many,
-- never who.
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

-- As 20261031130000 made it, with the sender's staff record and the reminder
-- at the end.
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

reset lock_timeout;
