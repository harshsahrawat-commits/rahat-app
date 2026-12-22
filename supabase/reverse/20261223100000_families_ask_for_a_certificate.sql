-- Reverse of migration 20261223100000_families_ask_for_a_certificate.sql: the
-- certificates families asked for go, with their functions and the trigger on
-- issued_documents, and the note on workspace_documents.student_id reads as
-- migration 20261103120000 wrote it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. Every request is deleted with its table; they
-- come back only from the daily backup. The documents the office started and
-- the certificates issued stay as they are, and the ledger keeps its
-- certificate_request lines, which name requests that no longer exist. Revert
-- the code that calls these functions (the child's page for parents, the
-- office's lists) first.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop trigger if exists certificate_request_settles on public.issued_documents;
drop function if exists public.certificate_request_settles();
drop function if exists public.answer_certificate_request(uuid, text, text);
drop function if exists public.make_requested_certificate(uuid, uuid, text, jsonb, uuid);
drop function if exists public.certificate_request_for_change(uuid);
drop function if exists public.certificate_requests_for_office(uuid, uuid);
drop function if exists public.parent_child_certificate_requests(uuid);
drop function if exists public.certificate_request_copy(uuid, boolean);
drop function if exists public.certificate_request_document_state(uuid, uuid[]);
drop function if exists public.take_back_certificate_request(uuid);
drop function if exists public.ask_for_certificate(uuid, uuid, text, text, uuid);
drop function if exists public.certificates_a_family_may_ask_for(uuid);
drop function if exists public.certificate_request_parent(uuid, uuid);
drop table if exists public.certificate_requests;

comment on column public.workspace_documents.student_id is
  'The child this document was made for from one of the school''s documents, set once by create_document_from_layout(); Issue files it on this child''s record. Empty when it names no child.';

reset lock_timeout;
