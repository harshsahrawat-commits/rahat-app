-- Reverse of migration 20261128010000_case_question_emails.sql: the emails
-- of questions and the places replies land (capability 6, A9) come out. The
-- five functions, the record of what came back, the two tables of emails,
-- their triggers and functions go, and case_table_takes() is as A1 left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every email of questions as it was sent (to whom, its
-- words, its reply token, whether it was sent), which questions each
-- carried, and the record of every email that came back. What the replies
-- became stays: each saved reply is an ordinary case source, tied to its
-- questions in case_source_replies, with its attachments in case_files, and
-- each question keeps when it was sent (case_questions.sent_at). Replies to
-- an email sent before the reverse can no longer be matched to it.
--
-- HOW TO USE IT: deploy application code that no longer sends questions or
-- serves the reply webhook first; then copy this file to a new timestamped
-- migration and promote it like any other.

set lock_timeout = '10s';

drop function public.case_mail_strays();
drop function public.case_mail_file(uuid, uuid, smallint, text, text, bigint, text, text);
drop function public.case_mail_answer(uuid, text, boolean);
drop function public.case_mail_take(text, text, text, text, timestamptz, uuid);
drop function public.case_mail_reply_to(text);
drop table public.case_mail_received;

create or replace function public.case_table_takes(p_table text, p_what text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_what
    when 'read' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies', 'case_proposals',
      'case_files', 'case_readings', 'case_findings', 'case_contradictions', 'case_contradiction_findings',
      'case_question_findings', 'case_plans'
    ])
    when 'add' then p_table = any (array[
      'onboarding_cases', 'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies',
      'case_proposals', 'case_files', 'case_readings', 'case_findings', 'case_contradictions',
      'case_contradiction_findings', 'case_question_findings', 'case_plans'
    ])
    when 'change' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_proposals', 'case_findings',
      'case_contradictions', 'case_plans'
    ])
    when 'unlink' then p_table = any (array['case_contradiction_findings', 'case_question_findings'])
    else false
  end;
$$;
revoke execute on function public.case_table_takes(text, text) from public, anon, authenticated, service_role;

drop table public.case_email_questions;
drop function public.case_email_question_check();
drop table public.case_emails;
drop function public.case_emails_sent();
drop function public.case_emails_check();
drop trigger case_questions_in_email on public.case_questions;
drop function public.case_question_in_email_check();

reset lock_timeout;
