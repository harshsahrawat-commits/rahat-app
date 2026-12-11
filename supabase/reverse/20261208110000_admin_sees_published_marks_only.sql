-- Reverse of 20261208110000_admin_sees_published_marks_only.sql: the admin
-- keeps every open group's tests and marks again, as #1051 made it.
-- admin_holds() is put back as 20261128120000 made it (with marks.enter), and
-- groups_i_may_mark() and groups_i_may_mark_among()'s comment as
-- 20261125000000 made them. Nothing is lost: the migration stored nothing.

set lock_timeout = '10s';

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry. pupils.admit (#1025); a child''s record, the register and marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051); the board''s circulars (20261128120000). Read by has_ability(), children_in_scope() and sections_in_scope().';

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

comment on function public.groups_i_may_mark_among(uuid[]) is
  'Of the given teaching groups, those whose tests and marks the signed-in person may keep (groups_i_may_mark()). For the app, which asks about a few groups at a time rather than reading the admin''s whole list, which the API would cut at its row limit (#1051).';
