-- A member of staff's last days at the school (the leaving plan, L10b part 1:
-- docs/leaving-plan.md, Part 9, and its check 8; Harsh's answers of 29
-- November 2026).
--
-- Until now a member of staff lost everything at the school the day after
-- her last day. Now, with Mr Khan's last day on Monday 16 November 2026 and
-- the school's two days (leaver_access_days, 0 to 14, 20261130120000):
--   * On Tuesday 17 and Wednesday 18 November he is in his last days at the
--     school (my_leaving_days()). He is still not one of its staff: he reads
--     no child and no colleague, and his Rahat bar stays off.
--   * He reads his own payslips, and nobody else's.
--   * He writes to the office, and only to the office
--     (send_question_after_leaving()), reads its answers and writes back.
--     Questions he asked colleagues while he worked there stay behind.
--   * He opens his own Workspace files read-only: those he owned on his last
--     day, including those Rahat passed to a colleague the day after
--     (leaver_files.passed_documents). He cannot change, share, comment on or
--     delete them.
--   * On Thursday 19 November all of it ends. With the days set to 0 there
--     are none; set to 5, they run to Saturday 21 November.
--
-- How: my_leaving_days() gives the signed-in person's staff rows whose last
-- day has passed and whose days have not; the payslip rule, requests_i_see(),
-- request_side_of_me(), document_access() and file_readable() each gain a
-- branch for it, and documents_for_change(), the gate of every write to a
-- working document, now lets only the school's staff through. Of a file he
-- views he reads only the versions saved by the end of his last day, and no
-- comment or share; mark_request_done() and withdraw_request() name him in
-- the school's record as reply_to_request() does.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT: the deployed app sends a leaver to the
-- refusal page before any of these is read, and every function keeps its
-- arguments and its answers for everyone else.
--
-- Reverse: supabase/reverse/20261202230000_staff_last_days.sql.

set lock_timeout = '10s';

-- ─── §1 the last days ───────────────────────────────────────────────────────

-- The signed-in person's staff rows whose last day has passed and whose days
-- after it, the school's leaver_access_days (2 when it chose none), have not:
-- with Mr Khan's last day on Monday 16 November and two days, Tuesday 17 and
-- Wednesday 18 November. A person who is again on the school's staff is not
-- in their last days there.
create or replace function public.my_leaving_days()
returns table (staff_id uuid, school_id uuid, last_day date, until_on date)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  mine as (
    select st.id, st.school_id, st.left_on,
           st.left_on + coalesce(
             (select (ss.value #>> '{}')::integer from public.school_settings ss
               where ss.school_id = st.school_id and ss.key = 'leaver_access_days'),
             2) as until_on
      from public.staff st
     where st.user_id = (select auth.uid())
       and st.left_on is not null
  )
  select m.id, m.school_id, m.left_on, m.until_on
    from mine m, today t
   where m.left_on < t.d and m.until_on >= t.d
     and public.my_staff_id(m.school_id) is null;
$$;
revoke execute on function public.my_leaving_days() from public, anon;
grant execute on function public.my_leaving_days() to authenticated;
comment on function public.my_leaving_days() is
  'The signed-in person''s last days at a school: each staff row whose last day has passed and whose days after it (the school''s leaver_access_days, 2 by default) have not, unless they are on the school''s staff again. "Your time at the school" (the leaving plan, Part 9).';

-- ─── §2 his own payslips ────────────────────────────────────────────────────

drop policy payslips_own_or_accounts_read on public.payslips;
create policy payslips_own_or_accounts_read on public.payslips for select to authenticated
  using (
    staff_id in (select public.my_staff_ids())
    or staff_id in (select l.staff_id from public.my_leaving_days() l)
    or school_id in (select public.schools_i_pay())
  );

-- ─── §3 his questions to the office ─────────────────────────────────────────

-- A leaver's own questions to the office in his last days: asked by his staff
-- row, about no child and no Section, and first sent to the office. Those
-- asked of a colleague, a department or a family stay behind. Called only by
-- the functions below.
create or replace function public.leaver_office_requests() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id
    from public.requests r
    join public.my_leaving_days() l on l.staff_id = r.asker_staff_id and l.school_id = r.school_id
   where r.asker_kind = 'staff'
     and r.about_student_id is null and r.about_section_id is null
     and (select rr.kind from public.request_recipients rr
           where rr.request_id = r.id and rr.school_id = r.school_id
           order by rr.reached_at, rr.id
           limit 1) = 'office';
$$;
revoke execute on function public.leaver_office_requests() from public, anon, authenticated, service_role;
comment on function public.leaver_office_requests() is
  'The signed-in person''s own questions to the office in their last days at a school (my_leaving_days()): asked by their staff row, about no child or Section, and first sent to the office. Called only by requests_i_see() and request_side_of_me().';

-- 20261202200000's, and the leaver's own questions to the office.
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
      and public.family_window_open(sg.school_id, sg.student_id)
  ),
  depts as (
    select d.department_id, d.school_id from public.my_departments_today() d
  )
  select r.id from public.requests r
   where (r.asker_kind = 'staff' and (r.asker_staff_id, r.school_id) in (select me.id, me.school_id from me))
      or (r.asker_kind = 'family' and (r.asker_student_id, r.school_id) in (select kids.student_id, kids.school_id from kids))
  union
  select rr.request_id from public.request_recipients rr
   where rr.current
     and ((rr.kind = 'staff' and (rr.staff_id, rr.school_id) in (select me.id, me.school_id from me))
          or (rr.kind in ('office', 'department')
              and (rr.department_id, rr.school_id) in (select depts.department_id, depts.school_id from depts))
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)))
  union
  select l.id from public.leaver_office_requests() l(id);
$$;
comment on function public.requests_i_see() is
  'The requests the signed-in person is a side of today: their own as asker (staff until their last day, and in their last days after it their own questions to the office; any confirmed parent of an asking family while the family reads the child), and those whose current recipient is them, a department they are in today (the office''s are the Office department''s), or their family. The admin is a reader of every department (my_departments_today()), so sees every department''s; the principal sees no one else''s.';

-- 20261121180000's, and a leaver is the asker of his own questions to the
-- office in his last days, so he may write on them, mark them done or
-- withdraw them, and nothing a recipient does.
create or replace function public.request_side_of_me(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (r.asker_kind = 'staff' and r.asker_staff_id is not null
          and r.asker_staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
      or (r.asker_kind = 'family' and public.is_guardian_of(r.school_id, r.asker_student_id))
      or r.id in (select public.leaver_office_requests()) then 'asker'
    when exists (
      select 1 from public.request_recipients rr
       where rr.request_id = r.id and rr.school_id = r.school_id and rr.current
         and ((rr.kind = 'staff' and rr.staff_id is not null
               and rr.staff_id = public.my_staff_id(r.school_id) and public.is_school_staff(r.school_id))
              or (rr.kind in ('office', 'department')
                  and (rr.department_id, rr.school_id) in (select d.department_id, d.school_id from public.my_departments_today() d))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;

-- 20261202200000's, and a leaver in his last days writes under his own name.
create or replace function public.request_writer_name(s uuid, p_as text, p_student uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case p_as
    when 'staff' then (
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
        from public.staff st
       where st.id = coalesce(public.my_staff_id(s),
                              (select l.staff_id from public.my_leaving_days() l where l.school_id = s limit 1)))
    when 'family' then (
      select coalesce(nullif(btrim(g.full_name), ''), 'A parent')
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
       where g.user_id = (select auth.uid()) and sg.school_id = s and sg.student_id = p_student
         and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
         and not (sg.denied_at is not null and sg.denied_by = g.user_id)
         and public.family_window_open(sg.school_id, sg.student_id)
       order by sg.created_at
       limit 1)
  end;
$$;

-- A leaver in his last days asks the office a question: never about a child
-- or a Section, never of anyone else. The same key sends once, as
-- send_request()'s does. Returns the request and the office's name.
create or replace function public.send_question_after_leaving(
  p_school_id uuid, p_request_key uuid, p_title text, p_body text, p_drafted boolean default false
) returns table (request_id uuid, recipient_name text, recipient_label text)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_me uuid;
  v_name text;
  v_existing public.requests%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_office uuid;
  v_id uuid := gen_random_uuid();
begin
  select l.staff_id into v_me from public.my_leaving_days() l where l.school_id = p_school_id limit 1;
  if v_me is null then
    raise exception 'only someone in their last days at the school writes to its office this way'
      using errcode = 'insufficient_privilege', hint = 'request_not_leaver';
  end if;
  v_name := public.request_writer_name(p_school_id, 'staff', null);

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

  if char_length(v_title) not between 1 and 120 then
    raise exception 'a request needs a title of up to 120 characters' using errcode = 'check_violation', hint = 'request_title';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'a message holds 1 to 2000 characters' using errcode = 'check_violation', hint = 'request_body';
  end if;
  select o.id into v_office from public.departments o where o.school_id = p_school_id and o.built_in_key = 'office';
  if v_office is null or not exists (select 1 from public.request_office_today(p_school_id)) then
    raise exception 'nobody is there to answer it today' using errcode = 'check_violation', hint = 'request_nobody';
  end if;

  insert into public.requests (
    id, school_id, request_key, asker_kind, asker_staff_id, asker_student_id, sent_by, asker_name,
    kind, title, about_student_id, about_section_id, about_on, closes_by, needed_by, sent_on, expires_on
  ) values (
    v_id, p_school_id, p_request_key, 'staff', v_me, null, (select auth.uid()), v_name,
    'question', v_title, null, null, null, null, null, v_today, v_today + 7
  );
  insert into public.request_recipients (
    request_id, school_id, kind, staff_id, student_id, via, via_section_id, via_teaching_group_id, name, label, department_id
  ) values (
    v_id, p_school_id, 'office', null, null, 'office', null, null, 'The office', null, v_office
  );
  insert into public.request_messages (
    request_id, school_id, side, author_user_id, author_staff_id, author_name, body, drafted, message_key
  ) values (
    v_id, p_school_id, 'asker', (select auth.uid()), v_me, v_name, v_body, coalesce(p_drafted, false), p_request_key
  );
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, v_me, 'request', v_id, 'request.sent',
          jsonb_build_object('to', 'office', 'via', 'office', 'kind', 'question', 'drafted', coalesce(p_drafted, false), 'after_leaving', true));

  return query select v_id, 'The office'::text, null::text;
end;
$$;
revoke execute on function public.send_question_after_leaving(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.send_question_after_leaving(uuid, uuid, text, text, boolean) to authenticated;
comment on function public.send_question_after_leaving(uuid, uuid, text, text, boolean) is
  'In their last days at a school (my_leaving_days()), the signed-in person asks its office a question, about no child or Section; nobody else. The same key sends once. Returns the request and "The office". The leaving plan, Part 9.';

-- 20261121180000's reply: a leaver writing on his own question to the office
-- writes as his staff row, which my_staff_id() no longer gives.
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
    v_me := coalesce(public.my_staff_id(v_req.school_id), case when v_side = 'asker' then v_req.asker_staff_id end);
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
           claimed_by = case when rr.kind in ('office', 'department') and rr.claimed_by is null then v_me else rr.claimed_by end,
           claimed_at = case when rr.kind in ('office', 'department') and rr.claimed_by is null then now() else rr.claimed_at end
     where rr.id = v_rr.id;
  end if;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, v_me, 'request', p_request_id, 'request.replied',
          jsonb_build_object('side', v_side, 'drafted', coalesce(p_drafted, false)));

  return v_id;
end;
$$;
comment on function public.reply_to_request(uuid, uuid, text, text, boolean) is
  'The signed-in person writes on an open request they are a side of: the asker (or any parent of an asking family, or a leaver on their own question to the office in their last days), or the current recipient (that member of staff, anyone in the department it reached, the office''s included, any parent of the family). A department''s first answer takes it for its writer if nobody had. The same key writes once. Moves its expiry to seven days on, or the needed-by day if later.';

-- 20261110150000's, and the school's record of a question marked done or
-- withdrawn names its leaver, as reply_to_request() does: a leaver in his
-- last days has no my_staff_id(), so the asker's staff row stands in.
create or replace function public.mark_request_done(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
  v_side text := public.request_side_of_me(p_request_id);
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or v_side is null then
    raise exception 'you are not a side of that request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  update public.requests
     set state = 'done', closed_at = now(), closed_by = (select auth.uid()), closed_side = v_side
   where id = p_request_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id,
          coalesce(public.my_staff_id(v_req.school_id), case when v_side = 'asker' then v_req.asker_staff_id end),
          'request', p_request_id, 'request.done', jsonb_build_object('side', v_side));
end;
$$;
revoke execute on function public.mark_request_done(uuid) from public, anon;
grant execute on function public.mark_request_done(uuid) to authenticated;
comment on function public.mark_request_done(uuid) is
  'Either side of an open request marks it done, which closes it (decision 21). A leaver in their last days marks their own question to the office done, and the record names them.';

create or replace function public.withdraw_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests%rowtype;
begin
  select r.* into v_req from public.requests r where r.id = p_request_id;
  if not found or public.request_side_of_me(p_request_id) is distinct from 'asker' then
    raise exception 'only its asker withdraws a request' using errcode = 'insufficient_privilege', hint = 'request_not_yours';
  end if;
  if v_req.state <> 'open' then
    raise exception 'that request is closed' using errcode = 'check_violation', hint = 'request_closed';
  end if;
  update public.requests
     set state = 'withdrawn', closed_at = now(), closed_by = (select auth.uid()), closed_side = 'asker'
   where id = p_request_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_req.school_id, coalesce(public.my_staff_id(v_req.school_id), v_req.asker_staff_id),
          'request', p_request_id, 'request.withdrawn', '{}'::jsonb);
end;
$$;
revoke execute on function public.withdraw_request(uuid) from public, anon;
grant execute on function public.withdraw_request(uuid) to authenticated;
comment on function public.withdraw_request(uuid) is
  'The asking side withdraws an open request, which closes it. Its words are kept. A leaver in their last days withdraws their own question to the office, and the record names them.';

-- ─── §4 his own files, read-only ────────────────────────────────────────────

-- 20261103140000's, and in his last days a leaver views the working documents
-- and uploads he owned on his last day: those still his, and those Rahat
-- passed to a colleague the day after (leaver_files.passed_documents). Not
-- those in the Deleted list, none made for a child (student_id, such as a
-- transfer certificate draft for Aarav: he sees no child), and none merely
-- shared with him.
create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_school_staff(d.school_id) then coalesce(
      case
        when d.owner_id = (select auth.uid()) then 'own'
        else (select sh.access from public.document_shares sh
               where sh.document_id = d.id and sh.user_id = (select auth.uid()))
      end,
      (select 'view' from public.document_issue_requests r
        where r.document_id = d.id and public.documents_may_issue(r.school_id, r.student_id)
        limit 1)
    )
    when d.deleted_at is null and d.student_id is null and exists (
      select 1 from public.my_leaving_days() l
       where l.school_id = d.school_id
         and (d.owner_id = (select auth.uid())
              or exists (select 1 from public.leaver_files lf
                          where lf.school_id = l.school_id and lf.staff_id = l.staff_id
                            and d.id = any (lf.passed_documents)))
    ) then 'view'
  end
  from public.workspace_documents d
  where d.id = p_document;
$$;
comment on function public.document_access(uuid) is
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. While they are current staff of its school: by owning it or its being shared with them; whoever may issue a document sent to be issued may view it. In their last days after leaving (my_leaving_days()): view, for what they owned on their last day, passed on since or not, unless it is in the Deleted list or was made for a child.';

-- 20261101200000's, and of a file he may view a leaver reads only the
-- versions saved by the end of his last day: not what Mrs Sharma saves after
-- the plans passed to her, nor any comment or share, which name colleagues.
drop policy document_versions_read on public.document_versions;
create policy document_versions_read on public.document_versions for select to authenticated
  using (public.document_access(document_id) is not null
         and (public.is_school_staff(school_id)
              or saved_at < (select min(l.last_day + 1)::timestamp at time zone 'Asia/Kolkata'
                               from public.my_leaving_days() l where l.school_id = document_versions.school_id)));
drop policy document_shares_read on public.document_shares;
create policy document_shares_read on public.document_shares for select to authenticated
  using (public.document_access(document_id) is not null and public.is_school_staff(school_id));
drop policy document_comments_read on public.document_comments;
create policy document_comments_read on public.document_comments for select to authenticated
  using (public.document_access(document_id) is not null and public.is_school_staff(school_id));

-- 20261111060000's, and only the school's staff change a working document: a
-- leaver views his own files and does nothing else to them.
create or replace function public.documents_for_change(p_document uuid, p_need text) returns public.workspace_documents
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype;
  v_access text := public.document_access(p_document);
begin
  select d.* into v from public.workspace_documents d where d.id = p_document;
  if v.id is null or v_access is null then
    raise exception 'no such document in your Workspace'
      using errcode = 'insufficient_privilege', hint = 'documents_not_found';
  end if;
  if not public.is_school_staff(v.school_id) then
    raise exception 'after your last day you may only read your files'
      using errcode = 'insufficient_privilege', hint = 'documents_no_access';
  end if;
  if (p_need = 'own' and v_access <> 'own') or (p_need = 'edit' and v_access = 'view') then
    raise exception 'you may not do this to this document'
      using errcode = 'insufficient_privilege', hint = 'documents_no_access';
  end if;
  if v.deleted_at is not null and p_need <> 'deleted' then
    raise exception 'this document is in the Deleted list'
      using errcode = 'check_violation', hint = 'documents_deleted';
  end if;
  if p_need = 'edit' and exists (
    select 1 from public.document_issue_requests r where r.document_id = v.id and r.closed_at is null
  ) then
    raise exception 'this document is waiting to be issued; take it back to change it'
      using errcode = 'check_violation', hint = 'documents_waiting';
  end if;
  if p_need = 'edit' and exists (
    select 1 from public.document_signings g join public.issued_documents i on i.id = g.issue_id
     where i.source_document_id = v.id and g.completed_at is null and g.withdrawn_at is null
  ) then
    raise exception 'this document is collecting signatures; withdraw that signing to change it'
      using errcode = 'check_violation', hint = 'documents_signing';
  end if;
  return v;
end;
$$;
comment on function public.documents_for_change(uuid, text) is
  'The working document, if the signed-in person may: own (the owner), edit (owner or editor, and not while it waits to be issued or an issue made from it collects signatures), view (anyone it is shared with), deleted (the owner, in the Deleted list too). Only the school''s staff: a leaver in their last days views their files and changes nothing. Called only by the documents functions.';

-- 20261112200000's, and in his last days a leaver reads the upload or the
-- pictures of a document he may view (document_access() above), and no other
-- file: not even his own uploads elsewhere, which may be a child's, and no
-- picture a colleague added after his last day.
create or replace function public.file_readable(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.files f
     where f.id = p_file and f.erasing_since is null
       and (
         (public.is_school_staff(f.school_id) and (
           f.uploaded_by = (select auth.uid())
           or exists (select 1 from public.workspace_documents d
                       where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.document_layouts l
                       where l.example_file_id = f.id and public.is_admin(l.school_id))
           or exists (select 1 from public.document_settings ds where ds.logo_file_id = f.id)
           or exists (select 1 from public.issued_documents i
                       where i.pdf_file_id = f.id and public.issued_document_readable(i.id))
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null)
           or exists (select 1 from public.deck_pictures p
                        join public.document_settings ds on ds.slides_template_id = p.document_id
                       where p.file_id = f.id)
         ))
         or (exists (select 1 from public.my_leaving_days() l where l.school_id = f.school_id) and (
           exists (select 1 from public.workspace_documents d
                    where d.file_id = f.id and public.document_access(d.id) is not null)
           or exists (select 1 from public.deck_pictures p
                       where p.file_id = f.id and public.document_access(p.document_id) is not null
                         and p.added_at < (select min(l.last_day + 1)::timestamp at time zone 'Asia/Kolkata'
                                             from public.my_leaving_days() l where l.school_id = f.school_id))
         ))
       )
  );
$$;
comment on function public.file_readable(uuid) is
  'Whether the signed-in person may read a file. A member of staff: their own upload, an upload or original in a document they may open, an example card (the admin), the school''s logo, the PDF of an issued document they may read, a picture of a presentation they may open, or a picture of the school''s slide template. In their last days after leaving: the upload of a document of theirs they may view, or a picture added to it by the end of their last day, nothing else. Parents read their child''s PDFs through parent_child_documents().';
