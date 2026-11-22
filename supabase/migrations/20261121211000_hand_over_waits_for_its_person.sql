-- A hand-over waits for the person it went to, until they write (#952).
--
-- WHY THIS EXISTS. The head of a department, or the school's admin, hands a
-- department's open message to someone in it (hand_request(), migration
-- 20261121180000). "Waiting for you" follows whose turn it is, so when the
-- department had the last word the person it went to was told nothing: the
-- hand-over reached nobody's list or bell. The times on the row could not
-- tell it either way. A colleague's line just after the hand-over ("Ms B will
-- take this from here") hid it again, and a clerk back from leave who
-- reopened her own answered message was asked to answer herself: opening a
-- message makes it yours as well (claim_request()), and nothing recorded
-- which of the two had happened.
--
-- WHAT IT DOES.
--   handed_at on request_recipients: when the head or the admin handed it to
--     whoever is handling it, kept until that person writes on it. Empty when
--     they took it on themselves (opening it, answering it, "I'll do it"),
--     once it went back to the others, and once they have written.
--   hand_request() stamps it in the same statement as claimed_at, so a
--     hand-over that stands always carries its person's claim
--     (request_recipients_hand_check).
--   request_recipients_hand_stands (before update): any other change of who
--     is handling it empties it: letting it go, the clock freeing it, someone
--     opening it once it went back, a member of staff's row taken away.
--   request_messages_hand_answered (after insert): the line of the person it
--     was handed to empties it; the head's, a colleague's or Rahat's leaves it.
--
-- WHO READS IT. Whoever reads the row today, as they read claimed_by and
-- claimed_at, through the table's select grant. Only these functions write
-- it: no role may update the table.
--
-- EXPAND ONLY. A new column, a constraint every row meets (all are empty),
-- hand_request() with the same arguments, and two triggers: the application
-- deployed today neither reads nor needs any of it.

set lock_timeout = '10s';

alter table public.request_recipients add column handed_at timestamptz;
alter table public.request_recipients add constraint request_recipients_hand_check
  check (handed_at is null or (claimed_by is not null and handed_at = claimed_at));
comment on column public.request_recipients.handed_at is
  'When the department''s head or the school''s admin handed it to whoever is handling it (claimed_by, at claimed_at), until they write on it. Empty when they took it on themselves, once it went back to the others, and once they have written.';

-- 20261121180000's hand_request(), stamping the hand-over with the claim.
create or replace function public.hand_request(p_request_id uuid, p_to_staff_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rr public.request_recipients%rowtype := public.department_request_row(p_request_id);
  v_me uuid := public.my_staff_id(v_rr.school_id);
  v_req public.requests%rowtype;
begin
  if v_me is null
     or not (public.heads_department_today(v_rr.school_id, v_rr.department_id, v_me) or public.is_admin(v_rr.school_id)) then
    raise exception 'only the department''s head, or the admin, hands its work on'
      using errcode = 'insufficient_privilege', hint = 'request_not_head';
  end if;
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if p_to_staff_id is null
     or (v_req.asker_kind = 'staff' and p_to_staff_id is not distinct from v_req.asker_staff_id)
     or (v_req.asker_kind = 'family' and exists (
           -- the same confirmed link is_guardian_of() reads, for the person named
           select 1
             from public.staff st
             join public.guardians g on g.user_id = st.user_id and g.school_id = st.school_id
             join public.student_guardians sg on sg.guardian_id = g.id and sg.school_id = g.school_id
            where st.id = p_to_staff_id and st.school_id = v_req.school_id
              and sg.student_id = v_req.asker_student_id
              and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
              and not (sg.denied_at is not null and sg.denied_by = g.user_id)))
     or not (p_to_staff_id in (select public.department_people_today(v_rr.school_id, v_rr.department_id))) then
    raise exception 'it is handed to someone else in the department today'
      using errcode = 'check_violation', hint = 'request_hand_to';
  end if;
  if v_rr.claimed_by is distinct from p_to_staff_id then
    update public.request_recipients rr set claimed_by = p_to_staff_id, claimed_at = now(), handed_at = now() where rr.id = v_rr.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_rr.school_id, v_me, 'request', p_request_id, 'request.handed', jsonb_build_object('to', p_to_staff_id));
  end if;
end;
$$;
revoke execute on function public.hand_request(uuid, uuid) from public, anon;
grant execute on function public.hand_request(uuid, uuid) to authenticated;
comment on function public.hand_request(uuid, uuid) is
  'The head of the department an open request reached (the office''s included), or the school''s admin, hands it to someone else in the department today, on Rahat and not its asker (nor a parent of the child a family''s request is from); it becomes theirs, and waits for them until they write on it (handed_at).';

-- Any other change of who is handling it ends the hand-over.
create or replace function public.request_recipients_hand_stands() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.claimed_by, new.claimed_at) is distinct from (old.claimed_by, old.claimed_at)
     and new.handed_at is not distinct from old.handed_at then
    new.handed_at := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.request_recipients_hand_stands() from public, anon, authenticated, service_role;
create trigger request_recipients_hand_stands before update on public.request_recipients
  for each row execute function public.request_recipients_hand_stands();

-- The person it was handed to writes on it: it is no longer waiting for them
-- because of the hand-over.
create or replace function public.request_messages_hand_answered() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.side = 'recipient' and new.author_staff_id is not null then
    update public.request_recipients rr
       set handed_at = null
     where rr.request_id = new.request_id and rr.school_id = new.school_id and rr.current
       and rr.handed_at is not null and rr.claimed_by = new.author_staff_id;
  end if;
  return null;
end;
$$;
revoke execute on function public.request_messages_hand_answered() from public, anon, authenticated, service_role;
create trigger request_messages_hand_answered after insert on public.request_messages
  for each row execute function public.request_messages_hand_answered();
