-- Documents' core (capability 5): the Workspace's working documents with
-- their versions, sharing, the lock and comments; the file store; the
-- school's layouts and document settings; issued documents with their
-- numbers and the public verification read; and "Send to the principal".
--
-- WHY THIS EXISTS. A school runs on paper it makes again every term: report
-- cards, circulars, certificates, letters. Today a teacher types them in Word
-- on a home computer, the principal signs a printout, and nobody can check a
-- card's number. The documents plan (docs/documents-plan.md, 22 decisions
-- agreed with the owner on 20 to 22 October 2026) and Harsh's answers of 31
-- October 2026 (the brief, step-4/documents-core-plan.md) put documents inside
-- Rahat: a Workspace for each member of staff, sharing by name inside the
-- school, one person editing at a time under a lock, the school's own layouts
-- (CBSE's four Holistic Progress Card layouts as the ready base, or a layout
-- Rahat rebuilds from the school's example card), and Issue, which numbers,
-- dates, prints once, freezes and files an official document. Families see an
-- issued report card after the parent-teacher meeting, in the same tap as the
-- remarks (Q3 a). This is the core's one migration: every table and every
-- write its twelve pull requests need.
--
-- The parked paperwork tables (documents, document_links; #210) are left
-- alone: the new tables are named apart from them.
--
-- WHAT IT DOES.
--   §1 The bucket workspace-files: private, 25 MB a file, PDF, images, Word,
--      Excel, PowerPoint, text and CSV (decision 21). No policy on
--      storage.objects: files go in through one-time upload links Rahat's
--      server makes, and come out through short-lived links it makes after
--      the person's own read of the row, as for the other buckets.
--   §2 files: one row per stored file, with its fingerprint (sha256). The
--      row is never deleted. An upload nothing refers to any more, 30 days
--      after it arrived (so once its document has left the Deleted list), is
--      claimed by the clock and its bytes are erased by Rahat's server
--      through the Storage API; the row stays as the record (Harsh, 1
--      November 2026). An issued PDF, an example card and the logo are
--      never erased.
--   §3 workspace_documents, document_versions, document_shares,
--      document_comments: the Workspace. A document belongs to its owner's
--      Workspace and to the school (decision 19); it is shared by name, to
--      view or to edit, with current staff only (decisions 5 and 22); each
--      save is a new version row, refused when another save came first; one
--      person edits at a time under a two-minute lease they renew (decision
--      4); deleting puts it in the Deleted list for 30 days (decision 18).
--   §4 document_layouts and document_settings: the school's official
--      layouts, draft, active or retired, each version a row the admin
--      activates (decision 7); the letterhead, logo, font and number prefix.
--   §5 issued_documents and issue_requests: an issue's number
--      (PREFIX/RC/2026-27/0001), date, frozen PDF and verification code (as
--      a hash); a correction is a new issue naming the one it replaces
--      (decision 8). "Send to the principal" asks whoever issues for a
--      Section's report cards, in "Waiting for you".
--   §6 Who reads what: the rules and the reading functions, the public
--      verification read (for Rahat's server, which serves the public
--      page), and a parent's issued documents.
--   §7 The writes, each checking its own rule.
--
-- HINTS raised here: documents_not_staff, documents_title, documents_kind,
-- documents_not_found, documents_no_access, documents_locked,
-- documents_not_locked, documents_stale, documents_body, documents_share,
-- documents_comment, documents_deleted, documents_file, documents_not_admin,
-- documents_layout, documents_settings, documents_no_prefix,
-- documents_not_issuer, documents_issue, documents_not_class_teacher.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new bucket, new tables and new
-- functions; nothing existing changes, and the deployed app uses none of it.
--
-- REVERSE: supabase/reverse/20261101200000_documents_core.sql.

set lock_timeout = '10s';

-- ─── §1 the bucket ──────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'workspace-files', 'workspace-files', false, 26214400,
  array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'text/plain', 'text/csv'
  ]
)
on conflict (id) do nothing;

-- ─── shared checks ──────────────────────────────────────────────────────────

-- The signed-in person, current staff of the school; refused otherwise.
create or replace function public.documents_staff_check(s uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.is_school_staff(s) then
    raise exception 'only the school''s current staff work with its documents'
      using errcode = 'insufficient_privilege', hint = 'documents_not_staff';
  end if;
  return (select auth.uid());
end;
$$;
revoke execute on function public.documents_staff_check(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_staff_check(uuid) is
  'The signed-in person''s id, if they are current staff of the school; refused with the hint documents_not_staff otherwise. Called only by the documents functions.';

-- The kinds of issued document and their short codes in a number.
create or replace function public.documents_kind_code(p_kind text) returns text
language sql immutable security definer set search_path = '' as $$
  select case p_kind
    when 'report_card' then 'RC'
    when 'certificate' then 'CT'
    when 'circular' then 'CR'
    when 'letter' then 'LT'
  end;
$$;
revoke execute on function public.documents_kind_code(text) from public, anon, authenticated, service_role;
comment on function public.documents_kind_code(text) is
  'The short code of an issued document''s kind in its number: report_card RC, certificate CT, circular CR, letter LT; empty for anything else. Called only by the documents functions.';

-- ─── §2 files ───────────────────────────────────────────────────────────────

create table public.files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Where the bytes are in the workspace-files bucket:
  -- <school_id>/<folder>/<file_id>.<ext>.
  storage_path text not null unique,
  content_type text not null,
  size_bytes bigint not null,
  -- The fingerprint of the bytes, as hex: what proves an issued PDF is the
  -- one Rahat printed.
  sha256 text not null,
  original_name text not null,
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now(),
  -- An unused upload claimed for erasing by the clock, and when Rahat's
  -- server confirmed its bytes were gone. Only uploads are ever erased.
  erasing_since timestamptz,
  erased_at timestamptz,
  unique (id, school_id),
  constraint files_erase_check check (erased_at is null or erasing_since is not null),
  constraint files_erase_uploads_check check (erasing_since is null or split_part(storage_path, '/', 2) = 'uploads'),
  constraint files_size_check check (size_bytes between 1 and 26214400),
  constraint files_sha256_check check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint files_name_check check (char_length(original_name) between 1 and 200),
  constraint files_path_check check (split_part(storage_path, '/', 1) = school_id::text)
);
comment on table public.files is
  'Every file in the workspace-files bucket: an upload, an issued document''s PDF, an example card, a logo. One row per file with its fingerprint (sha256), never deleted. An upload nothing refers to, 30 days after it arrived, is erased from the bucket by Rahat''s server (erasing_since, erased_at) and its row stays as the record; nothing else is ever erased. Read by whoever may read what refers to it (file_readable()), never once it is being erased.';
alter table public.files enable row level security;
create index files_school_idx on public.files (school_id);

-- ─── §3 the Workspace ───────────────────────────────────────────────────────

create table public.workspace_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Whose Workspace it is in. It belongs to the school: the admin can hand a
  -- leaver's documents to a successor (decision 19).
  owner_id uuid not null references auth.users(id),
  -- document: a Rahat document, edited in Rahat. upload: a file viewed and
  -- read, not edited in place (decision 2).
  kind text not null,
  title text not null,
  -- A working template ("Save as template", "New from template").
  is_template boolean not null default false,
  -- An upload's file; for a document made from a Word file, the original
  -- kept beside it.
  file_id uuid,
  -- The newest saved version (0 before the first save).
  version_no integer not null default 0,
  -- The lock: who is editing, until when (a lease they renew).
  locked_by uuid references auth.users(id) on delete set null,
  locked_until timestamptz,
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint workspace_documents_kind_check check (kind in ('document', 'upload')),
  constraint workspace_documents_title_check check (title = btrim(title) and char_length(title) between 1 and 200),
  constraint workspace_documents_upload_check check (kind <> 'upload' or file_id is not null),
  constraint workspace_documents_lock_check check ((locked_by is null) = (locked_until is null)),
  constraint workspace_documents_deleted_check check ((deleted_at is null) = (deleted_by is null)),
  constraint workspace_documents_version_check check (version_no >= 0)
);
comment on table public.workspace_documents is
  'The Workspace (docs/documents-plan.md, decisions 1 to 5, 18, 19): each working document or upload, in its owner''s Workspace and belonging to the school; the newest version''s number, the lock (locked_by, locked_until) and the Deleted mark. Read by the owner and the people it is shared with while they are current staff (document_access()); written only through the documents functions.';
alter table public.workspace_documents enable row level security;
create index workspace_documents_owner_idx on public.workspace_documents (owner_id, school_id);
create index workspace_documents_school_idx on public.workspace_documents (school_id);
create trigger workspace_documents_updated_at before update on public.workspace_documents
  for each row execute function public.set_updated_at();

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  school_id uuid not null,
  version_no integer not null,
  -- Rahat's own JSON for the document (decision 3), never Tiptap's internals.
  body jsonb not null,
  -- The fingerprint of the body, set by the database.
  fingerprint text not null,
  -- A named version ("Sent to the principal"); empty for a save as you type.
  name text,
  saved_by uuid references auth.users(id) on delete set null,
  saved_at timestamptz not null default now(),
  foreign key (document_id, school_id) references public.workspace_documents (id, school_id) on delete cascade,
  unique (document_id, version_no),
  constraint document_versions_no_check check (version_no >= 1),
  constraint document_versions_body_check check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 2097152),
  constraint document_versions_fingerprint_check check (fingerprint ~ '^[0-9a-f]{64}$'),
  constraint document_versions_name_check check (name is null or (name = btrim(name) and char_length(name) between 1 and 100))
);
comment on table public.document_versions is
  'Every saved version of a Rahat document, in Rahat''s own JSON, with its fingerprint. Never changed; removed only with its document (30 days after deletion).';
alter table public.document_versions enable row level security;
create index document_versions_school_idx on public.document_versions (school_id);

create table public.document_shares (
  document_id uuid not null,
  school_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  access text not null,
  shared_by uuid references auth.users(id) on delete set null,
  shared_at timestamptz not null default now(),
  primary key (document_id, user_id),
  foreign key (document_id, school_id) references public.workspace_documents (id, school_id) on delete cascade,
  constraint document_shares_access_check check (access in ('view', 'edit'))
);
comment on table public.document_shares is
  'Who a document is shared with, by name, to view or to edit (decision 5): current staff of the school only, and never widening access to any record. Read by everyone who may open the document.';
alter table public.document_shares enable row level security;
create index document_shares_user_idx on public.document_shares (user_id, school_id);
create index document_shares_school_idx on public.document_shares (school_id);

create table public.document_comments (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  school_id uuid not null,
  author_id uuid references auth.users(id) on delete set null,
  -- A reply names the comment it answers.
  parent_id uuid references public.document_comments(id) on delete cascade,
  -- Where it sits, outside the document: {"block": "<id>", "quote": "..."}.
  anchor jsonb not null default '{}'::jsonb,
  body text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  foreign key (document_id, school_id) references public.workspace_documents (id, school_id) on delete cascade,
  constraint document_comments_body_check check (body = btrim(body) and char_length(body) between 1 and 2000),
  constraint document_comments_anchor_check check (jsonb_typeof(anchor) = 'object'),
  constraint document_comments_resolved_check check ((resolved_at is null) = (resolved_by is null))
);
comment on table public.document_comments is
  'Comments on a document, anchored outside it (decision 4): a block id and the words quoted. Read by everyone who may open the document.';
alter table public.document_comments enable row level security;
create index document_comments_document_idx on public.document_comments (document_id);
create index document_comments_school_idx on public.document_comments (school_id);

-- ─── §4 the school's layouts and document settings ──────────────────────────

create table public.document_layouts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  kind text not null,
  name text not null,
  status text not null default 'draft',
  -- The layout in Rahat's own JSON, with field chips bound to records.
  body jsonb not null,
  -- cbse_hpc: one of CBSE's four Holistic Progress Card layouts.
  -- example: rebuilt by Rahat from the school's example card.
  -- blank: made by hand.
  source text not null,
  example_file_id uuid,
  -- From an example: what Rahat could not place, for the admin to place.
  unplaced jsonb not null default '[]'::jsonb,
  -- The version this one follows; an active version is never edited.
  replaces_id uuid references public.document_layouts(id),
  made_by uuid references auth.users(id) on delete set null,
  made_at timestamptz not null default now(),
  activated_by uuid references auth.users(id) on delete set null,
  activated_at timestamptz,
  retired_at timestamptz,
  unique (id, school_id),
  foreign key (example_file_id, school_id) references public.files (id, school_id),
  constraint document_layouts_kind_check check (public.documents_kind_code(kind) is not null),
  constraint document_layouts_name_check check (name = btrim(name) and char_length(name) between 1 and 100),
  constraint document_layouts_status_check check (status in ('draft', 'active', 'retired')),
  constraint document_layouts_body_check check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 2097152),
  constraint document_layouts_source_check check (source in ('cbse_hpc', 'example', 'blank')),
  constraint document_layouts_example_check check (source <> 'example' or example_file_id is not null),
  constraint document_layouts_unplaced_check check (jsonb_typeof(unplaced) = 'array'),
  constraint document_layouts_dates_check check (
    (status = 'draft' and activated_at is null and retired_at is null)
    or (status = 'active' and activated_at is not null and retired_at is null)
    or (status = 'retired' and retired_at is not null)
  )
);
comment on table public.document_layouts is
  'The school''s official layouts (decision 7): each version a row, draft, active or retired; one active per kind and name. The admin makes drafts and activates them; an active or retired version is never edited, and a change is a new draft that replaces it. Staff read the active ones; the admin reads all.';
alter table public.document_layouts enable row level security;
create unique index document_layouts_one_active
  on public.document_layouts (school_id, kind, name) where status = 'active';
create index document_layouts_school_idx on public.document_layouts (school_id);

create table public.document_settings (
  school_id uuid primary key references public.schools(id) on delete cascade,
  -- The issue number's prefix ("NGPS" in NGPS/RC/2026-27/0001).
  number_prefix text,
  -- The school's default font in its documents (decision 12).
  font text not null default 'tinos',
  logo_file_id uuid,
  -- The letterhead in Rahat's own JSON.
  letterhead jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (logo_file_id, school_id) references public.files (id, school_id),
  constraint document_settings_prefix_check check (number_prefix is null or number_prefix ~ '^[A-Z0-9]{2,10}$'),
  constraint document_settings_font_check check (font in ('tinos', 'carlito', 'arimo', 'caladea')),
  constraint document_settings_letterhead_check check (jsonb_typeof(letterhead) = 'object' and octet_length(letterhead::text) <= 65536)
);
comment on table public.document_settings is
  'The school''s document settings, set by its admin in School set-up › Documents: the issue number''s prefix, the default font (Tinos, Carlito, Arimo or Caladea), the logo and the letterhead. Read by the school''s staff.';
alter table public.document_settings enable row level security;
create trigger document_settings_updated_at before update on public.document_settings
  for each row execute function public.set_updated_at();

-- ─── §5 issued documents and "Send to the principal" ───────────────────────

create table public.issued_documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  kind text not null,
  session_id uuid not null,
  -- PREFIX/RC/2026-27/0001: counted per school, kind and session.
  seq integer not null,
  number text not null,
  title text not null,
  issued_on date not null,
  issued_by uuid references auth.users(id) on delete set null,
  issued_at timestamptz not null default now(),
  -- Filed on a child's record; empty for a school-wide document.
  student_id uuid,
  layout_id uuid,
  source_document_id uuid,
  -- The PDF printed once, filed when the printing is done; an issue without
  -- it is still being printed and is not valid yet.
  pdf_file_id uuid,
  printed_at timestamptz,
  -- A correction names the issue it replaces (decision 8).
  replaces_id uuid unique references public.issued_documents(id),
  -- The verification code, as its sha256 in hex; the code is never stored.
  verification_hash text not null unique,
  -- When the family may see it: set once, after the parent-teacher meeting
  -- for a report card (Q3 a); empty until then.
  family_visible_from timestamptz,
  unique (id, school_id),
  unique (school_id, kind, session_id, seq),
  unique (school_id, number),
  foreign key (session_id, school_id) references public.academic_sessions (id, school_id),
  -- An issued document about a child holds the child's record, as their
  -- marks and remarks do.
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (layout_id, school_id) references public.document_layouts (id, school_id),
  foreign key (source_document_id, school_id) references public.workspace_documents (id, school_id),
  foreign key (pdf_file_id, school_id) references public.files (id, school_id),
  constraint issued_documents_kind_check check (public.documents_kind_code(kind) is not null),
  constraint issued_documents_seq_check check (seq >= 1),
  -- A report card and a certificate are about a child; a circular is the
  -- school's; a letter may be either.
  constraint issued_documents_student_check check (
    (kind not in ('report_card', 'certificate') or student_id is not null)
    and (kind <> 'circular' or student_id is null)
  ),
  constraint issued_documents_title_check check (title = btrim(title) and char_length(title) between 1 and 200),
  constraint issued_documents_hash_check check (verification_hash ~ '^[0-9a-f]{64}$'),
  constraint issued_documents_printed_check check ((pdf_file_id is null) = (printed_at is null)),
  constraint issued_documents_family_check check (family_visible_from is null or pdf_file_id is not null)
);
comment on table public.issued_documents is
  'Official documents the school issued (decision 8): the number, the date, who issued it, the child it is filed on, the layout version and working document it came from, the PDF printed once (with its fingerprint in files), the issue it replaces and the verification code as a hash. Never deleted; only the printing''s completion and the family''s release are ever filled in, once. Read by staff who reach the child, the issuer and the admin; a parent through parent_child_documents(); anyone through verify_document().';
alter table public.issued_documents enable row level security;
create index issued_documents_student_idx on public.issued_documents (student_id);
create index issued_documents_school_idx on public.issued_documents (school_id, issued_at desc);

-- An issued document is frozen: the printing's completion and the family's
-- release are filled in once each, and nothing else ever changes.
create or replace function public.issued_documents_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'an issued document is never deleted'
      using errcode = 'insufficient_privilege', hint = 'documents_issue';
  end if;
  if (to_jsonb(new) - 'pdf_file_id' - 'printed_at' - 'family_visible_from')
     is distinct from (to_jsonb(old) - 'pdf_file_id' - 'printed_at' - 'family_visible_from')
     or (old.pdf_file_id is not null and new.pdf_file_id is distinct from old.pdf_file_id)
     or (old.printed_at is not null and new.printed_at is distinct from old.printed_at)
     or (old.family_visible_from is not null and new.family_visible_from is distinct from old.family_visible_from) then
    raise exception 'an issued document is frozen'
      using errcode = 'insufficient_privilege', hint = 'documents_issue';
  end if;
  return new;
end;
$$;
revoke execute on function public.issued_documents_guard() from public, anon, authenticated, service_role;
create trigger issued_documents_guard before update or delete on public.issued_documents
  for each row execute function public.issued_documents_guard();

create table public.issue_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  section_id uuid not null,
  kind text not null,
  title text not null,
  note text,
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references auth.users(id) on delete set null,
  foreign key (section_id, school_id) references public.sections (id, school_id),
  constraint issue_requests_kind_check check (public.documents_kind_code(kind) is not null),
  constraint issue_requests_title_check check (title = btrim(title) and char_length(title) between 1 and 200),
  constraint issue_requests_note_check check (note is null or (note = btrim(note) and char_length(note) between 1 and 1000)),
  constraint issue_requests_closed_check check ((closed_at is null) = (closed_by is null))
);
comment on table public.issue_requests is
  '"Send to the principal": a Class teacher asks whoever issues for a Section''s report cards ("Report cards for 8-B: 35 to issue" in "Waiting for you"). Closed when they are issued or sent back. Read by the sender, by whoever holds reports.issue and by the admin.';
alter table public.issue_requests enable row level security;
create unique index issue_requests_one_open on public.issue_requests (section_id, kind) where closed_at is null;
create index issue_requests_school_idx on public.issue_requests (school_id);

-- ─── §6 who reads what ──────────────────────────────────────────────────────

-- What the signed-in person may do with a working document: 'own', 'edit',
-- 'view', or nothing. Only while they are current staff of its school; a
-- document in the Deleted list is still read by them, so they can see it
-- there.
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

-- Whether the signed-in person may read an issued document: staff who reach
-- the child by the details rule, the issuer, the admin, or any current staff
-- for a school-wide document.
create or replace function public.issued_document_readable(p_issue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.issued_documents i
     where i.id = p_issue and public.is_school_staff(i.school_id)
       and (i.student_id is null
            or i.issued_by = (select auth.uid())
            or public.is_admin(i.school_id)
            or i.student_id in (select public.children_in_scope('pupils.details')))
  );
$$;
revoke execute on function public.issued_document_readable(uuid) from public, anon;
grant execute on function public.issued_document_readable(uuid) to authenticated;
comment on function public.issued_document_readable(uuid) is
  'Whether the signed-in member of staff may read an issued document: by the child''s details rule, as its issuer, as the admin, or any current staff for a school-wide document.';

-- Whether the signed-in person may read a file: their own upload while they
-- are staff, or a file that something they may read refers to.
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

grant select on public.files to authenticated;
create policy files_read on public.files for select to authenticated
  using (public.file_readable(id));

grant select on public.workspace_documents to authenticated;
create policy workspace_documents_read on public.workspace_documents for select to authenticated
  using (public.document_access(id) is not null);

grant select on public.document_versions to authenticated;
create policy document_versions_read on public.document_versions for select to authenticated
  using (public.document_access(document_id) is not null);

grant select on public.document_shares to authenticated;
create policy document_shares_read on public.document_shares for select to authenticated
  using (public.document_access(document_id) is not null);

grant select on public.document_comments to authenticated;
create policy document_comments_read on public.document_comments for select to authenticated
  using (public.document_access(document_id) is not null);

grant select on public.document_layouts to authenticated;
create policy document_layouts_read on public.document_layouts for select to authenticated
  using (public.is_school_staff(school_id) and (status = 'active' or public.is_admin(school_id)));

grant select on public.document_settings to authenticated;
create policy document_settings_read on public.document_settings for select to authenticated
  using (public.is_school_staff(school_id));

grant select on public.issued_documents to authenticated;
-- The same rule as issued_document_readable(), written out so the child
-- scope is worked out once per read rather than once per row (a school holds
-- tens of thousands of report cards).
create policy issued_documents_read on public.issued_documents for select to authenticated
  using (
    public.is_school_staff(school_id)
    and (student_id is null
         or issued_by = (select auth.uid())
         or public.is_admin(school_id)
         or student_id in (select public.children_in_scope('pupils.details')))
  );

grant select on public.issue_requests to authenticated;
create policy issue_requests_read on public.issue_requests for select to authenticated
  using (
    public.is_school_staff(school_id)
    and (sent_by = (select auth.uid()) or public.is_admin(school_id) or public.has_ability(school_id, 'reports.issue'))
  );

-- The public verification page, reached from the QR on every page: the
-- school, the kind, the number, the date and whether it is valid or was
-- replaced. Nothing about a child. Only for issues whose printing is done.
-- Like the public admission page (admission_public_page), Rahat's server
-- calls it with the secret key: no full-power function is open to anon.
create or replace function public.verify_document(p_code text)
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

-- A parent's issued documents for one child: those the family may see now,
-- printed, for a child of a link they confirmed.
create or replace function public.parent_child_documents(p_student uuid)
returns table (id uuid, kind text, number text, title text, issued_on date, storage_path text, replaced boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.kind, i.number, i.title, i.issued_on, f.storage_path,
         exists (select 1 from public.issued_documents n where n.replaces_id = i.id and n.pdf_file_id is not null)
  from public.issued_documents i
  join public.files f on f.id = i.pdf_file_id
  where i.student_id = p_student
    and public.is_guardian_of(i.school_id, p_student)
    and i.family_visible_from is not null and i.family_visible_from <= now()
  order by i.issued_on desc, i.number desc;
$$;
revoke execute on function public.parent_child_documents(uuid) from public, anon;
grant execute on function public.parent_child_documents(uuid) to authenticated;
comment on function public.parent_child_documents(uuid) is
  'A confirmed parent''s issued documents for one child: printed, released to the family, newest first, each with the PDF''s path for a short-lived link and whether a correction replaced it.';

-- ─── §7 the writes ──────────────────────────────────────────────────────────

-- A working document the signed-in person may change, by the access asked.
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

-- A body's fingerprint, as the database sets it.
create or replace function public.documents_fingerprint(p_body jsonb) returns text
language sql immutable security definer set search_path = '' as $$
  select encode(sha256(convert_to(p_body::text, 'UTF8')), 'hex');
$$;
revoke execute on function public.documents_fingerprint(jsonb) from public, anon, authenticated, service_role;
comment on function public.documents_fingerprint(jsonb) is
  'The sha256 in hex of a document body''s JSON text. Called only by the documents functions.';

-- Record a file the person uploaded through a one-time link, once the
-- storage service has it: <school_id>/uploads/<user_id>/<file_id>.<ext>.
-- The fingerprint is computed by Rahat's server from the stored bytes.
create or replace function public.record_upload(p_school_id uuid, p_file_id uuid, p_original_name text, p_sha256 text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.documents_staff_check(p_school_id);
  v_prefix text := p_school_id::text || '/uploads/' || v_me::text || '/' || p_file_id::text || '.';
  o record;
begin
  select so.name, so.metadata ->> 'mimetype' as content_type, (so.metadata ->> 'size')::bigint as size_bytes
    into o
    from storage.objects so
   where so.bucket_id = 'workspace-files' and left(so.name, char_length(v_prefix)) = v_prefix
     and substr(so.name, char_length(v_prefix) + 1) ~ '^[a-z0-9]{1,5}$'
   limit 1;
  if o.name is null or o.size_bytes is null or o.size_bytes not between 1 and 26214400 then
    raise exception 'this upload has not arrived, or is larger than 25 MB'
      using errcode = 'no_data_found', hint = 'documents_file';
  end if;
  insert into public.files (id, school_id, storage_path, content_type, size_bytes, sha256, original_name, uploaded_by)
  values (p_file_id, p_school_id, o.name, o.content_type, o.size_bytes, p_sha256, btrim(p_original_name), v_me)
  on conflict (id) do nothing;
  if not exists (select 1 from public.files f where f.id = p_file_id and f.uploaded_by = v_me) then
    raise exception 'this file is not yours'
      using errcode = 'insufficient_privilege', hint = 'documents_file';
  end if;
  return p_file_id;
end;
$$;
revoke execute on function public.record_upload(uuid, uuid, text, text) from public, anon;
grant execute on function public.record_upload(uuid, uuid, text, text) to authenticated;
comment on function public.record_upload(uuid, uuid, text, text) is
  'Records a file the signed-in member of staff uploaded to workspace-files at <school>/uploads/<user>/<file>.<ext>, once the storage service has it, with the fingerprint Rahat''s server computed. Recording it again answers the same id. Returns the file''s id.';

-- Record a file Rahat's server made (an issued document's PDF) or put in a
-- folder of its own (an example card, a logo). The service role only.
create or replace function public.record_server_file(
  p_school_id uuid, p_file_id uuid, p_storage_path text, p_content_type text,
  p_size_bytes bigint, p_sha256 text, p_original_name text, p_uploaded_by uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.files (id, school_id, storage_path, content_type, size_bytes, sha256, original_name, uploaded_by)
  values (p_file_id, p_school_id, p_storage_path, p_content_type, p_size_bytes, p_sha256, p_original_name, p_uploaded_by);
  return p_file_id;
end;
$$;
revoke execute on function public.record_server_file(uuid, uuid, text, text, bigint, text, text, uuid) from public, anon, authenticated;
grant execute on function public.record_server_file(uuid, uuid, text, text, bigint, text, text, uuid) to service_role;
comment on function public.record_server_file(uuid, uuid, text, text, bigint, text, text, uuid) is
  'Records a file Rahat''s server stored in workspace-files itself: an issued PDF it printed, an example card or a logo it put there for the admin. The service role only.';

-- Create a document (with its first version) or an upload in the person's
-- own Workspace.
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

-- The save itself, after the checks; also the first version of a new document.
create or replace function public.save_document_version_unchecked(
  p_document uuid, p_school_id uuid, p_body jsonb, p_name text, p_by uuid
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_no integer;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object' or octet_length(p_body::text) > 2097152 then
    raise exception 'a document is Rahat''s JSON, at most 2 MB'
      using errcode = 'check_violation', hint = 'documents_body';
  end if;
  update public.workspace_documents d set version_no = d.version_no + 1
   where d.id = p_document returning d.version_no into v_no;
  insert into public.document_versions (document_id, school_id, version_no, body, fingerprint, name, saved_by)
  values (p_document, p_school_id, v_no, p_body, public.documents_fingerprint(p_body), nullif(btrim(p_name), ''), p_by);
  return v_no;
end;
$$;
revoke execute on function public.save_document_version_unchecked(uuid, uuid, jsonb, text, uuid) from public, anon, authenticated, service_role;
comment on function public.save_document_version_unchecked(uuid, uuid, jsonb, text, uuid) is
  'Writes the next version of a document. Called only by the documents functions, after their checks.';

revoke execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) from public, anon;
grant execute on function public.create_document(uuid, text, text, jsonb, uuid, boolean) to authenticated;
comment on function public.create_document(uuid, text, text, jsonb, uuid, boolean) is
  'Creates a Rahat document (with its first version) or an upload (from a file the person recorded) in the signed-in member of staff''s own Workspace. Returns its id.';

-- Take or renew the lock: two minutes, renewed while the editor is open.
-- Someone else's lock is refused unless they let it lapse, or the person
-- takes over after asking (the screen asks first).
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

create or replace function public.unlock_document(p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.workspace_documents d set locked_by = null, locked_until = null
   where d.id = p_document and d.locked_by = (select auth.uid());
end;
$$;
revoke execute on function public.unlock_document(uuid) from public, anon;
grant execute on function public.unlock_document(uuid) to authenticated;
comment on function public.unlock_document(uuid) is
  'Lets go of the lock the signed-in person holds on a document; nothing if they do not hold it.';

-- Save a new version: only while holding the lock, and only on top of the
-- version the person last saw. A save against an older version is refused,
-- so the screen offers "Save as a copy" and no change is lost.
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

create or replace function public.rename_document(p_document uuid, p_title text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'edit');
begin
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  update public.workspace_documents d set title = btrim(p_title) where d.id = v.id;
end;
$$;
revoke execute on function public.rename_document(uuid, text) from public, anon;
grant execute on function public.rename_document(uuid, text) to authenticated;
comment on function public.rename_document(uuid, text) is
  'Renames a document the signed-in person may edit.';

-- Share by name, to view or to edit, with current staff of the school only.
-- The owner shares; sharing again changes the access.
create or replace function public.share_document(p_document uuid, p_user uuid, p_access text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'own');
begin
  if p_access not in ('view', 'edit') or p_user is null or p_user = v.owner_id
     or not exists (
       select 1 from public.staff st
        where st.user_id = p_user and st.school_id = v.school_id
          and (st.left_on is null or st.left_on >= (now() at time zone 'Asia/Kolkata')::date)
     ) then
    raise exception 'a document is shared, to view or to edit, with the school''s current staff'
      using errcode = 'check_violation', hint = 'documents_share';
  end if;
  insert into public.document_shares (document_id, school_id, user_id, access, shared_by)
  values (v.id, v.school_id, p_user, p_access, (select auth.uid()))
  on conflict (document_id, user_id) do update set access = excluded.access, shared_by = excluded.shared_by, shared_at = now();
end;
$$;
revoke execute on function public.share_document(uuid, uuid, text) from public, anon;
grant execute on function public.share_document(uuid, uuid, text) to authenticated;
comment on function public.share_document(uuid, uuid, text) is
  'The owner shares a document by name, to view or to edit, with one of the school''s current staff (hint documents_share otherwise). Sharing again changes the access.';

-- The owner stops sharing with someone, or a person leaves a document
-- shared with them.
create or replace function public.unshare_document(p_document uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype :=
    public.documents_for_change(p_document, case when p_user = (select auth.uid()) then 'view' else 'own' end);
begin
  delete from public.document_shares sh where sh.document_id = v.id and sh.user_id = p_user;
  update public.workspace_documents d set locked_by = null, locked_until = null
   where d.id = v.id and d.locked_by = p_user;
end;
$$;
revoke execute on function public.unshare_document(uuid, uuid) from public, anon;
grant execute on function public.unshare_document(uuid, uuid) to authenticated;
comment on function public.unshare_document(uuid, uuid) is
  'The owner stops sharing a document with someone, or a person removes a document shared with them from their own list; any lock that person held goes with it.';

create or replace function public.comment_on_document(p_document uuid, p_body text, p_anchor jsonb default '{}'::jsonb, p_parent uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'view');
  v_id uuid;
begin
  if p_body is null or btrim(p_body) = '' or char_length(btrim(p_body)) > 2000
     or p_anchor is null or jsonb_typeof(p_anchor) <> 'object' or octet_length(p_anchor::text) > 4000
     or (p_parent is not null and not exists (
       select 1 from public.document_comments c where c.id = p_parent and c.document_id = v.id and c.parent_id is null
     )) then
    raise exception 'a comment is one to 2,000 characters, on this document'
      using errcode = 'check_violation', hint = 'documents_comment';
  end if;
  insert into public.document_comments (document_id, school_id, author_id, parent_id, anchor, body)
  values (v.id, v.school_id, (select auth.uid()), p_parent, p_anchor, btrim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.comment_on_document(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.comment_on_document(uuid, text, jsonb, uuid) to authenticated;
comment on function public.comment_on_document(uuid, text, jsonb, uuid) is
  'Anyone who may open a document comments on it, anchored outside it, or replies to a comment. Returns the comment''s id.';

create or replace function public.resolve_comment(p_comment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.document_comments%rowtype;
  v public.workspace_documents%rowtype;
begin
  select * into c from public.document_comments x where x.id = p_comment and x.parent_id is null;
  if c.id is null then
    raise exception 'no such comment'
      using errcode = 'check_violation', hint = 'documents_comment';
  end if;
  v := public.documents_for_change(c.document_id, case when c.author_id = (select auth.uid()) then 'view' else 'edit' end);
  update public.document_comments x set resolved_at = now(), resolved_by = (select auth.uid())
   where x.id = c.id and x.resolved_at is null;
end;
$$;
revoke execute on function public.resolve_comment(uuid) from public, anon;
grant execute on function public.resolve_comment(uuid) to authenticated;
comment on function public.resolve_comment(uuid) is
  'Resolves a comment thread: its author, or anyone who may edit the document.';

-- Deleting puts a document in the Deleted list for 30 days, for everyone it
-- was shared with too; the owner restores it within them.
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

create or replace function public.restore_document(p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.workspace_documents%rowtype := public.documents_for_change(p_document, 'deleted');
begin
  if v.owner_id <> (select auth.uid()) then
    raise exception 'only the owner restores a document'
      using errcode = 'insufficient_privilege', hint = 'documents_no_access';
  end if;
  update public.workspace_documents d set deleted_at = null, deleted_by = null where d.id = v.id;
end;
$$;
revoke execute on function public.restore_document(uuid) from public, anon;
grant execute on function public.restore_document(uuid) to authenticated;
comment on function public.restore_document(uuid) is
  'The owner restores a document from the Deleted list.';

-- On the clock: documents in the Deleted list for more than 30 days go for
-- good, with their versions, shares and comments. Their uploads are then
-- erased by documents_claim_unused_uploads() below. The service role only;
-- returns how many.
create or replace function public.documents_purge_deleted(p_limit integer default 500) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  with gone as (
    delete from public.workspace_documents d
     where d.id in (
       select x.id from public.workspace_documents x
        where x.deleted_at < now() - interval '30 days'
          and not exists (select 1 from public.issued_documents i where i.source_document_id = x.id)
        order by x.deleted_at limit greatest(p_limit, 1)
     )
    returning d.id
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;
revoke execute on function public.documents_purge_deleted(integer) from public, anon, authenticated;
grant execute on function public.documents_purge_deleted(integer) to service_role;
comment on function public.documents_purge_deleted(integer) is
  'For Rahat''s clock: removes documents deleted more than 30 days ago, with their versions, shares and comments, except one an issued document came from. Returns how many. The service role only.';

-- Whether anything still refers to a file: a working document (an upload, or
-- the original beside a document made from it), a layout's example card, the
-- school's logo, or an issued document's PDF.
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

-- On the clock, after documents_purge_deleted(): claims the uploads nothing
-- refers to any more, 30 days after they arrived, so nothing can refer to
-- them again, and answers every claimed upload whose bytes are not yet
-- confirmed gone (so a failed erase is tried again on the next run). Rahat's
-- server removes those bytes through the Storage API, then calls
-- documents_uploads_erased(). The service role only.
create or replace function public.documents_claim_unused_uploads(p_limit integer default 200)
returns table (file_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
begin
  update public.files f set erasing_since = now()
   where f.id in (
     select x.id from public.files x
      where x.erasing_since is null
        and split_part(x.storage_path, '/', 2) = 'uploads'
        and x.uploaded_at < now() - interval '30 days'
        and not public.documents_file_in_use(x.id)
      order by x.uploaded_at
      limit greatest(p_limit, 1)
   );
  return query
    select f.id, f.storage_path from public.files f
     where f.erasing_since is not null and f.erased_at is null
     order by f.erasing_since, f.id
     limit greatest(p_limit, 1);
end;
$$;
revoke execute on function public.documents_claim_unused_uploads(integer) from public, anon, authenticated;
grant execute on function public.documents_claim_unused_uploads(integer) to service_role;
comment on function public.documents_claim_unused_uploads(integer) is
  'For Rahat''s clock: claims for erasing the uploads nothing refers to, 30 days after they arrived, and answers every claimed upload not yet confirmed erased, with its path in workspace-files. The service role only.';

-- Rahat's server confirms it removed these uploads' bytes from the bucket.
create or replace function public.documents_uploads_erased(p_files uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.files f set erased_at = now()
   where f.id = any (p_files) and f.erasing_since is not null and f.erased_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.documents_uploads_erased(uuid[]) from public, anon, authenticated;
grant execute on function public.documents_uploads_erased(uuid[]) to service_role;
comment on function public.documents_uploads_erased(uuid[]) is
  'For Rahat''s server, after it removed the bytes through the Storage API: marks those claimed uploads erased. Returns how many. The service role only.';

-- The admin hands a leaver's documents to a member of current staff
-- (decision 19). Only from someone who is no longer current staff.
create or replace function public.hand_over_documents(p_school_id uuid, p_from_user uuid, p_to_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin hands documents over'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if exists (select 1 from public.staff st where st.user_id = p_from_user and st.school_id = p_school_id
              and (st.left_on is null or st.left_on >= v_today))
     or not exists (select 1 from public.staff st where st.user_id = p_to_user and st.school_id = p_school_id
                     and (st.left_on is null or st.left_on >= v_today)) then
    raise exception 'documents pass from someone who has left to someone on the staff today'
      using errcode = 'check_violation', hint = 'documents_share';
  end if;
  update public.workspace_documents d set owner_id = p_to_user, locked_by = null, locked_until = null
   where d.school_id = p_school_id and d.owner_id = p_from_user;
  get diagnostics v_count = row_count;
  delete from public.document_shares sh
   where sh.school_id = p_school_id and sh.user_id = p_to_user
     and sh.document_id in (select d.id from public.workspace_documents d where d.owner_id = p_to_user);
  return v_count;
end;
$$;
revoke execute on function public.hand_over_documents(uuid, uuid, uuid) from public, anon;
grant execute on function public.hand_over_documents(uuid, uuid, uuid) to authenticated;
comment on function public.hand_over_documents(uuid, uuid, uuid) is
  'The admin hands every document of someone who has left to a member of current staff (decision 19). Returns how many moved.';

-- School set-up › Documents, for the admin.
create or replace function public.set_document_settings(
  p_school_id uuid, p_number_prefix text, p_font text, p_logo_file_id uuid default null, p_letterhead jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin sets its documents'' look'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if (p_number_prefix is not null and p_number_prefix !~ '^[A-Z0-9]{2,10}$')
     or p_font is null or p_font not in ('tinos', 'carlito', 'arimo', 'caladea')
     or p_letterhead is null or octet_length(p_letterhead::text) > 65536 or jsonb_typeof(p_letterhead) <> 'object'
     or (p_logo_file_id is not null and not exists (
       select 1 from public.files f where f.id = p_logo_file_id and f.school_id = p_school_id
         and f.erasing_since is null and f.content_type in ('image/png', 'image/jpeg', 'image/webp'))) then
    raise exception 'a prefix is 2 to 10 capital letters or digits, the font one of the four, the logo an image'
      using errcode = 'check_violation', hint = 'documents_settings';
  end if;
  -- An issued number never changes, so a prefix in use stays.
  if exists (select 1 from public.document_settings ds where ds.school_id = p_school_id
              and ds.number_prefix is distinct from p_number_prefix)
     and exists (select 1 from public.issued_documents i where i.school_id = p_school_id) then
    raise exception 'the number prefix is fixed once documents have been issued with it'
      using errcode = 'check_violation', hint = 'documents_settings';
  end if;
  insert into public.document_settings (school_id, number_prefix, font, logo_file_id, letterhead, updated_by)
  values (p_school_id, p_number_prefix, p_font, p_logo_file_id, p_letterhead, (select auth.uid()))
  on conflict (school_id) do update
    set number_prefix = excluded.number_prefix, font = excluded.font, logo_file_id = excluded.logo_file_id,
        letterhead = excluded.letterhead, updated_by = excluded.updated_by;
end;
$$;
revoke execute on function public.set_document_settings(uuid, text, text, uuid, jsonb) from public, anon;
grant execute on function public.set_document_settings(uuid, text, text, uuid, jsonb) to authenticated;
comment on function public.set_document_settings(uuid, text, text, uuid, jsonb) is
  'The admin sets the school''s document look: the issue number''s prefix (fixed once anything is issued), the font, the logo (an image the school uploaded) and the letterhead.';

-- A layout's body and its unplaced list, as the table keeps them.
create or replace function public.documents_layout_body_ok(p_body jsonb, p_unplaced jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select p_body is not null and jsonb_typeof(p_body) = 'object' and octet_length(p_body::text) <= 2097152
     and (p_unplaced is null or jsonb_typeof(p_unplaced) = 'array');
$$;
revoke execute on function public.documents_layout_body_ok(jsonb, jsonb) from public, anon, authenticated, service_role;
comment on function public.documents_layout_body_ok(jsonb, jsonb) is
  'Whether a layout''s body is Rahat''s JSON object of at most 2 MB and its unplaced list an array. Called only by the documents functions.';

-- The admin saves a layout as a draft: by hand, from CBSE's layouts, or as
-- Rahat rebuilt it from the school's example card (what it could not place
-- listed in unplaced). A change to an active layout is a new draft naming it.
create or replace function public.save_layout_draft(
  p_school_id uuid, p_kind text, p_name text, p_body jsonb, p_source text,
  p_example_file_id uuid default null, p_unplaced jsonb default '[]'::jsonb, p_replaces uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin makes its layouts'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if public.documents_kind_code(p_kind) is null
     or p_name is null or btrim(p_name) = '' or char_length(btrim(p_name)) > 100
     or p_source is null or p_source not in ('cbse_hpc', 'example', 'blank')
     or (p_source = 'example') <> (p_example_file_id is not null)
     or not public.documents_layout_body_ok(p_body, p_unplaced)
     or (p_example_file_id is not null and not exists (
           select 1 from public.files f where f.id = p_example_file_id and f.school_id = p_school_id
             and f.erasing_since is null))
     or (p_replaces is not null and not exists (
           select 1 from public.document_layouts l where l.id = p_replaces and l.school_id = p_school_id
             and l.kind = p_kind)) then
    raise exception 'a layout has a kind, a name of one to 100 characters, Rahat''s JSON, its source, and replaces one of this school''s of the same kind'
      using errcode = 'check_violation', hint = 'documents_layout';
  end if;
  insert into public.document_layouts (school_id, kind, name, body, source, example_file_id, unplaced, replaces_id, made_by)
  values (p_school_id, p_kind, btrim(p_name), p_body, p_source, p_example_file_id, coalesce(p_unplaced, '[]'::jsonb), p_replaces, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.save_layout_draft(uuid, text, text, jsonb, text, uuid, jsonb, uuid) from public, anon;
grant execute on function public.save_layout_draft(uuid, text, text, jsonb, text, uuid, jsonb, uuid) to authenticated;
comment on function public.save_layout_draft(uuid, text, text, jsonb, text, uuid, jsonb, uuid) is
  'The admin saves a draft layout (by hand, from CBSE''s layouts, or rebuilt from the school''s example card). Returns its id.';

-- A draft changes only while it is a draft.
create or replace function public.change_layout_draft(p_layout uuid, p_body jsonb, p_unplaced jsonb default '[]'::jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.document_layouts%rowtype;
begin
  select * into l from public.document_layouts x where x.id = p_layout;
  if l.id is null or not public.is_admin(l.school_id) then
    raise exception 'only the school''s admin changes its layouts'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if l.status <> 'draft' or not public.documents_layout_body_ok(p_body, p_unplaced) then
    raise exception 'only a draft changes, to Rahat''s JSON (save a new draft to change an active layout)'
      using errcode = 'check_violation', hint = 'documents_layout';
  end if;
  update public.document_layouts x set body = p_body, unplaced = coalesce(p_unplaced, '[]'::jsonb) where x.id = l.id;
end;
$$;
revoke execute on function public.change_layout_draft(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.change_layout_draft(uuid, jsonb, jsonb) to authenticated;
comment on function public.change_layout_draft(uuid, jsonb, jsonb) is
  'The admin changes a draft layout; an active or retired one is refused (hint documents_layout).';

-- Activate a draft, or an old version again: the active one of the same kind
-- and name retires. Nothing unplaced may be left.
create or replace function public.activate_layout(p_layout uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.document_layouts%rowtype;
begin
  select * into l from public.document_layouts x where x.id = p_layout;
  if l.id is null or not public.is_admin(l.school_id) then
    raise exception 'only the school''s admin activates its layouts'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if l.status = 'active' then
    return;
  end if;
  if jsonb_array_length(l.unplaced) > 0 then
    raise exception 'place everything Rahat could not place before activating'
      using errcode = 'check_violation', hint = 'documents_layout';
  end if;
  update public.document_layouts x set status = 'retired', retired_at = now()
   where x.school_id = l.school_id and x.kind = l.kind and x.name = l.name and x.status = 'active';
  update public.document_layouts x
     set status = 'active', activated_by = (select auth.uid()), activated_at = now(), retired_at = null
   where x.id = l.id;
end;
$$;
revoke execute on function public.activate_layout(uuid) from public, anon;
grant execute on function public.activate_layout(uuid) to authenticated;
comment on function public.activate_layout(uuid) is
  'The admin activates a draft layout, or an old version again; the active one of the same kind and name retires. Refused while anything is unplaced.';

-- Who may issue a document about a child, or a school-wide one.
create or replace function public.documents_may_issue(s uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_school_staff(s) and (
    public.is_admin(s)
    or (p_student is null and public.has_ability(s, 'reports.issue'))
    or (p_student is not null and p_student in (select public.children_in_scope('reports.issue')))
  );
$$;
revoke execute on function public.documents_may_issue(uuid, uuid) from public, anon;
grant execute on function public.documents_may_issue(uuid, uuid) to authenticated;
comment on function public.documents_may_issue(uuid, uuid) is
  'Whether the signed-in person may issue a document about this child (or a school-wide one when empty): the admin, or whoever holds reports.issue for the child or the school (decision 8).';

-- Issue, part one: the number and date, before the PDF is printed with them.
-- The code is made by Rahat's server and only its sha256 is kept.
create or replace function public.start_issue(
  p_school_id uuid, p_kind text, p_title text, p_student uuid, p_layout uuid,
  p_source_document uuid, p_replaces uuid, p_code_hash text
) returns table (id uuid, number text, issued_on date)
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_session_name text;
  v_prefix text;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not public.documents_may_issue(p_school_id, p_student) then
    raise exception 'you do not issue this school''s documents for this child'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if public.documents_kind_code(p_kind) is null
     or (p_kind in ('report_card', 'certificate') and p_student is null)
     or (p_kind = 'circular' and p_student is not null) then
    raise exception 'a report card or certificate is about a child, a circular is the school''s, a letter either'
      using errcode = 'check_violation', hint = 'documents_kind';
  end if;
  if p_title is null or btrim(p_title) = '' or char_length(btrim(p_title)) > 200 then
    raise exception 'a title is one to 200 characters'
      using errcode = 'check_violation', hint = 'documents_title';
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'the verification code''s hash is 64 hex characters'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  select ds.number_prefix into v_prefix from public.document_settings ds where ds.school_id = p_school_id;
  if v_prefix is null then
    raise exception 'set the school''s number prefix in School set-up first'
      using errcode = 'check_violation', hint = 'documents_no_prefix';
  end if;
  select sch.current_session_id, ses.name into v_session, v_session_name
    from public.schools sch join public.academic_sessions ses on ses.id = sch.current_session_id
   where sch.id = p_school_id;
  if v_session is null
     or (p_student is not null and not exists (select 1 from public.students st where st.id = p_student and st.school_id = p_school_id))
     or (p_layout is not null and not exists (
           select 1 from public.document_layouts l where l.id = p_layout and l.school_id = p_school_id and l.status = 'active' and l.kind = p_kind))
     or (p_source_document is not null and public.document_access(p_source_document) is null)
     or (p_replaces is not null and not exists (
           select 1 from public.issued_documents r where r.id = p_replaces and r.school_id = p_school_id
             and r.kind = p_kind and r.student_id is not distinct from p_student and r.pdf_file_id is not null
             and not exists (select 1 from public.issued_documents n where n.replaces_id = r.id))) then
    raise exception 'an issue needs the current session, and its child, layout, document and the printed issue it replaces (not yet replaced) from this school'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  -- One number at a time per school, kind and session: no gaps, no repeats.
  perform pg_advisory_xact_lock(hashtextextended('documents.numbers:' || p_school_id::text || ':' || p_kind || ':' || v_session::text, 0));
  select coalesce(max(i.seq), 0) + 1 into v_seq from public.issued_documents i
   where i.school_id = p_school_id and i.kind = p_kind and i.session_id = v_session;
  v_number := v_prefix || '/' || public.documents_kind_code(p_kind) || '/' || v_session_name || '/' || lpad(v_seq::text, 4, '0');
  insert into public.issued_documents (school_id, kind, session_id, seq, number, title, issued_on, issued_by, student_id,
                                       layout_id, source_document_id, replaces_id, verification_hash)
  values (p_school_id, p_kind, v_session, v_seq, v_number, btrim(p_title), v_today, (select auth.uid()), p_student,
          p_layout, p_source_document, p_replaces, p_code_hash)
  returning issued_documents.id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (p_school_id, public.my_staff_id(p_school_id), 'issued_document', v_id, 'document.issued',
          jsonb_build_object('kind', p_kind, 'number', v_number, 'replaces', p_replaces));
  return query select v_id, v_number, v_today;
end;
$$;
revoke execute on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text) to authenticated;
comment on function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text) is
  'Issue, part one, by whoever may issue (documents_may_issue): numbers the document PREFIX/CODE/SESSION/0001 without gaps, dates it today in India, keeps the verification code''s hash and writes one ledger line. The PDF is printed with these and filed by finish_issue().';

-- Issue, part two: the PDF printed once is filed, by Rahat's server.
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

-- "Send to the principal": the Class teacher of a Section asks whoever
-- issues for its report cards. One open request per Section and kind.
create or replace function public.send_for_issue(p_section uuid, p_kind text, p_title text, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_id uuid;
begin
  select sec.school_id into v_school from public.sections sec where sec.id = p_section;
  if v_school is null or not exists (
    select 1 from public.my_responsibilities() r
     where r.school_id = v_school and r.code = 'class_teacher' and r.section_id = p_section
  ) then
    raise exception 'only the Class teacher of this Section sends its documents to be issued'
      using errcode = 'insufficient_privilege', hint = 'documents_not_class_teacher';
  end if;
  insert into public.issue_requests (school_id, section_id, kind, title, note, sent_by)
  values (v_school, p_section, p_kind, btrim(p_title), nullif(btrim(p_note), ''), (select auth.uid()))
  on conflict (section_id, kind) where closed_at is null
  do update set title = excluded.title, note = excluded.note, sent_by = excluded.sent_by, sent_at = now()
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.send_for_issue(uuid, text, text, text) from public, anon;
grant execute on function public.send_for_issue(uuid, text, text, text) to authenticated;
comment on function public.send_for_issue(uuid, text, text, text) is
  '"Send to the principal": the Class teacher of a Section asks whoever issues for its documents of a kind. Sending again updates the open request. Returns its id.';

create or replace function public.close_issue_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.issue_requests%rowtype;
begin
  select * into r from public.issue_requests x where x.id = p_request and x.closed_at is null;
  if r.id is null or not (
    public.is_admin(r.school_id) or public.has_ability(r.school_id, 'reports.issue') or r.sent_by = (select auth.uid())
  ) then
    raise exception 'no such open request for you'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  update public.issue_requests x set closed_at = now(), closed_by = (select auth.uid()) where x.id = r.id;
end;
$$;
revoke execute on function public.close_issue_request(uuid) from public, anon;
grant execute on function public.close_issue_request(uuid) to authenticated;
comment on function public.close_issue_request(uuid) is
  'Closes an open "Send to the principal" request: whoever issues, the admin, or its sender.';

-- After the parent-teacher meeting, in the same tap as the remarks (Q3 a):
-- the Class teacher releases the Section's printed report cards to the
-- families of the children placed in it today. Returns how many.
create or replace function public.release_section_report_cards(p_section uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_count integer;
begin
  select sec.school_id into v_school from public.sections sec where sec.id = p_section;
  if v_school is null or not exists (
    select 1 from public.my_responsibilities() r
     where r.school_id = v_school and r.code = 'class_teacher' and r.section_id = p_section
  ) then
    raise exception 'only the Class teacher of this Section releases its report cards'
      using errcode = 'insufficient_privilege', hint = 'documents_not_class_teacher';
  end if;
  update public.issued_documents i set family_visible_from = now()
   where i.school_id = v_school and i.kind = 'report_card'
     and i.session_id = (select sch.current_session_id from public.schools sch where sch.id = v_school)
     and i.pdf_file_id is not null and i.family_visible_from is null
     and i.student_id in (
       select e.student_id from public.enrollments e
        where e.school_id = v_school and e.section_id = p_section
          and e.valid_from <= v_today and (e.valid_to is null or e.valid_to >= v_today)
     );
  get diagnostics v_count = row_count;
  if v_count > 0 then
    insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
    values (v_school, public.my_staff_id(v_school), 'section', p_section, 'report_cards.released',
            jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$$;
revoke execute on function public.release_section_report_cards(uuid) from public, anon;
grant execute on function public.release_section_report_cards(uuid) to authenticated;
comment on function public.release_section_report_cards(uuid) is
  'The Class teacher of a Section, after the parent-teacher meeting and in the same tap as share_section_remarks(), releases this session''s printed report cards of the children placed in it today to their families. Returns how many.';

reset lock_timeout;
