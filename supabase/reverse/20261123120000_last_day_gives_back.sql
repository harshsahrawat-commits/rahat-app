-- Reverse of migration 20261123120000_last_day_gives_back.sql: a last day
-- moved later or cleared no longer gives back what it ended, the last-day
-- triggers no longer record what they end, and the admin's read of what
-- stands on a person after their last day is gone.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The record of what each last day ended (staff_leaving_ends).
-- The assignments and places themselves stay as they are, ended or given
-- back: they are ordinary rows of School set-up and the Departments page.
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other, after the code that calls staff_leaving_stands() and
-- reads staff_leaving_ends is gone from the deployed app.

set lock_timeout = '10s';

-- §4
drop function public.staff_leaving_stands(uuid, uuid);
drop function public.cover_arrangers_on(uuid, uuid, date);

-- §3
drop trigger staff_left_back on public.staff;
drop function public.staff_left_back();

-- §2: the two triggers' functions as 20261110120000 and 20261120220000 made them.
create or replace function public.staff_left_ends_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.responsibility_assignments ra
  set valid_to = greatest(new.left_on, ra.valid_from)
  where ra.staff_id = new.id and ra.school_id = new.school_id
    and (ra.valid_to is null or ra.valid_to > greatest(new.left_on, ra.valid_from));

  update public.teaching_assignments ta
  set valid_to = greatest(new.left_on, ta.valid_from)
  where ta.staff_id = new.id and ta.school_id = new.school_id
    and (ta.valid_to is null or ta.valid_to > greatest(new.left_on, ta.valid_from));

  return null;
end;
$$;

comment on function public.staff_left_ends_assignments() is
  'A member of staff''s last day ends their responsibilities and teaching: any that run past it are brought to that day (or to their own first day, if later). Runs when a last day is set or moved earlier (#323).';
revoke execute on function public.staff_left_ends_assignments() from public, anon, authenticated;

create or replace function public.staff_left_ends_departments() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_department uuid;
begin
  -- The person's departments are locked in one order, so two such changes
  -- at once wait for each other instead of each holding what the other needs.
  perform 1 from public.departments d
  where d.id in (
    select m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
  )
  order by d.id
  for no key update;
  if new.left_on is not null and (old.left_on is null or new.left_on < old.left_on) then
    update public.department_members m
    set valid_to = greatest(new.left_on, m.valid_from)
    where m.staff_id = new.id and m.school_id = new.school_id
      and (m.valid_to is null or m.valid_to > greatest(new.left_on, m.valid_from));
  end if;
  -- A membership that already ended on or before the last day was not
  -- touched above, yet the person now counts only up to their last day.
  for v_department in
    select distinct m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
    order by m.department_id
  loop
    perform public.department_must_stay_staffed(v_department);
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_left_ends_departments() from public, anon, authenticated;
comment on function public.staff_left_ends_departments() is
  'A member of staff''s last day ends their department memberships on that day, and is refused when it would leave a switched-on department with nobody from then on (hint department_would_be_empty); so is a joining day moved later. docs/groundwork-plan.md, D1.';

drop function public.leaving_ended(uuid, uuid, text, uuid, date, date, date);

-- §1
drop table public.staff_leaving_ends;
