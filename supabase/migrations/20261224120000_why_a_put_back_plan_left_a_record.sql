-- Why putting a school's plan back left a record as it is (#1116).
--
-- When the Rahat team puts a school's week-two plan back, some records stay
-- on purpose. Mr Das, whom the plan put in Finance, was since given the
-- Payslips job, so he stays in Finance and Finance stays on; the staff and
-- children a plan loaded, and the periods, rooms and subjects of its week,
-- always stay. The team's command says why at that moment, but the
-- case's own record could only say 'put_back' or 'changed_since', so such a
-- record was left with no mark and its reason was kept nowhere
-- (20261128140000_case_plan_applied.sql). From here it says 'kept', with the
-- reason in put_back_why, written once like the mark itself.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. One more column, empty in every row
-- there is, and one more value the mark may take. The applying written before
-- it never writes 'kept' and goes on as it did; case_rows() hands the Rahat
-- team every column of the row, so it needs no change. Its reverse is in
-- supabase/reverse/.

set lock_timeout = '10s';

alter table public.case_applied_changes
  -- One plain line for the Rahat team: "holds one of its jobs now".
  add column put_back_why text,
  drop constraint case_applied_changes_put_back_check,
  add constraint case_applied_changes_put_back_check
    check (put_back is null or put_back in ('put_back', 'changed_since', 'kept')),
  -- A record kept says why, and only such a record does: the other two marks
  -- say it by themselves.
  add constraint case_applied_changes_put_back_why_check check (
    (put_back_why is not null) = (put_back is not null and put_back = 'kept')
    and (put_back_why is null or (put_back_why = btrim(put_back_why) and char_length(put_back_why) between 1 and 500))
  );

comment on column public.case_applied_changes.put_back is
  'Once the plan was put back: put_back; or left as it was, because it changed after the batch wrote it (changed_since) or left on purpose (kept, with why in put_back_why). Filled once.';
comment on column public.case_applied_changes.put_back_why is
  'Why a record was kept when the plan was put back, one plain line for the Rahat team, such as a Finance member given the Payslips job since (#1116). There exactly when put_back is kept; filled once.';
comment on table public.case_applied_changes is
  'Each record of the school''s Rahat that applying a plan added or changed (docs/adapting-plan.md, section 5.5), in the order it was written: its table and key, a plain line for the Rahat team, and the row as it was before and after, so the plan can be put back as one step; then whether put back did so, or left it because it changed since, or left it on purpose, and why. Never changes but for that outcome, filled once. Read by the Rahat team through case_rows(); written only by the applying.';

-- The reason is filled once, like the mark.
drop trigger case_applied_changes_guard on public.case_applied_changes;
create trigger case_applied_changes_guard before insert or update on public.case_applied_changes
  for each row execute function public.case_row_guard(
    'fixed:application_id', 'fixed:position', 'fixed:table_name', 'fixed:row_key', 'fixed:summary',
    'fixed:before', 'fixed:after', 'once:put_back', 'once:put_back_why'
  );

reset lock_timeout;
