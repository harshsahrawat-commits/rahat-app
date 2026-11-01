-- Habits (capability 4), its second migration: the nightly summary, on
-- Rahat's clock.
--
-- WHY THIS EXISTS. The first migration (20261101090000_habits.sql) keeps
-- which screens each member of staff opens, and their own arrangement. Every
-- night Rahat reads the record and writes down each person's habits: "most
-- mornings at 8 you open 8-B's register", "on Tuesdays at 9 you open 7-C's".
-- The screens read only that one summary row, so drawing a page costs one
-- small read; and the summaries are kept, so the habit history outlives the
-- 90 days the raw visits are kept (docs/habits-plan.md, section 2, and
-- decision 4, agreed with the owner on 20 October 2026; the habits brief of
-- 31 October 2026). The same night switches on what the habits have earned,
-- each as a change Rahat made with its line and "Put it back": a suggested
-- Quick link, the pre-fill by habit and the tie-break in "Waiting for you",
-- which the screens of habits pull request 5 show; the simulated school year
-- is the gate they pass first (Harsh's Q4).
--
-- THE RULE, the plan's own, with no model (decision 5):
--   - The person's window is their last 20 school days, a school day being a
--     day on which they opened Rahat; until they have 20, nothing is found
--     (the silent month, decision 7).
--   - A habit is a screen, about one record, opened in the same hour on at
--     least 60% of those days ("12 of 20 mornings"), or on at least 60% of
--     one weekday's days in the window when it holds at least three of them
--     ("3 of 4 Tuesdays").
--   - The home page and the admin's School set-up are where everyone lands,
--     never habits themselves.
--   - "Forget this": the visits before the habit was forgotten no longer
--     count towards it (forget_habit() recorded when); for a weekday's habit,
--     only that weekday's visits, so the same page at the same hour on
--     another weekday keeps its own habit.
--   - Steadiness: a habit is found on 28 nights in a row before it shows, and
--     missing on 28 nights in a row before it goes; on a whole-school holiday
--     or exam day in the school calendar nothing is counted and nothing
--     changes, so a break or an exam week flips nothing (the brief, "Taken
--     without asking"): no habit shows or goes, and no suggestion or guess
--     starts or ends, even one whose four weeks after "Put it back" run out
--     on that day; it waits for the next school day.
-- lib/habits/plain-rule.ts says the same in TypeScript; the simulated school
-- year (lib/habits/nightly.integration.test.ts) holds this function to its
-- answers night by night.
--
-- WHAT ELSE A NIGHT DOES.
--   - The silent score of a suggested Quick link (decision 8): of the
--     screens the person's shown habits lead to, each one they opened over
--     the last three weeks on at least 5 days, in at least 3 different weeks,
--     and on at least half the days they opened Rahat. Kept in scores.links
--     for pull request 5 to choose from: a link is suggested only from a
--     habit, so a person with no routine is never offered one.
--   - The suggested Quick links themselves (decision 9; the brief's Q1 and
--     Q2): the best-scoring link becomes a suggestion, a "change" row with
--     its evidence in words, only into a place the person's pins leave empty
--     among the four, at most one new suggestion a week, never a page put
--     back in the last four weeks, and the bar rises from half the days to
--     three quarters after two put back. The day's register is never
--     suggested: a Class teacher's own waits for them every morning, and any
--     other is a choice in "Take attendance for another class". A suggestion
--     goes once no shown habit leads to its page (four weeks without it), once
--     the person pins the page, or when a pin takes its place. Nothing while
--     either exit is in force ("Stop changing my screens", "Forget
--     everything").
--   - The silent scores of the two guesses that need a pass mark before they
--     show (decision 8, 80% over at least 20 occasions across three weeks,
--     better than plain recency), carried from night to night in
--     scores.prefill and scores.order, each night guessing from the habits
--     the plain rule found the night before (kept in steady.found):
--       the pre-fill: on a day the person opens another Section's register,
--         would "Take attendance for another class" have opened on it, by
--         their weekday habit, and would it by their last choice;
--       the tie-break: of two pages the person usually opens on that day at
--         different hours, would the earlier habit have come first, as they
--         opened them, and would the one opened most recently.
--   - The no-names counts (decision 12): the night's visits added to
--     habit_counts by school, kind of account, month, weekday, hour and
--     screen. Once per person and night, since a night is summarised once.
--   - Raw visits older than 90 days are deleted, 5,000 a call, once everyone
--     is summarised (decision 4).
--   - A leaver's visits, summaries and arrangement are deleted on the seventh
--     day after their last day (the build plan, decision 8); hidden from the
--     day after it already (the first migration's read rules). Their nights
--     up to their last day are still summarised in the days between, so the
--     visits of their last day reach the no-names counts before they go.
--
-- WHO CALLS IT. Only Rahat's clock (app/api/clock/route.ts, as service_role),
-- every hour: each call summarises the nights not yet done, oldest first, up
-- to the night before last 1 a.m. in India, and says how many people are
-- still behind, so the clock can call again. Nobody signed in can run it.
--
-- WHAT IT CHANGES. One column, habit_summaries.steady (each night's count of
-- nights a habit has been found or missing, and the habits found, carried to
-- the next night), and functions. Nothing the deployed app reads changes.
--
-- REVERSE: supabase/reverse/20261101120000_habits_nightly.sql.

set lock_timeout = '10s';

-- ─── §1 what a night carries to the next ────────────────────────────────────

alter table public.habit_summaries
  add column steady jsonb not null default '{}'::jsonb,
  add constraint habit_summaries_steady_check check (jsonb_typeof(steady) = 'object');

comment on column public.habit_summaries.steady is
  'The steadiness the next night continues from: held, the habits found but not yet shown, with the nights in a row they have been found; missing, the shown habits not found, with the nights in a row they have been missing. A habit shows at 28 and goes at 28 (docs/habits-plan.md, section 2). found, the habits the plain rule found that night before steadiness, from which the next night scores the pre-fill and the tie-break.';

-- ─── §2 the night's parts ───────────────────────────────────────────────────

-- A day the whole school is away: a holiday or break (unless a working day is
-- set inside it), or an exam week. Nothing is counted on it and nothing
-- changes. Classes' own days do not count: a member of staff is not one
-- Class's.
create or replace function public.habits_away_day(s uuid, d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.calendar_days c
     where c.school_id = s and c.removed_at is null and c.whole_school
       and d between c.starts_on and c.ends_on
       and (
         c.kind = 'exam'
         or (c.kind = 'closed' and not exists (
           select 1 from public.calendar_days o
            where o.school_id = s and o.removed_at is null and o.whole_school
              and o.kind = 'open' and d between o.starts_on and o.ends_on
         ))
       )
  );
$$;
revoke execute on function public.habits_away_day(uuid, date) from public, anon, authenticated, service_role;
comment on function public.habits_away_day(uuid, date) is
  'Whether the whole school is away on a day (a holiday or break with no working day set in it, or an exam week): habits'' nightly summary counts nothing on it. Called only by the habits functions.';

-- The person's window: their last 20 days with a visit, up to the night, in
-- India, oldest first.
create or replace function public.habits_window(p_user uuid, p_school uuid, p_night date) returns date[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(w.d order by w.d), '{}')
    from (
      select distinct (v.visited_at at time zone 'Asia/Kolkata')::date as d
        from public.habit_visits v
       where v.user_id = p_user and v.school_id = p_school
         and (v.visited_at at time zone 'Asia/Kolkata')::date <= p_night
       order by 1 desc
       limit 20
    ) w;
$$;
revoke execute on function public.habits_window(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.habits_window(uuid, uuid, date) is
  'A member of staff''s last 20 days with a visit at a school, up to a night, as dates in India, oldest first. Called only by the habits functions.';

-- The habits in a window, before steadiness: each with its key (the key
-- forget_habit() takes: screen|subject id or -|weekday or *|hour), screen,
-- what it is about, weekday (empty for every day), hour, and the days it was
-- seen on of the days it could have been.
create or replace function public.habits_found(p_user uuid, p_school uuid, p_window date[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_len integer := coalesce(array_length(p_window, 1), 0);
  v_found jsonb := '[]'::jsonb;
  g record;
  v_wd integer;
  v_of integer;
  v_days integer;
begin
  if v_len < 20 then
    return v_found;
  end if;
  for g in
    with vis as (
      select v.screen, v.subject_kind, v.subject_id, v.visited_at,
             extract(hour from (v.visited_at at time zone 'Asia/Kolkata'))::integer as hour,
             (v.visited_at at time zone 'Asia/Kolkata')::date as d
        from public.habit_visits v
       where v.user_id = p_user and v.school_id = p_school
         and (v.visited_at at time zone 'Asia/Kolkata')::date = any (p_window)
         and v.screen not in ('/', '/admin')
    ),
    -- A forgotten habit's whole key: a weekday's habit ignores only that
    -- weekday's visits, so the same page at the same hour on another
    -- weekday keeps its own habit; an every-day habit (*) ignores them all.
    forgotten as (
      select split_part(a.key, '|', 1) as screen,
             nullif(split_part(a.key, '|', 2), '-') as subject,
             split_part(a.key, '|', 3) as weekday,
             split_part(a.key, '|', 4) as hour,
             a.started_at
        from public.habit_arrangement a
       where a.user_id = p_user and a.school_id = p_school
         and a.kind = 'forgotten' and a.ended_at is null
    )
    select vis.screen, max(vis.subject_kind) as subject_kind, vis.subject_id, vis.hour,
           array_agg(distinct vis.d) as days
      from vis
     where not exists (
       select 1 from forgotten f
        where f.screen = vis.screen
          and f.subject is not distinct from vis.subject_id::text
          and f.hour = vis.hour::text
          and (f.weekday = '*' or f.weekday = extract(isodow from vis.d)::integer::text)
          and vis.visited_at < f.started_at
     )
     group by vis.screen, vis.subject_id, vis.hour
     order by vis.screen, vis.subject_id, vis.hour
  loop
    if cardinality(g.days) >= 0.6 * v_len then
      v_found := v_found || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'key', g.screen || '|' || coalesce(g.subject_id::text, '-') || '|*|' || g.hour,
        'screen', g.screen, 'subject_kind', g.subject_kind, 'subject_id', g.subject_id,
        'hour', g.hour, 'days', cardinality(g.days), 'of', v_len
      )));
      continue;
    end if;
    for v_wd in 1..7 loop
      select count(*) into v_of from unnest(p_window) w(d) where extract(isodow from w.d) = v_wd;
      continue when v_of < 3;
      select count(*) into v_days from unnest(g.days) x(d) where extract(isodow from x.d) = v_wd;
      if v_days >= 0.6 * v_of then
        v_found := v_found || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'key', g.screen || '|' || coalesce(g.subject_id::text, '-') || '|' || v_wd || '|' || g.hour,
          'screen', g.screen, 'subject_kind', g.subject_kind, 'subject_id', g.subject_id,
          'weekday', v_wd, 'hour', g.hour, 'days', v_days, 'of', v_of
        )));
      end if;
    end loop;
  end loop;
  return v_found;
end;
$$;
revoke execute on function public.habits_found(uuid, uuid, date[]) from public, anon, authenticated, service_role;
comment on function public.habits_found(uuid, uuid, date[]) is
  'The habits in a member of staff''s window of 20 days, before steadiness: a screen about one record opened in one hour on at least 60% of the days, or of one weekday''s days (at least three); the home page and School set-up never; visits before "Forget this" not counted. Called only by the habits functions.';

-- The silent score of a suggested Quick link (decision 8): of the screens
-- the night's shown habits lead to, those the person would have found one
-- tap away and used, over the last three weeks.
create or replace function public.habits_link_scores(p_user uuid, p_school uuid, p_night date, p_habits jsonb)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with vis as (
    select v.screen, v.subject_kind, v.subject_id,
           (v.visited_at at time zone 'Asia/Kolkata')::date as d
      from public.habit_visits v
     where v.user_id = p_user and v.school_id = p_school
       and (v.visited_at at time zone 'Asia/Kolkata')::date between p_night - 20 and p_night
  ),
  opened as (select count(distinct vis.d) as of from vis)
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'screen', l.screen, 'subject_kind', l.subject_kind, 'subject_id', l.subject_id,
           'days', l.days, 'of', o.of
         )) order by l.days desc, l.screen, l.subject_id), '[]'::jsonb)
    from (
      select vis.screen, max(vis.subject_kind) as subject_kind, vis.subject_id,
             count(distinct vis.d)::integer as days,
             count(distinct date_trunc('week', vis.d))::integer as weeks
        from vis
       where vis.screen not in ('/', '/admin')
         and exists (
           select 1 from jsonb_array_elements(p_habits) h
            where h ->> 'screen' = vis.screen
              and (h ->> 'subject_id') is not distinct from vis.subject_id::text
         )
       group by vis.screen, vis.subject_id
    ) l, opened o
   where l.days >= 5 and l.weeks >= 3 and l.days * 2 >= o.of;
$$;
revoke execute on function public.habits_link_scores(uuid, uuid, date, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_link_scores(uuid, uuid, date, jsonb) is
  'A suggested Quick link''s silent score for a member of staff on a night: of the screens their shown habits (p_habits) lead to, those they opened on at least 5 days in at least 3 weeks of the last three, and on at least half the days they opened Rahat in them (decision 8). Called only by the habits functions.';

-- A guess's running score with one night's occasions added: how many there
-- were, how many the habit got right, how many plain recency did, and the
-- first and last night with one.
create or replace function public.habits_tally(p_score jsonb, p_night date, p_occasions integer, p_right integer, p_recency integer)
returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when p_occasions = 0 then coalesce(p_score, '{"occasions": 0, "right": 0, "recency": 0}'::jsonb)
    else jsonb_build_object(
      'occasions', coalesce((p_score ->> 'occasions')::integer, 0) + p_occasions,
      'right', coalesce((p_score ->> 'right')::integer, 0) + p_right,
      'recency', coalesce((p_score ->> 'recency')::integer, 0) + p_recency,
      'first', coalesce(p_score ->> 'first', p_night::text),
      'last', p_night::text
    )
  end;
$$;
revoke execute on function public.habits_tally(jsonb, date, integer, integer, integer) from public, anon, authenticated, service_role;
comment on function public.habits_tally(jsonb, date, integer, integer, integer) is
  'A silent score with one night''s occasions added (occasions, right, recency, first, last). Called only by the habits functions.';

-- The silent scores of the pre-fill and the tie-break, one night further:
-- each night's occasions guessed from p_found, the habits the plain rule
-- found the night before, and compared with what the person did that day.
-- The rules are lib/habits/plain-rule.ts's (prefillNight, orderNight), and
-- the simulated school year holds the two to the same answers.
create or replace function public.habits_guess_scores(p_user uuid, p_school uuid, p_night date, p_found jsonb, p_scores jsonb)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c_register constant text := '/sections/[sectionId]/attendance';
  v_from timestamptz := p_night::timestamp at time zone 'Asia/Kolkata';
  v_to timestamptz := (p_night + 1)::timestamp at time zone 'Asia/Kolkata';
  v_weekday integer := extract(isodow from p_night)::integer;
  v_own uuid[];
  v_guess uuid;
  v_today uuid;
  v_last uuid;
  v_prefill jsonb := p_scores -> 'prefill';
  v_occasions integer := 0;
  v_right integer := 0;
  v_recency integer := 0;
  v_pair record;
begin
  -- The pre-fill. Sections whose register the person opens every day are
  -- their own Class's, waiting for them; the guess is the Section their
  -- habit for this weekday leads to.
  select coalesce(array_agg((h ->> 'subject_id')::uuid), '{}') into v_own
    from jsonb_array_elements(p_found) h
   where h ->> 'screen' = c_register and h ? 'subject_id' and not h ? 'weekday';
  select (h ->> 'subject_id')::uuid into v_guess
    from jsonb_array_elements(p_found) h
   where h ->> 'screen' = c_register and h ? 'subject_id'
     and (h ->> 'weekday')::integer = v_weekday
     and not (h ->> 'subject_id')::uuid = any (v_own)
   order by (h ->> 'days')::integer desc, (h ->> 'hour')::integer, (h ->> 'subject_id')::uuid
   limit 1;
  if v_guess is not null then
    select v.subject_id into v_today from public.habit_visits v
     where v.user_id = p_user and v.school_id = p_school and v.screen = c_register
       and v.subject_id is not null and not v.subject_id = any (v_own)
       and v.visited_at >= v_from and v.visited_at < v_to
     order by v.visited_at, v.subject_id
     limit 1;
    if v_today is not null then
      -- The person's last choice: the other Section whose register they
      -- opened last before today.
      select v.subject_id into v_last from public.habit_visits v
       where v.user_id = p_user and v.school_id = p_school and v.screen = c_register
         and v.subject_id is not null and not v.subject_id = any (v_own)
         and v.visited_at < v_from
       order by v.visited_at desc, v.subject_id
       limit 1;
      v_prefill := public.habits_tally(
        v_prefill, p_night, 1, (v_today = v_guess)::integer, (v_today is not distinct from v_last)::integer
      );
    end if;
  end if;

  -- The tie-break. Each page the person usually opens on this weekday, at
  -- its earliest usual hour; every two of them opened today at different
  -- usual hours are an occasion.
  for v_pair in
    with dest as (
      select h ->> 'screen' as screen, (h ->> 'subject_id')::uuid as subject_id,
             min((h ->> 'hour')::integer) as hour
        from jsonb_array_elements(p_found) h
       where not h ? 'weekday' or (h ->> 'weekday')::integer = v_weekday
       group by 1, 2
    ),
    seen as (
      select d.screen || '|' || coalesce(d.subject_id::text, '-') as k, d.hour,
             (select min(v.visited_at) from public.habit_visits v
               where v.user_id = p_user and v.school_id = p_school and v.screen = d.screen
                 and v.subject_id is not distinct from d.subject_id
                 and v.visited_at >= v_from and v.visited_at < v_to) as today,
             (select max(v.visited_at) from public.habit_visits v
               where v.user_id = p_user and v.school_id = p_school and v.screen = d.screen
                 and v.subject_id is not distinct from d.subject_id
                 and v.visited_at < v_from) as before
        from dest d
    )
    select a.hour as a_hour, a.today as a_today, a.before as a_before,
           b.hour as b_hour, b.today as b_today, b.before as b_before
      from seen a join seen b on a.k < b.k
     where a.today is not null and b.today is not null and a.hour <> b.hour
  loop
    v_occasions := v_occasions + 1;
    -- Right when the earlier usual hour was opened first today; a tie in
    -- time is right for neither.
    if v_pair.a_today <> v_pair.b_today and (v_pair.a_hour < v_pair.b_hour) = (v_pair.a_today < v_pair.b_today) then
      v_right := v_right + 1;
    end if;
    -- Plain recency puts first the page opened most recently before today;
    -- with neither opened before, or both at once, it has no guess.
    if v_pair.a_today <> v_pair.b_today
       and coalesce(v_pair.a_before, '-infinity') <> coalesce(v_pair.b_before, '-infinity')
       and (coalesce(v_pair.a_before, '-infinity') > coalesce(v_pair.b_before, '-infinity')) = (v_pair.a_today < v_pair.b_today) then
      v_recency := v_recency + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'prefill', public.habits_tally(v_prefill, p_night, 0, 0, 0),
    'order', public.habits_tally(p_scores -> 'order', p_night, v_occasions, v_right, v_recency)
  );
end;
$$;
revoke execute on function public.habits_guess_scores(uuid, uuid, date, jsonb, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_guess_scores(uuid, uuid, date, jsonb, jsonb) is
  'The silent scores of the pre-fill by habit and of the tie-break in "Waiting for you", one night further (decision 8): occasions, right, recency (plain recency''s right), first and last. Guesses from the habits found the night before. Called only by the habits functions.';

-- The suggested Quick links, after a night's summary: ended when their page
-- is no longer a habit, is pinned, or has no place left; one new one at most
-- a week, into an empty place.
create or replace function public.habits_suggest_links(p_user uuid, p_school uuid, p_night date, p_habits jsonb, p_links jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c_register constant text := '/sections/[sectionId]/attendance';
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
  'The suggested Quick links of a member of staff after a night''s summary (decision 9): a suggestion ends once its page is pinned, is no longer a habit, or a pin needs its place; one new suggestion at most a week, into an empty place of the four, from the night''s link scores, never the register, never a page put back in the last four weeks, at three quarters of the days after two put back; nothing while an exit is in force. Called only by the habits functions.';

-- Whether a guess's silent score passes (decision 8): at least 20 occasions
-- over at least two weeks, right on at least four in five of them (nine in
-- ten once the person has put the guess back twice), and more often right
-- than plain recency. lib/habits/pass-marks.ts says the same.
create or replace function public.habits_passes(p_score jsonb, p_strict boolean) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    (p_score ->> 'occasions')::integer >= 20
    and (p_score ->> 'last')::date - (p_score ->> 'first')::date >= 14
    and (p_score ->> 'right')::integer * 10 >= (p_score ->> 'occasions')::integer * (case when p_strict then 9 else 8 end)
    and (p_score ->> 'right')::integer > (p_score ->> 'recency')::integer,
    false
  );
$$;
revoke execute on function public.habits_passes(jsonb, boolean) from public, anon, authenticated, service_role;
comment on function public.habits_passes(jsonb, boolean) is
  'Whether a silent score passes decision 8''s mark: 20 occasions over two weeks, 80% right (90% after two put back), beating plain recency. Called only by the habits functions.';

-- The pre-fill by habit and the tie-break, after a night's summary: each is
-- switched on for the person, as a change Rahat made with its line and "Put
-- it back", once its silent score passes and a shown habit gives it
-- something to do, and ended once either stops. Which Section the chooser
-- opens on, and which work comes first, the screens work out each day from
-- the shown habits (lib/habits/guesses.ts).
create or replace function public.habits_switch_guesses(p_user uuid, p_school uuid, p_night date, p_habits jsonb, p_scores jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c_register constant text := '/sections/[sectionId]/attendance';
  v_slot text;
  v_on boolean;
  v_strict boolean;
begin
  if exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school and a.kind = 'exit' and a.ended_at is null
  ) then
    return;
  end if;

  foreach v_slot in array array['prefill', 'order'] loop
    v_strict := (
      select count(*) from public.habit_arrangement a
       where a.user_id = p_user and a.school_id = p_school and a.kind = 'dismissed' and a.key = v_slot
    ) >= 2;
    v_on := public.habits_passes(p_scores -> v_slot, v_strict) and case v_slot
      -- A Section the person takes on a weekday, other than one they take
      -- every day (their own Class's, waiting for them).
      when 'prefill' then exists (
        select 1 from jsonb_array_elements(p_habits) h
         where h ->> 'screen' = c_register and h ? 'subject_id' and h ? 'weekday'
           and not exists (
             select 1 from jsonb_array_elements(p_habits) o
              where o ->> 'screen' = c_register and not o ? 'weekday' and o ->> 'subject_id' = h ->> 'subject_id'
           )
      )
      -- Two pages the person usually opens at different hours.
      else (select count(distinct (h ->> 'hour')) from jsonb_array_elements(p_habits) h) >= 2
    end;

    if not v_on then
      update public.habit_arrangement a
         set ended_at = now(), ended_by = 'rahat', value = a.value || '{"ended": "gone"}'::jsonb
       where a.user_id = p_user and a.school_id = p_school
         and a.kind = 'change' and a.key = v_slot and a.ended_at is null;
    elsif not exists (
      select 1 from public.habit_arrangement a
       where a.user_id = p_user and a.school_id = p_school and a.kind = 'change' and a.key = v_slot and a.ended_at is null
    ) and not exists (
      select 1 from public.habit_arrangement d
       where d.user_id = p_user and d.school_id = p_school and d.kind = 'dismissed' and d.key = v_slot
         and (d.started_at at time zone 'Asia/Kolkata')::date > p_night - 28
    ) then
      insert into public.habit_arrangement (school_id, user_id, kind, key, value, because)
      values (
        p_school, p_user, 'change', v_slot,
        jsonb_build_object('slot', v_slot, 'night', p_night),
        case v_slot
          when 'prefill' then 'Chosen by the day, because on some weekdays you take the same other class''s register most weeks'
          else 'Work due the same day is in the order you usually open it'
        end
      );
    end if;
  end loop;
end;
$$;
revoke execute on function public.habits_switch_guesses(uuid, uuid, date, jsonb, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_switch_guesses(uuid, uuid, date, jsonb, jsonb) is
  'The pre-fill by habit and the tie-break of a member of staff after a night''s summary: each switched on (a change row with its line) once its silent score passes and a shown habit gives it work, ended once either stops; never within four weeks of being put back; nothing while an exit is in force. Called only by the habits functions.';

-- ─── §3 one person's night ──────────────────────────────────────────────────

-- Summarises one night for one member of staff at one school, continuing
-- from their last summary before it, and adds the night's visits to the
-- no-names counts. A night already summarised is left as it is. Answers
-- whether it wrote one.
create or replace function public.habits_summarise(p_user uuid, p_school uuid, p_night date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_prev public.habit_summaries%rowtype;
  v_window date[];
  v_first date;
  v_found jsonb;
  v_shown jsonb := '{}'::jsonb;
  v_held jsonb := '{}'::jsonb;
  v_missing jsonb := '{}'::jsonb;
  v_found_before jsonb := '[]'::jsonb;
  v_scores_before jsonb := '{}'::jsonb;
  v_guesses jsonb;
  v_links jsonb;
  v_next_shown jsonb;
  v_next_held jsonb := '{}'::jsonb;
  v_next_missing jsonb := '{}'::jsonb;
  v_habit jsonb;
  v_habits jsonb;
  v_key text;
  v_n integer;
  v_written integer;
  v_away boolean := public.habits_away_day(p_school, p_night);
begin
  if exists (
    select 1 from public.habit_summaries s
     where s.user_id = p_user and s.school_id = p_school and s.summarised_on = p_night
  ) then
    return false;
  end if;

  select s.* into v_prev from public.habit_summaries s
   where s.user_id = p_user and s.school_id = p_school and s.summarised_on < p_night
   order by s.summarised_on desc
   limit 1;
  if v_prev.id is not null then
    select coalesce(jsonb_object_agg(e ->> 'key', e), '{}'::jsonb) into v_shown
      from jsonb_array_elements(v_prev.habits) e;
    v_held := coalesce(v_prev.steady -> 'held', '{}'::jsonb);
    v_missing := coalesce(v_prev.steady -> 'missing', '{}'::jsonb);
    v_found_before := coalesce(v_prev.steady -> 'found', '[]'::jsonb);
    v_scores_before := v_prev.scores;
  end if;

  v_window := public.habits_window(p_user, p_school, p_night);
  select min((v.visited_at at time zone 'Asia/Kolkata')::date) into v_first
    from public.habit_visits v where v.user_id = p_user and v.school_id = p_school;

  v_next_shown := v_shown;
  if v_away then
    -- A holiday or an exam day: nothing counted, nothing changes.
    v_next_held := v_held;
    v_next_missing := v_missing;
    v_found := v_found_before;
    v_guesses := jsonb_build_object(
      'prefill', public.habits_tally(v_scores_before -> 'prefill', p_night, 0, 0, 0),
      'order', public.habits_tally(v_scores_before -> 'order', p_night, 0, 0, 0)
    );
  else
    -- Today's guesses score against what the rule found last night.
    v_guesses := public.habits_guess_scores(p_user, p_school, p_night, v_found_before, v_scores_before);
    v_found := public.habits_found(p_user, p_school, v_window);
    for v_habit in select e from jsonb_array_elements(v_found) e loop
      v_key := v_habit ->> 'key';
      if v_shown ? v_key then
        -- Still a habit: its counts are tonight's, its start stays.
        v_next_shown := v_next_shown || jsonb_build_object(v_key, v_habit || jsonb_build_object('since', v_shown -> v_key -> 'since'));
      else
        v_n := coalesce((v_held ->> v_key)::integer, 0) + 1;
        if v_n >= 28 then
          v_next_shown := v_next_shown || jsonb_build_object(v_key, v_habit || jsonb_build_object('since', p_night));
        else
          v_next_held := v_next_held || jsonb_build_object(v_key, v_n);
        end if;
      end if;
    end loop;
    for v_key in select k from jsonb_object_keys(v_shown) k loop
      continue when exists (select 1 from jsonb_array_elements(v_found) f where f ->> 'key' = v_key);
      v_n := coalesce((v_missing ->> v_key)::integer, 0) + 1;
      if v_n >= 28 then
        v_next_shown := v_next_shown - v_key;
      else
        v_next_missing := v_next_missing || jsonb_build_object(v_key, v_n);
      end if;
    end loop;
  end if;

  select coalesce(jsonb_agg(e.value order by e.key), '[]'::jsonb) into v_habits from jsonb_each(v_next_shown) e;
  v_links := public.habits_link_scores(p_user, p_school, p_night, v_habits);
  insert into public.habit_summaries (school_id, user_id, summarised_on, school_days, first_seen_on, habits, scores, steady)
  values (
    p_school, p_user, p_night,
    coalesce(array_length(v_window, 1), 0),
    -- The record's first day, kept once the visits of that day are deleted.
    coalesce(v_prev.first_seen_on, v_first),
    v_habits,
    jsonb_build_object('links', v_links) || v_guesses,
    jsonb_build_object('held', v_next_held, 'missing', v_next_missing, 'found', v_found)
  )
  on conflict (user_id, school_id, summarised_on) do nothing;
  get diagnostics v_written = row_count;
  if v_written = 0 then
    return false;
  end if;

  -- What Rahat changes on the person's screens changes only on a school
  -- day: on an away day a suggestion or a guess neither starts nor ends.
  if not v_away then
    perform public.habits_suggest_links(p_user, p_school, p_night, v_habits, v_links);
    perform public.habits_switch_guesses(p_user, p_school, p_night, v_habits, v_guesses);
  end if;

  -- The night's visits, without names, for the Rahat team.
  insert into public.habit_counts as c (school_id, account_kind, month, weekday, hour, screen, visits)
  select p_school, st.role,
         date_trunc('month', (v.visited_at at time zone 'Asia/Kolkata'))::date,
         extract(isodow from (v.visited_at at time zone 'Asia/Kolkata'))::smallint,
         extract(hour from (v.visited_at at time zone 'Asia/Kolkata'))::smallint,
         v.screen, count(*)::integer
    from public.habit_visits v
    join public.staff st on st.school_id = v.school_id and st.user_id = v.user_id
   where v.user_id = p_user and v.school_id = p_school
     and (v.visited_at at time zone 'Asia/Kolkata')::date = p_night
   group by 1, 2, 3, 4, 5, 6
  on conflict (school_id, account_kind, month, weekday, hour, screen)
  do update set visits = c.visits + excluded.visits;
  return true;
end;
$$;
revoke execute on function public.habits_summarise(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.habits_summarise(uuid, uuid, date) is
  'Habits'' nightly summary for one member of staff at one school on one night: the habits found (habits_found), carried through the 28-night steadiness from their last summary (nothing changes on an away day), the Quick link scores and the suggested Quick links (habits_suggest_links), the silent scores of the pre-fill and the tie-break (habits_guess_scores), and the night''s visits added to the no-names counts. A night already summarised is left alone. Called only by habits_nightly().';

-- ─── §4 the clock's call ────────────────────────────────────────────────────

-- Every night not yet summarised, for every current member of staff with a
-- record, oldest first, up to p_max nights in one call; then, once nobody is
-- behind, the 90-day deletion; and a leaver's rows on their seventh day. A
-- leaver's nights up to their last day are summarised in the week between,
-- so the visits of that day are counted before their rows go.
-- p_until defaults to the night before the last 1 a.m. in India; p_now is the
-- clock, which the simulated school year sets.
create or replace function public.habits_nightly(
  p_until date default null,
  p_max integer default 2000,
  p_now timestamptz default now()
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (p_now at time zone 'Asia/Kolkata')::date;
  v_until date := coalesce(p_until, ((p_now at time zone 'Asia/Kolkata') - interval '1 hour')::date - 1);
  v_nights integer := 0;
  v_people integer := 0;
  v_behind integer := 0;
  v_deleted integer := 0;
  v_leavers integer := 0;
  v_person record;
  v_night date;
begin
  if p_max is null or p_max < 1 then
    raise exception 'p_max is how many nights one call may summarise, at least one'
      using errcode = 'check_violation';
  end if;

  -- A leaver's rows go on the seventh day after their last day.
  with due as (
    select st.user_id, st.school_id from public.staff st
     where st.user_id is not null and st.left_on is not null and st.left_on + 7 <= v_today
  ),
  v as (delete from public.habit_visits x using due where x.user_id = due.user_id and x.school_id = due.school_id returning x.user_id, x.school_id),
  s as (delete from public.habit_summaries x using due where x.user_id = due.user_id and x.school_id = due.school_id returning x.user_id, x.school_id),
  a as (delete from public.habit_arrangement x using due where x.user_id = due.user_id and x.school_id = due.school_id returning x.user_id, x.school_id)
  select count(*) into v_leavers from (select * from v union select * from s union select * from a) gone;

  -- Each member of staff with a record, from the night after their last
  -- summary (or their first visit) to v_until; a leaver, whose rows stay
  -- until their seventh day, only up to their last day.
  for v_person in
    select st.user_id, st.school_id,
           least(v_until, coalesce(st.left_on, v_until)) as last_night,
           coalesce(
             (select max(h.summarised_on) + 1 from public.habit_summaries h
               where h.user_id = st.user_id and h.school_id = st.school_id),
             (select min((x.visited_at at time zone 'Asia/Kolkata')::date) from public.habit_visits x
               where x.user_id = st.user_id and x.school_id = st.school_id)
           ) as next_night
      from public.staff st
     where st.user_id is not null
       and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
       and (st.left_on is null or st.left_on + 7 > v_today)
     order by 4 nulls last, st.school_id, st.user_id
  loop
    continue when v_person.next_night is null or v_person.next_night > v_person.last_night;
    if v_nights >= p_max then
      v_behind := v_behind + 1;
      continue;
    end if;
    v_people := v_people + 1;
    v_night := v_person.next_night;
    while v_night <= v_person.last_night and v_nights < p_max loop
      perform public.habits_summarise(v_person.user_id, v_person.school_id, v_night);
      v_nights := v_nights + 1;
      v_night := v_night + 1;
    end loop;
    if v_night <= v_person.last_night then
      v_behind := v_behind + 1;
    end if;
  end loop;

  -- Raw visits are kept 90 days, deleted in batches once every night they
  -- belong to is summarised.
  if v_behind = 0 then
    delete from public.habit_visits x
     where x.id in (
       select y.id from public.habit_visits y
        where y.visited_at < p_now - interval '90 days'
        order by y.id
        limit 5000
     );
    get diagnostics v_deleted = row_count;
  end if;

  return jsonb_build_object(
    'nights', v_nights,
    'people', v_people,
    'behind', v_behind,
    'visitsDeleted', v_deleted,
    'leaversRemoved', v_leavers
  );
end;
$$;
revoke execute on function public.habits_nightly(date, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.habits_nightly(date, integer, timestamptz) to service_role;
comment on function public.habits_nightly(date, integer, timestamptz) is
  'For Rahat''s clock only: habits'' nightly summary for every member of staff with a record, every night not yet done up to the night before the last 1 a.m. in India (a leaver''s only up to their last day, in the week before their rows go), at most p_max nights a call (behind says how many people wait for the next call); then the 90-day deletion of visits, 5,000 a call, once nobody is behind; and a leaver''s visits, summaries and arrangement on the seventh day after their last day. Answers counts only.';

reset lock_timeout;
