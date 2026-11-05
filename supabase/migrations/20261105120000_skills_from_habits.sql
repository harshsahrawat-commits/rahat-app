-- Skills from habits (the Rahat bar plan, step 21; database change 3): the
-- habits engine's nightly count of the jobs a member of staff does the same
-- way, and Rahat's offer to keep one as a skill.
--
-- WHY THIS EXISTS. Mrs Sharma asks Rahat every Friday for the week's
-- absences in 3-A and then a note to each absent child's family. A skill
-- ("Friday absences") would do that from its name, but she has to think of
-- keeping one. The owner's answer 4 (4 November 2026; the agent plan,
-- decision 6): the habits engine counts the steps a person repeats over a
-- month, with its own 60% bar and four weeks steady, and then Rahat offers
-- the skill after she has done the job, as a card she approves ("Keep as a
-- skill: Friday absences. You did this the same way on 3 of the last 4
-- Fridays"). Declining is "Not now": Rahat does not offer that routine again
-- for four weeks. The skill is kept on request too, at any time (pull
-- request 19, migration 20261104120000).
--
-- THE RULE, the habits engine's own (20261101120000_habits_nightly.sql),
-- with no model:
--   - A routine is the job Rahat did for the person in one chat on one day:
--     the Rahat tools of the chat's questions that day, its reads and the
--     changes the person approved, as a sorted set of tool names
--     ("draft_notice+section_attendance"). A chat with no approved change is
--     no routine, and neither is a question that followed a skill (the person
--     has one already), a run while they were away, or the skill tools
--     themselves. Each night writes down the night's routines, so the count
--     outlives the 30 days Rahat keeps its steps.
--   - The window is the person's last 20 days with a visit, as for habits;
--     until they have 20, nothing is found (the silent month).
--   - A routine is found when it was done on at least 60% of those days
--     ("12 of 20 days"), or on at least 60% of one weekday's days in the
--     window when it holds at least three ("3 of the last 4 Fridays").
--   - Steadiness: found on 28 nights in a row before Rahat offers it, and
--     missing 28 nights in a row before it goes. On a whole-school holiday or
--     exam day nothing is counted and nothing changes.
--   - Nothing is offered while either of habits' exits is in force ("Stop
--     changing my screens", "Forget everything"), and "Forget everything"
--     forgets the routines and their offers too.
-- Jobs done by hand on the pages (a register marked on its page, a notice
-- sent from Notices) are not counted: a skill replays Rahat's tools, so only
-- jobs done with them can become one.
--
-- WHAT IT ADDS.
--   - habit_summaries.steady.routines: the night's routines by day, and the
--     routines found, held and missing, carried night to night as habits are.
--   - rahat_skill_offers: one row per person, school and steady routine,
--     which the person reads (their own) and the nightly job writes. Rahat
--     tells the person's question about an open one on its weekday, and its
--     keep_as_skill card names it (lib/agent/skill-offers.ts).
--   - What the person answers is recorded from the card itself, by a trigger
--     on rahat_cards: proposed (the card waits), declined, expired or
--     cancelled (not again for four weeks), kept (never again), or failed
--     (open again).
--
-- WHAT IT CHANGES. habits_summarise() is the function of
-- 20261101120000_habits_nightly.sql with the routines added; everything it
-- did before is unchanged. The deployed app reads nothing new until the code
-- of the same pull request is deployed, and that code reads an empty table
-- as no offers.
--
-- REVERSE: supabase/reverse/20261105120000_skills_from_habits.sql.

set lock_timeout = '10s';

-- ─── §1 rahat_skill_offers ──────────────────────────────────────────────────

create table public.rahat_skill_offers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- The routine: its tools joined by "+", then "|" and its weekday (1 for
  -- Monday to 7 for Sunday) or "*" for every day.
  key text not null,
  tools text[] not null,
  weekday smallint,
  -- The night's evidence: done on days of out_of ("3 of the last 4 Fridays").
  days smallint not null,
  out_of smallint not null,
  -- The night it became steady, and the last night that found it so.
  steady_since date not null,
  seen_on date not null,
  -- The keep_as_skill card offering it, while that card waits.
  card_id uuid,
  offered_at timestamptz,
  -- "Not now": not offered again before this day, in India.
  declined_until date,
  -- Kept as a skill: never offered again.
  kept_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, school_id, key),
  foreign key (card_id, school_id) references public.rahat_cards (id, school_id) on delete set null (card_id),
  constraint rahat_skill_offers_key_check check (key ~ '^[a-z][a-z0-9_.]*(\+[a-z][a-z0-9_.]*)*\|[1-7*]$' and char_length(key) <= 1000),
  constraint rahat_skill_offers_tools_check check (cardinality(tools) between 1 and 50),
  constraint rahat_skill_offers_weekday_check check (weekday is null or weekday between 1 and 7),
  constraint rahat_skill_offers_days_check check (days between 1 and 20 and out_of between days and 20),
  constraint rahat_skill_offers_card_check check ((card_id is null) or offered_at is not null)
);

comment on table public.rahat_skill_offers is
  'The routines Rahat may offer a member of staff as a skill (the Rahat bar plan, step 21; the agent plan, decision 6): a job done with Rahat''s tools the same way on 60% of the days of their window, or of one weekday''s, found 28 nights in a row by habits'' nightly summary. Open while no card offers it, it was not declined in the last four weeks and it was never kept. Read only by the person while they belong to the school; written by the nightly summary and, for their answer, by a trigger on rahat_cards.';

alter table public.rahat_skill_offers enable row level security;
revoke all on public.rahat_skill_offers from anon, authenticated, service_role;
grant select on public.rahat_skill_offers to authenticated;

create policy rahat_skill_offers_own on public.rahat_skill_offers
  for select to authenticated
  using (user_id = (select auth.uid()) and public.memory_side_open(school_id, 'staff'));

create index rahat_skill_offers_school_idx on public.rahat_skill_offers (school_id);
create index rahat_skill_offers_card_idx on public.rahat_skill_offers (card_id) where card_id is not null;

-- ─── §2 the night's routines ────────────────────────────────────────────────

-- The tools of the skills themselves: keeping, changing or reading a skill
-- is never part of a routine.
create or replace function public.habits_skill_tools() returns text[]
language sql immutable set search_path = '' as $$
  select array['keep_as_skill', 'change_skill', 'use_skill_version', 'stop_skill', 'answer_school_skill', 'my_skills', 'skill_versions'];
$$;
revoke execute on function public.habits_skill_tools() from public, anon, authenticated, service_role;
comment on function public.habits_skill_tools() is
  'The skill tools, which no routine counts (lib/agent/tools/skills.ts names them). Called only by the habits functions.';

-- A night's routines for a member of staff: for each chat (or lone
-- question) they asked Rahat that day in India, with no skill and at least
-- one approved change carried out and not undone, the sorted set of its
-- reads' and changes' tools, joined by "+".
create or replace function public.habits_routine_signatures(p_user uuid, p_school uuid, p_night date) returns text[]
language sql stable security definer set search_path = '' as $$
  with runs as (
    select r.id, coalesce(r.chat_id, r.id) as unit
      from public.rahat_runs r
     where r.user_id = p_user and r.school_id = p_school and r.side = 'staff'
       and r.started_by = 'asked' and r.skill_version_id is null
       and r.started_at >= p_night::timestamp at time zone 'Asia/Kolkata'
       and r.started_at < (p_night + 1)::timestamp at time zone 'Asia/Kolkata'
  ),
  steps as (
    select runs.unit, s.tool, s.does
      from public.rahat_steps s
      join runs on runs.id = s.run_id
     where s.does in ('read', 'change')
       and not s.tool = any (public.habits_skill_tools())
       -- A change the person undid was not the job they wanted.
       and s.undo_outcome is distinct from 'undone'
  ),
  jobs as (
    select steps.unit, string_agg(distinct steps.tool, '+' order by steps.tool) as signature
      from steps
     group by steps.unit
    having bool_or(steps.does = 'change')
  )
  select coalesce(array_agg(distinct jobs.signature order by jobs.signature), '{}') from jobs;
$$;
revoke execute on function public.habits_routine_signatures(uuid, uuid, date) from public, anon, authenticated, service_role;
comment on function public.habits_routine_signatures(uuid, uuid, date) is
  'A member of staff''s routines on one day in India: per chat they asked Rahat (no skill, at least one approved change), the sorted tools of its reads and changes, joined by "+"; the skill tools never. Called only by the habits functions.';

-- The routines in a window, before steadiness: each with its key
-- (signature|weekday or *), tools, weekday (empty for every day), and the
-- days it was done of the days it could have been.
create or replace function public.habits_routines_found(p_window date[], p_days jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_len integer := coalesce(array_length(p_window, 1), 0);
  v_found jsonb := '[]'::jsonb;
  g record;
  v_wd integer;
  v_of integer;
  v_n integer;
begin
  if v_len < 20 then
    return v_found;
  end if;
  for g in
    select s.signature, array_agg(distinct d.k::date) as days
      from jsonb_each(p_days) d(k, v)
      cross join lateral jsonb_array_elements_text(d.v) s(signature)
     where d.k::date = any (p_window)
     group by s.signature
     order by s.signature
  loop
    if cardinality(g.days) >= 0.6 * v_len then
      v_found := v_found || jsonb_build_array(jsonb_build_object(
        'key', g.signature || '|*', 'tools', to_jsonb(string_to_array(g.signature, '+')),
        'days', cardinality(g.days), 'of', v_len
      ));
      continue;
    end if;
    for v_wd in 1..7 loop
      select count(*) into v_of from unnest(p_window) w(d) where extract(isodow from w.d) = v_wd;
      continue when v_of < 3;
      select count(*) into v_n from unnest(g.days) x(d) where extract(isodow from x.d) = v_wd;
      if v_n >= 0.6 * v_of then
        v_found := v_found || jsonb_build_array(jsonb_build_object(
          'key', g.signature || '|' || v_wd, 'tools', to_jsonb(string_to_array(g.signature, '+')),
          'weekday', v_wd, 'days', v_n, 'of', v_of
        ));
      end if;
    end loop;
  end loop;
  return v_found;
end;
$$;
revoke execute on function public.habits_routines_found(date[], jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_routines_found(date[], jsonb) is
  'The routines in a window of 20 days, before steadiness: one done on at least 60% of the days, or of one weekday''s days (at least three). p_days holds each day''s routines. Called only by the habits functions.';

-- One night of a person's routines, continuing from the night before
-- (p_prev, the last summary's steady.routines): the night's own routines
-- added to the days of the window, then, unless the school is away, the
-- routines found and the 28 nights of steadiness, as for habits.
create or replace function public.habits_routines(
  p_user uuid, p_school uuid, p_night date, p_window date[], p_away boolean, p_prev jsonb
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tonight text[] := public.habits_routine_signatures(p_user, p_school, p_night);
  v_days jsonb := coalesce(p_prev -> 'days', '{}'::jsonb);
  v_shown jsonb := coalesce(p_prev -> 'shown', '{}'::jsonb);
  v_held jsonb := coalesce(p_prev -> 'held', '{}'::jsonb);
  v_missing jsonb := coalesce(p_prev -> 'missing', '{}'::jsonb);
  v_next_shown jsonb;
  v_next_held jsonb := '{}'::jsonb;
  v_next_missing jsonb := '{}'::jsonb;
  v_found jsonb;
  v_routine jsonb;
  v_key text;
  v_n integer;
begin
  if cardinality(v_tonight) > 0 then
    v_days := v_days || jsonb_build_object(p_night::text, to_jsonb(v_tonight));
  end if;
  -- Only the window's days are kept.
  select coalesce(jsonb_object_agg(d.k, d.v), '{}'::jsonb) into v_days
    from jsonb_each(v_days) d(k, v)
   where d.k::date = any (p_window);

  if p_away then
    -- A holiday or an exam day: nothing counted, nothing changes.
    return jsonb_build_object('days', v_days, 'shown', v_shown, 'held', v_held, 'missing', v_missing);
  end if;

  v_found := public.habits_routines_found(p_window, v_days);
  v_next_shown := v_shown;
  for v_routine in select e from jsonb_array_elements(v_found) e loop
    v_key := v_routine ->> 'key';
    if v_shown ? v_key then
      v_next_shown := v_next_shown || jsonb_build_object(v_key, v_routine || jsonb_build_object('since', v_shown -> v_key -> 'since'));
    else
      v_n := coalesce((v_held ->> v_key)::integer, 0) + 1;
      if v_n >= 28 then
        v_next_shown := v_next_shown || jsonb_build_object(v_key, v_routine || jsonb_build_object('since', p_night));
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
  return jsonb_build_object('days', v_days, 'shown', v_next_shown, 'held', v_next_held, 'missing', v_next_missing);
end;
$$;
revoke execute on function public.habits_routines(uuid, uuid, date, date[], boolean, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_routines(uuid, uuid, date, date[], boolean, jsonb) is
  'One night of a member of staff''s routines: the night''s routines added to the window''s days, then the routines found (habits_routines_found) carried through 28 nights of steadiness from the night before; nothing changes on an away day. Called only by habits_summarise().';

-- The offers, after a night's summary: each steady routine has its row; an
-- unanswered one goes once its routine is no longer steady, or while either
-- exit is in force; a declined one stays until its four weeks are over, a
-- kept one stays for good, and one a card offers stays while the card waits.
create or replace function public.habits_offer_routines(p_user uuid, p_school uuid, p_night date, p_shown jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_exit boolean := exists (
    select 1 from public.habit_arrangement a
     where a.user_id = p_user and a.school_id = p_school and a.kind = 'exit' and a.ended_at is null
  );
begin
  delete from public.rahat_skill_offers o
   where o.user_id = p_user and o.school_id = p_school
     and o.kept_at is null and o.card_id is null
     and (o.declined_until is null or o.declined_until <= p_night)
     and (v_exit or not p_shown ? o.key);
  if v_exit then
    return;
  end if;
  insert into public.rahat_skill_offers (school_id, user_id, key, tools, weekday, days, out_of, steady_since, seen_on)
  select p_school, p_user, e.key,
         array(select jsonb_array_elements_text(e.value -> 'tools')),
         (e.value ->> 'weekday')::smallint,
         (e.value ->> 'days')::smallint,
         (e.value ->> 'of')::smallint,
         (e.value ->> 'since')::date,
         p_night
    from jsonb_each(p_shown) e
  on conflict (user_id, school_id, key) do update
     set days = excluded.days, out_of = excluded.out_of, seen_on = excluded.seen_on;
end;
$$;
revoke execute on function public.habits_offer_routines(uuid, uuid, date, jsonb) from public, anon, authenticated, service_role;
comment on function public.habits_offer_routines(uuid, uuid, date, jsonb) is
  'A member of staff''s skill offers after a night''s summary: a row for each steady routine (p_shown); an unanswered one removed once its routine is no longer steady or while an exit is in force; declined, kept and waiting ones left. Called only by habits_summarise().';

-- ─── §3 the person's answer, from the card ──────────────────────────────────

-- A keep_as_skill card that names an offer: proposed, it waits; declined,
-- expired or cancelled, the routine is not offered again for four weeks;
-- carried out, it is kept and never offered again; failed (a name already in
-- use), it is open again.
create or replace function public.rahat_skill_offers_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.side <> 'staff' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if jsonb_typeof(new.proposal -> 'offer') = 'object' then
      update public.rahat_skill_offers o
         set card_id = new.id, offered_at = new.created_at
       where o.user_id = new.user_id and o.school_id = new.school_id
         and o.key = new.proposal -> 'offer' ->> 'key' and o.kept_at is null;
    end if;
  elsif old.status = 'waiting' and new.status in ('declined', 'expired', 'cancelled') then
    update public.rahat_skill_offers o
       set card_id = null, declined_until = (now() at time zone 'Asia/Kolkata')::date + 28
     where o.card_id = new.id;
  elsif old.outcome is null and new.outcome = 'done' then
    update public.rahat_skill_offers o set card_id = null, kept_at = new.done_at where o.card_id = new.id;
  elsif old.outcome is null and new.outcome = 'failed' then
    update public.rahat_skill_offers o set card_id = null where o.card_id = new.id;
  end if;
  return null;
end;
$$;
revoke execute on function public.rahat_skill_offers_answer() from public, anon, authenticated, service_role;
create trigger rahat_skill_offers_answer after insert or update of status, outcome on public.rahat_cards
  for each row when (new.tool = 'keep_as_skill') execute function public.rahat_skill_offers_answer();

-- The offers live as long as the person's habits record at the school:
-- "Forget everything" and a leaver's seventh day remove the summaries, and
-- with the last of them the offers go.
create or replace function public.rahat_skill_offers_follow_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.rahat_skill_offers o
   using (select distinct g.user_id, g.school_id from gone g) p
   where o.user_id = p.user_id and o.school_id = p.school_id
     and not exists (
       select 1 from public.habit_summaries h where h.user_id = o.user_id and h.school_id = o.school_id
     );
  return null;
end;
$$;
revoke execute on function public.rahat_skill_offers_follow_record() from public, anon, authenticated, service_role;
create trigger rahat_skill_offers_follow_record after delete on public.habit_summaries
  referencing old table as gone
  for each statement execute function public.rahat_skill_offers_follow_record();

-- ─── §4 habits_summarise, with the routines ─────────────────────────────────

-- The function of 20261101120000_habits_nightly.sql with three additions,
-- marked "Routines": the night's routines, carried in steady.routines, and
-- the offers written after the summary on a school day.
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
  v_routines jsonb;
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

  -- Routines: the night's jobs done with Rahat, counted as habits are.
  v_routines := public.habits_routines(
    p_user, p_school, p_night, v_window, v_away, coalesce(v_prev.steady -> 'routines', '{}'::jsonb)
  );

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
    -- Routines: carried in steady.routines.
    jsonb_build_object('held', v_next_held, 'missing', v_next_missing, 'found', v_found, 'routines', v_routines)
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
    -- Routines: the skill offers, only on a school day too.
    perform public.habits_offer_routines(p_user, p_school, p_night, v_routines -> 'shown');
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
  'Habits'' nightly summary for one member of staff at one school on one night: the habits found (habits_found), carried through the 28-night steadiness from their last summary (nothing changes on an away day), the Quick link scores and the suggested Quick links (habits_suggest_links), the silent scores of the pre-fill and the tie-break (habits_guess_scores), the routines done with Rahat and their skill offers (habits_routines, habits_offer_routines), and the night''s visits added to the no-names counts. A night already summarised is left alone. Called only by habits_nightly().';

comment on column public.habit_summaries.steady is
  'The steadiness the next night continues from: held, the habits found but not yet shown, with the nights in a row they have been found; missing, the shown habits not found, with the nights in a row they have been missing. A habit shows at 28 and goes at 28 (docs/habits-plan.md, section 2). found, the habits the plain rule found that night before steadiness, from which the next night scores the pre-fill and the tie-break. routines, the jobs done with Rahat: days (each day of the window''s routines), shown (the steady ones, offered as skills), held and missing, as for habits (migration 20261105120000).';

reset lock_timeout;
