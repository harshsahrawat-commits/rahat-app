-- Reverse of migration 20261101200000_documents_core.sql: takes documents'
-- core out again (the Workspace, the file table, the layouts and settings,
-- issued documents and "Send to the principal", and every function the
-- migration made), leaving the schema as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every working document and its versions, shares and
-- comments; the record of every file (and of which unused uploads were
-- erased); the school's layouts and document
-- settings; every issued document's number, and with it the verification
-- page's answer for any copy already printed; open "Send to the principal"
-- requests. The ledger lines of issues and releases stay (the events ledger
-- is append-only).
--
-- THE BUCKET STAYS. The migration made the workspace-files bucket. Storage's
-- tables are read-only to SQL (a trigger refuses deleting from them; files
-- and buckets are removed through the Storage API only), so this leaves the
-- bucket and its files. If documents are gone for good, empty and delete the
-- bucket from the Supabase dashboard (Storage) or the Storage API, after
-- copying the files out as the wipe does (docs/operations.md). Running the
-- migration again finds the bucket and leaves it as it is.
--
-- HOW TO USE IT, only if documents' core has to come out: deploy application
-- code that no longer calls any of these functions or reads these tables
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

-- §7 the writes.
drop function public.release_section_report_cards(uuid);
drop function public.close_issue_request(uuid);
drop function public.send_for_issue(uuid, text, text, text);
drop function public.finish_issue(uuid, uuid);
drop function public.start_issue(uuid, text, text, uuid, uuid, uuid, uuid, text);
drop function public.documents_may_issue(uuid, uuid);
drop function public.activate_layout(uuid);
drop function public.change_layout_draft(uuid, jsonb, jsonb);
drop function public.save_layout_draft(uuid, text, text, jsonb, text, uuid, jsonb, uuid);
drop function public.documents_layout_body_ok(jsonb, jsonb);
drop function public.set_document_settings(uuid, text, text, uuid, jsonb);
drop function public.hand_over_documents(uuid, uuid, uuid);
drop function public.documents_uploads_erased(uuid[]);
drop function public.documents_claim_unused_uploads(integer);
drop function public.documents_file_in_use(uuid);
drop function public.documents_purge_deleted(integer);
drop function public.restore_document(uuid);
drop function public.delete_document(uuid);
drop function public.resolve_comment(uuid);
drop function public.comment_on_document(uuid, text, jsonb, uuid);
drop function public.unshare_document(uuid, uuid);
drop function public.share_document(uuid, uuid, text);
drop function public.rename_document(uuid, text);
drop function public.save_document(uuid, integer, jsonb, text);
drop function public.unlock_document(uuid);
drop function public.lock_document(uuid, boolean);
drop function public.create_document(uuid, text, text, jsonb, uuid, boolean);
drop function public.save_document_version_unchecked(uuid, uuid, jsonb, text, uuid);
drop function public.record_server_file(uuid, uuid, text, text, bigint, text, text, uuid);
drop function public.record_upload(uuid, uuid, text, text);
drop function public.documents_fingerprint(jsonb);
drop function public.documents_for_change(uuid, text);

-- §6 the reading functions (the policies go with their tables below).
drop function public.parent_child_documents(uuid);
drop function public.verify_document(text);

-- §5, §4, §3 and §2: the tables, the newest first. Their policies, indexes
-- and triggers go with them.
drop table public.issue_requests;
drop table public.issued_documents;
drop table public.document_settings;
drop table public.document_layouts;
drop table public.document_comments;
drop table public.document_shares;
drop table public.document_versions;
drop table public.workspace_documents;
drop table public.files;

-- What the policies and checks called, once nothing calls them.
drop function public.file_readable(uuid);
drop function public.issued_document_readable(uuid);
drop function public.document_access(uuid);
drop function public.issued_documents_guard();
drop function public.documents_kind_code(text);
drop function public.documents_staff_check(uuid);

-- §1: the bucket stays (see above).

reset lock_timeout;
