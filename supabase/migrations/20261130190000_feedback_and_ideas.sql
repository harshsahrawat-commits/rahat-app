-- Feedback and ideas (the owner, 28 November 2026; docs/adapting-plan.md,
-- section 5.8, pull request F1): every member of staff and every parent at a
-- school can tell the Rahat team what would make Rahat better, or what is not
-- working, in their own words, from a row of its own in the side menu.
--
-- WHO READS IT. The person who wrote it, and the Rahat team. Nobody at the
-- school, the admin and the principal included: the owner's rule of 28
-- November 2026, 15:06 UTC, is that no feedback ever goes straight to the
-- school, because there may be a technical reason or an earlier product
-- decision behind why something is not there. The team looks at everything
-- together every two weeks (F2), and proposes to the school's decision makers
-- only what it chooses to, building or switching it on after the school's
-- yes. This is the same wall as the case file's (decisions 8 and 18).
--
-- WHAT IT ADDS.
--   §1 feedback_to_rahat: one row per piece of feedback, write-once. Its
--      writer reads their own rows; nobody is granted insert, update or
--      delete, so a row is only ever added by send_feedback().
--   §2 send_feedback(): a member of staff of the school today, or a parent
--      who has said yes to a child there, sends one piece. A repeated Send
--      with the same key finds the row the first one made; twenty a day is
--      the most one person sends to one school.
--   §3 team_feedback(): for the Rahat team, a school's feedback with who sent
--      it, newest first. Anyone else is refused (42501).
--   §4 habits_suggest_links(): the function of
--      20261117090000_leave_in_the_menu.sql with '/feedback' added to the
--      side menu's places, so Rahat never suggests as a Quick link the page
--      the menu now holds (Harsh's choice (a), 1 November 2026).
--
-- SAFE FOR THE DEPLOYED APP. Everything here is new except §4, which only
-- adds a page to a list; the app on production calls nothing new until the
-- code that comes with this migration is deployed. Its reverse is
-- supabase/reverse/20261130190000_feedback_and_ideas.sql.

-- §1 ─────────────────────────────────────────────────────────────────────────

create table public.feedback_to_rahat (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- Which side of Rahat it was sent from: a member of staff, or a parent.
  side text not null,
  -- The sign-in that sent it: the one person who reads it back.
  written_by uuid not null,
  -- Their staff row at the school, or their guardian row there, by side.
  -- Cleared if that person is later removed from the school: what they
  -- wrote stays with the Rahat team, and their removal is never blocked by it.
  staff_id uuid,
  guardian_id uuid,
  words text not null,
  -- The screen's own id for this Send, so a second press writes nothing new.
  sent_key uuid not null,
  sent_at timestamptz not null default now(),
  unique (id, school_id),
  unique (written_by, sent_key),
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete set null (staff_id),
  foreign key (guardian_id, school_id) references public.guardians (id, school_id) on delete set null (guardian_id),
  constraint feedback_to_rahat_side_check check (side in ('staff', 'parent')),
  -- Each side holds only its own kind of link; the link itself may be
  -- cleared later, but send_feedback() always writes it.
  constraint feedback_to_rahat_who_check check (
    (side = 'staff' and guardian_id is null)
    or (side = 'parent' and staff_id is null)
  ),
  constraint feedback_to_rahat_words_check check (words = btrim(words) and char_length(words) between 1 and 4000)
);
comment on table public.feedback_to_rahat is
  'Feedback and ideas a member of staff or a parent sent the Rahat team, in their own words (docs/adapting-plan.md, section 5.8; the owner, 28 November 2026). Read by the person who sent it and by the Rahat team (team_feedback()), never by anyone else at the school, the admin and the principal included: no feedback goes straight to the school. Written only by send_feedback(), and never changed or deleted by anyone; only the link to a sender who is later removed from the school is cleared.';

alter table public.feedback_to_rahat enable row level security;
create index feedback_to_rahat_school_idx on public.feedback_to_rahat (school_id, sent_at desc);
create index feedback_to_rahat_writer_idx on public.feedback_to_rahat (written_by, school_id, sent_at desc);

-- The writer reads their own; nobody holds any other right on it.
grant select on public.feedback_to_rahat to authenticated;
create policy feedback_to_rahat_own on public.feedback_to_rahat
  for select to authenticated
  using (written_by = (select auth.uid()));

-- §2 ─────────────────────────────────────────────────────────────────────────

create or replace function public.send_feedback(p_school uuid, p_side text, p_words text, p_key uuid)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_words text := btrim(coalesce(p_words, ''));
  v_staff uuid;
  v_guardian uuid;
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_me is null or p_school is null or p_key is null then
    raise exception 'feedback is sent by a signed-in person, to a school, with a key'
      using errcode = 'insufficient_privilege', hint = 'feedback_not_member';
  end if;

  -- Who is sending: a member of the school's staff today, or a parent who
  -- has said yes to a child at the school who is still there.
  if p_side = 'staff' then
    v_staff := public.my_staff_id(p_school);
    if v_staff is null or not public.is_school_staff(p_school) then
      raise exception 'only the school''s staff send feedback as staff'
        using errcode = 'insufficient_privilege', hint = 'feedback_not_member';
    end if;
  elsif p_side = 'parent' then
    select g.id into v_guardian
      from public.student_guardians sg
      join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
      join public.students stu on stu.id = sg.student_id and stu.school_id = sg.school_id
     where g.user_id = v_me
       and sg.school_id = p_school
       and sg.confirmed_at is not null
       and sg.confirmed_by = g.user_id
       and not (sg.denied_at is not null and sg.denied_by = g.user_id)
       and stu.archived_at is null
     order by g.id
     limit 1;
    if v_guardian is null then
      raise exception 'only a parent of a child at the school sends feedback as a parent'
        using errcode = 'insufficient_privilege', hint = 'feedback_not_member';
    end if;
  else
    raise exception 'no such side' using errcode = 'check_violation', hint = 'feedback_side';
  end if;

  -- One person's Sends wait their turn, whatever their keys: so a second press
  -- of the same Send finds the row the first one made, and Sends made at the
  -- same moment are counted one after another against the day's twenty.
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || v_me::text, 0));
  select f.id into v_id from public.feedback_to_rahat f where f.written_by = v_me and f.sent_key = p_key;
  if found then
    return v_id;
  end if;

  if v_words = '' then
    raise exception 'feedback has words' using errcode = 'check_violation', hint = 'feedback_empty';
  end if;
  if char_length(v_words) > 4000 then
    raise exception 'feedback is at most 4,000 characters' using errcode = 'check_violation', hint = 'feedback_too_long';
  end if;
  -- Twenty a day, to one school, is more than anyone writes by hand.
  if (
    select count(*) from public.feedback_to_rahat f
     where f.written_by = v_me and f.school_id = p_school
       and (f.sent_at at time zone 'Asia/Kolkata')::date = v_today
  ) >= 20 then
    raise exception 'twenty pieces of feedback a day is the most'
      using errcode = 'check_violation', hint = 'feedback_too_many';
  end if;

  insert into public.feedback_to_rahat (school_id, side, written_by, staff_id, guardian_id, words, sent_key)
  values (p_school, p_side, v_me, v_staff, v_guardian, v_words, p_key)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.send_feedback(uuid, text, text, uuid) from public, anon, service_role;
grant execute on function public.send_feedback(uuid, text, text, uuid) to authenticated;
comment on function public.send_feedback(uuid, text, text, uuid) is
  'Sends one piece of feedback or an idea to the Rahat team, in the sender''s own words, from the staff side (a member of the school''s staff today) or the parent side (a parent who has said yes to a child at the school), and answers its id. A repeated call with the same key answers the first row''s id and writes nothing. Refuses anyone else (42501, hint feedback_not_member), empty words (feedback_empty), more than 4,000 characters (feedback_too_long) and a twenty-first piece from one person to one school on one India day (feedback_too_many).';

-- §3 ─────────────────────────────────────────────────────────────────────────

create or replace function public.team_feedback(p_school uuid)
returns table (id uuid, side text, writer_name text, writer_role text, words text, sent_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_rahat_team() then
    raise exception 'feedback is the Rahat team''s to read'
      using errcode = 'insufficient_privilege', hint = 'feedback_team_only';
  end if;
  return query
    select f.id, f.side,
           -- A sender since removed from the school has no row left to name them.
           case when f.side = 'parent'
                then coalesce(nullif(btrim(g.full_name), ''), case when f.guardian_id is null then 'A parent no longer at the school' else 'A parent' end)
                else coalesce(nullif(btrim(st.full_name), ''), case when f.staff_id is null then 'Someone no longer on the staff' else 'A member of staff' end)
           end,
           case when f.side = 'parent' then 'Parent' else coalesce(k.name, 'Staff') end,
           f.words, f.sent_at
      from public.feedback_to_rahat f
      left join public.staff st on st.id = f.staff_id and st.school_id = f.school_id
      left join public.staff_kinds k on k.id = st.kind_id and k.school_id = st.school_id
      left join public.guardians g on g.id = f.guardian_id and g.school_id = f.school_id
     where f.school_id = p_school
     order by f.sent_at desc, f.id;
end;
$$;
revoke execute on function public.team_feedback(uuid) from public, anon, service_role;
grant execute on function public.team_feedback(uuid) to authenticated;
comment on function public.team_feedback(uuid) is
  'For the Rahat team: every piece of feedback a school''s staff and parents sent, newest first, with who sent it (their name, and their kind of account or "Parent"). Refuses anyone who is not on the team today (42501, hint feedback_team_only) before anything is read.';

-- §4 ─────────────────────────────────────────────────────────────────────────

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
    '/', '/your-class', '/classes', '/students', '/marks', '/remarks', '/notices', '/messages',
    '/calendar', '/workspace', '/cover', '/leave', '/admissions', '/salaries', '/admin', '/chats', '/memory', '/pay', '/feedback', '/me'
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
