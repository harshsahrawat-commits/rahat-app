-- Reverse of migration 20261222070000_year_planner_erased_once_read_in.sql:
-- a year planner's pages stay in the school-guides bucket for good again, as
-- 20261030140000 kept them, and a calendar row never changes but for a
-- removal marked once.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Which planner pages were erased, how often the clock tried
-- each, and the fingerprints of their bytes. The bytes themselves were removed through the Storage API and
-- do not come back: the calendar page then offers a link to such a page that
-- opens nothing. Run it before any planner was erased, or accept that.

set lock_timeout = '10s';

drop function public.calendar_unrecorded_planner_pages(integer);
drop function public.calendar_planner_pages_read(jsonb);
drop function public.calendar_planner_pages_erased(jsonb);
drop function public.calendar_claim_read_planners(integer);

create or replace function public.calendar_row_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Nested, so the tables with no removal stamp never read one.
  if tg_table_name in ('calendar_weeks', 'calendar_days') then
    if old.removed_at is null and new.removed_at is not null
       and (to_jsonb(new) - 'removed_at' - 'removed_by') = (to_jsonb(old) - 'removed_at' - 'removed_by') then
      return new;
    end if;
  end if;
  raise exception 'a calendar row is never changed: a change is a new row, and a removal is marked once'
    using errcode = 'check_violation', hint = 'calendar_row_fixed';
end;
$$;

drop index public.calendar_files_erasing_idx;
drop index public.calendar_days_source_file_idx;

alter table public.calendar_files
  drop constraint calendar_files_sha256_check,
  drop constraint calendar_files_erase_check,
  drop constraint calendar_files_erase_tries_check,
  drop column erase_tries,
  drop column sha256,
  drop column erased_at,
  drop column erasing_since;

comment on table public.calendar_files is
  'A page of a session''s year planner as the admin uploaded it, in the private bucket school-guides; the newest upload is the planner, the earlier ones its records; write-once.';
