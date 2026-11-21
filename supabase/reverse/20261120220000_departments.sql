-- Reverse of migration 20261120220000_departments.sql: the school has no
-- departments again. Drops the four tables (departments, their members, the
-- named jobs and who holds each), the rules that keep a switched-on
-- department from being empty, the three triggers on staff, the starting
-- list and subject_department_staff(); puts schools_seed_staff_kinds() back
-- as 20261117060000_staff_leave.sql made it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every department a school set up or renamed, who is in
-- each and since when, each head, the named jobs and who holds them, and
-- which department takes the work of one that is off. Only the daily backup
-- brings them back. Staff, their kinds, responsibilities and what they can
-- do are untouched: nothing else reads a department in this migration.
--
-- HOW TO USE IT: deploy application code that no longer reads or writes
-- departments first (the D2 screens and whatever later sends work to a
-- department); then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '10s';

drop function public.subject_department_staff(uuid);

drop trigger staff_admin_joins_office_update on public.staff;
drop trigger staff_admin_joins_office_insert on public.staff;
drop function public.staff_admin_joins_office();
drop trigger staff_left_ends_departments on public.staff;
drop function public.staff_left_ends_departments();

-- A new school starts with every list, leave types included
-- (20261117060000_staff_leave.sql).
create or replace function public.schools_seed_staff_kinds() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_default_staff_kinds(new.id);
  perform public.seed_default_staff_designations(new.id);
  perform public.seed_default_responsibilities(new.id);
  perform public.seed_default_leave_types(new.id);
  return new;
end;
$$;
revoke execute on function public.schools_seed_staff_kinds() from public, anon, authenticated;

drop function public.office_takes_its_people(uuid, uuid);
drop function public.seed_default_departments(uuid);

-- The tables take their own triggers, policies and indexes with them.
drop table public.department_member_jobs;
drop table public.department_jobs;
drop table public.department_members;
drop table public.departments;

drop function public.department_member_jobs_guard();
drop function public.departments_guard();
drop function public.department_members_never_empty();
drop function public.department_members_guard();
drop function public.department_must_stay_staffed(uuid);
drop function public.department_first_empty_day(uuid);

reset lock_timeout;
