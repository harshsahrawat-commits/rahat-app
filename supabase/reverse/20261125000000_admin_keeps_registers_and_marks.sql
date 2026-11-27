-- Reverse of migration 20261125000000_admin_keeps_registers_and_marks.sql:
-- the school's admin again takes no register and keeps no test or mark,
-- and reads a test only once it is published (#1051, part 2).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the migration adds no table and no column.
-- Registers the admin took, and tests and marks the admin added or entered
-- while it was applied, stay as they are, ordinary rows their teachers keep.
-- It drops groups_i_may_mark() and groups_i_may_mark_among(), which the
-- app's mark sheets read (app/[school]/marks/read.ts, app/actions/marks.ts):
-- revert that app change before running this, or a group's tests and a
-- test's page cannot load.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other.

set lock_timeout = '10s';

-- The table rules on tests and tests_i_mark() as 20261003180000 left them.
drop policy assessments_insert on public.assessments;
create policy assessments_insert on public.assessments for insert to authenticated
  with check (teaching_group_id in (select public.groups_i_mark()));
drop policy assessments_update on public.assessments;
create policy assessments_update on public.assessments for update to authenticated
  using (teaching_group_id in (select public.groups_i_mark()))
  with check (teaching_group_id in (select public.groups_i_mark()));
drop policy assessments_read on public.assessments;
create policy assessments_read on public.assessments for select to authenticated
  using (
    teaching_group_id in (select public.groups_i_mark())
    or (published_at is not null and teaching_group_id in (select public.groups_i_see_published()))
  );

create or replace function public.tests_i_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.assessments a
  where a.teaching_group_id in (select public.groups_i_mark());
$$;
revoke execute on function public.tests_i_mark() from public, anon;
grant execute on function public.tests_i_mark() to authenticated;
comment on function public.tests_i_mark() is
  'The tests of the groups whose marks the signed-in person keeps (groups_i_mark). #64.';

drop function public.groups_i_may_mark_among(uuid[]);
drop function public.groups_i_may_mark();

-- groups_i_mark() as 20261003180000 left it.
create or replace function public.groups_i_mark() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct gs.teaching_group_id
  from public.teaching_group_sections gs
  where gs.teaching_group_id in (select public.groups_i_teach())
    and gs.section_id in (select public.sections_in_scope('marks.enter'));
$$;
revoke execute on function public.groups_i_mark() from public, anon;
grant execute on function public.groups_i_mark() to authenticated;
comment on function public.groups_i_mark() is
  'The teaching groups whose tests and marks the signed-in person keeps: they teach the group today and hold marks.enter for one of its Sections. #64.';

-- admin_holds() as 20261124230000 left it.
create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: pupils.admit (#1025), and a child''s record: pupils.details, pupils.family, pupils.place, health.manage and remarks.write (#1051). Read by has_ability(), children_in_scope() and sections_in_scope().';
