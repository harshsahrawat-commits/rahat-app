-- The school's admin sees a test's marks only once they are published, and
-- never enters or changes a mark (audit F-028, F-073).
--
-- WHY THIS EXISTS. #1051 (20261125000000) let the admin keep every open
-- group's tests and marks: add a test, enter and change marks, publish, and
-- read a test before it is published. Harsh's answers of 5 December 2026
-- replace that for marks: "No it does not. It can only see the published
-- marks and remarks" (F-028), and "Admin has no reason to change marks ...
-- We don't want them to look at unpublished marks or remarks because that
-- feels like we are monitoring a teacher's or any other employee's work"
-- (F-073). Until now Mrs Rao, the admin, opened 3-A's Unit Test 1 before
-- Mrs Sharma published it and could change Aarav's mark.
--
-- WHAT IT DOES.
--   - admin_holds() (20261128120000) no longer lists marks.enter. The admin
--     keeps marks.see_published, so published marks stay in reach for every
--     child of the school (children_in_scope('marks.see_published')), and
--     my_codes(), codes_for_child() and codes_for_section() no longer give
--     the admin "enter marks", so no screen offers it.
--   - groups_i_may_mark() is groups_i_mark() again: the groups a person
--     teaches today with "enter marks". Its admin branch goes. tests_i_mark()
--     reads it, so the table rules on tests and marks, test_average() and
--     child_leaving_stands() (which shows a test's name only to whoever may
--     read the test) all follow without being re-poured. The function stays,
--     with groups_i_may_mark_among(), because the app deployed before this
--     change asks them; they now answer what groups_i_mark() answers.
--
-- WHAT STAYS. Remarks: the admin already reads a remark only once it is
-- shared (remarks_read, 20261030130000). Everything else the admin holds
-- (admin_holds()'s other codes) is unchanged.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Every function keeps its name and
-- signature. The deployed app asks groups_i_may_mark_among() whether the
-- admin keeps a group and now hears no, so it offers the admin no mark sheet
-- to keep, which is the decision; nothing it reads goes missing for anyone
-- else.
--
-- The reverse is supabase/reverse/20261208110000_admin_sees_published_marks_only.sql.

set lock_timeout = '10s';

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry but marks.enter. pupils.admit (#1025); a child''s record, the register and published marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051); the board''s circulars (20261128120000). The admin sees published marks only and enters none (audit F-028, F-073). Read by has_ability(), children_in_scope() and sections_in_scope().';

create or replace function public.groups_i_may_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.groups_i_mark();
$$;
revoke execute on function public.groups_i_may_mark() from public, anon;
grant execute on function public.groups_i_may_mark() to authenticated;
comment on function public.groups_i_may_mark() is
  'The teaching groups whose tests and marks the signed-in person may keep: those they teach today with "enter marks" (groups_i_mark()). The admin keeps none, and sees a test only once published (audit F-028, F-073, in place of #1051). Read by tests_i_mark() and the table rules on assessments.';

comment on function public.groups_i_may_mark_among(uuid[]) is
  'Of the given teaching groups, those whose tests and marks the signed-in person may keep (groups_i_may_mark(): the groups they teach today with "enter marks"; the admin none, audit F-073). For the app, which asks about the few groups a page or an action is about.';
