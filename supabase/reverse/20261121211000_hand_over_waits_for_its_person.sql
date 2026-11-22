-- Reverse of migration 20261121211000_hand_over_waits_for_its_person.sql:
-- a hand-over is recorded only as who is handling it again, as
-- 20261121180000_work_reaches_departments.sql made hand_request().
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which hand-overs still stood (handed_at). Who is handling
-- each message stays, and so do the ledger's request.handed events.
--
-- HOW TO USE IT: deploy application code that no longer reads
-- request_recipients.handed_at first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop trigger request_messages_hand_answered on public.request_messages;
drop function public.request_messages_hand_answered();
drop trigger request_recipients_hand_stands on public.request_recipients;
drop function public.request_recipients_hand_stands();

-- hand_request() as 20261121180000 wrote it.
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
    update public.request_recipients rr set claimed_by = p_to_staff_id, claimed_at = now() where rr.id = v_rr.id;
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_rr.school_id, v_me, 'request', p_request_id, 'request.handed', jsonb_build_object('to', p_to_staff_id));
  end if;
end;
$$;
revoke execute on function public.hand_request(uuid, uuid) from public, anon;
grant execute on function public.hand_request(uuid, uuid) to authenticated;
comment on function public.hand_request(uuid, uuid) is
  'The head of the department an open request reached (the office''s included), or the school''s admin, hands it to someone else in the department today, on Rahat and not its asker (nor a parent of the child a family''s request is from); it becomes theirs.';

alter table public.request_recipients drop constraint request_recipients_hand_check;
alter table public.request_recipients drop column handed_at;
