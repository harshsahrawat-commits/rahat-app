-- Reverse of 20261221120000_last_day_removes_what_begins_after_it.sql: puts
-- back staff_left_ends_assignments(), staff_left_ends_departments() and
-- staff_left_back() as 20261123120000_last_day_gives_back.sql made them, and
-- teaching_assignments_guard() as 20261121160000_apply_long_leave_plan.sql
-- made it, so a closed group takes no new teacher again, so
-- a last day cuts one that begins after it down to its own first day again,
-- drops the two helpers and drops staff_leaving_ends.removed_row. A row a
-- last day removed while the migration stood stays removed: its record is
-- dropped with the column, as the migration's own text says of rows ended
-- before it.

-- As 20261110120000 made it, each assignment ended now recorded.
create or replace function public.staff_left_ends_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r record;
  v_to date;
begin
  for v_r in
    select ra.id, ra.valid_from, ra.valid_to
      from public.responsibility_assignments ra
     where ra.staff_id = new.id and ra.school_id = new.school_id
       and (ra.valid_to is null or ra.valid_to > greatest(new.left_on, ra.valid_from))
     order by ra.id
     for update
  loop
    v_to := greatest(new.left_on, v_r.valid_from);
    update public.responsibility_assignments set valid_to = v_to where id = v_r.id;
    perform public.leaving_ended(new.school_id, new.id, 'responsibility', v_r.id, v_r.valid_to, v_to, new.left_on);
  end loop;

  for v_r in
    select ta.id, ta.valid_from, ta.valid_to
      from public.teaching_assignments ta
     where ta.staff_id = new.id and ta.school_id = new.school_id
       and (ta.valid_to is null or ta.valid_to > greatest(new.left_on, ta.valid_from))
     order by ta.id
     for update
  loop
    v_to := greatest(new.left_on, v_r.valid_from);
    update public.teaching_assignments set valid_to = v_to where id = v_r.id;
    perform public.leaving_ended(new.school_id, new.id, 'teaching', v_r.id, v_r.valid_to, v_to, new.left_on);
  end loop;

  return null;
end;
$$;
comment on function public.staff_left_ends_assignments() is
  'A member of staff''s last day ends their responsibilities and teaching: any that run past it are brought to that day (or to their own first day, if later), each recorded in staff_leaving_ends so a later day can give it back. Runs when a last day is set or moved earlier (#323, #921).';
revoke execute on function public.staff_left_ends_assignments() from public, anon, authenticated;

-- As 20261120220000 made it, each place ended now recorded.
create or replace function public.staff_left_ends_departments() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_department uuid;
  v_r record;
  v_to date;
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
    for v_r in
      select m.id, m.valid_from, m.valid_to
        from public.department_members m
       where m.staff_id = new.id and m.school_id = new.school_id
         and (m.valid_to is null or m.valid_to > greatest(new.left_on, m.valid_from))
       order by m.id
       for update
    loop
      v_to := greatest(new.left_on, v_r.valid_from);
      update public.department_members set valid_to = v_to where id = v_r.id;
      perform public.leaving_ended(new.school_id, new.id, 'department', v_r.id, v_r.valid_to, v_to, new.left_on);
    end loop;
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
  'A member of staff''s last day ends their department memberships on that day, each recorded in staff_leaving_ends so a later day can give it back, and is refused when it would leave a switched-on department with nobody from then on (hint department_would_be_empty); so is a joining day moved later. docs/groundwork-plan.md, D1; #921.';

-- Runs before staff_left_ends_departments() when one save also moves the
-- joining day later (triggers on one event run in name order), so the
-- never-empty rule is asked of the places already given back.
create or replace function public.staff_left_back() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_e public.staff_leaving_ends;
  v_to date;
  v_now date;
  v_closed date;
  v_change text;
  v_head boolean;
begin
  -- The person's departments, in the order the other last-day triggers lock them.
  perform 1 from public.departments d
  where d.id in (
    select m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
  )
  order by d.id
  for no key update;

  for v_e in
    select e.* from public.staff_leaving_ends e
     where e.staff_id = new.id and e.school_id = new.school_id and e.open
     order by e.kind, e.row_id
     for update
  loop
    -- Where it may run now: where it ran before, never past the new last day.
    v_to := case
      when new.left_on is null then v_e.ended_from
      when v_e.ended_from is null then new.left_on
      else least(v_e.ended_from, new.left_on)
    end;
    v_closed := null;
    v_head := false;
    if v_e.kind = 'responsibility' then
      select ra.valid_to into v_now
        from public.responsibility_assignments ra
       where ra.id = v_e.row_id and ra.school_id = v_e.school_id and ra.staff_id = v_e.staff_id
       for update;
    elsif v_e.kind = 'teaching' then
      select ta.valid_to, g.closed_on into v_now, v_closed
        from public.teaching_assignments ta
        join public.teaching_groups g on g.id = ta.teaching_group_id and g.school_id = ta.school_id
       where ta.id = v_e.row_id and ta.school_id = v_e.school_id and ta.staff_id = v_e.staff_id
       for update of ta;
    else
      select m.valid_to into v_now
        from public.department_members m
       where m.id = v_e.row_id and m.school_id = v_e.school_id and m.staff_id = v_e.staff_id
       for update;
    end if;

    -- Gone, its last day changed by someone since, or its teaching group
    -- closed by then: not the last day's to give back.
    if not found or v_now is distinct from v_e.ended_to or (v_closed is not null and v_closed <= v_now) then
      update public.staff_leaving_ends
         set open = false, last_change = 'changed_since', left_on = new.left_on, changed_at = now()
       where id = v_e.id;
      continue;
    end if;
    -- A teaching group closed since stops it there.
    if v_closed is not null then
      v_to := case when v_to is null then v_closed else least(v_to, v_closed) end;
    end if;
    -- The new last day still falls before the day it was brought to (it was
    -- to begin after they leave, and still does): nothing comes back yet.
    if v_to is not null and v_to <= v_now then
      update public.staff_leaving_ends set left_on = new.left_on where id = v_e.id;
      continue;
    end if;
    -- A class someone else begins teaching after the day it ended, on a
    -- day it would come back for: they took it over, so it stays ended. A
    -- colleague who taught the group beside them all along does not count,
    -- and neither does a stand-in for a long leave, whenever the leave was
    -- planned and whoever's leave it is: an assignment a leave plan made
    -- (apply_long_leave_plan() keeps its id in leave_plan_changes) holds
    -- the class for the days of that leave only, so keeping the class
    -- ended for it would leave the class with nobody once the leave is
    -- over.
    if v_e.kind = 'teaching' and exists (
      select 1 from public.teaching_assignments ta
        join public.teaching_assignments o
          on o.teaching_group_id = ta.teaching_group_id and o.school_id = ta.school_id
       where ta.id = v_e.row_id and o.staff_id <> ta.staff_id
         and o.valid_from > v_now and (v_to is null or o.valid_from <= v_to)
         and not exists (
           select 1 from public.leave_plan_changes c
            where c.school_id = o.school_id and c.kind = 'group'
              and c.teaching_group_id = o.teaching_group_id and c.staff_id = o.staff_id
              and o.id = any (c.assignment_ids)
         )
    ) then
      update public.staff_leaving_ends
         set open = false, last_change = 'taken', left_on = new.left_on, changed_at = now()
       where id = v_e.id;
      continue;
    end if;

    begin
      if v_e.kind = 'responsibility' then
        update public.responsibility_assignments set valid_to = v_to where id = v_e.row_id;
      elsif v_e.kind = 'teaching' then
        update public.teaching_assignments set valid_to = v_to where id = v_e.row_id;
      else
        update public.department_members set valid_to = v_to where id = v_e.row_id;
      end if;
      -- Back in full: to where it ran before, or as far as its closed group lets it.
      v_change := case when v_to is not distinct from v_e.ended_from or v_to is not distinct from v_closed then 'back' else 'partly_back' end;
    exception when check_violation or unique_violation or exclusion_violation then
      v_change := 'taken';
    end;
    -- A department place refused only for its headship (someone else heads
    -- the department now) comes back without it: the headship stays ended
    -- on the day the last day brought it to.
    if v_change = 'taken' and v_e.kind = 'department' then
      begin
        update public.department_members m
           set valid_to = v_to,
               is_head = m.head_from <= v_now,
               head_from = case when m.head_from <= v_now then m.head_from end,
               head_to = case when m.head_from <= v_now then least(coalesce(m.head_to, v_now), v_now) end
         where m.id = v_e.row_id and m.is_head;
        if found then
          v_head := true;
          v_change := case when v_to is not distinct from v_e.ended_from then 'back' else 'partly_back' end;
        end if;
      exception when check_violation or unique_violation or exclusion_violation then
        v_change := 'taken';
        v_head := false;
      end;
    end if;

    if v_change = 'partly_back' then
      update public.staff_leaving_ends
         set ended_to = v_to, left_on = new.left_on, last_change = 'partly_back',
             head_stays_ended = v_head, changed_at = now()
       where id = v_e.id;
    else
      update public.staff_leaving_ends
         set open = false, left_on = new.left_on, last_change = v_change,
             head_stays_ended = v_head, changed_at = now()
       where id = v_e.id;
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_left_back() from public, anon, authenticated, service_role;
comment on function public.staff_left_back() is
  'A member of staff''s last day moved later or cleared: each assignment and place it ended (staff_leaving_ends) runs again to where it ran before, never past the new last day, unless changed since or refused by the school''s rules now (#921).';

drop function public.leaving_put_back(public.staff_leaving_ends, date);
drop function public.leaving_removed(uuid, uuid, text, uuid, date, date, jsonb);
alter table public.staff_leaving_ends drop column removed_row;

-- As 20261121160000_apply_long_leave_plan.sql made it: no new teacher on a closed group.
create or replace function public.teaching_assignments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A signed-in caller who is not the admin is refused by the table's own
  -- rules, with a clearer error, so the checks are skipped for them; but not
  -- inside a function that writes for such a caller and asks for every check
  -- (rahat.checked_writer, set by apply_long_leave_plan()), since the table's
  -- rules do not stop that function.
  if (select auth.uid()) is not null and not public.is_admin(new.school_id)
     and coalesce(current_setting('rahat.checked_writer', true), '') = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.staff_id is distinct from old.staff_id
    or new.teaching_group_id is distinct from old.teaching_group_id
    or new.school_id is distinct from old.school_id
  ) then
    raise exception 'a teaching assignment keeps its teacher and its group (assignment %)', old.id
      using errcode = 'check_violation', hint = 'assignment_moves';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.teaching_groups g
    where g.id = new.teaching_group_id and g.school_id = new.school_id and g.closed_on is not null
  ) then
    raise exception 'a closed teaching group cannot be given a teacher (group %)', new.teaching_group_id
      using errcode = 'check_violation', hint = 'group_closed';
  end if;
  return new;
end;
$$;
comment on function public.teaching_assignments_guard() is
  'A teaching assignment keeps its teacher and its group, and is not made on a closed group. Step 4b of the school rebuild.';
