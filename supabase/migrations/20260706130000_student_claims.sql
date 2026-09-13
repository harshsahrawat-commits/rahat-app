-- Parent program P1.3a: student_claims — the value-claims store (sticky notes).
--
-- The sticky-note model (locked 2026-06-30, reshaped by ADR 0012): a student is
-- a permanent record; FACTS about them are claims layered on top, each carrying
-- provenance and a confirm-state. Sources corroborate or contradict; nothing is
-- deleted, contradictions are routed (invariant 7b), and nothing displays as
-- verified unless a human verified it (invariant 7a).
--
-- Why a SECOND claims table: identity_claims is an EXTERNAL-ID REGISTRY — its
-- school-wide unique(claim_type, value) is exactly right for admission/APAAR/
-- aadhaar numbers (one number, one student: the register alarm) and exactly
-- wrong for general facts, where two children legitimately share a DOB, a
-- surname, or a parent's mobile. General facts live here, with NO cross-student
-- uniqueness. The registry keeps external IDs; this table keeps the story.
--
-- Differences from identity_claims, deliberate:
--  * status (vocab 'student_claim_status'): unconfirmed | confirmed |
--    superseded — the confirm-state invariant 7a reads. Supersede is a status
--    flip, never a delete (no DELETE grant).
--  * source_region jsonb: the scan-crop provenance ({page, box 0..1}) so any
--    surface can show WHERE a value was read from.
--  * verified_by_guardian: a verifier a PARENT can occupy (Phase 2's
--    confirmation loop) — verified_by remains the staff verifier. The column-
--    list ON DELETE SET NULL keeps school_id intact (PG15+).

create table public.student_claims (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  division text not null,
  field text not null,
  value text not null,
  status text not null default 'unconfirmed',
  source text,
  entered_via text,
  confidence numeric,
  source_document_id uuid references public.documents(id) on delete set null,
  source_region jsonb,
  verified_by uuid,
  verified_by_guardian uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (student_id, school_id)
    references public.students(id, school_id) on delete cascade,
  -- BOTH verifiers are school-pinned (composite FK, layer-2 tenancy): a claim
  -- can never name another school's staff or guardian as its verifier. The
  -- column-list ON DELETE SET NULL keeps school_id intact (PG15+).
  foreign key (verified_by, school_id)
    references public.staff(id, school_id) on delete set null (verified_by),
  foreign key (verified_by_guardian, school_id)
    references public.guardians(id, school_id) on delete set null (verified_by_guardian)
);

comment on table public.student_claims is
  'Value claims (sticky notes) about a student''s general facts — field/value with provenance + confirm-state. External IDs stay in identity_claims (the registry). ADR 0012.';
comment on column public.student_claims.field is
  'full_name | date_of_birth | admission_no | father_name | mother_name | … — pinned by FIELD_KEYS in lib/ingestion/fields.ts (admission_no additionally lands in the identity_claims registry).';
comment on column public.student_claims.division is
  'Denormalized from the student for join-free RLS, like identity_claims.';
comment on column public.student_claims.source_region is
  'Normalized scan region {page, box:{x,y,w,h}} the value was read from — the crop the clerk queue shows.';

create index student_claims_school_student_idx
  on public.student_claims (school_id, student_id);
create index student_claims_school_document_idx
  on public.student_claims (school_id, source_document_id);

create trigger student_claims_updated_at
  before update on public.student_claims
  for each row execute function public.set_updated_at();

-- Confirm-state vocabulary + the DB-floor validator (established pattern).
insert into public.vocab (school_id, domain, code, label, sort_order) values
  (null, 'student_claim_status', 'unconfirmed', 'Unconfirmed', 1),
  (null, 'student_claim_status', 'confirmed', 'Confirmed', 2),
  (null, 'student_claim_status', 'superseded', 'Superseded', 3);

create trigger student_claims_status_vocab
  before insert or update on public.student_claims
  for each row execute function public.validate_status_vocab('student_claim_status');

-- ── the confirm floor — invariant 7a enforced BELOW RLS ──────────────────────
-- "Nothing displays as verified unless a human verified it" needs a database
-- floor, not application honesty: the grants above necessarily allow claim
-- writes, so without this trigger any division-authorized member could mint or
-- forge a 'confirmed' state (arbitrary verified_by, backdated verified_at)
-- with a plain PostgREST write. The floor raises for EVERY role (owner
-- included, like the events ledger's) — operator scripts use the documented
-- disable-trigger pattern:
--   * A CONFIRMING write (born 'confirmed', or flipped to it) must name the
--     CALLER's own staff row as verified_by and carry verified_at.
--   * A confirmed claim is frozen except supersession: while it stays
--     'confirmed' (and when leaving it), the fact and its verification cannot
--     be rewritten — corrections are NEW claims, the old one is superseded.
--   * A fresh non-confirmed claim carries no verification state.
--   * verified_by_guardian stays unset in Phase 1: a guardian is not yet
--     representable as a caller, so a staff session setting it would be
--     forging a parent's confirmation. The Phase-2 parent model relaxes this
--     deliberately, in its own migration.
create or replace function public.enforce_claim_confirm_floor() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_caller_staff uuid;
begin
  if new.verified_by_guardian is not null then
    raise exception 'confirm_floor: guardian verification arrives with the Phase-2 parent model';
  end if;

  if new.status = 'confirmed' then
    if tg_op = 'UPDATE' and old.status = 'confirmed' then
      if new.value is distinct from old.value
         or new.field is distinct from old.field
         or new.student_id is distinct from old.student_id
         or new.verified_by is distinct from old.verified_by
         or new.verified_at is distinct from old.verified_at then
        raise exception 'confirm_floor: a confirmed claim can only be superseded, never rewritten';
      end if;
    else
      select st.id into v_caller_staff
        from public.staff st
       where st.user_id = auth.uid() and st.school_id = new.school_id;
      if v_caller_staff is null or new.verified_by is distinct from v_caller_staff then
        raise exception 'confirm_floor: a confirmation must name the person making it';
      end if;
      if new.verified_at is null then
        raise exception 'confirm_floor: a confirmation carries its timestamp';
      end if;
    end if;
  else
    if tg_op = 'UPDATE' and old.status = 'confirmed' then
      -- Leaving 'confirmed' (supersession): the fact and who verified it are
      -- history — only the status may change.
      if new.value is distinct from old.value
         or new.field is distinct from old.field
         or new.student_id is distinct from old.student_id
         or new.verified_by is distinct from old.verified_by
         or new.verified_at is distinct from old.verified_at then
        raise exception 'confirm_floor: a confirmed claim can only be superseded, never rewritten';
      end if;
    elsif tg_op = 'INSERT' and (new.verified_by is not null or new.verified_at is not null) then
      raise exception 'confirm_floor: an unconfirmed claim cannot carry verification';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_claim_confirm_floor() from public, anon, authenticated;

create trigger student_claims_confirm_floor
  before insert or update on public.student_claims
  for each row execute function public.enforce_claim_confirm_floor();

-- ── RLS + grants ─────────────────────────────────────────────────────────────
alter table public.student_claims enable row level security;

revoke all on public.student_claims from anon, authenticated;
grant select, insert, update on public.student_claims to authenticated;

-- Reads mirror students SELECT (ADR 0011): school-wide for staff roles, never
-- a bare is_member — a Phase-2 parent membership must not read every child's
-- claims (parents get own-children reads with the Phase-2 design).
create policy student_claims_select_staff on public.student_claims
  for select using (
    public.is_member(school_id)
    and public.has_role(school_id, array['principal', 'office', 'counselor', 'teacher'])
  );

-- Writes mirror students writes: the division rule (privileged roles school-
-- wide; a teacher inside her class_assignments divisions) — the same authority
-- the capturer-authority rule (ADR 0012) reasons about.
create policy student_claims_insert_division on public.student_claims
  for insert with check (
    public.is_member(school_id)
    and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

create policy student_claims_update_division on public.student_claims
  for update using (
    public.is_member(school_id)
    and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  ) with check (
    public.is_member(school_id)
    and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

-- ── verification_tasks.claim_id gains its real FK now that the target exists ─
alter table public.verification_tasks
  add constraint verification_tasks_claim_fk
  foreign key (claim_id, school_id)
  references public.student_claims(id, school_id) on delete set null (claim_id);
