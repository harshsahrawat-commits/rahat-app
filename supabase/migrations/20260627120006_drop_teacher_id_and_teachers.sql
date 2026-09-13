-- M1 re-pour (6/6): the clean cutover. Drop teacher_id everywhere (no rollback
-- column — the DB snapshot is the net), switch signup to provision a school +
-- principal staff, and drop the teachers table. By the end of this file the word
-- teacher_id exists nowhere in the schema.
--
-- Safe because migration 5 already dropped every policy that referenced
-- teacher_id. DROP COLUMN ... CASCADE removes the column's dependents in one
-- shot: the (id, teacher_id) uniques, the (parent_id, teacher_id) composite FKs,
-- the teacher_id -> teachers FKs, and the teacher_id indexes. Dropped child-first
-- so a parent's unique(id, teacher_id) has no dependent child FK left when it goes.

alter table public.marks       drop column teacher_id cascade;
alter table public.attendance  drop column teacher_id cascade;
alter table public.students    drop column teacher_id cascade;
alter table public.assessments drop column teacher_id cascade;
alter table public.classes     drop column teacher_id cascade;

-- Signup now provisions a school + principal staff (mirrors today's "sign up and
-- you have your own workspace", in the school shape). Redefined BEFORE teachers
-- is dropped so the on_auth_user_created trigger never references a gone table.
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  new_school_id uuid;
begin
  insert into public.schools (name, slug)
  values ('My school', 'school-' || replace(new.id::text, '-', ''))
  returning id into new_school_id;

  insert into public.staff (school_id, user_id, role, email)
  values (new_school_id, new.id, 'principal', new.email);

  return new;
end;
$$;

-- CREATE OR REPLACE preserves the EXECUTE revokes from 20260429120340; re-assert
-- defensively so the RPC surface stays closed.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop table public.teachers cascade;
