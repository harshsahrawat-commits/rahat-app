-- Reverse of migration 20261105120000_skills_from_habits.sql: takes the
-- pattern count and the skill offers out again, and puts habits_summarise()
-- back as 20261101120000_habits_nightly.sql left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The routines counted so far (habit_summaries.steady's
-- routines) and every skill offer, with the person's answers to them. The
-- skills kept from an offer stay, as skills (origin 'pattern'); the cards
-- that offered them stay as cards.
--
-- HOW TO USE IT, only if the pattern count has to come out: deploy
-- application code that no longer reads rahat_skill_offers first (the Rahat
-- bar's skill offers, lib/agent/skill-offers-read.ts); then copy this file to
-- a new timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop trigger rahat_skill_offers_follow_record on public.habit_summaries;
drop trigger rahat_skill_offers_answer on public.rahat_cards;
drop function public.rahat_skill_offers_follow_record();
drop function public.rahat_skill_offers_answer();

-- habits_summarise as 20261101120000_habits_nightly.sql wrote it, before the
-- routines.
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

drop function public.habits_offer_routines(uuid, uuid, date, jsonb);
drop function public.habits_routines(uuid, uuid, date, date[], boolean, jsonb);
drop function public.habits_routines_found(date[], jsonb);
drop function public.habits_routine_signatures(uuid, uuid, date);
drop function public.habits_skill_tools();
drop table public.rahat_skill_offers;

update public.habit_summaries set steady = steady - 'routines' where steady ? 'routines';
comment on column public.habit_summaries.steady is
  'The steadiness the next night continues from: held, the habits found but not yet shown, with the nights in a row they have been found; missing, the shown habits not found, with the nights in a row they have been missing. A habit shows at 28 and goes at 28 (docs/habits-plan.md, section 2). found, the habits the plain rule found that night before steadiness, from which the next night scores the pre-fill and the tie-break.';

reset lock_timeout;
