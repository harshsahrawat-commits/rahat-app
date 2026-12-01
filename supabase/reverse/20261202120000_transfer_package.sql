-- Reverse of migration 20261202120000_transfer_package.sql: takes the school
-- transfer package away underneath (L8). Refuses while any progress record or
-- cover page has been issued, a UDISE+ release marked or a package sent,
-- because issued documents and those records are never deleted.

set lock_timeout = '10s';

do $$
begin
  if exists (select 1 from public.issued_documents where kind in ('progress_record', 'transfer_cover'))
     or exists (select 1 from public.transfer_udise_releases)
     or exists (select 1 from public.transfer_package_sends) then
    raise exception 'transfer package records exist; this reverse would orphan them';
  end if;
end;
$$;

drop function public.record_transfer_package_send(uuid, uuid, text, uuid[], uuid);
drop table public.transfer_package_sends;
drop function public.transfer_udise_waiting(uuid);
drop function public.mark_udise_released(uuid, uuid);
drop table public.transfer_udise_releases;
drop function public.transfer_cover_data(uuid, uuid);
drop function public.transfer_progress_data(uuid, uuid);
drop function public.transfer_issue_shown(uuid);
drop function public.transfer_issue_start(uuid, uuid, text, text);
drop function public.transfer_packages_due(integer);
drop function public.transfer_cover_wanted(uuid, uuid);
drop function public.transfer_cover_parts(uuid, uuid);
drop function public.transfer_ids_missing(uuid, uuid);
drop function public.transfer_package(uuid, uuid);
drop function public.transfer_last_day(uuid, uuid);
drop function public.transfer_is_tc_title(text);
alter table public.schools drop column affiliation_no;
revoke select (school_id, font, number_prefix, logo_file_id, letterhead, heading_colour) on public.document_settings from service_role;
revoke select (id, name) on public.schools from service_role;

-- As 20261101200000 made it.
alter table public.issued_documents drop constraint issued_documents_kind_check;
alter table public.issued_documents add constraint issued_documents_kind_check
  check (public.documents_kind_code(kind) is not null);
