-- Reverse of migration 20261128140000_case_plan_applied.sql: the records of
-- applying a week-two plan, the school's rulebook and a skill's origin
-- 'onboarding' (capability 6, A12, part 1) come out. The rulebook, the two
-- case tables, their triggers and functions go, case_table_takes() is as
-- migration 20261128010000 left it, and a skill's origin is 'asked' or
-- 'pattern' again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every school's rulebook, the admin's corrections included;
-- the record of every plan applied, with each record's state before and
-- after, so a plan applied before the reverse can no longer be put back as
-- one step; and that a school skill came from the plan: such a skill stays,
-- in use, and reads as kept on request ('asked').
--
-- HOW TO USE IT: deploy application code that no longer applies a plan,
-- puts one back or reads the rulebook first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop table public.school_rulebook;
drop function public.school_rulebook_guard();

drop trigger case_plans_applied_guard on public.case_plans;
drop function public.case_plan_applied_guard();
drop table public.case_applied_changes;
drop function public.case_applied_change_check();
drop table public.case_applications;
drop function public.case_application_check();

create or replace function public.case_table_takes(p_table text, p_what text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_what
    when 'read' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies', 'case_proposals',
      'case_files', 'case_readings', 'case_findings', 'case_contradictions', 'case_contradiction_findings',
      'case_question_findings', 'case_plans', 'case_emails', 'case_email_questions'
    ])
    when 'add' then p_table = any (array[
      'onboarding_cases', 'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies',
      'case_proposals', 'case_files', 'case_readings', 'case_findings', 'case_contradictions',
      'case_contradiction_findings', 'case_question_findings', 'case_plans', 'case_emails', 'case_email_questions'
    ])
    when 'change' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_proposals', 'case_findings',
      'case_contradictions', 'case_plans', 'case_emails'
    ])
    when 'unlink' then p_table = any (array['case_contradiction_findings', 'case_question_findings'])
    else false
  end;
$$;
revoke execute on function public.case_table_takes(text, text) from public, anon, authenticated, service_role;

alter table public.rahat_skills drop constraint rahat_skills_origin_check;
update public.rahat_skills set origin = 'asked' where origin = 'onboarding';
alter table public.rahat_skills add constraint rahat_skills_origin_check check (origin in ('asked', 'pattern'));

reset lock_timeout;
