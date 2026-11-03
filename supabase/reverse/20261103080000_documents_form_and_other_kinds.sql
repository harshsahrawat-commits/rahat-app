-- Reverse of migration 20261103080000_documents_form_and_other_kinds.sql:
-- puts back documents_kind_code() as 20261101200000_documents_core.sql made
-- it, with four kinds (report_card, certificate, circular, letter).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: it refuses to run while any layout, issued
-- document or issue request is a form or something else, because the kind
-- checks would no longer hold for those rows. Retire or remove them first,
-- by hand and with the owner's word.

set lock_timeout = '10s';

do $$
begin
  if exists (select 1 from public.document_layouts where kind in ('form', 'other'))
     or exists (select 1 from public.issued_documents where kind in ('form', 'other'))
     or exists (select 1 from public.issue_requests where kind in ('form', 'other')) then
    raise exception 'a layout, issued document or issue request is a form or something else; the reverse would break its kind check';
  end if;
end;
$$;

-- As 20261101200000 made it.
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
