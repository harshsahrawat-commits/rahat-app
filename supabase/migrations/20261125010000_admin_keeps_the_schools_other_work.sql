-- The school's admin sends notices to parents, issues report cards and
-- certificates, looks after salaries, and holds the codes of the work Rahat
-- has not built yet (#1051, part 3).
--
-- WHY THIS EXISTS. The owner decided on 21 November 2026 that the admin can
-- see and do anything inside their school, the Rahat team's case file
-- excepted (decision 18); the coordinator read it on 24 November 2026 to
-- take in salaries too. Parts 1 and 2 (20261124230000, 20261125000000) gave
-- the admin a child's record, the register and marks. Until now the admin
-- still wrote to all staff but to no child's parents, and read only their
-- own payslip: when the office is away on the day a holiday is announced,
-- Mrs Kapoor, the admin, could not tell the parents, and she could not
-- record the month's salaries with the accountant on leave.
--
-- WHAT IT DOES.
--   - admin_holds() lists every code a kind can carry: to parts 1 and 2's it
--     adds notices.send, reports.issue and pay.manage, which Rahat has built,
--     and documents.capture, tasks.review, fees.manage, transport.manage and
--     library.manage, which it has not (no table grants them), so that the
--     admin holds them the day they are built. has_ability(),
--     children_in_scope() and sections_in_scope() read it, so:
--       - notices: the admin writes to the parents of any Section, any
--         teaching group and any child (notice_sections(), send_notice(),
--         notice_children()), and asks any child's family through a request
--         (request_people(), send_request());
--       - report cards and certificates: nothing changes, since the admin
--         already issued every document by being the admin (is_admin() in
--         documents_may_issue() and the rules beside it, decision 8);
--       - salaries: schools_i_pay() answers the admin's school, so the admin
--         reads every payslip and save, records a month from a sheet or by
--         ticks, and has Salaries in the side menu, as Accounts does.
--   - notice_whole_school() (20261029180000) answered from the person's kind
--     or an ability, so it left the admin out; it now lets the admin write to
--     the parents of the whole school and every Class, an admin who is also
--     an in-charge of some Classes included.
--   - pay_contact() (20261115220000) names whom a member of staff asks about
--     their pay. When nobody looks after salaries by a kind, an ability or a
--     place in Finance, it now names the school's admin, the one who recorded
--     the person's payslip first, rather than nobody: the screen would
--     otherwise tell a teacher that nobody looks after salaries on Rahat
--     while the admin records them.
--   - The Admin kind's description, in the defaults new schools receive
--     (seed_default_staff_kinds()) and in every school whose Admin kind still
--     carries Rahat's words, says the admin can do any of the school's work.
--
-- WHAT STAYS. The admin may do this work but is not asked to: "Waiting for
-- you" reads the codes the person holds by their own place in the school
-- (my_own_codes()), and the salary questions staff send go to whoever looks
-- after salaries by their kind, an ability or a place in Finance
-- (pay_office_today(), pay_finance_route()), and to the admin only when
-- nobody does. The principal's salaries tile stays the principal's.
--
-- REVERSE: supabase/reverse/20261125010000_admin_keeps_the_schools_other_work.sql.

set lock_timeout = '10s';

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.manage', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.enter', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'pay.manage', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry. pupils.admit (#1025); a child''s record, the register and marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- Whether the person writes to the parents of the whole school: as the admin;
-- by a kind that reaches every child, ticked, and not an in-charge of only
-- some Classes; or by the ability given for the whole school. Taken away
-- anywhere, and the whole school is out of reach (the admin takes no
-- ability). Called only by the notice functions.
create or replace function public.notice_whole_school(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.my_staffing() me where me.school_id = s)
     and not exists (select 1 from public.my_abilities('notices.send') a where a.school_id = s and not a.given)
     and (
       (public.admin_holds('notices.send')
        and exists (select 1 from public.my_staffing() me where me.school_id = s and me.is_admin))
       or exists (select 1 from public.my_abilities('notices.send') a where a.school_id = s and a.given and a.scope = 'school')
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

-- pay_contact() of 20261115220000, with a last step: when nobody on Rahat
-- looks after salaries by a kind, an ability or a place in Finance
-- (pay_office_today()), the school's admin on Rahat today, as the admin
-- looks after salaries too: the one who recorded the person's payslip for
-- the month first, then the one who saved last. Never the person themselves.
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
  if v_to is null then
    select t.staff_id into v_to
      from public.request_staff_today(p_school) t
     where t.staff_role = 'admin' and t.staff_id <> v_me
     order by
       exists (
         select 1 from public.payslips p
         join public.pay_batches b on b.id = p.batch_id and b.school_id = p.school_id
          where p.school_id = p_school and p.staff_id = v_me and p.month = p_month and b.recorded_by = t.staff_id
       ) desc,
       (select max(b.recorded_at) from public.pay_batches b where b.school_id = p_school and b.recorded_by = t.staff_id) desc nulls last,
       t.name, t.staff_id
     limit 1;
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
  'Whom the signed-in employee asks about a month''s pay: who recorded their payslip in force, if they still look after salaries; else who recorded the school''s latest save; else anyone who does, by name; else, when nobody looks after salaries by a kind, an ability or Finance, the school''s admin on Rahat, the one who recorded their payslip first (#1051). Never themselves; no row when nobody on Rahat looks after salaries (the owner, 15 November 2026, decision 4a).';

-- Rahat's ten defaults, the same as DEFAULT_KINDS in lib/permissions/
-- catalogue.ts, as 20261124210000 left them but for the Admin's
-- description, which now says the admin can do any of the school's work.
-- Callable by no one: it runs from the schools trigger.
create or replace function public.seed_default_staff_kinds(s uuid) returns void
  language sql security definer set search_path = '' as $$
  insert into public.staff_kinds (school_id, built_in_key, base_role, name, description, codes, reach, no_sign_in)
  values
    (s, 'admin', 'admin', 'Admin',
     'The school''s control centre in Rahat: sets the school up, manages staff and can do any of the school''s work. Sees every record.',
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

-- Every school's Admin kind says the same. The Admin kind cannot be changed
-- on the Kinds screen, so its description is still Rahat's own; the check
-- on the old words leaves anything else alone.
update public.staff_kinds k
   set description = 'The school''s control centre in Rahat: sets the school up, manages staff and can do any of the school''s work. Sees every record.'
 where k.built_in_key = 'admin'
   and k.description = 'The school''s control centre in Rahat: sets the school up, manages staff and admits children. Sees every record.';
