-- Issue, from the Workspace (the documents' core, pull request 10, part a):
-- the principal or the admin issues a Rahat document from its page. Rahat
-- numbers and dates it, prints the PDF once with a check code and QR along
-- the bottom of every page (the owner's answer 1a of 3 November 2026), files
-- it on the child's record, and shows it to the family when the issuer
-- leaves "Show it to the family on Rahat" ticked (answer 2b). Anyone can
-- check a printed code at app.userahat.com/check.
--
-- WHY THIS EXISTS. The issuing itself is already in the database
-- (20261101200000_documents_core.sql: start_issue(), finish_issue(),
-- verify_document()). Three small pieces were missing for the screens:
--   1. A document a member of staff starts from one of the school's
--      documents in use (pull request #520) did not remember which one, or
--      which child it was made for, so Issue would have had to ask the
--      issuer for both again. workspace_documents gains layout_id and
--      student_id, set once by create_document_from_layout(), which checks
--      them as createWorkspaceDocumentFromFormat already does on the server.
--   2. The family's release existed only for a Section's report cards after
--      the parent-teacher meeting (release_section_report_cards()). Answer
--      2b lets the issuer release any other document about a child as it is
--      issued: release_issued_document(). Once released it stays released,
--      as issued_documents_guard() already holds.
--   3. The public check page lives at app.userahat.com/check, so 'check'
--      joins Rahat's own page names, which no school's address may take
--      (#32; lib/school/reserved-slugs.ts holds the same list).
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Two nullable columns, two new
-- functions and one more reserved name; the deployed app selects named
-- columns, calls neither function, and no school's address is 'check' (the
-- migration refuses to run if one is).
--
-- REVERSE: supabase/reverse/20261103120000_documents_issue_from_the_workspace.sql.

set lock_timeout = '10s';

-- ─── 'check' is Rahat's own page name ───────────────────────────────────────

do $$
begin
  if exists (select 1 from public.schools where slug = 'check') then
    raise exception 'a school''s web address is already check; give it another before reserving the name';
  end if;
end;
$$;

create or replace function public.school_slug_is_allowed(slug text) returns boolean
  language sql immutable set search_path = '' as $$
  select slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and char_length(slug) <= 63
    and slug <> all (array[
      'api', 'app', 'apply', 'auth', 'check', 'login', 'log-in', 'marketing', 'meet-rahat',
      'our-journey', 'parent', 'privacy', 'register', 'sign-in', 'sign-up',
      'signin', 'signup', 'terms', 'trust'
    ]);
$$;
comment on function public.school_slug_is_allowed(text) is
  'A school''s web address: lowercase letters, digits and single hyphens, at most 63 characters, and not one of Rahat''s own page names (the same list as lib/school/reserved-slugs.ts) (#32).';
revoke execute on function public.school_slug_is_allowed(text) from public, anon;
grant execute on function public.school_slug_is_allowed(text) to authenticated;

-- ─── which school document and child a working document was made from ──────

alter table public.workspace_documents
  add column layout_id uuid,
  add column student_id uuid,
  add constraint workspace_documents_layout_fkey foreign key (layout_id, school_id)
    references public.document_layouts (id, school_id) on delete set null (layout_id),
  add constraint workspace_documents_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id) on delete set null (student_id);
comment on column public.workspace_documents.layout_id is
  'The school''s document (a version of document_layouts) this document was started from, set once by create_document_from_layout(); Issue offers its kind. Empty for a blank page, a template, an upload or a copy.';
comment on column public.workspace_documents.student_id is
  'The child this document was made for from one of the school''s documents, set once by create_document_from_layout(); Issue files it on this child''s record. Empty when it names no child.';

-- A document started from one of the school's documents in use, in the
-- signed-in member of staff's own Workspace, remembering the version and the
-- child. The body is the page filled on the server as the person may see the
-- records (app/actions/documents.ts, createWorkspaceDocumentFromFormat).
create or replace function public.create_document_from_layout(
  p_school_id uuid, p_layout uuid, p_student uuid, p_title text, p_body jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.documents_staff_check(p_school_id);
  if p_layout is null or not exists (
    select 1 from public.document_layouts l
     where l.id = p_layout and l.school_id = p_school_id and l.status = 'active' and l.kind <> 'report_card'
  ) then
    raise exception 'that document is not one of this school''s in use'
      using errcode = 'check_violation', hint = 'documents_layout';
  end if;
  if p_student is not null and not exists (
    select 1 from public.students st where st.id = p_student and st.school_id = p_school_id
  ) then
    raise exception 'that child is not this school''s'
      using errcode = 'check_violation', hint = 'documents_layout';
  end if;
  v_id := public.create_document(p_school_id, 'document', p_title, p_body, null, false);
  update public.workspace_documents d set layout_id = p_layout, student_id = p_student where d.id = v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_document_from_layout(uuid, uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.create_document_from_layout(uuid, uuid, uuid, text, jsonb) to authenticated;
comment on function public.create_document_from_layout(uuid, uuid, uuid, text, jsonb) is
  'Creates a Rahat document in the signed-in member of staff''s own Workspace from one of the school''s documents in use (never a report card or a draft), remembering that version and the child it was made for, if any. Returns its id.';

-- ─── showing an issued document to the family ───────────────────────────────

-- The issuer's "Show it to the family on Rahat" (answer 2b): a printed
-- document about a child, other than a report card (those wait for the
-- parent-teacher meeting, release_section_report_cards()), is shown to the
-- child's family from now on. Whoever may issue for the child may do it,
-- once; it is never taken back.
create or replace function public.release_issued_document(p_issue uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.issued_documents%rowtype;
begin
  select * into r from public.issued_documents i where i.id = p_issue;
  if r.id is null or r.student_id is null or not public.documents_may_issue(r.school_id, r.student_id) then
    raise exception 'you do not issue this school''s documents for this child'
      using errcode = 'insufficient_privilege', hint = 'documents_not_issuer';
  end if;
  if r.kind = 'report_card' or r.pdf_file_id is null or r.family_visible_from is not null then
    raise exception 'only a printed document about a child, not a report card and not shown already, is shown to the family here'
      using errcode = 'check_violation', hint = 'documents_issue';
  end if;
  update public.issued_documents i set family_visible_from = now() where i.id = r.id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (r.school_id, public.my_staff_id(r.school_id), 'issued_document', r.id, 'document.released',
          jsonb_build_object('kind', r.kind, 'number', r.number));
end;
$$;
revoke execute on function public.release_issued_document(uuid) from public, anon;
grant execute on function public.release_issued_document(uuid) to authenticated;
comment on function public.release_issued_document(uuid) is
  'The issuer''s "Show it to the family on Rahat": shows a printed document about a child, other than a report card, to the child''s family from now on, once, and writes one ledger line. Whoever may issue for the child (documents_may_issue).';

reset lock_timeout;
