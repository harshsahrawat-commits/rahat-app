-- Reverse of migration 20261227090000_tables_grant_only_what_the_app_uses.sql:
-- every table, view and counter has again the rights Supabase's defaults had
-- left on it, and a new one starts with them again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored.
--
-- The lists name the tables as they stood just before the migration, each with
-- the roles that had the rights: a table whose own migration took them away is
-- not here. A table made after the migration starts without them, and stays so.

set lock_timeout = '10s';

alter default privileges for role postgres in schema public
  grant truncate, references, trigger on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant update on sequences to anon, authenticated, service_role;

grant truncate, references, trigger on
  public.child_note_line_wrongs, public.child_note_lines, public.child_note_reads,
  public.child_pattern_checks, public.child_pattern_hides, public.child_patterns,
  public.cleared_items, public.club_choice_answers, public.club_choice_places,
  public.club_choice_round_clubs, public.club_choice_rounds, public.deck_pictures,
  public.department_jobs, public.department_member_jobs, public.department_members,
  public.departments, public.document_comments, public.document_issue_requests,
  public.document_layouts, public.document_settings, public.document_shares,
  public.document_signatures, public.document_signers, public.document_signings,
  public.document_versions, public.early_collection_people, public.early_collections,
  public.family_confirm_asks, public.family_confirmations,
  public.family_consent_answers, public.family_consent_contacts,
  public.family_consent_words, public.family_detail_changes,
  public.family_detail_checks, public.family_email_codes, public.feedback_to_rahat,
  public.files, public.fit_request_answers, public.fit_requests,
  public.forms_signed_on_paper, public.guardians, public.habit_arrangement,
  public.habit_summaries, public.habit_visits, public.handover_notes,
  public.house_points, public.issue_requests, public.issued_documents,
  public.leaver_file_pieces, public.leaver_file_sorts, public.leaver_files,
  public.medical_visits, public.notice_attachments, public.notice_copies,
  public.notice_files, public.notice_recipients, public.notices, public.person_state,
  public.register_named_teachers, public.report_card_entries,
  public.report_card_requests, public.request_escalations, public.schools,
  public.section_move_plans, public.signature_images, public.signed_copies,
  public.signing_codes, public.staff, public.staff_pattern_checks,
  public.staff_patterns, public.student_emergency_contacts,
  public.student_group_classes, public.student_group_members,
  public.student_group_posts, public.student_groups, public.student_guardians,
  public.student_health_notes, public.transfer_package_sends,
  public.transfer_udise_releases, public.vocab, public.workspace_documents
  to anon, authenticated, service_role;
grant truncate, references, trigger on
  public.consents, public.events, public.leave_holiday_rules, public.leave_year_rules,
  public.waitlist
  to service_role;
grant truncate, references, trigger on
  public.class_roster
  to authenticated, service_role;

grant update on sequence
  public.assessment_releases_seq_seq, public.direct_sending_switches_id_seq,
  public.events_id_seq, public.habit_visits_id_seq, public.import_records_id_seq
  to anon, authenticated, service_role;

-- Maintain is a right of its own only from Postgres 17, which hosted runs.
do $$
begin
  if current_setting('server_version_num')::int < 170000 then return; end if;
  alter default privileges for role postgres in schema public
    grant maintain on tables to anon, authenticated, service_role;
  grant maintain on
    public.child_note_line_wrongs, public.child_note_lines, public.child_note_reads,
    public.child_pattern_checks, public.child_pattern_hides, public.child_patterns,
    public.cleared_items, public.club_choice_answers, public.club_choice_places,
    public.club_choice_round_clubs, public.club_choice_rounds, public.deck_pictures,
    public.department_jobs, public.department_member_jobs, public.department_members,
    public.departments, public.document_comments, public.document_issue_requests,
    public.document_layouts, public.document_settings, public.document_shares,
    public.document_signatures, public.document_signers, public.document_signings,
    public.document_versions, public.early_collection_people, public.early_collections,
    public.family_confirm_asks, public.family_confirmations,
    public.family_consent_answers, public.family_consent_contacts,
    public.family_consent_words, public.family_detail_changes,
    public.family_detail_checks, public.family_email_codes, public.feedback_to_rahat,
    public.files, public.fit_request_answers, public.fit_requests,
    public.forms_signed_on_paper, public.guardians, public.habit_arrangement,
    public.habit_summaries, public.habit_visits, public.handover_notes,
    public.house_points, public.issue_requests, public.issued_documents,
    public.leaver_file_pieces, public.leaver_file_sorts, public.leaver_files,
    public.medical_visits, public.notice_attachments, public.notice_copies,
    public.notice_files, public.notice_recipients, public.notices, public.person_state,
    public.register_named_teachers, public.report_card_entries,
    public.report_card_requests, public.request_escalations, public.schools,
    public.section_move_plans, public.signature_images, public.signed_copies,
    public.signing_codes, public.staff, public.staff_pattern_checks,
    public.staff_patterns, public.student_emergency_contacts,
    public.student_group_classes, public.student_group_members,
    public.student_group_posts, public.student_groups, public.student_guardians,
    public.student_health_notes, public.transfer_package_sends,
    public.transfer_udise_releases, public.vocab, public.workspace_documents
    to anon, authenticated, service_role;
  grant maintain on
    public.consents, public.events, public.leave_holiday_rules, public.leave_year_rules,
    public.waitlist
    to service_role;
  grant maintain on
    public.students
    to anon, authenticated, service_role;
  grant maintain on
    public.student_health
    to authenticated, service_role;
  grant maintain on
    public.class_roster
    to authenticated, service_role;
end
$$;

reset lock_timeout;
