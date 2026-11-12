-- Reverse of migration 20261112200000_workspace_slides.sql: a Workspace file
-- is a Rahat document, a sheet or an upload again, never a presentation; a
-- deck's pictures, the school's heading colour and slide template go; the
-- principal no longer reads what a notice carries (#780).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT TAKE AWAY. Presentations already made stay in their
-- owners' Workspaces with every version: those rows are not deleted. While
-- any presentation is left, the kind's check comes back NOT VALID, so it
-- refuses every new one and leaves the old rows as they are; with none left
-- it comes back as it was. The functions are put back exactly as migrations
-- 20261101200000 (file_readable), 20261110090000 (create_document,
-- lock_document, save_document) and 20261111060000 (documents_file_in_use,
-- the notice rule) made them, so a presentation left behind can no longer be
-- locked or saved. What IS lost: the list of each deck's pictures
-- (deck_pictures) and the two settings (the heading colour and the slide
-- template); a deck's pictures are then read only by their uploaders, and the
-- clock erases them 30 days after they arrived. They come back only from the
-- daily backup.
--
-- HOW TO USE IT, only if slides have to come out: deploy application code
-- that no longer makes or opens presentations first; then copy this file to a
-- new timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- ─── #780 ───────────────────────────────────────────────────────────────────

drop policy notice_attachments_read on public.notice_attachments;
create policy notice_attachments_read on public.notice_attachments for select to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or public.notice_reaches_me(notice_id)
  );

-- ─── reading and keeping files ─────────────────────────────────────────────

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
       )
  );
$$;
revoke execute on function public.file_readable(uuid) from public, anon;
grant execute on function public.file_readable(uuid) to authenticated;
comment on function public.file_readable(uuid) is
  'Whether the signed-in member of staff may read a file: their own upload, an upload or original in a document they may open, an example card (the admin), the school''s logo, or the PDF of an issued document they may read. Parents read their child''s PDFs through parent_child_documents().';

create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image or a file given to a notice refers to the file. Called only by the documents functions.';

-- ─── making, locking and saving ────────────────────────────────────────────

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

-- ─── the school's heading colour and slide template ────────────────────────

drop function public.school_slides_template(uuid);
drop function public.set_school_slides_template(uuid, uuid);
drop function public.set_slides_heading_colour(uuid, text);
alter table public.document_settings drop column slides_template_id;
alter table public.document_settings drop column heading_colour;

-- ─── a deck's pictures ──────────────────────────────────────────────────────

drop function public.documents_keep_deck_pictures(uuid, uuid, jsonb);
drop table public.deck_pictures;

-- ─── the kind ───────────────────────────────────────────────────────────────

drop function public.documents_is_slides_body(jsonb);

alter table public.workspace_documents drop constraint workspace_documents_kind_check;
do $$
begin
  if exists (select 1 from public.workspace_documents where kind = 'slides') then
    alter table public.workspace_documents add constraint workspace_documents_kind_check
      check (kind in ('document', 'upload', 'sheet')) not valid;
  else
    alter table public.workspace_documents add constraint workspace_documents_kind_check
      check (kind in ('document', 'upload', 'sheet'));
  end if;
end;
$$;

comment on column public.workspace_documents.kind is
  'document: a Rahat document, edited in Rahat. sheet: a Rahat sheet (cells, formulas, tabs), edited in Rahat. upload: a file viewed and read, not edited in place (decision 2).';
