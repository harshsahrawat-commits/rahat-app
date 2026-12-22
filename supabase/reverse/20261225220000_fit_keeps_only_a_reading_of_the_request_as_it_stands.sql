-- Reverse of migration 20261225220000_fit_keeps_only_a_reading_of_the_request_as_it_stands.sql:
-- puts fit_request_read() and fit_reading_failed() back as
-- 20261223010000_fit_my_school.sql made them, without p_read_at, so a reading
-- of a request as it was before its last change is kept again (#1709 returns:
-- the Rahat team's Ready can be lost while Rahat reads).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the requests, their readings and their cards
-- stay as they are.
--
-- HOW TO USE IT: deploy application code that calls the two functions without
-- p_read_at first (the app before this change); then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop function public.fit_request_read(uuid, uuid, uuid[], text, text, timestamptz);
drop function public.fit_reading_failed(uuid, uuid, timestamptz);

-- As 20261223010000 made them.
create or replace function public.fit_request_read(p_request uuid, p_run uuid, p_cards uuid[], p_rule text, p_words text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_request public.fit_requests%rowtype;
  v_cards uuid[];
  v_words text := nullif(left(btrim(coalesce(p_words, '')), 4000), '');
  v_state text;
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
  'Fit my school: keeps what Rahat''s reading of a request found, and answers where it now stands: not_possible for one of the three protective rules (p_rule), ready with the cards Rahat proposed, or sent to the Rahat team with neither. Only for the school''s admin (42501, fit_not_admin), on a request waiting for a reading (fit_not_open), with her own run at the school that no other request holds (fit_not_her_run) and at most five of its cards still waiting (fit_not_her_cards). The run''s other waiting cards are cancelled, every one when a rule answers it, so none waits outside the request. Keeping the same run again changes nothing.';

-- A reading that did not finish, or whose finding fit_request_read() refused
-- (the request was withdrawn or answered meanwhile), keeps nothing on the
-- request. Its cards were saved as Rahat proposed them, so they are let go
-- here, and none waits for her Approve in the Rahat bar or the bell outside a
-- request. A request the Rahat team asked Rahat to prepare would otherwise
-- wait for a reading that was used up (its key is the request as it stands),
-- so it goes back to the team, who see it again on their list.
create or replace function public.fit_reading_failed(p_request uuid, p_run uuid)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_request public.fit_requests%rowtype;
  v_started timestamptz;
begin
  select * into v_request from public.fit_requests r where r.id = p_request for update;
  if not found or v_me is null or not public.is_admin(v_request.school_id) then
    raise exception 'only the school''s admin''s own reading is let go'
      using errcode = 'insufficient_privilege', hint = 'fit_not_admin';
  end if;
  select u.started_at into v_started from public.rahat_runs u
   where u.id = p_run and u.school_id = v_request.school_id and u.user_id = v_me
     and u.side = 'staff' and u.started_by = 'on_arrival';
  if not found then
    raise exception 'the reading is not the admin''s own run'
      using errcode = 'insufficient_privilege', hint = 'fit_not_her_run';
  end if;
  -- A reading a request kept did not fail: its cards are that request's.
  if exists (select 1 from public.fit_requests o where o.run_id = p_run) then
    return v_request.state;
  end if;
  update public.rahat_cards c
     set status = 'cancelled', decided_at = now()
   where c.run_id = p_run and c.user_id = v_me and c.status = 'waiting';
  -- Only a reading of the request as it stands hands it back.
  if v_request.state = 'to_prepare' and v_started >= v_request.updated_at then
    update public.fit_requests set state = 'sent', updated_at = now() where id = p_request;
    return 'sent';
  end if;
  return v_request.state;
end;
$$;
revoke execute on function public.fit_reading_failed(uuid, uuid) from public, anon, service_role;
grant execute on function public.fit_reading_failed(uuid, uuid) to authenticated;
comment on function public.fit_reading_failed(uuid, uuid) is
  'Fit my school: after a reading of a request that kept nothing (it did not finish, or fit_request_read() refused it), cancels the cards of that run still waiting for the admin, and hands a request the Rahat team asked Rahat to prepare (to_prepare) back to the team as sent, when the run read it as it stands. Answers where the request now stands. Only for the school''s admin (42501, fit_not_admin) with her own run at the school (fit_not_her_run); a run a request kept changes nothing.';
