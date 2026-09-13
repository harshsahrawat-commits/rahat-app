-- M2 (1/n): the append-only events ledger — Rahat's audit + history spine.
--
-- Every meaningful change to a school's data lands a row here: who did it, when,
-- to which entity, and (for corrections) the prior value. This is a PARALLEL
-- AUDIT LEDGER, not event-sourcing — the entity tables stay the current-state
-- system of record; you never replay a student from this log. Two layers write
-- to it:
--   1. App-level `recordEvent()` (lib/events.ts) at each server-action success
--      site — the actor-attributed "who did what" record.
--   2. A DB-enforced history trigger on marks/attendance (below) that captures
--      the PRIOR row on every UPDATE/DELETE — the floor that holds even against
--      raw SQL, so a correction can never silently erase what came before.
--
-- Immutability is enforced three ways (defense in depth): no UPDATE/DELETE grant
-- to authenticated, RLS with insert+select policies only (no update/delete
-- policy), and a before-update/delete trigger that raises for EVERY role
-- (including the table owner / service_role / a raw psql session).
--
-- Additive and low-risk: a new table + two triggers on marks/attendance. No
-- existing row is moved or rewritten; the entity tables behave exactly as before
-- (a correction still overwrites the live row) — the prior value is now also
-- preserved here.

-- ── events: append-only ledger ───────────────────────────────────────────────
-- id is a bigint identity: this is an ordered ledger, not a tenant entity, so a
-- monotonic key is the right shape. school_id is the tenancy anchor (RLS keys on
-- it). actor_id is nullable: extraction/raw-SQL events are system-authored, and
-- a deleted staff member's events survive with a null actor (the audit envelope
-- outlives the person). entity_id is nullable so aggregate events (e.g. a roster
-- import) need not point at a single row. source_document_id is a forward seam
-- for the documents table (a later M2 migration adds the FK); nullable now.
create table public.events (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  actor_id uuid references public.staff(id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  payload jsonb not null default '{}'::jsonb,
  source_document_id uuid, -- FK to documents added in a later M2 migration
  created_at timestamptz not null default now()
);
alter table public.events enable row level security;

-- "history of this entity" (school_id, entity_type, entity_id) and "recent
-- activity" (school_id, created_at) are the two read shapes.
create index events_school_entity_idx on public.events(school_id, entity_type, entity_id);
create index events_school_created_idx on public.events(school_id, created_at desc);

-- ── grants + RLS: members read & insert their school's events; never mutate ───
-- Auto-expose was disabled at project creation, so privileges are explicit. We
-- grant only select + insert — deliberately NOT update/delete — and revoke all
-- first to strip any default-privilege grant. RLS then scopes every row to the
-- caller's school.
revoke all on public.events from anon, authenticated;
grant select, insert on public.events to authenticated;

create policy events_member_read on public.events for select
  using (public.is_member(school_id));
create policy events_member_insert on public.events for insert
  with check (public.is_member(school_id));

-- ── append-only enforcement: a trigger that raises on UPDATE/DELETE ──────────
-- The grant + RLS above already block authenticated from mutating a row. This
-- trigger is the floor BELOW that: it fires for every role, so even the table
-- owner, the service_role (which bypasses RLS), or a raw psql session cannot
-- rewrite or erase history. An append-only INSERT ledger is what makes the log
-- tamper-evident without hash-chaining (ADR 0006 keeps hash-chaining deferred).
create or replace function public.events_block_mutation() returns trigger
  language plpgsql set search_path = '' as $$
begin
  raise exception 'events is append-only; % is not allowed', tg_op
    using errcode = 'restrict_violation';
end;
$$;

create trigger events_no_update before update on public.events
  for each row execute function public.events_block_mutation();
create trigger events_no_delete before delete on public.events
  for each row execute function public.events_block_mutation();

-- ── DB-enforced history floor on marks & attendance ──────────────────────────
-- These are the autosave/correction paths (upsertMark, markAttendance, clearMark):
-- the highest-frequency writes and the ones where "a correction silently erased
-- the prior value" actually bites. The app emits a richer actor-attributed event
-- on top, but THIS trigger is the guarantee: every UPDATE writes the pre-change
-- row to events as `<entity>.superseded`, every DELETE as `<entity>.deleted`.
-- SECURITY DEFINER so it can insert into events regardless of who triggered the
-- change (the floor must hold for a raw UPDATE by a non-member too); the actor is
-- resolved from auth.uid() when there is one (a logged-in teacher), null when
-- there isn't (raw SQL). INSERT is deliberately NOT logged here — a fresh value
-- has no prior state to preserve; its actor-attributed event comes from the app.
create or replace function public.log_entity_history() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid;
  v_label text := tg_argv[0];
begin
  select st.id into v_actor
  from public.staff st
  where st.user_id = auth.uid() and st.school_id = old.school_id
  limit 1;

  insert into public.events (school_id, actor_id, entity_type, entity_id, action, payload)
  values (
    old.school_id,
    v_actor,
    v_label,
    old.id,
    v_label || case when tg_op = 'DELETE' then '.deleted' else '.superseded' end,
    to_jsonb(old)
  );

  return null; -- AFTER trigger: return value is ignored
end;
$$;

revoke execute on function public.log_entity_history() from public, anon, authenticated;

create trigger marks_history after update or delete on public.marks
  for each row execute function public.log_entity_history('mark');
create trigger attendance_history after update or delete on public.attendance
  for each row execute function public.log_entity_history('attendance');
