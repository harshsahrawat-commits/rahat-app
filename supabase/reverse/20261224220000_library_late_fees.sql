-- Reverse of migration 20261224220000_library_late_fees.sql: the school's own
-- late fee for library books, and every late fee, come out.
--
-- WHY THIS EXISTS. Supabase has no "down" migrations; each migration comes
-- with a tested way back (docs/operations.md, "The reverse of a migration").
-- It is not a migration: it lives outside supabase/migrations, so neither db
-- reset nor db push runs it, and it has no checksum entry.
--
-- WHAT IT LOSES. Every school's late fee, the terms on each loan, and every
-- late fee, owed, waived or paid to the Library. One paid in Fees has a
-- receipt, which nothing may orphan: the reverse then stops at the head's own
-- guard (fees_head_paid) and changes nothing.
--
-- HOW TO USE IT: deploy application code that no longer reads late fees
-- first; then copy this file to a new timestamped migration and promote it
-- like any other.

set lock_timeout = '10s';

drop function public.library_leaving_books(uuid, uuid, uuid, date);
create or replace function public.library_leaving_books(p_school uuid, p_student uuid, p_staff uuid)
returns table (loan_id uuid, accession_no text, title text, due_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or (p_student is null) = (p_staff is null)
     or (p_student is not null and not public.i_admit_child(p_student))
     or (p_staff is not null and not public.is_admin(p_school)) then
    raise exception 'only whoever records this person leaving reads the books they have'
      using errcode = 'insufficient_privilege', hint = 'leaving_not_allowed';
  end if;
  if not public.library_on(p_school) then
    return;
  end if;
  return query
  select o.loan_id, o.accession_no, o.title, o.due_on
    from public.library_loans_out(p_school, p_student => p_student, p_staff => p_staff) o
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_leaving_books(uuid, uuid, uuid) from public, anon;
grant execute on function public.library_leaving_books(uuid, uuid, uuid) to authenticated;
comment on function public.library_leaving_books(uuid, uuid, uuid) is
  'The library books one child (for whoever may admit that child) or one member of staff (for the admin) still has, shown before their last day is saved; empty while the library module is off.';
drop function public.library_child_books(uuid, uuid);
create or replace function public.library_child_books(p_school uuid, p_student uuid)
returns table (loan_id uuid, accession_no text, title text, author text, issued_on date, due_on date, days_late integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_school is null or p_student is null or not coalesce(public.library_child_readable(p_school, p_student), false) then
    raise exception 'not a child whose books you may see' using errcode = 'insufficient_privilege', hint = 'library_not_yours';
  end if;
  return query
  select o.loan_id, o.accession_no, o.title, o.author, o.issued_on, o.due_on, o.days_late
    from public.library_loans_out(p_school, p_student => p_student) o
   order by o.due_on, o.title, o.accession_no;
end;
$$;
revoke execute on function public.library_child_books(uuid, uuid) from public, anon;
grant execute on function public.library_child_books(uuid, uuid) to authenticated;
comment on function public.library_child_books(uuid, uuid) is
  'The library books one child has now, with the day each is due and how many days late it is: for the family, whoever keeps the library, the principal and the child''s Class teacher today.';
drop function public.library_late_fee_paid(uuid);
drop function public.library_waive_late_fee(uuid, text);
drop function public.library_child_late_fees(uuid, uuid);
drop function public.library_late_fees_of(uuid, uuid);
drop function public.library_fee_in_fees(uuid, uuid);
create or replace function public.fee_months_of(s uuid, stu uuid, p_session uuid)
returns table (
  month date, head_id uuid, head text, choice text, amount numeric,
  concession numeric, due numeric, due_on date, sort_order integer
)
language sql stable security definer set search_path = '' as $$
  with plan as (
    select p.id, p.concessions_combine, se.starts_on, se.ends_on
      from public.fee_plans p
      join public.academic_sessions se on se.id = p.session_id and se.school_id = p.school_id
     where p.school_id = s and p.session_id = p_session
  ),
  months as (
    select gs::date as m, plan.*
      from plan, generate_series(date_trunc('month', plan.starts_on), date_trunc('month', plan.ends_on), interval '1 month') gs
  ),
  on_roll as (
    -- The months the child is on the school's roll, from admission to the
    -- month of the last day, and the Class of the place held that month.
    select mo.m, mo.id as plan_id, mo.concessions_combine, lvl.class_level_id
      from months mo
      cross join lateral (
        select sec.class_level_id
          from public.enrollments e
          join public.sections sec on sec.id = e.section_id and sec.school_id = e.school_id
         where e.school_id = s and e.student_id = stu and e.session_id = p_session
           and e.status <> 'entered_in_error'
           and e.valid_from <= (mo.m + interval '1 month' - interval '1 day')::date
           and (e.valid_to is null or e.valid_to >= mo.m)
         order by least(coalesce(e.valid_to, 'infinity'::date), (mo.m + interval '1 month' - interval '1 day')::date) desc,
                  e.valid_from desc, e.id
         limit 1
      ) lvl
     where exists (
       select 1 from public.student_admissions a
        where a.school_id = s and a.student_id = stu and a.entered_in_error_at is null
          and date_trunc('month', a.admitted_on) <= mo.m
          and (a.left_on is null or date_trunc('month', a.left_on) >= mo.m)
     )
  ),
  charged as (
    select r.m, r.plan_id, r.concessions_combine, h.id as head_id, h.name as head, h.due_day, h.sort_order,
           case when h.charged_by = 'class' then null else ch.choice end as choice,
           case when h.charged_by = 'class' then cr.amount else chr.amount end as amount
      from on_roll r
      join public.fee_heads h on h.plan_id = r.plan_id and h.school_id = s
       and extract(month from r.m)::smallint = any(h.months)
      left join public.fee_rates cr
        on h.charged_by = 'class' and cr.head_id = h.id and cr.class_level_id = r.class_level_id
      left join lateral (
        select c.choice from public.fee_child_choices c
         where h.charged_by = 'choice' and c.school_id = s and c.student_id = stu and c.head_id = h.id
           and c.from_month <= r.m and (c.to_month is null or c.to_month >= r.m)
         limit 1
      ) ch on true
      left join lateral (
        select x.amount from public.fee_rates x
         where h.charged_by = 'choice' and ch.choice is not null and x.head_id = h.id
           and lower(x.choice) = lower(ch.choice)
           and (x.class_level_id is null or x.class_level_id = r.class_level_id)
         order by (x.class_level_id is null)
         limit 1
      ) chr on true
  ),
  priced as (
    select c.*,
           coalesce((
             -- least() skips a null, so a child with no concession must
             -- count 0 here, never 100.
             select case when c.concessions_combine = 'larger' then coalesce(max(fc.percent), 0)
                         else least(100, coalesce(sum(fc.percent), 0)) end
               from public.fee_child_concessions cc
               join public.fee_concessions fc on fc.id = cc.concession_id and fc.school_id = cc.school_id
               join public.fee_concession_heads fch on fch.concession_id = fc.id and fch.head_id = c.head_id
              where cc.school_id = s and cc.student_id = stu and fc.plan_id = c.plan_id
                and cc.from_month <= c.m and (cc.to_month is null or cc.to_month >= c.m)
           ), 0) as pct
      from charged c
     where c.amount is not null
  )
  select p.m, p.head_id, p.head, p.choice, p.amount,
         round(p.amount * p.pct / 100, 2) as concession,
         p.amount - round(p.amount * p.pct / 100, 2) as due,
         make_date(extract(year from p.m)::int, extract(month from p.m)::int, p.due_day) as due_on,
         p.sort_order
    from priced p
   order by p.m, p.sort_order, p.head;
$$;
drop trigger library_loan_ended on public.library_loans;
drop function public.library_loan_ended();
drop trigger fee_plans_library_head on public.fee_plans;
drop function public.fee_plans_library_head();
drop function public.library_fee_head(uuid, uuid);
drop trigger fee_heads_library_guard on public.fee_heads;
drop function public.fee_heads_library_guard();
delete from public.fee_heads where charged_by = 'library';
drop index public.fee_heads_library_uq;
alter table public.fee_heads drop constraint fee_heads_charged_by_check;
alter table public.fee_heads add constraint fee_heads_charged_by_check check (charged_by in ('class', 'choice'));
drop table public.library_late_fees;
drop function public.library_late_fee_for(text, numeric, numeric, integer);
drop trigger library_loan_told on public.library_loans;
drop function public.library_loan_told();
drop trigger library_loan_terms on public.library_loans;
drop function public.library_loan_terms();
drop function public.library_days_charged(uuid, date);
alter table public.library_loans
  drop constraint library_loans_late_fee_check,
  drop column late_fee_charged,
  drop column late_fee_amount,
  drop column late_fee_most,
  drop column late_from,
  drop column told_due,
  drop column told_before;
drop table public.library_late_fee_rules;
