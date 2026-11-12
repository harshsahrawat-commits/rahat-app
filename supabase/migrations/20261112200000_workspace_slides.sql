-- Rahat's slides: a Workspace file may be a presentation (slides), beside a
-- Rahat document, a sheet and an upload; a deck's pictures are files the
-- deck keeps; the school's own heading colour and slide template.
--
-- WHY THIS EXISTS. The documents plan puts slides in version 1 after the
-- sheet (docs/documents-plan.md, decisions 2 and 15; section 9, the owner's
-- answers of 11 November 2026). As for the sheet, everything a deck needs is
-- already in the Workspace (versions as rows of document_versions, sharing,
-- the lock, comments, the Deleted list) except the kind:
-- workspace_documents_kind_check, create_document(), lock_document() and
-- save_document() take only 'document', 'sheet' and 'upload'. A deck's
-- pictures are kept as files in the school's store, never inside the deck
-- (which is at most 2 MB), so a colleague the deck is shared with must be
-- able to read them, and the clock must not erase them while the deck uses
-- them. The owner also chose (11 November 2026) a school theme with one
-- heading colour the admin picks, and a slide template the admin or the
-- principal sets for all staff.
--
-- WHAT IT DOES.
--   1. workspace_documents.kind may be 'slides'.
--   2. create_document() makes a deck, whose first version is the body the
--      app sends: Rahat's deck JSON ({"type": "slides", ...}, checked by the
--      app's checkDeck(), lib/slides/model.ts). A deck always comes with its
--      body; a document never takes a deck's or a sheet's.
--   3. lock_document() and save_document() take a deck as they take a
--      document or a sheet, and a save keeps each kind's JSON with its kind.
--   4. deck_pictures: the pictures a deck has ever shown, one row per deck
--      and file, written by create_document() and save_document() from the
--      body. A picture goes into a deck only if the person saving may read
--      it already (their own upload, or a picture of a deck they may open)
--      and it is a PNG, JPEG or WebP of the deck's school. The rows stay while
--      the deck exists, so every version of it keeps its pictures, and go
--      with it when the clock purges it.
--   5. file_readable() reads a deck's pictures for whoever may open the deck,
--      and the school template's pictures for the school's staff;
--      documents_file_in_use() counts them, so the clock keeps them.
--   6. document_settings.heading_colour, set by the admin with
--      set_slides_heading_colour(): the school theme's heading colour.
--   7. document_settings.slides_template_id, set by the admin or the
--      principal with set_school_slides_template() to one of their own decks;
--      school_slides_template() hands its newest version to the school's
--      staff for New presentation.
--   8. #780: the principal reads what a notice carries (notice_attachments),
--      as they read every notice (20261103230000), so the notice's page
--      shows them the form and the families' answers.
-- A deck is never issued: send_document_to_be_issued() keeps refusing
-- everything but a Rahat document (20261103140000).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The constraint only widens; the three
-- functions answer the deployed app exactly as before for documents, sheets
-- and uploads; file_readable() and the notice rule only widen; the new
-- columns are empty and nothing reads them yet. No deck exists until the app
-- that makes them is deployed.
--
-- REVERSE: supabase/reverse/20261112200000_workspace_slides.sql.

set lock_timeout = '10s';

-- ─── 1. the kind ────────────────────────────────────────────────────────────

alter table public.workspace_documents drop constraint workspace_documents_kind_check;
alter table public.workspace_documents add constraint workspace_documents_kind_check
  check (kind in ('document', 'upload', 'sheet', 'slides'));

comment on column public.workspace_documents.kind is
  'document: a Rahat document, edited in Rahat. sheet: a Rahat sheet (cells, formulas, tabs), edited in Rahat. slides: a Rahat presentation (slides of words, pictures, tables and charts), edited in Rahat. upload: a file viewed and read, not edited in place (decision 2).';

-- Whether a body is a deck's JSON, as the app writes it.
create or replace function public.documents_is_slides_body(p_body jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select coalesce(jsonb_typeof(p_body) = 'object' and p_body->>'type' = 'slides', false);
$$;
revoke execute on function public.documents_is_slides_body(jsonb) from public, anon, authenticated, service_role;
comment on function public.documents_is_slides_body(jsonb) is
  'Whether a version''s body is a Rahat presentation''s JSON ({"type": "slides", ...}). Called only by the documents functions, which keep each kind''s JSON with its kind.';

-- ─── 4. a deck's pictures ───────────────────────────────────────────────────

create table public.deck_pictures (
  document_id uuid not null,
  file_id uuid not null,
  school_id uuid not null,
  added_at timestamptz not null default now(),
  primary key (document_id, file_id),
  foreign key (document_id, school_id) references public.workspace_documents (id, school_id) on delete cascade,
  foreign key (file_id, school_id) references public.files (id, school_id)
);
create index deck_pictures_file_idx on public.deck_pictures (file_id);
comment on table public.deck_pictures is
  'The pictures a Rahat presentation has shown in any of its versions, one row per deck and file, written by create_document() and save_document() from the deck''s JSON. Whoever may open the deck may read them (file_readable()), and the clock keeps them while the deck exists (documents_file_in_use()). Read and written only by the documents functions.';
alter table public.deck_pictures enable row level security;

-- Notes the pictures a deck's body shows, before its version is saved.
-- Called by create_document() and save_document() as the signed-in person:
-- a picture new to this deck must be one they may read already, a picture
-- of the deck's school; a picture the deck already has stays its own.
create or replace function public.documents_keep_deck_pictures(p_document uuid, p_school_id uuid, p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ref text;
  v_file uuid;
begin
  for v_ref in
    select distinct x #>> '{}'
      -- Lax and silent: a body with no slides or boxes where a deck keeps them shows no pictures.
      from jsonb_path_query(p_body, '$.slides[*].boxes[*] ? (@.kind == "picture").file', '{}', true) as x
  loop
    if v_ref !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'a picture on a slide is a file of this school you may read'
        using errcode = 'check_violation', hint = 'documents_picture';
    end if;
    v_file := v_ref::uuid;
    continue when exists (select 1 from public.deck_pictures p where p.document_id = p_document and p.file_id = v_file);
    if not exists (
      select 1 from public.files f
       where f.id = v_file and f.school_id = p_school_id and f.erasing_since is null
         and f.content_type in ('image/png', 'image/jpeg', 'image/webp')
         and public.file_readable(f.id)
    ) then
      raise exception 'a picture on a slide is a file of this school you may read'
        using errcode = 'insufficient_privilege', hint = 'documents_picture';
    end if;
    insert into public.deck_pictures (document_id, file_id, school_id) values (p_document, v_file, p_school_id)
    on conflict do nothing;
  end loop;
end;
$$;
revoke execute on function public.documents_keep_deck_pictures(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
comment on function public.documents_keep_deck_pictures(uuid, uuid, jsonb) is
  'Notes the pictures a deck''s JSON shows in deck_pictures, refusing (hint documents_picture) one new to the deck that the signed-in person may not read, or that is not a PNG, JPEG or WebP of the deck''s school. Called only by create_document() and save_document().';

-- ─── 6 and 7. the school's heading colour and slide template ───────────────

alter table public.document_settings add column heading_colour text;
alter table public.document_settings add constraint document_settings_heading_colour_check
  check (heading_colour is null or heading_colour ~ '^#[0-9A-F]{6}$');
comment on column public.document_settings.heading_colour is
  'The colour of headings on the school''s own slide theme ("#7A1F3D"), picked by the admin; empty for Rahat''s default.';

alter table public.document_settings add column slides_template_id uuid;
alter table public.document_settings add constraint document_settings_slides_template_fkey
  foreign key (slides_template_id, school_id) references public.workspace_documents (id, school_id)
  on delete set null (slides_template_id);
comment on column public.document_settings.slides_template_id is
  'The presentation every member of staff can start a new one from, set by the admin or the principal from one of their own decks; empty for none.';

-- The admin picks the school theme's heading colour, or clears it.
create or replace function public.set_slides_heading_colour(p_school_id uuid, p_colour text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin sets its documents'' look'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if p_colour is not null and p_colour !~ '^#[0-9A-F]{6}$' then
    raise exception 'a colour is written #RRGGBB'
      using errcode = 'check_violation', hint = 'documents_settings';
  end if;
  insert into public.document_settings (school_id, heading_colour, updated_by)
  values (p_school_id, p_colour, (select auth.uid()))
  on conflict (school_id) do update set heading_colour = excluded.heading_colour, updated_by = excluded.updated_by;
end;
$$;
revoke execute on function public.set_slides_heading_colour(uuid, text) from public, anon;
grant execute on function public.set_slides_heading_colour(uuid, text) to authenticated;
comment on function public.set_slides_heading_colour(uuid, text) is
  'The admin sets the heading colour of the school''s own slide theme (#RRGGBB in capitals), or clears it with null.';

-- The admin or the principal makes one of their own decks the school's slide
-- template, or clears it with null.
create or replace function public.set_school_slides_template(p_school_id uuid, p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin(p_school_id) or p_school_id in (select public.schools_i_principal())) then
    raise exception 'only the school''s admin or principal sets its slide template'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if p_document is not null and not exists (
    select 1 from public.workspace_documents d
     where d.id = p_document and d.school_id = p_school_id and d.kind = 'slides'
       and d.owner_id = (select auth.uid()) and d.deleted_at is null
  ) then
    raise exception 'the template is one of your own presentations here'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  insert into public.document_settings (school_id, slides_template_id, updated_by)
  values (p_school_id, p_document, (select auth.uid()))
  on conflict (school_id) do update set slides_template_id = excluded.slides_template_id, updated_by = excluded.updated_by;
end;
$$;
revoke execute on function public.set_school_slides_template(uuid, uuid) from public, anon;
grant execute on function public.set_school_slides_template(uuid, uuid) to authenticated;
comment on function public.set_school_slides_template(uuid, uuid) is
  'The admin or the principal makes one of their own presentations the school''s slide template, which every member of staff can start from, or clears it with null.';

-- The school's slide template as its staff start from it: its title and its
-- newest version, while it is not deleted. Nothing for anyone else.
create or replace function public.school_slides_template(p_school_id uuid)
returns table (document_id uuid, title text, body jsonb)
language sql stable security definer set search_path = '' as $$
  select d.id, d.title, v.body
    from public.document_settings ds
    join public.workspace_documents d on d.id = ds.slides_template_id and d.school_id = ds.school_id
    join public.document_versions v on v.document_id = d.id and v.version_no = d.version_no
   where ds.school_id = p_school_id and d.kind = 'slides' and d.deleted_at is null
     and public.is_school_staff(p_school_id);
$$;
revoke execute on function public.school_slides_template(uuid) from public, anon;
grant execute on function public.school_slides_template(uuid) to authenticated;
comment on function public.school_slides_template(uuid) is
  'The school''s slide template for its current staff: the deck''s id, title and newest version, unless it was deleted. Empty for anyone else, or when there is none.';

-- ─── 5. reading and keeping a deck's pictures ──────────────────────────────

-- As 20261101200000 made it, and a deck's pictures: whoever may open the
-- deck, and the school template's pictures for the school's staff.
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
revoke execute on function public.file_readable(uuid) from public, anon;
grant execute on function public.file_readable(uuid) to authenticated;
comment on function public.file_readable(uuid) is
  'Whether the signed-in member of staff may read a file: their own upload, an upload or original in a document they may open, an example card (the admin), the school''s logo, the PDF of an issued document they may read, a picture of a presentation they may open, or a picture of the school''s slide template. Parents read their child''s PDFs through parent_child_documents().';

-- As 20261111060000 made it, and a deck's pictures.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file)
      or exists (select 1 from public.deck_pictures p where p.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice or a presentation''s picture refers to the file. Called only by the documents functions.';

-- ─── 2 and 3. making, locking and saving a deck ────────────────────────────

-- As 20261110090000 made it, and a deck, with its pictures noted.
create or replace function public.create_document(
  p_school_id uuid, p_kind text, p_title text, p_body jsonb default null,
  p_file_id uuid default null, p_is_template boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.documents_staff_check(p_school_id);
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('document', 'upload', 'sheet', 'slides') then
    raise exception 'a Workspace holds documents, sheets, presentations and uploads'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  if (p_kind = 'sheet' and not public.documents_is_sheet_body(p_body))
     or (p_kind = 'slides' and not public.documents_is_slides_body(p_body))
     or (p_kind = 'document' and (public.documents_is_sheet_body(p_body) or public.documents_is_slides_body(p_body))) then
    raise exception 'a sheet starts from a sheet''s JSON and a presentation from a presentation''s, and a document never takes either'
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
  elsif p_kind = 'slides' then
    perform public.documents_keep_deck_pictures(v_id, p_school_id, p_body);
    perform public.save_document_version_unchecked(v_id, p_school_id, p_body, null, v_me);
  end if;
  return v_id;
end;
$$;
revoke execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) from public, anon;
grant execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) to authenticated;
comment on function public.create_document(uuid, text, text, jsonb, uuid, boolean) is
  'Creates a Rahat document (with its first version), a Rahat sheet or presentation (with its first version, from the JSON sent; a presentation''s pictures must be ones the person may read) or an upload (from a file the person recorded) in the signed-in member of staff''s own Workspace. Returns its id.';

-- As 20261110090000 made it, and a deck.
create or replace function public.lock_document(p_document uuid, p_take_over boolean default false) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
  v_until timestamptz := now() + interval '2 minutes';
begin
  if v.kind not in ('document', 'sheet', 'slides') then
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
  'Takes or renews the lock on a document, sheet or presentation the signed-in person may edit, for two minutes. Refused while someone else holds it (hint documents_locked), unless take_over is true after the screen has asked. Returns until when it is held.';

-- As 20261110090000 made it, and a deck, with its pictures noted.
create or replace function public.save_document(p_document uuid, p_seen_version integer, p_body jsonb, p_name text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
begin
  if v.kind not in ('document', 'sheet', 'slides') then
    raise exception 'an upload is not edited in Rahat'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if (v.kind = 'sheet') is distinct from public.documents_is_sheet_body(p_body)
     or (v.kind = 'slides') is distinct from public.documents_is_slides_body(p_body) then
    raise exception 'a sheet keeps a sheet''s JSON, a presentation a presentation''s, and a document a document''s'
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
  if v.kind = 'slides' then
    perform public.documents_keep_deck_pictures(v.id, v.school_id, p_body);
  end if;
  return public.save_document_version_unchecked(v.id, v.school_id, p_body, p_name, (select auth.uid()));
end;
$$;
revoke execute on function public.save_document(uuid, integer, jsonb, text) from public, anon;
grant execute on function public.save_document(uuid, integer, jsonb, text) to authenticated;
comment on function public.save_document(uuid, integer, jsonb, text) is
  'Saves a new version of a document, sheet or presentation the signed-in person may edit, while they hold its lock, on top of the version they saw (hint documents_stale otherwise), with the JSON of its own kind (hint documents_body otherwise; a presentation''s new pictures must be ones the person may read, hint documents_picture). A name makes it a named version. Returns the new version''s number.';

-- ─── 8. #780: the principal reads what a notice carries ────────────────────

drop policy notice_attachments_read on public.notice_attachments;
create policy notice_attachments_read on public.notice_attachments for select to authenticated
  using (
    notice_id in (select public.notices_i_sent())
    or school_id in (select public.schools_i_admin())
    or school_id in (select public.schools_i_principal())
    or public.notice_reaches_me(notice_id)
  );
