-- The Workspace joins the side menu (the documents' core, pull request 4:
-- every member of staff's documents, after School calendar), so habits'
-- suggested Quick links leave it out like the menu's other places (Harsh's
-- choice (a), 1 November 2026: a second link to a page the menu already
-- holds adds clutter and saves no tap).
--
-- A document's own page is opened under one address pattern for every
-- document (/workspace/[documentId]), and a visit keeps no record of which
-- document it was. A teacher who opens documents most days would make that
-- pattern a habit, and the suggestion would take one of the four places
-- while naming no page that can be opened. So a page about one record is
-- now suggested only with its record.
--
-- Only habits_suggest_links() changes: the function of
-- 20261101230000_habits_links_outside_menu.sql with '/workspace' added to
-- the menu's places and that one condition, so the deployed app needs
-- nothing new. A suggestion of the Workspace made before this change ends
-- the next night, marked "in the menu", as that migration does for the
-- others. Its reverse,
-- supabase/reverse/20261102040000_workspace_in_the_menu.sql, puts that
-- function back.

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
    '/', '/your-class', '/students', '/marks', '/remarks', '/notices',
    '/calendar', '/workspace', '/admissions', '/admin', '/memory', '/me'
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
