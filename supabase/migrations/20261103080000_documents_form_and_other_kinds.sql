-- "Show Rahat your document" (the documents' core, after pull request 9): the
-- admin uploads any document the school uses and says what it is, and Rahat
-- rebuilds it as a layout the admin puts in use (the owner, 3 November 2026:
-- "There can be other types of documents that admin uploads and wants to save
-- as templates"). Besides a certificate, a letter and a circular, a document
-- can now be a form (a consent form, a leave application) or something else.
--
-- documents_kind_code() is the one list of kinds: a layout, an issued
-- document and an issue request each check their kind against it, and an
-- issued document's number carries the code (PREFIX/FM/2026-27/0001). Only
-- two kinds are added; nothing stored changes, and the checks on existing
-- rows still hold. A form or something else may be about one child or none,
-- as a letter may (issued_documents_student_check names only report cards,
-- certificates and circulars).

create or replace function public.documents_kind_code(p_kind text) returns text
language sql immutable security definer set search_path = '' as $$
  select case p_kind
    when 'report_card' then 'RC'
    when 'certificate' then 'CT'
    when 'circular' then 'CR'
    when 'letter' then 'LT'
    when 'form' then 'FM'
    when 'other' then 'OT'
  end;
$$;
revoke execute on function public.documents_kind_code(text) from public, anon, authenticated, service_role;
comment on function public.documents_kind_code(text) is
  'The short code of a document''s kind in an issued number: report_card RC, certificate CT, circular CR, letter LT, form FM, other OT; empty for anything else. A layout, an issued document and an issue request check their kind against it. Called only by the documents functions.';
