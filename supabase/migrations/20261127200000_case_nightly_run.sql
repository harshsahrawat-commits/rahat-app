-- Capability 6, A6 part 1: the nightly run (docs/adapting-plan.md, sections
-- 5.3 and 7; the plan's database change 2).
--
-- Each evening of a school's onboarding, Rahat's server reads every case
-- that has something new, sends the nights as one Message Batch and keeps
-- each case's night exactly as it was sent, because the model's answer names
-- the case's rows by short names that only that copy can turn back into rows.
-- In the early morning it reads what came back, asks again directly whatever
-- did not, and saves each night into the case in one go: the brief for the
-- owner, the new findings, the sorting, the contradictions, the questions
-- answered or withdrawn, and tomorrow's questions.
--
-- A1 left the server no right on the case file and said that the nightly run
-- would add exactly what it needs. It is this: one table of its own
-- (case_night_runs), two readers and one saver, run only as the service
-- role, and the pg_cron job that calls the night's address. The Rahat team
-- still holds no right on any table; it reads the nights' progress through
-- case_night_status(), which asks is_rahat_team() first, like A1's
-- functions. Nothing here is reachable by a school's staff or parents.

-- ─── §1 each case's night as it was sent ────────────────────────────────────

create table public.case_night_runs (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- The evening the night belongs to, in India's time.
  night_on date not null,
  -- The case as the night read it (lib/adapting/night.ts, NightCase), kept so
  -- the answer's short names can be turned back into the case's rows.
  night jsonb not null,
  sent_at timestamptz not null default now(),
  -- The Message Batch it went in. Null while the night is kept but not yet
  -- in a batch: it is kept before it is sent, so a night the table refuses is
  -- never sent and paid for, and one whose batch could not be sent goes in a
  -- later call's batch (from 5 AM it is asked directly).
  batch_id text,
  state text not null default 'sent',
  -- Why it is to be asked again, or why it failed, as one word.
  reason text,
  -- How many direct calls were started for it.
  attempts smallint not null default 0,
  model text,
  input_tokens integer,
  output_tokens integer,
  -- True when the answer came from the batch, at half the price.
  in_batch boolean,
  night_id uuid,
  ended_at timestamptz,
  unique (case_id, night_on),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (night_id, case_id) references public.case_nights (id, case_id),
  constraint case_night_runs_night_check check (jsonb_typeof(night) = 'object' and octet_length(night::text) <= 8388608),
  constraint case_night_runs_batch_check check (batch_id is null or batch_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  constraint case_night_runs_state_check check (state in ('sent', 'to_ask', 'saved', 'failed')),
  constraint case_night_runs_reason_check check (reason is null or reason ~ '^[a-z_]{1,40}$'),
  constraint case_night_runs_saved_check check ((state = 'saved') = (night_id is not null)),
  constraint case_night_runs_ended_check check ((state in ('saved', 'failed')) = (ended_at is not null)),
  constraint case_night_runs_attempts_check check (attempts between 0 and 10),
  constraint case_night_runs_model_check check (model is null or char_length(model) between 1 and 100),
  constraint case_night_runs_tokens_check check (
    (input_tokens is null or input_tokens >= 0) and (output_tokens is null or output_tokens >= 0)
  )
);
comment on table public.case_night_runs is
  'The nightly run''s own record (docs/adapting-plan.md, section 5.3): one row for each case on each night it was sent, with the case as the night read it, the batch it went in, where it stands (sent, to be asked again directly, saved into the case, or failed, with why) and what it cost. Written only by Rahat''s server; the Rahat team reads its progress through case_night_status().';
alter table public.case_night_runs enable row level security;
create index case_night_runs_open_idx on public.case_night_runs (night_on, state) where state in ('sent', 'to_ask');
create index case_night_runs_case_idx on public.case_night_runs (case_id, school_id);

-- The server adds a night and moves it along; the case, the night as read
-- and the saved night are never changed by hand (only case_night_save()
-- fills night_id, as its owner). The batch is written once the night that
-- was kept has gone in one.
revoke all on public.case_night_runs from anon, authenticated, service_role;
grant select, insert on public.case_night_runs to service_role;
grant update (batch_id, state, reason, attempts, model, input_tokens, output_tokens, in_batch, ended_at)
  on public.case_night_runs to service_role;

-- A question the night asks may carry why the owner should look at it
-- closely before it goes (NextQuestion.unsure in lib/adapting/night.ts).
alter table public.case_questions add column unsure text;
alter table public.case_questions add constraint case_questions_unsure_check
  check (unsure is null or (unsure = btrim(unsure) and char_length(unsure) between 1 and 1000));
comment on column public.case_questions.unsure is
  'Why the owner should look at the question closely before it is sent, in plain words, as the night wrote it; null when nothing stood out.';

comment on table public.case_nights is
  'Each night''s notes on a case (docs/adapting-plan.md, section 5.3): one row for a night, with the brief Rahat leaves the owner for the morning and what the night''s thinking used. The record of the run itself is case_night_runs. Read and written only through the Rahat team''s functions and, for the nightly run, case_night_save().';

-- ─── §2 reading the cases ───────────────────────────────────────────────────

-- Every case, with its school's name and when the last night saved into it
-- was sent: what arrived after that is new tonight.
create or replace function public.case_night_cases()
returns table (case_id uuid, school_id uuid, school_name text, since timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.school_id, s.name,
         (select max(r.sent_at) from public.case_night_runs r where r.case_id = c.id and r.state = 'saved')
    from public.onboarding_cases c
    join public.schools s on s.id = c.school_id
   order by c.added_at, c.id;
$$;
revoke execute on function public.case_night_cases() from public, anon, authenticated;
grant execute on function public.case_night_cases() to service_role;
comment on function public.case_night_cases() is
  'For the nightly run only: every case, its school and the school''s name, and when the last night saved into it was sent (null before the first).';

-- One case as the night reads it: the people and sources not marked
-- removed, the findings not struck, every question and the contradictions
-- nobody has chosen between yet, and the moment the database read them. The
-- server leaves out what a removed person said and what rests on a removed
-- source (lib/adapting/night-run.ts), and marks new what was added since the
-- last saved night was read: a source added since, or a finding no night has
-- sorted yet (a document the team had Rahat read since).
create or replace function public.case_night_read(p_case uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'read_at', now(),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.full_name, 'role', p.role, 'stopped', p.stopped_at is not null
             ) order by p.added_at, p.id)
        from public.case_people p
       where p.case_id = p_case and p.removed_at is null
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'kind', s.kind, 'person_id', s.person_id, 'received_at', s.received_at, 'added_at', s.added_at,
               'title', s.title,
               'body', case when s.kind in ('email_answer', 'owner_note') then s.body end,
               'replies_to', coalesce((
                 select jsonb_agg(r.question_id order by r.added_at, r.question_id)
                   from public.case_source_replies r
                  where r.source_id = s.id
               ), '[]'::jsonb)
             ) order by s.received_at, s.id)
        from public.case_sources s
       where s.case_id = p_case and s.removed_at is null
    ), '[]'::jsonb),
    'findings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', f.id, 'source_id', f.source_id, 'sentence', f.sentence, 'kind', f.kind, 'page', f.page,
               'outcome', f.outcome, 'place', f.place, 'same_as', f.same_as, 'added_at', f.added_at,
               'night_id', f.night_id
             ) order by f.added_at, f.id)
        from public.case_findings f
       where f.case_id = p_case and f.struck_at is null
    ), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'person_id', q.person_id, 'body', q.body, 'sent_at', q.sent_at,
               'answered', q.answered_by_source_id is not null, 'withdrawn', q.withdrawn_at is not null
             ) order by q.added_at, q.id)
        from public.case_questions q
       where q.case_id = p_case
    ), '[]'::jsonb),
    'contradictions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'about', c.what,
               'finding_ids', coalesce((
                 select jsonb_agg(l.finding_id order by l.finding_id)
                   from public.case_contradiction_findings l
                  where l.contradiction_id = c.id
               ), '[]'::jsonb)
             ) order by c.added_at, c.id)
        from public.case_contradictions c
       where c.case_id = p_case and c.chosen_at is null
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.case_night_read(uuid) from public, anon, authenticated;
grant execute on function public.case_night_read(uuid) to service_role;
comment on function public.case_night_read(uuid) is
  'For the nightly run only: one case''s people and sources not marked removed, its findings not struck, its questions and its open contradictions, as one object of lists, with the moment it was read (read_at).';

-- ─── §3 saving a night ──────────────────────────────────────────────────────

-- One finding the night names: a finding of the case by its id, or one of
-- tonight's new findings by its place in the list (null when that one was
-- not kept). Anything else, a finding of another case, or one struck, is
-- null.
create or replace function public.case_night_ref(p_ref jsonb, p_new uuid[], p_case uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_index integer;
begin
  if p_ref is null or jsonb_typeof(p_ref) <> 'object' then
    return null;
  end if;
  if p_ref ? 'new' then
    if jsonb_typeof(p_ref -> 'new') <> 'number' then
      return null;
    end if;
    v_index := (p_ref ->> 'new')::integer;
    if v_index < 0 or v_index >= coalesce(cardinality(p_new), 0) then
      return null;
    end if;
    return p_new[v_index + 1];
  end if;
  if jsonb_typeof(p_ref -> 'id') <> 'string' or (p_ref ->> 'id') !~ '^[0-9a-f-]{36}$' then
    return null;
  end if;
  -- A finding struck since the night was sent is in nothing from here on, and
  -- nor is one whose source, or the person who gave it, was removed since.
  return (
    select f.id from public.case_findings f
      join public.case_sources s on s.id = f.source_id
     where f.id = (p_ref ->> 'id')::uuid and f.case_id = p_case and f.struck_at is null
       and s.removed_at is null
       and (s.person_id is null or exists (
             select 1 from public.case_people p
              where p.id = s.person_id and p.case_id = p_case and p.removed_at is null))
  );
end;
$$;
revoke execute on function public.case_night_ref(jsonb, uuid[], uuid) from public, anon, authenticated, service_role;
comment on function public.case_night_ref(jsonb, uuid[], uuid) is
  'Inside case_night_save() only: the finding a night names, {"id": a finding of the case not struck, from a source and person still in it} or {"new": its place among tonight''s new findings}, or null. No grant to anyone.';

-- Saves one night into its case in one go, and marks the night saved. What
-- changed in the case since the night was sent is respected: a source marked
-- removed, or one given by a person marked removed, gives no finding, answers
-- nothing and has no finding sorted or linked; a person marked removed, or
-- who said stop, is asked nothing; a struck finding, or a gap the owner has
-- already answered, is not sorted again; a question already answered or
-- withdrawn stays as it is; a finding of another case is never named. The
-- server has already checked the answer against the night as it was sent
-- (checkNight in lib/adapting/night.ts) and clipped every text to the case's
-- limits, so anything the case still refuses fails the whole night, which
-- the server then records as failed.
create or replace function public.case_night_save(
  p_run uuid, p_brief jsonb, p_thought jsonb, p_model text, p_input integer, p_output integer, p_in_batch boolean
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_run public.case_night_runs;
  v_night uuid;
  v_new uuid[] := '{}';
  v_item jsonb;
  v_at integer;
  v_id uuid;
  v_target uuid;
  v_ids uuid[];
  v_email text;
begin
  select * into v_run from public.case_night_runs r where r.id = p_run for update;
  if not found then
    raise exception 'there is no such night'
      using errcode = 'no_data_found', hint = 'case_night_none';
  end if;
  if v_run.state not in ('sent', 'to_ask') then
    raise exception 'this night has already ended'
      using errcode = 'check_violation', hint = 'case_night_ended';
  end if;

  insert into public.case_nights (case_id, school_id, night_on, brief, model, input_tokens, output_tokens)
  values (v_run.case_id, v_run.school_id, v_run.night_on, p_brief, p_model, p_input, p_output)
  returning id into v_night;

  -- Tonight's new findings, in order; a place keeps null for one not kept,
  -- so {"new": n} still names the n-th. A finding is kept only while its
  -- source, and the person who gave it, are still in the case: someone
  -- removed after the night read the case is in nothing it saves.
  for v_item in
    select e.value from jsonb_array_elements(coalesce(p_thought -> 'new_findings', '[]'::jsonb)) with ordinality e(value, n) order by e.n
  loop
    v_id := null;
    if exists (
      select 1 from public.case_sources s
       where s.id = (v_item ->> 'source_id')::uuid and s.case_id = v_run.case_id and s.removed_at is null
         and (s.person_id is null or exists (
               select 1 from public.case_people p
                where p.id = s.person_id and p.case_id = v_run.case_id and p.removed_at is null))
    ) then
      insert into public.case_findings (
        case_id, school_id, source_id, kind, sentence, words, unsure, outcome, place, gap_why, night_id
      ) values (
        v_run.case_id, v_run.school_id, (v_item ->> 'source_id')::uuid, v_item ->> 'kind', v_item ->> 'sentence',
        coalesce(v_item ->> 'words', ''), v_item ->> 'unsure', v_item ->> 'outcome', v_item ->> 'place',
        v_item ->> 'gap_why', v_night
      ) returning id into v_id;
    end if;
    v_new := array_append(v_new, v_id);
  end loop;

  -- What each new finding says the same as, once all of them have ids.
  for v_item, v_at in
    select e.value, e.n from jsonb_array_elements(coalesce(p_thought -> 'new_findings', '[]'::jsonb)) with ordinality e(value, n)
  loop
    if v_new[v_at] is not null then
      v_target := public.case_night_ref(v_item -> 'same_as', v_new, v_run.case_id);
      if v_target is not null and v_target <> v_new[v_at] then
        update public.case_findings set same_as = v_target where id = v_new[v_at];
      end if;
    end if;
  end loop;

  -- The findings the case already held, sorted tonight: each then names this
  -- night as the one that sorted it.
  for v_item in select e.value from jsonb_array_elements(coalesce(p_thought -> 'sorted', '[]'::jsonb)) e(value) loop
    v_target := public.case_night_ref(v_item -> 'same_as', v_new, v_run.case_id);
    update public.case_findings f
       set outcome = v_item ->> 'outcome',
           place = v_item ->> 'place',
           gap_why = v_item ->> 'gap_why',
           same_as = case when v_target is distinct from f.id then v_target end,
           night_id = v_night
     where f.id = (v_item ->> 'finding_id')::uuid
       and f.case_id = v_run.case_id
       and f.struck_at is null
       and f.owner_answer is null
       and exists (
         select 1 from public.case_sources s
          where s.id = f.source_id and s.removed_at is null
            and (s.person_id is null or exists (
                  select 1 from public.case_people p
                   where p.id = s.person_id and p.case_id = v_run.case_id and p.removed_at is null))
       );
  end loop;

  -- Contradictions: two findings or more, from two sources or more.
  for v_item in select e.value from jsonb_array_elements(coalesce(p_thought -> 'contradictions', '[]'::jsonb)) e(value) loop
    select coalesce(array_agg(distinct t.id), '{}') into v_ids
      from (
        select public.case_night_ref(r.value, v_new, v_run.case_id) as id
          from jsonb_array_elements(coalesce(v_item -> 'findings', '[]'::jsonb)) r(value)
      ) t
     where t.id is not null;
    if cardinality(v_ids) >= 2
       and (select count(distinct f.source_id) from public.case_findings f where f.id = any(v_ids)) >= 2 then
      insert into public.case_contradictions (case_id, school_id, what, night_id)
      values (v_run.case_id, v_run.school_id, v_item ->> 'about', v_night)
      returning id into v_id;
      insert into public.case_contradiction_findings (contradiction_id, finding_id, case_id, school_id)
      select v_id, x, v_run.case_id, v_run.school_id from unnest(v_ids) x;
    end if;
  end loop;

  -- Questions tonight's answers and notes answered: by the reply of the
  -- person asked, or by the owner's note, still in the case, from someone
  -- still in the case.
  update public.case_questions q
     set answered_by_source_id = a.source_id
    from (
      select distinct on (e.value ->> 'question_id')
             (e.value ->> 'question_id')::uuid as question_id, (e.value ->> 'source_id')::uuid as source_id
        from jsonb_array_elements(coalesce(p_thought -> 'answered', '[]'::jsonb)) e(value)
    ) a
   where q.id = a.question_id
     and q.case_id = v_run.case_id
     and q.answered_by_source_id is null
     and q.withdrawn_at is null
     and exists (
       select 1 from public.case_sources s
        where s.id = a.source_id and s.case_id = v_run.case_id and s.removed_at is null
          and (s.kind = 'owner_note' or (s.kind = 'email_answer' and s.person_id = q.person_id))
          and (s.person_id is null or exists (
                select 1 from public.case_people p
                 where p.id = s.person_id and p.case_id = v_run.case_id and p.removed_at is null))
     );

  -- Questions no longer worth asking.
  update public.case_questions q
     set withdrawn_at = now(), withdrawn_why = w.why
    from (
      select distinct on (e.value ->> 'question_id')
             (e.value ->> 'question_id')::uuid as question_id, e.value ->> 'why' as why
        from jsonb_array_elements(coalesce(p_thought -> 'withdrawn', '[]'::jsonb)) e(value)
    ) w
   where q.id = w.question_id
     and q.case_id = v_run.case_id
     and q.withdrawn_at is null
     and q.answered_by_source_id is null;

  -- Tomorrow's questions, each to a chosen person still in the case who has
  -- not said stop: by email when the case has their address, otherwise for
  -- the owner to ask in person.
  for v_item in select e.value from jsonb_array_elements(coalesce(p_thought -> 'questions', '[]'::jsonb)) e(value) loop
    select p.email into v_email
      from public.case_people p
     where p.id = (v_item ->> 'person_id')::uuid and p.case_id = v_run.case_id
       and p.removed_at is null and p.stopped_at is null;
    if found then
      insert into public.case_questions (case_id, school_id, person_id, body, why, unsure, via, night_id)
      values (
        v_run.case_id, v_run.school_id, (v_item ->> 'person_id')::uuid, v_item ->> 'body', v_item ->> 'why',
        v_item ->> 'unsure', case when v_email is null then 'in_person' else 'email' end, v_night
      ) returning id into v_id;
      insert into public.case_question_findings (question_id, finding_id, case_id, school_id)
      select distinct v_id, t.id, v_run.case_id, v_run.school_id
        from (
          select public.case_night_ref(r.value, v_new, v_run.case_id) as id
            from jsonb_array_elements(coalesce(v_item -> 'about', '[]'::jsonb)) r(value)
        ) t
       where t.id is not null;
    end if;
  end loop;

  update public.case_night_runs
     set state = 'saved', reason = null, night_id = v_night, ended_at = now(),
         model = p_model, input_tokens = p_input, output_tokens = p_output, in_batch = p_in_batch
   where id = p_run;
  return v_night;
end;
$$;
revoke execute on function public.case_night_save(uuid, jsonb, jsonb, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.case_night_save(uuid, jsonb, jsonb, text, integer, integer, boolean) to service_role;
comment on function public.case_night_save(uuid, jsonb, jsonb, text, integer, integer, boolean) is
  'For the nightly run only: saves one night into its case in one go (the brief, new findings, the sorting, contradictions, questions answered and withdrawn, tomorrow''s questions) and marks the night saved. Respects what changed in the case since the night was sent. Refuses a night that has already ended (hint case_night_ended).';

-- ─── §4 the night's progress, for the Rahat team ────────────────────────────

create or replace function public.case_night_status(p_case uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.case_team_only('case_nights', 'read');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'night_on', r.night_on, 'sent_at', r.sent_at, 'state', r.state, 'reason', r.reason,
             'attempts', r.attempts, 'in_batch', r.in_batch, 'model', r.model, 'input_tokens', r.input_tokens,
             'output_tokens', r.output_tokens, 'night_id', r.night_id, 'ended_at', r.ended_at
           ) order by r.night_on desc, r.id)
      from public.case_night_runs r
     where r.case_id = p_case
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.case_night_status(uuid) from public, anon;
grant execute on function public.case_night_status(uuid) to authenticated;
comment on function public.case_night_status(uuid) is
  'For the Rahat team: each night of one case, newest first, with where it stands and what it cost, but not the case as the night read it. Refuses anyone else (42501) before anything is read.';

-- ─── §5 the call ────────────────────────────────────────────────────────────

-- Every quarter of an hour from 8 PM to 9 AM in India, while any case exists,
-- posts to the clock's address followed by /night, with the clock's secret.
-- The night's own route decides what is due (lib/adapting/night-run.ts). It
-- waits five and a half minutes, longer than the route may run (five).
create or replace function public.case_night_call() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
  v_now time := (now() at time zone 'Asia/Kolkata')::time;
begin
  if v_now >= time '09:00' and v_now < time '20:00' then
    return null;
  end if;
  if not exists (select 1 from public.onboarding_cases) then
    return null;
  end if;
  select ds.decrypted_secret into v_url from vault.decrypted_secrets ds where ds.name = 'rahat_clock_url';
  select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'rahat_clock_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/night',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 330000
  );
end;
$$;
revoke execute on function public.case_night_call() from public, anon, authenticated, service_role;
comment on function public.case_night_call() is
  'Rahat''s nightly run: from 8 PM to 9 AM in India, while any case exists, posts to Vault''s rahat_clock_url followed by /night, with Vault''s rahat_clock_secret as its bearer token. Called every fifteen minutes by the pg_cron job rahat-night.';

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rahat-night', '*/15 * * * *', 'select public.case_night_call()');
  end if;
end;
$$;
