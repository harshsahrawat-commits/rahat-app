-- Reverse of 20261209000000_call_the_job_substitution_in_charge.sql:
-- seed_default_responsibilities() is put back as 20261117060000 made it, so a
-- new school starts with "Arrangement in-charge" again, and every school's
-- preset that reads "Substitution in Charge" reads "Arrangement in-charge"
-- again. The migration changed one label and no assignment, and kept no
-- record of which rows it relabelled: a school whose admin had renamed the
-- preset "Substitution in Charge" by hand before it would read "Arrangement
-- in-charge" after this reverse too. Production held no school when it ran.

set lock_timeout = '10s';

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
    ('arrangement_in_charge', 'Arrangement in-charge', 14, 'principal', 'classes'),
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
   set label = 'Arrangement in-charge'
 where school_id is not null
   and domain = 'responsibility'
   and code = 'arrangement_in_charge'
   and label = 'Substitution in Charge';
