-- Reverse of 20261216160000_closing_a_group_takes_off_a_teacher_not_yet_started:
-- teaching_groups_closed_ends_assignments() as 20261108010000 left it. The
-- one-day stubs the migration removed once are not put back: they named a
-- teacher on a closed group for a day it never ran.
create or replace function public.teaching_groups_closed_ends_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.teaching_assignments ta
  set valid_to = greatest(new.closed_on, ta.valid_from)
  where ta.teaching_group_id = new.id and ta.school_id = new.school_id
    and (ta.valid_to is null or ta.valid_to > greatest(new.closed_on, ta.valid_from));
  return null;
end;
$$;

comment on function public.teaching_groups_closed_ends_assignments() is
  'Closing a teaching group ends its teachers on the closing day (or on their own first day, if later): a row with no last day, or a later one, is brought to that day (#652).';
revoke execute on function public.teaching_groups_closed_ends_assignments() from public, anon, authenticated;
