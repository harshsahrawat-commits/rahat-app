-- Send to be issued (the documents' core, pull request 10, part b; mock-up
-- https://claude.ai/artifact/WTtkEQLemC2prGiL4zw9bZ, picture 5): a member of
-- staff who may not issue sends a Rahat document to whoever may (the
-- principal for the child, and the school's admin). It reaches them under
-- "Waiting for you"; they issue it, or send it back with a note. While it
-- waits it stays exactly as sent: nobody can change it until the sender (or
-- the document's owner) takes it back (the owner's answer of 3 November
-- 2026, "No, it waits as sent").
--
-- WHY THIS EXISTS. issue_requests (20261101200000_documents_core.sql) is a
-- Section's report cards sent to the principal, one open request per Section
-- and kind, for pull request 11. A single document is a different request:
-- it names the document, its kind, its child and the sender's note, and it
-- ends in one of three ways (issued, sent back with a reply, taken back). So
-- it gets its own table, document_issue_requests, and four functions:
--   send_document_to_be_issued()   the sender, with edit access;
--   take_back_issue_request()      the sender or the document's owner;
--   send_back_issue_request()      whoever may issue it, with a reply;
--   issue_requests_waiting()       the open requests the person may issue.
-- And four existing functions change:
--   document_access()      whoever may issue a sent document may view it, so
--                          they can read it and issue it (start_issue()
--                          already asks that the issuer can open the source);
--   documents_for_change() refuses to edit a document while it waits (hint
--                          documents_waiting), which stops the lock, saving
--                          and renaming;
--   delete_document()      takes back an open request as it deletes;
--   finish_issue()         closes the open request as issued once the PDF is
--                          filed, so a failed print leaves it waiting.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new table nobody reads yet, four new
-- functions nobody calls yet, and four functions that behave as before while
-- the new table is empty: the extra access, the refusal and the closing all
-- need a request, and only the new screens make one.
--
-- REVERSE: supabase/reverse/20261103140000_documents_send_to_be_issued.sql.

set lock_timeout = '10s';

-- ─── the requests ───────────────────────────────────────────────────────────

create table public.document_issue_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  document_id uuid not null,
  -- What the sender asks for: the kind (never a report card, which a Section
  -- sends through issue_requests), the child and the title it is issued with.
  kind text not null,
  student_id uuid,
  title text not null,
  note text,
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now(),
  -- How it ended: issued (the issue it became), sent back (with the issuer's
  -- reply) or taken back by the sender or the owner. Open while closed_at is
  -- empty.
  closed_at timestamptz,
  closed_by uuid references auth.users(id) on delete set null,
  outcome text,
  reply text,
  issued_document_id uuid,
  foreign key (document_id, school_id) references public.workspace_documents (id, school_id) on delete cascade,
  constraint document_issue_requests_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id) on delete set null (student_id),
  foreign key (issued_document_id, school_id) references public.issued_documents (id, school_id),
  constraint document_issue_requests_kind_check
    check (public.documents_kind_code(kind) is not null and kind <> 'report_card'),
  constraint document_issue_requests_title_check check (title = btrim(title) and char_length(title) between 1 and 200),
  constraint document_issue_requests_note_check check (note is null or (note = btrim(note) and char_length(note) between 1 and 1000)),
  constraint document_issue_requests_reply_check check (reply is null or (reply = btrim(reply) and char_length(reply) between 1 and 1000)),
  constraint document_issue_requests_outcome_check check (outcome in ('issued', 'sent_back', 'taken_back')),
  constraint document_issue_requests_closed_check check (
    (closed_at is null) = (outcome is null)
    and (coalesce(outcome = 'sent_back', false) = (reply is not null))
    and (coalesce(outcome = 'issued', false) = (issued_document_id is not null))
  )
);
comment on table public.document_issue_requests is
  '"Send to be issued" (the documents'' core, pull request 10, part b): one Rahat document sent by a member of staff who may not issue it to whoever may (documents_may_issue). Open until it is issued (finish_issue()), sent back with a reply, or taken back. One open request per document; while it is open nobody changes the document. Read by its sender, by whoever may issue it, and by the document''s owner and editors. Written only through the documents functions.';
alter table public.document_issue_requests enable row level security;
create unique index document_issue_requests_one_open on public.document_issue_requests (document_id) where closed_at is null;
create index document_issue_requests_school_open_idx on public.document_issue_requests (school_id) where closed_at is null;
create index document_issue_requests_sender_idx on public.document_issue_requests (sent_by, school_id);

-- ─── who may open a sent document ───────────────────────────────────────────

-- As 20261101200000 made it, and one more: whoever may issue a document that
-- was sent to be issued may view it (open, sent back or issued), so they can
-- read what was sent and issue it, and still see it after.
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
revoke execute on function public.document_access(uuid) from public, anon;
grant execute on function public.document_access(uuid) to authenticated;
comment on function public.document_access(uuid) is
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. Only while they are current staff of its school. Whoever may issue a document sent to be issued may view it.';

grant select on public.document_issue_requests to authenticated;
create policy document_issue_requests_read on public.document_issue_requests for select to authenticated
  using (
    public.is_school_staff(school_id)
    and (sent_by = (select auth.uid())
         or public.documents_may_issue(school_id, student_id)
         or public.document_access(document_id) in ('own', 'edit'))
  );

-- ─── a document that waits is not changed ───────────────────────────────────

-- As 20261101200000 made it, and one more refusal: while the document waits
-- to be issued, nobody edits it (the lock, saving, renaming), so whoever
-- issues it reads exactly what was sent.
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
  return v;
end;
$$;
revoke execute on function public.documents_for_change(uuid, text) from public, anon, authenticated, service_role;
comment on function public.documents_for_change(uuid, text) is
  'The working document, if the signed-in person may: own (the owner), edit (owner or editor, and not while it waits to be issued), view (anyone it is shared with), deleted (the owner, in the Deleted list too). Called only by the documents functions.';

-- As 20261101200000 made it, and deleting a document that waits takes it back.
create or replace function public.delete_document(p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'own');
begin
  update public.document_issue_requests r
     set closed_at = now(), closed_by = (select auth.uid()), outcome = 'taken_back'
   where r.document_id = v.id and r.closed_at is null;
  update public.workspace_documents d
     set deleted_at = now(), deleted_by = (select auth.uid()), locked_by = null, locked_until = null
   where d.id = v.id;
end;
$$;
revoke execute on function public.delete_document(uuid) from public, anon;
grant execute on function public.delete_document(uuid) to authenticated;
comment on function public.delete_document(uuid) is
  'The owner deletes a document: it goes to the Deleted list for 30 days, for the people it was shared with too. A request to issue it is taken back.';

-- ─── sending, taking back, sending back ─────────────────────────────────────

-- The sender: anyone who may edit the document, while nobody else is editing
-- it. The kind and the child follow the rules Issue keeps (start_issue()): a
-- certificate is about a child, a circular is the school's. A document made
-- for a child is sent for that child.
create or replace function public.send_document_to_be_issued(
  p_document uuid, p_kind text, p_student uuid, p_title text, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
  v_student uuid;
  v_id uuid;
begin
  if v.kind <> 'document' or v.is_template then
    raise exception 'only a Rahat document, not an upload or a template, is sent to be issued'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if v.student_id is not null and p_student is not null and p_student <> v.student_id then
    raise exception 'this document was made for another child'
      using errcode = 'check_violation', hint = 'documents_issue_child';
  end if;
  v_student := coalesce(v.student_id, p_student);
  if p_kind is null or p_kind = 'report_card' or public.documents_kind_code(p_kind) is null
     or (p_kind = 'certificate' and v_student is null)
     or (p_kind = 'circular' and v_student is not null) then
    raise exception 'a certificate is about a child, a circular is the school''s, the others either'
      using errcode = 'check_violation', hint = 'documents_issue_kind';
  end if;
  if v_student is not null and not exists (
    select 1 from public.students st where st.id = v_student and st.school_id = v.school_id
  ) then
    raise exception 'that child is not this school''s'
      using errcode = 'check_violation', hint = 'documents_issue_child';
  end if;
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) > 1000 then
    raise exception 'a note is up to 1,000 characters'
      using errcode = 'check_violation', hint = 'documents_issue_note';
  end if;
  if v.version_no = 0 then
    raise exception 'this document has nothing on it yet'
      using errcode = 'check_violation', hint = 'documents_issue_empty';
  end if;
  if v.locked_by is not null and v.locked_by <> (select auth.uid()) and v.locked_until > now() then
    raise exception 'someone else is editing this document'
      using errcode = 'lock_not_available', hint = 'documents_locked';
  end if;
  insert into public.document_issue_requests (school_id, document_id, kind, student_id, title, note, sent_by)
  values (v.school_id, v.id, p_kind, v_student, btrim(p_title), nullif(btrim(coalesce(p_note, '')), ''), (select auth.uid()))
  returning id into v_id;
  -- The sender's turn to edit ends: it waits as sent.
  update public.workspace_documents d set locked_by = null, locked_until = null where d.id = v.id;
  return v_id;
end;
$$;
revoke execute on function public.send_document_to_be_issued(uuid, text, uuid, text, text) from public, anon;
grant execute on function public.send_document_to_be_issued(uuid, text, uuid, text, text) to authenticated;
comment on function public.send_document_to_be_issued(uuid, text, uuid, text, text) is
  '"Send to be issued": a member of staff who may edit a Rahat document sends it to whoever may issue it, with its kind, child, title and a note. Refused while it already waits (documents_waiting) or someone else is editing it (documents_locked). It then waits as sent. Returns the request''s id.';

create or replace function public.take_back_issue_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.document_issue_requests%rowtype;
begin
  select * into r from public.document_issue_requests x where x.id = p_request and x.closed_at is null;
  -- coalesce: someone the document is not shared with has no access (null),
  -- and a null test would let them through.
  if r.id is null or not public.is_school_staff(r.school_id) or not coalesce(
    r.sent_by = (select auth.uid()) or public.document_access(r.document_id) = 'own', false
  ) then
    raise exception 'no such request waiting for you to take back'
      using errcode = 'insufficient_privilege', hint = 'documents_request_gone';
  end if;
  update public.document_issue_requests x
     set closed_at = now(), closed_by = (select auth.uid()), outcome = 'taken_back'
   where x.id = r.id;
end;
$$;
revoke execute on function public.take_back_issue_request(uuid) from public, anon;
grant execute on function public.take_back_issue_request(uuid) to authenticated;
comment on function public.take_back_issue_request(uuid) is
  'Take it back: the sender, or the document''s owner, closes a request that is still waiting, so the document can be changed again.';

create or replace function public.send_back_issue_request(p_request uuid, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.document_issue_requests%rowtype;
begin
  select * into r from public.document_issue_requests x where x.id = p_request and x.closed_at is null;
  if r.id is null or not coalesce(public.documents_may_issue(r.school_id, r.student_id), false) then
    raise exception 'no such request waiting for you to issue'
      using errcode = 'insufficient_privilege', hint = 'documents_request_gone';
  end if;
  if p_reply is null or btrim(p_reply) = '' or char_length(btrim(p_reply)) > 1000 then
    raise exception 'say what to change, in up to 1,000 characters'
      using errcode = 'check_violation', hint = 'documents_issue_reply';
  end if;
  update public.document_issue_requests x
     set closed_at = now(), closed_by = (select auth.uid()), outcome = 'sent_back', reply = btrim(p_reply)
   where x.id = r.id;
end;
$$;
revoke execute on function public.send_back_issue_request(uuid, text) from public, anon;
grant execute on function public.send_back_issue_request(uuid, text) to authenticated;
comment on function public.send_back_issue_request(uuid, text) is
  'Send back: whoever may issue a waiting document returns it to its sender with a note saying what to change. The document can then be changed again.';

-- The open requests the signed-in person may issue, other than their own,
-- for their "Waiting for you": the oldest first.
create or replace function public.issue_requests_waiting(p_school_id uuid)
returns table (id uuid, document_id uuid, kind text, student_id uuid, title text, note text, sent_by uuid, sent_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.document_id, r.kind, r.student_id, r.title, r.note, r.sent_by, r.sent_at
    from public.document_issue_requests r
   where r.school_id = p_school_id and r.closed_at is null
     and r.sent_by is distinct from (select auth.uid())
     and public.documents_may_issue(r.school_id, r.student_id)
   order by r.sent_at;
$$;
revoke execute on function public.issue_requests_waiting(uuid) from public, anon;
grant execute on function public.issue_requests_waiting(uuid) to authenticated;
comment on function public.issue_requests_waiting(uuid) is
  'The documents sent to be issued that the signed-in person may issue (the admin, or whoever holds reports.issue for the child or the school), other than the ones they sent, the oldest first. Empty for anyone else.';

-- ─── issued: the request closes once the PDF is filed ───────────────────────

-- As 20261101200000 made it, and then the document's open request, if any,
-- closes as issued by whoever issued it. A print that fails leaves the
-- request waiting, as the document does.
create or replace function public.finish_issue(p_issue uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.issued_documents i set pdf_file_id = p_file, printed_at = now()
   where i.id = p_issue and i.pdf_file_id is null
     and exists (select 1 from public.files f where f.id = p_file and f.school_id = i.school_id
                  and f.content_type = 'application/pdf');
  if not found then
    raise exception 'this issue is already printed, or the file is not this school''s PDF'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  update public.document_issue_requests r
     set closed_at = now(), closed_by = i.issued_by, outcome = 'issued', issued_document_id = i.id
    from public.issued_documents i
   where i.id = p_issue and i.source_document_id is not null
     and r.document_id = i.source_document_id and r.school_id = i.school_id and r.closed_at is null;
end;
$$;
revoke execute on function public.finish_issue(uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_issue(uuid, uuid) to service_role;
comment on function public.finish_issue(uuid, uuid) is
  'Issue, part two, for Rahat''s server: files the PDF printed once with the number and code; it never changes after. A request to issue its document closes as issued. The service role only.';
