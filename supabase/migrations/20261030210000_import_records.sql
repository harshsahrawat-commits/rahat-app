-- The school loader's record of what it wrote, loaded records that keep
-- their own dates, and an ended exemption that gives the subject back from
-- the next day.
--
--   §1 import_records: for each record a package loaded into a school, the
--      package's source, the kind, the package's own id for it and the Rahat
--      row it became. school:import (scripts/school-import/school-import.mjs)
--      reads it to skip what is already loaded, so a load stopped part-way is
--      finished by running it again (docs/school-import-format.md).
--   §2 a mark keeps the moment the loader gives it, and a test's Publish,
--      Unpublish, Share and Un-share are dated by the loader's moment, when
--      nobody is signed in.
--   §3 when a child's exemption from a whole-Section subject ends, Rahat
--      puts the child back in that subject's Section group from the day
--      after it ends. Before, sync_student_subjects restarted the membership
--      from the day the exemption began, so a child exempt from EVS from
--      1 August to 30 September counted as both exempt and in the EVS group
--      for those two months (#196). The loader replays an exemption that ends
--      before its place does in that order: begin, end, place ends.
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
-- import_records is read by no role: no grants, no policies. §3 changes only
-- where a whole-Section membership restarts after an exemption ends; no
-- screen records or ends an exemption yet, and production has none.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The app never reads import_records,
-- and every request it makes carries a signed-in user, so §2 changes nothing
-- it does; §3 keeps sync_student_subjects' name, arguments and callers.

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

-- ─── §3 an ended exemption gives the subject back from the next day ─────────
-- sync_student_subjects as 20261001120000 left it, but for step 2.

create or replace function public.sync_student_subjects(p_student uuid, p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m record;
  v_end date;
  v_place_end date;
  v_closed date;
  v_exempt date;
begin
  perform 1 from public.students where id = p_student for no key update;

  -- 1) End the memberships nothing justifies any more.
  for v_m in
    select se.*
    from public.subject_enrollments se
    where se.student_id = p_student and se.session_id = p_session
      and se.source = 'section_default' and se.valid_to is null
  loop
    v_end := null;
    -- The place it came from: the child's place in a Section of its group
    -- that covers its first day.
    select e.valid_to into v_place_end
    from public.enrollments e
    join public.teaching_group_sections gs
      on gs.section_id = e.section_id and gs.teaching_group_id = v_m.teaching_group_id
    where e.student_id = p_student
      and v_m.valid_from between e.valid_from and coalesce(e.valid_to, v_m.valid_from)
    order by e.valid_from desc
    limit 1;
    if v_place_end is not null then
      v_end := v_place_end;
    end if;
    select g.closed_on into v_closed from public.teaching_groups g where g.id = v_m.teaching_group_id;
    if v_closed is not null then
      v_end := least(coalesce(v_end, v_closed), greatest(v_closed, v_m.valid_from));
    end if;
    select min(x.valid_from) into v_exempt
    from public.subject_enrollments x
    where x.student_id = p_student and x.session_id = p_session and x.subject_id = v_m.subject_id
      and x.status = 'exempt' and x.valid_to is null;
    if v_exempt is not null then
      v_end := least(coalesce(v_end, v_exempt - 1), v_exempt - 1);
    end if;

    if v_end is not null then
      if v_end < v_m.valid_from then
        -- Exempt from before it began: it never held. No mark can depend on
        -- it (the exemption's own rule refuses one that would).
        delete from public.subject_enrollments where id = v_m.id;
      else
        update public.subject_enrollments set valid_to = v_end where id = v_m.id;
      end if;
    end if;
  end loop;

  -- 2) Add the missing ones, from the place's first day, or the day after the
  --    child's last membership of that group (so two never cover one day), or
  --    the day after the child's last record of the subject without a group
  --    ended (an exemption, or a choice not yet in a group), whichever is
  --    latest; none that would start after the session's last day.
  insert into public.subject_enrollments
    (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from)
  select e.school_id, e.student_id, e.session_id, g.subject_id, g.id, 'section_default', 'active', d.starts_on
  from public.enrollments e
  join public.academic_sessions ses on ses.id = e.session_id
  join public.teaching_group_sections gs on gs.section_id = e.section_id
  join public.teaching_groups g on g.id = gs.teaching_group_id
  cross join lateral (
    select greatest(
      e.valid_from,
      coalesce((
        select max(old.valid_to) + 1
        from public.subject_enrollments old
        where old.student_id = e.student_id and old.teaching_group_id = g.id
      ), e.valid_from),
      coalesce((
        select max(x.valid_to) + 1
        from public.subject_enrollments x
        where x.student_id = e.student_id and x.session_id = e.session_id
          and x.subject_id = g.subject_id and x.teaching_group_id is null
      ), e.valid_from)
    ) as starts_on
  ) d
  where e.student_id = p_student and e.session_id = p_session and e.valid_to is null
    and d.starts_on <= ses.ends_on
    and g.kind = 'whole_section' and g.closed_on is null
    and not exists (
      select 1 from public.subject_enrollments se
      where se.student_id = e.student_id and se.teaching_group_id = g.id and se.valid_to is null
    )
    -- Never against the child's own record of the subject: an exemption, or a
    -- choice not yet in a group.
    and not exists (
      select 1 from public.subject_enrollments se
      where se.student_id = e.student_id and se.session_id = e.session_id
        and se.subject_id = g.subject_id and se.teaching_group_id is null and se.valid_to is null
    );
end;
$$;
comment on function public.sync_student_subjects(uuid, uuid) is
  'Makes one child''s whole-Section subject memberships in one session match their open places, the open whole-section groups of those Sections and their exemptions; a membership an exemption cut short starts again the day after the exemption ends. Never touches a chosen membership. Trigger-only. Step 5a; 20261030210000.';
revoke execute on function public.sync_student_subjects(uuid, uuid) from public, anon, authenticated, service_role;
