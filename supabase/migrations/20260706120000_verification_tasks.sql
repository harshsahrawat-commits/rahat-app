-- Parent program P1.2: verification_tasks — the routed-doubt queue (ADR 0012).
--
-- Every doubt the self-verifying pipeline raises becomes ONE row here, routed
-- to a person (invariant 7b: a contradiction is never resolved silently). The
-- triage engine writes rows AS the capturer; the clerk queue (office/principal)
-- resolves them. Phase 1 routes everything to 'clerk'; the 'parent' target
-- activates in Phase 2 and 'teacher' with Phase 4's routing generalization —
-- the vocabulary is fixed now so the schema doesn't churn when they arrive.
--
-- Shape decisions, deliberate:
--  * reason is FREE TEXT at the DB layer. The vocabulary (DOUBT_REASONS) is
--    pinned in lib/ingestion/triage.ts and its tests; a hard CHECK here would
--    make a novel doubt class fail its INSERT — dropping the doubt — which is
--    the one thing this table must never do. Fail open on vocabulary, never on
--    routing.
--  * status IS constrained (vocab pattern, domain 'verification_task_status'):
--    its writers are our own actions with fixed values, and a typo'd status
--    would strand a task outside every queue query.
--  * details jsonb is non-PII by convention: ids, counts, enums — the queue UI
--    reads the doubted VALUES from the document/claims under the reader's own
--    RLS, never from a copy here (same discipline as the events ledger's
--    ingestion rule).
--  * No DELETE grant and no delete policy: a raised doubt is resolved or
--    dismissed, never erased. (Grant-level floor; unlike events there is no
--    owner-level trigger — operator scripts may still clean test data.)
--  * student_id/document_id composite-FK onto (id, school_id) parents with ON
--    DELETE CASCADE: a task about a deleted record dies with it (SET NULL on a
--    composite FK would null school_id too).
--  * claim_id is a SOFT reference today; the value-claims store lands with the
--    commit migration (P1.3), which adds the composite FK.

create table public.verification_tasks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid,
  document_id uuid,
  claim_id uuid,
  field text,
  reason text not null,
  route_target text not null default 'clerk'
    check (route_target in ('parent', 'clerk', 'teacher')),
  status text not null default 'open',
  details jsonb not null default '{}'::jsonb,
  due_at timestamptz,
  notified_at timestamptz,
  created_by uuid references public.staff(id) on delete set null,
  resolved_by uuid references public.staff(id) on delete set null,
  resolved_at timestamptz,
  resolution_action text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (student_id, school_id)
    references public.students(id, school_id) on delete cascade,
  foreign key (document_id, school_id)
    references public.documents(id, school_id) on delete cascade
);

comment on table public.verification_tasks is
  'Routed doubts from the self-verifying pipeline (ADR 0012). reason vocabulary pinned in lib/ingestion/triage.ts (DOUBT_REASONS); details is non-PII (ids/counts/enums only).';
comment on column public.verification_tasks.route_target is
  'parent | clerk | teacher — Phase 1 routes everything to clerk (the office role); parent activates in Phase 2, teacher in Phase 4.';
comment on column public.verification_tasks.claim_id is
  'Soft reference until the value-claims store lands (P1.3 adds the composite FK).';

create index verification_tasks_school_status_idx
  on public.verification_tasks (school_id, status);
create index verification_tasks_school_document_idx
  on public.verification_tasks (school_id, document_id);

create trigger verification_tasks_updated_at
  before update on public.verification_tasks
  for each row execute function public.set_updated_at();

-- ── status vocabulary (global rows; the validate trigger is the DB floor) ────
insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'verification_task_status', 'open', 'Open', 1),
  (null, 'verification_task_status', 'resolved', 'Resolved', 2),
  (null, 'verification_task_status', 'dismissed', 'Dismissed', 3);

create trigger verification_tasks_status_vocab
  before insert or update on public.verification_tasks
  for each row execute function public.validate_status_vocab('verification_task_status');

-- ── RLS + grants (deny-by-default posture: grant only what the semantics need)
alter table public.verification_tasks enable row level security;

revoke all on public.verification_tasks from anon, authenticated;
grant select, insert, update on public.verification_tasks to authenticated;

-- Reads and inserts are staff-role-gated, not bare is_member: parents will
-- become members in Phase 2, and a parent must never read the school-wide
-- doubt queue (their own-task path arrives with the Phase-2 membership
-- design — same anticipation as students SELECT, 20260704120000).
create policy verification_tasks_select_staff on public.verification_tasks
  for select using (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor', 'teacher'])
  );

-- Any staff capture can raise a doubt (triage runs AS the capturer, teachers
-- included) — but only into their own school.
create policy verification_tasks_insert_staff on public.verification_tasks
  for insert with check (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor', 'teacher'])
  );

-- Resolving is privileged: the clerk queue is office/principal (counselor is
-- privileged everywhere else and included deliberately). Phase 4's
-- teacher-target tasks widen this with their own policy when they land.
create policy verification_tasks_update_privileged on public.verification_tasks
  for update using (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor'])
  ) with check (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor'])
  );
