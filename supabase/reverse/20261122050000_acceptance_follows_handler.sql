-- Reverse of migration 20261122050000_acceptance_follows_handler.sql: an
-- "I'll do it" on a department's task is written once and stays when whoever
-- said it stops handling it, and anyone in the department may say it while
-- a colleague is handling the item, as 20261121180000_work_reaches_departments.sql
-- made them.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing: an "I'll do it" the migration cleared stays cleared
-- (the ledger's request.accepted still records it), and one said since stays.
--
-- HOW TO USE IT: deploy application code that no longer reads the hint
-- request_handled first (an older screen shows its general error for it);
-- then copy this file to a new timestamped migration and promote it like any
-- other.

set lock_timeout = '10s';

drop trigger request_recipients_a_acceptance_follows_handler on public.request_recipients;
drop function public.request_recipients_acceptance_follows_handler();

-- 20261121180000's guard, as it was.
create or replace function public.request_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.request_id, new.school_id, new.kind, new.student_id, new.via, new.name, new.label, new.reached_at,
      new.department_id, new.job_id)
       is distinct from (old.request_id, old.school_id, old.kind, old.student_id, old.via, old.name, old.label, old.reached_at,
      old.department_id, old.job_id)
     or (new.staff_id is not null and new.staff_id is distinct from old.staff_id)
     or (new.via_section_id is not null and new.via_section_id is distinct from old.via_section_id)
     or (new.via_teaching_group_id is not null and new.via_teaching_group_id is distinct from old.via_teaching_group_id)
     or (new.current and not old.current)
     or (old.moved_at is not null and (new.moved_at, new.moved_reason) is distinct from (old.moved_at, old.moved_reason))
     or (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at)
     or (old.accepted_by is not null and new.accepted_by is not null and new.accepted_by is distinct from old.accepted_by)
     or (old.first_reply_at is not null and new.first_reply_at is distinct from old.first_reply_at) then
    raise exception 'who a request reached stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.request_recipients_guard() from public, anon, authenticated, service_role;

-- 20261121180000's "I'll do it", as it was.
create or replace function public.accept_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_me uuid;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or public.request_side_of_me(p_request_id) is distinct from 'recipient' then
    raise exception 'only its recipient takes a request on' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  if v_req.kind <> 'task' then
    raise exception 'only something to do is taken on' using errcode = 'check_violation', hint = 'request_not_task';
  end if;
  select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  if v_rr.accepted_at is not null then
    raise exception 'that request is already taken on' using errcode = 'check_violation', hint = 'request_accepted';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  update public.request_recipients rr
     set accepted_at = now(), accepted_by = (select auth.uid()),
         first_reply_at = coalesce(rr.first_reply_at, now()),
         claimed_by = case when rr.kind in ('office', 'department') and rr.claimed_by is null then v_me else rr.claimed_by end,
         claimed_at = case when rr.kind in ('office', 'department') and rr.claimed_by is null then now() else rr.claimed_at end
   where rr.id = v_rr.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.accepted', '{}'::jsonb);
end;
$$;
revoke execute on function public.accept_request(uuid) from public, anon;
grant execute on function public.accept_request(uuid) to authenticated;
comment on function public.accept_request(uuid) is
  '"I''ll do it": the current recipient of an open request to do something takes it on, once; a department''s item nobody is handling yet becomes theirs.';

reset lock_timeout;
