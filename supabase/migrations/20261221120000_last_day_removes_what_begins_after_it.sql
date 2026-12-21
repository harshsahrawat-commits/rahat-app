-- A last day removes what was due to begin after it, and gives it back as it
-- was when the day moves later or is cleared (#995).
--
-- WHY THIS EXISTS. A last day at the school ends a person's teaching, their
-- responsibilities and their department places on that day
-- (staff_left_ends_assignments(), staff_left_ends_departments(),
-- 20261123120000), by the rule valid_to = greatest(left_on, valid_from). So
-- one due to begin after the last day was not removed but cut down to its
-- own first day. Mr Tarun, Class teacher of 4-A until 30 November and
-- recorded to take 4-A again from 23 January, given a last day of
-- 28 November, stayed Class teacher of 4-A on 23 January alone, and a member
-- of his department on 29 November alone, weeks after he had left: "who is
-- 4-A's Class teacher on 23 January?" could answer with him, a request to
-- the Class teacher that day could go to him, and a new Class teacher for
-- 4-A from before that day could be refused for that one day.
--
-- WHAT IT DOES.
--   §1 staff_leaving_ends gains removed_row: how a removed assignment or
--      place stood (the whole row, and a department place's jobs), so it can
--      be put back with the same id. Empty for one the last day only ended.
--   §2 leaving_removed() records a removal, keeping where an open record
--      says it ran before (the day moved earlier again).
--   §3 staff_left_ends_assignments() and staff_left_ends_departments(): one
--      that begins after the last day is removed and recorded; one that
--      began on or before it ends on it, as before.
--   §4 staff_left_back(): a removed one whose first day the new last day now
--      reaches is put back, with its id, dates, headship and jobs, never past
--      the new last day, with the checks the ended ones get (a class someone
--      else took over, the school's rules); one the new last day still falls
--      before stays removed. A class whose group was closed before its
--      first day stays removed, recorded as changed since, as closing a
--      group takes off a teacher who would start after its closing day
--      (20261216160000); one closed on or after its first day comes back up
--      to the closing day, as an ended one does. A removed one that stays
--      removed keeps how it stood, so the person's page names it. The rest
--      is as 20261123120000 made it, with the departments of removed places
--      locked in the same order as the rest.
--   §5 teaching_assignments_guard() lets a closed group take a teacher who
--      stops by its closing day, so a class can come back up to it; a
--      teacher running past the closing day is still refused.
-- Rows cut down by a last day before this migration stay as they are:
-- production holds no school, and a local stack is seeded afresh.
--
-- WHO READS AND WRITES. staff_leaving_ends keeps its grants (the admin
-- reads; nobody writes through the API); the new column is read by the
-- admin's Staff page, to name a removed item that stays removed. The new
-- helpers are the triggers' alone.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a new column, a new
-- helper, and the three trigger functions replaced with the same names. The
-- deployed Staff page reads staff_leaving_ends' existing columns, and a
-- removed row comes back with its own id, so "what came back" names it as
-- before. Production holds no school.
--
-- The reverse is supabase/reverse/20261221120000_last_day_removes_what_begins_after_it.sql.

set lock_timeout = '10s';

-- ─── §1 how a removed one stood ─────────────────────────────────────────────

alter table public.staff_leaving_ends add column removed_row jsonb;
comment on column public.staff_leaving_ends.removed_row is
  'A last day removed it, since it was to begin after that day (#995): {"row": the whole row, "jobs": a department place''s job ids}, so a later or cleared last day puts it back with the same id. Null for one the last day only ended.';

-- ─── §2 recording a removal ─────────────────────────────────────────────────

-- Records that a last day removed one assignment or place that was to begin
-- after it. p_was is its last day as it stood (null: no end). An open record
-- for it already (the day moved earlier again, past its first day) keeps
-- where it ran before, unless someone changed its last day in between, as
-- leaving_ended() does. Called only by the triggers below.
create or replace function public.leaving_removed(
  p_school uuid, p_staff uuid, p_kind text, p_row uuid, p_was date, p_left date, p_removed jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_open public.staff_leaving_ends;
begin
  select e.* into v_open from public.staff_leaving_ends e
   where e.kind = p_kind and e.row_id = p_row and e.open
   for update;
  if found then
    update public.staff_leaving_ends
       set ended_from = case when v_open.ended_to is not distinct from p_was then v_open.ended_from else p_was end,
           ended_to = p_left, left_on = p_left, last_change = 'ended', removed_row = p_removed,
           head_stays_ended = false, changed_at = now()
     where id = v_open.id;
  else
    insert into public.staff_leaving_ends (school_id, staff_id, kind, row_id, ended_from, ended_to, left_on, removed_row)
    values (p_school, p_staff, p_kind, p_row, p_was, p_left, p_left, p_removed);
  end if;
end;
$$;
revoke execute on function public.leaving_removed(uuid, uuid, text, uuid, date, date, jsonb) from public, anon, authenticated, service_role;

-- ─── §3 a last day removes what begins after it ─────────────────────────────

-- As 20261123120000 made it, with one that begins after the last day removed.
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
    select ra.id, ra.valid_from, ra.valid_to, to_jsonb(ra) as whole
      from public.responsibility_assignments ra
     where ra.staff_id = new.id and ra.school_id = new.school_id
       and (ra.valid_to is null or ra.valid_to > greatest(new.left_on, ra.valid_from) or ra.valid_from > new.left_on)
     order by ra.id
     for update
  loop
    if v_r.valid_from > new.left_on then
      -- To begin after they leave: it never stands (#995).
      delete from public.responsibility_assignments where id = v_r.id;
      perform public.leaving_removed(new.school_id, new.id, 'responsibility', v_r.id, v_r.valid_to, new.left_on,
                                     jsonb_build_object('row', v_r.whole));
      continue;
    end if;
    v_to := new.left_on;
    update public.responsibility_assignments set valid_to = v_to where id = v_r.id;
    perform public.leaving_ended(new.school_id, new.id, 'responsibility', v_r.id, v_r.valid_to, v_to, new.left_on);
  end loop;

  for v_r in
    select ta.id, ta.valid_from, ta.valid_to, to_jsonb(ta) as whole
      from public.teaching_assignments ta
     where ta.staff_id = new.id and ta.school_id = new.school_id
       and (ta.valid_to is null or ta.valid_to > greatest(new.left_on, ta.valid_from) or ta.valid_from > new.left_on)
     order by ta.id
     for update
  loop
    if v_r.valid_from > new.left_on then
      delete from public.teaching_assignments where id = v_r.id;
      perform public.leaving_removed(new.school_id, new.id, 'teaching', v_r.id, v_r.valid_to, new.left_on,
                                     jsonb_build_object('row', v_r.whole));
      continue;
    end if;
    v_to := new.left_on;
    update public.teaching_assignments set valid_to = v_to where id = v_r.id;
    perform public.leaving_ended(new.school_id, new.id, 'teaching', v_r.id, v_r.valid_to, v_to, new.left_on);
  end loop;

  return null;
end;
$$;
comment on function public.staff_left_ends_assignments() is
  'A member of staff''s last day ends their responsibilities and teaching: any that run past it are brought to that day, and any that begin after it are removed (#995), each recorded in staff_leaving_ends so a later day can give it back. Runs when a last day is set or moved earlier (#323, #921).';

-- As 20261123120000 made it, with a place that begins after the last day removed.
create or replace function public.staff_left_ends_departments() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_department uuid;
  v_r record;
  v_to date;
  v_jobs jsonb;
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
      select m.id, m.valid_from, m.valid_to, to_jsonb(m) as whole
        from public.department_members m
       where m.staff_id = new.id and m.school_id = new.school_id
         and (m.valid_to is null or m.valid_to > greatest(new.left_on, m.valid_from) or m.valid_from > new.left_on)
       order by m.id
       for update
    loop
      if v_r.valid_from > new.left_on then
        -- To begin after they leave: it never stands (#995). Its jobs go
        -- with it, and are kept to come back with it.
        select coalesce(jsonb_agg(mj.job_id order by mj.job_id), '[]'::jsonb) into v_jobs
          from public.department_member_jobs mj
         where mj.member_id = v_r.id and mj.school_id = new.school_id;
        delete from public.department_members where id = v_r.id;
        perform public.leaving_removed(new.school_id, new.id, 'department', v_r.id, v_r.valid_to, new.left_on,
                                       jsonb_build_object('row', v_r.whole, 'jobs', v_jobs));
        continue;
      end if;
      v_to := new.left_on;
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
comment on function public.staff_left_ends_departments() is
  'A member of staff''s last day ends their department memberships on that day and removes any that begin after it (#995), each recorded in staff_leaving_ends so a later day can give it back, and is refused when it would leave a switched-on department with nobody from then on (hint department_would_be_empty); so is a joining day moved later. docs/groundwork-plan.md, D1; #921.';

-- ─── §4 a last day moved later or cleared puts a removed one back ───────────

-- One removed record (staff_leaving_ends.removed_row) when the person's last
-- day moves later or is cleared to p_left: put back, with its id, when
-- p_left reaches its first day, never past p_left; left removed when p_left
-- still falls before it. Called only by staff_left_back().
create or replace function public.leaving_put_back(p_e public.staff_leaving_ends, p_left date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := p_e.removed_row -> 'row';
  v_from date := (p_e.removed_row -> 'row' ->> 'valid_from')::date;
  v_group uuid := (p_e.removed_row -> 'row' ->> 'teaching_group_id')::uuid;
  v_to date;
  v_closed date;
  v_change text;
  v_head boolean := false;
  v_job uuid;
begin
  -- Where it may run now: where it ran before, never past the new last day.
  v_to := case
    when p_left is null then p_e.ended_from
    when p_e.ended_from is null then p_left
    else least(p_e.ended_from, p_left)
  end;

  -- Something with its id stands again (put there by someone since): not the
  -- last day's to give back.
  if (p_e.kind = 'responsibility' and exists (select 1 from public.responsibility_assignments r where r.id = p_e.row_id))
     or (p_e.kind = 'teaching' and exists (select 1 from public.teaching_assignments t where t.id = p_e.row_id))
     or (p_e.kind = 'department' and exists (select 1 from public.department_members m where m.id = p_e.row_id)) then
    update public.staff_leaving_ends
       set open = false, last_change = 'changed_since', left_on = p_left, changed_at = now()
     where id = p_e.id;
    return;
  end if;

  -- The new last day still falls before its first day: it stays removed.
  if p_left is not null and p_left < v_from then
    update public.staff_leaving_ends set left_on = p_left where id = p_e.id;
    return;
  end if;

  if p_e.kind = 'teaching' then
    select g.closed_on into v_closed
      from public.teaching_groups g
     where g.id = v_group and g.school_id = p_e.school_id;
    -- Its group gone, or closed before the class was to begin: nothing to
    -- come back to, as closing a group takes off a teacher who would start
    -- after its closing day (20261216160000). Kept as it stood
    -- (removed_row), so the person's page can name it.
    if not found or v_closed < v_from then
      update public.staff_leaving_ends
         set open = false, last_change = 'changed_since', left_on = p_left, changed_at = now()
       where id = p_e.id;
      return;
    end if;
    -- A group closed on or after its first day stops it there, as it stops
    -- one the last day only ended (staff_left_back()).
    if v_closed is not null then
      v_to := case when v_to is null then v_closed else least(v_to, v_closed) end;
    end if;
    -- A class someone else begins teaching after the day it was removed, on
    -- a day it would run: they took it over, so it stays removed. A
    -- colleague teaching beside them all along, and a stand-in a long-leave
    -- plan gave the class to, do not count, as for one that was ended.
    if exists (
      select 1 from public.teaching_assignments o
       where o.teaching_group_id = v_group and o.school_id = p_e.school_id and o.staff_id <> p_e.staff_id
         and o.valid_from > p_e.ended_to and (v_to is null or o.valid_from <= v_to)
         and (o.valid_to is null or o.valid_to >= v_from)
         and not exists (
           select 1 from public.leave_plan_changes c
            where c.school_id = o.school_id and c.kind = 'group'
              and c.teaching_group_id = o.teaching_group_id and c.staff_id = o.staff_id
              and o.id = any (c.assignment_ids)
         )
    ) then
      update public.staff_leaving_ends
         set open = false, last_change = 'taken', left_on = p_left, changed_at = now()
       where id = p_e.id;
      return;
    end if;
  end if;

  v_row := v_row || jsonb_build_object('valid_to', v_to);
  begin
    if p_e.kind = 'responsibility' then
      insert into public.responsibility_assignments
      select (jsonb_populate_record(null::public.responsibility_assignments, v_row)).*;
    elsif p_e.kind = 'teaching' then
      insert into public.teaching_assignments
      select (jsonb_populate_record(null::public.teaching_assignments, v_row)).*;
    else
      insert into public.department_members
      select (jsonb_populate_record(null::public.department_members, v_row)).*;
    end if;
    -- Back in full: to where it ran before, or as far as its closed group lets it.
    v_change := case when v_to is not distinct from p_e.ended_from or v_to is not distinct from v_closed then 'back' else 'partly_back' end;
  exception when check_violation or unique_violation or exclusion_violation or foreign_key_violation then
    v_change := 'taken';
  end;
  -- A department place refused only for its headship (someone else heads
  -- the department now) comes back without it.
  if v_change = 'taken' and p_e.kind = 'department' and coalesce((v_row ->> 'is_head')::boolean, false) then
    begin
      insert into public.department_members
      select (jsonb_populate_record(
        null::public.department_members,
        v_row || jsonb_build_object('is_head', false, 'head_from', null, 'head_to', null)
      )).*;
      v_head := true;
      v_change := case when v_to is not distinct from p_e.ended_from then 'back' else 'partly_back' end;
    exception when check_violation or unique_violation or exclusion_violation or foreign_key_violation then
      v_change := 'taken';
      v_head := false;
    end;
  end if;
  -- A place's jobs come back with it: each of its department's that is
  -- still in use. One the school's rules refuse now stays off, and never
  -- refuses the save of the last day.
  if v_change <> 'taken' and p_e.kind = 'department' then
    for v_job in
      select j.id
        from public.department_jobs j
       where j.school_id = p_e.school_id and j.retired_at is null
         and j.department_id = (v_row ->> 'department_id')::uuid
         and j.id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_e.removed_row -> 'jobs', '[]'::jsonb)) x)
       order by j.id
    loop
      begin
        insert into public.department_member_jobs (school_id, member_id, job_id)
        values (p_e.school_id, p_e.row_id, v_job)
        on conflict do nothing;
      exception when check_violation or unique_violation or exclusion_violation or foreign_key_violation then
        null;
      end;
    end loop;
  end if;

  if v_change = 'partly_back' then
    update public.staff_leaving_ends
       set ended_to = v_to, left_on = p_left, last_change = 'partly_back', removed_row = null,
           head_stays_ended = v_head, changed_at = now()
     where id = p_e.id;
  elsif v_change = 'taken' then
    update public.staff_leaving_ends
       set open = false, left_on = p_left, last_change = 'taken', changed_at = now()
     where id = p_e.id;
  else
    update public.staff_leaving_ends
       set open = false, left_on = p_left, last_change = 'back', removed_row = null,
           head_stays_ended = v_head, changed_at = now()
     where id = p_e.id;
  end if;
end;
$$;
revoke execute on function public.leaving_put_back(public.staff_leaving_ends, date) from public, anon, authenticated, service_role;

-- As 20261123120000 made it, with a removed one handed to leaving_put_back().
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
  -- The person's departments, in the order the other last-day triggers lock
  -- them, with those of places a last day removed (#995), so putting one
  -- back takes no lock out of that order.
  perform 1 from public.departments d
  where d.id in (
    select m.department_id from public.department_members m
    where m.staff_id = new.id and m.school_id = new.school_id
    union
    select (e.removed_row -> 'row' ->> 'department_id')::uuid from public.staff_leaving_ends e
    where e.staff_id = new.id and e.school_id = new.school_id and e.open
      and e.kind = 'department' and e.removed_row is not null
  )
  order by d.id
  for no key update;

  for v_e in
    select e.* from public.staff_leaving_ends e
     where e.staff_id = new.id and e.school_id = new.school_id and e.open
     order by e.kind, e.row_id
     for update
  loop
    -- Removed because it was to begin after the last day (#995).
    if v_e.removed_row is not null then
      perform public.leaving_put_back(v_e, new.left_on);
      continue;
    end if;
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
comment on function public.staff_left_back() is
  'A member of staff''s last day moved later or cleared: each assignment and place it ended (staff_leaving_ends) runs again to where it ran before, never past the new last day, and each it removed comes back once the new last day reaches its first day (leaving_put_back(), #995), unless changed since or refused by the school''s rules now (#921).';

-- ─── §5 a closed group takes a teacher who stops by its closing day ────────

-- As 20261121160000_apply_long_leave_plan.sql made it, except that a new
-- teacher on a closed group is refused only when they would run past its
-- closing day: one who stops by then (a class a cleared last day gives back
-- up to the closing day, §4) changes nothing the closing decided.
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
      and (new.valid_to is null or new.valid_to > g.closed_on)
  ) then
    raise exception 'a closed teaching group cannot be given a teacher (group %)', new.teaching_group_id
      using errcode = 'check_violation', hint = 'group_closed';
  end if;
  return new;
end;
$$;
comment on function public.teaching_assignments_guard() is
  'A teaching assignment keeps its teacher and its group, and is not made on a closed group unless it stops by the closing day (#995). Step 4b of the school rebuild.';
