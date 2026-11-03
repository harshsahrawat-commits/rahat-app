-- Reverse of migration 20261103140000_documents_send_to_be_issued.sql:
-- removes "Send to be issued" (the document_issue_requests table and its four
-- functions) and puts document_access(), documents_for_change(),
-- delete_document() and finish_issue() back as
-- 20261101200000_documents_core.sql made them.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every request to issue a document, open or closed, with the
-- senders' notes and the issuers' replies. The documents themselves stay, and
-- one that was waiting can be changed again. Issued documents are not
-- touched.

set lock_timeout = '10s';

-- The functions first: the old bodies no longer read the table.

create or replace function public.document_access(p_document uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when d.owner_id = (select auth.uid()) then 'own'
    else (select sh.access from public.document_shares sh
           where sh.document_id = d.id and sh.user_id = (select auth.uid()))
  end
  from public.workspace_documents d
  where d.id = p_document and public.is_school_staff(d.school_id);
$$;
revoke execute on function public.document_access(uuid) from public, anon;
grant execute on function public.document_access(uuid) to authenticated;
comment on function public.document_access(uuid) is
  'What the signed-in person may do with a working document: own, edit, view, or empty for nothing. Only while they are current staff of its school.';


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
  return v;
end;
$$;
revoke execute on function public.documents_for_change(uuid, text) from public, anon, authenticated, service_role;
comment on function public.documents_for_change(uuid, text) is
  'The working document, if the signed-in person may: own (the owner), edit (owner or editor), view (anyone it is shared with), deleted (the owner, in the Deleted list too). Called only by the documents functions.';


create or replace function public.delete_document(p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'own');
begin
  update public.workspace_documents d
     set deleted_at = now(), deleted_by = (select auth.uid()), locked_by = null, locked_until = null
   where d.id = v.id;
end;
$$;
revoke execute on function public.delete_document(uuid) from public, anon;
grant execute on function public.delete_document(uuid) to authenticated;
comment on function public.delete_document(uuid) is
  'The owner deletes a document: it goes to the Deleted list for 30 days, for the people it was shared with too.';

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
end;
$$;
revoke execute on function public.finish_issue(uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_issue(uuid, uuid) to service_role;
comment on function public.finish_issue(uuid, uuid) is
  'Issue, part two, for Rahat''s server: files the PDF printed once with the number and code; it never changes after. The service role only.';

drop function if exists public.issue_requests_waiting(uuid);
drop function if exists public.send_back_issue_request(uuid, text);
drop function if exists public.take_back_issue_request(uuid);
drop function if exists public.send_document_to_be_issued(uuid, text, uuid, text, text);

drop table if exists public.document_issue_requests;
