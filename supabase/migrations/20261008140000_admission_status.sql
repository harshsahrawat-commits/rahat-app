-- A family's own view of its application, behind a private code, and its
-- questions to the school about the points, which the office answers.
--
-- WHY THIS EXISTS. Step 18 of the paperless admissions plan
-- (docs/admissions.md). Since step 17 every applicant's reference is on the
-- school's public lists, so the reference alone opens nothing private. Delhi's
-- circular of 22 November 2025 has schools take parents' questions about the
-- points in set windows after each list, answer them by email or letter and
-- keep them in a register (paragraph 18). The owner decided (8 October 2026):
--   1. The office (whoever holds pupils.admit) answers; the admin sees.
--   2. A mistake a question finds is put right in the next list: the first
--      list stays as it went up; the office corrects the claim, and the
--      corrected points count from the second list (step 21).
--   3. Every application, of any Class, has the status page; the points and
--      the questions are for the entry Classes (Nursery, KG, Class I).
-- And by default: the private code is shown when the form is sent and in its
-- email; a family may have a new one emailed to its address; questions only
-- in the scheme's query windows; each answer emailed and kept.
--
-- WHAT IT DOES.
--   admission_access  each application's private code, kept only as a hash
--     (sha-256 of the reference and the code, made by Rahat's server), so
--     nobody, the school included, can read a code back. No grants: only the
--     functions below touch it.
--   set_admission_code(slug, reference, hash, replace)  for Rahat's server:
--     the code given when the form is sent (once), or a new one asked for
--     from the status page, at most every ten minutes; with the family's
--     email for the server to send it.
--   admission_status(slug, reference, hash)  for Rahat's server: the
--     application as its family may see it, or null when the reference or
--     the code is wrong. For an entry Class: each claim's points and check
--     (never the office's note), the place on the first list once it is up,
--     the windows for questions and the questions asked.
--   admission_questions  the questions and their answers (Delhi's register),
--     read by the admin and whoever holds pupils.admit; written only here.
--   ask_admission_question(slug, reference, hash, question)  for Rahat's
--     server: a family's question, in a query window, at most three waiting.
--   answer_admission_question(question, answer)  whoever holds pupils.admit:
--     answers once.
--   note_admission_answer_email(question, emailed)  the same people: whether
--     the answer's email reached the family, so the register says so.
--
-- Nothing here changes what the deployed app reads or writes: two new tables
-- and new functions.
--
-- HINTS raised here: admission_status_unknown, admission_questions_entry_only,
-- admission_questions_closed, admission_question_invalid,
-- admission_questions_too_many, admission_questions_not_allowed,
-- admission_answer_invalid, admission_question_answered,
-- admission_question_unanswered.

-- ─── the private code ───────────────────────────────────────────────────────

create table public.admission_access (
  application_id uuid primary key,
  school_id uuid not null,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  set_at timestamptz not null default now(),
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade
);
comment on table public.admission_access is
  'Each application''s private code for its status page, as a hash only; read and written only by Rahat''s own functions. docs/admissions.md, step 18.';
alter table public.admission_access enable row level security;
revoke all on public.admission_access from anon, authenticated, service_role;

create or replace function public.set_admission_code(p_slug text, p_reference text, p_code_hash text, p_replace boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_app record;
  v_set timestamptz;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select a.id, a.school_id, a.first_name, a.last_name, s.name as school_name, cl.name as class_name, se.name as session_name
  into v_app
  from public.admission_applications a
  join public.schools s on s.id = a.school_id
  join public.class_levels cl on cl.id = a.class_level_id
  join public.academic_sessions se on se.id = a.session_id
  where s.slug = p_slug and a.reference = upper(btrim(p_reference));
  if not found then
    return null;
  end if;
  select x.set_at into v_set from public.admission_access x where x.application_id = v_app.id for update;
  -- When the form is sent: once; the same form sent again keeps the first code.
  if not coalesce(p_replace, false) and v_set is not null then
    return jsonb_build_object('set', false);
  end if;
  -- Asked for again: at most every ten minutes, so nobody can keep a family's code changing.
  if v_set is not null and v_set > now() - interval '10 minutes' then
    return jsonb_build_object('set', false, 'wait', true);
  end if;
  insert into public.admission_access (application_id, school_id, code_hash, set_at)
  values (v_app.id, v_app.school_id, p_code_hash, now())
  on conflict (application_id) do update set code_hash = excluded.code_hash, set_at = excluded.set_at;
  return jsonb_build_object(
    'set', true,
    'school', v_app.school_name,
    'class_name', v_app.class_name,
    'session_name', v_app.session_name,
    'child', btrim(v_app.first_name || ' ' || coalesce(v_app.last_name, '')),
    'family', (
      select jsonb_build_object('name', p.full_name, 'email', p.email)
      from public.admission_application_people p
      where p.application_id = v_app.id and p.for_sign_in and p.email is not null
      limit 1
    )
  );
end;
$$;
revoke execute on function public.set_admission_code(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.set_admission_code(text, text, text, boolean) to service_role;
comment on function public.set_admission_code(text, text, text, boolean) is
  'Rahat''s server only: an application''s private code (its hash), once when the form is sent or anew on request at most every ten minutes, with the family''s email to send it to. docs/admissions.md, step 18.';

-- ─── the questions ──────────────────────────────────────────────────────────

create table public.admission_questions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  application_id uuid not null,
  -- The window it was asked in: after the first list, or after the second.
  round text not null check (round in ('first', 'second')),
  question text not null check (char_length(question) between 1 and 1000 and question = btrim(question)),
  asked_at timestamptz not null default clock_timestamp(),
  answer text check (answer is null or (char_length(answer) between 1 and 2000 and answer = btrim(answer))),
  answered_at timestamptz,
  answered_by uuid references public.staff(id) on delete set null,
  -- Whether the answer's email reached the family: null until Rahat tried.
  answer_emailed boolean,
  check ((answer is null) = (answered_at is null)),
  foreign key (application_id, school_id) references public.admission_applications(id, school_id) on delete cascade,
  unique (id, school_id)
);
comment on table public.admission_questions is
  'A family''s questions about an entry-level application''s points and the office''s answers: Delhi''s register of queries (circular of 22 November 2025, paragraph 18). docs/admissions.md, step 18.';
create index admission_questions_school_idx on public.admission_questions (school_id, answered_at, asked_at);
create index admission_questions_application_idx on public.admission_questions (application_id, asked_at);

alter table public.admission_questions enable row level security;
revoke all on public.admission_questions from anon, authenticated, service_role;
grant select on public.admission_questions to authenticated;
create policy admission_questions_read on public.admission_questions
  for select to authenticated
  using (school_id in (select public.schools_i_admin()) or school_id in (select public.schools_i_hold('pupils.admit')));

-- The query window open today in India for an application's scheme: 'first', 'second' or null.
create or replace function public.admission_query_round(p_scheme_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.entry_scheme_steps s where s.scheme_id = p_scheme_id and s.step = 'first_queries'
                 and (now() at time zone 'Asia/Kolkata')::date between s.starts_on and coalesce(s.ends_on, s.starts_on)) then 'first'
    when exists (select 1 from public.entry_scheme_steps s where s.scheme_id = p_scheme_id and s.step = 'second_queries'
                 and (now() at time zone 'Asia/Kolkata')::date between s.starts_on and coalesce(s.ends_on, s.starts_on)) then 'second'
  end;
$$;
revoke execute on function public.admission_query_round(uuid) from public, anon, authenticated, service_role;
comment on function public.admission_query_round(uuid) is
  'The scheme''s query window open today in India, if any. For Rahat''s own functions only. docs/admissions.md, step 18.';

-- ─── what the family sees ───────────────────────────────────────────────────

create or replace function public.admission_status(p_slug text, p_reference text, p_code_hash text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with app as (
    select a.*, s.name as school_name, s.slug as school_slug, cl.name as class_name, se.name as session_name
    from public.admission_applications a
    join public.schools s on s.id = a.school_id
    join public.class_levels cl on cl.id = a.class_level_id
    join public.academic_sessions se on se.id = a.session_id
    join public.admission_access x on x.application_id = a.id
    where s.slug = p_slug
      and a.reference = upper(btrim(p_reference))
      and p_code_hash ~ '^[0-9a-f]{64}$'
      and x.code_hash = p_code_hash
  ), today as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  )
  select jsonb_build_object(
    'school', jsonb_build_object('name', app.school_name, 'slug', app.school_slug),
    'settings', coalesce((
      select jsonb_agg(jsonb_build_object('key', ss.key, 'value', ss.value))
      from public.school_settings ss
      where ss.school_id = app.school_id and ss.key in ('term_for_class', 'term_for_section')
    ), '[]'::jsonb),
    'today', (select d from today),
    'application', jsonb_build_object(
      'reference', app.reference,
      'first_name', app.first_name,
      'last_name', app.last_name,
      'class_name', app.class_name,
      'session_name', app.session_name,
      'status', app.status,
      'submitted_at', app.submitted_at,
      -- The school's note when it declined, as the decline email gave it.
      'note', case when app.status = 'declined' then (
        select st.note from public.admission_application_steps st
        where st.application_id = app.id and st.action = 'status' and st.to_status = 'declined'
        order by st.created_at desc limit 1
      ) end
    ),
    'entry', case when app.entry_scheme_id is null then null else jsonb_build_object(
      'group', coalesce(app.entry_group, 'general'),
      'criteria', coalesce((
        select jsonb_agg(c.kind order by c.sort_order) from public.entry_criteria c where c.scheme_id = app.entry_scheme_id
      ), '[]'::jsonb),
      -- Each claim's check and its points; never the office's own note.
      'claims', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', c.kind,
                 'status', c.status,
                 'reason', case when c.status = 'refused' then c.reason end,
                 'points', case when c.status = 'accepted' then coalesce(o.points, po.points, 0) else 0 end)
               order by coalesce(cr.sort_order, 999), c.kind)
        from public.admission_application_claims c
        left join public.entry_criteria cr on cr.scheme_id = c.scheme_id and cr.kind = c.kind
        left join public.entry_criterion_options o on o.id = c.option_id
        left join public.entry_criterion_options po on po.id = c.placed_option_id
        where c.application_id = app.id
      ), '[]'::jsonb),
      'steps', coalesce((
        select jsonb_agg(jsonb_build_object('step', st.step, 'starts_on', st.starts_on, 'ends_on', st.ends_on))
        from public.entry_scheme_steps st
        where st.scheme_id = app.entry_scheme_id
          and st.step in ('forms_close', 'first_list', 'first_queries', 'second_list', 'second_queries', 'later_list', 'closing')
      ), '[]'::jsonb),
      -- The first list, once it is up (published, and its day has come).
      'list', (
        select jsonb_build_object('seat_group', en.seat_group, 'outcome', en.outcome, 'place', en.place, 'points', en.points)
        from public.entry_lists l
        join public.entry_list_entries en on en.list_id = l.id and en.application_id = app.id
        where l.scheme_id = app.entry_scheme_id and l.class_level_id = app.class_level_id and l.round = 'first'
          and l.status = 'published'
          and (select st.starts_on from public.entry_scheme_steps st where st.scheme_id = l.scheme_id and st.step = 'first_list') <= (select d from today)
      ),
      'query_round', public.admission_query_round(app.entry_scheme_id),
      'questions', coalesce((
        select jsonb_agg(jsonb_build_object('asked_at', q.asked_at, 'question', q.question, 'answered_at', q.answered_at, 'answer', q.answer) order by q.asked_at)
        from public.admission_questions q where q.application_id = app.id
      ), '[]'::jsonb)
    ) end
  )
  from app;
$$;
revoke execute on function public.admission_status(text, text, text) from public, anon, authenticated;
grant execute on function public.admission_status(text, text, text) to service_role;
comment on function public.admission_status(text, text, text) is
  'Rahat''s server only: an application as its family may see it, with its reference and private code (as a hash), or null. docs/admissions.md, step 18.';

create or replace function public.ask_admission_question(p_slug text, p_reference text, p_code_hash text, p_question text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_app record;
  v_round text;
  v_question text := btrim(coalesce(p_question, ''));
  v_id uuid;
begin
  select a.id, a.school_id, a.entry_scheme_id into v_app
  from public.admission_applications a
  join public.schools s on s.id = a.school_id
  join public.admission_access x on x.application_id = a.id
  where s.slug = p_slug and a.reference = upper(btrim(p_reference))
    and p_code_hash ~ '^[0-9a-f]{64}$' and x.code_hash = p_code_hash;
  if not found then
    raise exception 'no application with that reference and code' using errcode = 'no_data_found', hint = 'admission_status_unknown';
  end if;
  if v_app.entry_scheme_id is null then
    raise exception 'questions about points are for the entry Classes' using errcode = 'check_violation', hint = 'admission_questions_entry_only';
  end if;
  v_round := public.admission_query_round(v_app.entry_scheme_id);
  if v_round is null then
    raise exception 'the school takes questions only in its windows' using errcode = 'check_violation', hint = 'admission_questions_closed';
  end if;
  if char_length(v_question) not between 1 and 1000 then
    raise exception 'a question is 1 to 1000 characters' using errcode = 'check_violation', hint = 'admission_question_invalid';
  end if;
  if (select count(*) from public.admission_questions q where q.application_id = v_app.id and q.answered_at is null) >= 3 then
    raise exception 'three questions are waiting for an answer already' using errcode = 'check_violation', hint = 'admission_questions_too_many';
  end if;
  insert into public.admission_questions (school_id, application_id, round, question)
  values (v_app.school_id, v_app.id, v_round, v_question)
  returning id into v_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_app.school_id, null, 'admission_question', v_id, 'admission_question.asked',
          jsonb_build_object('application_id', v_app.id, 'round', v_round));
  return v_id;
end;
$$;
revoke execute on function public.ask_admission_question(text, text, text, text) from public, anon, authenticated;
grant execute on function public.ask_admission_question(text, text, text, text) to service_role;
comment on function public.ask_admission_question(text, text, text, text) is
  'Rahat''s server only: a family''s question about its entry-level points, with its reference and private code, in a query window, at most three waiting. docs/admissions.md, step 18.';

create or replace function public.answer_admission_question(p_question_id uuid, p_answer text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_q public.admission_questions;
  v_answer text := btrim(coalesce(p_answer, ''));
  v_staff uuid;
begin
  select * into v_q from public.admission_questions where id = p_question_id for update;
  if not found or not public.has_ability(v_q.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children answer questions' using errcode = 'insufficient_privilege', hint = 'admission_questions_not_allowed';
  end if;
  if v_q.answered_at is not null then
    raise exception 'this question has an answer already' using errcode = 'check_violation', hint = 'admission_question_answered';
  end if;
  if char_length(v_answer) not between 1 and 2000 then
    raise exception 'an answer is 1 to 2000 characters' using errcode = 'check_violation', hint = 'admission_answer_invalid';
  end if;
  v_staff := public.my_staff_id(v_q.school_id);
  update public.admission_questions set answer = v_answer, answered_at = now(), answered_by = v_staff where id = p_question_id;
  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (v_q.school_id, v_staff, 'admission_question', p_question_id, 'admission_question.answered',
          jsonb_build_object('application_id', v_q.application_id));
end;
$$;
revoke execute on function public.answer_admission_question(uuid, text) from public, anon;
grant execute on function public.answer_admission_question(uuid, text) to authenticated;
comment on function public.answer_admission_question(uuid, text) is
  'For whoever holds pupils.admit: answers a family''s question, once. docs/admissions.md, step 18.';

create or replace function public.note_admission_answer_email(p_question_id uuid, p_emailed boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_q public.admission_questions;
begin
  select * into v_q from public.admission_questions where id = p_question_id for update;
  if not found or not public.has_ability(v_q.school_id, 'pupils.admit') then
    raise exception 'only staff who admit children answer questions' using errcode = 'insufficient_privilege', hint = 'admission_questions_not_allowed';
  end if;
  if v_q.answered_at is null then
    raise exception 'this question has no answer yet' using errcode = 'check_violation', hint = 'admission_question_unanswered';
  end if;
  update public.admission_questions set answer_emailed = coalesce(p_emailed, false) where id = p_question_id;
end;
$$;
revoke execute on function public.note_admission_answer_email(uuid, boolean) from public, anon;
grant execute on function public.note_admission_answer_email(uuid, boolean) to authenticated;
comment on function public.note_admission_answer_email(uuid, boolean) is
  'For whoever holds pupils.admit: whether the email with an answer reached the family. docs/admissions.md, step 18.';
