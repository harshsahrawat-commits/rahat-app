-- Reverse of migration 20261110090000_workspace_sheets.sql: a Workspace file
-- is a Rahat document or an upload again, never a sheet.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT TAKE AWAY. Sheets already made stay in their owners'
-- Workspaces with every version: rows are not deleted. While any sheet is
-- left, the kind's check comes back NOT VALID, so it refuses every new sheet
-- and leaves the old rows as they are; with none left it comes back as it
-- was. create_document(), lock_document() and save_document() are put back
-- exactly as migration 20261101200000_documents_core.sql made them, so a
-- sheet left behind can no longer be locked or saved.
--
-- HOW TO USE IT, only if sheets have to come out: deploy application code
-- that no longer makes or opens sheets first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

alter table public.workspace_documents drop constraint workspace_documents_kind_check;
do $$
begin
  if exists (select 1 from public.workspace_documents where kind = 'sheet') then
    alter table public.workspace_documents add constraint workspace_documents_kind_check
      check (kind in ('document', 'upload')) not valid;
  else
    alter table public.workspace_documents add constraint workspace_documents_kind_check
      check (kind in ('document', 'upload'));
  end if;
end;
$$;

comment on column public.workspace_documents.kind is null;

create or replace function public.create_document(
  p_school_id uuid, p_kind text, p_title text, p_body jsonb default null,
  p_file_id uuid default null, p_is_template boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.documents_staff_check(p_school_id);
  v_id uuid;
begin
  if p_kind not in ('document', 'upload') then
    raise exception 'a Workspace holds documents and uploads'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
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
  end if;
  return v_id;
end;
$$;

revoke execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) from public, anon;
grant execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) to authenticated;
comment on function public.create_document(uuid, text, text, jsonb, uuid, boolean) is
  'Creates a Rahat document (with its first version) or an upload (from a file the person recorded) in the signed-in member of staff''s own Workspace. Returns its id.';

create or replace function public.lock_document(p_document uuid, p_take_over boolean default false) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
  v_until timestamptz := now() + interval '2 minutes';
begin
  if v.kind <> 'document' then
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
  'Takes or renews the lock on a document the signed-in person may edit, for two minutes. Refused while someone else holds it (hint documents_locked), unless take_over is true after the screen has asked. Returns until when it is held.';

create or replace function public.save_document(p_document uuid, p_seen_version integer, p_body jsonb, p_name text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
begin
  if v.kind <> 'document' then
    raise exception 'an upload is not edited in Rahat'
      using errcode = 'check_violation', hint = 'documents_kind';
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
  'Saves a new version of a document the signed-in person may edit, while they hold its lock, on top of the version they saw (hint documents_stale otherwise). A name makes it a named version. Returns the new version''s number.';

drop function if exists public.documents_is_sheet_body(jsonb);
