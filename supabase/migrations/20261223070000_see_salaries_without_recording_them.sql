-- A "See salaries" tick of its own, so the admin can let the principal (or
-- anyone she chooses) read every payslip of the school without recording pay
-- (should-have b22, audit F-017; Harsh, 5 December 2026).
--
-- WHY THIS EXISTS. Harsh's words for F-017: "This is again specific to each
-- school. The reason is that in some schools, the people at the absolute top
-- of the management (and the people who own the school) run the school
-- themselves. They're more involved and they would definitely want to see the
-- finance, including pay and everything. In some schools, the main people that
-- own the school assign or hire someone to be a principal. Then it is their
-- decision on whether they want the principal to be able to view the
-- payments, payslips, or whatever". Until now the only way to let Mrs Priya
-- (principal) see names and amounts was "Look after salaries" (pay.manage) or
-- a place in Finance, which also let her upload the month's sheet and tick
-- people paid. Now there are two: "pay.see" reads every payslip, "pay.manage"
-- reads and records, as before.
--
-- WHAT IT DOES.
--   §1 permission_code_is_known() and my_codes() learn "pay.see", just
--      before "pay.manage" (the order of lib/permissions/catalogue.ts; a
--      test keeps the two equal); admin_holds() lists it, since the admin
--      already reads every payslip (#1051). No kind of Rahat's holds it, so a
--      school that changes nothing shows the principal the month's counts
--      only, the onboarding plan's default (Guide 1, row 4).
--   §2 like "pay.manage", it is given or taken for the whole school only
--      (staff_abilities_pay_see_whole_school): pay is about staff, not
--      children, and the access rule would read "for 4-A" as everyone's.
--   §3 schools_i_see_pay(): the schools where the signed-in person holds
--      "pay.see" or "pay.manage" today, from their joining day, the rule
--      schools_i_pay() keeps for recording.
--   §4 the read rules: pay_batches and payslips read schools_i_see_pay() in
--      place of schools_i_pay(), and pay_month_counts() answers them too, so
--      Salaries lists the months for them.
--
-- WHAT IT DOES NOT CHANGE. Recording stays with "pay.manage": record_pay_sheet()
-- and mark_pay() ask pay_recorder(), which asks schools_i_pay(). Leave without
-- pay for a month (leave_without_pay_days()) stays the recorder's. Salary
-- questions still reach only those with the salary tick (audit F-129,
-- 20261222060000: reads_salary_questions_today()), and pay_contact() and
-- pay_finance_route() name only them. A Finance place still carries
-- "pay.manage" (20261122070000). The principal's tile keeps its numbers.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. The deployed app asks schools_i_pay()
-- for Salaries and its row in the menu, and its catalogue has no "pay.see",
-- so nobody can be given the tick and nobody sees less until the new app is
-- deployed minutes later (schema before code). The one new check on an
-- existing table, staff_abilities_pay_see_whole_school, can refuse no row
-- there: until now staff_abilities_code_known refused "pay.see". Nothing
-- existing is taken away.
--
-- Its reverse, supabase/reverse/20261223070000_see_salaries_without_recording_them.sql,
-- puts back the functions and the policies as 20261222040000, 20261115220000
-- and 20261202230000 left them, and removes every "pay.see" ability and tick.

set lock_timeout = '10s';

-- ─── §1 the tick ─────────────────────────────────────────────────────────────
-- The same list, in the same order, as lib/permissions/catalogue.ts.

create or replace function public.permission_code_is_known(code text) returns boolean
  language sql immutable set search_path = '' as $$
  select code in (
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.see', 'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
    'pay.see', 'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
  );
$$;

create or replace function public.my_codes(s uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c order by ord), '{}')
  from unnest(array[
    'setup.manage', 'staff.manage',
    'pupils.details', 'pupils.family', 'pupils.admit', 'pupils.place',
    'attendance.mark', 'attendance.see',
    'marks.enter', 'marks.see_published',
    'health.see', 'health.manage',
    'remarks.write',
    'notices.send',
    'documents.capture', 'tasks.review',
    'reports.issue', 'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
    'pay.see', 'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

-- admin_holds() of 20261222040000, with "pay.see": the admin reads every
-- payslip by holding "pay.manage" already (#1051), so this changes what she
-- reads in nothing; it keeps her list "every code a kind can carry but
-- marks.enter and health.manage".
create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.see', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
                    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
                    'pay.see', 'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry but marks.enter and health.manage. pupils.admit (#1025); a child''s record, the register and published marks; notices, documents, tasks, report cards, salaries (pay.see and pay.manage, 20261223070000), fees, transport and the library (#1051); the board''s circulars (20261128120000); each kind of document''s issue tick (20261221230000). The admin sees published marks only and enters none (audit F-028, F-073), and sees every child''s health (health.see) and records none (audit F-003, 20261222040000). Read by has_ability(), children_in_scope() and sections_in_scope().';

-- ─── §2 for the whole school only ───────────────────────────────────────────
alter table public.staff_abilities
  add constraint staff_abilities_pay_see_whole_school check (code <> 'pay.see' or scope = 'school');

-- ─── §3 who reads the school's pay ──────────────────────────────────────────
-- The schools where the signed-in person sees every payslip today: by their
-- kind, an ability the admin gave them or a place in Finance, holding "See
-- salaries" or "Look after salaries", and not taken away, the rule
-- has_ability() keeps; and from their joining day, not before, as
-- schools_i_pay() reads it. A helper, so a table's rule asks once per request.
create function public.schools_i_see_pay() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select me.school_id
  from public.my_staffing() me
  join public.staff st on st.id = me.staff_id and st.school_id = me.school_id
  where (st.joined_on is null or st.joined_on <= (now() at time zone 'Asia/Kolkata')::date)
    and (public.has_ability(me.school_id, 'pay.see') or public.has_ability(me.school_id, 'pay.manage'));
$$;
revoke execute on function public.schools_i_see_pay() from public, anon;
grant execute on function public.schools_i_see_pay() to authenticated;
comment on function public.schools_i_see_pay() is
  'The schools where the signed-in person holds "See salaries" (pay.see) or "Look after salaries" (pay.manage) today, from their joining day: they read every payslip and save of the school and each month''s counts. Recording stays with schools_i_pay() (audit F-017; should-have b22, 20261223070000).';

-- ─── §4 the read rules ──────────────────────────────────────────────────────

drop policy pay_batches_accounts_read on public.pay_batches;
create policy pay_batches_accounts_read on public.pay_batches for select to authenticated
  using (school_id in (select public.schools_i_see_pay()));

-- payslips' rule as 20261202230000 left it, schools_i_see_pay() in place of
-- schools_i_pay(): the employee's own while on the staff and in their last
-- days, and the school's for whoever sees salaries.
drop policy payslips_own_or_accounts_read on public.payslips;
create policy payslips_own_or_accounts_read on public.payslips for select to authenticated
  using (
    staff_id in (select public.my_staff_ids())
    or staff_id in (select l.staff_id from public.my_leaving_days() l)
    or school_id in (select public.schools_i_see_pay())
  );

-- pay_month_counts() of 20261115220000, answering whoever sees salaries too.
create or replace function public.pay_month_counts(p_school uuid, p_month date)
returns table (on_staff integer, recorded integer, paid integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (
    p_school in (select public.schools_i_principal())
    or p_school in (select public.schools_i_see_pay())
  ) then
    raise exception 'only the principal and those who see salaries see the counts'
      using errcode = 'insufficient_privilege', hint = 'pay_not_yours';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'a month is its first day' using errcode = 'check_violation', hint = 'pay_month';
  end if;
  return query
    with people as (
      select st.id from public.staff st
      where st.school_id = p_school
        and (st.joined_on is null or st.joined_on <= (p_month + interval '1 month' - interval '1 day')::date)
        and (st.left_on is null or st.left_on >= p_month)
    ),
    now_in_force as (
      select distinct on (p.staff_id) p.staff_id, p.paid_on
      from public.payslips p
      where p.school_id = p_school and p.month = p_month
      order by p.staff_id, p.version desc
    )
    select count(*)::integer, count(n.staff_id)::integer, count(n.paid_on)::integer
    from people pe
    left join now_in_force n on n.staff_id = pe.id;
end;
$$;
revoke execute on function public.pay_month_counts(uuid, date) from public, anon;
grant execute on function public.pay_month_counts(uuid, date) to authenticated;
comment on function public.pay_month_counts(uuid, date) is
  'For the principal and whoever sees salaries (pay.see or pay.manage): how many were on the staff on some day of a month, how many have a payslip for it and how many are paid. Numbers only, never a name or an amount (the owner, 15 November 2026, decision 3a; 20261223070000).';

-- schools_i_pay() keeps its rule; its words now say it is the recorders' alone.
comment on function public.schools_i_pay() is
  'The schools where the signed-in person holds "Look after salaries" (pay.manage) today: they record each month (the owner, 15 November 2026, decision 3a). Reading every payslip is schools_i_see_pay(), which "See salaries" (pay.see) answers too (20261223070000).';
