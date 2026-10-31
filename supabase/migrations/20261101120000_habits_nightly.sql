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
-- 31 October 2026). Nothing on screen uses a summary yet: the Quick links'
-- suggestions and the tie-break in "Waiting for you" read it from habits pull
-- request 5, once the simulated school year passes (Harsh's Q4).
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
--     count towards it (forget_habit() recorded when).
--   - Steadiness: a habit is found on 28 nights in a row before it shows, and
--     missing on 28 nights in a row before it goes; on a whole-school holiday
--     or exam day in the school calendar nothing is counted and nothing
--     changes, so a break or an exam week flips nothing (the brief, "Taken
--     without asking").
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
--   - The no-names counts (decision 12): the night's visits added to
--     habit_counts by school, kind of account, month, weekday, hour and
--     screen. Once per person and night, since a night is summarised once.
--   - Raw visits older than 90 days are deleted, 5,000 a call, once everyone
--     is summarised (decision 4).
--   - A leaver's visits, summaries and arrangement are deleted on the seventh
--     day after their last day (the build plan, decision 8); hidden from the
--     day after it already (the first migration's read rules).
--
-- WHO CALLS IT. Only Rahat's clock (app/api/clock/route.ts, as service_role),
-- every hour: each call summarises the nights not yet done, oldest first, up
-- to the night before last 1 a.m. in India, and says how many people are
-- still behind, so the clock can call again. Nobody signed in can run it.
--
-- WHAT IT CHANGES. One column, habit_summaries.steady (each night's count of
-- nights a habit has been found or missing, carried to the next night), and
-- functions. Nothing the deployed app reads changes.
--
-- REVERSE: supabase/reverse/20261101120000_habits_nightly.sql.

set lock_timeout = '10s';

-- ─── §1 what a night carries to the next ────────────────────────────────────

alter table public.habit_summaries
  add column steady jsonb not null default '{}'::jsonb,
  add constraint habit_summaries_steady_check check (jsonb_typeof(steady) = 'object');

comment on column public.habit_summaries.steady is
  'The steadiness the next night continues from: held, the habits found but not yet shown, with the nights in a row they have been found; missing, the shown habits not found, with the nights in a row they have been missing. A habit shows at 28 and goes at 28 (docs/habits-plan.md, section 2).';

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
    forgotten as (
      select split_part(a.key, '|', 1) as screen,
             nullif(split_part(a.key, '|', 2), '-') as subject,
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
  v_next_shown jsonb;
  v_next_held jsonb := '{}'::jsonb;
  v_next_missing jsonb := '{}'::jsonb;
  v_habit jsonb;
  v_habits jsonb;
  v_key text;
  v_n integer;
  v_written integer;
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
  end if;

  v_window := public.habits_window(p_user, p_school, p_night);
  select min((v.visited_at at time zone 'Asia/Kolkata')::date) into v_first
    from public.habit_visits v where v.user_id = p_user and v.school_id = p_school;

  v_next_shown := v_shown;
  if public.habits_away_day(p_school, p_night) then
    -- A holiday or an exam day: nothing counted, nothing changes.
    v_next_held := v_held;
    v_next_missing := v_missing;
  else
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
  insert into public.habit_summaries (school_id, user_id, summarised_on, school_days, first_seen_on, habits, scores, steady)
  values (
    p_school, p_user, p_night,
    coalesce(array_length(v_window, 1), 0),
    -- The record's first day, kept once the visits of that day are deleted.
    coalesce(v_prev.first_seen_on, v_first),
    v_habits,
    jsonb_build_object('links', public.habits_link_scores(p_user, p_school, p_night, v_habits)),
    jsonb_build_object('held', v_next_held, 'missing', v_next_missing)
  )
  on conflict (user_id, school_id, summarised_on) do nothing;
  get diagnostics v_written = row_count;
  if v_written = 0 then
    return false;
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
  'Habits'' nightly summary for one member of staff at one school on one night: the habits found (habits_found), carried through the 28-night steadiness from their last summary (nothing changes on an away day), the Quick link scores, and the night''s visits added to the no-names counts. A night already summarised is left alone. Called only by habits_nightly().';

-- ─── §4 the clock's call ────────────────────────────────────────────────────

-- Every night not yet summarised, for every current member of staff with a
-- record, oldest first, up to p_max nights in one call; then, once nobody is
-- behind, the 90-day deletion; and a leaver's rows on their seventh day.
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

  -- Each current member of staff with a record, from the night after their
  -- last summary (or their first visit) to v_until.
  for v_person in
    select st.user_id, st.school_id,
           coalesce(
             (select max(h.summarised_on) + 1 from public.habit_summaries h
               where h.user_id = st.user_id and h.school_id = st.school_id),
             (select min((x.visited_at at time zone 'Asia/Kolkata')::date) from public.habit_visits x
               where x.user_id = st.user_id and x.school_id = st.school_id)
           ) as next_night
      from public.staff st
     where st.user_id is not null
       and st.role in ('admin', 'principal', 'teacher', 'office', 'counselor', 'custom')
       and (st.left_on is null or st.left_on >= v_today)
     order by 3 nulls last, st.school_id, st.user_id
  loop
    continue when v_person.next_night is null or v_person.next_night > v_until;
    if v_nights >= p_max then
      v_behind := v_behind + 1;
      continue;
    end if;
    v_people := v_people + 1;
    v_night := v_person.next_night;
    while v_night <= v_until and v_nights < p_max loop
      perform public.habits_summarise(v_person.user_id, v_person.school_id, v_night);
      v_nights := v_nights + 1;
      v_night := v_night + 1;
    end loop;
    if v_night <= v_until then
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
  'For Rahat''s clock only: habits'' nightly summary for every current member of staff with a record, every night not yet done up to the night before the last 1 a.m. in India, at most p_max nights a call (behind says how many people wait for the next call); then the 90-day deletion of visits, 5,000 a call, once nobody is behind; and a leaver''s visits, summaries and arrangement on the seventh day after their last day. Answers counts only.';

reset lock_timeout;
