-- M2 (3/n): consents — parental consent as first-class, never-deletable data.
--
-- DPDP (India's data-protection law) treats every student as potentially a minor,
-- so holding their data needs recorded consent. Architecture (ADR 0006 / the KB
-- design): consent is DATA, not a setting — captured at admission as a row, and a
-- withdrawal is a STAMP (withdrawn_at), never a delete. The legal *values* (what
-- counts as "verifiable", retention, exact purpose wording) get filled by counsel
-- later as vocab; this migration lands the SHAPE + the never-deletable guarantee,
-- which is cheap now and expensive to retrofit once documents are pouring in.
--
-- No writers yet — capture/withdraw actions + UI arrive with M4. The table, RLS,
-- and the delete-floor exist now so that work has a tenant-safe, audit-correct
-- place to land. Additive: one new table; no existing row changes.

-- ── consents: append-style consent records (withdrawal = a stamp) ─────────────
-- student_id carries the composite tenancy FK; evidence_document_id (the signed
-- form, if any) is a plain FK so ON DELETE SET NULL can null the citation without
-- touching the NOT NULL school_id. No unique(student, purpose): a student accrues
-- a history of consent/withdrawal rows over time.
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  purpose text not null, -- consent_purpose vocab later; counsel fills the values
  lawful_basis text not null default 'parental_consent',
  method text, -- how it was captured: paper form, verbal+witness, e-sign…
  captured_by uuid references public.staff(id) on delete set null,
  evidence_document_id uuid references public.documents(id) on delete set null,
  consented_at timestamptz not null default now(),
  withdrawn_at timestamptz, -- a stamp; withdrawal never deletes the record
  withdrawal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);
alter table public.consents enable row level security;
create index consents_school_student_idx on public.consents(school_id, student_id);
create trigger consents_updated_at before update on public.consents
  for each row execute function public.set_updated_at();

-- ── grants + RLS: privileged roles only; INSERT/SELECT/UPDATE, never DELETE ───
-- Consent is admin/compliance data — principal/office/counselor manage it (the
-- same privileged set that sees every student); teachers don't. DELETE is
-- withheld at every layer (grant, policy, trigger) so a withdrawal can only ever
-- be a stamp, and the consent trail can't be erased.
revoke all on public.consents from anon, authenticated;
grant select, insert, update on public.consents to authenticated;

create policy consents_admin_read on public.consents for select
  using (public.has_role(school_id, array['principal', 'office', 'counselor']));
create policy consents_admin_insert on public.consents for insert
  with check (public.has_role(school_id, array['principal', 'office', 'counselor']));
create policy consents_admin_update on public.consents for update
  using (public.has_role(school_id, array['principal', 'office', 'counselor']))
  with check (public.has_role(school_id, array['principal', 'office', 'counselor']));
-- No delete policy — combined with the revoked grant, RLS denies delete too.

-- ── delete floor: a trigger that raises for every role (incl. the owner) ──────
-- The grant + missing policy already stop authenticated. This is the floor below
-- that: a withdrawal is a stamp; a consent record is never destroyed, even from a
-- raw, fully-privileged session.
create or replace function public.consents_block_delete() returns trigger
  language plpgsql set search_path = '' as $$
begin
  raise exception 'consents are append-only; withdraw (stamp withdrawn_at), do not delete'
    using errcode = 'restrict_violation';
end;
$$;

create trigger consents_no_delete before delete on public.consents
  for each row execute function public.consents_block_delete();
