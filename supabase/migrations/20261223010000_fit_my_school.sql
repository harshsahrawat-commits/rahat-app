-- Fit my school, part 1 (decision cards D-0010, D-0011 and D-0012; the owner,
-- 8 December 2026; docs/fit-my-school.md): the school's admin asks Rahat for a
-- change to her school in her own words, from a row of her own in the side
-- menu beside School set-up. Rahat reads it at once with the Rahat bar's own
-- agent and shows how it understood her (which person, what exactly, from
-- when): a School set-up card she approves herself, "Not possible" for one of
-- the rules that protect people at every school, or "Sent" to the Rahat team,
-- who answer by the next morning. Nothing changes until she presses Approve,
-- never at once with an Undo (D-0012).
--
-- WHO READS IT. The school's admin, and the Rahat team through
-- team_fit_requests(). Nobody else at the school, the principal included:
-- it is the admin's own line to the Rahat team (the plan's check 3).
--
-- WHAT IT ADDS.
--   §1 fit_requests: one row per request, with where it stands. Its words
--      never change; its state, Rahat's latest reading and the cards that
--      reading proposed are written only by the functions below. The admin
--      reads her school's; nobody is granted insert, update or delete.
--   §2 fit_request_answers: the Rahat team's answers (a question back,
--      planned, not possible, or "prepare it" for Rahat) and the admin's
--      answers to a question, write-once, read by the admin of the school.
--   §3 The admin's functions: send_fit_request() (twenty a day, a repeated
--      Send finds the first), withdraw_fit_request() while it is still with
--      the team, answer_fit_question(), fit_request_read(), which keeps
--      what Rahat's reading of it found: her own run, its waiting cards, or
--      the protective rule it goes against, and fit_reading_failed(), which
--      lets the cards of a reading that kept nothing go, and hands a request
--      the team asked Rahat to prepare back to the team.
--   §4 The cards decide the rest: when a card of a request is approved and
--      done and none still waits, the request is Done; when all of them are
--      declined, expired or fail, it is Not now. A trigger on rahat_cards keeps this, because a
--      card is decided wherever she sees it (this page, the Rahat bar, the
--      bell) and its row is removed 30 days after.
--   §5 The Rahat team's functions: team_fit_requests(), every school's
--      requests with their answers, and team_answer_fit_request(). The
--      team's answer never changes a setting: "prepare it" only asks Rahat to
--      read the request again, under the admin's own sign-in, and propose
--      cards she approves (the plan's check 7).
--   §6 habits_suggest_links(): the function of
--      20261222030000_fees_in_the_menu.sql with '/fit' added to the side
--      menu's places, so Rahat never suggests as a Quick link a page the menu
--      already holds (Harsh's choice (a), 1 November 2026).
--
-- SAFE FOR THE DEPLOYED APP. Everything here is new except the trigger on
-- rahat_cards, which only writes fit_requests (empty until this change's
-- code is deployed), and §6, which only adds a page to a list. Its reverse
-- is supabase/reverse/20261223010000_fit_my_school.sql.

-- §1 ─────────────────────────────────────────────────────────────────────────

create table public.fit_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  -- The admin's sign-in that sent it. The request stays with the school when
  -- the admin account is later handed on: the new admin reads it too.
  asked_by uuid not null,
  -- Her staff row at the school; cleared if that row is removed, and what she
  -- asked stays with the school.
  staff_id uuid,
  words text not null,
  -- The screen's own id for this Send, so a second press writes nothing new.
  sent_key uuid not null,
  sent_at timestamptz not null default now(),
  -- Where it stands: with the team (sent; to_prepare, the team having asked
  -- Rahat to prepare the change), a question back to her, Rahat's change
  -- waiting for her Approve (ready), done, not now (every card declined,
  -- expired or failed), planned, not possible, or withdrawn by her.
  state text not null default 'sent',
  -- When its state last changed: a reading of a team's "prepare it" is keyed
  -- by it, so each answer gets one reading, and a request with the team is
  -- due the morning after it came to them.
  updated_at timestamptz not null default now(),
  -- How many times Rahat has read it.
  readings integer not null default 0,
  -- Rahat's latest reading: its run, the cards it proposed, the protective
  -- rule the request goes against, and its own words to her.
  run_id uuid,
  card_ids uuid[] not null default '{}',
  not_possible text,
  rahat_words text,
  read_at timestamptz,
  unique (id, school_id),
  unique (asked_by, sent_key),
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete set null (staff_id),
  foreign key (run_id, school_id) references public.rahat_runs (id, school_id) on delete set null (run_id),
  constraint fit_requests_state_check check (
    state in ('sent', 'to_prepare', 'question', 'ready', 'done', 'not_now', 'planned', 'not_possible', 'withdrawn')
  ),
  constraint fit_requests_words_check check (words = btrim(words) and char_length(words) between 1 and 2000),
  -- The three rules that protect people at every school (the plan, section
  -- 6): marks stay with their teacher until published (F-028, F-033); only
  -- parents edit their child's details and only parents and the medical room
  -- record health (F-001, F-003, F-025); and private items stay private
  -- (F-026, F-041).
  constraint fit_requests_rule_check check (
    not_possible is null or not_possible in ('unpublished_marks', 'child_details', 'private_items')
  ),
  constraint fit_requests_rahat_words_check check (rahat_words is null or char_length(rahat_words) between 1 and 4000),
  constraint fit_requests_cards_check check (cardinality(card_ids) <= 5 and array_position(card_ids, null) is null),
  constraint fit_requests_readings_check check (readings >= 0)
);
comment on table public.fit_requests is
  'Fit my school: a change the school''s admin asked Rahat for, in her own words (docs/fit-my-school.md; decision cards D-0010 to D-0012). Read by the school''s admin and by the Rahat team (team_fit_requests()), never by anyone else at the school. Written only by its functions: send_fit_request(), withdraw_fit_request(), answer_fit_question(), fit_request_read(), team_answer_fit_request() and the trigger that follows its cards. Its words never change.';

alter table public.fit_requests enable row level security;
create index fit_requests_school_idx on public.fit_requests (school_id, sent_at desc);
create index fit_requests_asked_by_idx on public.fit_requests (asked_by, school_id, sent_at desc);
create index fit_requests_state_idx on public.fit_requests (state, updated_at);
create index fit_requests_cards_idx on public.fit_requests using gin (card_ids);
create index fit_requests_run_idx on public.fit_requests (run_id) where run_id is not null;

grant select on public.fit_requests to authenticated;
create policy fit_requests_admin on public.fit_requests
  for select to authenticated
  using (public.is_admin(school_id));

-- §2 ─────────────────────────────────────────────────────────────────────────

create table public.fit_request_answers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  school_id uuid not null,
  -- The Rahat team, or the school's admin answering the team's question.
  side text not null,
  -- The team's: a question back, planned, not possible, or prepare (Rahat
  -- reads the request again with these words and proposes the change). The
  -- admin's: her answer to the question.
  kind text not null,
  words text not null,
  written_by uuid not null,
  written_at timestamptz not null default now(),
  foreign key (request_id, school_id) references public.fit_requests (id, school_id) on delete cascade,
  constraint fit_request_answers_side_check check (side in ('team', 'school')),
  constraint fit_request_answers_kind_check check (
    (side = 'team' and kind in ('question', 'planned', 'not_possible', 'prepare'))
    or (side = 'school' and kind = 'answer')
  ),
  constraint fit_request_answers_words_check check (words = btrim(words) and char_length(words) between 1 and 2000)
);
comment on table public.fit_request_answers is
  'The Rahat team''s answers to a Fit my school request and the admin''s answers to the team''s questions, oldest first (docs/fit-my-school.md). Read by the school''s admin; written only by team_answer_fit_request() and answer_fit_question(), and never changed or deleted.';

alter table public.fit_request_answers enable row level security;
create index fit_request_answers_request_idx on public.fit_request_answers (request_id, written_at);
create index fit_request_answers_school_idx on public.fit_request_answers (school_id);

grant select on public.fit_request_answers to authenticated;
create policy fit_request_answers_admin on public.fit_request_answers
  for select to authenticated
  using (public.is_admin(school_id));

-- §3 ─────────────────────────────────────────────────────────────────────────

create or replace function public.send_fit_request(p_school uuid, p_words text, p_key uuid)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_words text := btrim(coalesce(p_words, ''));
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_me is null or p_school is null or p_key is null or not public.is_admin(p_school) then
    raise exception 'only the school''s admin asks Rahat to fit the school'
      using errcode = 'insufficient_privilege', hint = 'fit_not_admin';
  end if;

  -- One person's Sends wait their turn: a second press of the same Send
  -- finds the row the first made, and Sends made at the same moment are
  -- counted one after another against the day's twenty.
  perform pg_advisory_xact_lock(hashtextextended('fit:' || v_me::text, 0));
  select r.id into v_id from public.fit_requests r where r.asked_by = v_me and r.sent_key = p_key;
  if found then
    return v_id;
  end if;

  if v_words = '' then
    raise exception 'a request has words' using errcode = 'check_violation', hint = 'fit_empty';
  end if;
  if char_length(v_words) > 2000 then
    raise exception 'a request is at most 2,000 characters' using errcode = 'check_violation', hint = 'fit_too_long';
  end if;
  if (
    select count(*) from public.fit_requests r
     where r.asked_by = v_me and r.school_id = p_school
       and (r.sent_at at time zone 'Asia/Kolkata')::date = v_today
  ) >= 20 then
    raise exception 'twenty requests a day is the most'
      using errcode = 'check_violation', hint = 'fit_too_many';
  end if;

  insert into public.fit_requests (school_id, asked_by, staff_id, words, sent_key)
  values (p_school, v_me, public.my_staff_id(p_school), v_words, p_key)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.send_fit_request(uuid, text, uuid) from public, anon, service_role;
grant execute on function public.send_fit_request(uuid, text, uuid) to authenticated;
comment on function public.send_fit_request(uuid, text, uuid) is
  'Fit my school: the school''s admin asks Rahat for a change in her own words, and gets the request''s id. A repeated call with the same key answers the first row''s id and writes nothing. Refuses anyone but the school''s admin today (42501, hint fit_not_admin), empty words (fit_empty), more than 2,000 characters (fit_too_long) and a twenty-first request from one person to one school on one India day (fit_too_many).';

create or replace function public.withdraw_fit_request(p_request uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_state text;
begin
  select r.school_id, r.state into v_school, v_state from public.fit_requests r where r.id = p_request for update;
  if not found or not public.is_admin(v_school) then
    raise exception 'only the school''s admin withdraws its requests'
      using errcode = 'insufficient_privilege', hint = 'fit_not_admin';
  end if;
  -- Only while it is still with the Rahat team; once answered, it has moved on.
  if v_state not in ('sent', 'to_prepare') then
    raise exception 'the request is no longer with the Rahat team'
      using errcode = 'check_violation', hint = 'fit_not_open';
  end if;
  update public.fit_requests set state = 'withdrawn', updated_at = now() where id = p_request;
end;
$$;
revoke execute on function public.withdraw_fit_request(uuid) from public, anon, service_role;
grant execute on function public.withdraw_fit_request(uuid) to authenticated;
comment on function public.withdraw_fit_request(uuid) is
  'Fit my school: the school''s admin takes back a request still with the Rahat team (Sent). Refuses anyone but the school''s admin (42501, hint fit_not_admin) and a request the team or Rahat has already answered (fit_not_open).';

create or replace function public.answer_fit_question(p_request uuid, p_words text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_state text;
  v_words text := btrim(coalesce(p_words, ''));
begin
  select r.school_id, r.state into v_school, v_state from public.fit_requests r where r.id = p_request for update;
  if not found or not public.is_admin(v_school) then
    raise exception 'only the school''s admin answers the Rahat team''s question'
      using errcode = 'insufficient_privilege', hint = 'fit_not_admin';
  end if;
  if v_state <> 'question' then
    raise exception 'the Rahat team has no question waiting on this request'
      using errcode = 'check_violation', hint = 'fit_not_open';
  end if;
  if v_words = '' then
    raise exception 'an answer has words' using errcode = 'check_violation', hint = 'fit_empty';
  end if;
  if char_length(v_words) > 2000 then
    raise exception 'an answer is at most 2,000 characters' using errcode = 'check_violation', hint = 'fit_too_long';
  end if;
  insert into public.fit_request_answers (request_id, school_id, side, kind, words, written_by)
  values (p_request, v_school, 'school', 'answer', v_words, (select auth.uid()));
  -- Back with the team, with her answer.
  update public.fit_requests set state = 'sent', updated_at = now() where id = p_request;
end;
$$;
revoke execute on function public.answer_fit_question(uuid, text) from public, anon, service_role;
grant execute on function public.answer_fit_question(uuid, text) to authenticated;
comment on function public.answer_fit_question(uuid, text) is
  'Fit my school: the school''s admin answers the Rahat team''s question on a request, which goes back to the team (Sent). Refuses anyone but the school''s admin (42501, hint fit_not_admin), a request with no question waiting (fit_not_open), and empty or overlong words (fit_empty, fit_too_long).';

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

-- §4 ─────────────────────────────────────────────────────────────────────────

create or replace function public.fit_requests_follow_their_cards()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The requests this card belongs to are locked first, in a statement of
  -- their own, so the next statement reads the other cards afresh: when two
  -- cards of one request are decided at the same moment, the second waits
  -- for the first and sees it decided.
  perform 1 from public.fit_requests r
   where r.card_ids @> array[new.id] and r.state = 'ready'
     for update;
  -- A request stays ready while any of its cards waits for her, or is
  -- approved and not yet carried out. Then it is done when a card's change
  -- was carried out, and "not now" when every card was declined, expired,
  -- was cancelled or failed.
  with settled as (
    select r.id,
           case
             when exists (
               select 1 from public.rahat_cards c
                where c.id = any (r.card_ids) and (c.status = 'waiting' or (c.status = 'approved' and c.outcome is null))
             ) then 'ready'
             when exists (
               select 1 from public.rahat_cards c
                where c.id = any (r.card_ids) and c.status = 'approved' and c.outcome = 'done'
             ) then 'done'
             else 'not_now'
           end as state
      from public.fit_requests r
     where r.card_ids @> array[new.id] and r.state = 'ready'
  )
  update public.fit_requests r
     set state = s.state, updated_at = now()
    from settled s
   where r.id = s.id and s.state <> 'ready';
  return null;
end;
$$;
revoke execute on function public.fit_requests_follow_their_cards() from public, anon, authenticated, service_role;
comment on function public.fit_requests_follow_their_cards() is
  'Fit my school: after a card changes, a ready request it belongs to stays ready while any of its cards waits or is approved and not yet carried out; then it becomes done when a card''s change was carried out, or not_now when every card was declined, expired, cancelled or failed. The request is locked before its cards are read, so cards decided at the same moment are counted one after another. Called only by its trigger on rahat_cards.';

create trigger fit_requests_follow_their_cards
  after update of status, outcome on public.rahat_cards
  for each row
  when (old.status is distinct from new.status or old.outcome is distinct from new.outcome)
  execute function public.fit_requests_follow_their_cards();

-- §5 ─────────────────────────────────────────────────────────────────────────

create or replace function public.team_fit_requests()
returns table (
  id uuid, school_id uuid, school_name text, school_slug text, asker_name text, words text,
  sent_at timestamptz, state text, updated_at timestamptz, readings integer, not_possible text,
  rahat_words text, cards jsonb, answers jsonb
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_rahat_team() then
    raise exception 'Fit my school''s requests are the Rahat team''s to read'
      using errcode = 'insufficient_privilege', hint = 'fit_team_only';
  end if;
  return query
    select r.id, r.school_id, s.name, s.slug,
           coalesce(nullif(btrim(st.full_name), ''), case when r.staff_id is null then 'An admin no longer at the school' else 'The admin' end),
           r.words, r.sent_at, r.state, r.updated_at, r.readings, r.not_possible, r.rahat_words,
           coalesce((
             select jsonb_agg(jsonb_build_object('title', c.title, 'status', c.status, 'outcome', c.outcome) order by c.created_at)
               from public.rahat_cards c where c.id = any (r.card_ids)
           ), '[]'::jsonb),
           coalesce((
             select jsonb_agg(jsonb_build_object('side', a.side, 'kind', a.kind, 'words', a.words, 'at', a.written_at) order by a.written_at, a.id)
               from public.fit_request_answers a where a.request_id = r.id
           ), '[]'::jsonb)
      from public.fit_requests r
      join public.schools s on s.id = r.school_id
      left join public.staff st on st.id = r.staff_id and st.school_id = r.school_id
     order by r.updated_at desc, r.id;
end;
$$;
revoke execute on function public.team_fit_requests() from public, anon, service_role;
grant execute on function public.team_fit_requests() to authenticated;
comment on function public.team_fit_requests() is
  'For the Rahat team: every school''s Fit my school requests, the latest change first, each with its school, who asked, where it stands, Rahat''s latest reading (its words, the protective rule, its cards'' titles and states) and every answer so far. Refuses anyone not on the team today (42501, hint fit_team_only) before anything is read.';

create or replace function public.team_answer_fit_request(p_request uuid, p_kind text, p_words text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_state text;
  v_words text := btrim(coalesce(p_words, ''));
begin
  if not public.is_rahat_team() then
    raise exception 'only the Rahat team answers Fit my school''s requests'
      using errcode = 'insufficient_privilege', hint = 'fit_team_only';
  end if;
  select r.school_id, r.state into v_school, v_state from public.fit_requests r where r.id = p_request for update;
  if not found then
    raise exception 'no such request' using errcode = 'no_data_found', hint = 'fit_no_request';
  end if;
  if p_kind is null or p_kind not in ('question', 'planned', 'not_possible', 'prepare') then
    raise exception 'no such answer' using errcode = 'check_violation', hint = 'fit_kind';
  end if;
  -- The team answers a request with it, or one it planned; never one Rahat
  -- or the admin has already settled, or one waiting for her answer.
  if v_state not in ('sent', 'to_prepare', 'planned') then
    raise exception 'the request is not with the Rahat team'
      using errcode = 'check_violation', hint = 'fit_not_open';
  end if;
  if v_words = '' then
    raise exception 'an answer has words' using errcode = 'check_violation', hint = 'fit_empty';
  end if;
  if char_length(v_words) > 2000 then
    raise exception 'an answer is at most 2,000 characters' using errcode = 'check_violation', hint = 'fit_too_long';
  end if;
  insert into public.fit_request_answers (request_id, school_id, side, kind, words, written_by)
  values (p_request, v_school, 'team', p_kind, v_words, (select auth.uid()));
  -- No setting changes here: "prepare" only asks Rahat to read the request
  -- again, under the admin's own sign-in, and propose what she approves.
  update public.fit_requests
     set state = case p_kind when 'prepare' then 'to_prepare' else p_kind end, updated_at = now()
   where id = p_request;
end;
$$;
revoke execute on function public.team_answer_fit_request(uuid, text, text) from public, anon, service_role;
grant execute on function public.team_answer_fit_request(uuid, text, text) to authenticated;
comment on function public.team_answer_fit_request(uuid, text, text) is
  'For the Rahat team: answers a Fit my school request with a question back to the admin, planned, not possible, or prepare (Rahat reads it again with these words, under the admin''s own sign-in, and proposes the change as cards she approves). Never changes a school''s setting. Refuses anyone not on the team today (42501, hint fit_team_only), an unknown request (fit_no_request) or answer (fit_kind), a request not with the team (fit_not_open), and empty or overlong words (fit_empty, fit_too_long).';

-- §6 ─────────────────────────────────────────────────────────────────────────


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
    '/', '/your-class', '/classes', '/students', '/staff', '/marks', '/remarks', '/notices', '/messages',
    '/calendar', '/workspace', '/cover', '/timetable', '/leave', '/rules', '/admissions', '/salaries', '/fees', '/admin', '/fit', '/chats', '/memory', '/pay', '/feedback', '/me'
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
