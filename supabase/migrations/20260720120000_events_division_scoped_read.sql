-- Close the events-ledger cross-division read leak (finding #8).
--
-- The problem: marks and attendance are DIVISION-scoped by RLS — a primary-only
-- teacher cannot read a secondary student's mark or attendance row (ADR 0008).
-- But every mark/attendance change also lands a row in public.events, and the
-- only SELECT policy on events was `is_member(school_id)` — SCHOOL-WIDE. So the
-- division-private value leaked two ways:
--   1. the app's `mark.recorded` / `attendance.recorded` events (which used to
--      carry obtained_marks / status), and
--   2. the DB history trigger `log_entity_history`, which writes the full prior
--      row (`to_jsonb(old)` — value included) on every UPDATE/DELETE.
-- Any member could `select * from events` and read every division's academic
-- values, contradicting the documented invariant (ADR 0008/0011: student
-- IDENTITY is school-wide, but marks/attendance stay division-scoped).
--
-- The fix: division-scope the READ of mark/attendance events, while keeping the
-- audit ledger's full fidelity. The append-only history trigger is UNCHANGED —
-- it still records the prior value on every correction, so the tamper-evident
-- floor is intact; this policy only decides who may READ those rows back. Events
-- whose entity_type is NOT 'mark'/'attendance' stay school-wide as before.
--
-- Why the division comes from `payload->>'division'`: both `marks` and
-- `attendance` have a `division` column, so the trigger's `to_jsonb(old)` payload
-- already carries a `division` key, and the app now stamps `division` into its
-- own mark/attendance event payloads too (see app/actions/marks.ts and
-- app/actions/attendance.ts). A mark/attendance event with no division in its
-- payload fails closed — only a privileged role can read it — which is the safe
-- default. `in_division()` / `has_role()` are the same SECURITY DEFINER helpers
-- the marks/attendance table policies use, so the events read now matches the
-- exact division rule those rows are governed by.
--
-- Additive and low-risk: one SELECT policy swap on events. No change to the
-- insert policy, the grants, the append-only mutation triggers, or
-- log_entity_history — so the static append-only guards in
-- supabase/migrations.test.ts and the append-only RLS assertions still hold.

-- Atomic swap: drop the old school-wide read and recreate the scoped one in the
-- same file (per the migration runbook's RLS-swap atomicity rule — never a window
-- with both policies, nor with neither).
drop policy events_member_read on public.events;

create policy events_member_read on public.events for select
  using (
    public.is_member(school_id)
    and (
      -- Non-academic events (student.created, document.committed, a class-level
      -- attendance.bulk_present, …) stay school-wide readable, as before.
      entity_type not in ('mark', 'attendance')
      -- Privileged roles read every division's academic events…
      or public.has_role(school_id, array['principal', 'office', 'counselor'])
      -- …and a teacher reads only the events for her own division(s).
      or public.in_division(school_id, payload->>'division')
    )
  );
