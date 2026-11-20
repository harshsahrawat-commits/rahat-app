-- Reverse of migration 20261120200000_admission_entered_in_error.sql: an
-- admission can no longer be ended as entered in error. Drops
-- enter_admission_in_error(), the two triggers that keep the mark to it, the
-- trigger that refuses a new admission after one, their functions and the
-- four columns of the trace; puts enrollments' two checks back as
-- 20261001120000_records_on_sections.sql made them and possible_same_child()
-- as 20261005120000_admit_a_child.sql made it.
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
-- ending the day before it began: rows are not changed. While any is left,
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
