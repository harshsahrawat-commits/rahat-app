-- Reverse of 20261223110000_homework.sql: every piece of homework and its
-- worksheets' places go, with their functions, and documents_file_in_use()
-- gets back its body from 20261112200000. The uploads themselves stay in
-- files, and the clock erases those nothing else refers to 30 days after they
-- arrived. The events ledger keeps its lines about homework.

set lock_timeout = '10s';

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

drop function public.homework_file(uuid, uuid);
drop function public.child_homework(uuid);
drop function public.parent_child_homework(uuid);
drop function public.homework_for_child(uuid, uuid);
drop function public.delete_homework(uuid);
drop function public.change_homework(uuid, text, date, uuid[]);
drop function public.homework_to_change(uuid);
drop function public.set_homework(uuid[], text, date, uuid[]);
drop function public.homework_keep_files(uuid, uuid, uuid[]);
drop function public.homework_due_day_open(uuid, date);
drop table public.homework_files;
drop table public.homework;
drop function public.groups_i_set_homework();

reset lock_timeout;
