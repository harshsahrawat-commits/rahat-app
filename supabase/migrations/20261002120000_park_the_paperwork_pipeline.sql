-- Park the paperwork pipeline in the database (#210, step 2).
--
-- On 2 October 2026 the owner cut the paperwork pipeline (photographed forms
-- read into the register, doubts sent to Tasks) off from Rahat and parked it
-- for later: it must not write into the product's database or interact with
-- Rahat. Step 1 (#211) took its screens, routes and code out of the app. The
-- database still let any signed-in member of staff of the five original kinds
-- write its tables and run its commit by going around the app; this takes
-- those rights away.
--
-- What stays: the tables, their columns, their rules and any rows, so the
-- pipeline can return by granting these rights back (#210 says how). Nothing
-- in the app reads these tables any more, so reading is withdrawn too.
--
-- What keeps working: public.student_division_follows() still moves a child's
-- claims with them between primary and secondary when they are placed or the
-- current session changes. It is security definer and runs as its owner, which
-- these revokes do not touch.
--
-- The documents storage bucket's upload rule is not a migration: it lives in
-- supabase/storage/documents_bucket.sql, applied to hosted by hand
-- (docs/operations.md, "The documents bucket"), and changes with this one.

-- Every right, not only reading and writing: production also showed leftover
-- truncate, references, trigger and maintain rights on some of these tables
-- for anon, authenticated and service_role (read-only check, 2 October 2026),
-- and truncate ignores row-level security. The tables' owner, which the
-- migrations and the test-data wipe run as, keeps its rights.
revoke all on table
  public.documents,
  public.document_links,
  public.verification_tasks,
  public.identity_claims,
  public.student_claims
from anon, authenticated, service_role;

revoke execute on function public.commit_document_identity(uuid, uuid, text, text, uuid, uuid, text, jsonb, text) from authenticated;
