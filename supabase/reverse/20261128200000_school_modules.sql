-- Reverse of migration 20261128200000_school_modules.sql: the library of
-- modules, the switches per school and the owner's third answer on a gap
-- (capability 6, A16) come out. Both tables and their guard go, and a gap's
-- answer is "for every school" or "not planned" again.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The library and every school's switches with their
-- history, so a module switched on for a school is off for it; and every
-- gap the owner answered "build it for this school", which is left
-- unanswered for the owner to answer again.
--
-- HOW TO USE IT: deploy application code that no longer reads a module's
-- switch or offers the third answer first; then copy this file to a new
-- timestamped migration and promote it like any other.

set lock_timeout = '10s';

drop table public.school_modules;
drop function public.school_modules_guard();
drop table public.rahat_modules;

update public.case_findings set owner_answer = null where owner_answer = 'build_for_this_school';
alter table public.case_findings drop constraint case_findings_gap_check;
alter table public.case_findings add constraint case_findings_gap_check check (
  (gap_why is null or (outcome is not distinct from 'gap' and gap_why = btrim(gap_why) and char_length(gap_why) between 1 and 1000))
  and (owner_answer is null or (outcome is not distinct from 'gap' and owner_answer in ('build_for_every_school', 'not_planned')))
);
