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
-- day, as it keeps its sender's (sender_user_id, sender_name). withdraw_notice()
-- writes both with withdrawn_at; the guard lets them be written once, with
-- it, and never changed after. Notices withdrawn before today keep both
-- empty, and their page names the sender as before.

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

