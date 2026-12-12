-- Reverse of migration 20261209150000_the_admin_corrects_an_emergency_pay_answer.sql:
-- removes correct_emergency_pay(), leave_corrections_after_pay() and the guard
-- on the correction's line in the events ledger, and the
-- corrected_by and corrected_at columns of leave_emergencies.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Who corrected an answer and when. An answer the admin
-- corrected keeps the answer and the leave days it has now; the approver's
-- own answer (decided_by, decided_at) stays. Each correction stays in the
-- events ledger.
--
-- WHEN TO RUN IT. Only once the code that calls correct_emergency_pay() or
-- leave_corrections_after_pay(), or reads corrected_by or corrected_at
-- (app/actions/leave.ts, app/[school]/admin/leave/, app/[school]/leave/
-- emergency-read.ts, lib/pay/), is gone from the deployed app: with that code
-- live, the admin's Leave page, her news and the salaries news would fail to
-- open, since a failed read is shown as an error.

set lock_timeout = '10s';

drop trigger leave_emergency_corrected_line_guard on public.events;
drop function public.leave_emergency_corrected_line_guard();
drop function public.leave_corrections_after_pay(uuid, timestamptz);
drop function public.correct_emergency_pay(uuid, boolean);

drop index public.leave_emergencies_corrected_by_idx;
alter table public.leave_emergencies
  drop constraint leave_emergencies_corrected_check,
  drop constraint leave_emergencies_corrected_by_fkey,
  drop column corrected_at,
  drop column corrected_by;
comment on table public.leave_emergencies is
  'A same-day absence that is leave (docs/leave.md, "Same-day emergency leave"; the owner, 20 November 2026): its days, the reason picked, her own words, and whoever approves her leave deciding once, within 14 days, paid leave or leave without pay. Read by herself, her approvers of today, the principal and the admin; written only by report_absence() and decide_emergency_pay(). Nothing is deleted.';
