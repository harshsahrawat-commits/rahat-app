-- M2 (4a/n): golden-record tables — the EXPAND half of the students re-pour.
--
-- Today a student is glued to one class (students.class_id NOT NULL): change her
-- section and her record/marks don't follow cleanly, and her parents/IDs are
-- columns on the student row. The golden-record model makes the student a durable,
-- school-scoped record, with class membership, parents, and external IDs split into
-- their own tables:
--   * enrollments       — student↔class membership over time (the section-move seam)
--   * guardians + student_guardians — parents as entities (father_name/mother_name)
--   * identity_claims    — external IDs as rows (admission_no migrates here later)
-- plus inline provenance columns on students (source/entered_via/confidence/verified).
--
-- This migration is the ADDITIVE half: it only CREATES tables + adds nullable
-- columns. students.class_id and the columns moving out stay untouched here, so the
-- live app keeps working unchanged. The CONTRACT half (rewire reads to enrollments,
-- drop class_id / roll_no / position / admission_no / father_name / mother_name,
-- backfill) lands in a follow-up cutover migration + code change together. Safe to
-- apply now: nothing reads these tables yet.

-- ── enrollments: student↔class membership (division-scoped) ───────────────────
-- position + roll_no move here from students (per-class concepts). status/valid_to
-- carry a move: an old enrollment is closed (status, valid_to) and a new one opened,
-- the durable students.id unchanged — so marks (keyed on student_id) follow her.
-- Positions are never reused within a class (mirrors the old students logic), so a
-- plain unique(class_id, position) holds across an enrol → leave → re-enrol cycle.
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  class_id uuid not null,
  division text not null, -- denormalized from the class, for join-free RLS
  roll_no text,
  position integer not null,
  status text not null default 'active', -- active | transferred | left (vocab later)
  valid_from date,
  valid_to date, -- null = current enrollment
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (class_id, school_id) references public.classes(id, school_id) on delete cascade,
  unique (class_id, position),
  unique (id, school_id)
);
alter table public.enrollments enable row level security;
create index enrollments_school_idx on public.enrollments(school_id);
create index enrollments_student_idx on public.enrollments(student_id);
create index enrollments_class_idx on public.enrollments(class_id);
create trigger enrollments_updated_at before update on public.enrollments
  for each row execute function public.set_updated_at();

-- ── guardians: parents/guardians as entities (school-wide) ────────────────────
-- A guardian can have children across divisions, so the entity itself is is_member
-- (school-wide); the student↔guardian LINK (below) is division-scoped.
create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  source text,
  entered_via text,
  confidence numeric,
  verified_by uuid references public.staff(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id)
);
alter table public.guardians enable row level security;
create index guardians_school_idx on public.guardians(school_id);
create trigger guardians_updated_at before update on public.guardians
  for each row execute function public.set_updated_at();

-- ── student_guardians: the many-to-many link (division-scoped) ────────────────
create table public.student_guardians (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  guardian_id uuid not null,
  division text not null, -- denormalized from the student, for join-free RLS
  relation text, -- father | mother | guardian (vocab later)
  is_primary_contact boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (guardian_id, school_id) references public.guardians(id, school_id) on delete cascade,
  unique (student_id, guardian_id)
);
alter table public.student_guardians enable row level security;
create index student_guardians_school_idx on public.student_guardians(school_id);
create index student_guardians_guardian_idx on public.student_guardians(guardian_id);

-- ── identity_claims: external IDs as rows (division-scoped) ───────────────────
-- admission_no migrates in during the cutover. unique(school_id, claim_type, value)
-- means one APAAR/admission number can't silently belong to two students.
create table public.identity_claims (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  division text not null, -- denormalized from the student, for join-free RLS
  claim_type text not null, -- admission_no | apaar | aadhaar | … (vocab later)
  value text not null,
  source text,
  entered_via text,
  confidence numeric,
  source_document_id uuid references public.documents(id) on delete set null,
  verified_by uuid references public.staff(id) on delete set null,
  verified_at timestamptz,
  valid_from date,
  valid_to date,
  sensitivity_tier text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  unique (school_id, claim_type, value),
  unique (id, school_id)
);
alter table public.identity_claims enable row level security;
create index identity_claims_school_idx on public.identity_claims(school_id);
create index identity_claims_student_idx on public.identity_claims(student_id);
create trigger identity_claims_updated_at before update on public.identity_claims
  for each row execute function public.set_updated_at();

-- ── inline provenance on students (additive; how trustworthy is this row now) ──
alter table public.students
  add column source text,
  add column entered_via text,
  add column confidence numeric,
  add column verified_by uuid references public.staff(id) on delete set null,
  add column verified_at timestamptz;

-- ── grants + RLS ──────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.enrollments to authenticated;
grant select, insert, update, delete on public.guardians to authenticated;
grant select, insert, update, delete on public.student_guardians to authenticated;
grant select, insert, update, delete on public.identity_claims to authenticated;

-- Division-scoped (member AND (privileged role OR in their division)) — the same
-- everything-wide-within-a-division shape students/marks/attendance already use.
create policy enrollments_school_scope on public.enrollments for all
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  )
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

create policy student_guardians_school_scope on public.student_guardians for all
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  )
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

create policy identity_claims_school_scope on public.identity_claims for all
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  )
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

-- Guardian ENTITY is school-wide (no single division); the link above is scoped.
create policy guardians_school_member on public.guardians for all
  using (public.is_member(school_id))
  with check (public.is_member(school_id));
