-- Reverse of migration 20261111060000_signing_documents.sql: drops the
-- signing records and what a notice carries, with their functions, and puts
-- back verify_document() and documents_file_in_use() as 20261101200000 made
-- them and documents_for_change() as 20261103140000 made it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every signing, signer, signature, code, signed copy,
-- signature image record, notice attachment, template copy record and file
-- given to a notice. An issue whose signing never completed stays unprinted
-- (it never checks as valid, as a failed printing does); one whose signing
-- completed keeps its PDF, which carries its signatures and certificate page.
-- The files and the Workspace copies of templates stay, as the files'
-- rows are never deleted and the copies are their owners' documents; an
-- upload nothing else refers to is then erased by the clock after its 30
-- days. The events ledger keeps its lines, as it is append-only.

set lock_timeout = '10s';

drop trigger notice_done_waits on public.notice_recipients;
drop function public.notice_done_waits();

-- As 20261103140000 made it.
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

-- As 20261101200000 made it.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings or an issued document refers to the file. Called only by the documents functions.';

-- As 20261101200000 made it.
drop function public.verify_document(text);
create function public.verify_document(p_code text)
returns table (school_name text, kind text, number text, issued_on date, status text, replaced_by text)
language sql stable security definer set search_path = '' as $$
  select sch.name, i.kind, i.number, i.issued_on,
         case when nxt.id is null then 'valid' else 'replaced' end,
         nxt.number
  from public.issued_documents i
  join public.schools sch on sch.id = i.school_id
  left join public.issued_documents nxt on nxt.replaces_id = i.id and nxt.pdf_file_id is not null
  where p_code is not null and char_length(p_code) between 8 and 64
    and i.verification_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
    and i.pdf_file_id is not null;
$$;
revoke execute on function public.verify_document(text) from public, anon, authenticated;
grant execute on function public.verify_document(text) to service_role;
comment on function public.verify_document(text) is
  'The public verification page: for a code from an issued document''s QR, the school''s name, the kind, the number, the date, and valid or replaced (with the number that replaced it). Nothing about a child. Answers nothing until the printing is done. For Rahat''s server (the service role) alone, which serves the public page.';

drop function public.signing_certificate(uuid, uuid);
drop function public.notice_files_given(uuid);
drop function public.child_signed_copies(uuid);
drop function public.family_notice_items();
drop function public.my_signature_image(uuid);
drop function public.signing_page(uuid);
drop function public.signings_waiting_for_me(uuid);
drop function public.give_notice_file(uuid, uuid, uuid);
drop function public.send_notice_carrying(uuid, uuid, text, uuid[], text, text, date, integer, boolean, boolean, uuid, smallint, uuid, text);
drop function public.complete_signed_copy(uuid, uuid);
drop function public.complete_signing(uuid, uuid);
drop function public.record_signature(uuid, text, text, text, text, text, uuid, uuid);
drop function public.signing_code_check(uuid, uuid, uuid, text);
drop function public.signing_code_make(uuid, uuid, uuid, uuid, text);
drop function public.start_signed_copy(uuid, uuid);
drop function public.tap_to_complete(uuid);
drop function public.withdraw_signing(uuid);
drop function public.signing_printed(uuid, uuid, jsonb);
drop function public.send_for_signing(uuid, jsonb, text, boolean);
drop function public.record_family_upload(uuid, uuid, text, text);
drop function public.save_signature_image(uuid, uuid);
drop function public.signing_file_fresh(uuid, uuid);

drop table public.notice_files;
drop table public.notice_copies;
drop table public.notice_attachments;
drop table public.document_signatures;
drop table public.signing_codes;
drop table public.signed_copies;
drop table public.document_signers;
drop table public.document_signings;
drop table public.signature_images;

drop function public.notice_reaches_me(uuid);
drop function public.signed_copy_readable(uuid);
drop function public.signing_reaches_me(uuid);
drop function public.notice_files_guard();
drop function public.notice_attachments_guard();
drop function public.document_signatures_guard();
drop function public.signed_copies_guard();
drop function public.document_signers_guard();
drop function public.document_signings_guard();
drop function public.signing_server_pdf(uuid, uuid);
drop function public.signing_guardian_of(uuid, uuid, uuid);
drop function public.signing_staff_today(uuid, uuid);

reset lock_timeout;
