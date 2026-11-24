-- Reverse of migration 20261124010000_case_file_and_rahat_team.sql: Rahat no
-- longer holds a school case file, and nobody is on the Rahat team.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every school's case file: the people chosen, every source
-- with who said it, every question, finding, contradiction, proposal,
-- night's notes and plan, with the go-ahead. And the list of who is on the
-- Rahat team; their sign-in accounts stay, and read nothing. The bytes of a
-- case's files stay in workspace-files under <school>/case/, with their rows
-- in files: nothing refers to them afterwards, and the clock never erases a
-- file outside uploads/, so they are removed by hand if they must go.
--
-- HOW TO USE IT: deploy application code that no longer reads the case
-- tables or rahat_team_members, or calls is_rahat_team() or team_schools(),
-- and that has no page at /team, first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

-- As 20261112200000 made it.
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

drop policy files_case_read on public.files;

drop function public.team_schools();

drop table public.case_plans;
drop table public.case_question_findings;
drop table public.case_contradiction_findings;
drop table public.case_contradictions;
drop table public.case_findings;
drop table public.case_readings;
drop table public.case_files;
drop table public.case_proposals;
drop table public.case_source_replies;
-- The questions first: each names the source that answered it.
drop table public.case_questions;
drop table public.case_sources;
drop table public.case_nights;
drop table public.case_people;
drop table public.onboarding_cases;

drop function public.case_files_place();
drop function public.case_questions_answer();
drop function public.case_sources_removed();
drop function public.case_row_guard();

-- As 20261103120000 made it: 'team' is an address a school may take again.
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

-- A school may again give any account a place: nobody is on the team.
drop trigger staff_rahat_team_account on public.staff;
drop trigger guardians_rahat_team_account on public.guardians;
drop function public.rahat_team_account_guard();

drop function public.end_rahat_team_member(uuid);
drop function public.add_rahat_team_member(uuid, text);
-- The table first: its read rule rests on is_rahat_team().
drop table public.rahat_team_members;
drop function public.is_rahat_team();

reset lock_timeout;
