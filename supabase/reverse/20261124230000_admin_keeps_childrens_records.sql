-- Reverse of migration 20261124230000_admin_keeps_childrens_records.sql: the
-- school's admin again holds only "admit children" beyond setting the school
-- up and managing its staff, reads every child's record but changes none of
-- it, and writes no note on record (#1051, part 1).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the migration adds no table and no column.
-- Notes on record, remarks, health entries, family details and Section
-- places the admin wrote while it was applied stay as they are, ordinary
-- rows that their readers still read; the admin only stops changing them.
-- A child's page offers the admin its note box, "Write a remark" and the
-- rest from what the database answers (codes_for_child()), so with this
-- reverse applied it offers none again. An application's page offers the
-- note box to whoever admits children, the admin included since #1051
-- (writesNotes in app/[school]/admissions/[applicationId]/page.tsx): revert
-- that line first, or the admin is offered a box the database refuses.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other.

set lock_timeout = '10s';

-- admin_holds() as 20261124210000 left it.
create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: today pupils.admit (#1025). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- record_note_checks() as 20261031120000 left it: the admin only reads the
-- shared file, and removes a note.
create or replace function public.record_note_checks(s uuid, p_student uuid, p_application uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_staff_id(s) is null or public.is_admin(s) then
    raise exception 'only the school''s staff write in a child''s file, and the admin only reads it'
      using errcode = 'insufficient_privilege', hint = 'memory_not_member';
  end if;
  if num_nonnulls(p_student, p_application) <> 1 then
    raise exception 'a note on record is about one child or one application'
      using errcode = 'check_violation', hint = 'memory_about';
  end if;
  if p_student is not null and not (
       exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
       and p_student in (select public.children_in_scope('pupils.details'))
     ) then
    raise exception 'this child is not one you may write about'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
  if p_application is not null and not (
       exists (select 1 from public.admission_applications a where a.id = p_application and a.school_id = s)
       and s in (select public.schools_i_hold('pupils.admit'))
     ) then
    raise exception 'this application is not one you handle'
      using errcode = 'insufficient_privilege', hint = 'memory_out_of_reach';
  end if;
end;
$$;
revoke execute on function public.record_note_checks(uuid, uuid, uuid) from public, anon, authenticated, service_role;
