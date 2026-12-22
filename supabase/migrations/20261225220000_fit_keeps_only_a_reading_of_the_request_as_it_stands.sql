-- Fit my school keeps only a reading of a request as it stands
-- (docs/fit-my-school.md, "How Rahat reads a request"; issue #1709).
--
-- WHY. When an admin sends a request, Rahat starts reading it at once, and
-- the request is on the Rahat team's list straight away. If the team answers
-- Ready with its instructions while that first reading still runs, the
-- reading that ends afterwards never saw the instructions, yet
-- fit_request_read() kept it: with no card it put the request back to "With
-- the team", and the team's Ready was lost. In the same way, when the team
-- corrected an earlier Ready while Rahat was preparing the change from the
-- first one, the admin got cards made from the replaced words.
--
-- WHAT CHANGES. fit_request_read() now refuses a reading whose run began
-- before the request last changed, with the hint fit_not_open that a request
-- which moved on already gives. The app needs no change: on that refusal it
-- calls fit_reading_failed(), which lets the reading's cards go and, because
-- the run began before the change, leaves a request the team asked Rahat to
-- prepare where it is (to_prepare); the page then reads it again with the
-- team's words (app/actions/fit.ts, readFitRequest). Every other rule of the
-- function is as 20261223010000_fit_my_school.sql made it.
--
-- SAFE FOR THE APP NOW DEPLOYED. Same signature, same grants, same hints; a
-- run the app starts for a request is started after the request it read was
-- last changed, so every reading of a request as it stands is kept as before.

create or replace function public.fit_request_read(p_request uuid, p_run uuid, p_cards uuid[], p_rule text, p_words text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_request public.fit_requests%rowtype;
  v_cards uuid[];
  v_words text := nullif(left(btrim(coalesce(p_words, '')), 4000), '');
  v_state text;
  v_started timestamptz;
begin
  select * into v_request from public.fit_requests r where r.id = p_request for update;
  if not found or v_me is null or not public.is_admin(v_request.school_id) then
    raise exception 'only the school''s admin''s own reading is kept on a request'
      using errcode = 'insufficient_privilege', hint = 'fit_not_admin';
  end if;
  -- The same reading kept twice changes nothing.
  if v_request.run_id is not distinct from p_run and p_run is not null then
    return v_request.state;
  end if;
  -- Rahat reads a request when it is sent, and again when the team asks it
  -- to prepare the change; at any other time it has moved on.
  if v_request.state not in ('sent', 'to_prepare') then
    raise exception 'the request is not waiting for Rahat''s reading'
      using errcode = 'check_violation', hint = 'fit_not_open';
  end if;
  -- The reading is the admin's own question to Rahat, on this school, and no
  -- other request's.
  if p_run is null or not exists (
    select 1 from public.rahat_runs u
     where u.id = p_run and u.school_id = v_request.school_id and u.user_id = v_me
       and u.side = 'staff' and u.started_by = 'on_arrival'
  ) or exists (
    select 1 from public.fit_requests o where o.run_id = p_run and o.id <> p_request
  ) then
    raise exception 'the reading is not the admin''s own run'
      using errcode = 'insufficient_privilege', hint = 'fit_not_her_run';
  end if;
  -- A reading that began before the request last changed never saw that
  -- change: the Rahat team's Ready, or its corrected words, came while it ran.
  -- Keeping it would put the request back with the team, or hand the admin
  -- cards made from words the team replaced. So it keeps nothing, like a
  -- reading of a request that moved on; fit_reading_failed() lets its cards
  -- go and leaves the request for a reading of it as it now stands (#1709).
  select u.started_at into v_started from public.rahat_runs u where u.id = p_run;
  if v_started < v_request.updated_at then
    raise exception 'the request changed after the reading began'
      using errcode = 'check_violation', hint = 'fit_not_open';
  end if;
  -- Its cards: proposed in that run, hers, and still waiting for her.
  v_cards := coalesce((select array_agg(distinct c) from unnest(p_cards) c where c is not null), '{}');
  if cardinality(v_cards) > 5 or (
    select count(*) from public.rahat_cards c
     where c.id = any (v_cards) and c.run_id = p_run and c.user_id = v_me
       and c.school_id = v_request.school_id and c.side = 'staff' and c.status = 'waiting'
  ) <> cardinality(v_cards) then
    raise exception 'the cards are not that run''s waiting cards'
      using errcode = 'insufficient_privilege', hint = 'fit_not_her_cards';
  end if;
  if p_rule is not null and p_rule not in ('unpublished_marks', 'child_details', 'private_items') then
    raise exception 'no such rule' using errcode = 'check_violation', hint = 'fit_rule';
  end if;

  -- A protective rule answers at once, and no card goes with a request that
  -- cannot be done; a card waits for her Approve; with neither, the request
  -- is with the Rahat team.
  if p_rule is not null then
    v_cards := '{}';
  end if;
  v_state := case when p_rule is not null then 'not_possible' when cardinality(v_cards) > 0 then 'ready' else 'sent' end;
  -- updated_at moves only with the state: a request that stays with the team
  -- is due by the morning after it came to them (lib/fit/rules.ts).
  update public.fit_requests
     set state = v_state, readings = readings + 1, run_id = p_run, card_ids = v_cards,
         not_possible = p_rule, rahat_words = v_words, read_at = now(),
         updated_at = case when v_state = v_request.state then updated_at else now() end
   where id = p_request;
  -- Every other card the reading proposed is let go, so nothing outside the
  -- request waits for her Approve in the Rahat bar or the bell: all of them
  -- when a rule answers it, and any past the five a request keeps.
  update public.rahat_cards c
     set status = 'cancelled', decided_at = now()
   where c.run_id = p_run and c.user_id = v_me and c.status = 'waiting'
     and not (c.id = any (v_cards));
  return v_state;
end;
$$;
revoke execute on function public.fit_request_read(uuid, uuid, uuid[], text, text) from public, anon, service_role;
grant execute on function public.fit_request_read(uuid, uuid, uuid[], text, text) to authenticated;
comment on function public.fit_request_read(uuid, uuid, uuid[], text, text) is
  'Fit my school: keeps what Rahat''s reading of a request found, and answers where it now stands: not_possible for one of the three protective rules (p_rule), ready with the cards Rahat proposed, or sent to the Rahat team with neither. Only for the school''s admin (42501, fit_not_admin), on a request waiting for a reading, read as it now stands (fit_not_open, also for a run that began before the request last changed), with her own run at the school that no other request holds (fit_not_her_run) and at most five of its cards still waiting (fit_not_her_cards). The run''s other waiting cards are cancelled, every one when a rule answers it, so none waits outside the request. Keeping the same run again changes nothing.';
