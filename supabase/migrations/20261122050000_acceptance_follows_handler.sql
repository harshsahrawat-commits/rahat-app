-- "I'll do it" goes with whoever is handling a department's task (#948).
--
-- WHY. A task sent to the office or another department is handled by one
-- person in it, and "I'll do it" (accept_request(), 20261121180000) makes
-- whoever presses it the one handling it. When it then goes back to the
-- others (release_request(), the head or the admin handing it on with
-- hand_request(), or the clock's requests_upkeep() freeing it), only who is
-- handling it was cleared: the "I'll do it" stayed, written once
-- (request_recipients_guard()). So every colleague in the department was
-- told "You said you'd do it", and nobody could say it again: the database
-- refused a second one ("that request is already taken on"). Found by the
-- reviewer of #941; a bug since #927.
--
-- WHAT. On a request to the office or a department, "I'll do it" belongs to
-- the person handling it:
--   1. When who is handling it changes to anyone other than the person who
--      said it (let go, handed on, freed by the clock), their "I'll do it"
--      is cleared with it, by a trigger that runs before the guard; the
--      guard lets exactly that change through. Everyone in the department is
--      offered "I'll do it" again. The ledger keeps what happened
--      (request.accepted, then request.released or request.handed).
--   2. Only whoever is handling it, or anyone while nobody is, says "I'll do
--      it": accept_request() refuses someone else in the department while a
--      colleague is handling it (hint request_handled), since what they say
--      would belong to the colleague's item.
--   3. A one-time catch-up clears an "I'll do it" already left behind on an
--      open request whose handler is not the person who said it.
-- A task sent to one named person is unchanged.
--
-- The reverse is supabase/reverse/20261122050000_acceptance_follows_handler.sql.

set lock_timeout = '10s';

-- 1. The "I'll do it" follows who is handling it. Named to sort before
-- request_recipients_guard, so the guard sees the cleared row.
create or replace function public.request_recipients_acceptance_follows_handler() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind in ('office', 'department')
     and old.accepted_at is not null
     and new.accepted_at is not distinct from old.accepted_at
     and new.claimed_by is distinct from old.claimed_by
     and not exists (
       select 1 from public.staff st
       where st.id = new.claimed_by and st.school_id = new.school_id and st.user_id = old.accepted_by
     ) then
    new.accepted_at := null;
    new.accepted_by := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.request_recipients_acceptance_follows_handler() from public, anon, authenticated, service_role;
create trigger request_recipients_a_acceptance_follows_handler before update on public.request_recipients
  for each row execute function public.request_recipients_acceptance_follows_handler();

-- 20261121180000's guard, letting an "I'll do it" on a request to the office
-- or a department be cleared, whole, while whoever said it is not the one
-- handling it. Everything else stays as written.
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
     or (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at
         and not (new.accepted_at is null and new.accepted_by is null
                  and new.kind in ('office', 'department')
                  and not exists (
                    select 1 from public.staff st
                    where st.id = new.claimed_by and st.school_id = new.school_id and st.user_id = old.accepted_by
                  )))
     or (old.accepted_by is not null and new.accepted_by is not null and new.accepted_by is distinct from old.accepted_by)
     or (old.first_reply_at is not null and new.first_reply_at is distinct from old.first_reply_at) then
    raise exception 'who a request reached stays as it was (recipient %)', old.id
      using errcode = 'check_violation', hint = 'request_as_sent';
  end if;
  return new;
end;
$$;
revoke execute on function public.request_recipients_guard() from public, anon, authenticated, service_role;

-- 2. 20261121180000's "I'll do it", refused to someone in the department
-- while a colleague is handling the item.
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
  -- Locked, so a colleague opening, answering or being handed it at the same moment either comes first, and is
  -- seen below, or waits: the promise can never go to someone who is not the one handling it.
  select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current for update;
  if v_rr.accepted_at is not null then
    raise exception 'that request is already taken on' using errcode = 'check_violation', hint = 'request_accepted';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  if v_rr.kind in ('office', 'department') and v_rr.claimed_by is not null and v_rr.claimed_by is distinct from v_me then
    raise exception 'a colleague is handling that request' using errcode = 'check_violation', hint = 'request_handled';
  end if;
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
  '"I''ll do it": the current recipient of an open request to do something takes it on, once; a department''s item nobody is handling yet becomes theirs, and one a colleague is handling is refused. An "I''ll do it" on a department''s item goes when whoever said it stops handling it.';

-- 3. The catch-up: an "I'll do it" already left behind on an open request
-- to the office or a department, by someone not handling it.
update public.request_recipients rr
   set accepted_at = null, accepted_by = null
  from public.requests r
 where r.id = rr.request_id and r.school_id = rr.school_id and r.state = 'open'
   and rr.current and rr.kind in ('office', 'department') and rr.accepted_at is not null
   and not exists (
     select 1 from public.staff st
     where st.id = rr.claimed_by and st.school_id = rr.school_id and st.user_id = rr.accepted_by
   );

reset lock_timeout;
