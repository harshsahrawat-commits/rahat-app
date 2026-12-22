-- A data upload is erased once Rahat has read it in (audit F-096; the owner's
-- answer C2 (a), 5 December 2026: "Data uploads deleted once read in").
--
-- The school's year planner is the one upload Rahat stores only to read it
-- into its own records: the admin uploads it on School set-up's Calendar
-- page, Rahat reads its holidays and exam weeks, the admin saves the days she
-- keeps, and nobody opens the planner's pages again. The salary sheet and the
-- timetable upload are read in memory and never stored, and every other
-- stored upload is looked at by people (the welcome guide's book lists, the
-- school's documents and letterheads, signature photos, admission documents,
-- the Workspace, the Rahat team's case files), so they stay as they are.
--
-- So a planner's pages are erased from the private school-guides bucket once
-- its days are saved, and an upload whose days were never saved 30 days after
-- it arrived, as the Workspace's unused uploads are (CLAUDE.md, the second
-- exception to write-once files). Each page's row in calendar_files stays as
-- the record of the upload (its session, page, type, size, when and by whom),
-- with the fingerprint (sha-256) of the bytes Rahat removed. The bytes go
-- through the Storage API, so Rahat's hourly clock does it:
-- calendar_claim_read_planners() claims the pages, so nobody is handed a link
-- to them again, and answers every claimed page not yet confirmed gone; the
-- server reads each one's bytes for the fingerprint, removes them, then
-- confirms with calendar_planner_pages_erased(). The fingerprint is recorded
-- first, with calendar_planner_pages_read(), so it is kept even when the
-- confirming call is late or fails after the bytes are gone. A removal that fails is not
-- confirmed, so a later hour tries it again; each answer counts a try, and
-- pages tried least go first, so a page that keeps failing cannot hold the
-- others back. A page that reached the bucket but was never recorded (the
-- upload stopped before Rahat read it, or a page broke the rules) has no row
-- to keep: 30 days after it arrived, calendar_unrecorded_planner_pages()
-- lists it and the clock removes it too.
--
--   §1 calendar_files gains erasing_since, erased_at, sha256 and erase_tries.
--   §2 calendar_row_guard() lets a planner page be claimed once, counted
--      each time it is tried and marked erased once; nothing else about any
--      calendar row changes.
--   §3 calendar_claim_read_planners(), calendar_planner_pages_read(),
--      calendar_planner_pages_erased() and calendar_unrecorded_planner_pages(),
--      for Rahat's server only.
--
-- Reverse: supabase/reverse/20261222070000_year_planner_erased_once_read_in.sql
-- (bytes already erased do not come back).

-- ─── §1 the record of an erased page ────────────────────────────────────────

alter table public.calendar_files
  -- The clock claimed the page for erasing: from then on nobody is handed a link to it.
  add column erasing_since timestamptz,
  -- Rahat's server confirmed the bytes were gone from the bucket.
  add column erased_at timestamptz,
  -- The fingerprint of the bytes, as hex, recorded before they are removed;
  -- empty when they were already gone when the clock came for them.
  add column sha256 text,
  -- How many times the clock has answered the page for erasing: the least
  -- tried go first, so one that keeps failing cannot hold the others back.
  add column erase_tries integer not null default 0,
  add constraint calendar_files_erase_tries_check check (erase_tries >= 0),
  add constraint calendar_files_erase_check check (erased_at is null or erasing_since is not null),
  add constraint calendar_files_sha256_check
    check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');

comment on table public.calendar_files is
  'A page of a session''s year planner as the admin uploaded it, in the private bucket school-guides; the newest upload is the planner, the earlier ones its records; write-once. Once its days are saved, or 30 days after it arrived if they never were, Rahat''s clock erases its bytes (erasing_since, erased_at) and the row stays as the record, with the fingerprint (sha256) of the bytes removed (audit F-096).';

-- The clock asks, every hour, which uploads have had days saved from them.
create index calendar_days_source_file_idx on public.calendar_days (source_file_id, school_id)
  where source_file_id is not null;
create index calendar_files_erasing_idx on public.calendar_files (erasing_since)
  where erasing_since is not null and erased_at is null;

-- ─── §2 the guard ───────────────────────────────────────────────────────────
-- As before, with one more change allowed: a planner page is claimed for
-- erasing once, counted one more try each time the clock answers it, then
-- marked erased once with its fingerprint. For everyone, the owner
-- connection included; only the functions below do any of it.

create or replace function public.calendar_row_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Nested, so each table reads only the columns it has.
  if tg_table_name in ('calendar_weeks', 'calendar_days') then
    if old.removed_at is null and new.removed_at is not null
       and (to_jsonb(new) - 'removed_at' - 'removed_by') = (to_jsonb(old) - 'removed_at' - 'removed_by') then
      return new;
    end if;
  elsif tg_table_name = 'calendar_files' then
    if old.erasing_since is null and new.erasing_since is not null
       and (to_jsonb(new) - 'erasing_since') = (to_jsonb(old) - 'erasing_since') then
      return new;
    end if;
    if old.erasing_since is not null and old.erased_at is null and new.erased_at is null
       and new.erase_tries = old.erase_tries + 1
       and (to_jsonb(new) - 'erase_tries') = (to_jsonb(old) - 'erase_tries') then
      return new;
    end if;
    -- The fingerprint, recorded once before the bytes are removed.
    if old.erasing_since is not null and old.erased_at is null and old.sha256 is null
       and new.erased_at is null and new.sha256 is not null
       and (to_jsonb(new) - 'sha256') = (to_jsonb(old) - 'sha256') then
      return new;
    end if;
    if old.erasing_since is not null and old.erased_at is null and new.erased_at is not null
       and (to_jsonb(new) - 'erased_at' - 'sha256') = (to_jsonb(old) - 'erased_at' - 'sha256') then
      return new;
    end if;
  end if;
  raise exception 'a calendar row is never changed: a change is a new row, and a removal is marked once'
    using errcode = 'check_violation', hint = 'calendar_row_fixed';
end;
$$;

-- ─── §3 for Rahat's clock ───────────────────────────────────────────────────

-- Claims the planner pages that are read in: those of an upload some day was
-- saved from, and those of an upload 30 days old whose days never were. Then
-- answers up to as many claimed pages whose bytes are not yet confirmed gone
-- (so a failed erase is tried again on a later run), the least tried first,
-- each counted one more try, with its path in school-guides. The service
-- role only.
create or replace function public.calendar_claim_read_planners(p_limit integer default 20)
returns table (page_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
begin
  update public.calendar_files f set erasing_since = now()
   where f.id in (
     select x.id from public.calendar_files x
      where x.erasing_since is null
        and (x.uploaded_at < now() - interval '30 days'
             or exists (select 1 from public.calendar_days d
                         where d.source_file_id = x.file_id and d.school_id = x.school_id))
      order by x.uploaded_at, x.id
      limit greatest(p_limit, 1)
   );
  return query
    with answered as (
      select x.id from public.calendar_files x
       where x.erasing_since is not null and x.erased_at is null
       order by x.erase_tries, x.erasing_since, x.id
       limit greatest(p_limit, 1)
    ),
    tried as (
      update public.calendar_files f set erase_tries = f.erase_tries + 1
        from answered a
       where f.id = a.id
      returning f.id, f.storage_path, f.erase_tries, f.erasing_since
    )
    select t.id, t.storage_path from tried t
     order by t.erase_tries, t.erasing_since, t.id;
end;
$$;
revoke execute on function public.calendar_claim_read_planners(integer) from public, anon, authenticated;
grant execute on function public.calendar_claim_read_planners(integer) to service_role;
comment on function public.calendar_claim_read_planners(integer) is
  'For Rahat''s clock: claims for erasing the year planner pages whose days were saved, or which arrived 30 days ago and never were, and answers claimed pages not yet confirmed erased, the least tried first, each counted a try, with its path in school-guides. The service role only (audit F-096).';

-- Rahat's server records the fingerprint of each page it has read, before it
-- removes the bytes: [{"page": <calendar_files.id>, "sha256": <hex>}]. Only a
-- claimed page not yet erased and with no fingerprint yet is marked, once;
-- anything else in the list is passed over. Returns how many were marked.
create or replace function public.calendar_planner_pages_read(p_pages jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if p_pages is null or jsonb_typeof(p_pages) <> 'array' then
    return 0;
  end if;
  update public.calendar_files f
     set sha256 = p.sha256
    from (
      select distinct on (y.page) y.page, y.sha256
        from (
          select case when x.value->>'page' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                      then (x.value->>'page')::uuid end as page,
                 x.value->>'sha256' as sha256
            from jsonb_array_elements(p_pages) x
           where jsonb_typeof(x.value) = 'object'
        ) y
       where y.page is not null and y.sha256 ~ '^[0-9a-f]{64}$'
       order by y.page
    ) p
   where f.id = p.page and f.erasing_since is not null and f.erased_at is null and f.sha256 is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.calendar_planner_pages_read(jsonb) from public, anon, authenticated;
grant execute on function public.calendar_planner_pages_read(jsonb) to service_role;
comment on function public.calendar_planner_pages_read(jsonb) is
  'For Rahat''s server, after it read claimed planner pages and before it removes their bytes: records each page''s fingerprint once, so it is kept even if the confirming call fails. Returns how many. The service role only (audit F-096).';

-- Rahat's server confirms it removed these pages' bytes from the bucket:
-- [{"page": <calendar_files.id>, "sha256": <hex of the bytes, or null when
-- they were already gone>}]. Only a claimed page not yet erased is marked;
-- a fingerprint already recorded is kept, never replaced; anything else in
-- the list is passed over. Returns how many were marked.
create or replace function public.calendar_planner_pages_erased(p_pages jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if p_pages is null or jsonb_typeof(p_pages) <> 'array' then
    return 0;
  end if;
  update public.calendar_files f
     set erased_at = now(),
         sha256 = coalesce(f.sha256, case when p.sha256 ~ '^[0-9a-f]{64}$' then p.sha256 end)
    from (
      select distinct on (y.page) y.page, y.sha256
        from (
          select case when x.value->>'page' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                      then (x.value->>'page')::uuid end as page,
                 x.value->>'sha256' as sha256
            from jsonb_array_elements(p_pages) x
           where jsonb_typeof(x.value) = 'object'
        ) y
       where y.page is not null
       order by y.page
    ) p
   where f.id = p.page and f.erasing_since is not null and f.erased_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.calendar_planner_pages_erased(jsonb) from public, anon, authenticated;
grant execute on function public.calendar_planner_pages_erased(jsonb) to service_role;
comment on function public.calendar_planner_pages_erased(jsonb) is
  'For Rahat''s server, after it removed the bytes through the Storage API: marks those claimed planner pages erased, each with the fingerprint of the bytes removed. Returns how many. The service role only (audit F-096).';

-- A planner page that reached the bucket but was never recorded: the upload
-- stopped before Rahat read it, or the page broke the rules
-- record_calendar_file() keeps. There is no row to keep, so 30 days after it
-- arrived the clock removes it through the Storage API, as it removes a
-- recorded page's bytes; once gone it is listed no more. In a fresh order
-- each run, so one that keeps failing cannot hold the others back. The
-- service role only.
create or replace function public.calendar_unrecorded_planner_pages(p_limit integer default 20)
returns setof text
language sql volatile security definer set search_path = '' as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'school-guides'
     and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/calendars/'
     and o.created_at < now() - interval '30 days'
     and not exists (select 1 from public.calendar_files f where f.storage_path = o.name)
   order by random()
   limit greatest(p_limit, 1);
$$;
revoke execute on function public.calendar_unrecorded_planner_pages(integer) from public, anon, authenticated;
grant execute on function public.calendar_unrecorded_planner_pages(integer) to service_role;
comment on function public.calendar_unrecorded_planner_pages(integer) is
  'For Rahat''s clock: the year planner pages in school-guides that were never recorded in calendar_files and arrived more than 30 days ago, for the clock to remove through the Storage API. The service role only (audit F-096).';
