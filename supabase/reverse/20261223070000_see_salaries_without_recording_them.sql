-- Reverse of 20261223070000_see_salaries_without_recording_them.sql.
--
-- Puts back the one salaries tick: the read rules of pay_batches and
-- payslips on schools_i_pay() (as 20261115220000 and 20261202230000 wrote
-- them), pay_month_counts() as 20261115220000 left it, and
-- permission_code_is_known(), my_codes() and admin_holds() as
-- 20261222040000 left them. Every "pay.see" ability goes, and every kind
-- loses the tick, since the database no longer knows the code; whoever held
-- it reads the month's counts only again, as before the migration. Nobody
-- who looks after salaries loses anything.

set lock_timeout = '10s';

-- ─── who reads the school's pay ─────────────────────────────────────────────
drop policy pay_batches_accounts_read on public.pay_batches;
create policy pay_batches_accounts_read on public.pay_batches for select to authenticated
  using (school_id in (select public.schools_i_pay()));

drop policy payslips_own_or_accounts_read on public.payslips;
create policy payslips_own_or_accounts_read on public.payslips for select to authenticated
  using (
    staff_id in (select public.my_staff_ids())
    or staff_id in (select l.staff_id from public.my_leaving_days() l)
    or school_id in (select public.schools_i_pay())
  );

create or replace function public.pay_month_counts(p_school uuid, p_month date)
returns table (on_staff integer, recorded integer, paid integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (
    p_school in (select public.schools_i_principal())
    or p_school in (select public.schools_i_pay())
  ) then
    raise exception 'only the principal and those who look after salaries see the counts'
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
  'For the principal and pay.manage holders: how many were on the staff on some day of a month, how many have a payslip for it and how many are paid. Numbers only, never a name or an amount (the owner, 15 November 2026, decision 3a).';

drop function public.schools_i_see_pay();
comment on function public.schools_i_pay() is
  'The schools where the signed-in person holds "Look after salaries" (pay.manage) today: they read every payslip of the school and record each month (the owner, 15 November 2026, decision 3a).';

-- ─── abilities and kinds ─────────────────────────────────────────────────────
-- The guard keeps abilities as the admin wrote them; a migration steps it
-- aside for the one delete, as 20261222040000's reverse does.
alter table public.staff_abilities drop constraint staff_abilities_pay_see_whole_school;
alter table public.staff_abilities disable trigger staff_abilities_guard;
delete from public.staff_abilities where code = 'pay.see';
alter table public.staff_abilities enable trigger staff_abilities_guard;
update public.staff_kinds set codes = array_remove(codes, 'pay.see') where 'pay.see' = any(codes);

-- ─── the functions ───────────────────────────────────────────────────────────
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
    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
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
    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage'
  ]) with ordinality as t(c, ord)
  where public.has_ability(s, c);
$$;
revoke execute on function public.my_codes(uuid) from public, anon;
grant execute on function public.my_codes(uuid) to authenticated;

create or replace function public.admin_holds(p_code text) returns boolean
language sql immutable set search_path = '' as $$
  select p_code in ('pupils.admit', 'pupils.details', 'pupils.family', 'pupils.place', 'health.see', 'remarks.write',
                    'attendance.mark', 'attendance.see', 'marks.see_published',
                    'notices.send', 'documents.capture', 'tasks.review', 'reports.issue',
                    'documents.issue_certificates', 'documents.issue_letters', 'documents.issue_circulars',
                    'documents.issue_forms', 'documents.issue_other', 'documents.issue_relieving',
                    'pay.manage', 'circulars.receive', 'fees.manage', 'transport.manage', 'library.manage');
$$;
revoke execute on function public.admin_holds(text) from public, anon, authenticated, service_role;
comment on function public.admin_holds(text) is
  'The permission codes the school''s admin holds for the whole school beyond setup.manage and staff.manage, whatever their kind says: every other code a kind can carry but marks.enter and health.manage. pupils.admit (#1025); a child''s record, the register and published marks; notices, documents, tasks, report cards, salaries, fees, transport and the library (#1051); the board''s circulars (20261128120000); each kind of document''s issue tick (20261221230000). The admin sees published marks only and enters none (audit F-028, F-073), and sees every child''s health (health.see) and records none (audit F-003, 20261222040000). Read by has_ability(), children_in_scope() and sections_in_scope().';

