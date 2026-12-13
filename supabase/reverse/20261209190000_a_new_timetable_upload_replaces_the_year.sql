-- Reverse of migration 20261209190000_a_new_timetable_upload_replaces_the_year.sql:
-- takes out the timetable upload's replace and the reason it calls a
-- substitution off, leaving the schema as the migrations before it left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The functions only write lessons and substitutions, which
-- stay; the lessons' one_time mark goes (it only says which lessons a new
-- upload leaves alone). A substitution called off as 'timetable_replaced' would no longer
-- fit the reasons, so the narrower check is added back only when none
-- carries it; with such rows, it stops and says so, and nothing changes.
--
-- HOW TO USE IT, only if the replace has to come out: deploy application
-- code that no longer calls replace_timetable() first (the upload's Save
-- would fail without it); then copy this file to a new timestamped migration
-- and promote it like any other.

set lock_timeout = '10s';

do $$
begin
  if exists (select 1 from public.substitutions where cancelled_why = 'timetable_replaced') then
    raise exception 'substitutions were called off by a timetable upload; the reverse would lose why';
  end if;
end;
$$;

alter table public.lessons drop column one_time;
drop function public.replace_timetable(uuid, uuid, jsonb);
drop function public.replace_timetable_add(uuid, uuid, int, uuid, uuid, int, uuid, uuid, date, date);

alter table public.substitutions drop constraint substitutions_cancelled_why_check;
alter table public.substitutions add constraint substitutions_cancelled_why_check
  check (cancelled_why is null or cancelled_why in ('changed', 'absence_withdrawn', 'substitute_away', 'lesson_ended', 'cancelled', 'school_closed', 'plan_applied', 'plan_ended', 'notice_plan'));

reset lock_timeout;
