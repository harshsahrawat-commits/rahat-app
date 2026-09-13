-- M2 (2/n): documents (immutable evidence) + document_links (provenance edges).
--
-- The structure-first KB (ADR 0006) treats relational Postgres as the system of
-- record and DOCUMENTS as the immutable evidence that justifies a fact. This
-- migration lands the two evidence tables + closes the forward seam left on the
-- events ledger:
--   * `documents`   — one row per captured blob: content-hash deduped per school,
--     full_text for search, an `extraction` staging area, and a status machine.
--     The blob itself lives in Storage (a private `documents` bucket, configured
--     separately via the Storage admin API — `postgres` can't own storage.objects
--     policies, so that is NOT a db-push migration).
--   * `document_links` — the permanent provenance edge written ONLY at commit:
--     "this field of this entity came from this region of this document".
--   * `events.source_document_id` gets its FK to documents now (PR 1 left it a
--     nullable column without the FK, as a forward seam).
--
-- Additive: new tables + one nullable FK on events. No existing row changes. No
-- writers yet — document_links rows are written at the ingestion commit (M3); the
-- table + RLS exist now so that path has somewhere typed and tenant-safe to land.

-- ── documents: immutable evidence, content-hash deduped per school ────────────
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  storage_path text not null,
  content_hash text not null, -- sha256 of the blob; unique per school => dedup
  mime text,
  byte_size bigint,
  doc_type text, -- vocab-backed later; null until classified
  classification text,
  sensitivity_tier text, -- identity|academic|financial|health|general (gated in a later milestone)
  classifier_confidence numeric,
  full_text text, -- OCR'd text; the only document column ever indexed for search
  extraction jsonb, -- per-field {value, confidence, source_region} staging area
  resolved_links jsonb, -- transient pre-commit resolution candidates
  extraction_status text not null default 'pending'
    check (extraction_status in ('pending', 'extracted', 'staged', 'reviewed', 'committed', 'rejected')),
  review_status text,
  uploaded_by uuid references public.staff(id) on delete set null,
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, content_hash),
  unique (id, school_id) -- composite tenancy key so child FKs bind (id, school_id)
);
alter table public.documents enable row level security;
create index documents_school_idx on public.documents(school_id);
create index documents_school_status_idx on public.documents(school_id, extraction_status);
create trigger documents_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

-- ── document_links: the permanent provenance edge (written at commit) ─────────
-- entity_type/entity_id is a polymorphic soft-ref (no FK — it points at any of
-- students/marks/identity_claims/…). The document_id FK is composite on
-- (document_id, school_id) so a link can never cite another school's document.
create table public.document_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  document_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  field text,
  source_region jsonb, -- bbox/crop on the source document
  confidence numeric,
  created_at timestamptz not null default now(),
  foreign key (document_id, school_id) references public.documents(id, school_id) on delete cascade
);
alter table public.document_links enable row level security;
create index document_links_school_document_idx on public.document_links(school_id, document_id);
create index document_links_school_entity_idx on public.document_links(school_id, entity_type, entity_id);

-- ── grants + RLS: members read & write their school's evidence ────────────────
-- School-wide (is_member), not division-scoped: a document can justify facts
-- across divisions, and sensitivity-tier masking is a later milestone (the
-- sensitivity_tier column is here for it). Mirrors classes/assessments scope.
grant select, insert, update, delete on public.documents to authenticated;
grant select, insert, update, delete on public.document_links to authenticated;

create policy documents_school_member on public.documents for all
  using (public.is_member(school_id))
  with check (public.is_member(school_id));

create policy document_links_school_member on public.document_links for all
  using (public.is_member(school_id))
  with check (public.is_member(school_id));

-- ── close the events → documents seam (PR 1 left the column without the FK) ───
-- Plain FK + ON DELETE SET NULL: a redacted/removed document nulls the citation
-- but leaves the events envelope intact. Tenancy of the event stays its school_id.
alter table public.events
  add constraint events_source_document_fkey
  foreign key (source_document_id) references public.documents(id) on delete set null;
