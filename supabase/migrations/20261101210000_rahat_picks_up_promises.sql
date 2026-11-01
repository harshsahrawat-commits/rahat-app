-- Rahat picks up promises from saved notes (docs/memory-plan.md, pull
-- request 9; the owner's answer of 30 October 2026). When a member of staff
-- saves a note in their diary, or a note on record, that says they will do
-- something by a day, Rahat's server reads it once (JEV judges, code decides:
-- lib/memory/promise-reader.ts) and calls rahat_promise as that person: the
-- promise goes on their own list, in the note's own words, marked as Rahat's
-- (source 'rahat'). "Not a promise" takes it off for good, and Rahat never
-- picks that note up again.
--
-- One read per note: rahat_promise_reads keeps, for each note (its chain, so
-- a corrected note is not picked up twice), the promise Rahat made from it
-- and whether the person said it was not one. It holds no words, only which
-- note, which promise and the JEV model that read it. Nobody reads or writes
-- it directly; only the two functions below touch it.
--
-- The checks are the database's: the note is the caller's own, current and
-- still true; the words are the note's own, word for word; the day is from
-- today in India to a year ahead; and what the note is about is still within
-- the person's reach (memory_about_checks).

-- ─── §1 rahat_promise_reads: which notes Rahat has read ────────────────────

create table public.rahat_promise_reads (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  -- The note: a diary note (personal_memory) or a note on record
  -- (record_notes), by its chain and the version that was read.
  from_table text not null,
  from_chain uuid not null,
  from_version uuid not null,
  -- The promise Rahat added (its chain in personal_memory), and whether the
  -- person said it was not a promise.
  promise_chain uuid not null,
  outcome text not null default 'promise',
  model text not null,
  read_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (owner_user_id, from_table, from_chain),
  constraint rahat_promise_reads_from_check check (from_table in ('personal_memory', 'record_notes')),
  constraint rahat_promise_reads_outcome_check check (outcome in ('promise', 'not_a_promise')),
  constraint rahat_promise_reads_decided_check check ((outcome = 'not_a_promise') = (decided_at is not null)),
  constraint rahat_promise_reads_model_check check (char_length(model) between 1 and 100)
);

comment on table public.rahat_promise_reads is
  'Which of a member of staff''s notes Rahat has picked a promise up from (the memory plan, pull request 9): one row per note chain, with the promise it added and whether the person said "Not a promise". No words. Written only by rahat_promise and not_a_promise; read by nobody directly.';

alter table public.rahat_promise_reads enable row level security;
revoke all on public.rahat_promise_reads from anon, authenticated, service_role;

create index rahat_promise_reads_promise_idx on public.rahat_promise_reads (owner_user_id, promise_chain);
create index rahat_promise_reads_school_idx on public.rahat_promise_reads (school_id);

-- ─── §2 Rahat adds the promise ──────────────────────────────────────────────

-- As the note's writer: adds the promise Rahat read in one of their notes to
-- their own diary, once per note. Answers the promise's id, or null when the
-- note was read before, has been corrected or closed since, or is not a note.
create or replace function public.rahat_promise(
  p_from_table text, p_from_version uuid, p_body text, p_due_on date, p_model text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_owner uuid;
  v_school uuid;
  v_chain uuid;
  v_words text;
  v_current boolean;
  v_student uuid;
  v_section uuid;
  v_application uuid;
  v_staff uuid;
  v_place text;
  v_body text := btrim(p_body);
  v_id uuid;
begin
  if p_from_table = 'personal_memory' then
    select m.owner_user_id, m.school_id, m.chain_id, m.body,
           m.side = 'staff' and m.kind = 'note' and m.replaced_at is null and m.until_on is null,
           m.student_id, m.section_id, m.application_id, m.staff_id, m.source_place
      into v_owner, v_school, v_chain, v_words, v_current, v_student, v_section, v_application, v_staff, v_place
      from public.personal_memory m where m.id = p_from_version;
  elsif p_from_table = 'record_notes' then
    select n.writer_user_id, n.school_id, n.chain_id, n.body, n.replaced_at is null and n.until_on is null,
           n.student_id, null, n.application_id, null, n.source_place
      into v_owner, v_school, v_chain, v_words, v_current, v_student, v_section, v_application, v_staff, v_place
      from public.record_notes n where n.id = p_from_version;
  end if;
  if v_chain is null or v_owner is distinct from (select auth.uid()) then
    raise exception 'this is not a note you wrote'
      using errcode = 'insufficient_privilege', hint = 'memory_not_yours';
  end if;
  if not public.memory_side_open(v_school, 'staff') then
    raise exception 'you keep no diary here on this side'
      using errcode = 'insufficient_privilege', hint = 'memory_not_member';
  end if;
  if not v_current then
    return null;
  end if;
  if v_body is null or v_body = '' or strpos(v_words, v_body) = 0 then
    raise exception 'a promise Rahat picks up is in the note''s own words'
      using errcode = 'check_violation', hint = 'memory_body';
  end if;
  perform public.memory_text_checks(v_body, v_today);
  if p_due_on is null or p_due_on < v_today or p_due_on > v_today + 366 then
    raise exception 'a promise Rahat picks up is due from today to a year ahead'
      using errcode = 'check_violation', hint = 'memory_dates';
  end if;
  if p_model is null or char_length(p_model) not between 1 and 100 then
    raise exception 'which model read the note is recorded'
      using errcode = 'check_violation';
  end if;
  perform public.memory_about_checks(v_school, 'staff', v_student, v_section, v_application, v_staff);

  -- One read per note: a second call, at once or after a correction, adds nothing.
  v_id := gen_random_uuid();
  insert into public.rahat_promise_reads (school_id, owner_user_id, from_table, from_chain, from_version, promise_chain, model)
  values (v_school, v_owner, p_from_table, v_chain, p_from_version, v_id, p_model)
  on conflict (owner_user_id, from_table, from_chain) do nothing;
  if not found then
    return null;
  end if;

  insert into public.personal_memory (id, school_id, owner_user_id, side, chain_id, kind, body, about_on, due_on,
                                      student_id, section_id, application_id, staff_id, source, source_place, request_key)
  values (v_id, v_school, v_owner, 'staff', v_id, 'commitment', v_body, v_today, p_due_on,
          v_student, v_section, v_application, v_staff, 'rahat', v_place, p_from_version);
  return v_id;
end;
$$;
revoke execute on function public.rahat_promise(text, uuid, text, date, text) from public, anon;
grant execute on function public.rahat_promise(text, uuid, text, date, text) to authenticated;
comment on function public.rahat_promise(text, uuid, text, date, text) is
  'Called by Rahat''s server as the note''s writer, after reading one of their notes (a staff diary note or a note on record they wrote, current and still true): adds a promise to their own diary in the note''s own words, due from today in India to a year ahead, about what the note is about, marked source ''rahat'', and records the read. Once per note: null when it was read before, or has been corrected or closed since.';

-- ─── §3 "Not a promise" ─────────────────────────────────────────────────────

-- The owner takes a promise Rahat picked up off their list for good: every
-- version of it goes, and its note is never picked up again. Hands back the
-- copies' document ids so Rahat's server deletes them from Supermemory too.
create or replace function public.not_a_promise(p_entry uuid) returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  v public.personal_memory%rowtype := public.memory_current_for_owner(p_entry);
begin
  if v.kind <> 'commitment' or v.source <> 'rahat' then
    raise exception 'only a promise Rahat picked up is taken off this way'
      using errcode = 'check_violation', hint = 'memory_kind';
  end if;
  update public.rahat_promise_reads r
     set outcome = 'not_a_promise', decided_at = now()
   where r.owner_user_id = v.owner_user_id and r.promise_chain = v.chain_id;
  return query
    with gone as (
      delete from public.personal_memory m where m.chain_id = v.chain_id returning m.copy_document_id
    )
    select g.copy_document_id from gone g where g.copy_document_id is not null;
end;
$$;
revoke execute on function public.not_a_promise(uuid) from public, anon;
grant execute on function public.not_a_promise(uuid) to authenticated;
comment on function public.not_a_promise(uuid) is
  'The owner says a promise Rahat picked up is not a promise: every version of it is deleted, the read is marked ''not_a_promise'' so the note is never picked up again, and the copies'' document ids come back for Rahat''s server to delete from Supermemory.';
