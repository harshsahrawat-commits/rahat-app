-- Files added to a notice to families (the owner, 22 December 2026).
--
-- WHY. Mrs Rao (teacher; Class teacher of 4-A) gives out the zoo trip's form
-- on paper. Some children lose it, and some forget to give it at home. The
-- owner: "we do want to also give the employees of the school the capability
-- to upload something through Rahat as well. And therefore it reaches the
-- parent." Today a notice carries only a document the school issued in Rahat
-- (20261111060000), so a sheet made anywhere else, or a photo of it, cannot go
-- with one. Homework's worksheets already work this way (20261223110000).
--
-- WHAT IT DOES.
--   §1 notice_added_files: up to five PDFs or photos on a notice to families,
--      in the sender's order.
--   §2 notice_files_open_to_me(): who may open them. Whoever on the staff
--      reads what a notice carries today (20261201140000): its sender, the
--      admin, the principal, and whoever holds a leaver's notice; and a
--      confirmed parent of a child it reached, for as long as the notice's
--      words are on that parent's page: until it is withdrawn, or a year old.
--   §3 send_notice_with_files(): send_notice(), or send_notice_carrying()
--      when the notice also carries an issued document or asks each family
--      for a file, and the files with it, all in one transaction. They
--      may go to any audience a notice to families may, a house, club or team
--      included (20261223095000).
--   §4 notice_added_file(): where one file's bytes are, for whoever may open
--      it. The buckets stay closed; Rahat's server fetches the bytes.
--   §5 documents_file_in_use() counts these files, so the clock never erases
--      one a notice carries.
--
-- WHAT IT DOES NOT DO. A notice to staff takes no added files; it carries a
-- template, as before. Nothing records who opened a file (F-076). Nothing is
-- read by an AI model.
--
-- REFUSALS carry a hint the screens put into words: notice_added_files,
-- beside send_notice()'s and send_notice_carrying()'s own.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. It adds a table and new functions, and
-- replaces documents_file_in_use() with a wider answer. The functions the
-- deployed app sends with are not touched.
--
-- Its reverse is supabase/reverse/20261224210000_files_added_to_a_notice.sql.

set lock_timeout = '10s';

-- ─── §1 the files ────────────────────────────────────────────────────────────

create table public.notice_added_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  notice_id uuid not null,
  file_id uuid not null,
  position smallint not null,
  -- As the upload was named and checked, so a list needs no read of files.
  name text not null,
  content_type text not null,
  foreign key (notice_id, school_id) references public.notices (id, school_id) on delete cascade,
  foreign key (file_id, school_id) references public.files (id, school_id),
  constraint notice_added_files_place_key unique (notice_id, position),
  constraint notice_added_files_once_key unique (notice_id, file_id),
  constraint notice_added_files_position_check check (position between 1 and 5),
  constraint notice_added_files_type_check check (content_type in ('application/pdf', 'image/jpeg', 'image/png'))
);
comment on table public.notice_added_files is
  'The PDFs and photos a member of staff added to a notice to families, up to five, in their order (the owner, 22 December 2026). Written once by send_notice_with_files(), with the notice; never changed. Read by whoever notice_files_open_to_me() names. 20261224210000.';
create index notice_added_files_school_idx on public.notice_added_files (school_id);
create index notice_added_files_file_idx on public.notice_added_files (file_id, school_id);
alter table public.notice_added_files enable row level security;

create or replace function public.notice_added_files_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'a notice keeps the files it was sent with (notice %)', old.notice_id
    using errcode = 'check_violation', hint = 'notice_as_sent';
end;
$$;
revoke execute on function public.notice_added_files_guard() from public, anon, authenticated, service_role;
create trigger notice_added_files_guard before update on public.notice_added_files
  for each row execute function public.notice_added_files_guard();

-- ─── §2 who may open them ────────────────────────────────────────────────────

create or replace function public.notice_files_open_to_me(p_notice uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.notices n
     where n.id = p_notice
       and (n.id in (select public.notices_i_sent())
            or n.school_id in (select public.schools_i_admin())
            or n.school_id in (select public.schools_i_principal())
            or n.id in (select public.notices_i_hold())
            -- A parent, for as long as parent_notices() shows the notice's words.
            or (n.withdrawn_at is null and n.sent_at > now() - interval '365 days'
                and exists (
                  select 1 from public.notice_recipients r
                    join public.students stu on stu.id = r.student_id and stu.school_id = r.school_id and stu.archived_at is null
                   where r.notice_id = n.id and public.is_guardian_of(r.school_id, r.student_id))))
  );
$$;
revoke execute on function public.notice_files_open_to_me(uuid) from public, anon, service_role;
grant execute on function public.notice_files_open_to_me(uuid) to authenticated;
comment on function public.notice_files_open_to_me(uuid) is
  'Whether the signed-in person may open the files added to a notice: its sender, the school''s admin and principal, and whoever holds a leaver''s notice (notices_i_hold()), as they read what a notice carries; or, for as long as parent_notices() shows its words, a confirmed parent of a child it reached. 20261224210000.';

revoke all on public.notice_added_files from anon, authenticated, service_role;
grant select on public.notice_added_files to authenticated;
create policy notice_added_files_read on public.notice_added_files for select to authenticated
  using (public.notice_files_open_to_me(notice_id));

-- ─── §3 sending ──────────────────────────────────────────────────────────────

create or replace function public.send_notice_with_files(
  p_school_id uuid,
  p_request_key uuid,
  p_audience text,
  p_targets uuid[],
  p_title text,
  p_files uuid[],
  p_body text default '',
  p_due_on date default null,
  p_lead_days integer default null,
  p_urgent boolean default false,
  p_asks_reply boolean default false,
  p_issue_id uuid default null,
  p_families_sign smallint default null,
  p_asks_file text default null
) returns table (notice_id uuid, recipient_count integer, no_sign_in_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_files uuid[] := coalesce(p_files, '{}');
  -- Asked to be signed with nothing to sign, send_notice_carrying() refuses it.
  v_carries boolean := p_issue_id is not null or p_families_sign is not null or nullif(btrim(coalesce(p_asks_file, '')), '') is not null;
  v_existed boolean;
  v_sent record;
begin
  -- Two presses of one Send take turns, so the second finds what the first made.
  if p_request_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('notice:' || p_school_id::text || ':' || p_request_key::text, 0));
  end if;
  v_existed := exists (select 1 from public.notices n where n.school_id = p_school_id and n.request_key = p_request_key);

  if not v_existed then
    if p_audience is null or p_audience not in ('school', 'classes', 'section', 'group', 'student_group', 'child') then
      raise exception 'files are added to a notice to families'
        using errcode = 'check_violation', hint = 'notice_added_files';
    end if;
    if cardinality(v_files) not between 1 and 5
       or cardinality(v_files) <> (select count(distinct x) from unnest(v_files) as x)
       or exists (
         select 1 from unnest(v_files) as x
          where not exists (
            select 1 from public.files f
             where f.id = x and f.school_id = p_school_id and f.uploaded_by = (select auth.uid())
               -- A document Rahat printed is recorded under whoever issued it, but nobody
               -- uploaded it: it goes with a notice only as p_issue_id, whose rules keep
               -- one child's report card from every other family.
               and split_part(f.storage_path, '/', 2) = 'uploads'
               and f.erasing_since is null and f.size_bytes <= 10485760
               and f.content_type in ('application/pdf', 'image/jpeg', 'image/png')
          )
       ) then
      raise exception 'a notice takes one to five PDFs or photos of up to 10 MB, each uploaded by its sender'
        using errcode = 'check_violation', hint = 'notice_added_files';
    end if;
  end if;

  if v_carries then
    select s.* into v_sent from public.send_notice_carrying(
      p_school_id, p_request_key, p_audience, p_targets, p_title, p_body, p_due_on, p_lead_days, p_urgent, p_asks_reply,
      p_issue_id, p_families_sign, null, p_asks_file
    ) s;
  else
    select s.* into v_sent from public.send_notice(
      p_school_id, p_request_key, p_audience, p_targets, p_title, p_body, p_due_on, p_lead_days, p_urgent, p_asks_reply
    ) s;
  end if;

  -- A second press answers the notice as the first one sent it. A notice sent
  -- without files never gains any: its families were told of it as it was.
  if v_existed then
    if not exists (select 1 from public.notice_added_files af where af.notice_id = v_sent.notice_id) then
      raise exception 'that key belongs to a notice sent without files'
        using errcode = 'check_violation', hint = 'notice_key_taken';
    end if;
  else
    insert into public.notice_added_files (school_id, notice_id, file_id, position, name, content_type)
    select p_school_id, v_sent.notice_id, f.id, o.ord, f.original_name, f.content_type
      from unnest(v_files) with ordinality as o(file_id, ord)
      join public.files f on f.id = o.file_id and f.school_id = p_school_id;
  end if;
  return query select v_sent.notice_id, v_sent.recipient_count, v_sent.no_sign_in_count;
end;
$$;
revoke execute on function public.send_notice_with_files(uuid, uuid, text, uuid[], text, uuid[], text, date, integer, boolean, boolean, uuid, smallint, text) from public, anon, service_role;
grant execute on function public.send_notice_with_files(uuid, uuid, text, uuid[], text, uuid[], text, date, integer, boolean, boolean, uuid, smallint, text) to authenticated;
comment on function public.send_notice_with_files(uuid, uuid, text, uuid[], text, uuid[], text, date, integer, boolean, boolean, uuid, smallint, text) is
  'Sends a notice to families with one to five of the sender''s own uploads (PDF, JPEG or PNG, up to 10 MB each), in their order: send_notice(), or send_notice_carrying() when it also carries an issued document or asks each family for a file, which hold every other rule. All of it or none. The same request key sends once. 20261224210000.';

-- ─── §4 one file's bytes ─────────────────────────────────────────────────────

create or replace function public.notice_added_file(p_notice uuid, p_file uuid)
returns table (storage_path text, content_type text, original_name text)
language sql stable security definer set search_path = '' as $$
  select f.storage_path, f.content_type, f.original_name
    from public.notice_added_files af
    join public.files f on f.id = af.file_id and f.school_id = af.school_id
   where af.id = p_file and af.notice_id = p_notice and f.erasing_since is null and public.notice_files_open_to_me(af.notice_id);
$$;
revoke execute on function public.notice_added_file(uuid, uuid) from public, anon, service_role;
grant execute on function public.notice_added_file(uuid, uuid) to authenticated;
comment on function public.notice_added_file(uuid, uuid) is
  'Where the bytes of one file added to a notice are in workspace-files, for whoever may open it (notice_files_open_to_me()). Nothing for anyone else. 20261224210000.';

-- ─── §5 the clock keeps them ─────────────────────────────────────────────────

-- As 20261224180000 left it, and the files added to a notice, for as long as
-- the notice is kept.
create or replace function public.documents_file_in_use(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_documents d where d.file_id = p_file)
      or exists (select 1 from public.document_layouts l where l.example_file_id = p_file)
      or exists (select 1 from public.document_settings ds where ds.logo_file_id = p_file)
      or exists (select 1 from public.issued_documents i where i.pdf_file_id = p_file)
      or exists (select 1 from public.signature_images si where si.file_id = p_file)
      or exists (select 1 from public.notice_files nf where nf.file_id = p_file)
      or exists (select 1 from public.deck_pictures p where p.file_id = p_file)
      or exists (select 1 from public.forms_signed_on_paper fp where fp.file_id = p_file)
      or exists (select 1 from public.homework_files hf
                   join public.homework h on h.id = hf.homework_id and h.school_id = hf.school_id
                  where hf.file_id = p_file
                    and coalesce(least(hf.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days')
      or exists (select 1 from public.homework_handed_in_files hif
                   join public.homework h on h.id = hif.homework_id and h.school_id = hif.school_id
                  where hif.file_id = p_file
                    and coalesce(least(hif.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days')
      or exists (select 1 from public.notice_added_files af where af.file_id = p_file);
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given or added to a notice, a presentation''s picture, a form signed on paper or a piece of homework or the work a family handed in for it (until 30 days after it was deleted) refers to the file. Called only by the documents functions.';
