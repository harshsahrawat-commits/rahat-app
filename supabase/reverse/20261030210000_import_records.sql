-- Reverse of migration 20261030210000_import_records.sql: drops the school
-- loader's import_records, puts marks_note_change and
-- assessments_log_release back as 20261030120000 left them, and
-- sync_student_subjects as 20261001120000 left it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. The loader's record of what it loaded: a school loaded
-- before it can no longer be finished by running school:import again. Marks
-- and test releases already loaded keep their dates, and memberships already
-- restarted after an exemption keep their first day.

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

  -- 2) Add the missing ones, from the place's first day (or the day after the
  --    child's last membership of that group, so two never cover one day).
  insert into public.subject_enrollments
    (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from)
  select e.school_id, e.student_id, e.session_id, g.subject_id, g.id, 'section_default', 'active',
    greatest(
      e.valid_from,
      coalesce((
        select max(old.valid_to) + 1
        from public.subject_enrollments old
        where old.student_id = e.student_id and old.teaching_group_id = g.id
      ), e.valid_from)
    )
  from public.enrollments e
  join public.teaching_group_sections gs on gs.section_id = e.section_id
  join public.teaching_groups g on g.id = gs.teaching_group_id
  where e.student_id = p_student and e.session_id = p_session and e.valid_to is null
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
  'Makes one child''s whole-Section subject memberships in one session match their open places, the open whole-section groups of those Sections and their exemptions. Never touches a chosen membership. Trigger-only. Step 5a.';
revoke execute on function public.sync_student_subjects(uuid, uuid) from public, anon, authenticated, service_role;
