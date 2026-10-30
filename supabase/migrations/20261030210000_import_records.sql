-- The school loader's record of what it wrote, and loaded records that keep
-- their own dates.
--
--   §1 import_records: for each record a package loaded into a school, the
--      package's source, the kind, the package's own id for it and the Rahat
--      row it became. school:import (scripts/school-import/school-import.mjs)
--      reads it to skip what is already loaded, so a load stopped part-way is
--      finished by running it again (docs/school-import-format.md).
--   §2 a mark keeps the moment the loader gives it, and a test's Publish,
--      Unpublish, Share and Un-share are dated by the loader's moment, when
--      nobody is signed in.
--
-- WHY THIS EXISTS. Step 2 of docs/build-plan.md loads NextGen, a made-up
-- school with three years of records, into a local stack, to test every
-- Rahat flow on a full-size school (the owner, 30 October 2026). Parents'
-- "For your information" lists results by when they were first shared, and
-- "Corrected on" by when a mark last changed: stamped with the time of the
-- load, every test from 2023 would arrive in a parent's list as shared today.
--
-- WHO IT TOUCHES. Nobody signed in. Both changes in §2 apply only when no one
-- is signed in, the way the register already keeps the given marked_at and a
-- test the given published_at (attendance_guard, assessments_guard): a
-- direct database connection on the Rahat team's own machine, never the app.
-- A signed-in teacher's marks and releases are stamped with now() as before.
-- import_records is read by no role: no grants, no policies.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The app never reads import_records,
-- and every request it makes carries a signed-in user, so §2 changes nothing
-- it does.

set lock_timeout = '10s';

-- ─── §1 import_records ──────────────────────────────────────────────────────

create table public.import_records (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools (id) on delete cascade,
  source text not null,
  kind text not null,
  source_id text not null,
  rahat_id uuid not null,
  imported_at timestamptz not null default now(),
  constraint import_records_source_check check (source ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  constraint import_records_kind_check check (kind ~ '^[a-z_]{1,40}$'),
  constraint import_records_source_id_check check (char_length(source_id) between 1 and 400),
  constraint import_records_one unique (school_id, source, kind, source_id)
);

comment on table public.import_records is
  'For each record a package loaded into a school: the package''s source, the kind, the package''s own id and the Rahat row it became (docs/school-import-format.md). Written and read only by the Rahat team''s loader, on a database on the same machine; no role of the app reads it.';

alter table public.import_records enable row level security;
revoke all on public.import_records from anon, authenticated, service_role;

-- ─── §2 loaded records keep their own moments ───────────────────────────────

-- As 20261030120000 left it, but with nobody signed in a given
-- mark_changed_at is kept, as attendance keeps a given marked_at.
create or replace function public.marks_note_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     and new.mark_changed_at is not null
     and (tg_op = 'INSERT' or new.mark_changed_at is distinct from old.mark_changed_at) then
    return new;
  end if;
  if tg_op = 'INSERT'
     or new.obtained_marks is distinct from old.obtained_marks
     or new.status is distinct from old.status then
    new.mark_changed_at := now();
  else
    new.mark_changed_at := old.mark_changed_at;
  end if;
  return new;
end;
$$;

comment on function public.marks_note_change() is
  'Stamps marks.mark_changed_at when a mark is given, or its number or absence changes; never from the request. With nobody signed in (the school loader), a given moment is kept. Trigger only.';
revoke execute on function public.marks_note_change() from public, anon, authenticated, service_role;

-- As 20261030120000 left it, but with nobody signed in each step is dated by
-- the setting rahat.load_moment when the loader has set it.
create or replace function public.assessments_log_release()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid;
  v_at timestamptz := now();
begin
  if (select auth.uid()) is not null then
    v_by := public.my_staff_id(new.school_id);
  else
    v_at := coalesce(nullif(current_setting('rahat.load_moment', true), '')::timestamptz, v_at);
  end if;
  -- Unpublishing a shared test withdraws the share first.
  if old.shared_with_parents_at is not null and new.shared_with_parents_at is null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff, at)
    values (new.school_id, new.id, 'unshared', v_by, v_at);
  end if;
  if old.published_at is not null and new.published_at is null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff, at)
    values (new.school_id, new.id, 'unpublished', v_by, v_at);
  end if;
  if old.published_at is null and new.published_at is not null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff, at)
    values (new.school_id, new.id, 'published', coalesce(new.published_by, v_by), v_at);
  end if;
  if old.shared_with_parents_at is null and new.shared_with_parents_at is not null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff, at)
    values (new.school_id, new.id, 'shared', coalesce(new.shared_by, v_by), v_at);
  end if;
  return null;
end;
$$;

comment on function public.assessments_log_release() is
  'Writes each Publish, Unpublish, Share and Un-share of a test to assessment_releases, after the change, with the signed-in member of staff. With nobody signed in (the school loader), dated by rahat.load_moment when set. Trigger only.';
revoke execute on function public.assessments_log_release() from public, anon, authenticated, service_role;
