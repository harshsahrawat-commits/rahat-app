-- Reverse of migration 20261103120000_documents_issue_from_the_workspace.sql:
-- removes release_issued_document() and create_document_from_layout(), the
-- two columns that remember which school document and child a working
-- document was made from, and 'check' from Rahat's own page names, putting
-- school_slug_is_allowed() back as 20261005160000_public_admission_form.sql
-- made it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which school document and child each working document was
-- made from (the documents themselves stay). A family's release of an issued
-- document is kept: family_visible_from is frozen by issued_documents_guard()
-- and this reverse does not touch issued documents.

set lock_timeout = '10s';

drop function if exists public.release_issued_document(uuid);
drop function if exists public.create_document_from_layout(uuid, uuid, uuid, text, jsonb);

alter table public.workspace_documents
  drop constraint if exists workspace_documents_layout_fkey,
  drop constraint if exists workspace_documents_student_fkey,
  drop column if exists layout_id,
  drop column if exists student_id;

-- As 20261005160000 made it.
create or replace function public.school_slug_is_allowed(slug text) returns boolean
  language sql immutable set search_path = '' as $$
  select slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and char_length(slug) <= 63
    and slug <> all (array[
      'api', 'app', 'apply', 'auth', 'login', 'log-in', 'marketing', 'meet-rahat',
      'our-journey', 'parent', 'privacy', 'register', 'sign-in', 'sign-up',
      'signin', 'signup', 'terms', 'trust'
    ]);
$$;
comment on function public.school_slug_is_allowed(text) is
  'A school''s web address: lowercase letters, digits and single hyphens, at most 63 characters, and not one of Rahat''s own page names (the same list as lib/school/reserved-slugs.ts) (#32).';
revoke execute on function public.school_slug_is_allowed(text) from public, anon;
grant execute on function public.school_slug_is_allowed(text) to authenticated;

reset lock_timeout;
