-- Parent program P1.3b: the atomic commit — a staged identity document becomes
-- (or attaches to) a student record in ONE transaction (ADR 0012).
--
-- SECURITY INVOKER, deliberately: the commit always runs AS the capturer (or
-- the clerk resolving a task), under their own RLS — the capturer-authority
-- rule with the database walls as the final safety net. The function grants no
-- privilege a caller doesn't already hold through table grants; exposing it on
-- /rpc is therefore not an escalation surface.
--
-- All-or-nothing: the FIRST statement flips the document staged → committed
-- (conditional, row-locked — the concurrency and idempotency gate). Everything
-- after rides the same transaction; any failure (RLS denial, register
-- conflict, bad input) raises, and the flip rolls back with the rest. A calm
-- jsonb outcome is returned only for the two legitimate no-ops
-- (already_committed / not_staged).

-- ── plumbing ─────────────────────────────────────────────────────────────────

-- The idempotency key a commit stamps. Retries of the same logical commit
-- carry the same key and report idempotent success; the unique index is the
-- belt against two DIFFERENT keys landing on one school's document set.
alter table public.documents add column commit_key text;
comment on column public.documents.commit_key is
  'Idempotency key stamped by commit_document_identity at the staged→committed flip.';
create unique index documents_commit_key_key
  on public.documents (school_id, commit_key)
  where commit_key is not null;

-- 'First and only writer at commit' becomes DB-enforced: one provenance edge
-- per (document, entity, field). NULLS NOT DISTINCT so the field-null identity
-- edge can't double-write either (PG15+).
create unique index document_links_edge_key
  on public.document_links (school_id, document_id, entity_type, entity_id, field)
  nulls not distinct;

-- One OPEN task per (document, doubt): the engine's read-then-insert dedupe is
-- two round trips, so concurrent triage runs for the same document could stack
-- duplicate doubts in the clerk's queue — this index makes the race collapse
-- (the engine treats the unique violation as "already queued"). Resolved and
-- dismissed history rows are exempt: the same doubt may legitimately recur.
create unique index verification_tasks_open_doubt_key
  on public.verification_tasks (school_id, document_id, reason, field)
  nulls not distinct
  where status = 'open';

-- The roster view grows the confirm-state columns the unconfirmed mark reads
-- (show-with-mark, locked decision 1). CREATE OR REPLACE appends columns only.
create or replace view public.class_roster
  with (security_invoker = true)
  as
  select
    s.id,
    e.class_id,
    e.school_id,
    e.division,
    e.roll_no,
    e.position,
    e.id as enrollment_id,
    s.full_name,
    s.admission_no,
    s.father_name,
    s.mother_name,
    s.date_of_birth,
    s.archived_at,
    s.verified_at,
    s.source,
    s.confidence
  from public.enrollments e
  join public.students s
    on s.id = e.student_id and s.school_id = e.school_id
  where e.valid_to is null;

-- ── the commit function ──────────────────────────────────────────────────────
--
-- p_fields: jsonb of the fields being committed, keyed by field name:
--   { "<field>": { "value": text, "confidence": numeric, "grounded": bool,
--                  "source": 'document'|'staff', "status": 'unconfirmed'|'confirmed',
--                  "source_region": jsonb|null } }
-- Only non-null values are passed; a 'document'-sourced field MUST be grounded
-- (the 7a-adjacent belt — triage already routed ungrounded reads, this makes
-- the rule un-bypassable at the wall). A 'staff'-sourced 'confirmed' field is a
-- human's own entry (the clerk's fix) and is stamped verified by the caller.
--
-- p_admission_normalized: the registry value, normalized by the ONE existing
-- implementation (normalizeAdmissionNo in lib/ingestion/resolution.ts) and
-- passed in — deliberately NOT re-normalized in SQL, so the TS and SQL layers
-- cannot drift (the Hybrid-A review's locale lesson).
--
-- Returns jsonb: {outcome:'committed', student_id, created, claim_count}
--              | {outcome:'already_committed', idempotent, student_id}
--              | {outcome:'not_staged', status}
-- Raises (rolling everything back) on: invalid input, RLS denial (the caller
-- could not have written this record — 'out_of_authority' upstream), a
-- register conflict ('register_conflict…'), or a vanished attach target
-- ('stale_resolution…'). The engine maps raise messages to doubt classes.

create function public.commit_document_identity(
  p_school_id uuid,
  p_document_id uuid,
  p_commit_key text,
  p_mode text,
  p_student_id uuid,
  p_division text,
  p_fields jsonb,
  p_admission_normalized text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor_staff uuid;
  v_student_id uuid;
  v_division text;
  v_created boolean := false;
  v_claim_count integer := 0;
  v_key text;
  v_val jsonb;
  v_full_name text;
  v_existing record;
  v_doc record;
  v_holder uuid;
  v_flipped integer;
begin
  -- Who is committing? The caller's own staff row in this school — the ledger
  -- actor and the verifier for clerk-fixed fields.
  select st.id into v_actor_staff
    from public.staff st
   where st.user_id = auth.uid() and st.school_id = p_school_id;
  if v_actor_staff is null then
    raise exception 'not_member: the caller holds no staff row in this school';
  end if;

  if p_mode not in ('new', 'attach') then
    raise exception 'invalid_mode: %', p_mode;
  end if;
  if p_fields is null or jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'invalid_fields: expected a jsonb object';
  end if;

  v_full_name := p_fields->'full_name'->>'value';

  -- ── 1) the gate: flip staged → committed, or report the calm no-op ─────────
  update public.documents d
     set extraction_status = 'committed', commit_key = p_commit_key
   where d.id = p_document_id
     and d.school_id = p_school_id
     and d.extraction_status = 'staged';
  get diagnostics v_flipped = row_count;

  if v_flipped = 0 then
    select d.extraction_status, d.commit_key into v_doc
      from public.documents d
     where d.id = p_document_id and d.school_id = p_school_id;
    if v_doc is null then
      raise exception 'not_found: no such document in this school';
    end if;
    if v_doc.extraction_status = 'committed' then
      select dl.entity_id into v_student_id
        from public.document_links dl
       where dl.document_id = p_document_id
         and dl.school_id = p_school_id
         and dl.entity_type = 'student'
       limit 1;
      return jsonb_build_object(
        'outcome', 'already_committed',
        'idempotent', v_doc.commit_key is not distinct from p_commit_key,
        'student_id', v_student_id
      );
    end if;
    return jsonb_build_object('outcome', 'not_staged', 'status', v_doc.extraction_status);
  end if;

  -- ── 2) the student row ──────────────────────────────────────────────────────
  if p_mode = 'new' then
    if v_full_name is null or btrim(v_full_name) = '' then
      raise exception 'missing_name: a new student needs a name';
    end if;
    if p_division is null then
      raise exception 'missing_division: a new student needs a concrete division';
    end if;
    insert into public.students
      (school_id, division, full_name, date_of_birth, father_name, mother_name,
       admission_no, source, entered_via, confidence)
    values
      (p_school_id, p_division, btrim(v_full_name),
       (p_fields->'date_of_birth'->>'value')::date,
       p_fields->'father_name'->>'value',
       p_fields->'mother_name'->>'value',
       p_fields->'admission_no'->>'value',
       'document', 'ingestion_commit',
       (p_fields->'full_name'->>'confidence')::numeric)
    returning id into v_student_id;
    v_created := true;
    v_division := p_division;
  else
    select st.division, st.id into v_existing
      from public.students st
     where st.id = p_student_id and st.school_id = p_school_id;
    if v_existing is null then
      raise exception 'stale_resolution: the attach target no longer exists';
    end if;
    v_student_id := p_student_id;
    v_division := v_existing.division;
    -- Progressive enrichment, null-only: a corroborating document fills gaps
    -- in the golden record but never overwrites a value already on it — the
    -- claims below carry the full story either way.
    update public.students st
       set date_of_birth = coalesce(st.date_of_birth, (p_fields->'date_of_birth'->>'value')::date),
           father_name = coalesce(st.father_name, p_fields->'father_name'->>'value'),
           mother_name = coalesce(st.mother_name, p_fields->'mother_name'->>'value')
     where st.id = v_student_id and st.school_id = p_school_id;
  end if;

  -- ── 3) the external-ID registry (the commit-time register alarm) ────────────
  if p_admission_normalized is not null then
    insert into public.identity_claims
      (school_id, student_id, division, claim_type, value, source, entered_via,
       confidence, source_document_id)
    values
      (p_school_id, v_student_id, v_division, 'admission_no', p_admission_normalized,
       'document', 'ingestion_commit',
       (p_fields->'admission_no'->>'confidence')::numeric, p_document_id)
    on conflict (school_id, claim_type, value) do nothing;

    -- Whoever holds the number now must be THIS student. A different holder —
    -- or one invisible under the caller's division-scoped claims RLS — aborts
    -- the whole commit; the engine routes it as the register alarm. Fails
    -- toward asking a human, never toward two children sharing a number.
    select ic.student_id into v_holder
      from public.identity_claims ic
     where ic.school_id = p_school_id
       and ic.claim_type = 'admission_no'
       and ic.value = p_admission_normalized;
    if v_holder is distinct from v_student_id then
      raise exception 'register_conflict: admission number already claimed in this school';
    end if;
  end if;

  -- ── 4) the sticky notes (value claims with provenance + confirm-state) ──────
  for v_key, v_val in select key, value from jsonb_each(p_fields) loop
    if v_val->>'value' is null or btrim(v_val->>'value') = '' then
      continue;
    end if;
    if coalesce(v_val->>'source', 'document') = 'document'
       and (v_val->>'grounded')::boolean is distinct from true then
      raise exception 'ungrounded_commit: field % is not grounded and not human-entered', v_key;
    end if;
    insert into public.student_claims
      (school_id, student_id, division, field, value, status, source, entered_via,
       confidence, source_document_id, source_region, verified_by, verified_at)
    values
      (p_school_id, v_student_id, v_division, v_key, btrim(v_val->>'value'),
       coalesce(v_val->>'status', 'unconfirmed'),
       coalesce(v_val->>'source', 'document'), 'ingestion_commit',
       (v_val->>'confidence')::numeric, p_document_id,
       case when jsonb_typeof(v_val->'source_region') = 'object' then v_val->'source_region' end,
       case when v_val->>'status' = 'confirmed' then v_actor_staff end,
       case when v_val->>'status' = 'confirmed' then now() end);
    v_claim_count := v_claim_count + 1;
  end loop;

  -- ── 5) the provenance edge (first and only writer; unique index is the belt)
  insert into public.document_links
    (school_id, document_id, entity_type, entity_id, field, confidence)
  values
    (p_school_id, p_document_id, 'student', v_student_id, null,
     (p_fields->'admission_no'->>'confidence')::numeric);

  -- ── 6) the ledger, inside the same transaction ──────────────────────────────
  -- Split PII rule: document.committed is an ingestion event (ids/counts/mode,
  -- never a name); student.created is a domain event and carries what the
  -- audit genuinely needs, matching the manual addStudent convention.
  if v_created then
    insert into public.events
      (school_id, actor_id, entity_type, entity_id, action, payload, source_document_id)
    values
      (p_school_id, v_actor_staff, 'student', v_student_id, 'student.created',
       jsonb_build_object('full_name', btrim(v_full_name), 'division', v_division,
                          'source', 'document'),
       p_document_id);
  end if;
  insert into public.events
    (school_id, actor_id, entity_type, entity_id, action, payload, source_document_id)
  values
    (p_school_id, v_actor_staff, 'document', p_document_id, 'document.committed',
     jsonb_build_object('mode', p_mode, 'student_id', v_student_id,
                        'created', v_created, 'claim_count', v_claim_count,
                        'commit_key', p_commit_key),
     p_document_id);

  return jsonb_build_object(
    'outcome', 'committed',
    'student_id', v_student_id,
    'created', v_created,
    'claim_count', v_claim_count
  );
end;
$$;

-- Postgres grants EXECUTE to PUBLIC on creation — revoke first, then grant to
-- signed-in users only. INVOKER + caller RLS means this adds no privilege.
revoke execute on function public.commit_document_identity(uuid, uuid, text, text, uuid, text, jsonb, text)
  from public, anon;
grant execute on function public.commit_document_identity(uuid, uuid, text, text, uuid, text, jsonb, text)
  to authenticated;
