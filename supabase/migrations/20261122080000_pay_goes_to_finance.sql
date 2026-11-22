-- D6 of the departments' groundwork (docs/groundwork-plan.md, section 2;
-- docs/departments.md, "Salary questions go to Finance").
--
-- WHY. "I have not received it" under a month's payslip goes to Finance
-- while the school has it switched on (D6, app/actions/pay-ask.ts). Since
-- 20261122070000 the admin can untick the salaries a place in Finance
-- carries, and the Staff page can take "Look after salaries" away, so a
-- switched-on Finance can hold colleagues who cannot see a payslip. Sent to
-- Finance then, the question, and whatever the person adds about their bank,
-- would reach only colleagues the school chose not to show salaries. The
-- owner wants a salary question always to reach someone who can see
-- payslips (decision 19 of docs/adapting-plan.md, 22 November 2026).
--
-- WHAT IT DOES. One function for the school's own staff,
-- pay_finance_route(school): Finance, by the school's name for it, while it
-- is switched on and someone in it today besides the person asking looks
-- after salaries (pay_office_today(), the rule pay_contact() already keeps);
-- no row otherwise, and the question goes to the one person pay_contact()
-- names, as before. to_payslips says whether every holder of Finance's
-- Payslips job whom send_request() could hand it to today (the same holders
-- it reads: in Finance today, at work, not the asker) looks after salaries,
-- so the question goes to that holder first only when they can see
-- payslips; otherwise it waits for everyone in Finance.
--
-- WHAT IT DOES NOT CHANGE. No table, no row and no other function. It reads
-- only what the asker's own send already checks (send_request(),
-- 20261121180000), and gives back only Finance's id, its name and one yes
-- or no: never who looks after salaries.
--
-- The way back is supabase/reverse/20261122080000_pay_goes_to_finance.sql.

create or replace function public.pay_finance_route(p_school uuid)
returns table (department_id uuid, name text, to_payslips boolean)
language sql stable security definer set search_path = '' as $$
  with me as (
    select public.my_staff_id(p_school) as id, (now() at time zone 'Asia/Kolkata')::date as today
  ),
  pay_office as (
    select o.id from public.pay_office_today(p_school) as o(id)
  ),
  finance as (
    select d.id, d.name
      from public.departments d
      cross join me
     where d.school_id = p_school and d.built_in_key = 'finance' and d.is_on
       and me.id is not null and public.is_school_staff(p_school)
       and exists (
         select 1 from public.department_people_today(p_school, d.id) as p(id)
          where p.id is distinct from me.id and p.id in (select pay_office.id from pay_office)
       )
  ),
  holders as (
    select distinct m.staff_id
      from finance f
      cross join me
      join public.department_jobs j
        on j.department_id = f.id and j.school_id = p_school and j.built_in_key = 'payslips' and j.retired_at is null
      join public.department_member_jobs mj on mj.job_id = j.id and mj.school_id = p_school
      join public.department_members m on m.id = mj.member_id and m.school_id = mj.school_id
     where m.valid_from <= me.today and (m.valid_to is null or m.valid_to >= me.today)
       and m.staff_id in (select public.department_people_today(p_school, f.id))
       and m.staff_id is distinct from me.id
       and public.staff_away_until(p_school, m.staff_id, me.today) is null
  )
  select f.id, f.name,
         not exists (select 1 from holders h where h.staff_id not in (select pay_office.id from pay_office))
    from finance f;
$$;
revoke execute on function public.pay_finance_route(uuid) from public, anon;
grant execute on function public.pay_finance_route(uuid) to authenticated;
comment on function public.pay_finance_route(uuid) is
  'For the school''s own staff, where "I have not received it" goes (D6): Finance, by the school''s name for it, while it is switched on and someone in it today besides the asker looks after salaries (pay_office_today()); no row otherwise, when the question goes to the one person pay_contact() names. to_payslips: whether every Payslips holder send_request() could hand it to today looks after salaries, so it goes to them first only then. docs/departments.md.';
