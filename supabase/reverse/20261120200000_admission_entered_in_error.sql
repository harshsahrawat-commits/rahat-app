-- Reverse of migration 20261120200000_admission_entered_in_error.sql: an
-- admission can no longer be ended as entered in error. Drops
-- enter_admission_in_error(), the two triggers that keep the mark to it, the
-- trigger that refuses a new admission after one, their functions and the
-- four columns of the trace; puts enrollments' two checks back as
-- 20261001120000_records_on_sections.sql made them, possible_same_child()
-- as 20261005120000_admit_a_child.sql made it and child_timeline() as
-- 20261101140000_memory_reads_once.sql made it.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. For each admission already entered in error: who did it,
-- when, their note and the admission number the record gave back (the four
-- columns). The admission stays ended with the reason "Entered in error",
-- the child's record stays hidden, the application stays at the step it
-- went back to with its history, and the ledger keeps its events. Only the
-- daily backup brings the columns back.
--
-- WHAT IT DOES NOT TAKE AWAY. A place entered in error stays as it is,
-- ending the day before it began: rows are not changed. On such a child's
-- hidden record "What changed" then reads the place as a move from the
-- Section to itself, as child_timeline() no longer leaves it out. While any is left,
-- enrollments' two checks come back NOT VALID, so they refuse every new such
-- row and leave the old ones alone; with none left they come back as they
-- were.
--
-- HOW TO USE IT: deploy application code that no longer offers "Entered in
-- error" first; then copy this file to a new timestamped migration and
-- promote it like any other.

set lock_timeout = '10s';

drop function public.enter_admission_in_error(uuid, text);

drop trigger student_admissions_after_error on public.student_admissions;
drop function public.student_admissions_after_error();
drop trigger enrollments_error_is_rahats on public.enrollments;
drop trigger student_admissions_error_is_rahats on public.student_admissions;
drop function public.admission_error_is_rahats();

alter table public.enrollments
  drop constraint enrollments_error_never_stood,
  drop constraint enrollments_dates_check,
  drop constraint enrollments_status_check;
do $$
begin
  if exists (select 1 from public.enrollments where status = 'entered_in_error') then
    alter table public.enrollments
      add constraint enrollments_status_check check (
        status in ('active', 'section_changed', 'promoted', 'repeated', 'withdrawn', 'completed')
      ) not valid,
      add constraint enrollments_dates_check check (valid_to is null or valid_to >= valid_from) not valid;
  else
    alter table public.enrollments
      add constraint enrollments_status_check check (
        status in ('active', 'section_changed', 'promoted', 'repeated', 'withdrawn', 'completed')
      ),
      add constraint enrollments_dates_check check (valid_to is null or valid_to >= valid_from);
  end if;
end;
$$;

alter table public.student_admissions
  drop constraint student_admissions_error_note_check,
  drop constraint student_admissions_error_check,
  drop column entered_in_error_admission_no,
  drop column entered_in_error_note,
  drop column entered_in_error_by,
  drop column entered_in_error_at;

-- possible_same_child(), as 20261005120000_admit_a_child.sql made it.
create or replace function public.possible_same_child(
  p_school_id uuid,
  p_full_name text,
  p_date_of_birth date,
  p_admission_no text
) returns table (
  student_id uuid,
  full_name text,
  admission_no text,
  place text,
  left_on date,
  same_number boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id,
         s.full_name,
         s.admission_no,
         here.label,
         last_admission.left_on,
         coalesce(public.normalize_admission_no(s.admission_no) = public.normalize_admission_no(p_admission_no), false)
  from public.students s
  left join lateral (
    select public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.student_id = s.id and e.school_id = s.school_id and e.valid_to is null
    order by e.valid_from desc
    limit 1
  ) here on true
  left join lateral (
    select a.left_on
    from public.student_admissions a
    where a.student_id = s.id and a.school_id = s.school_id
    order by a.admitted_on desc
    limit 1
  ) last_admission on true
  where public.has_ability(p_school_id, 'pupils.admit')
    and s.school_id = p_school_id
    and (
      (public.normalize_admission_no(p_admission_no) is not null
       and public.normalize_admission_no(s.admission_no) = public.normalize_admission_no(p_admission_no))
      or (p_date_of_birth is not null
          and s.date_of_birth = p_date_of_birth
          and lower(regexp_replace(btrim(s.full_name), '\s+', ' ', 'g'))
            = lower(regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g')))
    )
  order by s.full_name, s.id
  limit 10;
$$;
revoke execute on function public.possible_same_child(uuid, text, date, text) from public, anon;
grant execute on function public.possible_same_child(uuid, text, date, text) to authenticated;
comment on function public.possible_same_child(uuid, text, date, text) is
  'For whoever holds pupils.admit: the school''s children with the same admission number, or the same name and date of birth, before a child is admitted. Never returns a date of birth. Step 1 of docs/admissions.md.';

-- child_timeline(), as 20261101140000_memory_reads_once.sql made it.
create or replace function public.child_timeline(s uuid, p_student uuid)
returns table (happened_on date, at timestamptz, what text, detail text, ref_id uuid)
language sql stable security definer set search_path = '' as $$
  -- Whether the reader may see the child, worked out once: every part of the
  -- story below waits on it.
  with ok as materialized (
    select exists (select 1 from public.students stu where stu.id = p_student and stu.school_id = s)
           and p_student in (select public.children_in_scope('pupils.details')) as yes
  ),
  places as (
    select e.id, e.valid_from, e.valid_to, e.section_id,
           public.section_label(cl.name, cl.short_name, sec.name) as label
    from public.enrollments e
    join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
    join public.class_levels cl on cl.id = sec.class_level_id and cl.school_id = sec.school_id
    where e.school_id = s and e.student_id = p_student
  )
  select t.happened_on, t.at, t.what, t.detail, t.ref_id
  from ok, (
    select a.admitted_on as happened_on, null::timestamptz as at, 'admitted' as what, cl.name as detail, a.id as ref_id
      from public.student_admissions a
      join public.class_levels cl on cl.id = a.class_level_id and cl.school_id = a.school_id
     where a.school_id = s and a.student_id = p_student
    union all
    select a.left_on, null, 'left', a.leaving_reason, a.id
      from public.student_admissions a
     where a.school_id = s and a.student_id = p_student and a.left_on is not null
    union all
    select p.valid_from, null, 'placed', p.label, p.section_id from places p
    union all
    select p.valid_to + 1, null, 'left_section', p.label, p.section_id from places p where p.valid_to is not null
    union all
    select greatest(ra.valid_from, p.valid_from), null, 'class_teacher', st.full_name, ra.id
      from places p
      join public.responsibility_assignments ra
        on ra.school_id = s and ra.code = 'class_teacher' and ra.section_id = p.section_id
       and ra.valid_from <= coalesce(p.valid_to, 'infinity'::date)
       and (ra.valid_to is null or ra.valid_to >= p.valid_from)
      join public.staff st on st.id = ra.staff_id and st.school_id = ra.school_id
    union all
    select (r.shared_at at time zone 'Asia/Kolkata')::date, max(r.shared_at), 'remarks_shared',
           count(*)::text, null::uuid
      from public.remarks r
     where r.school_id = s and r.student_id = p_student and r.shared_at is not null
     group by (r.shared_at at time zone 'Asia/Kolkata')::date
    union all
    select (n.noted_at at time zone 'Asia/Kolkata')::date, n.noted_at, 'note_on_record', n.writer_name, n.chain_id
      from public.record_notes n
     where n.school_id = s and n.student_id = p_student and n.replaces_id is null
  ) t
  where ok.yes
  order by t.happened_on desc, t.at desc nulls last, t.what;
$$;
revoke execute on function public.child_timeline(uuid, uuid) from public, anon;
grant execute on function public.child_timeline(uuid, uuid) to authenticated;
comment on function public.child_timeline(uuid, uuid) is
  'A child''s story by date, newest first, for staff whose details rule reaches the child: admitted (the Class) and left (the reason), each place in a Section and the day after it ended, each Class teacher of those places from the day they and the child overlapped, each day a parent-teacher meeting''s remarks were shared (how many), and each note on record (its writer, from when it was first written). Empty for anyone else.';
