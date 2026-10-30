-- Reverse of migration 20261030210000_import_records.sql: drops the school
-- loader's import_records, and puts marks_note_change and
-- assessments_log_release back as 20261030120000 left them.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The loader's record of what it loaded: a school loaded
-- before it can no longer be finished by running school:import again. Marks
-- and test releases already loaded keep their dates.

set lock_timeout = '10s';

drop table public.import_records;

create or replace function public.assessments_log_release()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid;
begin
  if (select auth.uid()) is not null then
    v_by := public.my_staff_id(new.school_id);
  end if;
  -- Unpublishing a shared test withdraws the share first.
  if old.shared_with_parents_at is not null and new.shared_with_parents_at is null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'unshared', v_by);
  end if;
  if old.published_at is not null and new.published_at is null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'unpublished', v_by);
  end if;
  if old.published_at is null and new.published_at is not null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'published', coalesce(new.published_by, v_by));
  end if;
  if old.shared_with_parents_at is null and new.shared_with_parents_at is not null then
    insert into public.assessment_releases (school_id, assessment_id, step, by_staff)
    values (new.school_id, new.id, 'shared', coalesce(new.shared_by, v_by));
  end if;
  return null;
end;
$$;

comment on function public.assessments_log_release() is
  'Writes each Publish, Unpublish, Share and Un-share of a test to assessment_releases, after the change, with the signed-in member of staff. Trigger only.';
revoke execute on function public.assessments_log_release() from public, anon, authenticated, service_role;

create or replace function public.marks_note_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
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
  'Stamps marks.mark_changed_at when a mark is given, or its number or absence changes; never from the request. Trigger only.';
revoke execute on function public.marks_note_change() from public, anon, authenticated, service_role;
