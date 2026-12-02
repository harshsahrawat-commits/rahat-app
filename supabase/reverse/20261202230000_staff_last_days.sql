-- Reverse of 20261202230000_staff_last_days.sql: a member of staff loses
-- everything at the school the day after her last day again. The payslip rule,
-- requests_i_see(), request_side_of_me(), request_writer_name(),
-- reply_to_request(), mark_request_done(), withdraw_request(),
-- document_access(), documents_for_change(), file_readable() and the read
-- rules of document versions, shares and comments go back to the versions
-- before it, and its three new
-- functions are dropped. Questions a leaver sent the office stay, read by the
-- office as before.

set lock_timeout = '10s';

drop policy payslips_own_or_accounts_read on public.payslips;
create policy payslips_own_or_accounts_read on public.payslips for select to authenticated
  using (
    staff_id in (select public.my_staff_ids())
    or school_id in (select public.schools_i_pay())
  );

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
          or (rr.kind = 'family' and (rr.student_id, rr.school_id) in (select kids.student_id, kids.school_id from kids)));
$$;

comment on function public.requests_i_see() is
  'The requests the signed-in person is a side of today: their own as asker (staff until their last day; any confirmed parent of an asking family), and those whose current recipient is them, a department they are in today (the office''s are the Office department''s), or their family. The admin is a reader of every department (my_departments_today()), so sees every department''s; the principal sees no one else''s.';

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
              or (rr.kind in ('office', 'department')
                  and (rr.department_id, rr.school_id) in (select d.department_id, d.school_id from public.my_departments_today() d))
              or (rr.kind = 'family' and public.is_guardian_of(r.school_id, rr.student_id)))
    ) then 'recipient'
  end
  from public.requests r
  where r.id = p_request_id;
$$;

create or replace function public.request_writer_name(s uuid, p_as text, p_student uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case p_as
    when 'staff' then (
      select coalesce(nullif(btrim(st.full_name), ''), 'A member of staff')
        from public.staff st where st.id = public.my_staff_id(s))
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
  'The signed-in person writes on an open request they are a side of: the asker (or any parent of an asking family), or the current recipient (that member of staff, anyone in the department it reached, the office''s included, any parent of the family). A department''s first answer takes it for its writer if nobody had. The same key writes once. Moves its expiry to seven days on, or the needed-by day if later.';

create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    case
      when d.owner_id = (select auth.uid()) then 'own'
      else (select sh.access from public.document_shares sh
             where sh.document_id = d.id and sh.user_id = (select auth.uid()))
    end,
    (select 'view' from public.document_issue_requests r
      where r.document_id = d.id and public.documents_may_issue(r.school_id, r.student_id)
      limit 1)
  )
  from public.workspace_documents d
  where d.id = p_document and public.is_school_staff(d.school_id);
$$;

comment on function public.document_access(uuid) is
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. Only while they are current staff of its school. Whoever may issue a document sent to be issued may view it.';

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
  'The working document, if the signed-in person may: own (the owner), edit (owner or editor, and not while it waits to be issued or an issue made from it collects signatures), view (anyone it is shared with), deleted (the owner, in the Deleted list too). Called only by the documents functions.';

create or replace function public.file_readable(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.files f
     where f.id = p_file and public.is_school_staff(f.school_id) and f.erasing_since is null
       and (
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
       )
  );
$$;

comment on function public.file_readable(uuid) is
  'Whether the signed-in member of staff may read a file: their own upload, an upload or original in a document they may open, an example card (the admin), the school''s logo, the PDF of an issued document they may read, a picture of a presentation they may open, or a picture of the school''s slide template. Parents read their child''s PDFs through parent_child_documents().';

-- The document versions, shares and comments read as in 20261101200000.
drop policy document_versions_read on public.document_versions;
create policy document_versions_read on public.document_versions for select to authenticated
  using (public.document_access(document_id) is not null);
drop policy document_shares_read on public.document_shares;
create policy document_shares_read on public.document_shares for select to authenticated
  using (public.document_access(document_id) is not null);
drop policy document_comments_read on public.document_comments;
create policy document_comments_read on public.document_comments for select to authenticated
  using (public.document_access(document_id) is not null);

-- mark_request_done() and withdraw_request() as in 20261110150000.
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
  values (v_req.school_id, public.my_staff_id(v_req.school_id), 'request', p_request_id, 'request.done',
          jsonb_build_object('side', v_side));
end;
$$;
revoke execute on function public.mark_request_done(uuid) from public, anon;
grant execute on function public.mark_request_done(uuid) to authenticated;
comment on function public.mark_request_done(uuid) is
  'Either side of an open request marks it done, which closes it (decision 21).';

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
  values (v_req.school_id, public.my_staff_id(v_req.school_id), 'request', p_request_id, 'request.withdrawn', '{}'::jsonb);
end;
$$;
revoke execute on function public.withdraw_request(uuid) from public, anon;
grant execute on function public.withdraw_request(uuid) to authenticated;
comment on function public.withdraw_request(uuid) is
  'The asking side withdraws an open request, which closes it. Its words are kept.';


drop function public.send_question_after_leaving(uuid, uuid, text, text, boolean);
drop function public.leaver_office_requests();
drop function public.my_leaving_days();
