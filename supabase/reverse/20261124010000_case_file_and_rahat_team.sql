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
-- night's notes and plan, with the go-ahead, and the record of each case
-- file (its name, size and fingerprint). And the list of who is on the
-- Rahat team; their sign-in accounts stay, and read nothing. The bytes of a
-- case's files stay in workspace-files under <school>/case/: nothing lists
-- them afterwards, and the clock erases only what the files table lists, so
-- they are removed by hand if they must go.
--
-- HOW TO USE IT: deploy application code that no longer reads the case
-- tables or rahat_team_members, or calls is_rahat_team(), team_schools(),
-- team_member_name() or a case function (case_rows(), case_add(),
-- case_change(), case_unlink()), and that has no page under /team, first;
-- then copy this file to a new timestamped migration and promote it like
-- any other.

set lock_timeout = '10s';

drop function public.case_unlink(text, uuid, uuid, uuid);
drop function public.case_change(text, uuid, uuid, jsonb);
drop function public.case_add(text, jsonb);
drop function public.case_rows(text, uuid);
drop function public.case_row_columns(text, jsonb);
drop function public.case_team_only(text, text);
drop function public.case_table_takes(text, text);
drop function public.team_schools();
drop function public.team_member_name();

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
drop table public.rahat_team_members;
drop function public.is_rahat_team();

reset lock_timeout;
