-- Reverse of 20261224120000_why_a_put_back_plan_left_a_record.sql: the record
-- of a plan put back says only 'put_back' or 'changed_since' again, as
-- 20261128140000 made it. A record marked 'kept' loses its mark and its
-- reason, which is how such a record was left before the migration.

set lock_timeout = '10s';

-- The guard holds a mark once written, so it goes before the marks do.
drop trigger case_applied_changes_guard on public.case_applied_changes;

alter table public.case_applied_changes drop constraint case_applied_changes_put_back_why_check;
update public.case_applied_changes set put_back = null where put_back = 'kept';

alter table public.case_applied_changes
  drop constraint case_applied_changes_put_back_check,
  add constraint case_applied_changes_put_back_check check (put_back is null or put_back in ('put_back', 'changed_since')),
  drop column put_back_why;

comment on column public.case_applied_changes.put_back is null;
comment on table public.case_applied_changes is
  'Each record of the school''s Rahat that applying a plan added or changed (docs/adapting-plan.md, section 5.5), in the order it was written: its table and key, a plain line for the Rahat team, and the row as it was before and after, so the plan can be put back as one step; then whether put back did so, or left it because it changed since. Never changes but for that outcome, filled once. Read by the Rahat team through case_rows(); written only by the applying.';

create trigger case_applied_changes_guard before insert or update on public.case_applied_changes
  for each row execute function public.case_row_guard(
    'fixed:application_id', 'fixed:position', 'fixed:table_name', 'fixed:row_key', 'fixed:summary',
    'fixed:before', 'fixed:after', 'once:put_back'
  );

reset lock_timeout;
