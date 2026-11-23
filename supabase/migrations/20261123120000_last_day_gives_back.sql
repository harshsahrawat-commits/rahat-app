-- A last day taken back gives back what it ended, and the admin can read what
-- still stands on a person after their last day (docs/groundwork-plan.md 3.5,
-- C3; #921).
--
-- WHY THIS EXISTS. A last day at the school ends, on that day, a person's
-- teaching, their responsibilities, Class teacher included, and their places
-- in departments (staff_left_ends_assignments(), 20261110120000;
-- staff_left_ends_departments(), 20261120220000). Moving the day later, or
-- clearing it, reopened none of it: Rahat could not tell what the last day
-- ended from what the admin ended herself on the same day. So Ms Kapoor,
-- given 30 November by mistake and corrected to 31 March, kept her Finance
-- place and its Payslips job ended on 30 November, and the admin had to
-- notice and put each back by hand (#921). And as the admin sets the day,
-- nothing showed what else stands on the person after it: the substitutions
-- they are to take, the meetings they organise, the leave applications that
-- wait on them, the requests they hold and the department jobs and
-- headships they carry. Each moves on by itself (a substitution by someone
-- who has left covers nothing and the lesson needs a substitute again, a
-- meeting stops at its organiser's last day, a leave passes to the next
-- approver, a request moves on at Rahat's next upkeep), but some of those
-- rules live only in the database, where the screens cannot ask them.
--
-- WHAT IT DOES (the owner's reading (a) of #921, through the coordinator,
-- 23 November 2026: moving or clearing a last day gives back what it ended,
-- and the page says what came back).
--   §1 staff_leaving_ends: one row for each assignment or place a last day
--      ended, with where it ran before and the day it was brought to. Read
--      by the school's admin; written only by the triggers below.
--   §2 staff_left_ends_assignments() and staff_left_ends_departments() end
--      what they ended before, and now record each one (leaving_ended()).
--   §3 staff_left_back(): when a last day moves later or is cleared, each
--      recorded one still ending where the last day left it runs again to
--      where it ran before, but never past the new last day; a teaching
--      group closed since stops it there. One changed since (its last day
--      moved, or it is gone) stays as it is: that was someone's own choice.
--      A class someone else began teaching after it ended stays ended (a
--      stand-in a long-leave plan gave the class to, for the days of that
--      leave, does not count), and so does one the school's rules now
--      refuse (the Section has another Class teacher, the person was put
--      back in the department by hand); a department place whose headship
--      someone else holds now comes back without it. Every check the
--      guards make is made; a refusal never refuses the save of the last
--      day itself.
--   §4 staff_leaving_stands(): for the school's admin, what stands on a
--      person after their last day, each with who takes it on.
--
-- WHO READS AND WRITES. staff_leaving_ends: the admin reads; nobody writes
-- through the API. staff_leaving_stands(): the admin, for their own school.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Expand only: a new table, functions
-- replaced with the same names and triggers, a new trigger and a new read.
-- The deployed Staff page and the Rahat bar still say a later day gives
-- nothing back; for the few minutes until the code in the same pull request
-- is deployed, a later day gives back more than they say, on made-up data.
-- Assignments ended by a last day before this migration were never
-- recorded, so they stay ended, as before.
--
-- The reverse is supabase/reverse/20261123120000_last_day_gives_back.sql.

set lock_timeout = '10s';

-- ─── §1 what a last day ended ───────────────────────────────────────────────

create table public.staff_leaving_ends (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The person whose last day ended it.
  staff_id uuid not null,
  -- A teaching assignment, a responsibility (Class teacher included) or a
  -- place in a department, by its id. No foreign key: the three live in
  -- three tables, and one removed since simply has nothing to give back.
  kind text not null,
  row_id uuid not null,
  -- Its last day before the last day ended it (null: it ran on with no
  -- end), and the day the last day brought it to.
  ended_from date,
  ended_to date not null,
  -- The person's last day at the school when it was last ended or given back.
  left_on date,
  -- Still ended by the last day, so a later or cleared last day can give it
  -- back; false once it is back in full, changed since or refused.
  open boolean not null default true,
  -- What happened last: ended; back (in full); partly_back (up to a later
  -- last day, so still open); changed_since (its last day changed, or it is
  -- gone); taken (someone else took the class over, or the school's rules
  -- refuse it now).
  last_change text not null default 'ended',
  -- A department place that came back, in the save of changed_at, while
  -- someone else headed the department: the place is back, its headship
  -- stayed ended.
  head_stays_ended boolean not null default false,
  changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade,
  constraint staff_leaving_ends_kind_check check (kind in ('teaching', 'responsibility', 'department')),
  constraint staff_leaving_ends_change_check check (
    last_change in ('ended', 'back', 'partly_back', 'changed_since', 'taken')
    and (open = (last_change in ('ended', 'partly_back')))
  ),
  constraint staff_leaving_ends_dates_check check (ended_from is null or ended_from > ended_to)
);
comment on table public.staff_leaving_ends is
  'What a member of staff''s last day ended: a teaching assignment, a responsibility or a department place, with where it ran before. A last day moved later or cleared gives back each one still open (staff_left_back(); #921). Read by the school''s admin; written only by the last-day triggers.';

alter table public.staff_leaving_ends enable row level security;
-- One open record for each assignment or place: a last day moved earlier
-- again moves that record on.
create unique index staff_leaving_ends_open_uq on public.staff_leaving_ends (kind, row_id) where open;
create index staff_leaving_ends_staff_idx on public.staff_leaving_ends (staff_id, school_id, changed_at);
create index staff_leaving_ends_school_idx on public.staff_leaving_ends (school_id);

revoke all on public.staff_leaving_ends from anon, authenticated, service_role;
grant select on public.staff_leaving_ends to authenticated;
create policy staff_leaving_ends_admin_read on public.staff_leaving_ends for select to authenticated
  using (public.is_admin(school_id));

-- Records that a last day brought one assignment or place to p_to, from
-- p_was. An open record for it already (the day moved earlier again) moves
-- on; it keeps where it ran before, unless someone changed its last day in
-- between, which makes that the day to give back to. Called only by the
-- triggers below.
create or replace function public.leaving_ended(p_school uuid, p_staff uuid, p_kind text, p_row uuid, p_was date, p_to date, p_left date)
returns void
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
           ended_to = p_to, left_on = p_left, last_change = 'ended', changed_at = now()
     where id = v_open.id;
  else
    insert into public.staff_leaving_ends (school_id, staff_id, kind, row_id, ended_from, ended_to, left_on)
    values (p_school, p_staff, p_kind, p_row, p_was, p_to, p_left);
  end if;
end;
$$;
revoke execute on function public.leaving_ended(uuid, uuid, text, uuid, date, date, date) from public, anon, authenticated, service_role;

-- ─── §2 a last day ends what runs past it, and says so ──────────────────────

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

-- ─── §3 a last day moved later or cleared gives back what it ended ──────────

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

create trigger staff_left_back
  after update of left_on on public.staff
  for each row
  when (old.left_on is not null and (new.left_on is null or new.left_on > old.left_on))
  execute function public.staff_left_back();

-- ─── §4 what stands on a person after their last day ────────────────────────

-- Who arranges a substitute for one Section on one day, as
-- sections_i_arrange() decides it for the signed-in person (20261115060000,
-- decision 3a): the holders of "Arrangement in-charge" for its Class (or the
-- whole school) that day who can sign in, else, when nobody holds it, the
-- principal: the Principal kind who can sign in and is not an in-charge of
-- only some Classes (schools_i_principal()). Called only by
-- staff_leaving_stands().
create or replace function public.cover_arrangers_on(p_school uuid, p_section uuid, p_day date)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with sec as (
    select s.class_level_id from public.sections s where s.id = p_section and s.school_id = p_school
  ),
  held as (
    select ra.staff_id, st.user_id
      from public.responsibility_assignments ra
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
      cross join sec
     where ra.school_id = p_school and ra.code = 'arrangement_in_charge'
       and ra.valid_from <= p_day and (ra.valid_to is null or ra.valid_to >= p_day)
       and (st.left_on is null or st.left_on >= p_day)
       and (ra.class_level_ids is null or sec.class_level_id = any (ra.class_level_ids))
  )
  select h.staff_id from held h where h.user_id is not null
  union
  select st.id from public.staff st
   where not exists (select 1 from held)
     and st.school_id = p_school and st.role = 'principal' and st.user_id is not null
     and (st.left_on is null or st.left_on >= p_day)
     and not exists (
       select 1 from public.responsibility_assignments r
        where r.school_id = p_school and r.staff_id = st.id and r.code = 'in_charge'
          and r.class_level_ids is not null
          and r.valid_from <= p_day and (r.valid_to is null or r.valid_to >= p_day)
     );
$$;
revoke execute on function public.cover_arrangers_on(uuid, uuid, date) from public, anon, authenticated, service_role;

-- For the school's admin, once a person has a last day: what stands on them
-- after it, each with who takes it on, read by the rules that move it.
--   substitution     a substitution they are to take after it (or from
--                    today, if it has passed): by someone who has left it
--                    covers nothing, and whoever arranges cover for the
--                    lesson's Sections that day finds another (takers).
--   meeting          a meeting or class they organise that falls on a day
--                    after it: it stops at its organiser's last day, with
--                    the next such day and its last.
--   leave            a leave application waiting on them today: whoever
--                    approves that person's leave the day after takes it
--                    (leave_approvers()).
--   request          an open request addressed to them: on Rahat's next
--                    upkeep after it, the new Class teacher or teacher it
--                    came through (takers), else the office (dept_id).
--   handling         an open request of a department they are handling: it
--                    goes back to everyone in that department (dept_id).
--   job              a named job of a department they hold on their last
--                    day: its other holders the day after (takers), else
--                    the department's work for it reaches the department.
--   head             a department they head on their last day: whoever
--                    heads it the day after (takers), else nobody.
-- Leave, jobs and headships are asked only while the last day is still to
-- come or is today; after it they have already moved on.
create or replace function public.staff_leaving_stands(p_school uuid, p_staff uuid)
returns table (
  item text, ref uuid, on_day date, until_day date, title text,
  person_id uuid, group_id uuid, period_id uuid, dept_id uuid, takers uuid[]
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_left date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_after date;
  v_next date;
  v_office uuid;
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin reads what stands on a member of staff'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_admin';
  end if;
  select st.left_on into v_left from public.staff st where st.id = p_staff and st.school_id = p_school;
  if v_left is null then
    return;
  end if;
  v_after := greatest(v_left + 1, v_today);
  v_next := v_left + 1;
  select d.id into v_office from public.departments d where d.school_id = p_school and d.built_in_key = 'office';

  return query
  select 'substitution'::text, s.id, s.on_date, null::date, null::text,
         null::uuid, l.teaching_group_id, l.period_id, null::uuid,
         coalesce((
           select array_agg(distinct a.who order by a.who)
             from public.teaching_group_sections gs
            cross join lateral public.cover_arrangers_on(p_school, gs.section_id, s.on_date) as a(who)
            where gs.teaching_group_id = l.teaching_group_id and gs.school_id = p_school
         ), '{}'::uuid[])
    from public.substitutions s
    join public.lessons l on l.id = s.lesson_id and l.school_id = s.school_id
   where s.school_id = p_school and s.staff_id = p_staff and s.cancelled_at is null and s.on_date >= v_after
   order by s.on_date, l.period_id;

  return query
  select 'meeting'::text, m.id, nd.day, m.until_on, m.title,
         null::uuid, null::uuid, null::uuid, null::uuid, '{}'::uuid[]
    from public.meetings m
    cross join lateral (
      select min(g.day)::date as day
        from generate_series(greatest(v_after, m.starts_on), coalesce(m.until_on, m.starts_on), interval '1 day') as g(day)
       where public.meeting_falls_on(m.starts_on, m.weekdays, m.until_on, g.day::date)
         and not exists (
           select 1 from public.meeting_days_off o where o.meeting_id = m.id and o.on_date = g.day::date
         )
    ) nd
   where m.school_id = p_school and m.organiser_staff_id = p_staff and m.cancelled_at is null
     and coalesce(m.until_on, m.starts_on) >= v_after and nd.day is not null
   order by nd.day, m.title;

  if v_left >= v_today then
    return query
    select 'leave'::text, l.id, l.starts_on, l.ends_on, null::text,
           l.staff_id, null::uuid, null::uuid, null::uuid,
           coalesce((
             select array_agg(a.who order by a.who)
               from public.leave_approvers(p_school, l.staff_id, v_next) as a(who)
              where a.who <> p_staff
           ), '{}'::uuid[])
      from public.staff_leaves l
     where l.school_id = p_school and l.state = 'applied' and l.staff_id <> p_staff
       and p_staff in (select public.leave_approvers(p_school, l.staff_id, v_today))
     order by l.starts_on, l.id;
  end if;

  return query
  select 'request'::text, r.id, r.needed_by, null::date, r.title,
         null::uuid, null::uuid, null::uuid,
         case when nh.who is null then v_office end,
         case when nh.who is null then '{}'::uuid[] else array[nh.who] end
    from public.request_recipients rr
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
    left join lateral (
      -- The post's holder the day after, as requests_upkeep() finds them.
      select x.staff_id as who from (
        select ra.staff_id, ra.valid_from
          from public.responsibility_assignments ra
          join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
         where rr.via = 'class_teacher' and ra.school_id = p_school and ra.section_id = rr.via_section_id
           and ra.code = 'class_teacher'
           and ra.valid_from <= v_after and (ra.valid_to is null or ra.valid_to >= v_after)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_after)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ra.staff_id <> p_staff and ra.staff_id is distinct from r.asker_staff_id
        union all
        select ta.staff_id, ta.valid_from
          from public.teaching_assignments ta
          join public.staff st on st.id = ta.staff_id and st.school_id = ta.school_id
         where rr.via = 'subject_teacher' and ta.school_id = p_school and ta.teaching_group_id = rr.via_teaching_group_id
           and ta.valid_from <= v_after and (ta.valid_to is null or ta.valid_to >= v_after)
           and st.user_id is not null and (st.left_on is null or st.left_on >= v_after)
           and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
           and ta.staff_id <> p_staff and ta.staff_id is distinct from r.asker_staff_id
      ) x
      order by x.valid_from desc
      limit 1
    ) nh on true
   where rr.school_id = p_school and rr.current and rr.kind = 'staff' and rr.staff_id = p_staff and r.state = 'open'
   order by r.sent_at, r.id;

  return query
  select 'handling'::text, r.id, r.needed_by, null::date, r.title,
         null::uuid, null::uuid, null::uuid, rr.department_id, '{}'::uuid[]
    from public.request_recipients rr
    join public.requests r on r.id = rr.request_id and r.school_id = rr.school_id
   where rr.school_id = p_school and rr.current and rr.kind in ('office', 'department')
     and rr.claimed_by = p_staff and r.state = 'open'
   order by r.sent_at, r.id;

  if v_left >= v_today then
    return query
    select 'job'::text, j.job_id, null::date, null::date, dj.name,
           null::uuid, null::uuid, null::uuid, m.department_id,
           coalesce((
             select array_agg(distinct m2.staff_id order by m2.staff_id)
               from public.department_member_jobs j2
               join public.department_members m2 on m2.id = j2.member_id and m2.school_id = j2.school_id
               join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
              where j2.job_id = j.job_id and j2.school_id = p_school and m2.staff_id <> p_staff
                and m2.valid_from <= v_next and (m2.valid_to is null or m2.valid_to >= v_next)
                and (st2.joined_on is null or st2.joined_on <= v_next)
                and (st2.left_on is null or st2.left_on >= v_next)
           ), '{}'::uuid[])
      from public.department_members m
      join public.department_member_jobs j on j.member_id = m.id and j.school_id = m.school_id
      join public.department_jobs dj on dj.id = j.job_id and dj.school_id = j.school_id and dj.retired_at is null
     where m.school_id = p_school and m.staff_id = p_staff
       and m.valid_from <= v_left and (m.valid_to is null or m.valid_to >= v_left)
     order by m.department_id, dj.name;

    return query
    select 'head'::text, m.id, null::date, null::date, null::text,
           null::uuid, null::uuid, null::uuid, m.department_id,
           coalesce((
             select array_agg(m2.staff_id order by m2.staff_id)
               from public.department_members m2
               join public.staff st2 on st2.id = m2.staff_id and st2.school_id = m2.school_id
              where m2.department_id = m.department_id and m2.school_id = p_school and m2.staff_id <> p_staff
                and m2.is_head and m2.head_from <= v_next
                and least(coalesce(m2.head_to, 'infinity'::date), coalesce(m2.valid_to, 'infinity'::date)) >= v_next
                and (st2.left_on is null or st2.left_on >= v_next)
           ), '{}'::uuid[])
      from public.department_members m
     where m.school_id = p_school and m.staff_id = p_staff and m.is_head
       and m.head_from <= v_left
       and least(coalesce(m.head_to, 'infinity'::date), coalesce(m.valid_to, 'infinity'::date)) >= v_left
     order by m.department_id;
  end if;
end;
$$;
revoke execute on function public.staff_leaving_stands(uuid, uuid) from public, anon;
grant execute on function public.staff_leaving_stands(uuid, uuid) to authenticated;
comment on function public.staff_leaving_stands(uuid, uuid) is
  'For the school''s admin: what stands on a member of staff after their last day (substitutions, meetings they organise, leave waiting on them, requests to them or they are handling, department jobs and headships), each with who takes it on (docs/groundwork-plan.md 3.5, C3).';
