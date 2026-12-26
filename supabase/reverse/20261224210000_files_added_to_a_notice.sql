-- Reverse of 20261224210000_files_added_to_a_notice.sql: which files went with
-- which notice goes, with its functions, and documents_file_in_use() gets back
-- its body from 20261224180000. The notices stand, without the files. The
-- uploads themselves stay in files, and the clock erases those nothing else
-- refers to 30 days after they arrived.

set lock_timeout = '10s';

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
                    and coalesce(least(hif.removed_at, h.deleted_at), 'infinity'::timestamptz) > now() - interval '30 days');
$$;
revoke execute on function public.documents_file_in_use(uuid) from public, anon, authenticated, service_role;
comment on function public.documents_file_in_use(uuid) is
  'Whether a working document, a layout, the school''s settings, an issued document, a signature image, a file given to a notice, a presentation''s picture, a form signed on paper or a piece of homework or the work a family handed in for it (until 30 days after it was deleted) refers to the file. Called only by the documents functions.';

drop function public.notice_added_file(uuid, uuid);
drop function public.send_notice_with_files(uuid, uuid, text, uuid[], text, uuid[], text, date, integer, boolean, boolean, uuid, smallint, text);
drop table public.notice_added_files;
drop function public.notice_added_files_guard();
drop function public.notice_files_open_to_me(uuid);
