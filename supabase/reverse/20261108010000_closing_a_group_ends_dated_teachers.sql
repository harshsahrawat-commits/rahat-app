-- Reverse of migration 20261108010000_closing_a_group_ends_dated_teachers.sql:
-- closing a teaching group goes back to ending only the teachers with no last
-- day, as 20260930120000 (part 7) left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT DOES NOT PUT BACK. The last days the migration brought forward on
-- groups already closed stay as they are: the old ones come back only from the
-- daily backup. No application code depends on the new rule, so this can run
-- before or after any deploy.
--
-- HOW TO USE IT, only if the change has to come out: copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

create or replace function public.teaching_groups_closed_ends_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.teaching_assignments ta
  set valid_to = greatest(new.closed_on, ta.valid_from)
  where ta.teaching_group_id = new.id and ta.school_id = new.school_id and ta.valid_to is null;
  return null;
end;
$$;

comment on function public.teaching_groups_closed_ends_assignments() is null;
revoke execute on function public.teaching_groups_closed_ends_assignments() from public, anon, authenticated;
