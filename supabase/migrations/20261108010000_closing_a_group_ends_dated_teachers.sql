-- Closing a teaching group ends every teacher still on it after the closing
-- day, not only those with no last day (#652).
--
-- WHY. teaching_groups_closed_ends_assignments() (20260930120000, part 7)
-- ended only the rows with no last day (valid_to is null). A school's own
-- files can give every row one (NextGen's import ends each on 31 March 2027,
-- the session's last day), and since #647 the admin can set a last day still
-- ahead on the page or from the Rahat bar. Such a teacher of a group closed in
-- November kept counting as its teacher until March: groups_i_teach() reads
-- the row's dates, not whether its group has closed, so they kept the group's
-- Sections in reach for everything their kind of account gives.
--
-- WHAT. Closing now moves any later last day to the closing day, or to the
-- row's own first day when that is later (a teacher due to start after the
-- closing), as it already did for a row with none. A row that already ends on
-- or before that day is left as it is: an end only moves a last day earlier,
-- the rule lib/school/still-running.ts keeps for the pages and Rahat.
--
-- Rows a closing has already left running past its day are brought forward
-- the same way, once, below.
--
-- The reverse is supabase/reverse/20261108010000_closing_a_group_ends_dated_teachers.sql.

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

-- The groups already closed: the same rule, once.
update public.teaching_assignments ta
set valid_to = greatest(g.closed_on, ta.valid_from)
from public.teaching_groups g
where g.id = ta.teaching_group_id and g.school_id = ta.school_id
  and g.closed_on is not null
  and (ta.valid_to is null or ta.valid_to > greatest(g.closed_on, ta.valid_from));
