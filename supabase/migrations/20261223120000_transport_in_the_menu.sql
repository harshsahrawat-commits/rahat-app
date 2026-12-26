-- Transport joins the side menu, and being in the Transport department opens
-- it (docs/transport.md, part 2; the owner, 22 December 2026: build transport
-- now, and "the transport in charge is like a responsibility that can be
-- handed over to any employee of a school").
--
--   §1 habits_suggest_links(): the function of
--      20261223110000_homework.sql with '/transport' added to the menu's
--      places. The side menu gains a row after Fees for whoever keeps
--      transport, so a suggested Quick link to the same page would be a
--      second link to a page the menu already holds (Harsh's choice (a),
--      1 November 2026). A page inside Transport may still be suggested.
--   §2 department_access_code(): the Transport department carries "Keep
--      routes, vehicles and which children ride which service"
--      (transport.manage), as Finance carries salaries and Medical health
--      information (20261122070000_departments_carry_access.sql;
--      the owner's decision 5 of 20 November 2026: "Being in a department
--      carries the access its work needs, unless a school wants
--      otherwise"). So a school hands transport to Mrs Rao, a teacher, by
--      putting her in Transport, and takes it back by ending her place or
--      unticking it. Read, as before, only while the department is switched
--      on, on the days of the place, for someone who has joined and not
--      left, and never against an ability the admin took away.
--   §3 bus_jobs_left_by(): which bus a member of staff's last day leaves
--      without its driver or marshal, and from which day, for the list the
--      admin reads before saving that day and on the person's page after it
--      (docs/leaving.md). It reads the turns as they were given, which
--      nobody else may: bus_crew_of() ends a turn on the saved last day and
--      leaves out one still to begin, so once the day was saved nothing
--      would say that Bus 7 waits for a driver from March.
--   §4 staff_joining_day_moves_bus(): a driver or marshal who has not started
--      yet keeps the turn on the bus when both the joining day and the last
--      day move later in one save, past the old last day. Before, Bus 4 stayed
--      Lata's (marshal) on the old days and had nobody from her new joining
--      day (#1801). Someone who had started, left and comes back still begins
--      afresh.
--
-- WHO SEES WHAT. Someone in a switched-on Transport department reads and
-- changes the buses, the routes and every child's place, which the Transport
-- in-charge already did, and only at a school with the transport module on
-- (schools_i_keep_transport()). Only the admin reads what a last day
-- leaves, as the rest of that list (staff_leaving_stands()).
--
-- SAFE FOR THE DEPLOYED APP. §1, §2 and §4 keep their arguments and what they
-- return, and nothing calls §3 yet. No school has transport switched on yet, so nobody's menu or
-- pages change until the app that comes with this migration's pull request.
--
-- REVERSE: supabase/reverse/20261223120000_transport_in_the_menu.sql.

set lock_timeout = '10s';

-- ─── §1 the side menu's places, for suggested Quick links ───────────────────

-- The suggested Quick links, after a night's summary: ended when their page
-- is no longer a habit, is pinned, is already in the side menu, or has no
-- place left; one new one at most a week, into an empty place, of a page the
-- menu does not already hold.
create or replace function public.habits_suggest_links(p_user uuid, p_school uuid, p_night date, p_habits jsonb, p_links jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c_register constant text := '/sections/[sectionId]/attendance';
  -- The pages the side menu's own links open (components/app/SideMenu.tsx);
  -- lib/habits/quick-links.ts MENU_PLACES is the same list, and its test
  -- holds the three together.
  c_menu constant text[] := array[
    '/', '/your-class', '/classes', '/students', '/staff', '/marks', '/homework', '/remarks', '/notices', '/messages',
    '/calendar', '/workspace', '/cover', '/timetable', '/leave', '/rules', '/admissions', '/salaries', '/fees', '/transport', '/admin', '/fit', '/chats', '/memory', '/pay', '/feedback', '/me'
  ];
  v_pins integer;
  v_suggested integer;
  v_strict boolean;
  v_pick record;
begin
  -- Either exit stops every change; "Stop changing my screens" has already
  -- put the suggestions back.
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school and a.kind = 'exit' and a.ended_at is null
  ) then
    return;
  end if;

  -- A suggestion goes once the person pinned its page (kept), or once no
  -- shown habit leads to it, four weeks after they stopped opening it.
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat',
         value = a.value || jsonb_build_object('ended', case when exists (
           select 1 from public.habit_arrangement p
            where p.user_id = a.user_id and p.school_id = a.school_id
              and p.kind = 'pin' and p.ended_at is null and 'link:' || p.key = a.key
         ) then 'kept' else 'gone' end)
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link'
     and (
       exists (
         select 1 from public.habit_arrangement p
          where p.user_id = a.user_id and p.school_id = a.school_id
            and p.kind = 'pin' and p.ended_at is null and 'link:' || p.key = a.key
       )
       or not exists (
         select 1 from jsonb_array_elements(p_habits) h
          where h ->> 'screen' = a.value ->> 'screen'
            and (h ->> 'subject_id') is not distinct from (a.value ->> 'subject_id')
       )
     );

  -- A page the menu already holds is never suggested (Harsh's choice (a),
  -- 1 November 2026): a suggestion of one made before that ends now.
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat', value = a.value || '{"ended": "in the menu"}'::jsonb
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link'
     and a.value ->> 'screen' = any (c_menu);

  -- A pin is never replaced: the suggestions keep only the places the pins
  -- leave, and the newest gives way first.
  select count(*) into v_pins from public.habit_arrangement a
   where a.user_id = p_user and a.school_id = p_school and a.kind = 'pin' and a.ended_at is null;
  update public.habit_arrangement a
     set ended_at = now(), ended_by = 'rahat', value = a.value || '{"ended": "no place"}'::jsonb
   where a.id in (
     select s.id from public.habit_arrangement s
      where s.user_id = p_user and s.school_id = p_school
        and s.kind = 'change' and s.ended_at is null and s.value ->> 'slot' = 'link'
      order by s.value ->> 'night', s.id
     offset greatest(4 - v_pins, 0)
   );

  select count(*) into v_suggested from public.habit_arrangement a
   where a.user_id = p_user and a.school_id = p_school
     and a.kind = 'change' and a.ended_at is null and a.value ->> 'slot' = 'link';
  if v_pins + v_suggested >= 4 then
    return;
  end if;
  -- At most one new suggestion a week.
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school
       and a.kind = 'change' and a.value ->> 'slot' = 'link'
       and (a.value ->> 'night')::date > p_night - 7
  ) then
    return;
  end if;

  -- After two suggestions put back, the bar rises from half the days to
  -- three quarters.
  v_strict := (
    select count(*) from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school
       and a.kind = 'dismissed' and a.value ->> 'slot' = 'link'
  ) >= 2;

  select l.screen, l.subject_kind, l.subject_id, l.days, l."of",
         l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '') as dest,
         h.key as habit, h.hour, h.weekday
    into v_pick
    from jsonb_to_recordset(p_links) as l(screen text, subject_kind text, subject_id uuid, days integer, "of" integer)
    cross join lateral (
      select x ->> 'key' as key, (x ->> 'hour')::integer as hour, (x ->> 'weekday')::integer as weekday
        from jsonb_array_elements(p_habits) x
       where x ->> 'screen' = l.screen and (x ->> 'subject_id') is not distinct from l.subject_id::text
       order by (x ->> 'days')::integer desc, x ->> 'key'
       limit 1
    ) h
   where l.screen <> c_register
     and l.screen <> all (c_menu)
     -- A page about one record only with its record: a visit to a Workspace
     -- document keeps no record of which (lib/habits/screens.ts), and a
     -- link to "a document" could not be opened.
     and (l.subject_id is not null or position('[' in l.screen) = 0)
     and (not v_strict or l.days * 4 >= l."of" * 3)
     and not exists (
       select 1 from public.habit_arrangement p
        where p.user_id = p_user and p.school_id = p_school and p.kind = 'pin' and p.ended_at is null
          and p.key = l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
     )
     and not exists (
       select 1 from public.habit_arrangement c
        where c.user_id = p_user and c.school_id = p_school and c.kind = 'change' and c.ended_at is null
          and c.key = 'link:' || l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
     )
     and not exists (
       select 1 from public.habit_arrangement d
        where d.user_id = p_user and d.school_id = p_school and d.kind = 'dismissed'
          and d.key = 'link:' || l.screen || coalesce('|' || l.subject_kind || ':' || l.subject_id::text, '')
          and (d.started_at at time zone 'Asia/Kolkata')::date > p_night - 28
     )
   order by l.days desc, l.screen, l.subject_id
   limit 1;
  if not found then
    return;
  end if;

  insert into public.habit_arrangement (school_id, user_id, kind, key, value, because)
  values (
    p_school, p_user, 'change', 'link:' || v_pick.dest,
    jsonb_strip_nulls(jsonb_build_object(
      'slot', 'link', 'screen', v_pick.screen, 'subject_kind', v_pick.subject_kind, 'subject_id', v_pick.subject_id,
      'habit', v_pick.habit, 'hour', v_pick.hour, 'weekday', v_pick.weekday, 'night', p_night
    )),
    format('Suggested because you opened it on %s of the %s days you used Rahat in the last three weeks', v_pick.days, v_pick."of")
  );
end;
$$;
revoke execute on function public.habits_suggest_links(uuid, uuid, date, jsonb, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_suggest_links(uuid, uuid, date, jsonb, jsonb) is
  'The suggested Quick links of a member of staff after a night''s summary (decision 9): a suggestion ends once its page is pinned, is no longer a habit, or a pin needs its place; one new suggestion at most a week, into an empty place of the four, from the night''s link scores, never the register, never a page the side menu already holds (one already suggested ends, "in the menu"), never a page about one record without its record, never a page put back in the last four weeks, at three quarters of the days after two put back; nothing while an exit is in force. Called only by the habits functions.';

-- ─── §2 the access each of Rahat's departments carries ──────────────────────
-- The same list as DEPARTMENT_ACCESS in lib/school/departments.ts; a test
-- keeps the two equal. Callable by no one: department_gives() reads it.
create or replace function public.department_access_code(p_key text) returns text
language sql immutable set search_path = '' as $$
  select case p_key
    when 'finance' then 'pay.manage'
    when 'medical' then 'health.manage'
    when 'transport' then 'transport.manage'
  end;
$$;
revoke execute on function public.department_access_code(text) from public, anon, authenticated, service_role;
comment on function public.department_access_code(text) is
  'The permission code a department of Rahat''s carries for its members, by its key: Finance pay.manage, Medical health.manage, Transport transport.manage; null for every other. docs/departments.md.';

-- ─── §3 the bus a last day leaves without its driver or marshal ─────────────

-- The days a person would still have driven a bus, or been its marshal, after a
-- last day: the day being typed (p_day), or else the one saved, counted from
-- today when it is past. On those days the bus has nobody, because a day given
-- to somebody else is no longer theirs in bus_crew. A row for each run of days,
-- open when nobody was to have the bus after them, with who has it on the day
-- that follows. For the school's admin.
create or replace function public.bus_jobs_left_by(p_school uuid, p_staff uuid, p_day date default null)
returns table (bus text, job text, valid_from date, valid_to date, then_staff_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_last date;
  v_after date;
begin
  if p_school is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin reads what stands on a member of staff'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_admin';
  end if;
  if not public.transport_on(p_school) then
    return;
  end if;
  select coalesce(p_day, st.left_on) into v_last
    from public.staff st where st.id = p_staff and st.school_id = p_school;
  if v_last is null then
    return;
  end if;
  v_after := greatest(v_last + 1, (now() at time zone 'Asia/Kolkata')::date);

  return query
  select b.name, c.job, greatest(c.valid_from, v_after), c.valid_to,
         (select d.staff_id from public.bus_crew_dated(p_school) d
           where d.bus_id = c.bus_id and d.job = c.job
             and daterange(d.valid_from, d.valid_to, '[]') @> (c.valid_to + 1))
    from public.bus_crew c
    join public.buses b on b.id = c.bus_id and b.school_id = p_school and b.removed_at is null
   where c.school_id = p_school and c.staff_id = p_staff and (c.valid_to is null or c.valid_to >= v_after)
   order by b.name, c.job, c.valid_from;
end;
$$;
revoke execute on function public.bus_jobs_left_by(uuid, uuid, date) from public, anon, service_role;
grant execute on function public.bus_jobs_left_by(uuid, uuid, date) to authenticated;
comment on function public.bus_jobs_left_by(uuid, uuid, date) is
  'The buses a member of staff leaves without a driver or marshal after their last day, saved or being typed: each run of days the job would have been theirs and is nobody''s, and who has it on the day that follows. For the school''s admin, while the transport module is on (docs/transport.md).';

-- ─── §4 a joining day that moves before the person has started ──────────────

-- staff_joining_day_moves_bus() of 20261223090000 took anyone whose new
-- joining day is after the old last day for someone who left and comes back.
-- Only someone who had started can come back: when both days of a person who
-- has not started yet move later in one save, the turn moves with them. And
-- when the day someone comes back moves again before their old last day, that
-- function took the days they still work off the bus: a turn that ends before
-- the joining day being changed belongs to the stay before it, and stands.
create or replace function public.staff_joining_day_moves_bus() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_started boolean := old.joined_on is null or old.joined_on <= v_today;
  v_returns boolean := v_started and coalesce(new.joined_on > old.left_on, false);
  v_from date := case when v_returns then old.left_on + 1 else v_today end;
  v_turn record;
begin
  perform public.bus_one_at_a_time(new.school_id);
  for v_turn in
    select c.id, c.bus_id, c.job, c.valid_from, c.valid_to
      from public.bus_crew c
      join public.buses b on b.id = c.bus_id and b.school_id = c.school_id and b.removed_at is null
     where c.staff_id = new.id and c.school_id = new.school_id and (c.valid_to is null or c.valid_to >= v_from)
       and (v_returns or c.valid_to < new.joined_on)
       and (old.joined_on is null or c.valid_to is null or c.valid_to >= old.joined_on)
     order by c.valid_from
  loop
    delete from public.bus_crew c where c.id = v_turn.id and c.valid_from >= v_from;
    update public.bus_crew c set valid_to = v_from - 1 where c.id = v_turn.id;
    perform public.bus_change_logged(new.school_id, 'crew',
      jsonb_build_object(v_turn.job, jsonb_build_array(jsonb_build_object(
        'staff_id', new.id, 'from', greatest(v_turn.valid_from, v_from), 'to', v_turn.valid_to))),
      jsonb_build_object(v_turn.job, jsonb '[]'), greatest(v_turn.valid_from, v_from), v_turn.valid_to, p_bus => v_turn.bus_id);
  end loop;
  return null;
end;
$$;
revoke execute on function public.staff_joining_day_moves_bus() from public, anon, authenticated, service_role;
comment on function public.staff_joining_day_moves_bus() is
  'Trigger only: a driver or marshal who had started, left and returns has no turn on a bus until one is given; for one who has not started yet the turn moves with the joining day; a turn that ends before a joining day moved later has no day still to come, unless it ends before the old joining day too, and so belongs to an earlier stay (docs/transport.md).';
