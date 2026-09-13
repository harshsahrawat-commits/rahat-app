-- Four floors, one file: the staff-role vocabulary, the events ledger's read
-- surface, the provenance registry's mutation surface, and the last guardians
-- delete grant. Each section closes a fix-list item and each is safe TODAY,
-- with the evidence stated inline rather than assumed.
--
-- §1  staff.role floor (F1)          — an out-of-vocabulary staff row stops being
--                                      representable, so a 'parent' membership
--                                      cannot be minted into the staff table.
-- §2  events ledger (F1 + F26)       — the ledger becomes write-only through the
--                                      API: no member reads it back.
-- §3  identity_claims (F28)          — the FOR ALL policy splits into SELECT +
--                                      INSERT; provenance becomes append-only.
-- §4  guardians (F29)                — the delete GRANT that outlived the delete
--                                      POLICY is revoked.
--
-- Why no live code path breaks:
--   * `recordEvent` (lib/events.ts:39) is the ONLY `.from("events")` in the
--     TypeScript tree. It inserts through PostgREST with `returning=minimal`
--     and chains no `.select()`, so INSERT alone is enough — §2 takes nothing
--     it uses. `log_entity_history()` and `commit_document_identity()` insert
--     into events too; neither reads events back.
--   * `commit_document_identity` is `security invoker`
--     (20260706140000:108), so it touches identity_claims AS THE CALLER. Its two
--     legs are an INSERT ... on conflict do nothing (20260706140000:217) and a
--     SELECT of the current holder (:231) — both preserved verbatim by §3,
--     including the in-division teacher leg the capturer depends on. `do
--     nothing` needs only INSERT privilege (a `do update` would need UPDATE);
--     nothing anywhere updates or deletes a claim.
--   * Zero TypeScript paths touch identity_claims at all — the only hits are
--     generated rows in lib/supabase/database.types.ts.
--   * No code path deletes a guardian; no TypeScript file queries the table.
--
-- Atomicity: every drop is adjacent to its recreate in this one file, so there
-- is never a window with both policies nor with neither — the migration
-- runbook's RLS-swap rule, same shape as 20260720120000 and 20260727120000.

-- ─── §1 staff.role floor (F1) ────────────────────────────────────────────────
-- staff.role shipped as plain `text not null` with nothing enforcing it
-- (20260627120001:39, and the column comment says the vocabulary is a
-- convention). Every role-gated policy in the schema reads that column through
-- has_role(), so an arbitrary string in it is an arbitrary membership kind
-- inside the tenancy model.
--
-- 'parent' goes first. A parent-as-staff row would satisfy is_member() and so
-- read the events ledger, the documents extraction JSON and the storage bucket
-- — ADR 0012's Phase-2 blocker. The founder's ruling (2026-08-01) chose the
-- non-staff parent model: a parent account is never a staff row, so the code
-- must not exist in the staff-role vocabulary at all.
delete from public.vocab
  where school_id is null and domain = 'role' and code = 'parent';

-- The check validates against GLOBAL vocab only (`school_id is null`), and that
-- is deliberate. vocab_admin_write (20260627120001:160) lets a school principal
-- INSERT school-scoped vocab rows through the API, and is_member() passes for a
-- staff row carrying ANY role string — so validating against school-scoped
-- vocab would let a principal mint arbitrary member roles for her own school,
-- which is the hole this trigger exists to close. Global vocab is API-read-only
-- (vocab_admin_write requires `school_id is not null`), so widening the staff
-- role set is a migration, not a data insert.
create or replace function public.staff_role_in_vocab()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.vocab v
    where v.school_id is null and v.domain = 'role' and v.code = new.role
  ) then
    raise exception 'staff.role % is not in the global role vocabulary', new.role
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.staff_role_in_vocab() from public, anon, authenticated;

create trigger staff_role_vocab_check
  before insert or update on public.staff
  for each row execute function public.staff_role_in_vocab();

-- ─── §2 the events ledger goes write-only through the API (F1 + F26) ─────────
-- State, not pace: Rahat shows what is true, never how fast a teacher worked.
-- The ledger's created_at + actor_id on academic events is exactly the surface
-- that would let an administrator reconstruct a teacher's work timing, and its
-- student.created payloads carry a child's name. Nothing in the product reads
-- it — see the header — so the read comes off now rather than after a UI has
-- quietly grown to depend on it. The provenance UI that will eventually show
-- "who changed this" must consciously design its own read surface (a scoped
-- view or a definer function), not inherit a school-wide select.
--
-- What stays: events_member_insert, the INSERT grant, both block-mutation
-- triggers (events_no_update / events_no_delete), and the marks/attendance
-- history triggers. The append-only floor is untouched — this governs only who
-- may read rows back. service_role (bypassrls) and the owner connection still
-- read the whole ledger, which is where support and provenance work happens.
drop policy events_member_read on public.events;
revoke select on public.events from authenticated;

-- ─── §3 identity_claims: append-only provenance (F28) ────────────────────────
-- identity_claims shipped with a single FOR ALL policy (20260629140000:167-179)
-- against a full select/insert/update/delete grant (:135). One `for all` policy
-- written for the READ silently governed the destructive commands too — the bug
-- class ADR 0011 caught on students and 20260727120000 closed on guardians. The
-- blast radius here is the external-ID registry: an in-division teacher could
-- delete the admission-number claim that proves which child a number belongs
-- to, and the register-conflict alarm in commit_document_identity would then
-- happily hand the number to someone else.
--
-- The predicate below is copied VERBATIM from the dropped policy. The
-- in_division leg is load-bearing, not legacy: commit_document_identity runs
-- security invoker, so a teacher capturing a document writes her claim through
-- exactly that leg.
drop policy identity_claims_school_scope on public.identity_claims;

create policy identity_claims_select_scope on public.identity_claims for select
  using (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

create policy identity_claims_insert_scope on public.identity_claims for insert
  with check (
    public.is_member(school_id) and (
      public.has_role(school_id, array['principal', 'office', 'counselor'])
      or public.in_division(school_id, division)
    )
  );

-- No UPDATE policy and no DELETE policy: provenance is append-only. A claim is
-- superseded by a new row, never rewritten. The grants come off too, so the
-- floor holds one layer below RLS as well — the command is refused outright for
-- authenticated, not merely matched against zero rows.
revoke update, delete on public.identity_claims from authenticated;

-- ─── §4 guardians: the delete grant outlived the delete policy (F29) ─────────
-- 20260727120000 removed every DELETE policy from guardians and said so — but
-- deliberately left the older delete GRANT in place, on the reasoning that a
-- grant without a policy matches zero rows. True, and one policy mistake away
-- from being untrue. A family must not be able to vanish from the school's
-- record, so the grant comes off and the floor stops depending on the absence
-- of a policy nobody has written yet.
revoke delete on public.guardians from authenticated;
