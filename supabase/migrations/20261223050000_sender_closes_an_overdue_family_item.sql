-- A sender closes a family's overdue deadline item (should-have a46).
--
-- Decision 11 (25 October 2026): a deadline item, such as a trip consent,
-- "never expires by itself; ... after the deadline it shows 'Overdue' until
-- done or closed by the sender". Rahat built the Overdue and the sender's one
-- reminder (20261111010000), but not the closing: once the trip had gone, the
-- only way to take the item off the families still waiting was to withdraw
-- the notice, which also hides its words from every family that did answer.
--
-- So a notice to parents that asks something by a day can now be closed,
-- once its deadline has passed, by its sender, or, once their last day has
-- passed, by the admin, who may do anything in the school. Not by their
-- post's next holder: L7a hands them a notice only while it still collects
-- answers (notice_held_by_me()), and an overdue one stays out of their reach,
-- so they could not open it to close it. A closed notice keeps its words and every answer already in; it leaves the
-- Waiting for you of each family still waiting and the Class teacher's
-- "Notices waiting on families"; it is reminded no more; and the database
-- takes no new Done, reply, upload, signed copy or signature on it.
--
-- The notice keeps who closed it, by account and by name that day, as it
-- keeps who withdrew it (#1149). Only close_notice() writes them, and the
-- guard lets them change once. notice_may_close() says whether the signed-in
-- person may close a notice today, so the notice's page shows Close by the
-- same rule the database keeps. A family's notices (parent_notices()) carry
-- when it was closed and by whom in two new last columns, which the deployed
-- app does not read and so is not disturbed by.
--
-- Safe for the deployed app: three new columns nobody writes yet, the
-- guard's new rules apply only to a closed notice (there is none), and the
-- Class teacher's list and a family's notices are unchanged for every notice
-- not closed.

set lock_timeout = '10s';

alter table public.notices
  add column closed_at timestamptz,
  add column closed_by_user_id uuid,
  add column closed_by_name text;
comment on column public.notices.closed_at is
  'When an overdue notice to parents was closed without being withdrawn (decision 11, "closed by the sender"; should-have a46). Written once by close_notice(); empty while it is open.';
comment on column public.notices.closed_by_user_id is
  'The account that closed the notice: its sender, or the school''s admin once the sender''s last day has passed. Written once by close_notice().';
comment on column public.notices.closed_by_name is
  'The name, that day, of whoever closed the notice, which its pages show ("Closed by Mrs Rao"). Written once by close_notice().';

-- ── The guard: closed once, and a closed notice is reminded no more ──────
-- As 20261202170000, with the three closing columns among those written
-- later.
create or replace function public.notices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_refs text[] := array['sender_staff_id', 'sender_user_id', 'section_id', 'teaching_group_id', 'student_id', 'subject_id', 'department_id'];
  v_level text[] := array['level', 'level_by', 'level_confidence', 'level_model', 'level_fell_back', 'level_decided_at'];
  v_later text[] := array['withdrawn_at', 'withdrawn_by_user_id', 'withdrawn_by_name', 'reminded_at',
                          'closed_at', 'closed_by_user_id', 'closed_by_name'];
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
  if old.closed_at is not null and (new.closed_at is distinct from old.closed_at
       or new.closed_by_user_id is distinct from old.closed_by_user_id or new.closed_by_name is distinct from old.closed_by_name) then
    raise exception 'a closed notice stays closed (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_closed';
  end if;
  if old.reminded_at is not null and new.reminded_at is distinct from old.reminded_at then
    raise exception 'a notice is reminded once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_reminded';
  end if;
  if old.closed_at is not null and new.reminded_at is distinct from old.reminded_at then
    raise exception 'a closed notice is reminded no more (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_closed';
  end if;
  if (to_jsonb(new) - v_refs - v_later) is distinct from (to_jsonb(old) - v_refs - v_later)
     and (old.level_by <> 'sender' or new.level_by <> 'jev') then
    raise exception 'a notice''s level is decided once (notice %)', old.id
      using errcode = 'check_violation', hint = 'notice_level_settled';
  end if;
  return new;
end;
$$;

-- ── Who may close ─────────────────────────────────────────────────────────
-- Whose notice it is to close, whatever its state: its sender, still staff
-- of the school; or, once the sender's last day has passed, the admin.
create or replace function public.notice_closer_is_me(p_notice uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  n record;
  v_me uuid;
begin
  if p_notice in (select public.notices_i_sent()) then
    return true;
  end if;
  select nt.id, nt.school_id, st.id as sender, st.left_on
    into n
    from public.notices nt
    join public.staff st on st.school_id = nt.school_id
     and (st.id = nt.sender_staff_id or (nt.sender_staff_id is null and st.user_id = nt.sender_user_id))
   where nt.id = p_notice
   limit 1;
  if n.id is null or n.left_on is null or n.left_on >= v_today then
    return false;
  end if;
  v_me := public.my_staff_id(n.school_id);
  if v_me is null or v_me = n.sender then
    return false;
  end if;
  return public.is_admin(n.school_id);
end;
$$;
revoke execute on function public.notice_closer_is_me(uuid) from public, anon, authenticated, service_role;
comment on function public.notice_closer_is_me(uuid) is
  'Whether the signed-in member of staff may close a notice, whatever its state: its sender, still staff of the school, or once the sender''s last day has passed the admin. Called only by notice_may_close() and close_notice().';

-- Whether the signed-in person may close a notice today: a notice to
-- parents that asks something by a day, its deadline passed, neither
-- withdrawn nor closed, and theirs to close. The notice's page shows Close
-- by this.
create or replace function public.notice_may_close(p_notice uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select n.audience in ('school', 'classes', 'section', 'group', 'child')
       and n.due_on is not null and n.level <> 'information'
       and n.due_on < (now() at time zone 'Asia/Kolkata')::date
       and n.withdrawn_at is null and n.closed_at is null
       and public.notice_closer_is_me(n.id)
      from public.notices n
     where n.id = p_notice
  ), false);
$$;
revoke execute on function public.notice_may_close(uuid) from public, anon;
grant execute on function public.notice_may_close(uuid) to authenticated;
comment on function public.notice_may_close(uuid) is
  'Whether the signed-in person may close a notice today (decision 11, should-have a46): a notice to parents asking something by a day whose deadline has passed, not withdrawn or closed, and theirs to close (notice_closer_is_me()).';

-- The sender closes an overdue family deadline item, once. It keeps its
-- words and the answers already in; the families still waiting are no
-- longer asked.
create or replace function public.close_notice(p_notice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notice public.notices%rowtype;
  v_waiting integer;
begin
  select n.* into v_notice from public.notices n
   where n.id = p_notice_id and public.notice_closer_is_me(n.id)
   for update;
  if not found then
    raise exception 'only its sender closes a notice' using errcode = 'insufficient_privilege', hint = 'notice_not_yours';
  end if;
  if v_notice.withdrawn_at is not null then
    raise exception 'that notice is withdrawn' using errcode = 'check_violation', hint = 'notice_withdrawn';
  end if;
  if v_notice.closed_at is not null then
    raise exception 'that notice is already closed' using errcode = 'check_violation', hint = 'notice_closed';
  end if;
  if v_notice.audience not in ('school', 'classes', 'section', 'group', 'child')
     or v_notice.due_on is null or v_notice.level = 'information' then
    raise exception 'only a notice asking families for something by a day is closed' using errcode = 'check_violation', hint = 'notice_no_deadline';
  end if;
  if v_notice.due_on >= (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'a notice is closed once its deadline has passed' using errcode = 'check_violation', hint = 'notice_not_overdue';
  end if;
  select count(*)::integer into v_waiting
    from public.notice_recipients r
   where r.notice_id = v_notice.id and r.school_id = v_notice.school_id and r.done_at is null;
  update public.notices
     set closed_at = now(),
         closed_by_user_id = (select auth.uid()),
         closed_by_name = (select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
                             from public.staff st where st.id = public.my_staff_id(v_notice.school_id))
   where id = p_notice_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_notice.school_id, public.my_staff_id(v_notice.school_id), 'notice', p_notice_id, 'notice.closed',
          jsonb_build_object('waiting', v_waiting));
end;
$$;
revoke execute on function public.close_notice(uuid) from public, anon;
grant execute on function public.close_notice(uuid) to authenticated;
comment on function public.close_notice(uuid) is
  'Closes an overdue notice to parents without withdrawing it (decision 11, "closed by the sender"; should-have a46), once: by its sender, or after their last day the admin. It keeps its words and answers, leaves the waiting families'' lists, and takes no more answers.';

-- ── A closed notice takes no new answer ──────────────────────────────────
-- Done, a reply, an upload, a signed copy begun or completed, a signature on
-- one: each is refused once the notice is closed, wherever it comes from.
-- One answer was already in before the closing: a family whose signatures
-- are all in, but whose signed copy Rahat had not finished (its last step
-- failed, or the closing came in the seconds between). That copy is still
-- completed (complete_signed_copy(), from the family's Finish), and the Done
-- it brings in the same step follows, so closing keeps every answer already
-- in. A copy still short of a signature stays refused.
create or replace function public.notice_closed_takes_nothing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_notice uuid;
begin
  if tg_table_name = 'notice_recipients' then
    if not ((old.done_at is null and new.done_at is not null) or (old.reply_text is null and new.reply_text is not null)) then
      return new;
    end if;
    -- The Done that complete_signed_copy() writes in the same transaction as
    -- the copy it finishes (now() is the transaction's start, so it matches
    -- only that step; a family's own Done is a request of its own).
    if new.reply_text is not distinct from old.reply_text
       and exists (
         select 1 from public.signed_copies c
          where c.notice_id = new.notice_id and c.student_id = new.student_id and c.completed_at = now()
       ) then
      return new;
    end if;
    v_notice := new.notice_id;
  elsif tg_table_name = 'notice_files' then
    if new.student_id is null then
      return new;
    end if;
    v_notice := new.notice_id;
  elsif tg_table_name = 'signed_copies' then
    if tg_op = 'UPDATE' then
      if not (old.completed_at is null and new.completed_at is not null) then
        return new;
      end if;
      -- Every signature was in before the closing: the copy is still finished.
      if (select count(*) from public.document_signatures d where d.copy_id = new.id) >= new.signatures_needed then
        return new;
      end if;
    end if;
    v_notice := new.notice_id;
  elsif tg_table_name = 'document_signatures' then
    if new.copy_id is null then
      return new;
    end if;
    select c.notice_id into v_notice from public.signed_copies c where c.id = new.copy_id;
  end if;
  if exists (select 1 from public.notices n where n.id = v_notice and n.closed_at is not null) then
    raise exception 'that notice was closed by its sender (notice %)', v_notice
      using errcode = 'check_violation', hint = 'notice_closed';
  end if;
  return new;
end;
$$;
revoke execute on function public.notice_closed_takes_nothing() from public, anon, authenticated, service_role;
create trigger notice_closed_takes_no_answer before update on public.notice_recipients
  for each row execute function public.notice_closed_takes_nothing();
create trigger notice_closed_takes_no_file before insert on public.notice_files
  for each row execute function public.notice_closed_takes_nothing();
create trigger notice_closed_takes_no_copy before insert or update on public.signed_copies
  for each row execute function public.notice_closed_takes_nothing();
create trigger notice_closed_takes_no_signature before insert on public.document_signatures
  for each row execute function public.notice_closed_takes_nothing();

-- ── The Class teacher's list leaves out a closed notice ──────────────────
-- As 20261111010000, with closed notices left out.
create or replace function public.class_family_notices(p_section_id uuid)
returns table (
  notice_id uuid, title text, body text, sender_name text, audience_label text, sent_at timestamptz,
  due_on date, lead_days smallint, level text, reminded_at timestamptz, families integer, done integer
)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select sec.id, sec.school_id, ses.starts_on
      from public.sections sec
      join public.schools sch on sch.id = sec.school_id and sch.current_session_id = sec.session_id
      join public.academic_sessions ses on ses.id = sch.current_session_id and ses.school_id = sch.id
     where sec.id = p_section_id
       and exists (
         select 1 from public.my_responsibilities() mr
          where mr.school_id = sec.school_id and mr.code = 'class_teacher' and mr.section_id = sec.id
       )
  ),
  children as (
    select e.student_id, e.school_id, mine.starts_on
      from mine
      join public.enrollments e on e.section_id = mine.id and e.school_id = mine.school_id
      join public.schools sch on sch.id = e.school_id and sch.current_session_id = e.session_id
      join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
     cross join today
     where e.valid_from <= today.d and (e.valid_to is null or e.valid_to >= today.d)
  )
  select n.id, n.title, n.body, n.sender_name, n.audience_label, n.sent_at,
         n.due_on, n.lead_days, n.level, n.reminded_at,
         count(distinct c.student_id)::integer,
         (count(distinct c.student_id) filter (where r.done_at is not null))::integer
    from children c
    join public.notice_recipients r on r.student_id = c.student_id and r.school_id = c.school_id
    join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
   where n.due_on is not null and n.level <> 'information' and n.withdrawn_at is null and n.closed_at is null
     and n.sent_on >= c.starts_on
   group by n.id
   order by n.due_on, n.sent_at desc, n.id;
$$;
comment on function public.class_family_notices(uuid) is
  'For the Class teacher of a Section today: this session''s notices with a deadline (not withdrawn, not closed, not for information) that reached the families of the children placed in it today, whoever sent them, with their words and how many of those families have done each (decision 19). Anyone else reads nothing.';

-- ── A family's notices say when one was closed, and by whom ──────────────
-- As 20261202200000, with closed_at and closed_by_name added last.
drop function public.parent_notices();
create function public.parent_notices()
returns table (
  notice_id uuid, school_id uuid, student_id uuid, audience_label text, sender_name text,
  title text, body text, sent_at timestamptz, due_on date, lead_days smallint, level text,
  asks_reply boolean, replies_close_on date, withdrawn_at timestamptz,
  done_at timestamptz, reply_text text, replied_at timestamptz,
  reminded_at timestamptz, withdrawn_by_name text,
  closed_at timestamptz, closed_by_name text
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
      and public.family_window_open(sg.school_id, sg.student_id)
  )
  select n.id, n.school_id, r.student_id, n.audience_label, n.sender_name,
         n.title, case when n.withdrawn_at is null then n.body end,
         n.sent_at, n.due_on, n.lead_days, n.level,
         n.asks_reply,
         case when n.asks_reply then greatest(n.sent_on + 7, coalesce(n.due_on, n.sent_on)) end,
         n.withdrawn_at, r.done_at, r.reply_text, r.replied_at,
         n.reminded_at, n.withdrawn_by_name,
         n.closed_at, n.closed_by_name
  from mine
  join public.notice_recipients r on r.student_id = mine.student_id and r.school_id = mine.school_id
  join public.notices n on n.id = r.notice_id and n.school_id = r.school_id
  where n.sent_at > now() - interval '365 days'
  order by n.sent_at desc, r.student_id;
$$;
revoke execute on function public.parent_notices() from public, anon;
grant execute on function public.parent_notices() to authenticated;
comment on function public.parent_notices() is
  'A parent''s notices from the last year: one row for each of their confirmed children a notice reached, while the family may still read the child (family_window_open()), with the family''s Done and reply, when replies close, when its sender reminded the families not done (reminded_at), who withdrew it (withdrawn_by_name, #1149; empty when its sender did before Rahat kept it), and when and by whom it was closed (closed_at, closed_by_name; should-have a46). Gated like is_guardian_of(): a link the parent has not confirmed, or has denied, reaches nothing.';

reset lock_timeout;
