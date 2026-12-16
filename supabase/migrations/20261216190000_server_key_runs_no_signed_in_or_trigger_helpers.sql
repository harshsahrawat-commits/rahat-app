-- The server's own key no longer runs functions only signed-in people or
-- triggers use (#1416).
--
-- WHY THIS EXISTS. On hosted Supabase every new function in public may be run
-- by anon, authenticated and service_role (the key only Rahat's own server
-- holds) until a migration revokes it by name. The migrations below revoked
-- these functions from public, anon and authenticated, or from public and anon
-- alone, but never from service_role, while the tenant-isolation tests say
-- service_role may not run them. The tests passed only because the test
-- database gave new functions no default grant to service_role. Nobody is
-- harmed today (service_role already bypasses every row rule, and no teacher,
-- parent or visitor holds it), but the tests described something hosted does
-- not do.
--
-- WHAT IT DOES. Revokes execute from service_role on each function those
-- tests say it may not run: the screens' functions of remarks, memory and the
-- school calendar, result_sections_i_see(), the parked paperwork commit, the
-- department helpers and every trigger-only function of step 5a that hosted
-- left open to it. Each of these answers for auth.uid(), which the server's
-- key does not carry, or is a trigger's, which runs without the execute right;
-- no server code calls one through the server's key (checked 16 December
-- 2026: every caller passes the person's own client or Rahat's away pass).
-- The test databases now give service_role the same default grant hosted
-- does (supabase/rls.integration.test.ts, scripts/school-import/test-database.ts),
-- so a revoke that forgets service_role fails there as it would on hosted.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Revokes only, of functions the
-- deployed app never calls with the server's key.
--
-- Reverse: supabase/reverse/20261216190000_server_key_runs_no_signed_in_or_trigger_helpers.sql.

revoke execute on function public.commit_document_identity(uuid,uuid,text,text,uuid,uuid,text,jsonb,text) from service_role;
revoke execute on function public.write_remark(uuid,uuid,uuid,uuid,text) from service_role;
revoke execute on function public.change_remark(uuid,text) from service_role;
revoke execute on function public.delete_remark(uuid) from service_role;
revoke execute on function public.share_section_remarks(uuid) from service_role;
revoke execute on function public.parent_child_remarks(uuid) from service_role;
revoke execute on function public.remark_child_results(uuid) from service_role;
revoke execute on function public.remark_child_siblings(uuid) from service_role;
revoke execute on function public.children_i_may_read() from service_role;
revoke execute on function public.memory_side_open(uuid,text) from service_role;
revoke execute on function public.remember(uuid,uuid,text,text,text,date,date,uuid,uuid,uuid,uuid,text) from service_role;
revoke execute on function public.correct_memory(uuid,uuid,text,date,date) from service_role;
revoke execute on function public.close_memory(uuid,date) from service_role;
revoke execute on function public.memory_done(uuid,boolean) from service_role;
revoke execute on function public.forget_memory(uuid) from service_role;
revoke execute on function public.rahat_promise(text,uuid,text,date,text) from service_role;
revoke execute on function public.not_a_promise(uuid) from service_role;
revoke execute on function public.note_for_record(uuid,uuid,text,date,uuid,uuid,text) from service_role;
revoke execute on function public.correct_record_note(uuid,uuid,text,date) from service_role;
revoke execute on function public.close_record_note(uuid,date) from service_role;
revoke execute on function public.remove_record_note(uuid) from service_role;
revoke execute on function public.memory_copy_made(uuid,text,text,text[]) from service_role;
revoke execute on function public.my_memory_list(uuid,text,boolean) from service_role;
revoke execute on function public.memory_about(uuid,uuid) from service_role;
revoke execute on function public.application_notes(uuid,uuid) from service_role;
revoke execute on function public.place_as_of(uuid,uuid,date) from service_role;
revoke execute on function public.child_timeline(uuid,uuid) from service_role;
revoke execute on function public.save_calendar_week(uuid,uuid,text) from service_role;
revoke execute on function public.remove_calendar_week(uuid) from service_role;
revoke execute on function public.save_calendar_days(uuid,jsonb,uuid) from service_role;
revoke execute on function public.remove_calendar_day(uuid) from service_role;
revoke execute on function public.set_exam_marks_due(uuid,date) from service_role;
revoke execute on function public.record_calendar_file(uuid,uuid) from service_role;
revoke execute on function public.announce_calendar_change(uuid,text) from service_role;
revoke execute on function public.parent_child_calendar(uuid) from service_role;
revoke execute on function public.parent_child_calendar_news(uuid) from service_role;
revoke execute on function public.calendar_row_guard() from service_role;
revoke execute on function public.result_sections_i_see(uuid) from service_role;
revoke execute on function public.staff_kind_keeps_departments() from service_role;
revoke execute on function public.staff_kinds_no_sign_in_keeps_departments() from service_role;
revoke execute on function public.welcome_guide_stamp() from service_role;
revoke execute on function public.department_members_guard() from service_role;
revoke execute on function public.department_members_never_empty() from service_role;
revoke execute on function public.department_member_jobs_guard() from service_role;
revoke execute on function public.departments_guard() from service_role;
revoke execute on function public.staff_left_ends_departments() from service_role;
revoke execute on function public.staff_admin_joins_office() from service_role;
