-- Capability 6, A17: before anything is called a gap, the Rahat team checks
-- what Rahat already has (docs/adapting-plan.md, section 8; the plan's
-- database change 8).
--
-- The founder, 28 November 2026: before planning from a school's answers,
-- first look at what Rahat already has (the code, the code graph, the shared
-- development memory and the product map), so the plan never lists as "not
-- done yet" something Rahat does already, or something a module another
-- school switched on already does. Each gap now carries that check:
--
--   case_findings.library_mark: 'built' (Rahat already does it),
--   'partly_built' (Rahat does part of it) or 'new'; library_found: what the
--   check found, or where it looked; and who marked it and when, stamped by
--   case_row_guard() like a correction. The plan waits while a gap is
--   unmarked or marked 'built' (lib/adapting/plan.ts); the plan page sorts a
--   gap Rahat already does again as a finding that fits, at its place, and
--   that finding keeps the check, so the case still shows what was found,
--   by whom and when. A check is made only by changing a finding, never when
--   it is added; a finding sorted again, reworded or whose need is reworded
--   loses its check, since the check was of the old words; a check taken
--   back leaves no stamp of who made it; and the owner's answer, given only
--   after a check, goes with the check whenever the check is emptied or
--   changes its mark, since it answered that check.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. Four new columns nobody reads yet
-- and empty on every row, a check that holds on every row as it stands, the
-- findings' guard made again with one more stamp, and a trigger that only
-- empties the new columns. Its reverse is in supabase/reverse/.

set lock_timeout = '10s';

alter table public.case_findings
  add column library_mark text,
  add column library_found text,
  add column library_marked_at timestamptz,
  add column library_marked_by uuid references auth.users(id) on delete set null;

-- A check sits on a gap, or on the finding that fits which a gap Rahat
-- already does became.
alter table public.case_findings add constraint case_findings_library_check check (
  (library_mark is null and library_found is null)
  or (library_found is not null
      and library_found = btrim(library_found)
      and char_length(library_found) between 1 and 2000
      and ((outcome is not distinct from 'gap' and library_mark in ('built', 'partly_built', 'new'))
           or (outcome is not distinct from 'fits' and library_mark = 'built')))
);
create index case_findings_library_marked_by_idx on public.case_findings (library_marked_by)
  where library_marked_by is not null;

comment on column public.case_findings.library_mark is
  'For a gap, or a finding that fits which a gap Rahat already does became: what the Rahat team found Rahat already has, ''built'', ''partly_built'' or ''new'', after looking at the code, the code graph, the shared development memory and the product map (docs/adapting-plan.md, section 8, A17). Emptied when the finding is sorted again (except that one way) or its need reworded.';
comment on column public.case_findings.library_found is
  'For a gap the Rahat team checked: what it found, or where it looked, in plain words.';

-- The findings' guard, made again with the check's stamp: who marked it and
-- when, as the signed-in member, never written by hand.
drop trigger case_findings_guard on public.case_findings;
create trigger case_findings_guard before insert or update on public.case_findings
  for each row execute function public.case_row_guard(
    'fixed:source_id', 'fixed:page', 'fixed:words',
    'keep:sentence:read_sentence', 'keep:kind:read_kind',
    'edit:corrected_at:corrected_by:sentence:kind', 'mark:struck_at:struck_by',
    'edit:library_marked_at:library_marked_by:library_mark:library_found'
  );

-- A finding is never born checked. One sorted again, reworded or whose need
-- is reworded loses its check: the check was of the words as they stood.
-- The one sorting again that keeps it is the check's own: a gap the team
-- found Rahat already does, sorted as a finding that fits in the same
-- change, with its words unchanged; no other finding that fits is checked.
-- A check taken back takes its stamp with it. And the owner's answer goes
-- whenever the check it answered is emptied or changes its mark. Fires
-- after the guard (triggers run in the order of their names), so the guard
-- has already stamped this change.
create or replace function public.case_findings_library_resets() returns trigger
language plpgsql set search_path = '' as $$
declare
  found_built boolean := tg_op = 'UPDATE'
    and old.outcome is not distinct from 'gap'
    and new.outcome is not distinct from 'fits'
    and new.library_mark is not distinct from 'built'
    and new.sentence is not distinct from old.sentence;
begin
  if tg_op = 'INSERT'
     or new.library_mark is null
     or (not found_built
         and ((new.outcome, new.gap_why, new.sentence) is distinct from (old.outcome, old.gap_why, old.sentence)
              -- a finding that fits is checked only by being a gap the team found Rahat already does
              or (new.outcome is not distinct from 'fits' and old.library_mark is null))) then
    new.library_mark := null;
    new.library_found := null;
    new.library_marked_at := null;
    new.library_marked_by := null;
  end if;
  if tg_op = 'UPDATE' and old.library_mark is not null
     and new.library_mark is distinct from old.library_mark then
    new.owner_answer := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.case_findings_library_resets() from public, anon, authenticated, service_role;
comment on function public.case_findings_library_resets() is
  'Empties a finding''s check of what Rahat already has when the finding is added, sorted again (except a gap sorted as a finding that fits because Rahat already does it) or reworded, or its need reworded, and the check''s stamp when it is taken back; empties the owner''s answer when the check it answered is emptied or changes its mark (docs/adapting-plan.md, section 8, A17). Fired only by its trigger.';
create trigger case_findings_library_resets before insert or update on public.case_findings
  for each row execute function public.case_findings_library_resets();

reset lock_timeout;
