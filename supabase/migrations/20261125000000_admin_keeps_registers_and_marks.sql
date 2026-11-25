-- The school's admin takes any Section's register and keeps any group's
-- tests and marks (#1051, part 2).
--
-- WHY THIS EXISTS. The owner decided on 21 November 2026 that the admin can
-- see and do anything inside their school, the Rahat team's case file
-- excepted (decision 18). That replaces the line of 3 October 2026 that the
-- admin marks no attendance and enters no marks, and that a test's marks
-- stay its teacher's working copy, from the admin too, until published (the
-- coordinator, 24 November 2026, on that rule). Until now the admin read
-- every register and every published test but could mark no child present,
-- add no test and enter no mark: when Mr Iyer is away and nobody takes 6-B's
-- register, Mrs Kapoor, the admin, could see the empty register and do
-- nothing about it.
--
-- WHAT IT DOES.
--   - admin_holds() (20261124210000, 20261124230000) lists the register and
--     marks codes too: attendance.mark, attendance.see, marks.enter and
--     marks.see_published. has_ability(), children_in_scope() and
--     sections_in_scope() read it, so the admin takes the register of every
--     Section of the school (the attendance rules and take_back_attendance_
--     mark() ask sections_in_scope('attendance.mark')), and the guards of
--     tests and marks, which check only for those who hold "enter marks",
--     check the admin's writes as they check a teacher's.
--   - A test belongs to a teaching group, and only those who keep the
--     group's marks add, change, publish and read it before it is published
--     (groups_i_mark(): the groups the person teaches today, where they hold
--     "enter marks"). That stays the person's own, as it is what "Waiting for
--     you", Rahat's re-check of a test's date and the side menu's Marks ask.
--     A new groups_i_may_mark() adds, for the admin, every group of the
--     school open today or later; tests_i_mark(), and so the table rules on
--     marks, and the table rules on tests read it in place of groups_i_mark().
--     So the admin opens any group's tests and mark sheet, adds a test, enters
--     and publishes marks, and reads a test before it is published.
--   - A new groups_i_may_mark_among(groups) answers which of a few groups the
--     person may keep, for the app's pages and actions. The admin's whole
--     list can pass a thousand groups in a large school, and a list read
--     through the API stops at its row limit (max_rows in supabase/
--     config.toml) without saying so, so the app never reads it whole.
--   - groups_i_mark() asks, beside sections_in_scope('marks.enter'), that the
--     person hold "enter marks" by their own place in the school
--     (holds_ability()). For anyone but the admin that changes nothing, as
--     the Sections answer only for someone who holds it; for the admin, now
--     answered every Section, it keeps a group the admin happens to teach
--     out of "Waiting for you" and the side menu, as before: the Admin kind
--     is fixed, and the admin takes no ability.
--
-- WHAT STAYS. The admin may do this work but is not asked to: "Waiting for
-- you" reads the codes the person holds by their own place in the school
-- (my_own_codes()) and the groups they keep by teaching (groups_i_mark()),
-- so no register or test to mark is put to the admin there, and Marks stays
-- out of the admin's side menu; the admin reaches a group's mark sheet from
-- the Section's results in Classes. Every rule a teacher's writes meet (a
-- mark within the test's maximum, a child in the group on the test's day,
-- nothing changed once published) meets the admin's too.

set lock_timeout = '10s';

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: pupils.admit (#1025); a child''s record: pupils.details, pupils.family, pupils.place, health.manage and remarks.write; and the register and marks: attendance.mark, attendance.see, marks.enter and marks.see_published (#1051). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- groups_i_mark() of 20261003180000, asking too that the person hold "enter
-- marks" by their own place (holds_ability(), 20261124210000): what is put to
-- the person stays their own. Read once per school, as a list, so the filter
-- adds no call per row.
create or replace function public.groups_i_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct gs.teaching_group_id
  from public.teaching_group_sections gs
  where gs.teaching_group_id in (select public.groups_i_teach())
    and gs.section_id in (select public.sections_in_scope('marks.enter'))
    and gs.school_id in (select me.school_id from public.my_staffing() me where public.holds_ability(me.school_id, 'marks.enter'));
$$;
revoke execute on function public.groups_i_mark() from public, anon;
grant execute on function public.groups_i_mark() to authenticated;
comment on function public.groups_i_mark() is
  'The teaching groups whose tests and marks the signed-in person keeps by teaching: they teach the group today and hold marks.enter for one of its Sections, by their own place in the school (holds_ability(); not as the admin, #1051). What "Waiting for you", the side menu and the re-check of a test''s date ask. #64.';

-- The groups whose tests the person may add, change and publish and whose
-- marks they may enter and read before publishing: those they keep by
-- teaching (groups_i_mark()), and for the admin every group of their school
-- that is open today or later. Beside groups_i_mark(), not inside it, so
-- what is put to the person stays their own.
create or replace function public.groups_i_may_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.groups_i_mark()
  union
  select g.id
  from public.teaching_groups g
  join public.my_staffing() adm on adm.school_id = g.school_id
  join public.academic_sessions ses on ses.id = g.session_id and ses.school_id = g.school_id
  where adm.is_admin and public.admin_holds('marks.enter')
    and ses.ends_on >= (now() at time zone 'Asia/Kolkata')::date
    and (g.closed_on is null or g.closed_on >= (now() at time zone 'Asia/Kolkata')::date);
$$;
revoke execute on function public.groups_i_may_mark() from public, anon;
grant execute on function public.groups_i_may_mark() to authenticated;
comment on function public.groups_i_may_mark() is
  'The teaching groups whose tests and marks the signed-in person may keep: groups_i_mark() (the groups they teach today with "enter marks"), and for the school''s admin every group of the school open today or later (#1051). Read by tests_i_mark() and the table rules on assessments; groups_i_mark() stays what is put to the person.';

-- Which of the given groups the person may keep the marks of: groups_i_may_mark()
-- asked of the few groups a page or an action is about. The rules decide
-- (groups_i_may_mark() is security definer); this only narrows the answer.
create or replace function public.groups_i_may_mark_among(p_groups uuid[]) returns setof uuid
language sql stable set search_path = '' as $$
  select distinct g.id
  from unnest(p_groups) as g(id)
  where g.id in (select public.groups_i_may_mark());
$$;
revoke execute on function public.groups_i_may_mark_among(uuid[]) from public, anon;
grant execute on function public.groups_i_may_mark_among(uuid[]) to authenticated;
comment on function public.groups_i_may_mark_among(uuid[]) is
  'Of the given teaching groups, those whose tests and marks the signed-in person may keep (groups_i_may_mark()). For the app, which asks about a few groups at a time rather than reading the admin''s whole list, which the API would cut at its row limit (#1051).';

-- tests_i_mark() of 20261003180000, reading groups_i_may_mark(): the table
-- rules on marks and test_average() follow.
create or replace function public.tests_i_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.assessments a
  where a.teaching_group_id in (select public.groups_i_may_mark());
$$;
revoke execute on function public.tests_i_mark() from public, anon;
grant execute on function public.tests_i_mark() to authenticated;
comment on function public.tests_i_mark() is
  'The tests of the groups whose marks the signed-in person may keep (groups_i_may_mark: their own, and for the admin every open group of the school). #64, #1051.';

drop policy assessments_insert on public.assessments;
create policy assessments_insert on public.assessments for insert to authenticated
  with check (teaching_group_id in (select public.groups_i_may_mark()));
drop policy assessments_update on public.assessments;
create policy assessments_update on public.assessments for update to authenticated
  using (teaching_group_id in (select public.groups_i_may_mark()))
  with check (teaching_group_id in (select public.groups_i_may_mark()));
drop policy assessments_read on public.assessments;
create policy assessments_read on public.assessments for select to authenticated
  using (
    teaching_group_id in (select public.groups_i_may_mark())
    or (published_at is not null and teaching_group_id in (select public.groups_i_see_published()))
  );
