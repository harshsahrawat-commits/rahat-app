-- Uploads that were never recorded are found, so the clock can take them out.
--
-- WHY THIS EXISTS. A file someone uploads is put in the private bucket
-- workspace-files at <school>/uploads/<person>/<file>.<ending>, and then
-- recorded in public.files (record_upload(), record_family_upload()). When
-- that second step never comes (the page was closed, or the database could
-- not be reached for a moment), the file stays in the store for good: the
-- hourly clock erases only what public.files lists, and nobody can open it or
-- even learn that it is there (#1950). The person adds the file again, and
-- that works.
--
-- WHAT IT DOES. documents_unrecorded_uploads() lists those files 30 days after
-- they arrived, for the clock (lib/documents/clock.ts) to remove through the
-- Storage API, as calendar_unrecorded_planner_pages() does for a year
-- planner's pages. It is the wait every upload nothing refers to has (the
-- owner, 1 November 2026), and far longer than any upload takes to be
-- recorded: its one-time link works for two hours, the page records it at
-- once, and even a laptop closed in between is opened again well before.
--
-- SAFE FOR THE DEPLOYED APP. A new function nothing calls yet; it changes no
-- row, and only the service role may run it.

create or replace function public.documents_unrecorded_uploads(p_limit integer default 100)
returns setof text
language sql volatile security definer set search_path = '' as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'workspace-files'
     and split_part(o.name, '/', 2) = 'uploads'
     and o.created_at < now() - interval '30 days'
     and not exists (select 1 from public.files f where f.storage_path = o.name)
   -- In a fresh order each run, so files that can't be removed never hold the others back.
   order by random()
   limit greatest(p_limit, 1);
$$;
revoke execute on function public.documents_unrecorded_uploads(integer) from public, anon, authenticated;
grant execute on function public.documents_unrecorded_uploads(integer) to service_role;
comment on function public.documents_unrecorded_uploads(integer) is
  'For Rahat''s clock: the files in a person''s upload folder of workspace-files that arrived more than 30 days ago and were never recorded in files, for the clock to remove through the Storage API. The service role only (#1950).';
