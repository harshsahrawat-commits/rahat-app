-- Reverse of migration 20261125010000_admin_keeps_the_schools_other_work.sql:
-- the school's admin again writes to no child's parents, reads only their
-- own payslip, holds none of the codes of the work Rahat has not built, and
-- is never named for a salary question (#1051, part 3).
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Nothing stored: the migration adds no table and no column.
-- Notices the admin sent, and salary months the admin recorded, while it
-- was applied stay as they are. An Admin kind whose description the
-- migration changed gets part 1's words back; one it left alone stays.
-- The app needs no change first: it reads the admin's codes from the
-- database (my_codes(), notice_audiences(), schools_i_pay()).
--
-- HOW TO USE IT: copy this file to a new timestamped migration and promote
-- it like any other.

set lock_timeout = '10s';

-- admin_holds() as 20261125000000 left it.
create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: pupils.admit (#1025); a child''s record: pupils.details, pupils.family, pupils.place, health.manage and remarks.write; and the register and marks: attendance.mark, attendance.see, marks.enter and marks.see_published (#1051). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- notice_whole_school() as 20261029180000 left it.
create or replace function public.notice_whole_school(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.my_staffing() me where me.school_id = s)
     and not exists (select 1 from public.my_abilities('notices.send') a where a.school_id = s and not a.given)
     and (
       exists (select 1 from public.my_abilities('notices.send') a where a.school_id = s and a.given and a.scope = 'school')
       or exists (
         select 1 from public.my_staffing() me
         where me.school_id = s and me.reach = 'school' and 'notices.send' = any(me.codes)
           and not exists (
             select 1 from public.my_responsibilities() r
             where r.school_id = s and r.code = 'in_charge' and r.class_level_ids is not null
           )
       )
     );
$$;
revoke execute on function public.notice_whole_school(uuid) from public, anon, authenticated, service_role;

-- pay_contact() as 20261115220000 left it: nobody after the pay office.
create or replace function public.pay_contact(p_school uuid, p_month date)
returns table (staff_id uuid, full_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := public.my_staff_id(p_school);
  v_to uuid;
begin
  if v_me is null then
    raise exception 'only the school''s staff ask about their pay'
      using errcode = 'insufficient_privilege', hint = 'pay_not_staff';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'a month is its first day' using errcode = 'check_violation', hint = 'pay_month';
  end if;

  select b.recorded_by into v_to
    from public.payslips p
    join public.pay_batches b on b.id = p.batch_id and b.school_id = p.school_id
   where p.school_id = p_school and p.staff_id = v_me and p.month = p_month
   order by p.version desc limit 1;
  if v_to is null or v_to = v_me or not (v_to in (select public.pay_office_today(p_school))) then
    select b.recorded_by into v_to
      from public.pay_batches b
     where b.school_id = p_school
       and b.recorded_by <> v_me
       and b.recorded_by in (select public.pay_office_today(p_school))
     order by b.recorded_at desc, b.id limit 1;
  end if;
  if v_to is null then
    select st.id into v_to
      from public.staff st
     where st.school_id = p_school and st.id <> v_me
       and st.id in (select public.pay_office_today(p_school))
     order by st.full_name, st.id limit 1;
  end if;

  return query
    select st.id, coalesce(st.full_name, '')
    from public.staff st
    where st.id = v_to and st.school_id = p_school;
end;
$$;
revoke execute on function public.pay_contact(uuid, date) from public, anon;
grant execute on function public.pay_contact(uuid, date) to authenticated;
comment on function public.pay_contact(uuid, date) is
  'Whom the signed-in employee asks about a month''s pay: who recorded their payslip in force, if they still look after salaries; else who recorded the school''s latest save; else anyone who does, by name. Never themselves; no row when nobody on Rahat looks after salaries (the owner, 15 November 2026, decision 4a).';

-- seed_default_staff_kinds() as 20261124210000 left it.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up, manages staff and admits children. Sees every record.',
     array['setup.manage', 'staff.manage'],
     'school', false),
    (s, 'principal', 'principal', 'Principal',
     'Principal, Vice Principal, Headmistress, Headmaster and In-charges: every child''s details, family, attendance, published marks and health; an in-charge for their Classes only.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture', 'tasks.review', 'reports.issue'],
     'school', false),
    (s, 'teacher', 'teacher', 'Teacher',
     'PGT, TGT, PRT, NTT and PET: takes any Section''s attendance, enters and publishes the marks of the groups they teach, and sees the details, family and health of the children they teach or look after.',
     array['pupils.details', 'pupils.family', 'attendance.mark', 'attendance.see', 'marks.enter', 'health.manage',
           'remarks.write', 'notices.send', 'documents.capture'],
     'own', false),
    (s, 'counselor', 'counselor', 'Counsellor',
     'Counsellor and wellness teacher, career counsellor, special educator: every child''s details, family, attendance, published marks and health; no marks entry.',
     array['pupils.details', 'pupils.family', 'attendance.see', 'marks.see_published', 'health.manage',
           'remarks.write'],
     'school', false),
    (s, 'office', 'office', 'Office',
     'Administrative officer, clerks, admissions and personnel: admits children; every child''s details, family, attendance and published marks; no health.',
     array['pupils.details', 'pupils.family', 'pupils.admit', 'attendance.see', 'marks.see_published',
           'notices.send', 'documents.capture', 'tasks.review'],
     'school', false),
    (s, 'accounts', 'custom', 'Accounts',
     'Accountant and fee clerk: looks after salaries, finds any child and, when fees are built, keeps the fee ledger.',
     array['pay.manage', 'fees.manage'],
     'school', false),
    (s, 'medical', 'custom', 'Medical',
     'Nurse and doctor: finds any child, and sees and records every child''s health information.',
     array['health.manage'],
     'school', false),
    (s, 'library_lab', 'custom', 'Library and laboratory',
     'Librarian and laboratory staff: finds any child and, when built, keeps the library.',
     array['library.manage'],
     'school', false),
    (s, 'transport', 'custom', 'Transport',
     'Transport in-charge, drivers and conductors: finds any child and, when built, keeps routes and who rides them.',
     array['transport.manage'],
     'school', false),
    (s, 'support', 'custom', 'Support, no access',
     'Housekeeping, security, estate and other staff who never use Rahat: on the school''s record only.',
     '{}'::text[],
     'school', true)
  on conflict do nothing;
$$;
revoke execute on function public.seed_default_staff_kinds(uuid) from public, anon, authenticated, service_role;

update public.staff_kinds k
   set description = 'The school''s control centre in Rahat: sets the school up, manages staff and admits children. Sees every record.'
 where k.built_in_key = 'admin'
   and k.description = 'The school''s control centre in Rahat: sets the school up, manages staff and can do any of the school''s work. Sees every record.';
