-- A withdrawn notice says who withdrew it (#1149).
--
-- When a teacher leaves, a notice she sent that is still collecting answers
-- passes to her post's next holder or the admin (L7a, 20261201140000). If
-- that colleague withdraws it, the notice's page said "Withdrawn by Meena
-- Sharma", the teacher who left, because notices kept only withdrawn_at, and
-- the ledger row that names who withdrew is not readable by signed-in staff
-- (20260801220000).
--
-- So a notice now keeps who withdrew it: their account and their name that
-- day, as it keeps its sender's (sender_user_id, sender_name). Only
-- withdraw_notice() writes them, with withdrawn_at (nobody may update notices
-- directly), and once a notice is withdrawn the guard lets neither change.
-- The notice as it reached a member of staff (staff_notices()) and a family
-- (parent_notices()) names that person too, in a new last column each, which
-- the deployed app does not read and so is not disturbed by. A notice a
-- colleague withdrew for a leaver before today (since L7a) is given its
-- withdrawer's account and present name from the ledger; one its sender
-- withdrew keeps both empty, and its pages name the sender as before.

set lock_timeout = '10s';

alter table public.notices
  add column withdrawn_by_user_id uuid,
  add column withdrawn_by_name text;
comment on column public.notices.withdrawn_by_user_id is
  'The account that withdrew the notice: its sender, or the colleague holding it after the sender left (notice_held_by_me()). Written once by withdraw_notice() (#1149); empty for a notice not withdrawn, or withdrawn before 2 December 2026.';
comment on column public.notices.withdrawn_by_name is
  'The name, that day, of whoever withdrew the notice, which its page shows ("Withdrawn by Mr Rao"). Written once by withdraw_notice() (#1149).';

create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_id', 'subject_id', 'department_id'];
  v_level text[] := array['level', 'level_by', 'level_confidence', 'level_model', 'level_fell_back', 'level_decided_at'];
  v_later text[] := array['withdrawn_at', 'withdrawn_by_user_id', 'withdrawn_by_name', 'reminded_at'];
begin
  if (to_jsonb(new) - v_refs - v_level - v_later) is distinct from (to_jsonb(old) - v_refs - v_level - v_later)
     or exists (
       select 1 from jsonb_each(to_jsonb(new)) e
       where e.key = any(v_refs) and e.value <> 'null'::jsonb and e.value is distinct from to_jsonb(old) -> e.key
     ) then
    raise exception 'a notice is kept as it was sent (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_as_sent';
  end if;
  if old.withdrawn_at is not null and (new.withdrawn_at is distinct from old.withdrawn_at
       or new.withdrawn_by_user_id is distinct from old.withdrawn_by_user_id or new.withdrawn_by_name is distinct from old.withdrawn_by_name) then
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
  -- Who withdrew it, by name that day, as the sender's name is kept (#1149).
  update public.notices
     set withdrawn_at = now(),
         withdrawn_by_user_id = (select auth.uid()),
         withdrawn_by_name = (select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
                                from public.staff st where st.id = public.my_staff_id(v_notice.school_id))
   where id = p_notice_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', p_notice_id, 'notice.withdrawn', '{}'::jsonb);
end;
$$;
comment on function public.withdraw_notice(uuid) is
  'The sender, still staff of the school, withdraws their notice, once (once their last day has passed, their post''s next holder or the admin does: notice_held_by_me()); a notice loaded from the school''s history is withdrawn by the member of staff it names.';

-- ── The notice as it reached a member of staff, and a family ────────────
-- As 20261110190000 and 20261111010000, with withdrawn_by_name added last.
drop function public.staff_notices(uuid);
create function public.staff_notices(s uuid)
returns table (
  notice_id uuid, audience text, audience_label text, sender_name text, sent_by_me boolean,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  withdrawn_at timestamptz, for_me boolean, done_at timestamptz,
  sender_staff_id uuid, reminded_at timestamptz, withdrawn_by_name text
)
language sql stable security definer set search_path = '' as $$
  with me as (select public.my_staff_id(s) as id where public.is_school_staff(s))
  select n.id, n.audience, n.audience_label, n.sender_name,
         coalesce(n.sender_user_id = (select auth.uid()) or n.sender_staff_id = me.id, false),
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level, n.withdrawn_at,
         r.id is not null, r.done_at,
         n.sender_staff_id, n.reminded_at, n.withdrawn_by_name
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
  'The signed-in member of staff''s notices in a school, from the last year: those that reached them (for_me), and every notice to the parents of the whole school, for "What''s happening in school". sent_by_me covers a notice loaded from the school''s history under their staff record. A withdrawn notice has no text. sender_staff_id is whom "Reply to" writes to; reminded_at is when its sender reminded those not done; withdrawn_by_name is who withdrew it (#1149), empty when its sender did before Rahat kept it.';

drop function public.parent_notices();
create function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz,
  reminded_at timestamptz, withdrawn_by_name text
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
         n.reminded_at, n.withdrawn_by_name
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.parent_notices() from public, anon;
grant execute on function public.parent_notices() to authenticated;
comment on function public.parent_notices() is
  'A parent''s notices from the last year: one row for each of their confirmed children a notice reached, with the family''s Done and reply, when replies close, when its sender reminded the families not done (reminded_at), and who withdrew it (withdrawn_by_name, #1149; empty when its sender did before Rahat kept it). Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

-- ── Notices a colleague withdrew for a leaver before today ──────────────
-- Since L7a (20261201140000) the next holder of a leaver's post, or the
-- admin, could withdraw her notice; the ledger names who did. The guard
-- refuses any change to a withdrawn notice, so it is switched off for this
-- one update only, which writes nothing but these two columns.
alter table public.notices disable trigger notices_guard;
update public.notices n
   set withdrawn_by_user_id = st.user_id,
       withdrawn_by_name = coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
  from public.events e
  join public.staff st on st.id = e.actor_id and st.school_id = e.school_id
 where e.entity_type = 'notice' and e.action = 'notice.withdrawn'
   and e.entity_id = n.id and e.school_id = n.school_id
   and n.withdrawn_at is not null and n.withdrawn_by_user_id is null
   and e.actor_id is distinct from n.sender_staff_id;
alter table public.notices enable trigger notices_guard;
