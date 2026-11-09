-- Rahat's sheet: a Workspace file may be a sheet, the spreadsheet kind
-- (cells, formulas, tabs), beside a Rahat document and an upload.
--
-- WHY THIS EXISTS. The documents plan puts the sheet in version 1 after the
-- Rahat document (docs/documents-plan.md, decisions 2 and 15; section 8, the
-- sheet's plan of 9 November 2026). Everything a sheet needs is already in
-- the Workspace: its versions are rows of document_versions (any JSON up to
-- 2 MB, fingerprinted), it is shared by name, edited by one person at a time
-- under the lock, commented on and deleted like a document. Only the kind
-- was missing: workspace_documents_kind_check, create_document(),
-- lock_document() and save_document() take nothing but 'document' and
-- 'upload'.
--
-- WHAT IT DOES.
--   1. workspace_documents.kind may be 'sheet'.
--   2. create_document() makes a sheet, whose first version is the body the
--      app sends: Rahat's sheet JSON ({"type": "sheet", ...}, checked by the
--      app's checkSheet(), lib/sheets/model.ts). A sheet always comes with
--      its body; a document never takes a sheet's.
--   3. lock_document() and save_document() take a sheet as they take a
--      document, and a save keeps each kind's JSON with its kind: a sheet's
--      body into a sheet, a document's into a document (hint documents_body
--      otherwise), so neither page ever opens the other's JSON.
-- A sheet is never issued (decision 13's file kinds): Send to be issued
-- keeps refusing everything but a Rahat document here (send_document_to_be_issued(),
-- 20261103140000), and Issue in the app that prints it (lib/documents/issuing.ts).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The constraint only widens, and the
-- three functions answer the deployed app exactly as before for documents
-- and uploads. No sheet exists until the app that makes them is deployed
-- (lib/documents/reads.ts reads any kind it does not know as a document).
--
-- REVERSE: supabase/reverse/20261110090000_workspace_sheets.sql.

set lock_timeout = '10s';

alter table public.workspace_documents drop constraint workspace_documents_kind_check;
alter table public.workspace_documents add constraint workspace_documents_kind_check
  check (kind in ('document', 'upload', 'sheet'));

comment on column public.workspace_documents.kind is
  'document: a Rahat document, edited in Rahat. sheet: a Rahat sheet (cells, formulas, tabs), edited in Rahat. upload: a file viewed and read, not edited in place (decision 2).';

-- Whether a body is a sheet's JSON, as the app writes it.
create or replace function public.documents_is_sheet_body(p_body jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select coalesce(jsonb_typeof(p_body) = 'object' and p_body->>'type' = 'sheet', false);
$$;
revoke execute on function public.documents_is_sheet_body(jsonb) from public, anon, authenticated, service_role;
comment on function public.documents_is_sheet_body(jsonb) is
  'Whether a version''s body is a Rahat sheet''s JSON ({"type": "sheet", ...}). Called only by the documents functions, which keep each kind''s JSON with its kind.';

-- Create a document (with its first version), a sheet (with its first
-- version, from the body sent) or an upload in the person's own Workspace.
create or replace function public.create_document(
  p_school_id uuid, p_kind text, p_title text, p_body jsonb default null,
  p_file_id uuid default null, p_is_template boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.documents_staff_check(p_school_id);
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('document', 'upload', 'sheet') then
    raise exception 'a Workspace holds documents, sheets and uploads'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  if (p_kind = 'sheet' and not public.documents_is_sheet_body(p_body))
     or (p_kind = 'document' and public.documents_is_sheet_body(p_body)) then
    raise exception 'a sheet starts from a sheet''s JSON, and a document never takes one'
      using errcode = 'check_violation', hint = 'documents_body';
  end if;
  if p_file_id is not null and not exists (
    select 1 from public.files f where f.id = p_file_id and f.school_id = p_school_id and f.uploaded_by = v_me
       and f.erasing_since is null
  ) then
    raise exception 'that file is not one you uploaded here'
      using errcode = 'insufficient_privilege', hint = 'documents_file';
  end if;
  insert into public.workspace_documents (school_id, owner_id, kind, title, is_template, file_id)
  values (p_school_id, v_me, p_kind, btrim(p_title), coalesce(p_is_template, false), p_file_id)
  returning id into v_id;
  if p_kind = 'document' then
    perform public.save_document_version_unchecked(v_id, p_school_id, coalesce(p_body, '{"type": "doc", "content": []}'::jsonb), null, v_me);
  elsif p_kind = 'sheet' then
    perform public.save_document_version_unchecked(v_id, p_school_id, p_body, null, v_me);
  end if;
  return v_id;
end;
$$;
revoke execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) from public, anon;
grant execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) to authenticated;
comment on function public.create_document(uuid, text, text, jsonb, uuid, boolean) is
  'Creates a Rahat document (with its first version), a Rahat sheet (with its first version, from the sheet''s JSON sent) or an upload (from a file the person recorded) in the signed-in member of staff''s own Workspace. Returns its id.';

-- Take or renew the lock: two minutes, renewed while the page is open.
-- Someone else's lock is refused unless they let it lapse, or the person
-- takes over after asking (the screen asks first).
create or replace function public.lock_document(p_document uuid, p_take_over boolean default false) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
  v_until timestamptz := now() + interval '2 minutes';
begin
  if v.kind not in ('document', 'sheet') then
    raise exception 'an upload is not edited in Rahat'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if v.locked_by is not null and v.locked_by <> (select auth.uid()) and v.locked_until > now()
     and not coalesce(p_take_over, false) then
    raise exception 'someone else is editing this document'
      using errcode = 'lock_not_available', hint = 'documents_locked';
  end if;
  update public.workspace_documents d set locked_by = (select auth.uid()), locked_until = v_until where d.id = v.id;
  return v_until;
end;
$$;
revoke execute on function public.lock_document(uuid, boolean) from public, anon;
grant execute on function public.lock_document(uuid, boolean) to authenticated;
comment on function public.lock_document(uuid, boolean) is
  'Takes or renews the lock on a document or sheet the signed-in person may edit, for two minutes. Refused while someone else holds it (hint documents_locked), unless take_over is true after the screen has asked. Returns until when it is held.';

-- Save a new version: only while holding the lock, only on top of the
-- version the person last saw, and only the JSON of the file's own kind.
create or replace function public.save_document(p_document uuid, p_seen_version integer, p_body jsonb, p_name text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
begin
  if v.kind not in ('document', 'sheet') then
    raise exception 'an upload is not edited in Rahat'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if (v.kind = 'sheet') is distinct from public.documents_is_sheet_body(p_body) then
    raise exception 'a sheet keeps a sheet''s JSON, and a document a document''s'
      using errcode = 'check_violation', hint = 'documents_body';
  end if;
  if v.locked_by is distinct from (select auth.uid()) or v.locked_until <= now() then
    raise exception 'take the lock before saving'
      using errcode = 'lock_not_available', hint = 'documents_not_locked';
  end if;
  if p_seen_version is distinct from v.version_no then
    raise exception 'someone saved this document after you opened it'
      using errcode = 'serialization_failure', hint = 'documents_stale';
  end if;
  if p_name is not null and char_length(btrim(p_name)) > 100 then
    raise exception 'a version''s name is at most 100 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  return public.save_document_version_unchecked(v.id, v.school_id, p_body, p_name, (select auth.uid()));
end;
$$;
revoke execute on function public.save_document(uuid, integer, jsonb, text) from public, anon;
grant execute on function public.save_document(uuid, integer, jsonb, text) to authenticated;
comment on function public.save_document(uuid, integer, jsonb, text) is
  'Saves a new version of a document or sheet the signed-in person may edit, while they hold its lock, on top of the version they saw (hint documents_stale otherwise), with the JSON of its own kind (hint documents_body otherwise). A name makes it a named version. Returns the new version''s number.';
