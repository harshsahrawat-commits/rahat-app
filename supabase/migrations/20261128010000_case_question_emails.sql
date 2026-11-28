-- Capability 6, A9: Rahat emails the morning's questions, and the places
-- the replies land (docs/adapting-plan.md, section 5.4; the plan's database
-- change 3).
--
-- Each morning the Rahat team approves the questions the night wrote and
-- sends them: one email to each chosen person, from Rahat's own address, a
-- few questions at a time, with a reply address of its own so the reply can
-- be matched to its case, its person and its questions. This migration holds
-- what that needs, and what reading a reply (A10, which has no migration of
-- its own) needs from the database:
--
--   §1 case_emails: each email of questions, written down before it is sent
--      (so one the table refuses is never sent) and marked sent or failed
--      once; its reply address's token. case_email_questions: the questions
--      it carries, each the person's own, approved, still to ask, and at most
--      three to an email. When the email is marked sent, its questions are.
--      Both are case tables like A1's: no grants, read and written by the
--      Rahat team through case_rows(), case_add() and case_change().
--   §2 case_mail_received: every email that comes back, kept once by the
--      provider's id (a webhook delivered twice is one email), either matched
--      to the email it replies to or kept apart as unknown: a reply from an
--      address Rahat does not know never enters a case by itself. No grants.
--   §3 the four functions the reply reader runs as the service role, and
--      the one the team reads the unknown replies through.
--
-- Nothing here is reachable by a school's staff or parents, the admin and
-- the principal included (the owner's decisions 8 and 18).

set lock_timeout = '10s';

-- ─── §1 the emails of questions ─────────────────────────────────────────────

create table public.case_emails (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  school_id uuid not null,
  -- Whom it went to: one of the chosen people, at the address the team gave.
  person_id uuid not null,
  to_address text not null,
  -- The reply address is reply+<token>@<Rahat's receiving domain>: the token
  -- alone tells the reply reader which email a reply answers.
  reply_token text not null default replace(gen_random_uuid()::text, '-', ''),
  -- The first email to this person opens with Rahat's introduction, which
  -- names who at the school asked Rahat to learn (lib/adapting/question-email.ts).
  first boolean not null,
  asked_by text,
  subject text not null,
  body text not null,
  -- Sent, with the provider's id for it; or failed, with why in one word.
  -- Never both. A failed email's questions stay to be sent in another.
  sent_at timestamptz,
  provider_id text,
  failed_at timestamptz,
  failed_why text,
  added_at timestamptz not null default now(),
  added_by uuid references auth.users(id) on delete set null,
  unique (id, case_id),
  unique (reply_token),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (person_id, case_id) references public.case_people (id, case_id),
  constraint case_emails_to_check check (to_address = lower(btrim(to_address)) and to_address ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(to_address) <= 320),
  constraint case_emails_token_check check (reply_token ~ '^[0-9a-f]{32}$'),
  constraint case_emails_asked_by_check check (
    (asked_by is null or (asked_by = btrim(asked_by) and char_length(asked_by) between 1 and 300))
    and (not first or asked_by is not null)
  ),
  constraint case_emails_subject_check check (subject = btrim(subject) and char_length(subject) between 1 and 300),
  constraint case_emails_body_check check (char_length(body) between 1 and 20000),
  constraint case_emails_outcome_check check (sent_at is null or failed_at is null),
  constraint case_emails_provider_check check (provider_id is null or (sent_at is not null and provider_id ~ '^[A-Za-z0-9_.:-]{1,200}$')),
  constraint case_emails_failed_check check ((failed_at is null) = (failed_why is null) and (failed_why is null or failed_why ~ '^[a-z_]{1,40}$'))
);
comment on table public.case_emails is
  'Each email of questions Rahat sent to one of a case''s chosen people (docs/adapting-plan.md, section 5.4): to whom, at which address, its words as sent, the token of its reply address, and whether it was sent (with the provider''s id) or failed (with why). Written down before it is sent, marked once. Read and written only through the Rahat team''s functions; the reply reader finds it by its token (case_mail_reply_to()).';
alter table public.case_emails enable row level security;
create index case_emails_case_idx on public.case_emails (case_id, school_id);
create index case_emails_person_idx on public.case_emails (person_id);
create trigger case_emails_guard before insert or update on public.case_emails
  for each row execute function public.case_row_guard(
    'fixed:person_id', 'fixed:to_address', 'fixed:reply_token', 'fixed:first', 'fixed:asked_by',
    'fixed:subject', 'fixed:body', 'once:sent_at', 'once:provider_id', 'once:failed_at', 'once:failed_why'
  );

-- An email is written down before it is sent, so it starts with no outcome;
-- it goes only to someone still on the case who has not said stop; and only
-- a person's first email opens with Rahat's introduction, which comes before
-- any other.
create or replace function public.case_emails_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_person public.case_people%rowtype;
begin
  if new.sent_at is not null or new.provider_id is not null or new.failed_at is not null or new.failed_why is not null then
    raise exception 'an email of questions is written down before it is sent'
      using errcode = 'check_violation', hint = 'case_email_not_yet';
  end if;
  select * into v_person from public.case_people p where p.id = new.person_id and p.case_id = new.case_id for share;
  if v_person.id is null then
    return new; -- the foreign key refuses it
  end if;
  if v_person.removed_at is not null or v_person.stopped_at is not null then
    raise exception 'Rahat writes only to someone still on the case who has not said stop'
      using errcode = 'check_violation', hint = 'case_email_person_stopped';
  end if;
  -- A first email that failed never reached the person: another may be first.
  if new.first and exists (select 1 from public.case_emails e where e.person_id = new.person_id and e.first and e.failed_at is null) then
    raise exception 'a person is introduced to Rahat once'
      using errcode = 'check_violation', hint = 'case_email_first_again';
  end if;
  if not new.first and not exists (select 1 from public.case_emails e where e.person_id = new.person_id and e.first and e.failed_at is null) then
    raise exception 'a person''s first email opens with Rahat''s introduction'
      using errcode = 'check_violation', hint = 'case_email_first_missing';
  end if;
  return new;
end;
$$;
revoke execute on function public.case_emails_check() from public, anon, authenticated, service_role;
comment on function public.case_emails_check() is
  'Refuses an email of questions added with an outcome already set (hint case_email_not_yet), to someone taken off the case or who said stop (hint case_email_person_stopped), a second first email to one person while an earlier one has not failed (hint case_email_first_again), and a later email before a first one (hint case_email_first_missing). Fired only by the trigger on case_emails.';
create trigger case_emails_check before insert on public.case_emails
  for each row execute function public.case_emails_check();

create table public.case_email_questions (
  email_id uuid not null,
  question_id uuid not null,
  case_id uuid not null,
  school_id uuid not null,
  -- The question's approval when it was put in, copied by the trigger: its
  -- words can change only with a new approval, so an email marked sent can
  -- tell that it still asks what it says.
  approved_at timestamptz,
  added_at timestamptz not null default now(),
  primary key (email_id, question_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (email_id, case_id) references public.case_emails (id, case_id),
  foreign key (question_id, case_id) references public.case_questions (id, case_id)
);
comment on table public.case_email_questions is
  'The questions an email of questions carries: each the person''s own, to be asked by email, approved by the Rahat team, not yet sent, answered or withdrawn, and at most three to an email (a few at a time, never a long form). A record: read and added only through the Rahat team''s functions, never changed.';
alter table public.case_email_questions enable row level security;
create index case_email_questions_question_idx on public.case_email_questions (question_id);
create index case_email_questions_case_idx on public.case_email_questions (case_id, school_id);

-- A question goes in an email only while the email is still to be sent, and
-- only one that may be sent in it.
create or replace function public.case_email_question_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_email public.case_emails%rowtype;
  v_question public.case_questions%rowtype;
begin
  select * into v_email from public.case_emails e where e.id = new.email_id and e.case_id = new.case_id for update;
  select * into v_question from public.case_questions q where q.id = new.question_id and q.case_id = new.case_id for update;
  if v_email.id is null or v_question.id is null then
    return new; -- the foreign keys refuse it
  end if;
  if v_email.sent_at is not null or v_email.failed_at is not null then
    raise exception 'an email carries only the questions put in it before it was sent'
      using errcode = 'check_violation', hint = 'case_email_closed';
  end if;
  if v_question.person_id <> v_email.person_id or v_question.via <> 'email'
     or v_question.approved_at is null or v_question.sent_at is not null
     or v_question.withdrawn_at is not null or v_question.answered_by_source_id is not null then
    raise exception 'an email carries the person''s own approved questions still to ask by email'
      using errcode = 'check_violation', hint = 'case_email_question';
  end if;
  if exists (
    select 1 from public.case_email_questions l join public.case_emails e on e.id = l.email_id
     where l.question_id = new.question_id and e.sent_at is null and e.failed_at is null
  ) then
    raise exception 'a question waits in one email at a time'
      using errcode = 'check_violation', hint = 'case_email_question_taken';
  end if;
  if exists (select 1 from public.case_people p where p.id = v_email.person_id and (p.removed_at is not null or p.stopped_at is not null)) then
    raise exception 'Rahat writes only to someone still on the case who has not said stop'
      using errcode = 'check_violation', hint = 'case_email_person_stopped';
  end if;
  if (select count(*) from public.case_email_questions l where l.email_id = new.email_id) >= 3 then
    raise exception 'an email carries a few questions, never more than three'
      using errcode = 'check_violation', hint = 'case_email_full';
  end if;
  new.approved_at := v_question.approved_at;
  return new;
end;
$$;
revoke execute on function public.case_email_question_check() from public, anon, authenticated, service_role;
comment on function public.case_email_question_check() is
  'Refuses a question in an email already sent or failed (hint case_email_closed), one that is not the person''s own approved question still to ask by email (hint case_email_question), one already waiting in another email (hint case_email_question_taken), any question for someone taken off the case or who said stop (hint case_email_person_stopped), and a fourth question in one email (hint case_email_full). Fired only by the trigger on case_email_questions.';
create trigger case_email_questions_check before insert on public.case_email_questions
  for each row execute function public.case_email_question_check();

-- An email marked sent marks its questions sent at the same moment. An
-- email marked sent with no question in it is refused: it asked nothing.
create or replace function public.case_emails_sent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.case_email_questions l where l.email_id = new.id) then
    raise exception 'an email of questions carries at least one question'
      using errcode = 'check_violation', hint = 'case_email_empty';
  end if;
  -- A question waiting in an email cannot be changed by the team
  -- (case_question_in_email_check()), so this holds already; it is checked
  -- again because an email marked sent must ask exactly what it says. Who
  -- the person is was checked when the email was written: by the time it is
  -- marked sent it has gone, so a stop said since is kept for the next one.
  if exists (
    select 1 from public.case_email_questions l join public.case_questions q on q.id = l.question_id
     where l.email_id = new.id
       and (q.approved_at is distinct from l.approved_at or q.sent_at is not null or q.withdrawn_at is not null)
  ) then
    raise exception 'a question in this email changed after it was put in'
      using errcode = 'check_violation', hint = 'case_email_question_changed';
  end if;
  update public.case_questions q set sent_at = new.sent_at
    from public.case_email_questions l
   where l.email_id = new.id and q.id = l.question_id and q.sent_at is null;
  return null;
end;
$$;
revoke execute on function public.case_emails_sent() from public, anon, authenticated, service_role;
comment on function public.case_emails_sent() is
  'When an email of questions is marked sent, marks each of its questions sent at the same moment; refuses an email with no question in it (hint case_email_empty), and one with a question that was approved again, withdrawn or sent since it was put in (hint case_email_question_changed). Fired only by the trigger on case_emails.';
create trigger case_emails_sent after update of sent_at on public.case_emails
  for each row when (old.sent_at is null and new.sent_at is not null)
  execute function public.case_emails_sent();

-- While a question waits in an email not yet sent or failed, the team cannot
-- change what the email says of it: its words, the way it is asked, its
-- approval, or withdraw it. Once the email is sent or failed, the question's
-- own rules hold again. What the nightly run marks (an answer) is not held.
create or replace function public.case_question_in_email_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.body is distinct from old.body or new.via is distinct from old.via
      or new.approved_at is distinct from old.approved_at or new.withdrawn_at is distinct from old.withdrawn_at)
     and exists (
       select 1 from public.case_email_questions l join public.case_emails e on e.id = l.email_id
        where l.question_id = old.id and e.sent_at is null and e.failed_at is null
     ) then
    raise exception 'a question waiting in an email is not changed until the email is sent or fails'
      using errcode = 'check_violation', hint = 'case_question_in_email';
  end if;
  return new;
end;
$$;
revoke execute on function public.case_question_in_email_check() from public, anon, authenticated, service_role;
comment on function public.case_question_in_email_check() is
  'Refuses a change to a question''s words, way of asking, approval or withdrawal while it waits in an email of questions not yet sent or failed (hint case_question_in_email). Fired only by the trigger on case_questions.';
create trigger case_questions_in_email before update on public.case_questions
  for each row execute function public.case_question_in_email_check();

-- The night withdraws questions no longer worth asking (case_night_save(),
-- migration 20261127200000). A question waiting in an email not yet sent or
-- failed is held as it is (above), so the night now leaves such a question
-- alone instead of failing the whole night; the team sees it answered or
-- asks again. The function is otherwise as it was.
-- Saves one night into its case in one go, and marks the night saved. What
-- changed in the case since the night was sent is respected: a source marked
-- removed, or one given by a person marked removed, gives no finding, answers
-- nothing and has no finding sorted or linked; a person marked removed, or
-- who said stop, is asked nothing; a struck finding, or a gap the owner has
-- already answered, is not sorted again; a question already answered or
-- withdrawn stays as it is, and so does one waiting in an email of questions
-- not yet sent or failed (A9: what is sent is what was approved); a finding of another case is never named. The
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
     and q.answered_by_source_id is null
     and not exists (
       select 1 from public.case_email_questions l
         join public.case_emails e on e.id = l.email_id
        where l.question_id = q.id and e.sent_at is null and e.failed_at is null
     );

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

-- Nobody holds a right on either table, as on every case table: the team's
-- functions read and write them, and they take them from here on.
revoke all on public.case_emails, public.case_email_questions from anon, authenticated, service_role;

create or replace function public.case_table_takes(p_table text, p_what text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_what
    when 'read' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies', 'case_proposals',
      'case_files', 'case_readings', 'case_findings', 'case_contradictions', 'case_contradiction_findings',
      'case_question_findings', 'case_plans', 'case_emails', 'case_email_questions'
    ])
    when 'add' then p_table = any (array[
      'onboarding_cases', 'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies',
      'case_proposals', 'case_files', 'case_readings', 'case_findings', 'case_contradictions',
      'case_contradiction_findings', 'case_question_findings', 'case_plans', 'case_emails', 'case_email_questions'
    ])
    when 'change' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_proposals', 'case_findings',
      'case_contradictions', 'case_plans', 'case_emails'
    ])
    when 'unlink' then p_table = any (array['case_contradiction_findings', 'case_question_findings'])
    else false
  end;
$$;
revoke execute on function public.case_table_takes(text, text) from public, anon, authenticated, service_role;

-- ─── §2 what comes back ─────────────────────────────────────────────────────

create table public.case_mail_received (
  id uuid primary key default gen_random_uuid(),
  -- The provider's id for the email received: a webhook delivered twice is
  -- one email.
  provider_email_id text not null unique,
  from_address text not null,
  to_address text not null,
  subject text,
  received_at timestamptz not null,
  -- matched: the reply reader tied it to one of Rahat's sent emails of
  -- questions (by the reply address it came to, from a sender it accepts).
  -- unknown: anything else, kept apart.
  state text not null,
  email_id uuid,
  case_id uuid,
  school_id uuid,
  -- The case source its words became, once saved (case_mail_answer()).
  source_id uuid,
  added_at timestamptz not null default now(),
  foreign key (email_id, case_id) references public.case_emails (id, case_id),
  foreign key (case_id, school_id) references public.onboarding_cases (id, school_id) on delete cascade,
  foreign key (source_id, case_id) references public.case_sources (id, case_id),
  constraint case_mail_received_provider_check check (provider_email_id ~ '^[A-Za-z0-9_.:-]{1,200}$'),
  constraint case_mail_received_from_check check (from_address = lower(btrim(from_address)) and char_length(from_address) between 3 and 320),
  constraint case_mail_received_to_check check (to_address = lower(btrim(to_address)) and char_length(to_address) between 3 and 320),
  constraint case_mail_received_subject_check check (subject is null or char_length(subject) between 1 and 1000),
  constraint case_mail_received_state_check check (
    (state = 'matched' and email_id is not null and case_id is not null and school_id is not null)
    or (state = 'unknown' and email_id is null and case_id is null and school_id is null and source_id is null)
  )
);
comment on table public.case_mail_received is
  'Every email that came back to Rahat''s reply addresses (docs/adapting-plan.md, section 5.4), once each by the provider''s id: matched to the email of questions it replies to, with the case source its words became, or kept apart as unknown, which never enters a case by itself. Written only by the reply reader as the service role; the Rahat team reads the unknown ones through case_mail_strays().';
alter table public.case_mail_received enable row level security;
create index case_mail_received_case_idx on public.case_mail_received (case_id, school_id) where case_id is not null;
create index case_mail_received_unknown_idx on public.case_mail_received (received_at) where state = 'unknown';
revoke all on public.case_mail_received from anon, authenticated, service_role;

-- ─── §3 the reply reader's functions, and the team's view of strays ─────────

-- The email a reply address names, with what the reader needs to decide:
-- its case, its person (and whether they were taken off the case or said
-- stop) and its questions. Null for a token no email has.
create or replace function public.case_mail_reply_to(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'email_id', e.id, 'case_id', e.case_id, 'school_id', e.school_id, 'person_id', e.person_id,
    'to_address', e.to_address, 'subject', e.subject, 'sent_at', e.sent_at,
    'person_removed', p.removed_at is not null, 'person_stopped', p.stopped_at is not null,
    'question_ids', coalesce((
      select jsonb_agg(l.question_id order by l.added_at, l.question_id)
        from public.case_email_questions l where l.email_id = e.id
    ), '[]'::jsonb)
  )
    from public.case_emails e
    join public.case_people p on p.id = e.person_id and p.case_id = e.case_id
   where e.reply_token = p_token;
$$;
revoke execute on function public.case_mail_reply_to(text) from public, anon, authenticated;
grant execute on function public.case_mail_reply_to(text) to service_role;
comment on function public.case_mail_reply_to(text) is
  'For the reply reader only: the email of questions a reply token names, with its case, its person (taken off the case, or said stop) and its questions; null for a token no email has. The token alone decides, sent or not: it is 128 random bits only Rahat''s own emails carry, and an email whose sending could not be recorded has still gone.';

-- Keeps one email received, once: matched to an email of questions when one
-- is named, unknown otherwise. A second delivery of the same email answers
-- the row kept the first time, unchanged.
create or replace function public.case_mail_take(
  p_provider_email_id text, p_from text, p_to text, p_subject text, p_received_at timestamptz, p_email uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row public.case_mail_received%rowtype;
  v_email public.case_emails%rowtype;
begin
  if p_email is not null then
    select * into v_email from public.case_emails e where e.id = p_email;
    if v_email.id is null then
      raise exception 'a reply is matched only to an email of questions'
        using errcode = 'invalid_parameter_value', hint = 'case_mail_no_email';
    end if;
  end if;
  insert into public.case_mail_received (provider_email_id, from_address, to_address, subject, received_at, state, email_id, case_id, school_id)
  values (
    p_provider_email_id, lower(btrim(p_from)), lower(btrim(p_to)), nullif(left(btrim(coalesce(p_subject, '')), 1000), ''), p_received_at,
    case when v_email.id is null then 'unknown' else 'matched' end, v_email.id, v_email.case_id, v_email.school_id
  )
  on conflict (provider_email_id) do nothing
  returning * into v_row;
  if v_row.id is null then
    select * into v_row from public.case_mail_received r where r.provider_email_id = p_provider_email_id;
  end if;
  return jsonb_build_object('id', v_row.id, 'state', v_row.state, 'email_id', v_row.email_id, 'source_id', v_row.source_id);
end;
$$;
revoke execute on function public.case_mail_take(text, text, text, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.case_mail_take(text, text, text, text, timestamptz, uuid) to service_role;
comment on function public.case_mail_take(text, text, text, text, timestamptz, uuid) is
  'For the reply reader only: keeps one email received, once by the provider''s id, matched to the email of questions named or kept apart as unknown; answers the row kept (id, state, email_id, source_id), the first one on a second delivery.';

-- Saves a matched reply's words into its case: an emailed answer from the
-- person, tied to the questions of the email it came back to; on stop, the
-- person is marked stopped first. Once: a reply already saved answers the
-- source it became. A person taken off the case gets nothing saved.
create or replace function public.case_mail_answer(p_received uuid, p_body text, p_stop boolean) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row public.case_mail_received%rowtype;
  v_email public.case_emails%rowtype;
  v_source uuid;
begin
  select * into v_row from public.case_mail_received r where r.id = p_received for update;
  if v_row.id is null or v_row.state <> 'matched' then
    raise exception 'only a matched reply is saved into a case'
      using errcode = 'invalid_parameter_value', hint = 'case_mail_not_matched';
  end if;
  if v_row.source_id is not null then
    return v_row.source_id;
  end if;
  select * into v_email from public.case_emails e where e.id = v_row.email_id;
  if exists (select 1 from public.case_people p where p.id = v_email.person_id and p.removed_at is not null) then
    raise exception 'a reply from someone taken off the case is not saved into it'
      using errcode = 'check_violation', hint = 'case_mail_person_removed';
  end if;
  if p_stop then
    update public.case_people p set stopped_at = coalesce(p.stopped_at, v_row.received_at) where p.id = v_email.person_id;
  end if;
  insert into public.case_sources (case_id, school_id, kind, via, person_id, title, body, received_at)
  values (v_row.case_id, v_row.school_id, 'email_answer', 'email', v_email.person_id,
          nullif(btrim(left(btrim(coalesce(v_row.subject, '')), 300)), ''),
          -- A reply with no words of its own (only a photo, or an empty one
          -- whose subject says stop) is still a reply: it keeps the stop and
          -- the attachments, and says plainly that it had no words.
          coalesce(nullif(left(btrim(coalesce(p_body, '')), 100000), ''), '[The reply had no words of its own.]'),
          v_row.received_at)
  returning id into v_source;
  insert into public.case_source_replies (source_id, question_id, case_id, school_id)
  select v_source, l.question_id, l.case_id, l.school_id from public.case_email_questions l where l.email_id = v_email.id;
  update public.case_mail_received r set source_id = v_source where r.id = v_row.id;
  return v_source;
end;
$$;
revoke execute on function public.case_mail_answer(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.case_mail_answer(uuid, text, boolean) to service_role;
comment on function public.case_mail_answer(uuid, text, boolean) is
  'For the reply reader only: saves a matched reply into its case as an emailed answer from the person, tied to the questions of the email it came back to (case_source_replies), marking the person stopped first when p_stop; once, answering the same source again later. Refuses an unmatched reply (hint case_mail_not_matched) and a reply from someone taken off the case (hint case_mail_person_removed).';

-- Keeps one attachment of a saved reply as a file of its source, in page
-- order. The bytes are already in the case's folder; the path says whose.
create or replace function public.case_mail_file(
  p_source uuid, p_file_id uuid, p_part smallint, p_storage_path text, p_content_type text, p_size bigint, p_sha256 text, p_name text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_source public.case_sources%rowtype;
begin
  select * into v_source from public.case_sources s
   where s.id = p_source and s.kind = 'email_answer'
     and exists (select 1 from public.case_mail_received r where r.source_id = s.id);
  if v_source.id is null then
    raise exception 'an attachment is kept only with a reply the reader saved'
      using errcode = 'invalid_parameter_value', hint = 'case_mail_no_reply';
  end if;
  insert into public.case_files (file_id, case_id, school_id, source_id, part_no, storage_path, content_type, size_bytes, sha256, original_name)
  values (p_file_id, v_source.case_id, v_source.school_id, v_source.id, p_part, p_storage_path, p_content_type, p_size, p_sha256, p_name)
  -- Once: a second delivery of the same reply adds nothing, whatever the
  -- order its attachments are listed in.
  on conflict do nothing;
end;
$$;
revoke execute on function public.case_mail_file(uuid, uuid, smallint, text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.case_mail_file(uuid, uuid, smallint, text, text, bigint, text, text) to service_role;
comment on function public.case_mail_file(uuid, uuid, smallint, text, text, bigint, text, text) is
  'For the reply reader only: keeps one attachment of a reply it saved as a file of that source, with every rule of case_files (the case''s own folder, its size and fingerprint); once by the file''s id. Refuses any other source (hint case_mail_no_reply).';

-- The replies kept apart, for the Rahat team: who wrote, to which address,
-- the subject and when, newest first. Never their words: those stay with
-- the provider until someone on the team decides what the email is.
create or replace function public.case_mail_strays() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_rahat_team() then
    raise exception 'the case file is the Rahat team''s'
      using errcode = 'insufficient_privilege', hint = 'case_team_only';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'from_address', r.from_address, 'to_address', r.to_address, 'subject', r.subject, 'received_at', r.received_at
           ) order by r.received_at desc, r.id)
      from (select * from public.case_mail_received u where u.state = 'unknown' order by u.received_at desc, u.id limit 200) r
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.case_mail_strays() from public, anon;
grant execute on function public.case_mail_strays() to authenticated;
comment on function public.case_mail_strays() is
  'For the Rahat team: the latest 200 emails that came back to a reply address and matched no email of questions, newest first, with who wrote, to which address, the subject and when; never their words. Refuses anyone else (42501, hint case_team_only).';

reset lock_timeout;
