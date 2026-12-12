-- The person who arranges substitutions is called "Substitution in Charge"
-- (audit phase 4, C-1; decided by Harsh on 5 December 2026, audit F-260:
-- "It should be called Substitution in Charge").
--
-- WHY THIS EXISTS. Since 20261115060000 every school's list of
-- responsibilities has started with the preset arrangement_in_charge,
-- labelled "Arrangement in-charge", and School set-up's Staff page shows
-- that label. Harsh named the job "Substitution in Charge", an add-on
-- responsibility the school gives to any employee.
--
-- WHAT IT DOES. seed_default_responsibilities() is re-poured from
-- 20261117060000 with that one label changed, so a new school starts with
-- "Substitution in Charge". Every school's own row is relabelled where it
-- still reads "Arrangement in-charge"; a school that renamed the preset
-- (an admin may, docs/school-architecture.md) keeps its own name, and so
-- does a school whose admin already added a job of their own called
-- "Substitution in Charge", so its Staff page never shows two jobs of one
-- name of which only one arranges substitutions. Only the
-- words change: the code arrangement_in_charge, which the access rules
-- read, its Classes and every assignment of it stay exactly as they are, so
-- Mr Mehta, Substitution in Charge for Classes 1 to 5, keeps the job for
-- Classes 1 to 5.
--
-- REVERSE: supabase/reverse/20261209110000_call_the_job_substitution_in_charge.sql.

set lock_timeout = '10s';

-- The same list as lib/school/presets.ts; a test keeps the two equal.
-- Callable by no one: it runs from the schools trigger and from this migration.
create or replace function public.seed_default_responsibilities(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.vocab (school_id, domain, code, label, sort_order, meta)
  select s, 'responsibility', r.code, r.label, r.sort_order,
         jsonb_build_object('built_in_key', r.code, 'kind', r.kind_key, 'scope', r.scope)
  from (values
    ('in_charge', 'In charge of a part of the school', 10, 'principal', 'classes'),
    ('examination_in_charge', 'Examination in-charge', 11, 'principal', 'none'),
    ('admissions_in_charge', 'Admissions in-charge', 12, 'principal', 'none'),
    ('discipline_in_charge', 'Discipline in-charge', 13, 'principal', 'none'),
    ('arrangement_in_charge', 'Substitution in Charge', 14, 'principal', 'classes'),
    ('leave_approver', 'Leave approver', 15, 'principal', 'classes'),
    ('head_of_department', 'Head of department', 20, 'teacher', 'subject'),
    ('subject_coordinator', 'Subject coordinator', 21, 'teacher', 'subject'),
    ('house_master', 'House master or mistress', 22, 'teacher', 'none'),
    ('club_in_charge', 'Club or activity in-charge', 23, 'teacher', 'none'),
    ('examination_duty', 'Examination duty', 24, 'teacher', 'none'),
    ('section_allotment', 'Section allotment', 25, 'teacher', 'classes')
  ) as r(code, label, sort_order, kind_key, scope)
  on conflict (school_id, domain, code) where school_id is not null do nothing;
$$;
revoke execute on function public.seed_default_responsibilities(uuid) from public, anon, authenticated, service_role;

update public.vocab
   set label = 'Substitution in Charge'
 where school_id is not null
   and domain = 'responsibility'
   and code = 'arrangement_in_charge'
   and label = 'Arrangement in-charge'
   and not exists (
     select 1 from public.vocab other
      where other.school_id = vocab.school_id
        and other.domain = 'responsibility'
        and other.code <> 'arrangement_in_charge'
        and lower(other.label) = 'substitution in charge'
   );
