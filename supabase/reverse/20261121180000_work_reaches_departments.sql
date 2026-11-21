-- Reverse of migration 20261121180000_work_reaches_departments.sql: a
-- request reaches one person, a family or "the office" again, the office's
-- conversations are read by whoever admits children, and anyone in a
-- department keeps it staffed whether or not they can sign in, as
-- 20261110150000_requests.sql, 20261110200000_rahat_prepares_while_away.sql
-- and 20261120220000_departments.sql made them.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which department a request reached and the named job it
-- was sent for. A request to a department becomes a request to the office,
-- still with whoever was handling it; a move because a department was
-- switched off reads as a move because whoever it reached was gone ("left").
-- What was written, and the ledger's events (request.handed,
-- request.released, the job in request.sent), stay as they are. The admin
-- no longer reads the departments' requests, and the office's are read by
-- whoever admits children again.
--
-- HOW TO USE IT: deploy application code that no longer calls
-- request_departments(), hand_request(), release_request() or
-- department_work_counts(), nor passes a department or a job to
-- send_request(), first; then copy this file to a new timestamped migration
-- and promote it like any other.

set lock_timeout = '10s';

-- §9 and §7: the principal's counts, handing on and letting go.
drop function public.department_work_counts(uuid);
drop function public.release_request(uuid);
drop function public.hand_request(uuid, uuid);
drop function public.department_request_row(uuid);

-- §5 and §6: no department is offered, and send_request takes its fourteen
-- arguments of 20261110150000_requests.sql again.
drop function public.request_departments(uuid);
drop function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean, uuid, text);

create function public.send_request(
  p_school_id uuid,
  p_request_key uuid,
  p_side text,
  p_to_kind text,
  p_to_staff_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_about_student_id uuid default null,
  p_about_section_id uuid default null,
  p_about_on date default null,
  p_needed_by date default null,
  p_closes_by text default null,
  p_drafted boolean default false
) returns table (request_id uuid, recipient_name text, recipient_label text)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_me uuid;
  v_name text;
  v_existing public.requests%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_to record;
  v_id uuid := gen_random_uuid();
begin
  -- The asking side: a member of staff of this school today, or a confirmed
  -- parent of the child the request is about.
  if p_side = 'staff' then
    v_me := public.my_staff_id(p_school_id);
    if v_me is null or not public.is_school_staff(p_school_id) then
      raise exception 'only the school''s staff ask as staff'
        using errcode = 'insufficient_privilege', hint = 'request_not_staff';
    end if;
    v_name := public.request_writer_name(p_school_id, 'staff', null);
  elsif p_side = 'parent' then
    if p_about_student_id is null
       or not exists (
         select 1 from public.students stu
          where stu.id = p_about_student_id and stu.school_id = p_school_id and stu.archived_at is null
       ) then
      v_name := null;
    else
      v_name := public.request_writer_name(p_school_id, 'family', p_about_student_id);
    end if;
    if v_name is null then
      raise exception 'only a child''s parent asks about the child'
        using errcode = 'insufficient_privilege', hint = 'request_not_parent';
    end if;
  else
    raise exception 'no such side' using errcode = 'check_violation', hint = 'request_side';
  end if;

  -- A second press of the same Send finds the request the first one made.
  -- Two presses at once wait their turn on the key, so the second looks only
  -- once the first has finished, and finds its request rather than failing
  -- on the unique key.
  if p_request_key is null then
    raise exception 'a request needs the form''s key' using errcode = 'check_violation', hint = 'request_key_taken';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('request:' || p_school_id::text || ':' || p_request_key::text, 0));
  select r.* into v_existing from public.requests r
   where r.school_id = p_school_id and r.request_key = p_request_key;
  if found then
    if v_existing.sent_by is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another request' using errcode = 'check_violation', hint = 'request_key_taken';
    end if;
    return query
      select v_existing.id, rr.name, rr.label from public.request_recipients rr
       where rr.request_id = v_existing.id and rr.school_id = v_existing.school_id
       order by rr.reached_at, rr.id
       limit 1;
    return;
  end if;

  -- The words and the dates.
  if p_kind is null or p_kind not in ('question', 'task') or (p_kind = 'task' and p_side <> 'staff') then
    raise exception 'a request is a question, or something to do asked by staff'
      using errcode = 'check_violation', hint = 'request_kind';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'a request needs a title of up to 120 characters' using errcode = 'check_violation', hint = 'request_title';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'a message holds 1 to 2000 characters' using errcode = 'check_violation', hint = 'request_body';
  end if;
  if p_needed_by is not null and p_needed_by < v_today then
    raise exception 'needed by cannot be before today' using errcode = 'check_violation', hint = 'request_needed_by';
  end if;

  -- What it is about, within the asker's reach. A parent writes about their
  -- own child, nothing else. A member of staff writes to a child's family
  -- within their reach for notices, as request_people() offers it, and to a
  -- colleague or the office about a child within their reach for the details.
  if p_side = 'parent' and p_about_section_id is not null then
    raise exception 'a parent writes about their own child' using errcode = 'check_violation', hint = 'request_about';
  end if;
  if p_side = 'staff' and p_about_student_id is not null
     and not (p_about_student_id in (
       select public.children_in_scope(case when p_to_kind = 'family' then 'notices.send' else 'pupils.details' end)
     )) then
    raise exception 'that child is not within your reach' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;
  if p_about_section_id is not null
     and not exists (select 1 from public.sections sec where sec.id = p_about_section_id and sec.school_id = p_school_id) then
    raise exception 'that Section is not the school''s' using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;
  if p_closes_by is not null
     and (p_closes_by <> 'register' or p_kind <> 'task' or p_about_section_id is null or p_about_on is null) then
    raise exception 'only something to do about one Section''s register on one day closes by the register'
      using errcode = 'check_violation', hint = 'request_closes_by';
  end if;

  -- Who it goes to: someone the address book offers the asker.
  if p_to_kind is null or p_to_kind not in ('staff', 'office', 'family')
     or (p_to_kind = 'staff') <> (p_to_staff_id is not null) then
    raise exception 'a request goes to a member of staff, the office or a family'
      using errcode = 'check_violation', hint = 'request_to';
  end if;
  if p_to_kind = 'staff' and p_to_staff_id = v_me then
    raise exception 'a request goes to someone else' using errcode = 'check_violation', hint = 'request_to_self';
  end if;
  select p.* into v_to
    from public.request_people(p_school_id, p_side, p_about_student_id) p
   where p.kind = p_to_kind
     and (p_to_kind <> 'staff' or p.staff_id = p_to_staff_id)
     and (p_to_kind <> 'family' or p.student_id = p_about_student_id)
   order by p.sort_order
   limit 1;
  if not found then
    if p_to_kind = 'office'
       or (p_to_kind = 'family' and p_side = 'staff' and p_about_student_id is not null
           and p_about_student_id in (select public.children_in_scope('notices.send'))) then
      raise exception 'nobody is there to answer it today' using errcode = 'check_violation', hint = 'request_nobody';
    end if;
    raise exception 'that person is not someone you may write to'
      using errcode = 'insufficient_privilege', hint = 'request_out_of_reach';
  end if;

  insert into public.requests (
    id, school_id, request_key, asker_kind, asker_staff_id, asker_student_id, sent_by, asker_name,
    kind, title, about_student_id, about_section_id, about_on, closes_by, needed_by, sent_on, expires_on
  ) values (
    v_id, p_school_id, p_request_key,
    case when p_side = 'staff' then 'staff' else 'family' end,
    v_me,
    case when p_side = 'parent' then p_about_student_id end,
    (select auth.uid()), v_name,
    p_kind, v_title, p_about_student_id, p_about_section_id, p_about_on, p_closes_by, p_needed_by,
    v_today, greatest(v_today + 7, coalesce(p_needed_by, v_today))
  );

  insert into public.request_recipients (
    request_id, school_id, kind, staff_id, student_id, via, via_section_id, via_teaching_group_id, name, label
  ) values (
    v_id, p_school_id, v_to.kind, v_to.staff_id, v_to.student_id, v_to.via, v_to.via_section_id,
    v_to.via_teaching_group_id, v_to.name, v_to.label
  );

  insert into public.request_messages (
    request_id, school_id, side, author_user_id, author_staff_id, author_name, body, drafted, message_key
  ) values (
    v_id, p_school_id, 'asker', (select auth.uid()), v_me, v_name, v_body, coalesce(p_drafted, false), p_request_key
  );

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_me, 'request', v_id, 'request.sent',
          jsonb_build_object('to', v_to.kind, 'via', v_to.via, 'kind', p_kind, 'drafted', coalesce(p_drafted, false)));

  return query select v_id, v_to.name, v_to.label;
end;
$$;
revoke execute on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean) from public, anon;
grant execute on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean) to authenticated;
comment on function public.send_request(uuid, uuid, text, text, uuid, text, text, text, uuid, uuid, date, date, text, boolean) is
  'Sends a request as the signed-in person, on the staff side or as a parent about their own child: checks what it is about is within their reach and that the address book offers them its recipient (request_people), and records the request, who it reached and the first message. The same key sends once. Returns the request and the recipient''s name and words.';

-- §7: an answer or "I'll do it" claims an office request only, and only
-- the office claims, as 20261110150000_requests.sql made them.
create or replace function public.reply_to_request(
  p_request_id uuid, p_message_key uuid, p_body text, p_choice text default null, p_drafted boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_side text := public.request_side_of_me(p_request_id);
  v_as text;
  v_me uuid;
  v_name text;
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_author uuid;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or v_side is null then
    raise exception 'you are not a side of that request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if p_message_key is null then
    raise exception 'a message needs the screen''s key' using errcode = 'check_violation', hint = 'request_key_taken';
  end if;
  -- Two presses at once wait their turn on the key, as send_request()'s do.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('request_message:' || p_request_id::text || ':' || p_message_key::text, 0));
  select m.id, m.author_user_id into v_id, v_author from public.request_messages m
   where m.request_id = p_request_id and m.message_key = p_message_key;
  if found then
    if v_author is distinct from (select auth.uid()) then
      raise exception 'that key belongs to another message' using errcode = 'check_violation', hint = 'request_key_taken';
    end if;
    return v_id;
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'a message holds 1 to 2000 characters' using errcode = 'check_violation', hint = 'request_body';
  end if;
  if p_choice is not null and p_choice !~ '^[a-z][a-z_]{0,39}$' then
    raise exception 'no such button' using errcode = 'check_violation', hint = 'request_choice';
  end if;

  select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  v_as := case when v_side = 'asker' then v_req.asker_kind when v_rr.kind = 'family' then 'family' else 'staff' end;
  if v_as = 'staff' then
    v_me := public.my_staff_id(v_req.school_id);
    v_name := public.request_writer_name(v_req.school_id, 'staff', null);
  else
    v_name := public.request_writer_name(v_req.school_id, 'family',
                case when v_side = 'asker' then v_req.asker_student_id else v_rr.student_id end);
  end if;

  insert into public.request_messages (
    request_id, school_id, side, author_user_id, author_staff_id, author_name, body, choice, drafted, message_key
  ) values (
    p_request_id, v_req.school_id, v_side, (select auth.uid()), v_me, v_name, v_body, p_choice,
    coalesce(p_drafted, false), p_message_key
  ) returning id into v_id;

  update public.requests
     set last_message_at = now(), last_message_side = v_side,
         expires_on = greatest(v_today + 7, coalesce(needed_by, v_today))
   where id = p_request_id;

  if v_side = 'recipient' then
    update public.request_recipients rr
       set first_reply_at = coalesce(rr.first_reply_at, now()),
           claimed_by = case when rr.kind = 'office' and rr.claimed_by is null then v_me else rr.claimed_by end,
           claimed_at = case when rr.kind = 'office' and rr.claimed_by is null then now() else rr.claimed_at end
     where rr.id = v_rr.id;
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.replied',
          jsonb_build_object('side', v_side, 'drafted', coalesce(p_drafted, false)));

  return v_id;
end;
$$;
comment on function public.reply_to_request(uuid, uuid, text, text, boolean) is
  'The signed-in person writes on an open request they are a side of: the asker (or any parent of an asking family), or the current recipient (that member of staff, anyone in the office, any parent of the family). The same key writes once. Moves its expiry to seven days on, or the needed-by day if later.';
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
         claimed_by = case when rr.kind = 'office' and rr.claimed_by is null then v_me else rr.claimed_by end,
         claimed_at = case when rr.kind = 'office' and rr.claimed_by is null then now() else rr.claimed_at end
   where rr.id = v_rr.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.accepted', '{}'::jsonb);
end;
$$;
comment on function public.accept_request(uuid) is
  '"I''ll do it": the current recipient of an open request to do something takes it on, once.';
create or replace function public.claim_request(p_request_id uuid)
returns table (claimed_by_name text, mine boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_rr public.request_recipients%rowtype;
  v_me uuid;
  v_n integer;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if found then
    select rr.* into v_rr from public.request_recipients rr where rr.request_id = p_request_id and rr.current;
  end if;
  if v_req.id is null or v_rr.kind is distinct from 'office' then
    raise exception 'that request is not the office''s' using errcode = 'check_violation', hint = 'request_not_office';
  end if;
  v_me := public.my_staff_id(v_req.school_id);
  if v_me is null or not (v_me in (select public.request_office_today(v_req.school_id))) then
    raise exception 'only the office takes the office''s requests' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state = 'open' and v_rr.claimed_by is null then
    update public.request_recipients rr set claimed_by = v_me, claimed_at = now()
     where rr.id = v_rr.id and rr.claimed_by is null;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
      values (v_req.school_id, v_me, 'request', p_request_id, 'request.claimed', '{}'::jsonb);
    end if;
  end if;
  return query
    select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff'), rr.claimed_by = v_me
      from public.request_recipients rr
      left join public.staff st on st.id = rr.claimed_by and st.school_id = rr.school_id
     where rr.id = v_rr.id and rr.claimed_by is not null;
end;
$$;
comment on function public.claim_request(uuid) is
  'A clerk of the office opens one of the office''s requests: if it is open and nobody has it, it becomes theirs. Returns who has it and whether that is them (no row when nobody does); a second clerk is warned, never locked out.';

-- §8: Rahat's clock as 20261110150000_requests.sql and
-- 20261110200000_rahat_prepares_while_away.sql made it.
create or replace function public.requests_upkeep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_closed integer;
  v_expired integer;
  v_moved integer := 0;
  v_freed integer;
  v_r record;
  v_present boolean;
  v_holds boolean;
  v_new uuid;
  v_reason text;
  v_office boolean;
  v_name text;
  v_label text;
begin
  -- A cover request closes as done once that Section's register for that
  -- day has every child placed in it marked.
  with done as (
    update public.requests r
       set state = 'done', closed_at = now(), closed_side = 'rahat'
     where r.state = 'open' and r.closes_by = 'register'
       and r.about_section_id is not null and r.about_on <= v_today
       and exists (
         select 1 from public.enrollments e
         join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
          where e.school_id = r.school_id and e.section_id = r.about_section_id
            and e.valid_from <= r.about_on and (e.valid_to is null or e.valid_to >= r.about_on)
       )
       and not exists (
         select 1 from public.enrollments e
         join public.students stu on stu.id = e.student_id and stu.school_id = e.school_id and stu.archived_at is null
          where e.school_id = r.school_id and e.section_id = r.about_section_id
            and e.valid_from <= r.about_on and (e.valid_to is null or e.valid_to >= r.about_on)
            and not exists (
              select 1 from public.attendance a
               where a.school_id = e.school_id and a.student_id = e.student_id and a.day = r.about_on
            )
       )
    returning r.id, r.school_id
  ),
  said as (
    insert into public.request_messages (request_id, school_id, side, body, line)
    select d.id, d.school_id, 'rahat', 'The register for that day was taken, so Rahat closed this.', 'closed_by_record'
      from done d
    returning request_id, school_id
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select s.school_id, null, 'request', s.request_id, 'request.closed_by_record', '{}'::jsonb from said s;
  get diagnostics v_closed = row_count;

  -- Nothing written for seven days, and past its needed-by day: it expires.
  with gone as (
    update public.requests r
       set state = 'expired', closed_at = now(), closed_side = 'rahat'
     where r.state = 'open' and r.expires_on < v_today
    returning r.id, r.school_id
  ),
  said as (
    insert into public.request_messages (request_id, school_id, side, body, line)
    select g.id, g.school_id, 'rahat', 'Nothing more was written in time, so Rahat closed this.', 'expired'
      from gone g
    returning request_id, school_id
  )
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  select s.school_id, null, 'request', s.request_id, 'request.expired', '{}'::jsonb from said s;
  get diagnostics v_expired = row_count;

  -- An open request to a member of staff moves on: one to a Section's Class
  -- teacher to the new Class teacher on the handover date; one to a teaching
  -- group's teacher to its new teacher; and one to someone who has left, when
  -- nobody took their post, to the office. The asker is told by Rahat's line.
  for v_r in
    select r.id, r.school_id, r.asker_staff_id, rr.id as rr_id, rr.staff_id, rr.via,
           rr.via_section_id, rr.via_teaching_group_id
      from public.requests r
      join public.request_recipients rr on rr.request_id = r.id and rr.school_id = r.school_id and rr.current
     where r.state = 'open' and rr.kind = 'staff'
     order by r.sent_at
  loop
    v_present := v_r.staff_id is not null and exists (
      select 1 from public.staff st
       where st.id = v_r.staff_id and st.school_id = v_r.school_id and st.user_id is not null
         and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
         and (st.left_on is null or st.left_on >= v_today)
    );
    v_new := null;
    v_office := false;

    if v_r.via = 'class_teacher' and v_r.via_section_id is not null then
      v_holds := v_present and exists (
        select 1 from public.responsibility_assignments ra
         where ra.school_id = v_r.school_id and ra.staff_id = v_r.staff_id and ra.section_id = v_r.via_section_id
           and ra.code in ('class_teacher', 'co_class_teacher')
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
      );
      if not v_holds then
        select ra.staff_id into v_new
          from public.responsibility_assignments ra
          join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
         where ra.school_id = v_r.school_id and ra.section_id = v_r.via_section_id and ra.code = 'class_teacher'
           and ra.valid_from <= v_today and (ra.valid_to is null or ra.valid_to >= v_today)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_today)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ra.staff_id is distinct from v_r.staff_id
           and ra.staff_id is distinct from v_r.asker_staff_id
         order by ra.valid_from desc
         limit 1;
      end if;
    elsif v_r.via = 'subject_teacher' and v_r.via_teaching_group_id is not null then
      v_holds := v_present and exists (
        select 1 from public.teaching_assignments ta
         where ta.school_id = v_r.school_id and ta.staff_id = v_r.staff_id
           and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
      );
      if not v_holds then
        select ta.staff_id into v_new
          from public.teaching_assignments ta
          join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
         where ta.school_id = v_r.school_id and ta.teaching_group_id = v_r.via_teaching_group_id
           and ta.valid_from <= v_today and (ta.valid_to is null or ta.valid_to >= v_today)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_today)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ta.staff_id is distinct from v_r.staff_id
           and ta.staff_id is distinct from v_r.asker_staff_id
         order by ta.valid_from desc
         limit 1;
      end if;
    else
      v_holds := v_present;
    end if;

    if v_holds then
      continue;
    end if;
    if v_new is null then
      if v_present then
        continue;
      end if;
      v_office := true;
    end if;
    v_reason := case when v_present then 'handover' else 'left' end;

    update public.request_recipients set current = false, moved_at = now(), moved_reason = v_reason
     where id = v_r.rr_id;
    if v_office then
      v_name := 'The office';
      v_label := null;
      insert into public.request_recipients (request_id, school_id, kind, via, name)
      values (v_r.id, v_r.school_id, 'office', 'office', v_name);
    else
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff') into v_name
        from public.staff st where st.id = v_new and st.school_id = v_r.school_id;
      v_label := public.request_via_label(v_r.school_id, v_r.via, v_r.via_section_id, v_r.via_teaching_group_id);
      insert into public.request_recipients (
        request_id, school_id, kind, staff_id, via, via_section_id, via_teaching_group_id, name, label
      ) values (
        v_r.id, v_r.school_id, 'staff', v_new, v_r.via, v_r.via_section_id, v_r.via_teaching_group_id, v_name, v_label
      );
    end if;
    insert into public.request_messages (request_id, school_id, side, body, line)
    values (v_r.id, v_r.school_id, 'rahat', 'Rahat moved this to ' || v_name || coalesce(', ' || v_label, '') || '.', 'moved');
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_r.school_id, null, 'request', v_r.id, 'request.moved',
            jsonb_build_object('reason', v_reason, 'to', case when v_office then 'office' else 'staff' end));
    v_moved := v_moved + 1;
  end loop;

  -- An office request taken by a clerk who has since left is nobody's again.
  update public.request_recipients rr
     set claimed_by = null, claimed_at = null
   where rr.current and rr.kind = 'office' and rr.claimed_by is not null
     and exists (
       select 1 from public.requests r where r.id = rr.request_id and r.state = 'open'
     )
     and not exists (
       select 1 from public.staff st
        where st.id = rr.claimed_by and st.school_id = rr.school_id
          and (st.left_on is null or st.left_on >= v_today)
     );
  get diagnostics v_freed = row_count;

  return jsonb_build_object('closed_by_record', v_closed, 'expired', v_expired, 'moved', v_moved, 'freed', v_freed);
end;
$$;
comment on function public.requests_upkeep() is
  'For Rahat''s clock only: closes a cover request once its register is taken; expires a request seven days after its last message, or after its needed-by day if later; moves an open request on from a Class teacher who handed over, a group''s teacher who no longer teaches it, or a leaver (to the office, when nobody took their post), telling the asker in Rahat''s own line; frees an office request a leaver had taken. Answers counts only.';
create or replace function public.rahat_away_prepare_due(p_now timestamptz, p_limit integer)
returns table (school_id uuid, user_id uuid, last_message_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select st.school_id, st.user_id, max(r.last_message_at)
    from public.rahat_away_switches w
    join public.staff st on st.user_id = w.user_id and st.school_id = w.school_id
    join public.request_recipients rr
      on rr.school_id = st.school_id and rr.current
     and ((rr.kind = 'staff' and rr.staff_id = st.id) or (rr.kind = 'office' and rr.claimed_by = st.id))
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
   where w.on_since is not null
     and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
     and (st.left_on is null or st.left_on >= (p_now at time zone 'Asia/Kolkata')::date)
     and r.state = 'open'
     and r.kind = 'question'
     and r.last_message_side = 'asker'
     and public.rahat_remembered_live(w.user_id, null, p_now)
     and not public.rahat_quiet_at(st.school_id, p_now)
     and not exists (
       select 1 from public.rahat_runs ru
        where ru.request_key = public.rahat_prepared_reply_key(r.id, w.user_id, r.last_message_at)
     )
     and not exists (
       select 1 from public.rahat_cards c
        where c.school_id = r.school_id and c.user_id = w.user_id and c.side = 'staff'
          and c.tool = 'draft_reply' and c.status = 'waiting' and c.expires_at > p_now
          and c.proposal ->> 'requestId' = r.id::text
          and c.created_at >= r.last_message_at
     )
   group by st.school_id, st.user_id
   order by max(r.last_message_at) desc, st.user_id
   limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;

-- §4: the office's people read the office's requests, as before.
create or replace function public.request_office_today(s uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select t.staff_id
  from public.request_staff_today(s) t
  join public.staff st on st.id = t.staff_id and st.school_id = s
  left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
  cross join today
  where not exists (
      select 1 from public.staff_abilities a
       where a.school_id = s and a.staff_id = st.id and a.code = 'pupils.admit'
         and not a.given and a.scope = 'school'
         and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
    )
    and (
      'pupils.admit' = any(coalesce(k.codes, '{}'))
      or exists (
        select 1 from public.staff_abilities a
         where a.school_id = s and a.staff_id = st.id and a.code = 'pupils.admit' and a.given
           and a.valid_from <= today.d and (a.valid_to is null or a.valid_to >= today.d)
      )
    );
$$;
create or replace function public.requests_i_see() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select st.id, st.school_id from public.staff st
    where st.user_id = (select auth.uid())
      and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
      and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
  ),
  kids as (
    select sg.student_id, sg.school_id
    from public.student_guardians sg
    join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
    where g.user_id = (select auth.uid())
      and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
      and not (sg.denied_at is not null and sg.denied_by = g.user_id)
  ),
  office as (
    select me.school_id from me where me.id in (select public.request_office_today(me.school_id))
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and (r.asker_staff_id, r.school_id) in (select me.id, me.school_id from me))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and (rr.staff_id, rr.school_id) in (select me.id, me.school_id from me))
          or (rr.kind = 'office' and rr.school_id in (select office.school_id from office))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)));
$$;
comment on function public.requests_i_see() is
  'The requests the signed-in person is a side of today: their own as asker (staff until their last day; any confirmed parent of an asking family), and those whose current recipient is them, their office (pupils.admit today) or their family. The admin and the principal see no one else''s (decision 9).';
create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id)) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
              or (rr.kind = 'office' and public.my_staff_id(r.school_id) in (select public.request_office_today(r.school_id)))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;

-- §3: every request to a department becomes a request to the office, and a
-- move because a department was switched off reads as a move because whoever
-- it reached was gone. The guard is set aside for the change, as nothing else
-- may rewrite who a request reached.
alter table public.request_recipients disable trigger request_recipients_guard;
update public.request_recipients
   set kind = 'office', via = 'office', name = 'The office', label = null, job_id = null
 where kind = 'department';
update public.request_recipients
   set moved_reason = 'left'
 where moved_reason = 'department_off';
alter table public.request_recipients enable trigger request_recipients_guard;

create or replace function public.request_recipients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.request_id, new.school_id, new.kind, new.student_id, new.via, new.name, new.label, new.reached_at)
       is distinct from (old.request_id, old.school_id, old.kind, old.student_id, old.via, old.name, old.label, old.reached_at)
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

alter table public.request_recipients drop constraint request_recipients_job_check;
alter table public.request_recipients drop constraint request_recipients_kind_check;
alter table public.request_recipients drop constraint request_recipients_claim_check;
alter table public.request_recipients drop constraint request_recipients_moved_check;
drop index public.request_recipients_job_idx;
drop index public.request_recipients_department_idx;
alter table public.request_recipients
  drop constraint request_recipients_job_fk,
  drop constraint request_recipients_department_fk;
alter table public.request_recipients
  drop column job_id,
  drop column department_id;
alter table public.request_recipients add constraint request_recipients_kind_check check (
    (kind = 'staff' and student_id is null and via in ('person', 'class_teacher', 'subject_teacher'))
    or (kind = 'office' and staff_id is null and student_id is null and via = 'office')
    or (kind = 'family' and staff_id is null and student_id is not null and via = 'family')
  );
alter table public.request_recipients add constraint request_recipients_moved_check check (
    current = (moved_at is null)
    and (moved_at is null) = (moved_reason is null)
    and (moved_reason is null or moved_reason in ('handover', 'left'))
  );
alter table public.request_recipients add constraint request_recipients_claim_check check (
    (claimed_at is null or kind = 'office') and (claimed_by is null or claimed_at is not null)
  );

comment on table public.request_recipients is
  'Who a request reached: one current row (a member of staff, the office, or a child''s family), and any it moved from, with when and why (a Class teacher handed over, or the person left). The office''s claim, "I''ll do it" and the first answer''s time. No read state, by the owner''s decision.';

-- §2: the helpers.
drop function public.staff_away_until(uuid, uuid, date);
drop function public.heads_department_today(uuid, uuid, uuid);
drop function public.department_for_work(uuid, uuid);
drop function public.my_departments_today();
drop function public.department_readers_today(uuid, uuid);
drop function public.department_people_today(uuid, uuid);

-- §1: anyone in a department keeps it staffed again, whether or not they
-- can sign in (#901 reopens).
drop trigger staff_kinds_no_sign_in_keeps_departments on public.staff_kinds;
drop trigger staff_kind_keeps_departments on public.staff;
drop function public.staff_kinds_no_sign_in_keeps_departments();
drop function public.staff_kind_keeps_departments();

create or replace function public.department_first_empty_day(p_department uuid) returns date
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
  v_until date;
begin
  loop
    select max(least(coalesce(m.valid_to, 'infinity'::date), coalesce(st.left_on, 'infinity'::date))) into v_until
    from public.department_members m
    join public.staff st on st.id = m.staff_id and st.school_id = m.school_id
    where m.department_id = p_department
      and m.valid_from <= v_day
      and coalesce(st.joined_on, m.valid_from) <= v_day
      and coalesce(m.valid_to, 'infinity'::date) >= v_day
      and coalesce(st.left_on, 'infinity'::date) >= v_day;
    if v_until is null then
      return v_day;
    end if;
    if v_until = 'infinity'::date then
      return null;
    end if;
    v_day := v_until + 1;
  end loop;
end;
$$;
comment on function public.department_first_empty_day(uuid) is
  'The first day from today on which a department has nobody in it, by its memberships'' dates and its members'' joining and last days at the school; null when it is covered for good. Called only by the rules that keep a switched-on department from being empty.';
