-- Reverse of migration 20261128010000_case_question_emails.sql: the emails
-- of questions and the places replies land (capability 6, A9) come out. The
-- five functions, the record of what came back, the two tables of emails,
-- their triggers and functions go, and case_table_takes() is as A1 left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every email of questions as it was sent (to whom, its
-- words, its reply token, whether it was sent), which questions each
-- carried, and the record of every email that came back. What the replies
-- became stays: each saved reply is an ordinary case source, tied to its
-- questions in case_source_replies, with its attachments in case_files, and
-- each question keeps when it was sent (case_questions.sent_at). Replies to
-- an email sent before the reverse can no longer be matched to it.
--
-- HOW TO USE IT: deploy application code that no longer sends questions or
-- serves the reply webhook first; then copy this file to a new timestamped
-- migration and promote it like any other.

set lock_timeout = '10s';

drop function public.case_mail_strays();
drop function public.case_mail_file(uuid, uuid, smallint, text, text, bigint, text, text);
drop function public.case_mail_answer(uuid, text, boolean);
drop function public.case_mail_take(text, text, text, text, timestamptz, uuid);
drop function public.case_mail_reply_to(text);
drop table public.case_mail_received;

create or replace function public.case_table_takes(p_table text, p_what text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_what
    when 'read' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies', 'case_proposals',
      'case_files', 'case_readings', 'case_findings', 'case_contradictions', 'case_contradiction_findings',
      'case_question_findings', 'case_plans'
    ])
    when 'add' then p_table = any (array[
      'onboarding_cases', 'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_source_replies',
      'case_proposals', 'case_files', 'case_readings', 'case_findings', 'case_contradictions',
      'case_contradiction_findings', 'case_question_findings', 'case_plans'
    ])
    when 'change' then p_table = any (array[
      'case_people', 'case_nights', 'case_questions', 'case_sources', 'case_proposals', 'case_findings',
      'case_contradictions', 'case_plans'
    ])
    when 'unlink' then p_table = any (array['case_contradiction_findings', 'case_question_findings'])
    else false
  end;
$$;
revoke execute on function public.case_table_takes(text, text) from public, anon, authenticated, service_role;

-- case_night_save() as migration 20261127200000 left it.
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

drop table public.case_email_questions;
drop function public.case_email_question_check();
drop table public.case_emails;
drop function public.case_emails_sent();
drop function public.case_emails_check();
drop trigger case_questions_in_email on public.case_questions;
drop function public.case_question_in_email_check();

reset lock_timeout;
